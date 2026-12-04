import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { cached, numOf, type Anim, type Context, type Generator, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Arche paramétrique : une voûte posée sur deux piliers. L'intrados (le dessous de la voûte) va du plein cintre à
 * l'ogive (deux arcs qui se rejoignent en pointe) et se règle en hauteur, des ponts surbaissés aux arcs gothiques élancés.
 * L'arche est un anneau d'épaisseur constante autour de l'ouverture, ou une ouverture percée dans un mur ; pleine, elle
 * devient une stèle. Les claveaux (les pierres de la voûte) se découpent le long de l'intrados, la clé coiffe le sommet.
 * Quatre pièces solidaires : la pierre, l'ombre (la face intérieure de la voûte du côté de la lumière), les claveaux, la clé.
 * Unité : l'ouverture mesure 1 de large ; y vers le bas, le sol à y = 0.
 */

interface Morph {
  rise: number;
  point: number;
  legs: number;
  thick: number;
  stones: number;
  key: number;
  wear: number;
  filled: number;
  wall: number;
  shade: number;
  seed: number;
  /** Direction vers la lumière (unitaire, y vers le bas). */
  lx: number;
  ly: number;
}

const DEF = { rise: 0.42, point: 0, legs: 0.3, thick: 0.35, stones: 11, key: 0.5, wear: 0.1, filled: 0, wall: 0, shade: 0.5, seed: 1 } as const;
const UP_LEFT = { lx: -0.4472, ly: -0.8944 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));

function morphOf(a: Anim): Morph {
  return {
    rise: unit(a, 'rise', DEF.rise),
    point: unit(a, 'point', DEF.point),
    legs: unit(a, 'legs', DEF.legs),
    thick: unit(a, 'thick', DEF.thick),
    stones: Math.max(0, Math.min(25, Math.round(numOf(a, 'stones', DEF.stones)))),
    key: unit(a, 'key', DEF.key),
    wear: unit(a, 'wear', DEF.wear),
    filled: numOf(a, 'filled', DEF.filled) ? 1 : 0,
    wall: numOf(a, 'wall', DEF.wall) ? 1 : 0,
    shade: unit(a, 'shade', DEF.shade),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    ...UP_LEFT,
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');

/** Mesures en unités : hauteur de la voûte (intrados), piliers, épaisseur. */
const riseOf = (rise: number) => 0.12 + 0.9 * rise;
const legsOf = (legs: number) => 2.5 * legs;
const thickOf = (thick: number) => 0.04 + 0.4 * thick;

/** Tirage pseudo-aléatoire reproductible (mulberry32). */
function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- outils de contour ---

const NONE: MultiPolygon = [];
const ring = (R: Pt[]): Polygon => [[...R.map((p) => [p.x, p.y] as [number, number]), [R[0]!.x, R[0]!.y]]];
const rect = (x0: number, y0: number, x1: number, y1: number): MultiPolygon => [ring([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])];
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
const scale = (g: MultiPolygon, k: number): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => [x * k, y * k] as [number, number])));

// --- la voûte ---

/** Un point de l'intrados, sa normale vers l'extérieur de l'ouverture et sa place le long de la voûte (0 au pied gauche, 1 au pied droit). */
interface Ip {
  p: Pt;
  n: Pt;
  s: number;
}

/**
 * L'intrados, du pied gauche au pied droit : chaque moitié est un arc de cercle centré sur l'horizontale des naissances
 * (rayon 0,5 = plein cintre, plus grand = ogive), étiré à la hauteur voulue. Les deux moitiés ont chacune leur normale au
 * sommet : la pointe d'une ogive reste vive.
 */
function intrados(m: Morph): { left: Ip[]; right: Ip[]; P: number; h: number; len: number } {
  const P = legsOf(m.legs);
  const h = riseOf(m.rise);
  const R = 0.5 + 1.5 * m.point;
  const top = Math.sqrt(R - 0.25);
  const c = 0.5 - R;
  const pMax = Math.acos(Math.max(-1, Math.min(1, (R - 0.5) / R)));
  const N = 40;
  // moitié droite, du sommet au pied
  const half: Pt[] = Array.from({ length: N + 1 }, (_, i) => {
    const phi = pMax * (1 - i / N);
    return { x: Math.max(0, c + R * Math.cos(phi)), y: -P - (h * R * Math.sin(phi)) / top };
  });
  half[0] = { x: 0, y: half[0]!.y };
  half[N] = { x: 0.5, y: -P };
  const right = half;
  const left = half.map((q) => ({ x: -q.x, y: q.y })).reverse();
  const withNormals = (pts: Pt[]): Array<{ p: Pt; n: Pt }> =>
    pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const L = Math.hypot(dx, dy) || 1;
      return { p, n: { x: dy / L, y: -dx / L } };
    });
  const L = withNormals(left);
  const Rr = withNormals(right);
  // place le long de la voûte (longueur d'arc)
  const all = [...L, ...Rr.slice(1)];
  const acc = [0];
  for (let i = 1; i < all.length; i++) acc.push(acc[i - 1]! + Math.hypot(all[i]!.p.x - all[i - 1]!.p.x, all[i]!.p.y - all[i - 1]!.p.y));
  const tot = acc[acc.length - 1] || 1;
  const sOf = (i: number) => acc[i]! / tot;
  return {
    left: L.map((q, i) => ({ ...q, s: sOf(i) })),
    right: Rr.map((q, i) => ({ ...q, s: sOf(i + L.length - 1) })),
    P,
    h,
    len: tot,
  };
}

/** Le pas de la voûte entre s0 et s1, de l'intrados (décalé de `d0`) à l'extrados (décalé de `d1`), en suivant les normales. */
function band(arc: Ip[], s0: number, s1: number, d0: number, d1: number | ((s: number) => number)): Pt[] | null {
  if (s1 - s0 < 1e-6) return null;
  const pick: Ip[] = [];
  const at = (s: number): Ip => {
    for (let i = 1; i < arc.length; i++)
      if (arc[i]!.s >= s) {
        const [a, b] = [arc[i - 1]!, arc[i]!];
        const t = (s - a.s) / Math.max(1e-9, b.s - a.s);
        const n = { x: a.n.x + (b.n.x - a.n.x) * t, y: a.n.y + (b.n.y - a.n.y) * t };
        const l = Math.hypot(n.x, n.y) || 1;
        return { p: { x: a.p.x + (b.p.x - a.p.x) * t, y: a.p.y + (b.p.y - a.p.y) * t }, n: { x: n.x / l, y: n.y / l }, s };
      }
    return arc[arc.length - 1]!;
  };
  pick.push(at(s0));
  for (const q of arc) if (q.s > s0 && q.s < s1) pick.push(q);
  pick.push(at(s1));
  const D1 = typeof d1 === 'number' ? () => d1 : d1;
  const inner = pick.map((q) => ({ x: q.p.x + q.n.x * d0, y: q.p.y + q.n.y * d0 }));
  const outer = pick.map((q) => ({ x: q.p.x + q.n.x * D1(q.s), y: q.p.y + q.n.y * D1(q.s) }));
  return [...inner, ...outer.reverse()];
}

/** Morceaux d'anneau entre s0 et s1, sur les deux moitiés (la pointe d'une ogive : son onglet). */
function ringPart(I: ReturnType<typeof intrados>, s0: number, s1: number, d0: number, d1: number | ((s: number) => number)): MultiPolygon {
  const mid = I.left[I.left.length - 1]!.s;
  const out: MultiPolygon[] = [];
  const l = band(I.left, s0, Math.min(s1, mid), d0, d1);
  const r = band(I.right, Math.max(s0, mid), s1, d0, d1);
  if (l) out.push([ring(l)]);
  if (r) out.push([ring(r)]);
  // onglet de la pointe : les deux extrados se rejoignent au-dessus du sommet
  if (s0 <= mid && s1 >= mid) {
    const a = I.left[I.left.length - 1]!;
    const b = I.right[0]!;
    const d = typeof d1 === 'number' ? d1 : d1(mid);
    const nx = a.n.x + b.n.x;
    const ny = a.n.y + b.n.y;
    const q = (nx * nx + ny * ny) / 2;
    if (Math.abs(a.n.x - b.n.x) > 1e-3 && q > 1e-3) {
      const k = Math.min(1.5 * d, d / q);
      const c = a.p;
      const tip = { x: c.x + nx * k, y: c.y + ny * k };
      out.push([ring([{ x: c.x + a.n.x * d0, y: c.y + a.n.y * d0 }, { x: c.x + a.n.x * d, y: c.y + a.n.y * d }, tip, { x: c.x + b.n.x * d, y: c.y + b.n.y * d }])]);
    }
  }
  return uni(out);
}

interface Motion {
  /** Construction : les piliers montent, puis les claveaux se posent d'un pied à l'autre, la clé en dernier. */
  build: number;
  /** Ouverture : la baie grandit depuis le sol, au milieu. */
  open: number;
}
const REST: Motion = { build: 1, open: 1 };

interface Built {
  body: MultiPolygon;
  shade: MultiPolygon;
  stones: MultiPolygon;
  key: MultiPolygon;
}

function build(m: Morph, mo: Motion): Built {
  const I = intrados(m);
  const t = thickOf(m.thick);
  const { P, h } = I;
  const arc = [...I.left, ...I.right.slice(1)];
  const opening: MultiPolygon = [ring([...arc.map((q) => q.p), { x: 0.5, y: 0 }, { x: -0.5, y: 0 }])];
  const hole = scale(opening, mo.open);
  const bt = mo.build;
  const solid = m.wall || m.filled;
  // jusqu'où la voûte est posée : les piliers d'abord (35 % du geste), puis les deux moitiés vers le sommet
  const legUp = solid ? 1 : clamp01(bt / 0.35);
  const reach = solid ? 1 : clamp01((bt - 0.35) / 0.6);
  const sIn = (s: number) => 2 * Math.min(s, 1 - s) <= reach + 1e-9;

  // la clé
  const nEff = Math.max(m.stones, 7);
  const kw = m.key > 0.01 ? (0.5 / nEff) * (1 + 0.6 * m.key) : 0;
  let key = kw && (solid || bt >= 0.999) ? ringPart(I, 0.5 - kw, 0.5 + kw, -0.08 * t * m.key, t * (1 + 0.45 * m.key)) : NONE;

  // la pierre : anneau et piliers, ou mur percé ; pleine, l'ouverture est bouchée
  let body: MultiPolygon;
  const top = -P - h - t * (1 + 0.45 * m.key);
  if (m.wall) {
    const wm = t * 1.8;
    body = minus(rect(-0.5 - wm, top - t * 0.6, 0.5 + wm, 0), hole);
  } else {
    // piliers montés jusqu'à la voûte : ils s'y enfoncent un peu, pas de joint visible à la naissance
    const lt = -P * legUp - (legUp >= 1 ? 0.01 : 0);
    const legs = uni([rect(-0.5 - t, lt, -0.5, 0), rect(0.5, lt, 0.5 + t, 0)]);
    const vault = reach > 0 ? uni(arcPieces(I, t, reach)) : NONE;
    body = uni([legs, vault]);
  }
  // pleine : l'ouverture est bouchée ; pendant l'ouverture, le bouchon se creuse depuis le sol
  const plug = m.filled ? opening : mo.open < 0.999 ? minus(opening, hole) : NONE;
  if (plug.length) body = uni([body, plug]);
  body = uni([body, key]);
  // un mur ou une stèle montent du sol pendant la construction
  if (solid && bt < 0.999) {
    const rising = rect(-10, (top - t) * bt, 10, 0.01);
    body = inter(body, rising);
    key = inter(key, rising);
  }

  // les claveaux : la voûte découpée en pierres égales (bougées par l'usure), séparées par des joints
  let stones = NONE;
  if (m.stones > 0) {
    const r = rng(m.seed);
    const n = m.stones;
    const cuts = Array.from({ length: n + 1 }, (_, k) => (k === 0 || k === n ? k / n : k / n + (m.wear * 0.35 * (r() - 0.5)) / n));
    const gap = (0.008 + 0.02 * m.wear) * (1 + t);
    const pieces: MultiPolygon[] = [];
    for (let k = 0; k < n; k++) {
      const [a, b] = [cuts[k]!, cuts[k + 1]!];
      const c = (a + b) / 2;
      const out = t * (1 - 0.06 - m.wear * 0.25 * r());
      if (!solid && !sIn(c)) continue;
      const js = (0.5 * gap) / I.len;
      pieces.push(ringPart(I, a + js, b - js, gap, out));
    }
    stones = inter(minus(uni(pieces), key), body);
  }

  // ombre : la face intérieure de la voûte du côté de la lumière (elle regarde à l'opposé) ; une stèle pleine : son bord à l'ombre
  let shade = NONE;
  if (m.shade > 0.01) {
    const ds = (0.1 + 0.9 * m.shade) * Math.max(t, 0.12) * 0.9;
    const raw = m.filled || mo.open < 0.02 ? minus(body, shift(body, m.lx * ds * 0.6, m.ly * ds * 0.6)) : inter(body, shift(hole, m.lx * ds, m.ly * ds));
    // rien sur le sol : l'arche y est posée
    shade = inter(raw, rect(-10, -100, 10, -0.004 - 0.6 * Math.max(0, -m.ly) * ds));
  }
  return { body, shade, stones, key };
}

/** La voûte posée jusqu'à `reach` (0..1) depuis chaque pied, en morceaux. */
function arcPieces(I: ReturnType<typeof intrados>, t: number, reach: number): MultiPolygon[] {
  if (reach >= 0.999) return [ringPart(I, 0, 1, 0, t)];
  const r = reach / 2;
  return [ringPart(I, 0, r, 0, t), ringPart(I, 1 - r, 1, 0, t)];
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.build}|${mo.open}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre : la pierre au repos, du haut de la clé au sol. Il ne bouge pas pendant les gestes. */
const frames = new Map<string, { x0: number; y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf({ ...m, ...UP_LEFT, shade: 0 });
  let f = frames.get(key);
  if (!f) {
    const b = built({ ...m, ...UP_LEFT, shade: 0 }, REST);
    let [x0, x1, y0] = [Infinity, -Infinity, 0];
    for (const pg of b.body)
      for (const [x, y] of pg[0]!) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
      }
    if (!Number.isFinite(x0)) [x0, x1, y0] = [-0.6, 0.6, -1];
    f = { x0, y0, w: x1 - x0, h: -y0 };
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const FRAMES = 24;
const q = (x: number, n: number) => Math.round(x * n) / n;

function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const b = has('build') ? q(clamp01(g('build')), FRAMES) : 1;
  const o = has('open') ? q(clamp01(g('open')), FRAMES) : 1;
  return { build: b, open: 1 - Math.pow(1 - o, 2) };
}

const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Direction vers la lumière : la lampe de la Scène vue depuis l'arche, ou un côté choisi (en haut à gauche, en haut à droite). */
function lightOf(a: Anim, ctx: Context): { lx: number; ly: number } {
  const v = a.lightFrom;
  if (v === 'left') return UP_LEFT;
  if (v === 'right') return { lx: -UP_LEFT.lx, ly: UP_LEFT.ly };
  return ctx.light ? { lx: ctx.light.x, ly: ctx.light.y } : UP_LEFT;
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = { ...morphOf(a), ...lightOf(a, ctx) };
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`ar|${part}|${keyOf(m)}|${mo.build}|${mo.open}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'shade' ? b.shade : part === 'stones' ? b.stones : part === 'key' ? b.key : b.body;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0003, 30, false);
  });
}

const shape = (key: string, name: string, title: string, def: number): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });

const PRESETS: Preset[] = [
  { id: 'roman', name: 'Romane', set: { rise: 0.42, point: 0, legs: 0.3, thick: 0.35, stones: 11, key: 0.5, wear: 0.1, filled: 0, wall: 0 } },
  { id: 'gothic', name: 'Gothique', set: { rise: 0.8, point: 0.6, legs: 0.45, thick: 0.22, stones: 13, key: 0.2, wear: 0.05, filled: 0, wall: 0 } },
  { id: 'bridge', name: 'Pont', set: { rise: 0.12, point: 0, legs: 0.12, thick: 0.3, stones: 15, key: 0.3, wear: 0.15, filled: 0, wall: 0 } },
  { id: 'door', name: 'Porte', set: { rise: 0.42, point: 0, legs: 0.55, thick: 0.3, stones: 9, key: 0.4, wear: 0, filled: 0, wall: 1 } },
  { id: 'stele', name: 'Stèle', set: { rise: 0.42, point: 0, legs: 0.35, thick: 0.08, stones: 0, key: 0, wear: 0, filled: 1, wall: 0 } },
  { id: 'ruin', name: 'Ruine', set: { rise: 0.42, point: 0.1, legs: 0.4, thick: 0.4, stones: 9, key: 0.3, wear: 0.9, filled: 0, wall: 0 } },
];

/**
 * Arche tirée d'un tracé : la bosse du trait est la voûte (sa vivacité règle la pointe), les jambes du trait les piliers.
 * Le trait suit le dehors de l'arche : sa largeur donne celle de l'arche, l'épaisseur de départ se retranche pour l'ouverture.
 * La naissance de la voûte est là où le trait atteint presque toute sa largeur ; les piliers descendent jusqu'aux pieds du
 * trait (ou jusqu'à la marge du bas quand les pieds en sont tout près).
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const W = Math.max(1e-6, ext.x1 - ext.x0);
  const b = g.bumps[0] ?? { x0: ext.x0, x1: ext.x1, xc: (ext.x0 + ext.x1) / 2, yc: g.bounds.y0, sharp: 0.3 };
  const m0 = morphOf(a);
  const t = thickOf(m0.thick);
  const u = W / (1 + 2 * t);
  // naissance : sur chaque côté, le premier point (en descendant du sommet) qui touche presque le bord du trait
  const ic = g.pts.reduce((k, p, i) => (p.y < g.pts[k]!.y ? i : k), 0);
  const edge = (side: -1 | 1) => {
    const lim = side < 0 ? g.bounds.x0 + 0.04 * W : g.bounds.x1 - 0.04 * W;
    for (let i = ic; i >= 0 && i < g.pts.length; i += side) if (side < 0 ? g.pts[i]!.x <= lim : g.pts[i]!.x >= lim) return g.pts[i]!.y;
    return side < 0 ? g.pts[0]!.y : g.pts[g.pts.length - 1]!.y;
  };
  const yS = Math.min(ext.y1, (edge(-1) + edge(1)) / 2);
  const hIn = Math.max(0.12, (yS - b.yc) / u - t);
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const set: Partial<Anim> = {
    rise: r2(clamp01((hIn - 0.12) / 0.9)),
    point: r2(pointOf(g, ic, (W / 2) * 0.25, Math.max(1e-6, yS - b.yc))),
    legs: r2(clamp01((ext.y1 - yS) / u / 2.5)),
  };
  const f = frameOf(morphOf({ ...a, ...set }));
  const k = W / f.w;
  return { set, box: { x: ext.x0, y: ext.y1 - f.h * k, w: W, h: f.h * k } };
}

/** Chute relative de l'intrados à un quart de demi-ouverture du sommet, pour une pointe donnée (0 = plein cintre). */
function dropOf(p: number) {
  const R = 0.5 + 1.5 * p;
  const top = Math.sqrt(R - 0.25);
  return (top - Math.sqrt(R * R - (0.125 - (0.5 - R)) ** 2)) / top;
}
/**
 * Pointe lue dans le trait : on mesure de combien le trait descend à un quart de demi-largeur de part et d'autre du sommet,
 * rapporté à la hauteur de la voûte, et on prend la pointe dont l'intrados descend autant.
 */
function pointOf(g: GestureRead, ic: number, dx: number, hr: number) {
  const top = g.pts[ic]!;
  const yAt = (side: -1 | 1) => {
    for (let i = ic; i + side >= 0 && i + side < g.pts.length; i += side) {
      const [a, b] = [g.pts[i]!, g.pts[i + side]!];
      if (Math.abs(b.x - top.x) >= dx) {
        const t = (dx - Math.abs(a.x - top.x)) / Math.max(1e-9, Math.abs(b.x - a.x));
        return a.y + (b.y - a.y) * clamp01(t);
      }
    }
    return top.y;
  };
  const rel = ((yAt(-1) + yAt(1)) / 2 - top.y) / hr;
  let best = 0;
  for (let k = 0; k <= 50; k++) if (Math.abs(dropOf(k / 50) - rel) < Math.abs(dropOf(best) - rel)) best = k / 50;
  return best;
}

export const arch: Generator = {
  kind: 'arch',
  name: 'Arche',
  cycle: 2,
  cycleName: 'Construction',
  cycleWhat: 'Les piliers montent, les claveaux se posent jusqu’à la clé',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    shape('rise', 'Voûte', 'Hauteur de la voûte : du pont surbaissé à l’arc élancé', DEF.rise),
    shape('point', 'Pointe', 'Du plein cintre à l’ogive', DEF.point),
    shape('legs', 'Piliers', 'Hauteur des piliers sous la voûte', DEF.legs),
    shape('thick', 'Épaisseur', 'Épaisseur de la voûte et des piliers', DEF.thick),
    { key: 'stones', name: 'Claveaux', title: 'Nombre de pierres de la voûte (pièce « Claveaux ») ; 0 = sans', type: 'steps', min: 0, max: 25, def: DEF.stones, reshape: true },
    shape('key', 'Clé', 'Taille de la clé de voûte, qui dépasse au sommet (pièce « Clé ») ; 0 = sans', DEF.key),
    shape('wear', 'Usure', 'Pierres inégales, joints marqués', DEF.wear),
    { key: 'wall', name: 'Mur', title: 'L’ouverture est percée dans un mur au lieu d’une arche seule', type: 'check', on: 1, off: 0, def: DEF.wall, reshape: true },
    { key: 'filled', name: 'Pleine', title: 'L’ouverture est bouchée : une stèle, une fenêtre aveugle', type: 'check', on: 1, off: 0, def: DEF.filled, reshape: true },
    { key: 'shade', name: 'Ombre', title: 'Profondeur de la face intérieure à l’ombre (pièce « Ombre »)', type: 'range', min: 0, max: 1, def: DEF.shade },
    { key: 'seed', name: 'Graine', title: 'Autre tirage des pierres (avec de l’usure)', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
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
  ],
  gestures: () => [
    { id: 'build', name: 'Construction', note: 'les piliers montent, les claveaux se posent jusqu’à la clé', len: 0.6, start: false },
    { id: 'open', name: 'Ouverture', note: 'la baie se creuse dans la pierre', len: 0.5, start: false },
  ],
  parts: [
    { id: 'stone', name: 'Pierre', tint: 0 },
    { id: 'shade', name: 'Ombre', tint: 0, blend: 'multiply' },
    { id: 'stones', name: 'Claveaux', tint: 2 },
    { id: 'key', name: 'Clé', tint: 1 },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert à une seule bosse haute (un ∩) ; les piliers descendent jusqu'aux pieds du trait
  gesture: { input: 'open', extent: 'ground', rules: ['arched'] },
  lit: true,
  fromGesture,
  hint: 'style, voûte, pointe, piliers, épaisseur, claveaux, clé et ombre se règlent ensuite',
  size: 0.55,
};
