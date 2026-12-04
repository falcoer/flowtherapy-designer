import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { Pt } from '@ftd/shape-kit/types';
import type { Part } from './pattern';

/*
 * Rendu en pièces d'un dessin fait de patterns (pattern.ts, formes à pièce nommée) : un aplat réuni par pièce, ou le rendu
 * assemblé d'une gravure (chaque ensemble devient un seul chemin cerné d'encre, ses pièces des zones incluses, la nappe du fond
 * derrière tout). Le trait de contour n'est pas calculé en polygones : il sort en lignes que l'écran (ou l'adaptateur) trace.
 */

const poly = (R: Pt[]): Polygon => [R.map((p) => [Math.round(p.x * 1e5) / 1e5, Math.round(p.y * 1e5) / 1e5] as [number, number])];
/** Les mêmes polygones posés sur une grille (points doublés retirés) : le repli quand polygon-clipping échoue. */
function onGrid(mp: MultiPolygon, q: number): MultiPolygon {
  const out: MultiPolygon = [];
  for (const pg of mp) {
    const rings = pg
      .map((R) => {
        const r: [number, number][] = [];
        for (const [x, y] of R) {
          const pt: [number, number] = [Math.round(x / q) * q, Math.round(y / q) * q];
          const last = r[r.length - 1];
          if (!last || last[0] !== pt[0] || last[1] !== pt[1]) r.push(pt);
        }
        return r;
      })
      .filter((r) => r.length > 3);
    if (rings.length) out.push(rings);
  }
  return out;
}
/** Opération entre polygones qui ne lance jamais : en cas d'échec, on réessaie sur une grille de plus en plus large. */
function bool(kind: 'union' | 'difference' | 'intersection', a: MultiPolygon, b: MultiPolygon, fallback: MultiPolygon): MultiPolygon {
  for (const q of [0, 2e-4, 1e-3]) {
    try {
      return q ? polygonClipping[kind](onGrid(a, q), onGrid(b, q)) : polygonClipping[kind](a, b);
    } catch {
      // grille suivante
    }
  }
  return fallback;
}
/** Réunion par moitiés (bien plus rapide qu'une réunion un par un quand les formes sont nombreuses). */
function unionAll(list: MultiPolygon[]): MultiPolygon {
  const ok = list.filter((g) => g.length);
  if (!ok.length) return [];
  if (ok.length === 1) return ok[0]!;
  if (ok.length === 2) return bool('union', ok[0]!, ok[1]!, [...ok[0]!, ...ok[1]!]);
  const mid = ok.length >> 1;
  const [a, b] = [unionAll(ok.slice(0, mid)), unionAll(ok.slice(mid))];
  return bool('union', a, b, [...a, ...b]);
}

const open = (R: [number, number][]) => (R.length > 1 && R[0]![0] === R[R.length - 1]![0] && R[0]![1] === R[R.length - 1]![1] ? R.slice(0, -1) : R);

const minus = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? bool('difference', a, b, a) : a);

/** Le point est-il dans la surface (parité sur les anneaux de chaque polygone) ? */
function inside(mp: MultiPolygon, x: number, y: number): boolean {
  for (const pg of mp) {
    let odd = false;
    for (const R of pg)
      for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
        const [a, b] = [R[i]!, R[j]!];
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
      }
    if (odd) return true;
  }
  return false;
}

/**
 * Les traits visibles d'un contour : chaque anneau, coupé là où `hidden` le cache (ce qui passe devant, ou le bord du cadre).
 * Rien n'est calculé en polygones : c'est l'écran qui trace le trait, à son épaisseur.
 */
function edgesOf(mp: MultiPolygon, piece: string, width: number, hidden: (x: number, y: number) => boolean): Line[] {
  const out: Line[] = [];
  for (const pg of mp)
    for (const R0 of pg) {
      const R = open(R0);
      if (R.length < 3) continue;
      const seen = R.map(([x, y]) => !hidden(x, y));
      if (seen.every(Boolean)) {
        out.push({ piece, width, closed: true, pts: R.map(([x, y]) => ({ x, y })) });
        continue;
      }
      // on part d'un point caché pour ne pas couper un tronçon visible en deux
      const from = seen.indexOf(false);
      let run: Pt[] = [];
      for (let k = 1; k <= R.length; k++) {
        const i = (from + k) % R.length;
        if (seen[i]) run.push({ x: R[i]![0], y: R[i]![1] });
        else {
          if (run.length > 1) out.push({ piece, width, closed: false, pts: run });
          run = [];
        }
      }
    }
  return out;
}

/**
 * Lisse un contour fermé : rééchantillonné à pas régulier puis adouci sur un rayon `r`. Les points que `pin` retient ne bougent pas.
 * On garde la réunion avec le contour d'origine : les pointes restent, seuls les creux (les jonctions) s'arrondissent.
 */
function soften(mp: MultiPolygon, r: number, pin?: (x: number, y: number) => boolean): MultiPolygon {
  if (!(r > 0) || !mp.length) return mp;
  const h = r / 3;
  const round: MultiPolygon = [];
  for (const pg of mp) {
    const rings: [number, number][][] = [];
    for (const R0 of pg) {
      const R = open(R0);
      const pts: [number, number][] = [];
      R.forEach((a, k) => {
        const b = R[(k + 1) % R.length]!;
        const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / h));
        for (let j = 0; j < n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
      });
      if (pts.length < 8) continue;
      const fixed = pts.map(([x, y]) => !!pin?.(x, y));
      let cur = pts;
      for (let pass = 0; pass < 8; pass++) {
        const N = cur.length;
        cur = cur.map((q, k) => {
          if (fixed[k]) return q;
          const [a, b] = [cur[(k + N - 1) % N]!, cur[(k + 1) % N]!];
          return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] as [number, number];
        });
      }
      rings.push(cur.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]));
    }
    if (rings.length) round.push(rings);
  }
  return bool('union', mp, round, mp);
}


/** Un trait laissé à l'écran : sa pièce, son épaisseur, ses points, fermé ou non. */
export interface Line {
  piece: string;
  width: number;
  pts: Pt[];
  closed: boolean;
}

export interface Pieces {
  /** Par pièce : ses anneaux (aplat réuni, ou traits réunis). */
  rings: Record<string, Pt[][]>;
  /** Traits à tracer (rendu assemblé) : le contour visible de chaque ensemble et le bord des zones. */
  lines: Line[];
  box: { x0: number; y0: number; x1: number; y1: number };
}

const toRings = (mp: MultiPolygon): Pt[][] => mp.flatMap((pg) => pg.map((R) => open(R).map(([x, y]) => ({ x, y }))));
function boxOf(rings: Record<string, Pt[][]>, lines: Line[]): Pieces['box'] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const see = (q: Pt) => {
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  };
  for (const rs of Object.values(rings)) for (const R of rs) R.forEach(see);
  for (const l of lines) l.pts.forEach(see);
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 1, y1: 1 };
}

/** Rendu à plat : un aplat réuni par pièce (la nappe comprise), les traits intérieurs réunis par pièce par-dessus. */
export function flatPieces(parts: Part[]): Pieces {
  const fills: Record<string, MultiPolygon[]> = {};
  const marks: Record<string, MultiPolygon[]> = {};
  for (const p of parts) if (p.ring.length > 2) ((p.mark ? marks : fills)[p.piece] ??= []).push([poly(p.ring)]);
  const out: Pieces['rings'] = {};
  for (const [k, list] of [...Object.entries(fills), ...Object.entries(marks)]) out[k] = [...(out[k] ?? []), ...toRings(unionAll(list))];
  return { rings: out, lines: [], box: boxOf(out, []) };
}

/** La silhouette entière (tous les aplats réunis, nappe comprise) : le dessin vu comme une seule pièce. */
export function silhouette(parts: Part[]): Pt[][] {
  return toRings(unionAll(parts.filter((p) => !p.mark && p.ring.length > 2).map((p) => [poly(p.ring)] as MultiPolygon)));
}

export interface Ink {
  /** Épaisseur du trait, pièce qui le reçoit, rayon de lissage aux jonctions. */
  width: number;
  piece: string;
  smooth?: number;
}

/**
 * Rendu assemblé : chaque ensemble (une vague et tout ce qu'elle porte) devient un seul chemin, lissé aux jonctions ; dans un
 * ensemble, une couche plus haute passe devant les plus basses, et l'ensemble posé après passe devant ceux d'avant. La nappe
 * (`ground`, pièce des formes `under`) est le fond : les formes passent devant elle ; un corps de la même pièce se fond en elle
 * (son contour ne se trace pas sous le niveau). Les pièces d'aplat sont des zones incluses dans le chemin (la dernière de
 * `order` l'emporte), les bandes restent dans leur zone (une bande de la pièce d'une zone posée se fond en elle).
 */
export function assemble(parts: Part[], order: readonly string[], ink: Ink, ground?: string): Pieces {
  const w = Math.max(0, ink.width);
  const r = Math.max(0, ink.smooth ?? 0);
  const groundMp = unionAll(parts.filter((p) => p.under && !p.mark && p.piece === ground && p.ring.length > 2).map((p) => [poly(p.ring)] as MultiPolygon));
  const bounded = groundMp.length > 0;
  let frame: [number, number, number, number] = [-Infinity, -Infinity, Infinity, Infinity];
  if (bounded) {
    const xs = groundMp.flatMap((pg) => pg[0]!.map((q) => q[0]));
    const ys = groundMp.flatMap((pg) => pg[0]!.map((q) => q[1]));
    frame = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  const zones: Record<string, MultiPolygon[]> = {};
  const inks: MultiPolygon[] = [];
  const lines: Line[] = [];
  const off = (x: number, y: number) => bounded && (x < frame[0] - 1e-6 || x > frame[2] + 1e-6 || y > frame[3] - 1e-6);
  // une nappe borne la forme : rien ne dépasse de ses côtés (un pied de vague au bord du dessin)
  const side: MultiPolygon = [poly([{ x: frame[0], y: frame[1] - 1e3 }, { x: frame[2], y: frame[1] - 1e3 }, { x: frame[2], y: frame[3] }, { x: frame[0], y: frame[3] }])];
  // un groupe = une couche d'un ensemble ; rangés par ensemble puis par couche, le dernier est devant
  const byKey = new Map<number, Part[]>();
  for (const p of parts) {
    if (p.under) continue;
    const key = p.group * 64 + Math.max(0, Math.min(63, p.layer));
    byKey.set(key, [...(byKey.get(key) ?? []), p]);
  }
  const groups = [...byKey.keys()].sort((a, b) => a - b).map((k) => byKey.get(k)!);
  let cover: MultiPolygon = [];
  for (let gi = groups.length - 1; gi >= 0; gi--) {
    const list0 = groups[gi]!;
    const fill: Record<string, MultiPolygon> = {};
    const marks: Record<string, MultiPolygon[]> = {};
    for (const k of order) {
      const list = list0.filter((n) => !n.mark && n.piece === k && n.ring.length > 2).map((n) => [poly(n.ring)] as MultiPolygon);
      if (list.length) fill[k] = unionAll(list);
    }
    for (const n of list0) if (n.mark && n.ring.length > 2) (marks[n.piece] ??= []).push([poly(n.ring)]);
    const whole = soften(unionAll(Object.values(fill)), r);
    // les zones : la première pièce est le corps du chemin ; les suivantes s'y incluent, la dernière l'emporte
    const first = order.find((k) => fill[k]);
    const kept: Record<string, MultiPolygon> = {};
    order.forEach((k, i) => {
      if (!fill[k] || k === first) return;
      const above = unionAll(order.slice(i + 1).flatMap((q) => (fill[q] ? [fill[q]!] : [])));
      kept[k] = bool('intersection', minus(fill[k]!, above), whole, []);
    });
    let body = minus(whole, unionAll(Object.values(kept)));
    const banded: MultiPolygon[] = [];
    const inked: MultiPolygon[] = [];
    for (const [k, list] of Object.entries(marks)) {
      // les stries et les bandes restent dans le corps ; les coutures (traits à l'encre) dans tout le chemin
      const within = bool('intersection', unionAll(list), k === ink.piece ? whole : body, []);
      if (k === ink.piece) inked.push(within);
      // une bande de la même pièce qu'une zone posée se fond en elle (l'ourlet d'écume et ses griffes : un seul contour)
      else if (kept[k]) kept[k] = unionAll([kept[k]!, within]);
      else banded.push(((zones[k] ??= []).push(minus(within, cover)), within));
    }
    if (banded.length || Object.keys(marks).some((k) => kept[k])) body = minus(whole, unionAll(Object.values(kept)));
    if (first) (zones[first] ??= []).push(minus(body, cover));
    for (const [k, z] of Object.entries(kept)) (zones[k] ??= []).push(minus(z, cover));
    for (const z of inked) inks.push(minus(z, cover));
    if (w > 0) {
      const before = cover;
      const hidden = (x: number, y: number) => off(x, y) || inside(before, x, y);
      const melts = bounded && first === ground && !(list0[0]?.layer ?? 0);
      const sunk = melts ? (x: number, y: number) => hidden(x, y) || inside(groundMp, x, y) : hidden;
      lines.push(...edgesOf(whole, ink.piece, w, sunk), ...Object.values(kept).flatMap((z) => edgesOf(z, ink.piece, w * 0.7, hidden)), ...banded.flatMap((z) => edgesOf(z, ink.piece, w * 0.6, hidden)));
    }
    cover = unionAll([cover, whole]);
  }
  // le chemin résultant : tout réuni (et lissé si demandé : la nappe garde ses côtés et son fond droits)
  const all = unionAll([cover, groundMp]);
  const result = r > 0 ? soften(all, r, (x, y) => x < frame[0] + 1e-4 || x > frame[2] - 1e-4 || y > frame[3] - 1e-4) : all;
  if (ground && bounded) (zones[ground] ??= []).push(minus(groundMp, cover), r > 0 ? minus(result, all) : []);
  // les bandes de la nappe : dans la nappe, derrière les formes
  for (const p of parts) {
    if (!p.under || (p.piece === ground && !p.mark) || p.ring.length < 3) continue;
    const seen = minus(bool('intersection', [poly(p.ring)], groundMp, []), cover);
    (zones[p.piece] ??= []).push(seen);
    if (w > 0) lines.push(...edgesOf(seen, ink.piece, w * 0.6, off));
  }
  if (w > 0) lines.push(...edgesOf(bounded ? bool('intersection', result, side, result) : result, ink.piece, w, () => false));
  if (inks.length) zones[ink.piece] = inks;
  const out: Pieces['rings'] = {};
  for (const [k, list] of Object.entries(zones)) {
    const whole = unionAll(list);
    const rs = toRings(bounded ? bool('intersection', whole, side, whole) : whole);
    if (rs.length) out[k] = rs;
  }
  return { rings: out, lines, box: boxOf(out, lines) };
}
