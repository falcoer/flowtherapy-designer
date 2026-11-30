import type { Pt } from './model';

/**
 * Reconnaissance d'un tracé : on lit le trait (ouvert ou fermé, son allure, ses bosses), on le compare à la
 * signature de geste que chaque générateur déclare (`Generator.gesture`, stickers/kit.ts) et on classe les
 * générateurs compatibles par pertinence. Rien ici ne connaît un générateur par son nom : seules les
 * signatures comptent.
 *
 * Puis l'étendue : d'après la règle de la signature, la zone que la forme doit couvrir (pour la vague, du trait
 * jusqu'à la marge basse), et les extrémités accrochées aux marges quand elles en sont assez près (même
 * tolérance que l'aimant des autres éléments). Une extrémité accrochée est tenue (`pins`) et suit la marge au
 * changement de format ; une extrémité libre garde sa place relative.
 */

/** Ce qu'un générateur déclare pour naître d'un tracé. */
export interface GestureSig {
  /** Trait ouvert ou surface fermée. */
  input: 'open' | 'closed';
  /**
   * Règle d'étendue : `down` = du trait jusqu'à la marge basse (ou au bord de la page) ; `ground` = jusqu'aux pieds du trait,
   * accrochés à la marge basse quand ils en sont tout près ; `inside` = la surface fermée.
   */
  extent: 'down' | 'ground' | 'inside';
  /** Règles de pertinence (chacune note le tracé de 0 à 1 ; la note finale est leur produit). */
  rules: ReadonlyArray<'horizontal' | 'wavy' | 'peaky' | 'arched' | 'round' | 'puffy'>;
}

/** Une bosse d'un trait ouvert : du creux de gauche (x0) au creux de droite (x1), crête en (xc, yc). */
export interface Bump {
  x0: number;
  x1: number;
  xc: number;
  yc: number;
  /** Vivacité de la pointe : 1 = pointe en V (flancs droits jusqu'au sommet), vers 0 = sommet arrondi. */
  sharp: number;
}

export interface GestureRead {
  /** Points du tracé, de gauche à droite pour un trait ouvert. */
  pts: Pt[];
  /** Le trait a été dessiné de droite à gauche (il est retourné dans `pts`). */
  reversed: boolean;
  closed: boolean;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Longueur du tracé. */
  length: number;
  /** Écart de la corde à l'horizontale (radians, 0 = horizontale). */
  tilt: number;
  /** Part de la longueur parcourue à rebours (de droite à gauche). */
  back: number;
  /** Bosses (trait ouvert), et niveau moyen des creux. */
  bumps: Bump[];
  base: number;
  /** Vivacité moyenne des pointes (0..1) : des bosses arrondies (vagues, collines) aux pointes vives (montagnes). */
  peaky: number;
  /** Bosses d'un contour fermé : nombre de renflements (nuage). */
  lobes: number;
  /** Rondeur d'un contour fermé : 4π·aire / périmètre² (1 = cercle). */
  roundness: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Le trait revient-il près de son départ ? */
export function closedPath(pts: Pt[]): boolean {
  if (pts.length < 8) return false;
  const b = boundsOf(pts);
  return Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) < 0.25 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
}
function boundsOf(pts: Pt[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}
/** Moyenne glissante sur une longueur de tracé `win` (de part et d'autre). */
function smooth(pts: Pt[], win: number): Pt[] {
  if (pts.length < 3 || win <= 0) return pts;
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  return pts.map((p, i) => {
    let [sx, sy, n] = [0, 0, 0];
    for (let j = i; j >= 0 && at[i]! - at[j]! <= win; j--) [sx, sy, n] = [sx + pts[j]!.x, sy + pts[j]!.y, n + 1];
    for (let j = i + 1; j < pts.length && at[j]! - at[i]! <= win; j++) [sx, sy, n] = [sx + pts[j]!.x, sy + pts[j]!.y, n + 1];
    return i === 0 || i === pts.length - 1 ? p : { x: sx / n, y: sy / n };
  });
}

/** Points tournants d'une suite de hauteurs (zigzag à seuil `th`) : indices, alternant haut et bas. */
function turns(ys: number[], th: number): Array<{ i: number; up: boolean }> {
  const out: Array<{ i: number; up: boolean }> = [];
  let dir = 0; // 1 : on monte (y diminue), -1 : on descend
  let ext = 0;
  for (let i = 1; i < ys.length; i++) {
    const y = ys[i]!;
    if (dir === 0) {
      if (ys[0]! - y > th) [dir, ext] = [1, i];
      else if (y - ys[0]! > th) [dir, ext] = [-1, i];
    } else if (dir === 1) {
      if (y < ys[ext]!) ext = i;
      else if (y - ys[ext]! > th) {
        out.push({ i: ext, up: true });
        [dir, ext] = [-1, i];
      }
    } else {
      if (y > ys[ext]!) ext = i;
      else if (ys[ext]! - y > th) {
        out.push({ i: ext, up: false });
        [dir, ext] = [1, i];
      }
    }
  }
  if (dir === 1) out.push({ i: ext, up: true });
  return out;
}

/**
 * Vivacité d'une pointe : on descend d'un quart de la demi-largeur de part et d'autre du sommet et on compare la chute
 * à celle d'un V (flancs droits). Un V donne 1, une parabole 0,25, le dos d'une sinusoïde 0,3 environ.
 */
function sharpness(pts: Pt[], ic: number, low: number): number {
  const top = pts[ic]!;
  const h = low - top.y;
  if (h <= 1e-9) return 0;
  const half = (side: -1 | 1) => {
    let i = ic;
    while (i + side >= 0 && i + side < pts.length && pts[i + side]!.y <= low - 0.02 * h) i += side;
    return Math.abs(pts[i]!.x - top.x);
  };
  const d = 0.25 * Math.min(half(-1), half(1));
  if (d <= 1e-9) return 1;
  const yAt = (side: -1 | 1) => {
    for (let i = ic; i + side >= 0 && i + side < pts.length; i += side) {
      const [a, b] = [pts[i]!, pts[i + side]!];
      if (Math.abs(b.x - top.x) >= d) {
        const t = (d - Math.abs(a.x - top.x)) / Math.max(1e-9, Math.abs(b.x - a.x));
        return a.y + (b.y - a.y) * clamp01(t);
      }
    }
    return low;
  };
  // flancs supposés droits du sommet jusqu'au bas, sur la demi-largeur : la chute attendue est h × (d / demi-largeur) = h / 4
  const drop = (yAt(-1) + yAt(1)) / 2 - top.y;
  return clamp01(drop / (h * 0.25));
}

/** Lit un tracé (coordonnées de la page, y vers le bas). */
export function readGesture(raw: Pt[]): GestureRead {
  const closed = closedPath(raw);
  const b0 = boundsOf(raw);
  const diag = Math.hypot(b0.x1 - b0.x0, b0.y1 - b0.y0) || 1;
  const reversed = !closed && raw.length > 1 && raw[raw.length - 1]!.x < raw[0]!.x;
  const pts = reversed ? [...raw].reverse() : raw.slice();
  let length = 0;
  let backLen = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i]!.x - pts[i - 1]!.x;
    length += Math.hypot(dx, pts[i]!.y - pts[i - 1]!.y);
    backLen += Math.max(0, -dx);
  }
  const back = length ? backLen / length : 0;
  const a = pts[0] ?? { x: 0, y: 0 };
  const z = pts[pts.length - 1] ?? a;
  const tilt = Math.abs(Math.atan2(z.y - a.y, Math.abs(z.x - a.x) || 1e-9));
  const sm = smooth(pts, diag * 0.02);
  // bosses : points tournants à plus de 12 % de la hauteur du trait (et d'un minimum absolu)
  const ys = sm.map((p) => p.y);
  const th = Math.max(0.12 * (b0.y1 - b0.y0), 0.01 * diag);
  const bumps: Bump[] = [];
  let base = a.y;
  let lobes = 0;
  let roundness = 0;
  if (!closed && sm.length > 3) {
    // creux et crêtes alternés : le départ et l'arrivée comptent comme des creux ; deux de suite, on garde le plus marqué
    const seq: Array<{ i: number; up: boolean }> = [];
    for (const t of [{ i: 0, up: false }, ...turns(ys, th), { i: sm.length - 1, up: false }]) {
      const prev = seq[seq.length - 1];
      if (prev && prev.up === t.up) {
        if (t.up ? ys[t.i]! < ys[prev.i]! : ys[t.i]! >= ys[prev.i]! || t.i === sm.length - 1) seq[seq.length - 1] = t;
      } else seq.push(t);
    }
    for (let k = 1; k < seq.length - 1; k++) {
      if (!seq[k]!.up) continue;
      const [i0, ic, i1] = [seq[k - 1]!.i, seq[k]!.i, seq[k + 1]!.i];
      bumps.push({ x0: pts[i0]!.x, x1: pts[i1]!.x, xc: pts[ic]!.x, yc: pts[ic]!.y, sharp: sharpness(pts, ic, Math.max(pts[i0]!.y, pts[i1]!.y)) });
    }
    const troughs = seq.filter((t) => !t.up).map((t) => t.i);
    const tys = troughs.map((i) => pts[i]!.y);
    base = tys.reduce((s, y) => s + y, 0) / Math.max(1, tys.length);
  } else if (closed) {
    let area = 0;
    for (let i = 0, j = raw.length - 1; i < raw.length; j = i++) area += (raw[j]!.x + raw[i]!.x) * (raw[j]!.y - raw[i]!.y);
    roundness = clamp01((4 * Math.PI * Math.abs(area / 2)) / Math.max(1e-9, length * length));
    // renflements : maxima de la distance au centre
    const cx = (b0.x0 + b0.x1) / 2;
    const cy = (b0.y0 + b0.y1) / 2;
    const rs = sm.map((p) => -Math.hypot(p.x - cx, p.y - cy));
    lobes = turns(rs, 0.04 * diag).filter((t) => t.up).length;
  }
  const peaky = bumps.length ? bumps.reduce((s, b) => s + b.sharp, 0) / bumps.length : 0;
  return { pts, reversed, closed, bounds: b0, length, tilt, back, bumps, base, peaky, lobes, roundness };
}

/** Note d'un tracé pour une signature, de 0 (incompatible) à 1. */
export function scoreGesture(sig: GestureSig, g: GestureRead): number {
  if ((sig.input === 'closed') !== g.closed) return 0;
  let s = 1;
  const w = g.bounds.x1 - g.bounds.x0;
  const h = g.bounds.y1 - g.bounds.y0;
  for (const r of sig.rules) {
    if (r === 'horizontal') s *= clamp01(1 - g.tilt / 0.7) * clamp01(1 - g.back * 3) * clamp01(w / Math.max(1e-9, h) / 1.5);
    // une vague a des crêtes arrondies : des pointes vives la font passer derrière la montagne
    else if (r === 'wavy') s *= g.bumps.length ? clamp01(0.55 + 0.15 * g.bumps.length) * (1 - 0.6 * clamp01((g.peaky - 0.45) / 0.4)) : 0;
    // des pointes : toujours proposée (des collines aussi), en tête quand les pointes sont vives
    else if (r === 'peaky') s *= g.bumps.length ? 0.45 + 0.55 * clamp01((g.peaky - 0.3) / 0.5) : 0;
    // une seule bosse, haute pour sa largeur (un ∩) : une colline basse reste à la vague et à la montagne
    else if (r === 'arched') {
      const b = g.bumps[0];
      const rise = b ? (g.base - b.yc) / Math.max(1e-9, w) : 0;
      s *= g.bumps.length === 1 ? (0.35 + 0.6 * clamp01((rise - 0.15) / 0.35)) * clamp01(1 - g.back * 3) : g.bumps.length === 2 ? 0.2 : 0;
    } else if (r === 'round') s *= clamp01((g.roundness - 0.35) / 0.45);
    else if (r === 'puffy') s *= g.lobes >= 3 ? 1 : 0.4;
  }
  return s;
}

/** Les générateurs compatibles avec le tracé, du plus au moins pertinent (note au-dessus de `min`). */
export function rankGenerators<G extends { gesture?: GestureSig }>(gens: readonly G[], g: GestureRead, min = 0.25): Array<{ gen: G; score: number }> {
  return gens
    .filter((x) => x.gesture)
    .map((gen) => ({ gen, score: scoreGesture(gen.gesture!, g) }))
    .filter((c) => c.score >= min)
    .sort((a, b) => b.score - a.score);
}

/** Ligne tenue : bord de la page, de la marge ou de la zone d'intérêt (comme `Layer.pins`). */
export type PinKind = true | 'margin' | 'zone';
export interface EdgeSet {
  page: { left: number; right: number; top: number; bottom: number };
  margin: { left: number; right: number; top: number; bottom: number } | null;
  zone: { left: number; right: number; top: number; bottom: number } | null;
}

/** Zone que la forme doit couvrir et bords tenus. */
export interface Extent {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  pins: { left?: PinKind; right?: PinKind; top?: PinKind; bottom?: PinKind };
}

/** La ligne la plus proche d'un côté, à moins de `tol` (même règle que l'aimant des bords dans l'atelier). */
function nearLine(e: EdgeSet, side: 'left' | 'right' | 'top' | 'bottom', v: number, tol: number): { at: number; pin: PinKind } | null {
  let best: { d: number; at: number; pin: PinKind } | null = null;
  const lines: Array<[PinKind, number]> = [[e.margin ? true : 'margin', e.page[side]]];
  if (e.margin) lines.push(['margin', e.margin[side]]);
  if (e.zone) lines.push(['zone', e.zone[side]]);
  for (const [pin, at] of lines) {
    const d = Math.abs(v - at);
    if (d < tol && (!best || d < best.d)) best = { d, at, pin };
  }
  return best;
}

/** Applique la règle d'étendue d'une signature au tracé lu. */
export function extentOf(sig: GestureSig, g: GestureRead, e: EdgeSet, tol: number): Extent {
  const b = g.bounds;
  if (sig.extent === 'inside') return { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, pins: {} };
  // du trait jusqu'à la marge basse (la page, sans marge) ; chaque bout s'accroche à la ligne la plus proche s'il en est assez près
  const first = g.pts[0]!;
  const last = g.pts[g.pts.length - 1]!;
  const pins: Extent['pins'] = sig.extent === 'down' ? { bottom: 'margin' } : {};
  let x0 = first.x;
  let x1 = last.x;
  const l = nearLine(e, 'left', x0, tol);
  if (l) [x0, pins.left] = [l.at, l.pin];
  const r = nearLine(e, 'right', x1, tol);
  if (r) [x1, pins.right] = [r.at, r.pin];
  let y1 = e.margin ? e.margin.bottom : e.page.bottom;
  if (sig.extent === 'ground') {
    // les pieds du trait ; tout près de la marge basse (ou du bas de la page), ils s'y posent et la suivent
    const feet = Math.max(first.y, last.y);
    const f = nearLine(e, 'bottom', feet, tol);
    if (f) [y1, pins.bottom] = [f.at, f.pin];
    else y1 = feet;
  }
  return { x0, x1, y0: Math.min(b.y0, y1), y1, pins };
}
