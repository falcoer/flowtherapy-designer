import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '../cut';
import type { Extent, GestureRead, GestureSig } from '../gesture-match';
import type { Pt } from '../model';
import { polyline, scatterAlong } from '../scatter';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Param, type Preset, type Progress } from './kit';

/*
 * Surfaces fermées simples : rond, ovale, rectangle arrondi, losange, polygone et étoile. Un même moteur : une ellipse,
 * ou un polygone régulier (une étoile quand ses sommets rentrants se creusent), étiré à ses proportions puis arrondi à
 * chaque coin d'un vrai congé (arc tangent aux deux côtés). Chaque forme n'est qu'une configuration de ce moteur
 * (ellipse ou polygone, nombre de côtés, rotation de départ) avec les réglages qu'elle montre.
 * Quatre pièces solidaires : le fond, l'ombre et le reflet (bords opposés, tournés selon la lampe de la Scène), le bord
 * (un liseré et des perles posées le long du contour par la répartition commune).
 * Unité : rayon 1 ; y vers le bas, la forme centrée sur l'origine.
 */

interface Morph {
  ellipse: number;
  n: number;
  inner: number;
  turn: number;
  stretch: number;
  tilt: number;
  round: number;
  shade: number;
  light: number;
  border: number;
  dots: number;
  dotSize: number;
  seed: number;
  /** Direction vers la lumière (unitaire, y vers le bas). */
  lx: number;
  ly: number;
}

/** Ce qui distingue une forme d'une autre : ellipse ou polygone, et ses valeurs de départ. */
interface Kind {
  ellipse: boolean;
  n: number;
  turn: number;
  round: number;
  inner: number;
  stretch: number;
  /** Réglages de forme montrés (les autres restent aux valeurs de départ). */
  show: Array<'n' | 'inner' | 'turn' | 'stretch' | 'tilt' | 'round'>;
}

const STYLE = { shade: 0.35, light: 0.25, border: 0, dots: 0, dotSize: 0.5, seed: 1 } as const;
const UP_LEFT = { lx: -0.4472, ly: -0.8944 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));

function morphOf(a: Anim, K: Kind): Morph {
  const has = (k: Kind['show'][number]) => K.show.includes(k);
  return {
    ellipse: K.ellipse ? 1 : 0,
    n: has('n') ? clamp(Math.round(numOf(a, 'n', K.n)), 3, 12) : K.n,
    inner: has('inner') ? unit(a, 'inner', K.inner) : K.inner,
    turn: has('turn') ? clamp(numOf(a, 'turn', K.turn), -180, 180) : K.turn,
    stretch: has('stretch') ? clamp(numOf(a, 'stretch', K.stretch), -1, 1) : K.stretch,
    tilt: has('tilt') ? clamp(numOf(a, 'tilt', 0), -90, 90) : 0,
    round: has('round') ? unit(a, 'round', K.round) : K.round,
    shade: unit(a, 'shade', STYLE.shade),
    light: unit(a, 'light', STYLE.light),
    border: unit(a, 'border', STYLE.border),
    dots: clamp(Math.round(numOf(a, 'dots', STYLE.dots)), 0, 60),
    dotSize: unit(a, 'dotSize', STYLE.dotSize),
    seed: Math.max(1, Math.round(numOf(a, 'seed', STYLE.seed))),
    ...UP_LEFT,
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');
/** Proportions (largeur / hauteur) d'un étirement : de ¼ à 4. */
const aspOf = (stretch: number) => Math.pow(2, 2 * stretch);

// --- outils de contour ---

const NONE: MultiPolygon = [];
const ring = (R: Pt[]): Polygon => [[...R.map((p) => [p.x, p.y] as [number, number]), [R[0]!.x, R[0]!.y]]];
const snap = (g: MultiPolygon, k: number): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => [Math.round(x * k) / k, Math.round(y * k) / k] as [number, number])));
function safe(op: (k: number) => MultiPolygon, fallback: () => MultiPolygon): MultiPolygon {
  for (const k of [1e5, 1e4, 2e3]) {
    try {
      return op(k);
    } catch {
      // grille suivante
    }
  }
  return fallback();
}
const uni = (gs: MultiPolygon[]): MultiPolygon => {
  const ok = gs.filter((g) => g.length);
  if (!ok.length) return NONE;
  return safe(
    (k) => polygonClipping.union(snap(ok[0]!, k), ...ok.slice(1).map((g) => snap(g, k))),
    () => ok.flat(),
  );
};
const inter = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? safe((k) => polygonClipping.intersection(snap(a, k), snap(b, k)), () => NONE) : NONE);
const minus = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? safe((k) => polygonClipping.difference(snap(a, k), snap(b, k)), () => a) : a);
const shift = (g: MultiPolygon, dx: number, dy: number): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => [x + dx, y + dy] as [number, number])));
const scaled = (g: MultiPolygon, k: number): MultiPolygon => (k === 1 ? g : g.map((pg) => pg.map((R) => R.map(([x, y]) => [x * k, y * k] as [number, number]))));
function disc(cx: number, cy: number, r: number, n = 18): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n) }));
}

/**
 * Arrondit chaque coin d'un polygone d'un congé de rayon `r` (arc tangent aux deux côtés) ; le congé est limité à la moitié
 * des côtés voisins, si bien qu'un rayon trop grand donne le plus rond possible. Vaut aussi pour les coins rentrants.
 */
export function fillet(V: Pt[], r: number, steps = 10): Pt[] {
  if (r <= 1e-6) return V;
  const out: Pt[] = [];
  const n = V.length;
  for (let i = 0; i < n; i++) {
    const [P, C, N] = [V[(i - 1 + n) % n]!, V[i]!, V[(i + 1) % n]!];
    const l1 = Math.hypot(P.x - C.x, P.y - C.y);
    const l2 = Math.hypot(N.x - C.x, N.y - C.y);
    if (l1 < 1e-9 || l2 < 1e-9) continue;
    const u1 = { x: (P.x - C.x) / l1, y: (P.y - C.y) / l1 };
    const u2 = { x: (N.x - C.x) / l2, y: (N.y - C.y) / l2 };
    const A = Math.acos(clamp(u1.x * u2.x + u1.y * u2.y, -1, 1));
    if (A > Math.PI - 0.01) {
      out.push(C);
      continue;
    }
    const half = A / 2;
    const d = Math.min(r / Math.tan(half), 0.5 * Math.min(l1, l2));
    const rr = d * Math.tan(half);
    const bl = Math.hypot(u1.x + u2.x, u1.y + u2.y) || 1;
    const bis = { x: (u1.x + u2.x) / bl, y: (u1.y + u2.y) / bl };
    const k = rr / Math.sin(half);
    const O = { x: C.x + bis.x * k, y: C.y + bis.y * k };
    const T1 = { x: C.x + u1.x * d, y: C.y + u1.y * d };
    const T2 = { x: C.x + u2.x * d, y: C.y + u2.y * d };
    const a1 = Math.atan2(T1.y - O.y, T1.x - O.x);
    let da = Math.atan2(T2.y - O.y, T2.x - O.x) - a1;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let j = 0; j <= steps; j++) out.push({ x: O.x + rr * Math.cos(a1 + (da * j) / steps), y: O.y + rr * Math.sin(a1 + (da * j) / steps) });
  }
  return out;
}

/** Sommets du polygone (ou de l'étoile) étiré, avant les congés. */
function vertices(m: Morph): Pt[] {
  const asp = aspOf(m.stretch);
  const [sx, sy] = [Math.sqrt(asp), 1 / Math.sqrt(asp)];
  const n = m.n;
  const a0 = -Math.PI / 2 + (m.turn * Math.PI) / 180;
  // creux 0 : les sommets rentrants tombent au milieu des côtés (un polygone) ; plus creux, une étoile
  const rIn = Math.cos(Math.PI / n) * (1 - 0.85 * m.inner);
  return Array.from({ length: 2 * n }, (_, i) => {
    const r = i % 2 ? rIn : 1;
    const a = a0 + (Math.PI * i) / n;
    return { x: r * Math.cos(a) * sx, y: r * Math.sin(a) * sy };
  });
}

/** Les coins du polygone étiré (les sommets alignés d'un polygone sans creux sont retirés). */
function corners(m: Morph): Pt[] {
  return vertices(m).filter((p, i, all) => {
    const [P, N] = [all[(i - 1 + all.length) % all.length]!, all[(i + 1) % all.length]!];
    return Math.abs((p.x - P.x) * (N.y - p.y) - (p.y - P.y) * (N.x - p.x)) > 1e-9;
  });
}

/** Le contour de la forme. */
function outline(m: Morph): Pt[] {
  if (m.ellipse) {
    const asp = aspOf(m.stretch);
    const a = Math.sqrt(asp);
    const b = 1 / Math.sqrt(asp);
    const t = (m.tilt * Math.PI) / 180;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    return Array.from({ length: 128 }, (_, i) => {
      const u = (2 * Math.PI * i) / 128;
      const [x, y] = [a * Math.cos(u), b * Math.sin(u)];
      return { x: x * c - y * s, y: x * s + y * c };
    });
  }
  const V = corners(m);
  const minEdge = Math.min(...V.map((p, i) => Math.hypot(V[(i + 1) % V.length]!.x - p.x, V[(i + 1) % V.length]!.y - p.y)));
  return fillet(V, m.round * 0.5 * minEdge);
}

/**
 * Le contour rentré de `w` vers l'intérieur : l'ellipse aux demi-axes réduits, ou le polygone dont chaque côté recule
 * de `w` (les sommets aux croisements des côtés reculés, comme une érosion exacte aux coins saillants), arrondi d'autant
 * moins. Le liseré est la forme moins ce contour ; les perles suivent le contour rentré de la moitié du liseré.
 */
function inset(m: Morph, w: number): Pt[] {
  if (w <= 0) return outline(m);
  if (m.ellipse) {
    const asp = aspOf(m.stretch);
    const a = Math.max(0.01, Math.sqrt(asp) - w);
    const b = Math.max(0.01, 1 / Math.sqrt(asp) - w);
    const t = (m.tilt * Math.PI) / 180;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    return Array.from({ length: 128 }, (_, i) => {
      const u = (2 * Math.PI * i) / 128;
      const [x, y] = [a * Math.cos(u), b * Math.sin(u)];
      return { x: x * c - y * s, y: x * s + y * c };
    });
  }
  const V = corners(m);
  const n = V.length;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += (V[j]!.x + V[i]!.x) * (V[j]!.y - V[i]!.y);
  const o = area > 0 ? 1 : -1;
  // normale de chaque côté vers l'intérieur
  const N = V.map((p, i) => {
    const q = V[(i + 1) % n]!;
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: ((q.y - p.y) / l) * o, y: (-(q.x - p.x) / l) * o };
  });
  const W = V.map((p, i) => {
    const [a, b] = [N[(i - 1 + n) % n]!, N[i]!];
    // croisement des deux côtés reculés : p + w·(a + b) / (1 + a·b)
    const k = w / Math.max(0.05, 1 + a.x * b.x + a.y * b.y);
    return { x: p.x + (a.x + b.x) * k, y: p.y + (a.y + b.y) * k };
  });
  const minEdge = Math.min(...V.map((p, i) => Math.hypot(V[(i + 1) % n]!.x - p.x, V[(i + 1) % n]!.y - p.y)));
  return fillet(W, Math.max(0, m.round * 0.5 * minEdge - w));
}

interface Motion {
  /** Échelle (apparition, battement) : la forme rétrécit vers son centre, elle ne sort jamais de son cadre. */
  scale: number;
  /** Ronde : avance des perles le long du bord (en pas). */
  round: number;
}
const REST: Motion = { scale: 1, round: 0 };

interface Built {
  body: MultiPolygon;
  shade: MultiPolygon;
  light: MultiPolygon;
  trim: MultiPolygon;
}

function build(m: Morph, mo: Motion): Built {
  const body0: MultiPolygon = [ring(outline(m))];
  // le bord : un liseré le long du contour, et des perles sur sa ligne médiane (ou juste en dedans du contour) ;
  // sur le liseré, les perles sont percées (on y voit le fond) ; ailleurs, elles sont de la couleur du bord
  const bw = 0.03 + 0.22 * m.border;
  const band = m.border > 0.01 ? minus(body0, [ring(inset(m, bw))]) : NONE;
  let dots: MultiPolygon = NONE;
  if (m.dots > 0) {
    const mid = inset(m, m.border > 0.01 ? bw / 2 : 0.14);
    const g = polyline([...mid, ...mid, mid[0]!]);
    const L = g.length / 2;
    const step = L / m.dots;
    const r = m.border > 0.01 ? Math.min(0.015 + 0.075 * m.dotSize, bw * 0.42) : 0.015 + 0.075 * m.dotSize;
    const placed = scatterAlong(g, {
      from: frac(mo.round) * step,
      to: frac(mo.round) * step + L - 1e-6,
      step,
      seed: m.seed,
      max: 80,
      make: (f, d) => [ring(disc(f.p.x, f.p.y, r * (0.9 + 0.2 * d.shape())))] as MultiPolygon,
    });
    dots = inter(uni(placed.map((x) => x.item)), body0);
  }
  const parts = [minus(band, dots), minus(dots, band)];
  const trim0 = uni(parts);
  // ombre et reflet : ce qui dépasse quand on pousse la forme vers la lumière (l'ombre) ou à l'opposé (le reflet)
  const ds = 0.03 + 0.2 * m.shade;
  const dl = 0.02 + 0.12 * m.light;
  const shade0 = m.shade > 0.01 ? minus(body0, shift(body0, m.lx * ds, m.ly * ds)) : NONE;
  const light0 = m.light > 0.01 ? minus(body0, shift(body0, -m.lx * dl, -m.ly * dl)) : NONE;
  const k = mo.scale;
  if (k <= 0.001) return { body: NONE, shade: NONE, light: NONE, trim: NONE };
  return { body: scaled(body0, k), shade: scaled(shade0, k), light: scaled(light0, k), trim: scaled(trim0, k) };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.scale}|${mo.round}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 300) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre : la forme au repos ; il ne bouge ni avec la lumière ni pendant les gestes (la forme rétrécit vers son centre). */
const frames = new Map<string, { x0: number; y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf({ ...m, ...UP_LEFT });
  let f = frames.get(key);
  if (!f) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of outline(m)) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
    f = { x0, y0, w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0) };
    if (frames.size > 400) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const FRAMES = 30;
const q = (x: number, n: number) => Math.round(x * n) / n;

function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  let scale = 1;
  if (has('pop')) {
    const t = q(clamp01(g('pop')), FRAMES);
    scale *= 1 - Math.pow(1 - t, 3);
  }
  if (has('pulse')) scale *= 1 - 0.08 * (0.5 - 0.5 * Math.cos(2 * Math.PI * q(frac(g('pulse')), FRAMES)));
  const round = has('ronde') ? q(frac(g('ronde')), FRAMES) : 0;
  return { scale: Math.round(scale * 1e4) / 1e4, round };
}

const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Direction vers la lumière : la lampe de la Scène vue depuis la forme, ou un côté choisi (en haut à gauche, en haut à droite). */
function lightOf(a: Anim, ctx: Context): { lx: number; ly: number } {
  const v = a.lightFrom;
  if (v === 'left') return UP_LEFT;
  if (v === 'right') return { lx: -UP_LEFT.lx, ly: UP_LEFT.ly };
  return ctx.light ? { lx: ctx.light.x, ly: ctx.light.y } : UP_LEFT;
}

const range = (key: string, name: string, title: string, def: number, min = 0, max = 1, reshape = true): Param => ({ key, name, title, type: 'range', min, max, def, reshape });

const STYLES: Preset[] = [
  { id: 'flat', name: 'Plat', set: { shade: 0, light: 0, border: 0, dots: 0 } },
  { id: 'relief', name: 'Relief', set: { shade: 0.35, light: 0.25, border: 0, dots: 0 } },
  { id: 'button', name: 'Bouton', set: { shade: 0.7, light: 0.5, border: 0.25, dots: 0 } },
  { id: 'badge', name: 'Badge', set: { shade: 0.2, light: 0, border: 0.35, dots: 0 } },
  { id: 'pearls', name: 'Perles', set: { shade: 0.2, light: 0.2, border: 0.45, dots: 18, dotSize: 0.55 } },
];

/** Les réglages de forme, puis ceux du style, communs à toutes. */
function paramsOf(K: Kind): Param[] {
  const shapeParams: Record<Kind['show'][number], Param> = {
    n: { key: 'n', name: 'Côtés', title: 'Nombre de côtés (de pointes, pour une étoile)', type: 'steps', min: 3, max: 12, def: K.n, reshape: true },
    inner: range('inner', 'Creux', 'Polygone à 0, étoile de plus en plus creusée ensuite', K.inner),
    turn: range('turn', 'Rotation', 'Tourne la forme (en degrés)', K.turn, -180, 180),
    stretch: range('stretch', 'Proportions', 'Plus large ou plus haute (de ¼ à 4 fois)', K.stretch, -1, 1),
    tilt: range('tilt', 'Inclinaison', 'Penche l’ovale (en degrés)', 0, -90, 90),
    round: range('round', 'Arrondi', 'Coins vifs ou arrondis', K.round),
  };
  return [
    ...K.show.map((k) => shapeParams[k]),
    { key: 'shade', name: 'Ombre', title: 'Largeur du bord à l’ombre (pièce « Ombre »)', type: 'range', min: 0, max: 1, def: 0 },
    { key: 'light', name: 'Reflet', title: 'Largeur du bord éclairé (pièce « Reflet »)', type: 'range', min: 0, max: 1, def: 0 },
    range('border', 'Liseré', 'Largeur du liseré le long du bord (pièce « Bord ») ; 0 = sans', STYLE.border),
    { key: 'dots', name: 'Perles', title: 'Nombre de perles le long du bord (pièce « Bord ») ; 0 = sans', type: 'steps', min: 0, max: 60, def: STYLE.dots, reshape: true },
    range('dotSize', 'Taille des perles', 'Taille des perles', STYLE.dotSize),
    { key: 'seed', name: 'Graine', title: 'Autre tirage des perles', type: 'steps', min: 1, max: 30, def: STYLE.seed, reshape: true },
    {
      key: 'lightFrom',
      name: 'Lumière',
      title: 'D’où vient la lumière : la lampe de la Scène (elle suit la lampe quand on la déplace), ou un côté fixe',
      type: 'choice',
      def: 'lamp',
      options: [
        { id: 'lamp', name: 'Lampe de la scène' },
        { id: 'left', name: 'Gauche' },
        { id: 'right', name: 'Droite' },
      ],
    },
  ];
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Une boîte calée sur un centre et une largeur, aux proportions de la forme. */
function boxAt(cx: number, cy: number, w: number, ratio: number) {
  const h = w / ratio;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/**
 * Forme tirée d'un contour fermé, selon ce qu'elle sait en lire : le centre et la taille toujours, puis ses proportions,
 * son inclinaison (ovale), ses côtés, son creux et sa rotation (polygone, étoile), l'arrondi de ses coins (rectangle :
 * d'après l'écart entre les coins de sa boîte et le trait).
 */
function readerFor(K: Kind) {
  return (a: Anim, g: GestureRead, ext: Extent) => {
    const set: Partial<Anim> = {};
    const bw = Math.max(1e-6, ext.x1 - ext.x0);
    const bh = Math.max(1e-6, ext.y1 - ext.y0);
    const e = g.ellipse;
    if (K.ellipse && !K.show.includes('stretch')) {
      // un rond : centré sur le contour, de sa taille moyenne
      const m = morphOf({ ...a, ...set }, K);
      const f = frameOf(m);
      return { set, box: boxAt(e.cx, e.cy, (bw + bh) / 2, f.w / f.h) };
    }
    if (K.ellipse) {
      set.stretch = r2(clamp(Math.log2(e.a / Math.max(1e-9, e.b)) / 2, -1, 1));
      let deg = (e.angle * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg < -90) deg += 180;
      set.tilt = Math.round(deg);
      const m = morphOf({ ...a, ...set }, K);
      const f = frameOf(m);
      // l'ovale a la taille du contour : son grand demi-axe vaut l'étendue du contour le long de son grand axe
      const k = e.a / Math.sqrt(aspOf(m.stretch));
      return { set, box: boxAt(e.cx, e.cy, f.w * k, f.w / f.h) };
    }
    const convex = g.corners.filter((c) => c.convex);
    const cx = (ext.x0 + ext.x1) / 2;
    const cy = (ext.y0 + ext.y1) / 2;
    if (K.show.includes('n') && convex.length >= 3) {
      const n = clamp(convex.length, 3, 12);
      set.n = n;
      // creux : les coins rentrants, rapportés aux saillants
      const dist = (p: Pt) => Math.hypot(p.x - e.cx, p.y - e.cy);
      const concave = g.corners.filter((c) => !c.convex);
      const ro = convex.reduce((s, c) => s + dist(c), 0) / convex.length;
      const ri = concave.length >= n - 1 ? concave.reduce((s, c) => s + dist(c), 0) / concave.length : ro * Math.cos(Math.PI / n);
      set.inner = r2(clamp01((1 - ri / ro / Math.cos(Math.PI / n)) / 0.85));
      // rotation : la pointe la plus proche du haut
      const top = convex.reduce((b, c) => (c.y < b.y ? c : b), convex[0]!);
      let deg = (Math.atan2(top.y - e.cy, top.x - e.cx) * 180) / Math.PI + 90;
      const sec = 360 / n;
      deg = ((((deg + sec / 2) % sec) + sec) % sec) - sec / 2;
      // à peine penché : droit (un polygone à main levée l'est presque toujours voulu)
      set.turn = Math.abs(deg) <= 12 ? 0 : Math.round(deg);
    }
    if (K.show.includes('round') && K.turn === 45) {
      // rectangle : l'arrondi d'après l'écart entre chaque coin de la boîte et le trait (√2 − 1 fois le rayon du congé)
      const near = (x: number, y: number) => g.pts.reduce((d, p) => Math.min(d, Math.hypot(p.x - x, p.y - y)), Infinity);
      const gap = (near(ext.x0, ext.y0) + near(ext.x1, ext.y0) + near(ext.x1, ext.y1) + near(ext.x0, ext.y1)) / 4;
      // un coin à main levée n'est jamais tout à fait vif : 1,5 % de la diagonale ne compte pas
      const r = Math.max(0, gap - 0.015 * Math.hypot(bw, bh)) / (Math.SQRT2 - 1);
      set.round = r2(clamp01(r / (Math.min(bw, bh) / 2)));
    }
    // proportions : celles de la boîte du contour, rapportées à celles de la forme non étirée
    if (K.show.includes('stretch')) {
      const f0 = frameOf(morphOf({ ...a, ...set, stretch: 0 }, K));
      set.stretch = r2(clamp(Math.log2(bw / bh / (f0.w / f0.h)) / 2, -1, 1));
    }
    const f = frameOf(morphOf({ ...a, ...set }, K));
    return { set, box: boxAt(cx, cy, bw, f.w / f.h) };
  };
}

function make(kind: string, name: string, K: Kind, sig: GestureSig, hint: string, size: number): Generator {
  const cut = (a: Anim, _phase: number, g: Progress, ctx: Context): string => {
    const m = { ...morphOf(a, K), ...lightOf(a, ctx) };
    const mo = motionOf(g, ctx);
    const part = typeof a.part === 'string' ? a.part : '';
    return cached(`bs|${kind}|${part}|${keyOf(m)}|${mo.scale}|${mo.round}`, () => {
      const f = frameOf(m);
      const b = built(m, mo);
      const geom = part === 'shade' ? b.shade : part === 'light' ? b.light : part === 'trim' ? b.trim : b.body;
      const rs = rings(geom).map((R) => R.map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h })));
      return ringsToPath(rs, 0.0003, 30, false);
    });
  };
  return {
    kind,
    name,
    cycle: 1,
    cycleName: 'Battement',
    cycleWhat: 'La forme bat doucement',
    presetName: 'Style',
    presets: STYLES,
    params: paramsOf(K),
    gestures: () => [
      { id: 'pop', name: 'Apparition', note: 'la forme grandit depuis son centre', len: 0.4, start: false },
      { id: 'pulse', name: 'Battement', note: 'la forme bat doucement', loop: true, cycle: 1, start: false },
      { id: 'ronde', name: 'Ronde', note: 'les perles tournent le long du bord', loop: true, cycle: 2, start: false },
    ],
    parts: [
      { id: 'body', name: 'Fond', tint: 0 },
      { id: 'shade', name: 'Ombre', tint: 0, blend: 'multiply' },
      { id: 'light', name: 'Reflet', tint: 0, blend: 'screen' },
      { id: 'trim', name: 'Bord', tint: 3 },
    ],
    cut,
    ratio: (a) => {
      const f = frameOf(morphOf(a, K));
      return f.w / f.h;
    },
    gesture: sig,
    lit: true,
    fromGesture: readerFor(K),
    hint,
    size,
  };
}

const STYLE_HINT = 'ombre, reflet, liseré et perles se règlent ensuite';

export const circle = make('circle', 'Rond', { ellipse: true, n: 0, turn: 0, round: 0, inner: 0, stretch: 0, show: [] }, { input: 'closed', extent: 'inside', rules: ['smooth', 'even'] }, `style, ${STYLE_HINT}`, 0.4);
export const oval = make('oval', 'Ovale', { ellipse: true, n: 0, turn: 0, round: 0, inner: 0, stretch: 0.35, show: ['stretch', 'tilt'] }, { input: 'closed', extent: 'inside', rules: ['smooth', 'long'] }, `proportions, inclinaison, ${STYLE_HINT}`, 0.45);
export const rounded = make('rounded', 'Rectangle arrondi', { ellipse: false, n: 4, turn: 45, round: 0.25, inner: 0, stretch: 0.2, show: ['stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['square'] }, `proportions, arrondi, ${STYLE_HINT}`, 0.45);
export const diamond = make('diamond', 'Losange', { ellipse: false, n: 4, turn: 0, round: 0.05, inner: 0, stretch: 0, show: ['stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['diagonal'] }, `proportions, arrondi, ${STYLE_HINT}`, 0.4);
export const polystar = make('polystar', 'Polygone, étoile', { ellipse: false, n: 5, turn: 0, round: 0.05, inner: 0.55, stretch: 0, show: ['n', 'inner', 'turn', 'stretch', 'round'] }, { input: 'closed', extent: 'inside', rules: ['cornered'] }, `côtés, creux, rotation, arrondi, ${STYLE_HINT}`, 0.4);
