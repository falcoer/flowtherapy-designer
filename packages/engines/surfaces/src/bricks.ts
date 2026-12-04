import type { MultiPolygon } from 'polygon-clipping';
import type { Pt } from '@ftd/shape-kit/types';
import { mix, rng } from '@ftd/shape-kit/scatter';
import { numOf, type Anim, type Param } from '@ftd/shape-kit/kit';
import { boxOf, clamp, clamp01, disc, minus, ring, uni, type Motion, type Spec } from './organic';

/*
 * Briques de base des formes : des éléments communs qu'une forme assemble au lieu de les redessiner.
 * - Ronds (`ROUNDS`) : un disque et ses styles (plein, anneau, cercles, spirale, hachuré, rayé, gribouillé…).
 * - Couronnes (`CROWNS`) : un tour d'éléments posés autour d'un cercle (pointes, traits, gouttes, ondulés, points…).
 * - Écart : la distance entre deux briques (le cœur et sa couronne) est un réglage, pas un nombre caché.
 * - Part visible (`revealed`) : toute forme décrite par une `Spec` peut n'en montrer qu'une partie (soleil levant).
 * Un style ajouté à un catalogue profite à toutes les formes qui posent la brique (le soleil, le cœur de la fleur…).
 * Unités : celles de la forme qui appelle ; centre (0, 0), y vers le bas, angles en radians depuis l'axe des x.
 */

// --- traits ---

/**
 * Un trait d'épaisseur `wOf(u)` le long d'un chemin (u de 0 à 1) : un contour d'un seul tenant, bouts arrondis.
 * `closed` : le chemin fait une boucle (un anneau irrégulier, sans bouts).
 */
export function band(P: Pt[], wOf: (u: number) => number, closed = false): MultiPolygon {
  const n = P.length;
  if (n < 2) return [];
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = closed ? [P[(i - 1 + n) % n]!, P[(i + 1) % n]!] : [P[Math.max(0, i - 1)]!, P[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / l, (b.x - a.x) / l];
    const w = Math.max(1e-4, wOf(i / (n - 1))) / 2;
    L.push({ x: P[i]!.x + nx * w, y: P[i]!.y + ny * w });
    R.push({ x: P[i]!.x - nx * w, y: P[i]!.y - ny * w });
  }
  if (closed) {
    const [outer, inner] = Math.abs(area(L)) > Math.abs(area(R)) ? [L, R] : [R, L];
    return minus([ring(outer)], [ring(inner)]);
  }
  const caps = [0, n - 1].map((i) => {
    const r = Math.max(1e-4, wOf(i / (n - 1))) / 2;
    return [ring(disc(P[i]!.x, P[i]!.y, r, 14))];
  });
  return uni([[ring([...L, ...R.reverse()])], ...caps]);
}
const area = (P: Pt[]) => P.reduce((s, p, i) => s + p.x * P[(i + 1) % P.length]!.y - P[(i + 1) % P.length]!.x * p.y, 0) / 2;
const circle = (c: Pt, r: number, n = 48): MultiPolygon => (r > 1e-5 ? [ring(disc(c.x, c.y, r, n))] : []);
/** Anneau plein entre deux rayons. */
export const annulus = (c: Pt, r1: number, r0: number, n = 72): MultiPolygon => (r0 > 1e-5 ? minus(circle(c, r1, n), circle(c, r0, n)) : circle(c, r1, n));
/** Ce qui de `a` tombe dans `b`. */
const inside = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? minus(a, minus(a, b)) : []);
const P = (c: Pt, ang: number, r: number): Pt => ({ x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r });
/** Une barre droite centrée en `m`, dans la direction `a`, demi-longueur `l`, demi-largeur `hw`. */
const bar = (m: Pt, a: number, l: number, hw: number): MultiPolygon => {
  const [e0, e1] = [P(m, a, -l), P(m, a, l)];
  return [ring([P(e0, a - Math.PI / 2, hw), P(e1, a - Math.PI / 2, hw), P(e1, a + Math.PI / 2, hw), P(e0, a + Math.PI / 2, hw)])];
};

// --- ronds ---

export interface RoundOpts {
  /** Centre et rayon. */
  c?: Pt;
  r: number;
  /** Épaisseur des traits du style, en part du rayon (0 fin, 1 épais). */
  line: number;
  /** Niveau de détail 1 à 3 : plus de tours, de cercles, de traits. */
  detail: number;
  seed: number;
  /** Rotation du motif (hachures, spirale). */
  tilt?: number;
}
export interface RoundStyle {
  id: string;
  name: string;
  /** Le rond laisse voir ce qui est dessous (anneau, cercles…) : une brique posée en dessous ne doit pas s'y glisser. */
  hollow?: boolean;
  draw: (o: Required<RoundOpts>) => MultiPolygon;
}
/** Épaisseur d'un trait d'après le réglage `line` (0..1), en unités du rond. */
const lineOf = (o: Required<RoundOpts>) => o.r * (0.05 + 0.17 * clamp01(o.line));

export const ROUNDS: RoundStyle[] = [
  { id: 'plain', name: 'Plein', draw: (o) => circle(o.c, o.r, 72) },
  { id: 'ring', name: 'Anneau', hollow: true, draw: (o) => annulus(o.c, o.r, o.r - 1.6 * lineOf(o)) },
  {
    id: 'rings',
    name: 'Cercles',
    hollow: true,
    draw: (o) => {
      // cercles concentriques espacés d'un trait, un point au centre
      const w = lineOf(o);
      const k = 1 + o.detail;
      const step = o.r / (k + 0.5);
      const out: MultiPolygon[] = [];
      for (let i = 0; i < k; i++) out.push(annulus(o.c, o.r - i * step, o.r - i * step - Math.min(w * 1.3, step * 0.6)));
      out.push(circle(o.c, Math.min(step * 0.55, o.r * 0.18)));
      return uni(out);
    },
  },
  {
    id: 'spiral',
    name: 'Spirale',
    hollow: true,
    draw: (o) => {
      // un trait qui s'enroule du centre jusqu'au bord, fermé par un anneau
      const w = lineOf(o) * 1.3;
      const T = 1.5 + 0.75 * o.detail;
      const pts: Pt[] = [];
      const N = Math.round(40 * T);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        pts.push(P(o.c, o.tilt + 2 * Math.PI * T * u, (o.r - w / 2) * (0.06 + 0.94 * u)));
      }
      return uni([band(pts, () => w), annulus(o.c, o.r, o.r - w)]);
    },
  },
  {
    id: 'hatch',
    name: 'Hachuré',
    hollow: true,
    draw: (o) => {
      const w = lineOf(o);
      const inner = o.r - 1.8 * w;
      const gap = w * (3.2 - 0.6 * o.detail);
      const a = o.tilt - Math.PI / 4;
      const bars: MultiPolygon[] = [];
      for (let s = -o.r; s <= o.r; s += gap) {
        const m = { x: o.c.x + Math.cos(a + Math.PI / 2) * s, y: o.c.y + Math.sin(a + Math.PI / 2) * s };
        bars.push(bar(m, a, o.r * 1.2, w * 0.35));
      }
      return uni([annulus(o.c, o.r, o.r - w), inside(uni(bars), circle(o.c, inner, 72))]);
    },
  },
  {
    id: 'stripes',
    name: 'Rayé',
    hollow: true,
    draw: (o) => {
      // bandes droites coupées par le disque, sans contour
      const w = lineOf(o) * 1.4;
      const k = 5 + 2 * o.detail;
      const gap = (2 * o.r) / k;
      const a = o.tilt + Math.PI / 2;
      const bars: MultiPolygon[] = [];
      for (let i = 0; i < k; i++) {
        const s = -o.r + gap * (i + 0.5);
        const m = { x: o.c.x + Math.cos(a + Math.PI / 2) * s, y: o.c.y + Math.sin(a + Math.PI / 2) * s };
        const hw = Math.min(w, gap * 0.8) / 2;
        bars.push(bar(m, a, o.r * 1.2, hw));
      }
      return inside(uni(bars), circle(o.c, o.r, 72));
    },
  },
  {
    id: 'scribble',
    name: 'Gribouillé',
    hollow: true,
    draw: (o) => {
      // des boucles tracées à la main qui se chevauchent : rayon, centre et ondulation tirés de la graine
      const r = rng(mix(o.seed, 71));
      const w = lineOf(o) * 0.8;
      const k = 3 + 2 * o.detail;
      const loops: MultiPolygon[] = [];
      for (let i = 0; i < k; i++) {
        const rr = (o.r - w) * (i === 0 ? 1 : 0.35 + 0.62 * r());
        const off = { x: o.c.x + (r() - 0.5) * (o.r - rr) * 0.9, y: o.c.y + (r() - 0.5) * (o.r - rr) * 0.9 };
        const [f, ph, amp] = [2 + Math.floor(r() * 3), r() * 6.28, 0.03 + 0.05 * r()];
        const pts = Array.from({ length: 56 }, (_, j) => {
          const t = (2 * Math.PI * j) / 56;
          return P(off, t, rr * (1 + amp * Math.sin(f * t + ph)));
        });
        loops.push(band(pts, () => w, true));
      }
      return uni(loops);
    },
  },
  {
    id: 'dashes',
    name: 'Tirets',
    hollow: true,
    draw: (o) => {
      // un tour de tirets épais, comme une couronne posée à plat
      const n = 10 + 4 * o.detail;
      const [r1, r0] = [o.r, o.r * (0.78 - 0.3 * clamp01(o.line))];
      const out: MultiPolygon[] = [];
      for (let i = 0; i < n; i++) {
        const t = o.tilt + (2 * Math.PI * i) / n;
        const h = (Math.PI / n) * 0.62;
        const arcPts = (rr: number, a0: number, a1: number) => Array.from({ length: 6 }, (_, j) => P(o.c, a0 + ((a1 - a0) * j) / 5, rr));
        out.push([ring([...arcPts(r1, t - h, t + h), ...arcPts(r0, t + h * 0.85, t - h * 0.85)])]);
      }
      return uni(out);
    },
  },
  {
    id: 'burst',
    name: 'Éclaté',
    hollow: true,
    draw: (o) => {
      // des traits fins qui partent du centre
      const n = 20 + 8 * o.detail;
      const w = lineOf(o) * 0.9;
      const out: MultiPolygon[] = [];
      for (let i = 0; i < n; i++) {
        const t = o.tilt + (2 * Math.PI * i) / n;
        out.push([ring([P(o.c, t + Math.PI / 2, w * 0.1), P(P(o.c, t, o.r), t + Math.PI / 2, w / 2), P(P(o.c, t, o.r), t - Math.PI / 2, w / 2), P(o.c, t - Math.PI / 2, w * 0.1)])]);
      }
      return uni([...out, circle(o.c, w * 0.8)]);
    },
  },
];
export const roundStyle = (id: string) => ROUNDS.find((s) => s.id === id) ?? ROUNDS[0]!;
export function drawRound(id: string, o: RoundOpts): MultiPolygon {
  return roundStyle(id).draw({ c: { x: 0, y: 0 }, tilt: 0, ...o });
}

// --- couronnes ---

export interface CrownOpts {
  c?: Pt;
  /** Cercle où naît la couronne, et longueur des éléments au-delà. */
  r0: number;
  len: number;
  /** Nombre d'éléments, angle du premier. */
  n: number;
  a0?: number;
  /** Largeur d'un élément, en part de la place qui lui revient (0 fin, 1 jointif). */
  width: number;
  line: number;
  detail: number;
  seed: number;
}
type Ray = (t: number, L: number, h: number, o: Required<CrownOpts>) => MultiPolygon;
export interface CrownStyle {
  id: string;
  name: string;
  /** Un élément de la couronne à l'angle `t`, longueur `L`, demi-largeur angulaire `h`. */
  ray?: Ray;
  /** Ou la couronne d'un seul tenant (dents, festons). */
  whole?: (o: Required<CrownOpts>) => MultiPolygon;
  /** Plus d'éléments que le réglage (traits fins). */
  dense?: number;
  /** Éléments plus longs que le réglage (l'éventail va jusqu'au bord). */
  reach?: number;
  /** Pas d'éléments d'entre-deux au détail 2 et 3 (les secteurs de l'éventail sont tous égaux). */
  solo?: boolean;
}
const chord = (o: Required<CrownOpts>, h: number) => 2 * o.r0 * Math.sin(h);
const spikeRay: Ray = (t, L, h, o) => [ring([P(o.c, t - h, o.r0), P(o.c, t, o.r0 + L), P(o.c, t + h, o.r0)])];
const lineRay: Ray = (t, L, h, o) => band([P(o.c, t, o.r0 + 0.04 * L), P(o.c, t, o.r0 + L)], () => Math.min(chord(o, h) * 0.9, o.r0 * (0.03 + 0.06 * o.line)));
/** Une feuille courbée (flamme), de `a` à `b`, largeur `w`, `bend` sur le côté gauche. */
function blade(a: Pt, b: Pt, w: number, bend: number): MultiPolygon {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const c = bend * l * 4 * t * (1 - t);
    const hw = (w / 2) * Math.sin(Math.PI * t) ** 0.8;
    L.push({ x: a.x + ux * l * t - uy * (c + hw), y: a.y + uy * l * t + ux * (c + hw) });
    R.push({ x: a.x + ux * l * t - uy * (c - hw), y: a.y + uy * l * t + ux * (c - hw) });
  }
  return [ring([...L, ...R.reverse().slice(1, -1)])];
}

export const CROWNS: CrownStyle[] = [
  { id: 'spike', name: 'Pointes', ray: spikeRay },
  { id: 'round', name: 'Bâtons', ray: (t, L, h, o) => band([P(o.c, t, o.r0 + 0.06), P(o.c, t, o.r0 + L)], () => chord(o, h) * 0.8) },
  { id: 'flame', name: 'Flammes', ray: (t, L, h, o) => blade(P(o.c, t, o.r0 - 0.02), P(o.c, t + 0.12, o.r0 + L), chord(o, h) * 1.1, 0.18) },
  { id: 'thin', name: 'Traits fins', dense: 2, ray: lineRay },
  {
    id: 'drop',
    name: 'Gouttes',
    ray: (t, L, h, o) => {
      // pointe vers le cœur, rond vers le dehors
      const rr = Math.min(L * 0.32, chord(o, h) * 0.5);
      const c = P(o.c, t, o.r0 + L - rr);
      const tip = P(o.c, t, o.r0 + 0.05 * L);
      return uni([circle(c, rr, 24), [ring([tip, P(c, t + Math.PI / 2, rr * 0.98), P(c, t - Math.PI / 2, rr * 0.98)])]]);
    },
  },
  {
    id: 'wavy',
    name: 'Ondulés',
    ray: (t, L, h, o) => {
      // un trait qui serpente, plus fin au bout
      const w = Math.min(chord(o, h) * 0.9, o.r0 * (0.07 + 0.12 * o.line));
      const amp = Math.min(L * 0.08, chord(o, h) * 0.45);
      const pts = Array.from({ length: 24 }, (_, i) => {
        const u = i / 23;
        return P(P(o.c, t, o.r0 + 0.04 * L + u * L * 0.96), t + Math.PI / 2, amp * Math.sin(u * Math.PI * 2));
      });
      return band(pts, (u) => w * (1 - 0.4 * u));
    },
  },
  { id: 'dots', name: 'Points', ray: (t, L, h, o) => circle(P(o.c, t, o.r0 + L * 0.5), Math.min(L * 0.42, chord(o, h) * 0.55), 20) },
  {
    id: 'alt',
    name: 'Alternés',
    ray: (t, L, h, o) => spikeRay(t, L, h, o),
    // l'élément d'entre-deux est un trait fin (voir drawCrown)
  },
  {
    id: 'fan',
    name: 'Éventail',
    reach: 3,
    solo: true,
    // des secteurs qui s'élargissent jusqu'au bord (soleil levant japonais)
    ray: (t, L, h, o) => [ring([P(o.c, t - h * 0.5, o.r0), ...Array.from({ length: 9 }, (_, i) => P(o.c, t - h + (2 * h * i) / 8, o.r0 + L)), P(o.c, t + h * 0.5, o.r0)])],
  },
  {
    id: 'swirl',
    name: 'Tourbillon',
    reach: 3,
    solo: true,
    ray: (t, L, h, o) => {
      // un secteur qui s'enroule et ondule en s'éloignant
      const N = 24;
      const turn = (u: number) => 0.9 * u + 0.12 * Math.sin(u * Math.PI * 2);
      const side = (s: number) => Array.from({ length: N + 1 }, (_, i) => {
        const u = i / N;
        return P(o.c, t + turn(u) + s * h * (0.35 + 0.65 * u), o.r0 + L * u);
      });
      return [ring([...side(-1), ...side(1).reverse()])];
    },
  },
  {
    id: 'teeth',
    name: 'Dents',
    whole: (o) => {
      // un anneau aux dents jointives (une scie qui fait le tour)
      const pts: Pt[] = [];
      for (let i = 0; i < 2 * o.n; i++) pts.push(P(o.c, o.a0 + (Math.PI * i) / o.n, i % 2 ? o.r0 + o.len * (0.25 + 0.25 * (1 - o.width)) : o.r0 + o.len));
      return minus([ring(pts)], circle(o.c, o.r0 + o.len * 0.08, 72));
    },
  },
  {
    id: 'scallop',
    name: 'Festons',
    whole: (o) => {
      // des arrondis jointifs autour du cœur
      const rr = Math.min(o.len * 0.6, o.r0 * Math.sin(Math.PI / o.n) * (1 + 0.4 * o.width));
      const bumps = Array.from({ length: o.n }, (_, i) => circle(P(o.c, o.a0 + (2 * Math.PI * i) / o.n, o.r0 + o.len - rr), rr, 24));
      return minus(uni([...bumps, circle(o.c, o.r0 + o.len - rr, 72)]), circle(o.c, o.r0 + 0.08 * o.len, 72));
    },
  },
];
export const crownStyle = (id: string) => CROWNS.find((s) => s.id === id) ?? CROWNS[0]!;
/**
 * Une couronne : `n` éléments du style autour du cercle `r0`. Au détail 2, un élément plus court entre deux grands ;
 * au détail 3, deux plus fins encore (pour « Alternés », l'entre-deux est toujours un trait fin).
 */
export function drawCrown(id: string, o0: CrownOpts): MultiPolygon {
  const s = crownStyle(id);
  const o: Required<CrownOpts> = { c: { x: 0, y: 0 }, a0: 0, ...o0 };
  if (s.whole) return s.whole(o);
  const n = Math.round(o.n * (s.dense ?? 1));
  if (s.reach) o.len *= s.reach;
  const h = (Math.PI / n) * (0.15 + 0.9 * clamp01(o.width));
  const out: MultiPolygon[] = [];
  for (let i = 0; i < n; i++) {
    const t = o.a0 + (2 * Math.PI * i) / n;
    out.push(s.ray!(t, o.len, h, o));
    if (s.solo) continue;
    if (id === 'alt') out.push(lineRay(t + Math.PI / n, o.len * 0.75, h * 0.5, o));
    else if (o.detail >= 2) out.push(s.ray!(t + Math.PI / n, o.len * 0.5, h * 0.6, o));
    if (o.detail === 3) for (const k of [0.5, 1.5]) out.push((id === 'dots' ? s.ray! : lineRay)(t + (k * Math.PI) / n, o.len * 0.28, h * 0.3, o));
  }
  return uni(out);
}

// --- réglages des briques ---

/** Un style de rond au choix, présenté en bulles. `read` sait lire un ancien réglage. */
export const roundParam = (key = 'round', name = 'Rond', def = 'plain', title = 'Style du rond : plein, anneau, cercles, spirale, hachuré…'): Param => ({
  key,
  name,
  title,
  type: 'choice',
  def,
  reshape: true,
  options: ROUNDS.map((s) => ({ id: s.id, name: s.name })),
});
export const crownParam = (key = 'crown', name = 'Couronne', def = 'spike', read?: (a: Anim) => string, title = 'Style de la couronne : pointes, traits, gouttes, ondulés, points…'): Param => ({
  key,
  name,
  title,
  type: 'choice',
  def,
  reshape: true,
  options: CROWNS.map((s) => ({ id: s.id, name: s.name })),
  ...(read ? { read } : {}),
});
/** Valeur d'un réglage de style (un choix), lue comme le panneau la lit. */
export const choiceOf = (p: Param, a: Anim): string => (p.read ? String(p.read(a)) : typeof a[p.key] === 'string' ? (a[p.key] as string) : String(p.def));
export const gapParam = (key = 'gap', name = 'Écart', title = 'Distance entre le cœur et la couronne'): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def: 0, reshape: true });
/** Range un réglage dans la section d'une brique (Param.group). */
export const inGroup = (group: string, ...ps: Param[]): Param[] => ps.map((p) => ({ ...p, group }));
/** Taille d'une brique (le cœur, la couronne) : 0,5 = sa taille d'origine. */
export const sizeParam = (key: string, name: string, title: string, def = 0.5): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });
export const lineParam = (key = 'line', name = 'Trait', title = 'Épaisseur des traits (anneau, hachures, traits fins)'): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def: 0.4, reshape: true });

// --- part visible ---

export const REVEALS = [
  { id: 'bottom', name: 'Levant (bas caché)' },
  { id: 'top', name: 'Haut caché' },
  { id: 'left', name: 'Gauche cachée' },
  { id: 'right', name: 'Droite cachée' },
  { id: 'sector', name: 'Secteur' },
];
/**
 * Ce qui reste d'une forme dont on ne montre que `pct` % : coupée droite depuis un côté (le bas pour un soleil levant),
 * ou un secteur qui tourne depuis le haut. La coupe se mesure sur la forme au repos `whole`, pour qu'elle ne bouge pas pendant les gestes.
 */
export function reveal(g: MultiPolygon, whole: MultiPolygon, pct: number, from: string): MultiPolygon {
  const k = clamp(pct, 0, 100) / 100;
  if (k >= 0.999 || !g.length) return g;
  if (k <= 0.001) return [];
  const b = boxOf(whole);
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const m = Math.max(w, h);
  const rect = (x0: number, y0: number, x1: number, y1: number): MultiPolygon => [ring([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])];
  let keep: MultiPolygon;
  if (from === 'sector') {
    // un secteur depuis midi, dans le sens des aiguilles
    const c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
    const N = Math.max(3, Math.ceil(72 * k));
    keep = [ring([c, ...Array.from({ length: N + 1 }, (_, i) => P(c, -Math.PI / 2 + 2 * Math.PI * k * (i / N), m * 2))])];
  } else if (from === 'top') keep = rect(b.x0 - m, b.y1 - h * k, b.x1 + m, b.y1 + m);
  else if (from === 'left') keep = rect(b.x1 - w * k, b.y0 - m, b.x1 + m, b.y1 + m);
  else if (from === 'right') keep = rect(b.x0 - m, b.y0 - m, b.x0 + w * k, b.y1 + m);
  else keep = rect(b.x0 - m, b.y0 - m, b.x1 + m, b.y0 + h * k);
  return inside(g, keep);
}
export const revealParams = (): Param[] => [
  { key: 'visible', name: 'Visible', title: 'Part visible de la forme, en % (50 : un demi-soleil levant)', type: 'steps', min: 10, max: 100, step: 5, def: 100, reshape: true, group: 'Part visible' },
  { key: 'hide', name: 'Masquer', title: 'Le côté qui disparaît quand la forme n’est pas entière', type: 'choice', def: 'bottom', reshape: true, options: REVEALS, group: 'Part visible' },
];
/**
 * Une forme décrite (`Spec`) qui sait ne montrer qu'une part d'elle-même : ajoute les réglages Visible et Masquer et coupe
 * chaque pièce à la même ligne. Le cadre suit la part visible.
 */
export function revealed(spec: Spec): Spec {
  const rest: Motion = Object.fromEntries(spec.moves.map((m) => [m.id, -1]));
  const geom = spec.geom;
  return {
    ...spec,
    params: [...spec.params, ...revealParams()],
    geom: (a, mo, part) => {
      const g = geom(a, mo, part);
      const pct = numOf(a, 'visible', 100);
      if (pct >= 100) return g;
      return reveal(g, geom(a, rest), pct, typeof a.hide === 'string' ? a.hide : 'bottom');
    },
  };
}
