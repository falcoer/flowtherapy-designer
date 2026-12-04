import type { Pt } from './shape-kit/types';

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
  /** Trait ouvert ou surface fermée (`any` : l'un ou l'autre, comme deux tours qui se referment ou non). */
  input: 'open' | 'closed' | 'any';
  /**
   * Règle d'étendue : `down` = du trait jusqu'à la marge basse (ou au bord de la page) ; `ground` = jusqu'aux pieds du trait,
   * accrochés à la marge basse quand ils en sont tout près ; `inside` = la surface fermée (ou la boîte du trait) ; `ends` = d'un bout
   * à l'autre du trait, chaque bout accroché à la marge de côté quand il en est tout près (trait presque horizontal) ; `plant` = du
   * pied du trait (son point le plus bas, posé sur la marge basse quand il en est tout près) jusqu'à son sommet.
   */
  extent: 'down' | 'ground' | 'inside' | 'ends' | 'plant';
  /** Poids de la note (1 par défaut) : une variante proposée après la forme habituelle pour le même tracé (la vague d'estampe après la vague). */
  weight?: number;
  /** Règles de pertinence (chacune note le tracé de 0 à 1 ; la note finale est leur produit). */
  rules: ReadonlyArray<
    'horizontal' | 'wavy' | 'peaky' | 'arched' | 'round' | 'puffy' | 'smooth' | 'even' | 'long' | 'square' | 'diagonal' | 'cornered' | 'blobby' | 'notched' | 'tipped' | 'twotips' | 'crescent' | 'halfround' | 'slanted' | 'straight' | 'pathy' | 'flat' | 'rising' | 'zigzag' | 'coiled' | 'crossed' | 'upright' | 'trunk' | 'bent' | 'tiered' | 'armed' | 'petaled' | 'rayed' | 'fanned' | 'twoloops' | 'plus' | 'tailed' | 'balloon' | 'pennant' | 'serrated' | 'chevron' | 'almond' | 'stepped' | 'crenel' | 'bushy'
  >;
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
  /** Contour fermé : l'ellipse des moments (centre, demi-axes a ≥ b, angle du grand axe en radians, y vers le bas). */
  ellipse: { cx: number; cy: number; a: number; b: number; angle: number };
  /** Écart moyen du contour à cette ellipse (0 = une ellipse ; un carré ≈ 0,1). */
  ellipseErr: number;
  /** Coins d'un contour fermé (là où il tourne d'un coup de plus de 40°) : saillants ou rentrants. */
  corners: Array<{ x: number; y: number; turn: number; convex: boolean }>;
  /** Part de la boîte du contour qu'il remplit (carré 1, rond π/4, losange 1/2). */
  fill: number;
  /**
   * Contour fermé : lecture d'un cœur, de 0 à 1 (un seul creux marqué, une pointe en face, un lobe de chaque côté du creux),
   * avec le fond du creux et la pointe. Ne dépend pas des coins : un creux adouci ou une pointe arrondie comptent.
   */
  heart: { score: number; cleft: Pt; tip: Pt };
  /** Corde / longueur (1 = tout droit) ; les quatre lectures suivantes valent pour tout trait, ouvert ou fermé. */
  straight: number;
  /** Trait ouvert : tours faits en tournant (signé, + dans le sens des aiguilles d'une montre, y vers le bas). */
  winding: number;
  /** Trait ouvert : brisures (là où il change de direction d'un coup), dans l'ordre du tracé, angle signé en radians. */
  bends: Array<{ x: number; y: number; turn: number }>;
  /** Contour fermé qui se croise une fois en deux boucles tournant en sens contraires (un 8) : 0 à 1. */
  eight: number;
  /** Trait ouvert : part du virage faite dans le sens minoritaire (0 : courbe d'un seul côté, 1 : en S équilibré). */
  swing: number;
  /** Trait ouvert qui fait une boucle : où se trouve le milieu de ses tours, en part de la longueur (0 au début, 1 à la fin). */
  loopMid: number;
  /** Trait ouvert qui fait deux tours : chaque tour, son centre, son rayon moyen et l'écart de ses rayons (0 = un rond). */
  loops: Array<{ cx: number; cy: number; r: number; cv: number }>;
  /**
   * Trait ouvert en marches (une ligne de toits, des créneaux) : part de la longueur tracée à l'horizontale ou à la verticale
   * (`axis`), part à la verticale seule (`vert`), paliers couchés de gauche à droite (`flats`) et hauteur de chaque montée ou
   * descente debout (`risers`).
   */
  steps: { axis: number; vert: number; flats: Array<{ x0: number; x1: number; y: number }>; risers: number[] };
  /** Trait ouvert : crêtes comptées de près (peu lissé, petit seuil) ; les petites cimes d'une lisière que les bosses fondent ensemble. */
  crests: number;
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

/** Contour fermé repris à pas égal (n points). */
function resample(pts: Pt[], n: number): Pt[] {
  const ring = [...pts, pts[0]!];
  const acc = [0];
  for (let i = 1; i < ring.length; i++) acc.push(acc[i - 1]! + Math.hypot(ring[i]!.x - ring[i - 1]!.x, ring[i]!.y - ring[i - 1]!.y));
  const L = acc[acc.length - 1]!;
  if (!(L > 0)) return pts.slice(0, n);
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / n;
    while (j < ring.length - 1 && acc[j]! < d) j++;
    const t = (d - acc[j - 1]!) / Math.max(1e-9, acc[j]! - acc[j - 1]!);
    out.push({ x: ring[j - 1]!.x + (ring[j]!.x - ring[j - 1]!.x) * t, y: ring[j - 1]!.y + (ring[j]!.y - ring[j - 1]!.y) * t });
  }
  return out;
}
/**
 * Ce qu'un contour fermé montre de lui : l'ellipse de ses moments et l'écart à elle, ses coins (saillants ou rentrants
 * selon le sens du tour) et sa part de boîte.
 */
function closedShape(raw: Pt[], b: { x0: number; y0: number; x1: number; y1: number }) {
  const P = resample(raw, 128);
  const n = P.length;
  let [cx, cy] = [0, 0];
  for (const p of P) [cx, cy] = [cx + p.x / n, cy + p.y / n];
  let [sxx, syy, sxy] = [0, 0, 0];
  for (const p of P) [sxx, syy, sxy] = [sxx + ((p.x - cx) ** 2) / n, syy + ((p.y - cy) ** 2) / n, sxy + ((p.x - cx) * (p.y - cy)) / n];
  const tr = sxx + syy;
  const disc = Math.sqrt(Math.max(0, ((sxx - syy) / 2) ** 2 + sxy * sxy));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(1e-9, tr / 2 - disc);
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ellipse = { cx, cy, a: Math.sqrt(2 * l1), b: Math.sqrt(2 * l2), angle };
  const [ca, sa] = [Math.cos(angle), Math.sin(angle)];
  let err = 0;
  for (const p of P) {
    const [dx, dy] = [p.x - cx, p.y - cy];
    const u = dx * ca + dy * sa;
    const v = -dx * sa + dy * ca;
    err += Math.abs(Math.hypot(u / ellipse.a, v / ellipse.b) - 1) / n;
  }
  // demi-axes rendus : l'étendue du contour le long des axes de l'ellipse (les moments sous-estiment un ovale tracé)
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of P) {
    const [dx, dy] = [p.x - cx, p.y - cy];
    const u = dx * ca + dy * sa;
    const v = -dx * sa + dy * ca;
    [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
  }
  const shown = { cx: cx + ((u0 + u1) / 2) * ca - ((v0 + v1) / 2) * sa, cy: cy + ((u0 + u1) / 2) * sa + ((v0 + v1) / 2) * ca, a: (u1 - u0) / 2, b: (v1 - v0) / 2, angle };
  // coins : là où le contour tourne d'un coup (à petite échelle presque autant qu'à grande) ; un arc, une bouffée ou le bout
  // d'un ovale tournent peu à peu et n'en sont pas
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += (P[j]!.x + P[i]!.x) * (P[j]!.y - P[i]!.y);
  const orient = area > 0 ? 1 : -1;
  const turnAt = (i: number, k: number) => {
    const [a, p, c] = [P[(i - k + n) % n]!, P[i]!, P[(i + k) % n]!];
    const [ux, uy, vx, vy] = [p.x - a.x, p.y - a.y, c.x - p.x, c.y - p.y];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  };
  const T2 = P.map((_, i) => turnAt(i, 2));
  const T6 = P.map((_, i) => turnAt(i, 6));
  const corners: GestureRead['corners'] = [];
  for (let i = 0; i < n; i++) {
    const t = Math.abs(T2[i]!);
    if (t < (40 * Math.PI) / 180) continue;
    if (Math.sign(T2[i]!) !== Math.sign(T6[i]!) || t / Math.max(1e-9, Math.abs(T6[i]!)) < 0.55) continue;
    let top = true;
    for (let d = 1; d <= 4 && top; d++) if (Math.abs(T2[(i + d) % n]!) > t || Math.abs(T2[(i - d + n) % n]!) >= t) top = false;
    if (top) corners.push({ x: P[i]!.x, y: P[i]!.y, turn: t, convex: T2[i]! * orient < 0 });
  }
  const fill = Math.abs(area / 2) / Math.max(1e-9, (b.x1 - b.x0) * (b.y1 - b.y0));
  return { ellipse: shown, ellipseErr: err, corners, fill, heart: heartOf(P) };
}

/** Enveloppe convexe d'un contour : indices de ses sommets, dans l'ordre du contour. */
function hullIdx(P: Pt[]): number[] {
  const idx = P.map((_, i) => i).sort((i, j) => P[i]!.x - P[j]!.x || P[i]!.y - P[j]!.y);
  const cross = (o: Pt, a: Pt, c: Pt) => (a.x - o.x) * (c.y - o.y) - (a.y - o.y) * (c.x - o.x);
  const half = (order: number[]) => {
    const h: number[] = [];
    for (const i of order) {
      while (h.length >= 2 && cross(P[h[h.length - 2]!]!, P[h[h.length - 1]!]!, P[i]!) <= 0) h.pop();
      h.push(i);
    }
    h.pop();
    return h;
  };
  return [...half(idx), ...half([...idx].reverse())].sort((i, j) => i - j);
}

/**
 * Un cœur : le contour s'écarte de son enveloppe convexe en un seul creux marqué (le haut, entre les deux lobes) ; le point le
 * plus loin du creux est la pointe, et le contour s'y resserre ; les deux bords du creux (le haut des lobes) sont de part et
 * d'autre de l'axe creux-pointe, du côté du creux. Un nuage ou une étoile ont plusieurs creux ; un croissant, un creux immense
 * dont les cornes sont les points les plus loin ; une bulle, une pointe en face d'un bout rond.
 */
function heartOf(P: Pt[]): GestureRead['heart'] {
  const none = { score: 0, cleft: P[0] ?? { x: 0, y: 0 }, tip: P[0] ?? { x: 0, y: 0 } };
  const n = P.length;
  if (n < 16) return none;
  const H = hullIdx(P);
  if (H.length < 3) return none;
  let D = 0;
  for (const i of H) for (const j of H) D = Math.max(D, Math.hypot(P[i]!.x - P[j]!.x, P[i]!.y - P[j]!.y));
  if (!(D > 0)) return none;
  // creux : entre deux sommets voisins de l'enveloppe, le point du contour le plus loin de leur corde
  const dents: Array<{ k: number; depth: number; a: number; b: number }> = [];
  for (let h = 0; h < H.length; h++) {
    const [a, b] = [H[h]!, H[(h + 1) % H.length]!];
    const span = (b - a + n) % n;
    if (span < 2) continue;
    const [A, B] = [P[a]!, P[b]!];
    const l = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9;
    let best = { k: a, depth: 0 };
    for (let s = 1; s < span; s++) {
      const k = (a + s) % n;
      const d = Math.abs((P[k]!.x - A.x) * (B.y - A.y) - (P[k]!.y - A.y) * (B.x - A.x)) / l;
      if (d > best.depth) best = { k, depth: d };
    }
    dents.push({ ...best, a, b });
  }
  dents.sort((x, y) => y.depth - x.depth);
  const d1 = dents[0];
  if (!d1) return none;
  const r1 = d1.depth / D;
  const r2 = (dents[1]?.depth ?? 0) / D;
  const r3 = (dents[2]?.depth ?? 0) / D;
  const C = P[d1.k]!;
  // la pointe : le point du contour le plus avancé dans la direction qui part du creux vers l'intérieur (perpendiculaire au
  // pont de l'enveloppe entre les deux lobes) ; le plus loin du creux serait le flanc d'un lobe sur un cœur large et court
  const [A0, B0] = [P[d1.a]!, P[d1.b]!];
  let [nx, ny] = [-(B0.y - A0.y), B0.x - A0.x];
  const nl = Math.hypot(nx, ny) || 1e-9;
  [nx, ny] = [nx / nl, ny / nl];
  let [mx, my] = [0, 0];
  for (const p of P) [mx, my] = [mx + p.x / n, my + p.y / n];
  if ((mx - C.x) * nx + (my - C.y) * ny < 0) [nx, ny] = [-nx, -ny];
  let T = C;
  for (const p of P) if ((p.x - C.x) * nx + (p.y - C.y) * ny > (T.x - C.x) * nx + (T.y - C.y) * ny) T = p;
  const L = Math.hypot(T.x - C.x, T.y - C.y);
  if (!(L > 0)) return none;
  const [ux, uy] = [(T.x - C.x) / L, (T.y - C.y) / L];
  const along = (p: Pt) => ((p.x - C.x) * ux + (p.y - C.y) * uy) / L;
  const across = (p: Pt) => ((p.x - C.x) * -uy + (p.y - C.y) * ux) / L;
  // les deux lobes : les bords du creux, de part et d'autre de l'axe, près du creux
  const [A, B] = [P[d1.a]!, P[d1.b]!];
  const [sa, sb] = [across(A), across(B)];
  const sides = sa * sb < 0 ? Math.min(Math.abs(sa), Math.abs(sb)) / Math.max(Math.abs(sa), Math.abs(sb)) : 0;
  const near = Math.max(along(A), along(B));
  // le contour se resserre vers la pointe : largeur à 85 % de l'axe rapportée à la plus grande, qui est dans la moitié du creux
  const bins = 20;
  const lo = new Array<number>(bins).fill(Infinity);
  const hi = new Array<number>(bins).fill(-Infinity);
  for (const p of P) {
    const t = along(p);
    if (t < 0 || t > 1) continue;
    const k = Math.min(bins - 1, Math.floor(t * bins));
    const s = across(p);
    [lo[k], hi[k]] = [Math.min(lo[k]!, s), Math.max(hi[k]!, s)];
  }
  const width = (k: number) => (hi[k]! > lo[k]! ? hi[k]! - lo[k]! : 0);
  let [wMax, kMax] = [0, 0];
  for (let k = 0; k < bins; k++) if (width(k) > wMax) [wMax, kMax] = [width(k), k];
  const wTip = width(18) / Math.max(1e-9, wMax);
  // un lobe de chaque côté : autant de surface de part et d'autre de l'axe
  let [left, right] = [0, 0];
  for (let k = 0; k < bins; k++) if (hi[k]! > lo[k]!) [left, right] = [left + Math.max(0, -lo[k]!), right + Math.max(0, hi[k]!)];
  const balance = Math.min(left, right) / Math.max(1e-9, left, right);
  // un seul creux : les autres sont des tremblements (un nuage, une étoile en ont plusieurs presque aussi profonds)
  // (un cœur tremblé peut avoir un second creux, moindre ; un troisième presque aussi profond, ce sont des bouffées)
  const alone = (r2 < 0.018 ? 1 : clamp01(1 - (r2 / r1 - 0.45) / 0.3)) * (r3 < 0.018 ? 1 : clamp01(1 - (r3 / r1 - 0.3) / 0.25));
  const score =
    clamp01((r1 - 0.008) / 0.015) *
    clamp01(1 - (r1 - 0.45) / 0.15) *
    alone *
    clamp01((balance - 0.3) / 0.2) *
    clamp01((sides - 0.2) / 0.25) *
    clamp01(1 - (near - 0.12) / 0.12) *
    clamp01((0.4 - wTip) / 0.12) *
    (kMax <= 0.6 * bins ? 1 : 0.3);
  return { score, cleft: C, tip: T };
}

/** Trait ouvert repris à pas égal (n points). */
function resampleOpen(pts: Pt[], n: number): Pt[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  const L = acc[acc.length - 1]!;
  if (!(L > 0)) return pts.slice(0, n);
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / (n - 1);
    while (j < pts.length - 1 && acc[j]! < d) j++;
    const t = clamp01((d - acc[j - 1]!) / Math.max(1e-9, acc[j]! - acc[j - 1]!));
    out.push({ x: pts[j - 1]!.x + (pts[j]!.x - pts[j - 1]!.x) * t, y: pts[j - 1]!.y + (pts[j]!.y - pts[j - 1]!.y) * t });
  }
  return out;
}
/**
 * Ce qu'un trait ouvert montre de son chemin, dans l'ordre du tracé : sa droiture, les tours qu'il fait (une spirale) et ses
 * brisures (un éclair). Une brisure tourne d'un coup de plus de 50° à petite échelle presque autant qu'à grande.
 */
function openPath(raw: Pt[], diag: number) {
  const P = resampleOpen(smooth(raw, diag * 0.01), 96);
  const n = P.length;
  let L = 0;
  for (let i = 1; i < n; i++) L += Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y);
  const straight = L > 0 ? Math.hypot(P[n - 1]!.x - P[0]!.x, P[n - 1]!.y - P[0]!.y) / L : 0;
  const dir = (i: number, j: number) => Math.atan2(P[j]!.y - P[i]!.y, P[j]!.x - P[i]!.x);
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  let wind = 0;
  for (let i = 2; i < n; i++) wind += wrap(dir(i - 1, i) - dir(i - 2, i - 1));
  const turnAt = (i: number, k: number) => (i - k < 0 || i + k >= n ? 0 : wrap(dir(i, i + k) - dir(i - k, i)));
  const T2 = P.map((_, i) => turnAt(i, 2));
  const T5 = P.map((_, i) => turnAt(i, 5));
  const bends: Array<{ x: number; y: number; turn: number }> = [];
  for (let i = 3; i < n - 3; i++) {
    const t = Math.abs(T5[i]!);
    if (t < (50 * Math.PI) / 180 || Math.sign(T2[i]!) !== Math.sign(T5[i]!)) continue;
    let top = true;
    for (let d = 1; d <= 4 && top; d++) if (Math.abs(T5[Math.min(n - 1, i + d)]!) > t || Math.abs(T5[Math.max(0, i - d)]!) >= t) top = false;
    // une courbe régulière tourne peu à petite échelle : seuls les coudes vifs comptent
    if (top && Math.abs(T2[i]!) > 0.3 * t) bends.push({ x: P[i]!.x, y: P[i]!.y, turn: T5[i]! });
  }
  // virages de chaque côté, comptés hors des coudes vifs
  let [pos, neg] = [0, 0];
  for (let i = 3; i < n - 3; i++) {
    const t = T5[i]! / 5;
    if (Math.abs(T5[i]!) > (50 * Math.PI) / 180) continue;
    if (t > 0) pos += t;
    else neg -= t;
  }
  const swing = Math.min(pos, neg) / Math.max(1e-9, Math.max(pos, neg));
  // tours : le cumul du virage, point par point
  const cum = [0, 0];
  for (let i = 2; i < n; i++) cum.push(cum[i - 1]! + wrap(dir(i - 1, i) - dir(i - 2, i - 1)));
  const total = Math.abs(cum[n - 1]!);
  const acc = [0];
  for (let i = 1; i < n; i++) acc.push(acc[i - 1]! + Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y));
  let loopMid = 0.5;
  for (let i = 0; i < n; i++)
    if (Math.abs(cum[i]!) >= total / 2) {
      loopMid = acc[i]! / Math.max(1e-9, acc[n - 1]!);
      break;
    }
  const loops: Array<{ cx: number; cy: number; r: number; cv: number }> = [];
  if (total >= 1.6 * 2 * Math.PI) {
    let k0 = 0;
    for (let t = 1; t <= 2; t++) {
      let k1 = k0;
      while (k1 < n - 1 && Math.abs(cum[k1]!) < t * 2 * Math.PI) k1++;
      const Q = P.slice(k0, k1 + 1);
      if (Q.length < 6) break;
      let [cx, cy] = [0, 0];
      for (const q of Q) [cx, cy] = [cx + q.x / Q.length, cy + q.y / Q.length];
      const rs = Q.map((q) => Math.hypot(q.x - cx, q.y - cy));
      const r = rs.reduce((a, b) => a + b, 0) / rs.length;
      const sd = Math.sqrt(rs.reduce((a, b) => a + (b - r) ** 2, 0) / rs.length);
      loops.push({ cx, cy, r, cv: sd / Math.max(1e-9, r) });
      k0 = k1;
    }
  }
  return { straight, winding: wind / (2 * Math.PI), bends, swing, loopMid, loops };
}
/**
 * Les marches d'un trait ouvert (gauche à droite) : chaque petit pas est couché, debout ou en biais ; les pas couchés qui se
 * suivent font un palier, les pas debout une montée. Une ligne de toits ou des créneaux sont presque tout en paliers et
 * montées ; une vague ou des montagnes passent surtout en biais.
 */
function stepsOf(pts: Pt[], b: { x0: number; y0: number; x1: number; y1: number }): GestureRead['steps'] {
  const none = { axis: 0, vert: 0, flats: [], risers: [] };
  const diag = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  if (pts.length < 6 || !(diag > 0)) return none;
  const P = resampleOpen(smooth(pts, diag * 0.004), 400);
  const n = P.length;
  type Kind = 0 | 1 | 2; // couché, debout, en biais
  const kinds: Kind[] = [];
  const lens: number[] = [];
  let [L, Lh, Lv] = [0, 0, 0];
  for (let i = 1; i < n; i++) {
    const [dx, dy] = [P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y];
    const l = Math.hypot(dx, dy);
    const a = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
    const k: Kind = a < 22 ? 0 : a > 68 ? 1 : 2;
    kinds.push(k);
    lens.push(l);
    L += l;
    if (k === 0) Lh += l;
    else if (k === 1) Lv += l;
  }
  if (!(L > 0)) return none;
  // suites de pas de même sorte (un pas isolé dans une suite ne la coupe pas : un coin arrondi, un tremblement)
  const flats: Array<{ x0: number; x1: number; y: number }> = [];
  const risers: number[] = [];
  const W = b.x1 - b.x0;
  const H = b.y1 - b.y0;
  let i = 0;
  while (i < kinds.length) {
    const k = kinds[i]!;
    let j = i;
    while (j + 1 < kinds.length && (kinds[j + 1] === k || (j + 2 < kinds.length && kinds[j + 2] === k && kinds[j + 1] === 2))) j++;
    if (k === 0) {
      const [a, z] = [P[i]!, P[j + 1]!];
      let y = 0;
      for (let t = i; t <= j + 1; t++) y += P[t]!.y / (j + 2 - i);
      if (Math.abs(z.x - a.x) >= 0.012 * W) flats.push({ x0: Math.min(a.x, z.x), x1: Math.max(a.x, z.x), y });
    } else if (k === 1) {
      const d = Math.abs(P[j + 1]!.y - P[i]!.y);
      if (d >= 0.03 * Math.max(H, 0.05 * W)) risers.push(d);
    }
    i = j + 1;
  }
  return { axis: (Lh + Lv) / L, vert: Lv / L, flats, risers };
}

/**
 * Un 8 : le contour se croise, et les deux boucles qu'il fait de part et d'autre du croisement tournent en sens contraires
 * avec des aires voisines (un bout qui dépasse en refermant un rond ne fait qu'une petite boucle).
 */
function eightOf(raw: Pt[]): number {
  const P = resample(raw, 96);
  const n = P.length;
  const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => {
    const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  const area = (Q: Pt[]) => {
    let s = 0;
    for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) s += (Q[j]!.x + Q[i]!.x) * (Q[j]!.y - Q[i]!.y);
    return s / 2;
  };
  let best = 0;
  let count = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (!cross(P[i]!, P[(i + 1) % n]!, P[j]!, P[(j + 1) % n]!)) continue;
      count++;
      const A = area(P.slice(i + 1, j + 1));
      const B = area([...P.slice(j + 1), ...P.slice(0, i + 1)]);
      if (A * B >= 0) continue;
      best = Math.max(best, clamp01((Math.min(Math.abs(A), Math.abs(B)) / Math.max(1e-9, Math.max(Math.abs(A), Math.abs(B))) - 0.15) / 0.25));
    }
  return count === 1 ? best : count === 2 ? 0.4 * best : 0;
}

/**
 * Fin d'un contour fermé : le trait qui repasse sur son départ (ou piétine en attendant la reconnaissance) est coupé là où il
 * en passe le plus près, dans le dernier quart du tracé. Sans quoi le bout qui dépasse fait un coin ou un croisement de trop.
 */
function trimClosure(raw: Pt[]): Pt[] {
  const acc = [0];
  for (let i = 1; i < raw.length; i++) acc.push(acc[i - 1]! + Math.hypot(raw[i]!.x - raw[i - 1]!.x, raw[i]!.y - raw[i - 1]!.y));
  const L = acc[acc.length - 1]!;
  const s = raw[0]!;
  let [best, at] = [Infinity, raw.length - 1];
  for (let i = raw.length - 1; i > 0 && acc[i]! >= 0.75 * L; i--) {
    const d = Math.hypot(raw[i]!.x - s.x, raw[i]!.y - s.y);
    if (d < best - 1e-9) [best, at] = [d, i];
  }
  return at < raw.length - 1 ? raw.slice(0, at + 1) : raw;
}

/** Lit un tracé (coordonnées de la page, y vers le bas). */
export function readGesture(raw: Pt[]): GestureRead {
  const closed = closedPath(raw);
  const b0 = boundsOf(raw);
  const diag = Math.hypot(b0.x1 - b0.x0, b0.y1 - b0.y0) || 1;
  const path = raw.length > 3 ? openPath(raw, diag) : { straight: 0, winding: 0, bends: [], swing: 0, loopMid: 0.5, loops: [] };
  // un contour fermé qui dépasse son départ (ou s'y attarde) : on coupe ce qui revient sur le début (deux tours, c'est un anneau)
  if (closed && Math.abs(path.winding) < 1.6) raw = trimClosure(raw);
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
  const shape = closed
    ? closedShape(raw, b0)
    : { ellipse: { cx: 0, cy: 0, a: 0, b: 0, angle: 0 }, ellipseErr: 1, corners: [], fill: 0, heart: { score: 0, cleft: a, tip: a } };
  const eight = closed && raw.length > 8 ? eightOf(raw) : 0;
  const steps = closed ? { axis: 0, vert: 0, flats: [], risers: [] } : stepsOf(pts, b0);
  const crests = closed || pts.length < 6 ? 0 : turns(smooth(pts, diag * 0.004).map((p) => p.y), Math.max(0.07 * (b0.y1 - b0.y0), 0.004 * diag)).filter((t) => t.up).length;
  return { pts, reversed, closed, bounds: b0, length, tilt, back, bumps, base, peaky, lobes, roundness, ...shape, ...path, eight, steps, crests };
}

/** Bosses dont la crête est à l'intérieur (un trait qui monte jusqu'à son bout n'a pas de bosse au milieu). */
const innerBumps = (g: GestureRead) => g.bumps.filter((b) => Math.min(b.xc - b.x0, b.x1 - b.xc) >= 0.15 * Math.max(1e-9, b.x1 - b.x0));
/** Part remplie mesurée dans les axes du contour (son ellipse) : ne change pas quand on tourne le tracé. */
const fillOf = (g: GestureRead) => (g.fill * (g.bounds.x1 - g.bounds.x0) * (g.bounds.y1 - g.bounds.y0)) / Math.max(1e-9, 4 * g.ellipse.a * g.ellipse.b);
const convexOf = (g: GestureRead) => g.corners.filter((c) => c.convex).length;
/** Le contour suit-il son ellipse (1) ou s'en écarte-t-il (0, à partir de l'écart d'un carré) ? */
const smoothOf = (g: GestureRead) => clamp01(1 - (g.ellipseErr - 0.035) / 0.06) * (convexOf(g) >= 3 ? 0.3 : convexOf(g) === 2 ? 0.55 : 1);
const aspectOf = (g: GestureRead) => g.ellipse.a / Math.max(1e-9, g.ellipse.b);
/** Biais moyen des côtés entre coins, de 0° (côtés droits) à 45° (côtés en diagonale). */
function sideSlant(g: GestureRead): number {
  const c = g.corners;
  if (c.length < 2) return 0;
  let s = 0;
  for (let i = 0; i < c.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    const deg = (Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
    const m = deg % 90;
    s += Math.min(m, 90 - m);
  }
  return s / c.length;
}

/**
 * Deux pointes : leur corde, et le décalage du centre du tracé par rapport au milieu des pointes, rapporté à la corde
 * (0 : symétrique, une feuille ; vers 0,4 : un demi-cercle, dont le centre est loin du diamètre).
 */
function twoTips(g: GestureRead): { chord: number; off: number; bulge: number } | null {
  const C = g.corners.filter((c) => c.convex);
  if (C.length !== 2) return null;
  const [a, b] = [C[0]!, C[1]!];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  let [cx, cy] = [0, 0];
  for (const p of g.pts) [cx, cy] = [cx + p.x / g.pts.length, cy + p.y / g.pts.length];
  const off = Math.hypot(cx - (a.x + b.x) / 2, cy - (a.y + b.y) / 2) / Math.max(1e-9, chord);
  // bombé de chaque côté de la corde : le moindre des deux (une feuille bombe des deux côtés, un demi-cercle d'un seul)
  let [pos, neg] = [0, 0];
  const [ux, uy] = [(b.x - a.x) / Math.max(1e-9, chord), (b.y - a.y) / Math.max(1e-9, chord)];
  for (const p of g.pts) {
    const d = (p.x - a.x) * -uy + (p.y - a.y) * ux;
    [pos, neg] = [Math.max(pos, d), Math.max(neg, -d)];
  }
  return { chord, off, bulge: Math.min(pos, neg) / Math.max(1e-9, chord) };
}
/** Côtés d'un contour à quatre coins : combien sont presque horizontaux, combien penchent de 10 à 40° sur la verticale. */
function sideKinds(g: GestureRead): { flat: number; lean: number } {
  const C = g.corners;
  let [flat, lean] = [0, 0];
  for (let i = 0; i < C.length; i++) {
    const [a, b] = [C[i]!, C[(i + 1) % C.length]!];
    const d = (Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
    const fromH = Math.min(d, 180 - d);
    if (fromH < 12) flat++;
    else if (fromH > 50 && fromH < 80) lean++;
  }
  return { flat, lean };
}

/** Brisures alternées (un coup d'un côté, un coup de l'autre). */
function alternations(g: GestureRead): number {
  let alt = 0;
  for (let i = 1; i < g.bends.length; i++) if (Math.sign(g.bends[i]!.turn) !== Math.sign(g.bends[i - 1]!.turn)) alt++;
  return alt;
}
/**
 * Un trait à bras : des coudes presque droits, reliés par des segments couchés ou debout (un cactus), et au moins un segment
 * couché. Un éclair tourne aussi, mais ses segments sont en biais.
 */
function armedOf(g: GestureRead): number {
  const raw = g.reversed ? [...g.pts].reverse() : g.pts;
  const V = [raw[0]!, ...g.bends, raw[raw.length - 1]!];
  const right = g.bends.filter((b) => Math.abs(b.turn) > (55 * Math.PI) / 180 && Math.abs(b.turn) < (125 * Math.PI) / 180).length;
  if (right < 2 || right < 0.6 * g.bends.length) return 0;
  let [axis, flat, all] = [0, 0, 0];
  for (let i = 1; i < V.length; i++) {
    const [a, b] = [V[i - 1]!, V[i]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const d = (Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
    const fromH = Math.min(d, 180 - d);
    all += l;
    if (fromH < 22 || fromH > 68) axis += l;
    if (fromH < 22) flat++;
  }
  return flat ? clamp01((axis / Math.max(1e-9, all) - 0.6) / 0.25) : 0;
}
/** Flèche d'un trait ouvert : son plus grand écart à la corde, rapporté à la corde. */
function sagOf(g: GestureRead): number {
  const [a, z] = [g.pts[0]!, g.pts[g.pts.length - 1]!];
  const l = Math.hypot(z.x - a.x, z.y - a.y) || 1e-9;
  let m = 0;
  for (const p of g.pts) m = Math.max(m, Math.abs((p.x - a.x) * (z.y - a.y) - (p.y - a.y) * (z.x - a.x)) / l);
  return m / l;
}
/** Des pointes en éventail : trois et plus, toutes (sauf la base) dans le haut du contour. */
function fannedOf(g: GestureRead): boolean {
  const C = g.corners.filter((c) => c.convex);
  const top = C.filter((c) => c.y < g.bounds.y0 + 0.55 * (g.bounds.y1 - g.bounds.y0));
  return g.closed && C.length >= 3 && top.length >= 3 && top.length >= C.length - 1;
}
/** Deux tours presque ronds, l'un dans l'autre, à peu près autour du même centre : un anneau. */
function twoLoopsOf(g: GestureRead): number {
  const [a, b] = g.loops;
  if (!a || !b || Math.abs(g.winding) > 2.7) return 0;
  const [o, i] = a.r >= b.r ? [a, b] : [b, a];
  const near = Math.hypot(o.cx - i.cx, o.cy - i.cy) < 0.35 * o.r;
  return near && o.cv < 0.18 && i.cv < 0.18 && i.r < 0.92 * o.r && i.r > 0.25 * o.r ? 1 : 0;
}
/** Profondeur des pointes d'un contour fermé : (rayon le plus long − le plus court) / le plus long, vu du centre. */
function depthOf(g: GestureRead): number {
  const c = { x: g.ellipse.cx, y: g.ellipse.cy };
  let [lo, hi] = [Infinity, 0];
  for (const p of g.pts) {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    [lo, hi] = [Math.min(lo, d), Math.max(hi, d)];
  }
  return (hi - lo) / Math.max(1e-9, hi);
}
/** La pointe d'une bulle : une seule pointe, qui dépasse du contour, avec ses creux tout près d'elle. */
function tailOf(g: GestureRead): number {
  const C = g.corners.filter((c) => c.convex);
  const cc = g.corners.filter((c) => !c.convex);
  if (C.length !== 1 || cc.length > 2) return 0;
  const t = C[0]!;
  const e = g.ellipse;
  const R = Math.sqrt(e.a * e.b);
  const out = Math.hypot(t.x - e.cx, t.y - e.cy) / Math.max(1e-9, R);
  // sans creux marqué, la pointe doit partir de biais (celle d'une goutte prolonge son grand axe)
  const tipAng = Math.atan2(t.y - e.cy, t.x - e.cx);
  const offAxis = Math.abs(Math.atan2(Math.sin(2 * (tipAng - e.angle)), Math.cos(2 * (tipAng - e.angle)))) / 2;
  const close = cc.length ? cc.every((k) => Math.hypot(k.x - t.x, k.y - t.y) < 1.2 * R) : offAxis > Math.PI / 9 && e.a > 1.25 * e.b;
  return close ? clamp01((out - 1.05) / 0.25) : 0;
}
/** Une croix : huit pointes et quatre creux, les creux près du centre. */
function plusOf(g: GestureRead): number {
  const C = g.corners.filter((c) => c.convex);
  const cc = g.corners.filter((c) => !c.convex);
  if (C.length < 7 || C.length > 9 || cc.length < 3 || cc.length > 5) return 0;
  const e = g.ellipse;
  const R = Math.max(...g.pts.map((p) => Math.hypot(p.x - e.cx, p.y - e.cy)));
  return cc.every((k) => Math.hypot(k.x - e.cx, k.y - e.cy) < 0.6 * R) ? 1 : 0;
}
/** Un triangle allongé : trois coins, l'un pointu et loin des deux autres (un fanion). */
function pennantOf(g: GestureRead): number {
  const C = g.corners.filter((c) => c.convex);
  if (C.length !== 3 || g.corners.length !== 3) return 0;
  const d = [0, 1, 2].map((i) => Math.hypot(C[(i + 1) % 3]!.x - C[i]!.x, C[(i + 1) % 3]!.y - C[i]!.y)).sort((x, y) => x - y);
  return clamp01((d[1]! / Math.max(1e-9, d[0]!) - 1.4) / 0.4);
}
/** Un V : une seule brisure vive, plus basse que les deux bouts, sur un trait plus large que haut. */
function chevronOf(g: GestureRead): number {
  if (g.bends.length !== 1) return 0;
  const b = g.bends[0]!;
  const [a, z] = [g.pts[0]!, g.pts[g.pts.length - 1]!];
  const w = g.bounds.x1 - g.bounds.x0;
  const h = g.bounds.y1 - g.bounds.y0;
  const below = b.y > Math.max(a.y, z.y) - 0.1 * h && b.x > g.bounds.x0 + 0.2 * w && b.x < g.bounds.x1 - 0.2 * w;
  return below && Math.abs(b.turn) > (60 * Math.PI) / 180 ? clamp01((w / Math.max(1e-9, h) - 0.9) / 0.6) : 0;
}
/** Deux pointes à la même hauteur, une à chaque bout : une amande couchée (un œil). */
function almondOf(g: GestureRead): number {
  const t = twoTips(g);
  if (!t || g.corners.length !== 2) return 0;
  const [a, b] = g.corners;
  const ang = (Math.abs(Math.atan2(b!.y - a!.y, b!.x - a!.x)) * 180) / Math.PI;
  const flat = Math.min(ang, 180 - ang);
  // bombée des deux côtés, sans renflements (une base plate et des bouffées, c'est un nuage)
  return flat < 20 && t.off < 0.15 && t.bulge > 0.08 && g.lobes <= 2 ? 1 : 0;
}
/** Un trait qui monte du sol : sa corde est presque debout et il est plus haut que large. */
function uprightOf(g: GestureRead): number {
  const [a, z] = [g.pts[0]!, g.pts[g.pts.length - 1]!];
  const v = Math.abs(z.y - a.y) / Math.max(1e-9, Math.hypot(z.x - a.x, z.y - a.y));
  const w = g.bounds.x1 - g.bounds.x0;
  const h = g.bounds.y1 - g.bounds.y0;
  return clamp01((v - 0.55) / 0.3) * clamp01(h / Math.max(1e-9, w) / 0.9);
}

/**
 * Un trait en marches : presque tout couché ou debout, avec de vraies montées, et plusieurs paliers (une ligne de toits,
 * des créneaux). 0 pour une vague ou des montagnes, qui passent en biais.
 */
export function rectOf(g: GestureRead): number {
  const s = g.steps;
  if (g.closed || s.flats.length < 2 || s.risers.length < 2) return 0;
  return clamp01((s.axis - 0.6) / 0.2) * clamp01((s.vert - 0.1) / 0.12) * (s.flats.length >= 3 ? 1 : 0.5);
}
/** Les dents d'un trait en marches : les montées courtes (hors tours) et leur régularité (1 = toutes pareilles, des créneaux). */
export function teethOf(g: GestureRead): { n: number; size: number; regular: number } {
  const r = [...g.steps.risers].sort((a, b) => a - b);
  if (r.length < 4) return { n: 0, size: 0, regular: 0 };
  const med = r[Math.floor(r.length / 2)]!;
  const small = r.filter((x) => x <= 1.6 * med);
  const m = small.reduce((s, x) => s + x, 0) / small.length;
  const cv = Math.sqrt(small.reduce((s, x) => s + (x - m) ** 2, 0) / small.length) / Math.max(1e-9, m);
  // les paliers des dents sont sur deux niveaux (le haut des merlons, le bas des créneaux) ; une ligne de toits en a beaucoup
  const ys = g.steps.flats.map((f) => f.y).sort((a, b) => a - b);
  const [hi, lo] = [ys[Math.floor(ys.length * 0.25)]!, ys[Math.floor(ys.length * 0.75)]!];
  // (les tours sont au-dessus des dents : on ne compte que les paliers d'en bas)
  // (l'écart des deux niveaux est la hauteur d'une dent ; chaque palier tombe près de l'un d'eux)
  const gap = lo - hi;
  const tol = 0.25 * gap;
  const band = ys.filter((y) => y >= hi - tol);
  const two = band.filter((y) => Math.min(Math.abs(y - hi), Math.abs(y - lo)) < tol).length / Math.max(1, band.length);
  const fit = gap > 0.6 * m && gap < 1.6 * m ? 1 : 0;
  return { n: small.length, size: m, regular: fit * clamp01(1 - (cv - 0.22) / 0.3) * clamp01((two - 0.6) / 0.3) };
}
/** Beaucoup de petites bosses (une lisière d'arbres) : de 0 (quatre bosses et moins) à 1 (huit et plus). */
export const crowdOf = (g: GestureRead) => clamp01((Math.max(g.bumps.length, g.crests) - 4) / 4);

/** Note d'un tracé pour une signature, de 0 (incompatible) à 1. */
export function scoreGesture(sig: GestureSig, g: GestureRead): number {
  if (sig.input !== 'any' && (sig.input === 'closed') !== g.closed) return 0;
  let s = 1;
  // un contour parcouru deux fois (deux tours) n'est pas une surface simple : il revient d'abord à l'anneau
  if (g.closed && Math.abs(g.winding) >= 1.6 && !sig.rules.includes('twoloops')) s *= 0.5;
  const w = g.bounds.x1 - g.bounds.x0;
  const h = g.bounds.y1 - g.bounds.y0;
  // un trait en marches (des toits, des créneaux) ou en lisière (beaucoup de petites bosses) passe d'abord à la ville, au rempart, à la forêt
  const rect = sig.input === 'closed' ? 0 : rectOf(g);
  const crowd = sig.input === 'closed' ? 0 : crowdOf(g);
  for (const r of sig.rules) {
    if (r === 'horizontal') s *= clamp01(1 - g.tilt / 0.7) * clamp01(1 - g.back * 3) * clamp01(w / Math.max(1e-9, h) / 1.5);
    // une vague a des crêtes arrondies : des pointes vives la font passer derrière la montagne
    else if (r === 'wavy') s *= innerBumps(g).length ? clamp01(0.55 + 0.15 * g.bumps.length) * (1 - 0.6 * clamp01((g.peaky - 0.45) / 0.4)) * (1 - 0.5 * crowd) * (1 - 0.7 * rect) : 0;
    // des pointes : toujours proposée (des collines aussi), en tête quand les pointes sont vives
    else if (r === 'peaky') s *= innerBumps(g).length ? (0.45 + 0.55 * clamp01((g.peaky - 0.3) / 0.5)) * (1 - 0.4 * crowd) * (1 - 0.7 * rect) : 0;
    // des marches de hauteurs inégales : une ligne de toits (des dents toutes pareilles, ce sont des créneaux)
    else if (r === 'stepped') s *= 0.97 * rect * (1 - 0.4 * teethOf(g).regular);
    // des dents régulières, avec ou sans tours : un rempart
    else if (r === 'crenel') {
      const t = teethOf(g);
      s *= 0.97 * rect * (t.n >= 4 ? 0.6 + 0.4 * t.regular : 0.45);
    }
    // beaucoup de petites bosses, sans marches : une lisière de forêt
    else if (r === 'bushy') s *= Math.max(innerBumps(g).length, g.crests) >= 4 ? (0.5 + 0.47 * crowd) * (1 - 0.8 * rect) : 0;
    // une seule bosse, haute pour sa largeur (un ∩) : une colline basse reste à la vague et à la montagne
    else if (r === 'arched') {
      const b = g.bumps[0];
      const rise = b ? (g.base - b.yc) / Math.max(1e-9, w) : 0;
      s *= g.bumps.length === 1 ? (0.35 + 0.6 * clamp01((rise - 0.15) / 0.35)) * clamp01(1 - g.back * 3) * (innerBumps(g).length ? 1 : 0.4) : g.bumps.length === 2 ? 0.2 : 0;
    } else if (r === 'round') s *= clamp01((g.roundness - 0.35) / 0.45);
    // des renflements sans coin saillant : les bouffées se rejoignent par des creux (coins rentrants)
    // (les creux entre bouffées sont des coins rentrants ; un seul creux et une pointe, c'est un cœur ; sans creux, une tache)
    else if (r === 'puffy') {
      const cc = g.corners.length - convexOf(g);
      s *= (g.lobes >= 3 ? 1 : 0.4) * (convexOf(g) >= 3 ? 0.3 : 1) * (cc >= 2 ? 1 : 0.8) * (cc === 1 && convexOf(g) === 1 ? 0.5 : 1) * (g.lobes >= 5 && aspectOf(g) < 1.3 ? 0.85 : 1);
    }
    // une ellipse : le contour la suit de près
    else if (r === 'smooth') s *= 0.1 + 0.9 * smoothOf(g);
    else if (r === 'even') s *= Math.max(0.15, clamp01(1 - (aspectOf(g) - 1.15) / 0.3));
    else if (r === 'long') s *= Math.max(0.15, clamp01((aspectOf(g) - 1.1) / 0.3));
    // quatre coins saillants, côtés en biais (losange)
    // un contour qui remplit presque sa boîte (≥ 0,9) : un rectangle, à coins vifs ou arrondis (un ovale en remplit 0,79)
    else if (r === 'square') s *= clamp01((g.fill - 0.82) / 0.1) * (convexOf(g) <= 4 && g.corners.length === convexOf(g) ? 1 : 0.3);
    else if (r === 'diagonal') {
      const four = convexOf(g) === 4 && g.corners.length === 4;
      const dev = sideSlant(g);
      const al = clamp01(1 - (45 - dev) / 25);
      s *= four ? (1 - 0.85 * smoothOf(g)) * (0.2 + 0.8 * al) : 0.05;
    }
    // des coins saillants, trois ou plus (polygones, étoiles) ; quatre coins droits vont d'abord au rectangle et au losange
    // une forme libre fermée, sans coin saillant : d'autant plus qu'elle s'écarte d'une ellipse (une tache)
    else if (r === 'blobby') s *= (convexOf(g) === 0 ? 1 : 0.2) * (0.45 + 0.45 * (1 - smoothOf(g))) * (g.lobes >= 3 && g.corners.length >= 3 ? 0.7 : 1);
    // un creux (coin rentrant) et une pointe : un cœur
    else if (r === 'notched') {
      const cc = g.corners.length - convexOf(g);
      // (un creux tout près de la pointe, c'est la naissance de la queue d'une bulle)
      const byCorners = cc >= 1 && convexOf(g) >= 1 && convexOf(g) <= 2 ? (cc === 1 ? 1 : 0.5) * (convexOf(g) === 1 ? 1 : 0.6) * (tailOf(g) > 0.5 ? 0.6 : 1) : 0;
      // ou, sans coins nets, la silhouette d'un cœur (creux adouci, pointe arrondie, tracé tremblé)
      // (des coins sans la silhouette, un tremblement peut-être : un peu moins sûr)
      s *= Math.max(byCorners * (0.6 + 0.4 * clamp01(g.heart.score / 0.5)), 0.99 * g.heart.score);
    }
    // une seule pointe, le reste arrondi : une goutte
    else if (r === 'tipped') s *= (convexOf(g) === 1 && g.corners.length === 1 ? 0.95 : convexOf(g) === 1 ? 0.4 : 0) * (tailOf(g) > 0.5 ? 0.6 : 1);
    // deux pointes opposées, contour bombé des deux côtés : une feuille
    else if (r === 'twotips') {
      const t = twoTips(g);
      s *= t && g.corners.length === 2 && fillOf(g) >= 0.45 ? 0.95 * clamp01(1 - (t.off - 0.1) / 0.15) * clamp01((t.bulge - 0.06) / 0.08) * (almondOf(g) ? 0.85 : 1) : 0;
    }
    // deux pointes, peu de surface : un croissant
    else if (r === 'crescent') {
      const t = twoTips(g);
      s *= t && g.corners.length === 2 ? 0.95 * clamp01((0.6 - fillOf(g)) / 0.15) * clamp01((t.off - 0.08) / 0.1) : 0;
    }
    // deux coins, un côté droit et l'arc : le centre du tracé loin du diamètre
    else if (r === 'halfround') {
      const t = twoTips(g);
      s *= t && g.corners.length === 2 && fillOf(g) >= 0.5 ? 0.95 * clamp01((t.off - 0.08) / 0.08) : 0;
    }
    // quatre coins, deux côtés presque horizontaux et deux en biais : un parallélogramme
    else if (r === 'slanted') {
      const four = convexOf(g) === 4 && g.corners.length === 4;
      const k = sideKinds(g);
      s *= four ? (k.flat === 2 && k.lean === 2 ? 0.95 : 0.1) : 0.02;
    }
    // un trait droit, sans coude
    else if (r === 'straight') s *= g.straight >= 0.95 && !g.bends.length && sagOf(g) < 0.035 ? 0.95 * clamp01((g.straight - 0.95) / 0.03) : 0;
    // un chemin : droit ou courbe, sans tours ni brisures ; ondulé ou en bosse, il revient d'abord à la vague et à l'arche
    else if (r === 'pathy') s *= Math.abs(g.winding) < 1.1 && g.bends.length <= 1 ? 0.85 * (innerBumps(g).length >= 2 ? 0.45 : innerBumps(g).length === 1 ? 0.7 : 1) : 0;
    // plutôt couché : couché, il passe devant un simple chemin
    else if (r === 'flat') s *= 0.6 + 0.45 * clamp01(1 - g.tilt / 0.5);
    // un chemin qui monte presque droit du bas vers le haut de la page (dans l'ordre du tracé) : une route qui fuit
    else if (r === 'rising') {
      const [a, z] = g.reversed ? [g.pts[g.pts.length - 1]!, g.pts[0]!] : [g.pts[0]!, g.pts[g.pts.length - 1]!];
      const up = (a.y - z.y) / Math.max(1e-9, Math.hypot(z.x - a.x, z.y - a.y));
      s *= 0.65 + 0.4 * clamp01((up - 0.75) / 0.2);
    }
    // des brisures qui tournent un coup d'un côté, un coup de l'autre, sur un trait qui descend : un éclair
    // (quatre brisures et plus : les étages d'un sapin ; des coudes droits entre segments debout et couchés : un cactus)
    else if (r === 'zigzag') s *= g.bends.length >= 2 && alternations(g) >= 1 ? 0.95 * clamp01((h / Math.max(1e-9, w) - 0.6) / 0.5) * (g.bends.length >= 4 ? 0.5 : 1) * (1 - 0.7 * armedOf(g)) : 0;
    // un trait qui monte du sol
    else if (r === 'upright') s *= uprightOf(g);
    // un tronc : droit, ou qui finit en boucle (le houppier griffonné)
    else if (r === 'trunk') s *= Math.abs(g.winding) >= 0.6 && g.bends.length <= 1 ? (g.loopMid < 0.5 ? 0.5 : 0.95) : g.bends.length ? 0.15 : sagOf(g) < 0.045 ? 0.97 : 0.5;
    // un tronc doucement courbé d'un seul côté (un S ou un grand virage, c'est une route)
    else if (r === 'bent') s *= !g.bends.length && Math.abs(g.winding) < 0.6 && g.swing < 0.3 && g.straight >= 0.93 ? 0.93 * clamp01((sagOf(g) - 0.035) / 0.02) : 0;
    // des étages : quatre brisures et plus, alternées, sur un trait debout
    else if (r === 'tiered') s *= g.bends.length >= 4 && alternations(g) >= 3 ? 0.97 * clamp01((h / Math.max(1e-9, w) - 0.5) / 0.3) : 0;
    // des bras
    else if (r === 'armed') s *= 0.97 * armedOf(g);
    // un trait qui s'enroule sur lui-même
    else if (r === 'coiled') s *= 0.97 * clamp01((Math.abs(g.winding) - 1) / 0.4) * (twoLoopsOf(g) ? 0.6 : 1);
    // des pétales tout autour : des renflements séparés par des creux, contour à peu près aussi large que haut
    else if (r === 'petaled') {
      const cc = g.corners.length - convexOf(g);
      s *= g.lobes >= 4 && cc >= 3 ? 0.97 * clamp01(1 - (aspectOf(g) - 1.3) / 0.3) * (convexOf(g) <= 2 ? 1 : convexOf(g) >= cc ? 0.3 : 0.7) : 0;
    }
    // des rayons : beaucoup de pointes tout autour
    else if (r === 'rayed') s *= convexOf(g) >= 9 ? 0.98 * clamp01(1 - (aspectOf(g) - 1.3) / 0.3) * (depthOf(g) < 0.22 ? 0.6 : 1) : 0;
    // des pétales en éventail : trois pointes et plus, toutes dans le haut du contour
    else if (r === 'fanned') s *= fannedOf(g) ? 0.97 : 0;
    // deux tours l'un dans l'autre : un anneau
    else if (r === 'twoloops') s *= 0.97 * twoLoopsOf(g);
    else if (r === 'plus') s *= 0.97 * plusOf(g);
    // un rond et sa pointe qui dépasse : une bulle
    else if (r === 'tailed') s *= 0.97 * tailOf(g);
    // un tour puis un fil : un ballon (le tour d'abord ; tronc puis tour, c'est un arbre)
    else if (r === 'balloon') s *= Math.abs(g.winding) >= 0.6 && Math.abs(g.winding) < 1.6 && g.bends.length <= 1 && g.loopMid < 0.5 ? 0.97 : 0;
    else if (r === 'pennant') s *= 0.97 * pennantOf(g);
    // des dents nombreuses et courtes : un sceau (des pointes longues, c'est un soleil)
    else if (r === 'serrated') s *= convexOf(g) >= 10 && depthOf(g) < 0.22 ? 0.99 : 0;
    else if (r === 'chevron') s *= 0.96 * chevronOf(g);
    else if (r === 'almond') s *= 0.97 * almondOf(g);
    // un contour fermé en 8
    else if (r === 'crossed') s *= 0.97 * g.eight;
    // (au-delà de huit pointes, ce sont des rayons ; des pointes toutes en haut, des pétales ; un triangle allongé, un fanion ;
    // huit pointes et quatre creux au centre, une croix : chacun passe devant)
    else if (r === 'cornered') s *= convexOf(g) >= 3 ? (1 - 0.85 * smoothOf(g)) * (convexOf(g) === 4 && g.corners.length === 4 ? 0.5 : 1) * (convexOf(g) >= 9 || fannedOf(g) || pennantOf(g) > 0.5 || plusOf(g) ? 0.6 : 1) : 0.05;
  }
  return s * heartShade(sig, g);
}

/** Un contour qui a nettement la silhouette d'un cœur : les autres surfaces passent derrière (classement seulement). */
const heartShade = (sig: GestureSig, g: GestureRead) => (g.closed && !sig.rules.includes('notched') ? 1 - 0.7 * g.heart.score : 1);

/** Les générateurs compatibles avec le tracé, du plus au moins pertinent (note au-dessus de `min`). */
export function rankGenerators<G extends { gesture?: GestureSig }>(gens: readonly G[], g: GestureRead, min = 0.25): Array<{ gen: G; score: number }> {
  return gens
    .filter((x) => x.gesture)
    .map((gen) => {
      const score = scoreGesture(gen.gesture!, g) * (gen.gesture!.weight ?? 1);
      // une forme reculée derrière le cœur reste dans le menu si elle y était sans lui
      const shade = heartShade(gen.gesture!, g);
      return { gen, score, kept: score / Math.max(1e-9, shade) >= min };
    })
    .filter((c) => c.kept)
    .map(({ gen, score }) => ({ gen, score }))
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

type Family = 'page' | 'margin' | 'zone';
/** Les lignes d'un côté : bord de la page, marge, zone d'intérêt (celles qui existent), avec le type de tenue de chacune. */
function linesOf(e: EdgeSet, side: 'left' | 'right' | 'top' | 'bottom'): Array<{ fam: Family; at: number; pin: PinKind }> {
  const out: Array<{ fam: Family; at: number; pin: PinKind }> = [{ fam: 'page', at: e.page[side], pin: e.margin ? true : 'margin' }];
  if (e.margin) out.push({ fam: 'margin', at: e.margin[side], pin: 'margin' });
  if (e.zone) out.push({ fam: 'zone', at: e.zone[side], pin: 'zone' });
  return out;
}
/** La ligne la plus proche d'un côté, à moins de `tol` (même règle que l'aimant des bords dans l'atelier), d'une seule famille si demandée. */
function nearLine(e: EdgeSet, side: 'left' | 'right' | 'top' | 'bottom', v: number, tol: number, only?: Family): { at: number; pin: PinKind; fam: Family } | null {
  let best: { d: number; at: number; pin: PinKind; fam: Family } | null = null;
  for (const l of linesOf(e, side)) {
    if (only && l.fam !== only) continue;
    const d = Math.abs(v - l.at);
    if (d < tol && (!best || d < best.d)) best = { d, ...l };
  }
  return best;
}
/** La ligne d'une famille d'un côté (la page quand la famille manque). */
const lineOf = (e: EdgeSet, side: 'left' | 'right' | 'top' | 'bottom', fam: Family) => linesOf(e, side).find((l) => l.fam === fam) ?? linesOf(e, side)[0]!;

/**
 * Bouts d'un trait couché : le bout de départ (dans l'ordre du tracé ; à défaut l'autre bout) choisit la famille de repères
 * en s'accrochant à la ligne la plus proche de son côté (bord de la page, marge, zone d'intérêt). L'autre bout ne s'accroche
 * alors, s'il en est assez près, qu'à la ligne de la même famille en face ; sans bout accroché, chaque bout prend la ligne la plus proche.
 */
function endsOf(g: GestureRead, e: EdgeSet, tol: number, x0: number, x1: number) {
  const pins: Extent['pins'] = {};
  const sides = g.reversed ? (['right', 'left'] as const) : (['left', 'right'] as const);
  const at = { left: x0, right: x1 };
  let fam: Family | null = null;
  for (const side of sides) {
    const l = nearLine(e, side, at[side], tol);
    if (l) {
      fam = l.fam;
      break;
    }
  }
  for (const side of ['left', 'right'] as const) {
    const l = nearLine(e, side, at[side], tol, fam ?? undefined);
    if (l) [at[side], pins[side]] = [l.at, l.pin];
  }
  return { x0: at.left, x1: at.right, pins, fam };
}
/** Une étendue ne sort jamais de la page. */
function inPage(x: Extent, e: EdgeSet): Extent {
  const P = e.page;
  const x0 = Math.max(P.left, Math.min(P.right, x.x0));
  const x1 = Math.max(x0, Math.min(P.right, x.x1));
  const y0 = Math.max(P.top, Math.min(P.bottom, x.y0));
  const y1 = Math.max(y0, Math.min(P.bottom, x.y1));
  return { ...x, x0, x1, y0, y1 };
}

/** Applique la règle d'étendue d'une signature au tracé lu ; l'étendue reste dans la page. */
export function extentOf(sig: GestureSig, g: GestureRead, e: EdgeSet, tol: number): Extent {
  return inPage(extentRaw(sig, g, e, tol), e);
}
function extentRaw(sig: GestureSig, g: GestureRead, e: EdgeSet, tol: number): Extent {
  const b = g.bounds;
  if (sig.extent === 'inside') return { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, pins: {} };
  if (sig.extent === 'plant') {
    // du pied (le point le plus bas du trait) au sommet ; tout près de la marge basse, le pied s'y pose et la suit
    const f = nearLine(e, 'bottom', b.y1, tol);
    return { x0: b.x0, x1: b.x1, y0: b.y0, y1: f ? f.at : b.y1, pins: f ? { bottom: f.pin } : {} };
  }
  if (sig.extent === 'ends') {
    // bout à bout ; presque couché, les bouts s'accrochent aux lignes de côté (la famille du bout de départ)
    if (g.tilt >= 0.15) return { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, pins: {} };
    const E = endsOf(g, e, tol, b.x0, b.x1);
    return { x0: E.x0, x1: E.x1, y0: b.y0, y1: b.y1, pins: E.pins };
  }
  // du trait jusqu'en bas : le bas de la famille du bout de départ (page, marge ou zone d'intérêt), sinon la marge basse
  const first = g.pts[0]!;
  const last = g.pts[g.pts.length - 1]!;
  const E = endsOf(g, e, tol, first.x, last.x);
  const pins: Extent['pins'] = { ...E.pins };
  const low = E.fam ? lineOf(e, 'bottom', E.fam) : { at: e.margin ? e.margin.bottom : e.page.bottom, pin: 'margin' as PinKind, fam: 'margin' as Family };
  let y1 = low.at;
  if (sig.extent === 'down') pins.bottom = low.pin;
  else {
    // les pieds du trait ; tout près du bas (de la famille choisie, sinon de la ligne la plus proche), ils s'y posent et le suivent
    const feet = Math.max(first.y, last.y);
    const f = nearLine(e, 'bottom', feet, tol, E.fam ?? undefined);
    if (f) [y1, pins.bottom] = [f.at, f.pin];
    else y1 = feet;
  }
  return { x0: E.x0, x1: E.x1, y0: Math.min(b.y0, y1), y1, pins };
}
