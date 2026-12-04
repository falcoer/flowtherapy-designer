import { readGesture, type Extent, type GestureRead } from '@ftd/engine-gesture/gesture-match';
import { cached, type Anim, type Generator, type Guide } from '@ftd/shape-kit/kit';

/*
 * Formes posées sur un chemin : une forme née d'un trait couché (vague, montagne, ville, rempart, forêt) se construit
 * droite, sur un sol plat, puis son pied suit un chemin qui n'est pas forcément droit (une pente, une colline, un vallon).
 * Le chemin décale chaque colonne de la forme vers le haut : les murs restent d'aplomb, le bas du sol reste là où il est
 * (la marge), le sol s'épaissit sous les montées. Le chemin se lit dans le tracé (son bas, de proche en proche) et se
 * reprend au squelette, par ses poignées.
 *
 * Données : `Anim.base` = « t,dy;… » : place le long de la forme (0 à 1) et hauteur du pied (unités de la forme, négatif
 * vers le haut). Absent : un pied droit.
 */

/** Cadre droit d'une forme (unités) : largeur, haut (y0 < 0) et bas du sol (D > 0), le pied à y = 0. */
export interface Line {
  w: number;
  y0: number;
  D: number;
}

type Pt = { x: number; y: number };

/** Les points du chemin, rangés, hauteurs ramenées pour que le plus bas soit au pied (0). */
export function basePoints(a: Anim): Array<[number, number]> {
  if (typeof a.base !== 'string' || !a.base) return [];
  const pts = a.base
    .split(';')
    .map((s) => s.split(',').map(Number))
    .filter((v) => v.length === 2 && v.every(Number.isFinite))
    .map(([t, d]) => [Math.max(0, Math.min(1, t!)), d!] as [number, number])
    .sort((p, q) => p[0] - q[0]);
  if (pts.length < 2) return [];
  const low = Math.max(...pts.map((p) => p[1]));
  const out = pts.map(([t, d]) => [t, d - low] as [number, number]);
  // un chemin plat ne change rien
  return out.some((p) => p[1] < -1e-4) ? out : [];
}

/** Hauteur du pied en t (0..1) : courbe douce (Catmull-Rom) passant par les points, jamais sous le pied. */
export function baseAt(P: Array<[number, number]>, t: number): number {
  if (!P.length) return 0;
  if (t <= P[0]![0]) return P[0]![1];
  const n = P.length;
  if (t >= P[n - 1]![0]) return P[n - 1]![1];
  let i = 1;
  while (i < n - 1 && P[i]![0] < t) i++;
  const [t1, y1] = P[i - 1]!;
  const [t2, y2] = P[i]!;
  const [t0, y0] = P[Math.max(0, i - 2)]!;
  const [t3, y3] = P[Math.min(n - 1, i + 1)]!;
  const u = (t - t1) / Math.max(1e-9, t2 - t1);
  // tangentes ramenées à l'intervalle (pentes de part et d'autre)
  const m1 = ((y2 - y0) / Math.max(1e-9, t2 - t0)) * (t2 - t1);
  const m2 = ((y3 - y1) / Math.max(1e-9, t3 - t1)) * (t2 - t1);
  const u2 = u * u;
  const u3 = u2 * u;
  const y = (2 * u3 - 3 * u2 + 1) * y1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * y2 + (u3 - u2) * m2;
  return Math.min(0, y);
}

/** Cadre courbé : le haut monte de la plus haute montée du chemin. */
function bentFrame(L: Line, P: Array<[number, number]>) {
  let lift = 0;
  if (P.length) for (let k = 0; k <= 64; k++) lift = Math.min(lift, baseAt(P, k / 64));
  return { w: L.w, y0: L.y0 + lift, D: L.D };
}
/** Un point en unités : décalé du pied en x ; dans le sol, le décalage s'amortit jusqu'au bas (qui ne bouge pas). */
function bendY(y: number, d: number, D: number) {
  if (y <= 0) return y + d;
  return y + d * Math.max(0, 1 - y / Math.max(1e-9, D));
}
function unbendY(y: number, d: number, D: number) {
  const s = y - d;
  if (s <= 0) return s;
  return s / Math.max(1e-6, 1 - d / Math.max(1e-9, D));
}

/** Coordonnées de boîte (0..1) de la forme droite → de la forme courbée. */
function mapper(L: Line, P: Array<[number, number]>) {
  const F = bentFrame(L, P);
  const H0 = L.D - L.y0;
  const H1 = F.D - F.y0;
  return {
    F,
    to: (p: Pt): Pt => {
      const y = L.y0 + p.y * H0;
      return { x: p.x, y: (bendY(y, baseAt(P, p.x), L.D) - F.y0) / H1 };
    },
    from: (p: Pt): Pt => {
      const y = F.y0 + p.y * H1;
      return { x: p.x, y: (unbendY(y, baseAt(P, p.x), L.D) - L.y0) / H0 };
    },
  };
}

/**
 * Courbe une découpe (chemin SVG en coordonnées 0..1 de la boîte, commandes M, L, C, Z) : les segments longs sont
 * recoupés pour que le pied suive la courbe au lieu d'en relier les bouts.
 */
function bendPath(d: string, to: (p: Pt) => Pt): string {
  const toks = d.match(/[MLCZmlcz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: string[] = [];
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  const put = (p: Pt) => {
    const q = to(p);
    return `${r(q.x)} ${r(q.y)}`;
  };
  let cur: Pt = { x: 0, y: 0 };
  let start: Pt = cur;
  let i = 0;
  const num = () => Number(toks[i++]);
  const STEP = 1 / 64;
  while (i < toks.length) {
    const c = toks[i++]!;
    if (c === 'M') {
      cur = start = { x: num(), y: num() };
      out.push(`M${put(cur)}`);
    } else if (c === 'L' || c === 'Z' || c === 'z') {
      const p = c === 'L' ? { x: num(), y: num() } : start;
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(p.x - cur.x), Math.abs(p.y - cur.y)) / STEP));
      for (let k = 1; k <= n; k++) out.push(`L${put({ x: cur.x + ((p.x - cur.x) * k) / n, y: cur.y + ((p.y - cur.y) * k) / n })}`);
      cur = p;
      if (c !== 'L') out.push('Z');
    } else if (c === 'C') {
      const a = { x: num(), y: num() };
      const b = { x: num(), y: num() };
      const p = { x: num(), y: num() };
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(p.x - cur.x), Math.abs(p.y - cur.y)) / (2 * STEP)));
      // de Casteljau : la courbe recoupée en n morceaux, chacun courbé par ses points
      let [p0, p1, p2, p3] = [cur, a, b, p];
      for (let k = n; k >= 1; k--) {
        const t = 1 / k;
        const m = (u: Pt, v: Pt) => ({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t });
        const q0 = m(p0, p1);
        const q1 = m(p1, p2);
        const q2 = m(p2, p3);
        const s0 = m(q0, q1);
        const s1 = m(q1, q2);
        const e = m(s0, s1);
        out.push(`C${put(q0)} ${put(s0)} ${put(e)}`);
        [p0, p1, p2, p3] = [e, s1, q2, p3];
      }
      cur = p;
    } else i++;
  }
  return out.join('');
}

/** Points du chemin pour le squelette : ceux enregistrés, sinon cinq points à plat. */
function handles(a: Anim): Array<[number, number]> {
  const P = basePoints(a);
  return P.length ? P : [0, 0.25, 0.5, 0.75, 1].map((t) => [t, 0] as [number, number]);
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Chemin lu dans un tracé (coordonnées de la page), rien quand il est presque plat. `ends` : la droite d'un bout à l'autre
 * (une ville, un rempart : le trait part du sol et y revient, ses paliers sont des toits). `troughs` : la tendance des creux
 * (bouts compris) d'une chaîne, d'une houle, d'une lisière, ajustée par une parabole (une pente, une colline, un vallon),
 * sans suivre chaque col.
 */
function pathOf(g: GestureRead, x0: number, x1: number, mode: 'ends' | 'troughs'): Array<{ x: number; y: number }> | null {
  const W = Math.max(1e-6, x1 - x0);
  const a = g.pts[0]!;
  const z = g.pts[g.pts.length - 1]!;
  const lows: Array<{ x: number; y: number }> = [a, z];
  if (mode === 'troughs') for (const b of g.bumps) for (const x of [b.x0, b.x1]) {
    const p = g.pts.reduce((best, q) => (Math.abs(q.x - x) < Math.abs(best.x - x) ? q : best));
    lows.push(p);
  }
  // moindres carrés : y = c0 + c1 t + c2 t² (t de 0 à 1 sur la zone) ; deux points : une droite
  const T = lows.map((p) => (p.x - x0) / W);
  const deg = mode === 'ends' || lows.length < 4 ? 1 : 2;
  const n = deg + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  lows.forEach((p, k) => {
    const pw = Array.from({ length: n }, (_, e) => T[k]! ** e);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) A[r]![c]! += pw[r]! * pw[c]!;
      A[r]![n]! += pw[r]! * p.y;
    }
  });
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    if (Math.abs(A[c]![c]!) < 1e-12) return null;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k <= n; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  const coef = A.map((row, r) => row[n]! / row[r]!);
  const K = 6;
  const path = Array.from({ length: K + 1 }, (_, k) => {
    const t = k / K;
    return { x: x0 + W * t, y: coef.reduce((s, c, e) => s + c * t ** e, 0) };
  });
  const lo = Math.max(...path.map((p) => p.y));
  const hi = Math.min(...path.map((p) => p.y));
  return lo - hi > 0.03 * W ? path : null;
}

/**
 * Le générateur posé sur un chemin : même forme, même réglages ; la découpe, les proportions, le squelette et la lecture
 * du tracé tiennent compte du chemin. `line` donne le cadre droit de la forme.
 */
export function alongPath(gen: Generator, line: (a: Anim) => Line, mode: 'ends' | 'troughs' = 'troughs'): Generator {
  const inner = gen.guide;
  const cut: Generator['cut'] = (a, phase, g, ctx) => {
    const d = gen.cut(a, phase, g, ctx);
    const P = basePoints(a);
    if (!P.length || !d) return d;
    const L = line(a);
    return cached(`along|${a.base}|${L.w}|${L.y0}|${L.D}|${d}`, () => bendPath(d, mapper(L, P).to));
  };
  const ratio = (a: Anim) => {
    const P = basePoints(a);
    if (!P.length) return gen.ratio(a);
    const F = bentFrame(line(a), P);
    return F.w / (F.D - F.y0);
  };
  const innerPts = (a: Anim) => (inner ? inner.points(a) : []);
  const guide: Guide = {
    // la forme : ses propres poignées (sommets, toits, tours…), puis le chemin du pied
    tail: (a) => handles(a).length,
    spots: inner?.spots,
    points: (a) => {
      const L = line(a);
      const M = mapper(L, basePoints(a));
      const own = innerPts(a).map((p) => M.to(p));
      const foot = handles(a).map(([t]) => M.to({ x: t, y: -L.y0 / (L.D - L.y0) }));
      return [...own, ...foot];
    },
    set: (a, pts) => {
      const L = line(a);
      const M = mapper(L, basePoints(a));
      const n = innerPts(a).length;
      const H1 = M.F.D - M.F.y0;
      // le chemin : chaque poignée du pied donne sa place (entre ses voisines) et sa hauteur
      const H = handles(a);
      const foot = pts.slice(n).map((p, k) => {
        const lo = k === 0 ? 0 : H[k - 1]![0] + 0.02;
        const hi = k === H.length - 1 ? 1 : H[k + 1]![0] - 0.02;
        const t = k === 0 ? 0 : k === H.length - 1 ? 1 : Math.max(lo, Math.min(hi, p.x));
        return [t, Math.min(0.5 * L.D, M.F.y0 + p.y * H1)];
      });
      const base = foot.map(([t, d]) => `${r3(t!)},${r3(d!)}`).join(';');
      const out: Partial<Anim> = { base };
      if (inner && n) Object.assign(out, inner.set(a, pts.slice(0, n).map((p) => M.from(p))));
      return out;
    },
    units: (a) => {
      const F = bentFrame(line(a), basePoints(a));
      return { w: F.w, h: F.D - F.y0 };
    },
    // le bas, à gauche : le sol reste posé sur sa ligne quand le chemin ou un sommet change
    anchor: () => ({ x: 0, y: 1 }),
  };
  const fromGesture = gen.fromGesture
    ? (a: Anim, g: GestureRead, ext: Extent) => {
        const path = pathOf(g, ext.x0, ext.x1, mode);
        if (!path) return gen.fromGesture!(a, g, ext);
        // le trait redressé : chaque point descend jusqu'au plus bas du chemin ; la forme se lit droite, puis se courbe
        const low = Math.max(...path.map((p) => p.y));
        const P = path.map((p) => [(p.x - ext.x0) / Math.max(1e-6, ext.x1 - ext.x0), p.y] as [number, number]);
        const at = (x: number) => baseAt(P.map(([t, y]) => [t, y - low]), (x - ext.x0) / Math.max(1e-6, ext.x1 - ext.x0));
        const raw = g.reversed ? [...g.pts].reverse() : g.pts;
        const flat = readGesture(raw.map((p) => ({ x: p.x, y: p.y - at(p.x) })));
        const r = gen.fromGesture!(a, flat, ext);
        const a2 = { ...a, ...r.set };
        const L = line(a2);
        const U = r.box.w / L.w;
        // le chemin en unités de la forme, le long de sa boîte (qui peut déborder la zone : la vague retournée)
        const base = path.map((p) => `${r3((p.x - r.box.x) / Math.max(1e-6, r.box.w))},${r3((p.y - low) / U)}`).join(';');
        const set = { ...r.set, base };
        const F = bentFrame(L, basePoints({ ...a2, base }));
        const bottom = r.box.y + r.box.h;
        const h = (F.D - F.y0) * U;
        return { set, box: { x: r.box.x, y: bottom - h, w: r.box.w, h } };
      }
    : undefined;
  return { ...gen, cut, ratio, guide, ...(fromGesture ? { fromGesture } : {}) };
}
