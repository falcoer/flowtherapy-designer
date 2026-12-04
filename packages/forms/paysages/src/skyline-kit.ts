import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { Pt } from '@ftd/shape-kit/types';

/*
 * Outils communs aux lignes d'horizon (ville, rempart, forêt lointaine) : tirage reproductible, bruit, contours par champ de
 * hauteur (un toit, une cime : la plus haute des pièces en chaque point) et opérations de contour tolérantes.
 * Repère commun : y vers le bas, le sol à y = 0 ; le sol s'épaissit jusqu'à y = D sous les pieds.
 */

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Tirage pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Valeur reproductible (0..1) d'un entier et d'une graine. */
export function hash01(i: number, seed: number) {
  let h = Math.imul(i ^ Math.imul(seed, 0x27d4eb2d), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** Bruit de valeurs lissé (−1..1). */
export function vnoise(x: number, seed: number) {
  const i = Math.floor(x);
  const u = x - i;
  const s = u * u * (3 - 2 * u);
  return (hash01(i, seed) * 2 - 1) * (1 - s) + (hash01(i + 1, seed) * 2 - 1) * s;
}
/** Bruit fractal à trois octaves (−1..1). */
export const fbm = (x: number, seed: number) => (vnoise(x, seed) + 0.5 * vnoise(x * 2, seed + 1) + 0.25 * vnoise(x * 4, seed + 2)) / 1.75;

export const NONE: MultiPolygon = [];
export const ring = (R: Pt[]): Polygon => [[...R.map((p) => [p.x, p.y] as [number, number]), [R[0]!.x, R[0]!.y]]];
export const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => ring([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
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
export function uni(gs: MultiPolygon[]): MultiPolygon {
  const ok = gs.filter((g) => g.length);
  if (!ok.length) return NONE;
  if (ok.length === 1) return ok[0]!;
  return safe(
    (k) => polygonClipping.union(snap(ok[0]!, k), ...ok.slice(1).map((g) => snap(g, k))),
    () => ok.flat(),
  );
}
export function diff(a: MultiPolygon, holes: MultiPolygon[]): MultiPolygon {
  const h = holes.filter((g) => g.length);
  if (!a.length || !h.length) return a;
  return safe((k) => polygonClipping.difference(snap(a, k), ...h.map((g) => snap(g, k))), () => a);
}

/** Une pièce d'un champ de hauteur : de x0 à x1, haute de `h` au-dessus du sol, avec un profil de toit (u de 0 à 1 sur sa largeur). */
export interface Column {
  x0: number;
  x1: number;
  h: number;
  /** Hauteur ajoutée au-dessus de `h` (un pignon, un dôme, une cime) ; absente : un toit plat. */
  top?: (u: number) => number;
  /** Ce profil est courbe : on l'échantillonne finement. */
  curved?: boolean;
}

/**
 * Contour d'un champ de hauteur : en chaque point, la plus haute des colonnes qui le couvrent ; les bords des colonnes
 * restent verticaux (deux points au même x), les profils courbes sont échantillonnés. Du sol (y = D) au sol, de 0 à W.
 */
export function skyline(cols: Column[], W: number, D: number, samples = 12): Pt[] {
  const xs = new Set<number>([0, W]);
  for (const c of cols) {
    if (c.x1 <= c.x0) continue;
    xs.add(Math.max(0, Math.min(W, c.x0)));
    xs.add(Math.max(0, Math.min(W, c.x1)));
    if (c.top)
      for (let k = 1; k < (c.curved ? samples : 2); k++) {
        const x = c.x0 + ((c.x1 - c.x0) * k) / (c.curved ? samples : 2);
        if (x > 0 && x < W) xs.add(x);
      }
  }
  const sorted = [...xs].sort((a, b) => a - b);
  // colonnes rangées par début : on ne regarde que celles qui couvrent x
  const byX = cols.filter((c) => c.x1 > c.x0).sort((a, b) => a.x0 - b.x0);
  const at = (x: number, side: -1 | 1) => {
    let h = 0;
    for (const c of byX) {
      if (c.x0 > x) break;
      const inside = side < 0 ? c.x0 < x && x <= c.x1 : c.x0 <= x && x < c.x1;
      if (!inside) continue;
      const u = (x - c.x0) / (c.x1 - c.x0);
      h = Math.max(h, c.h + (c.top ? c.top(u) : 0));
    }
    return h;
  };
  const out: Pt[] = [{ x: 0, y: D }];
  for (const x of sorted) {
    const hl = x > 0 ? at(x, -1) : 0;
    const hr = x < W ? at(x, 1) : 0;
    out.push({ x, y: -hl });
    if (Math.abs(hr - hl) > 1e-9) out.push({ x, y: -hr });
  }
  out.push({ x: W, y: D });
  // points alignés retirés (un toit plat n'a besoin que de ses deux bouts)
  const keep: Pt[] = [];
  for (const p of out) {
    const n = keep.length;
    if (n >= 2) {
      const [a, b] = [keep[n - 2]!, keep[n - 1]!];
      const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      if (Math.abs(cr) < 1e-12 && (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) >= 0) keep[n - 1] = p;
      else keep.push(p);
    } else keep.push(p);
  }
  return keep;
}

/** Contour d'un champ de hauteur continu `h(x)` échantillonné en N pas, du sol (y = D) au sol. */
export function heightRing(h: (x: number) => number, W: number, D: number, N: number): Pt[] {
  const out: Pt[] = [{ x: 0, y: D }];
  for (let i = 0; i <= N; i++) {
    const x = (W * i) / N;
    out.push({ x, y: -Math.max(0, h(x)) });
  }
  out.push({ x: W, y: D });
  return out;
}

/** Cadre d'une géométrie : son plus haut point (y0 < 0) jusqu'au bas du sol, sur la largeur W. */
export function frameOfGeom(gs: MultiPolygon[], W: number, D: number) {
  let y0 = 0;
  for (const g of gs) for (const pg of g) for (const [, y] of pg[0]!) y0 = Math.min(y0, y);
  y0 -= 0.02;
  return { y0, w: W, h: D - y0 };
}

export const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Liste « a,b,c;d,e,f » lue en nombres, chaque entrée de `n` valeurs finies. */
export function listOf(s: unknown, n: number): number[][] {
  if (typeof s !== 'string' || !s) return [];
  return s
    .split(';')
    .map((t) => t.split(',').map(Number))
    .filter((v) => v.length === n && v.every(Number.isFinite));
}
export const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const listText = (rows: number[][]) => rows.map((v) => v.map(r3).join(',')).join(';');
