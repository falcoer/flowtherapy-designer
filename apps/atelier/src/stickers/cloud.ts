import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '../cut';
import type { Extent, GestureRead } from '../gesture-match';
import type { Pt } from '../model';
import { scatterAlong, type Guide, type Repere } from '../scatter';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Param, type Preset, type Progress } from './kit';

/*
 * Nuage paramétrique : un contour (dessiné, ou un dôme par défaut) bordé de bouffées rondes posées tout autour par la
 * répartition commune. Les bouffées grossissent vers le haut (cumulus) selon le réglage Tour, la base peut être coupée à
 * plat. Trois pièces solidaires : le nuage, l'ombre (le dessous de chaque bouffée, côté opposé à la lumière) et le reflet
 * (le haut éclairé). L'ombre et le reflet sont le nuage moins lui-même décalé : ils suivent chaque bouffée.
 * Unité : la hauteur du contour vaut 1 ; y vers le bas.
 */

interface Morph {
  puffs: number;
  size: number;
  tower: number;
  flat: number;
  shade: number;
  light: number;
  chaos: number;
  seed: number;
  /** Direction vers la lumière (unitaire, y vers le bas) : l'ombre est du côté opposé, le reflet de son côté. */
  lx: number;
  ly: number;
  /** Contour lu dans un tracé : points « x,y » (unités : hauteur du contour = 1) ; vide = le dôme par défaut. */
  outline: string;
}

const DEF = { puffs: 11, size: 0.5, tower: 0.6, flat: 0.9, shade: 0.45, light: 0.35, chaos: 0.5, seed: 1 } as const;

/** Lumière par défaut : en haut à gauche. */
const UP_LEFT = { lx: -0.4472, ly: -0.8944 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));

function morphOf(a: Anim): Morph {
  return {
    puffs: Math.max(3, Math.min(40, Math.round(numOf(a, 'puffs', DEF.puffs)))),
    size: unit(a, 'size', DEF.size),
    tower: unit(a, 'tower', DEF.tower),
    flat: unit(a, 'flat', DEF.flat),
    shade: unit(a, 'shade', DEF.shade),
    light: unit(a, 'light', DEF.light),
    chaos: unit(a, 'chaos', DEF.chaos),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    ...UP_LEFT,
    outline: typeof a.outline === 'string' ? a.outline : '',
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');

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
function disc(cx: number, cy: number, r: number, n = 28): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n) }));
}

/** Contour fermé repris à pas égal (n points). */
export function resampleClosed(pts: Pt[], n: number): Pt[] {
  const P = [...pts, pts[0]!];
  const at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1]! + Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y));
  const L = at[at.length - 1]!;
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const s = (L * k) / n;
    while (j < P.length - 1 && at[j]! < s) j++;
    const t = (s - at[j - 1]!) / Math.max(1e-9, at[j]! - at[j - 1]!);
    out.push({ x: P[j - 1]!.x + (P[j]!.x - P[j - 1]!.x) * t, y: P[j - 1]!.y + (P[j]!.y - P[j - 1]!.y) * t });
  }
  return out;
}

/** Le contour de base : celui du tracé, sinon un dôme deux fois plus large que haut, plus plat dessous. */
function outlineOf(m: Morph): Pt[] {
  const pts = m.outline
    ? m.outline
        .split(';')
        .map((s) => s.split(',').map(Number))
        .filter((v) => v.length === 2 && v.every(Number.isFinite))
        .map(([x, y]) => ({ x: x!, y: y! }))
    : [];
  if (pts.length >= 8) return pts;
  return Array.from({ length: 48 }, (_, i) => {
    const t = (2 * Math.PI * i) / 48;
    const s = Math.sin(t);
    return { x: 1 + 0.95 * Math.cos(t), y: 0.5 - s * (s > 0 ? 0.5 : 0.3) };
  });
}

/** Contour fermé vu comme un guide : repère (tangente, normale vers l'extérieur) à une abscisse. */
function closedGuide(pts: Pt[]): Guide<Repere> {
  const n = pts.length;
  const at = [0];
  for (let i = 1; i <= n; i++) at.push(at[i - 1]! + Math.hypot(pts[i % n]!.x - pts[i - 1]!.x, pts[i % n]!.y - pts[i - 1]!.y));
  // sens du contour : la normale « à gauche » pointe dehors pour un contour tournant dans le sens indirect (y vers le bas)
  let area = 0;
  for (let i = 0; i < n; i++) area += pts[i]!.x * pts[(i + 1) % n]!.y - pts[(i + 1) % n]!.x * pts[i]!.y;
  const out = area > 0 ? 1 : -1;
  return {
    length: at[n]!,
    at(s: number) {
      const L = at[n]!;
      const u = ((s % L) + L) % L;
      let i = 1;
      while (i < n && at[i]! < u) i++;
      const a = pts[i - 1]!;
      const b = pts[i % n]!;
      const d = Math.max(1e-9, at[i]! - at[i - 1]!);
      const t = (u - at[i - 1]!) / d;
      const tx = (b.x - a.x) / d;
      const ty = (b.y - a.y) / d;
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, t: { x: tx, y: ty }, n: { x: ty * out, y: -tx * out }, s: u };
    },
  };
}

interface Motion {
  /** Respiration : avancée de la boucle (0..1) ; -1 = au repos. */
  breathe: number;
  /** Formation : 0 (rien) à 1 (formé). */
  form: number;
}
const REST: Motion = { breathe: -1, form: 1 };
/** Toutes les bouffées au plus gonflé de la respiration : l'enveloppe qui fixe le cadre. */
const FULL = -2;

interface Built {
  body: MultiPolygon;
  shade: MultiPolygon;
  light: MultiPolygon;
}

function build(m: Morph, mo: Motion): Built {
  const C = outlineOf(m);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of C) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  const H = Math.max(1e-6, y1 - y0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const g = closedGuide(C);
  // bouffées : chacune pousse la suivante d'un peu moins que son diamètre, le contour est toujours couvert ;
  // leur taille moyenne vient du nombre demandé, elles grossissent vers le haut (Tour)
  const R0 = g.length / (m.puffs * 1.4);
  type Puff = { f: Repere; r: number; ph: number };
  const placed = scatterAlong<Repere, Puff>(g, {
    step: (_f, it: Puff) => it.r * 1.4,
    jitter: [1 - 0.25 * m.chaos, 0.4 * m.chaos],
    seed: m.seed,
    max: 80,
    make: (f, d) => {
      const up = clamp01((y1 - f.p.y) / H);
      const r = R0 * (1 + m.tower * (up - 0.35)) * (1 + m.chaos * 0.6 * (d.shape() - 0.5));
      return { f, r, ph: d.warp() };
    },
  }).filter(({ item: { f } }) => f.n.y < 1.05 - 1.3 * m.flat);
  const n = Math.max(1, placed.length);
  const discs: MultiPolygon[] = placed.map(({ item: { f, r, ph } }, k) => {
    let rr = r;
    if (mo.breathe >= 0) rr *= 1 + 0.07 * Math.sin(2 * Math.PI * (mo.breathe + ph));
    else if (mo.breathe === FULL) rr *= 1.07;
    // formation : les bouffées naissent l'une après l'autre en faisant le tour
    rr *= clamp01(mo.form * 1.6 - (k / n) * 0.6);
    if (rr < 1e-4) return NONE;
    // Gonflement : le centre rentre dans le contour (festons doux) ou se pose dessus (grosses bouffées)
    const inset = 0.75 - 0.65 * m.size;
    const c = { x: f.p.x - f.n.x * rr * inset, y: f.p.y - f.n.y * rr * inset };
    return [ring(disc(c.x, c.y, rr))];
  });
  const fk = clamp01(mo.form * 1.25);
  const core: MultiPolygon = fk > 0.01 ? [ring(C.map((p) => ({ x: cx + (p.x - cx) * fk, y: cy + (p.y - cy) * fk })))] : NONE;
  let body = uni([core, ...discs]);
  // base plate : coupée sous le contour (à plat tout à fait), ou laissée bouffante
  if (m.flat > 0.01) {
    // le niveau plat : là où le contour atteint 82 % de sa largeur en remontant du bas (tout en bas pour une base déjà plate)
    const widthAt = (y: number) => {
      const xs: number[] = [];
      for (let i = 0; i < C.length; i++) {
        const [a, b] = [C[i]!, C[(i + 1) % C.length]!];
        if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
      return xs.length >= 2 ? Math.max(...xs) - Math.min(...xs) : 0;
    };
    let yFlat = y1;
    while (yFlat > cy && widthAt(yFlat) < 0.82 * (x1 - x0)) yFlat -= H / 60;
    const cut = yFlat + (1 - m.flat) * (y1 - yFlat + R0 * 1.5);
    body = inter(body, [ring([{ x: x0 - 5, y: y0 - 5 }, { x: x1 + 5, y: y0 - 5 }, { x: x1 + 5, y: cut }, { x: x0 - 5, y: cut }])]);
  }
  // lumière en haut à gauche (à droite en miroir) : l'ombre est ce qui dépasse en bas à l'opposé, le reflet en haut
  // l'ombre : ce qui dépasse quand on pousse le nuage vers la lumière ; le reflet : quand on le pousse à l'opposé
  const ds = (0.04 + 0.22 * m.shade) * R0 * 1.6;
  const dl = (0.03 + 0.15 * m.light) * R0 * 1.6;
  const shade = m.shade > 0.01 ? minus(body, shift(body, m.lx * ds, m.ly * ds)) : NONE;
  const light = m.light > 0.01 ? minus(body, shift(body, -m.lx * dl, -m.ly * dl)) : NONE;
  return { body, shade, light };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.breathe}|${mo.form}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre : le nuage avec toutes ses bouffées au plus gonflé de la respiration (+7 %). Il ne bouge pas pendant les gestes. */
const frames = new Map<string, { x0: number; y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const pg of built(m, { breathe: FULL, form: 1 }).body) for (const [x, y] of pg[0]!) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1];
    f = { x0, y0, w: x1 - x0, h: y1 - y0 };
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const BREATHE_FRAMES = 24;
const FORM_FRAMES = 24;
const q = (x: number, n: number) => Math.round(x * n) / n;

function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const breathe = has('breathe') ? q(frac(g('breathe')), BREATHE_FRAMES) % 1 : -1;
  const form = has('form') ? q(clamp01(g('form')), FORM_FRAMES) : 1;
  return { breathe, form };
}

const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Direction vers la lumière : la lampe de la Scène vue depuis le nuage, ou un côté choisi (en haut à gauche, en haut à droite). */
function lightOf(a: Anim, ctx: Context): { lx: number; ly: number } {
  const v = a.lightFrom;
  if (v === 'left') return UP_LEFT;
  if (v === 'right' || (v === undefined && numOf(a, 'mirror', 0))) return { lx: -UP_LEFT.lx, ly: UP_LEFT.ly };
  return ctx.light ? { lx: ctx.light.x, ly: ctx.light.y } : UP_LEFT;
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = { ...morphOf(a), ...lightOf(a, ctx) };
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`cl|${part}|${keyOf(m)}|${mo.breathe}|${mo.form}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'shade' ? b.shade : part === 'light' ? b.light : b.body;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0003, 30, false);
  });
}

const shape = (key: string, name: string, title: string, def: number): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });

const PRESETS: Preset[] = [
  { id: 'cumulus', name: 'Cumulus', set: { puffs: 11, size: 0.5, tower: 0.6, flat: 0.9, shade: 0.45, light: 0.35, chaos: 0.5 } },
  { id: 'cartoon', name: 'Dessin animé', set: { puffs: 7, size: 0.75, tower: 0.2, flat: 0, shade: 0.3, light: 0.5, chaos: 0.15 } },
  { id: 'sheep', name: 'Mouton', set: { puffs: 24, size: 0.18, tower: 0, flat: 0, shade: 0.25, light: 0.2, chaos: 0.6 } },
  { id: 'storm', name: 'Orage', set: { puffs: 14, size: 0.6, tower: 1, flat: 1, shade: 0.9, light: 0.1, chaos: 0.7 } },
  { id: 'stratus', name: 'Brume', set: { puffs: 18, size: 0.12, tower: 0.1, flat: 0.9, shade: 0.2, light: 0.15, chaos: 0.35 } },
  { id: 'print', name: 'Estampe', set: { puffs: 9, size: 0.45, tower: 0.4, flat: 1, shade: 0, light: 0.6, chaos: 0 } },
];

/**
 * Nuage tiré d'un contour fermé : le trait devient le contour du nuage (repris à pas égal, dans l'unité « hauteur du trait »),
 * ses renflements restent les siens et se bordent de bouffées ; une base dessinée à plat donne une base plate.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const Hpx = Math.max(1e-6, ext.y1 - ext.y0);
  const C = resampleClosed(g.pts, 64);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const outline = C.map((p) => `${r3((p.x - ext.x0) / Hpx)},${r3((p.y - ext.y0) / Hpx)}`).join(';');
  // base plate : la part de la largeur où le trait longe le bas (à moins de 8 % de la hauteur)
  const low = C.filter((p) => ext.y1 - p.y < 0.08 * Hpx);
  const span = low.length ? (Math.max(...low.map((p) => p.x)) - Math.min(...low.map((p) => p.x))) / Math.max(1e-6, ext.x1 - ext.x0) : 0;
  const flat = Math.round(clamp01((span - 0.15) / 0.45) * 100) / 100;
  // le nombre de bouffées suit le tour du contour (un nuage allongé en a plus)
  let L = 0;
  for (let i = 0; i < C.length; i++) L += Math.hypot(C[(i + 1) % C.length]!.x - C[i]!.x, C[(i + 1) % C.length]!.y - C[i]!.y);
  const puffs = Math.max(5, Math.min(30, Math.round((L / Hpx) * 2.2)));
  const set: Partial<Anim> = { outline, flat, puffs };
  const f = frameOf(morphOf({ ...a, ...set }));
  return { set, box: { x: ext.x0 + f.x0 * Hpx, y: ext.y0 + f.y0 * Hpx, w: f.w * Hpx, h: f.h * Hpx } };
}

export const cloud: Generator = {
  kind: 'cloud',
  name: 'Nuage',
  cycle: 1,
  cycleName: 'Respiration',
  cycleWhat: 'Les bouffées gonflent et dégonflent tour à tour',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    { key: 'puffs', name: 'Bouffées', title: 'Nombre de bouffées autour du contour', type: 'steps', min: 3, max: 40, def: DEF.puffs, reshape: true },
    shape('size', 'Gonflement', 'Festons doux ou grosses bouffées qui débordent du contour', DEF.size),
    shape('tower', 'Tour', 'Bouffées égales, ou plus grosses vers le haut (cumulus, orage)', DEF.tower),
    shape('flat', 'Base plate', 'Dessous bouffant ou coupé à plat', DEF.flat),
    { key: 'shade', name: 'Ombre', title: 'Épaisseur de l’ombre sous les bouffées (pièce « Ombre »)', type: 'range', min: 0, max: 1, def: DEF.shade },
    { key: 'light', name: 'Reflet', title: 'Épaisseur du reflet sur le haut des bouffées (pièce « Reflet »)', type: 'range', min: 0, max: 1, def: DEF.light },
    shape('chaos', 'Aléatoire', 'Écarts de taille et de place d’une bouffée à l’autre', DEF.chaos),
    { key: 'seed', name: 'Graine', title: 'Autre tirage des bouffées', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
    {
      key: 'lightFrom',
      name: 'Lumière',
      title: 'D’où vient la lumière : la lampe de la Scène (elle suit la lampe quand on la déplace), ou un côté fixe',
      type: 'choice',
      def: 'lamp',
      // un ancien document « miroir » sans ce choix garde sa lumière à droite : le réglage l'affiche ainsi
      read: (a) => (typeof a.lightFrom === 'string' ? a.lightFrom : numOf(a, 'mirror', 0) ? 'right' : 'lamp'),
      options: [
        { id: 'lamp', name: 'Lampe de la scène' },
        { id: 'left', name: 'Gauche' },
        { id: 'right', name: 'Droite' },
      ],
    },
  ],
  gestures: () => [
    { id: 'breathe', name: 'Respiration', note: 'les bouffées gonflent tour à tour', loop: true, cycle: 1, start: false },
    { id: 'form', name: 'Formation', note: 'les bouffées naissent en faisant le tour', len: 0.5, start: false },
  ],
  parts: [
    { id: 'body', name: 'Nuage', tint: 0 },
    { id: 'shade', name: 'Ombre', tint: 0, blend: 'multiply' },
    { id: 'light', name: 'Reflet', tint: 0, blend: 'screen' },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // une surface fermée, bouffante de préférence ; le nuage épouse le contour tracé
  gesture: { input: 'closed', extent: 'inside', rules: ['puffy'] },
  lit: true,
  fromGesture,
  hint: 'style, nombre et taille des bouffées, base plate, ombre et reflet se règlent ensuite',
  size: 0.6,
};
