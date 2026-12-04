import type { MultiPolygon } from 'polygon-clipping';
import type { GestureRead } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { mix, rng } from '@ftd/shape-kit/scatter';
import { numOf, type Anim } from '@ftd/shape-kit/kit';
import { clamp, clamp01, deg, disc, make, minus, NONE, r2, range, ring, tiltParam, uni, unit, wrapDeg, type Motion, type Spec } from '@ftd/engine-surfaces/organic';

/*
 * Traits qui suivent un chemin (lot 4) : filet, flèche, spirale, ruban, route, éclair, infini. La forme épouse le trait au
 * lieu de le résumer : le chemin tracé est gardé (réglage `path`, en unités de la taille du trait) et la forme se construit
 * autour de lui. Une seule pièce, comme les autres surfaces : relief et bord viennent des attributs de l'atelier.
 */

// --- chemins ---

const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
function lengths(P: Pt[]): number[] {
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1]! + dist(P[i - 1]!, P[i]!));
  return acc;
}
/** Chemin ouvert repris à pas égal (n points). */
function resample(P: Pt[], n: number): Pt[] {
  if (P.length < 2) return P;
  const acc = lengths(P);
  const L = acc[acc.length - 1]!;
  if (!(L > 0)) return P;
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / (n - 1);
    while (j < P.length - 1 && acc[j]! < d) j++;
    const t = clamp01((d - acc[j - 1]!) / Math.max(1e-9, acc[j]! - acc[j - 1]!));
    out.push({ x: P[j - 1]!.x + (P[j]!.x - P[j - 1]!.x) * t, y: P[j - 1]!.y + (P[j]!.y - P[j - 1]!.y) * t });
  }
  return out;
}
/** Moyenne glissante (les bouts restent en place). */
function soften(P: Pt[], win: number): Pt[] {
  if (win <= 0) return P;
  return P.map((p, i) => {
    if (i === 0 || i === P.length - 1) return p;
    let [x, y, n] = [0, 0, 0];
    for (let d = -win; d <= win; d++) {
      const q = P[clamp(i + d, 0, P.length - 1)]!;
      [x, y, n] = [x + q.x, y + q.y, n + 1];
    }
    return { x: x / n, y: y / n };
  });
}
/** Le début du chemin, jusqu'à la part `t` de sa longueur. */
function headOf(P: Pt[], t: number): Pt[] {
  if (t >= 1) return P;
  const acc = lengths(P);
  const d = acc[acc.length - 1]! * clamp01(t);
  const out: Pt[] = [P[0]!];
  for (let i = 1; i < P.length; i++) {
    if (acc[i]! <= d) out.push(P[i]!);
    else {
      const k = (d - acc[i - 1]!) / Math.max(1e-9, acc[i]! - acc[i - 1]!);
      out.push({ x: P[i - 1]!.x + (P[i]!.x - P[i - 1]!.x) * k, y: P[i - 1]!.y + (P[i]!.y - P[i - 1]!.y) * k });
      break;
    }
  }
  return out;
}
/** Le chemin entre les parts `t0` et `t1` de sa longueur. */
function sliceOf(P: Pt[], t0: number, t1: number): Pt[] {
  const rev = (Q: Pt[]) => [...Q].reverse();
  return rev(headOf(rev(headOf(P, t1)), 1 - t0 / Math.max(1e-9, t1)));
}
/** Direction du chemin au point `i` (moyenne des deux segments voisins). */
function dirAt(P: Pt[], i: number, closed = false): Pt {
  const n = P.length;
  const a = closed ? P[(i - 1 + n) % n]! : P[Math.max(0, i - 1)]!;
  const b = closed ? P[(i + 1) % n]! : P[Math.min(n - 1, i + 1)]!;
  const l = dist(a, b) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
}

/**
 * Un trait épais le long d'un chemin, d'épaisseur `wOf(u)` (u : part de la longueur, de 0 à 1) : des quadrilatères joints
 * en onglet (pointe vive aux coudes, limitée), réunis ; bouts ronds si demandé.
 */
function bandOf(P: Pt[], wOf: (u: number) => number, opts: { closed?: boolean; caps?: boolean } = {}): MultiPolygon {
  const n = P.length;
  if (n < 2) return NONE;
  const acc = lengths(opts.closed ? [...P, P[0]!] : P);
  const L = acc[acc.length - 1]! || 1;
  const side = P.map((p, i) => {
    const w = Math.max(0, wOf(acc[i]! / L)) / 2;
    const edge = (j: number, k: number) => {
      const [a, b] = [P[j]!, P[k]!];
      const l = dist(a, b) || 1;
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    };
    const ends = !opts.closed && (i === 0 || i === n - 1);
    const d0 = ends ? (i === 0 ? edge(0, 1) : edge(n - 2, n - 1)) : edge((i - 1 + n) % n, i);
    const d1 = ends ? d0 : edge(i, (i + 1) % n);
    const t = { x: d0.x + d1.x, y: d0.y + d1.y };
    const tl = Math.hypot(t.x, t.y) || 1;
    const nm = { x: -t.y / tl, y: t.x / tl };
    // onglet : l'écart grandit au coude (1 / cos du demi-angle), limité à 3 fois
    const cosH = Math.max(1 / 3, nm.x * -d0.y + nm.y * d0.x);
    const m = w / cosH;
    return { l: { x: p.x + nm.x * m, y: p.y + nm.y * m }, r: { x: p.x - nm.x * m, y: p.y - nm.y * m }, w };
  });
  const quads: MultiPolygon[] = [];
  const segs = opts.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const [a, b] = [side[i]!, side[(i + 1) % n]!];
    if (a.w + b.w < 1e-6) continue;
    quads.push([ring([a.l, b.l, b.r, a.r])]);
  }
  if (opts.caps && !opts.closed)
    for (const i of [0, n - 1]) if (side[i]!.w > 1e-4) quads.push([ring(disc(P[i]!.x, P[i]!.y, side[i]!.w, 20))]);
  return uni(quads);
}

const enc = (P: Pt[]) => P.map((p) => `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`).join(';');
function pathOf(a: Anim, def: Pt[]): Pt[] {
  const s = typeof a.path === 'string' ? a.path : '';
  const P = s
    ? s.split(';').map((xy) => {
        const [x, y] = xy.split(',').map(Number);
        return { x: x!, y: y! };
      })
    : [];
  return P.length >= 2 && P.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? P : def;
}
/** Le tracé dans l'ordre où il a été dessiné, ramené à sa taille (le plus grand côté de sa boîte vaut 1). */
function strokeOf(g: GestureRead): { P: Pt[]; S: number } {
  const raw = g.reversed ? [...g.pts].reverse() : g.pts;
  const b = g.bounds;
  const S = Math.max(1e-6, b.x1 - b.x0, b.y1 - b.y0);
  return { P: raw.map((p) => ({ x: (p.x - b.x0) / S, y: (p.y - b.y0) / S })), S };
}
/** Forme qui reprend le tracé : ses unités sont la taille du trait, son origine le coin de la boîte du trait. */
const placePath = (f: { x0: number; y0: number; w: number; h: number }, g: GestureRead) => {
  const b = g.bounds;
  const S = Math.max(1e-6, b.x1 - b.x0, b.y1 - b.y0);
  return { x: b.x0 + f.x0 * S, y: b.y0 + f.y0 * S, w: f.w * S, h: f.h * S };
};
/** Un chemin lissé et repris à pas égal pour la forme. */
const smoothPath = (P: Pt[], n = 64) => soften(resample(P, n), 2);
const DRAW = { id: 'draw', name: 'Tracé', note: 'la forme se dessine le long de son chemin', len: 1, start: false } as const;
const drawn = (P: Pt[], mo: Motion) => (mo.draw! >= 0 && mo.draw! < 1 ? headOf(P, Math.max(0.02, mo.draw!)) : P);

// --- filet ---

const ruleSpec = (): Spec => ({
  kind: 'rule',
  name: 'Filet',
  hint: 'épaisseur, ornement et bouts se règlent ensuite ; tracé près des marges, il s’y accroche',
  size: 0.6,
  params: [
    range('weight', 'Épaisseur', 'Trait fin ou épais', 0.35),
    { key: 'taper', name: 'Effilé', title: 'Le trait s’affine vers les bouts', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'orn', name: 'Ornement', title: 'Au milieu : rien, losange, point, trois losanges', type: 'steps', min: 0, max: 3, def: 1, reshape: true },
    { key: 'dots', name: 'Bouts', title: 'Un point à chaque bout', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'double', name: 'Double', title: 'Deux traits parallèles', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'classic', name: 'Classique', set: { weight: 0.35, taper: 1, orn: 1, dots: 1, double: 0 } },
    { id: 'plain', name: 'Simple', set: { weight: 0.3, taper: 0, orn: 0, dots: 0, double: 0 } },
    { id: 'double', name: 'Double', set: { weight: 0.2, taper: 0, orn: 2, dots: 0, double: 1 } },
    { id: 'jewel', name: 'Bijou', set: { weight: 0.5, taper: 1, orn: 3, dots: 1, double: 0 } },
  ],
  moves: [{ ...DRAW, note: 'le filet se trace depuis le milieu' }],
  probes: [1],
  geom: (a, mo) => {
    const th = 0.012 + 0.05 * unit(a, 'weight', 0.35);
    const taper = numOf(a, 'taper', 1) > 0;
    const orn = clamp(Math.round(numOf(a, 'orn', 1)), 0, 3);
    const t = mo.draw! >= 0 ? mo.draw! : 1;
    const reach = Math.max(0.02, t);
    const r = th * 0.9;
    const line = (dy: number, w: number) =>
      bandOf(
        resample([{ x: -reach * (1 - r), y: dy }, { x: reach * (1 - r), y: dy }], 33),
        (u) => (taper ? w * (0.08 + 0.92 * Math.sin(Math.PI * u) ** 0.6) : w),
      );
    const parts: MultiPolygon[] = numOf(a, 'double', 0) > 0 ? [line(-th * 1.1, th * 0.7), line(th * 1.1, th * 0.7)] : [line(0, th)];
    const diamond = (cx: number, s: number) => [ring([{ x: cx - 2.2 * s, y: 0 }, { x: cx, y: -s }, { x: cx + 2.2 * s, y: 0 }, { x: cx, y: s }])];
    const k = clamp01((t - 0.2) / 0.3);
    if (k > 0) {
      if (orn === 1) parts.push(diamond(0, 2.2 * th * k));
      if (orn === 2) parts.push([ring(disc(0, 0, 2.2 * th * k, 24))]);
      if (orn === 3) parts.push(diamond(0, 2.2 * th * k), diamond(-0.16, 1.3 * th * k), diamond(0.16, 1.3 * th * k));
    }
    if (numOf(a, 'dots', 1) > 0 && t >= 1) for (const x of [-1 + r, 1 - r]) parts.push([ring(disc(x, 0, r, 16))]);
    return turn(uni(parts), deg(numOf(a, 'tilt', 0)));
  },
  sig: { input: 'open', extent: 'ends', rules: ['straight'] },
  read: (_a, g) => {
    // presque couché, il est couché ; la rotation suit la corde
    const [p, q] = [g.pts[0]!, g.pts[g.pts.length - 1]!];
    let d = wrapDeg((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI);
    if (d > 90) d -= 180;
    if (d < -90) d += 180;
    return { tilt: Math.abs(d) <= 6 ? 0 : d };
  },
  // les bouts tenus (accrochés aux marges) donnent la longueur ; la forme fait 2 de long au repos
  place: (f, g, ext, set) => {
    const tilt = deg(Number(set.tilt ?? 0));
    const [p, q] = [g.pts[0]!, g.pts[g.pts.length - 1]!];
    const flat = !tilt;
    const L = flat ? ext.x1 - ext.x0 : dist(p, q);
    const c = flat ? { x: (ext.x0 + ext.x1) / 2, y: (p.y + q.y) / 2 } : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const k = Math.max(1e-6, L / 2);
    return { x: c.x + f.x0 * k, y: c.y + f.y0 * k, w: f.w * k, h: f.h * k };
  },
});
const turn = (g: MultiPolygon, a: number): MultiPolygon =>
  a ? g.map((pg) => pg.map((R) => R.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as [number, number]))) : g;

// --- flèche ---

const ARROW_PATH: Pt[] = Array.from({ length: 24 }, (_, i) => {
  const t = i / 23;
  return { x: t, y: 0.35 - 0.25 * Math.sin(Math.PI * t) + 0.1 * t };
});
/** Pointe de flèche au bout `E`, tournée vers `d` : triangle plein ou chevron. */
function arrowHead(E: Pt, d: Pt, len: number, half: number, open: boolean, w: number): MultiPolygon {
  const base = { x: E.x - d.x * len, y: E.y - d.y * len };
  const nm = { x: -d.y, y: d.x };
  const L = { x: base.x + nm.x * half, y: base.y + nm.y * half };
  const R = { x: base.x - nm.x * half, y: base.y - nm.y * half };
  if (!open) return [ring([E, L, R])];
  return uni([bandOf([L, E], () => w, { caps: true }), bandOf([R, E], () => w, { caps: true })]);
}
const arrowSpec = (): Spec => ({
  kind: 'arrow',
  name: 'Flèche',
  hint: 'la flèche suit le trait et pointe là où il s’arrête ; épaisseur, pointe et bouts se règlent ensuite',
  size: 0.45,
  params: [
    range('weight', 'Épaisseur', 'Trait fin ou épais', 0.4),
    range('head', 'Pointe', 'Petite ou grande pointe', 0.5),
    { key: 'open', name: 'Chevron', title: 'Pointe ouverte en chevron', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'double', name: 'Deux pointes', title: 'Une pointe à chaque bout', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    range('taper', 'Comète', 'Le trait s’affine vers la queue', 0),
  ],
  presets: [
    { id: 'plain', name: 'Simple', set: { weight: 0.4, head: 0.5, open: 0, double: 0, taper: 0 } },
    { id: 'line', name: 'Fine', set: { weight: 0.15, head: 0.35, open: 1, double: 0, taper: 0 } },
    { id: 'both', name: 'Double', set: { weight: 0.35, head: 0.45, open: 0, double: 1, taper: 0 } },
    { id: 'comet', name: 'Comète', set: { weight: 0.6, head: 0.6, open: 0, double: 0, taper: 0.9 } },
  ],
  moves: [{ ...DRAW, note: 'la flèche se trace, pointe en tête' }, { id: 'poke', name: 'Pointe', note: 'la pointe avance et recule', loop: true, cycle: 1, start: false }],
  probes: [0, 0.25, 0.5, 0.75],
  geom: (a, mo) => {
    let P = smoothPath(pathOf(a, ARROW_PATH));
    const L = lengths(P).at(-1)!;
    // la pointe recule un peu puis revient (la flèche se ramasse et repart)
    if (mo.poke! >= 0) P = headOf(P, 1 - 0.12 * (0.5 - 0.5 * Math.cos(2 * Math.PI * mo.poke!)));
    P = drawn(P, mo);
    const w = (0.02 + 0.08 * unit(a, 'weight', 0.4)) * L;
    const hl = Math.max(w * 2.2, (0.06 + 0.14 * unit(a, 'head', 0.5)) * L);
    const hw = hl * 0.62;
    const open = numOf(a, 'open', 0) > 0;
    const dbl = numOf(a, 'double', 0) > 0;
    const taper = unit(a, 'taper', 0);
    const Lp = lengths(P).at(-1)!;
    // le trait s'arrête dans la pointe (pleine) ou juste à son bout (chevron)
    const cut = open ? w * 0.6 : hl * 0.7;
    const t0 = dbl ? Math.min(0.45, cut / Math.max(1e-9, Lp)) : 0;
    const t1 = 1 - Math.min(0.45, cut / Math.max(1e-9, Lp));
    const shaft = bandOf(sliceOf(P, t0, t1), (u) => w * (1 - taper * (1 - u) * 0.95), { caps: !dbl && taper < 0.5 });
    const end = (Q: Pt[]) => {
      // direction : du point situé à une longueur de pointe en arrière vers le bout
      const back = headOf([...Q].reverse(), Math.min(1, hl / Math.max(1e-9, lengths(Q).at(-1)!))).at(-1)!;
      const E = Q.at(-1)!;
      const l = dist(back, E) || 1;
      return arrowHead(E, { x: (E.x - back.x) / l, y: (E.y - back.y) / l }, hl, hw, open, w);
    };
    const parts = [shaft, end(P)];
    if (dbl) parts.push(end([...P].reverse()));
    return uni(parts);
  },
  sig: { input: 'open', extent: 'inside', rules: ['pathy'] },
  read: (_a, g) => ({ path: enc(resample(strokeOf(g).P, 40)) }),
  guide: { read: (a) => pathOf(a, ARROW_PATH), write: (_a, P) => ({ path: enc(P) }), dense: true },
  place: (f, g) => placePath(f, g),
});

// --- ruban ---

const RIBBON_PATH: Pt[] = Array.from({ length: 24 }, (_, i) => {
  const t = i / 23;
  return { x: t, y: 0.18 - 0.14 * Math.sin(Math.PI * t) };
});
const ribbonSpec = (): Spec => ({
  kind: 'banner',
  name: 'Ruban',
  hint: 'le ruban suit le trait ; largeur, bouts repliés et entaille se règlent ensuite',
  size: 0.55,
  params: [
    range('width', 'Largeur', 'Ruban étroit ou large', 0.45),
    range('tails', 'Bouts repliés', 'Longueur des bouts repliés derrière ; 0 = sans', 0.6),
    range('notch', 'Entaille', 'Entaille en V au bout des rabats', 0.6),
  ],
  presets: [
    { id: 'banner', name: 'Banderole', set: { width: 0.45, tails: 0.6, notch: 0.6 } },
    { id: 'band', name: 'Bande', set: { width: 0.35, tails: 0, notch: 0 } },
    { id: 'award', name: 'Médaille', set: { width: 0.6, tails: 0.9, notch: 0.9 } },
  ],
  moves: [{ ...DRAW, note: 'le ruban se déroule' }, { id: 'flutter', name: 'Flottement', note: 'le ruban ondule au vent', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    let P = smoothPath(pathOf(a, RIBBON_PATH));
    const L = lengths(P).at(-1)!;
    const W = (0.06 + 0.22 * unit(a, 'width', 0.45)) * L;
    if (mo.flutter! >= 0) {
      // une onde qui court le long du ruban, nulle aux bouts
      const t = mo.flutter!;
      P = P.map((p, i) => {
        const u = i / (P.length - 1);
        const d = dirAt(P, i);
        const k = 0.35 * W * Math.sin(Math.PI * u) * Math.sin(2 * Math.PI * (2 * u - t));
        return { x: p.x - d.y * k, y: p.y + d.x * k };
      });
    }
    P = drawn(P, mo);
    const body = bandOf(P, () => W);
    const tl = unit(a, 'tails', 0.6) * W * 1.8;
    if (tl < 0.01 * W || mo.draw! >= 0 && mo.draw! < 1) return body;
    const notch = unit(a, 'notch', 0.6) * W * 0.6;
    const gap = W * 0.06;
    const tail = (end: Pt, d: Pt) => {
      // le rabat dépasse du bout, décalé vers le bas du ruban ; un fin jour le sépare du corps (le pli)
      const nm = { x: -d.y, y: d.x };
      const down = nm.y >= 0 ? 1 : -1;
      const o = { x: end.x + nm.x * down * W * 0.35, y: end.y + nm.y * down * W * 0.35 };
      const at = (s: number, v: number) => ({ x: o.x + d.x * s + nm.x * v, y: o.y + d.y * s + nm.y * v });
      const shape = [at(-W * 0.5, -W / 2), at(tl, -W / 2), at(tl - notch, 0), at(tl, W / 2), at(-W * 0.5, W / 2)];
      const cutBand = [at(gap, -W), at(gap * 2.2, -W), at(gap * 2.2, W), at(gap, W)].map((p) => ({ x: p.x - d.x * gap * 1.6, y: p.y - d.y * gap * 1.6 }));
      return { shape: [ring(shape)] as MultiPolygon, seam: [ring(cutBand)] as MultiPolygon };
    };
    const outDir = (i: number, j: number) => {
      const l = dist(P[j]!, P[i]!) || 1;
      return { x: (P[i]!.x - P[j]!.x) / l, y: (P[i]!.y - P[j]!.y) / l };
    };
    const A = tail(P[0]!, outDir(0, 1));
    const B = tail(P.at(-1)!, outDir(P.length - 1, P.length - 2));
    // le pli : le rabat passe derrière le corps, séparé de lui par un fin jour
    return uni([body, minus(uni([A.shape, B.shape]), uni([body, A.seam, B.seam]))]);
  },
  probes: [0, 0.25, 0.5, 0.75],
  sig: { input: 'open', extent: 'inside', rules: ['pathy', 'flat'] },
  read: (_a, g) => ({ path: enc(resample(strokeOf(g).P, 40)) }),
  guide: { read: (a) => pathOf(a, RIBBON_PATH), write: (_a, P) => ({ path: enc(P) }), dense: true },
  place: (f, g) => placePath(f, g),
});

// --- route ---

const ROAD_PATH: Pt[] = Array.from({ length: 24 }, (_, i) => {
  const t = i / 23;
  return { x: 0.5 + 0.22 * Math.sin(Math.PI * 1.2 * t), y: 1 - t };
});
const roadSpec = (): Spec => ({
  kind: 'road',
  name: 'Route',
  hint: 'la route suit le trait ; tracée du bas vers le haut, elle fuit vers l’horizon. Largeur, fuite et marquage se règlent ensuite',
  size: 0.6,
  params: [
    range('width', 'Largeur', 'Route étroite ou large', 0.45),
    range('vanish', 'Fuite', 'La route s’amincit vers son bout (perspective)', 0.6),
    { key: 'dashes', name: 'Pointillés', title: 'Marquage au milieu ; 0 = sans', type: 'steps', min: 0, max: 16, def: 8, reshape: true },
    { key: 'edges', name: 'Rives', title: 'Lignes de rive le long des bords', type: 'check', on: 1, off: 0, def: 0, reshape: true },
  ],
  presets: [
    { id: 'country', name: 'Campagne', set: { width: 0.45, vanish: 0.6, dashes: 8, edges: 0 } },
    { id: 'highway', name: 'Autoroute', set: { width: 0.7, vanish: 0.7, dashes: 12, edges: 1 } },
    { id: 'path', name: 'Chemin', set: { width: 0.25, vanish: 0.4, dashes: 0, edges: 0 } },
  ],
  moves: [{ ...DRAW, note: 'la route se dessine jusqu’à l’horizon' }, { id: 'drive', name: 'Défilement', note: 'le marquage défile, comme en roulant', loop: true, cycle: 1, start: false }],
  probes: [0],
  geom: (a, mo) => {
    const P0 = smoothPath(pathOf(a, ROAD_PATH), 72);
    const L = lengths(P0).at(-1)!;
    const W = (0.06 + 0.3 * unit(a, 'width', 0.45)) * L;
    const van = unit(a, 'vanish', 0.6);
    const wAt = (u: number) => W * (1 - 0.88 * van * u);
    const P = drawn(P0, mo);
    const span = lengths(P).at(-1)! / Math.max(1e-9, L);
    const body = bandOf(P, (u) => wAt(u * span));
    const holes: MultiPolygon[] = [];
    const nd = clamp(Math.round(numOf(a, 'dashes', 8)), 0, 16);
    // distance « vue » : le pas des tirets rétrécit avec la largeur (même rapport tiret / largeur tout du long)
    const acc = lengths(P);
    const seen = [0];
    for (let i = 1; i < P.length; i++) seen.push(seen[i - 1]! + (acc[i]! - acc[i - 1]!) / wAt(((acc[i]! + acc[i - 1]!) / 2 / L)));
    const total = seen.at(-1)! / span;
    const shift = mo.drive! >= 0 ? mo.drive! : 0;
    if (nd > 0) {
      for (let i = 0; i < P.length - 1; i++) {
        const v = (seen[i]! / Math.max(1e-9, total)) * nd + shift;
        if (v - Math.floor(v) >= 0.5) continue;
        const [p, q] = [P[i]!, P[i + 1]!];
        const ww = 0.06 * wAt(acc[i]! / L);
        holes.push(bandOf([p, q], () => ww));
      }
    }
    if (numOf(a, 'edges', 0) > 0) {
      for (const sgn of [-1, 1]) {
        const line = P.map((p, i) => {
          const d = dirAt(P, i);
          const k = sgn * 0.38 * wAt(acc[i]! / L);
          return { x: p.x - d.y * k, y: p.y + d.x * k };
        });
        holes.push(bandOf(line, (u) => 0.035 * wAt(u * span)));
      }
    }
    return holes.length ? minus(body, uni(holes)) : body;
  },
  sig: { input: 'open', extent: 'inside', rules: ['pathy', 'rising'] },
  read: (_a, g) => {
    // tracée en montant, elle fuit vers son bout ; couchée, elle garde sa largeur
    const { P } = strokeOf(g);
    const [s, e] = [P[0]!, P.at(-1)!];
    const up = (s.y - e.y) / Math.max(1e-9, dist(s, e));
    return { path: enc(resample(P, 40)), vanish: up > 0.4 ? 0.6 : 0 };
  },
  guide: { read: (a) => pathOf(a, ROAD_PATH), write: (_a, P) => ({ path: enc(P) }), dense: true },
  place: (f, g) => placePath(f, g),
});

// --- éclair ---

const BOLT_PATH: Pt[] = [
  { x: 0.62, y: 0 },
  { x: 0.3, y: 0.42 },
  { x: 0.58, y: 0.5 },
  { x: 0.32, y: 1 },
];
const boltSpec = (): Spec => ({
  kind: 'lightning',
  name: 'Éclair',
  hint: 'l’éclair suit les brisures du trait ; épaisseur, pointe et fourches se règlent ensuite',
  size: 0.45,
  params: [
    range('width', 'Épaisseur', 'Éclair fin ou épais', 0.5),
    range('taper', 'Pointe', 'Garde son épaisseur ou finit en pointe', 0.8),
    { key: 'forks', name: 'Fourches', title: 'Petites branches aux brisures ; 0 = sans', type: 'steps', min: 0, max: 4, def: 0, reshape: true },
    { key: 'seed', name: 'Graine', title: 'Autre tirage des fourches', type: 'steps', min: 1, max: 30, def: 1, reshape: true },
  ],
  presets: [
    { id: 'bolt', name: 'Éclair', set: { width: 0.5, taper: 0.8, forks: 0 } },
    { id: 'storm', name: 'Orage', set: { width: 0.3, taper: 1, forks: 3 } },
    { id: 'flat', name: 'Plat', set: { width: 0.6, taper: 0.2, forks: 0 } },
  ],
  moves: [{ id: 'strike', name: 'Foudre', note: 'l’éclair frappe d’un coup puis clignote', len: 0.6, start: false }],
  probes: [1],
  geom: (a, mo) => {
    const V = pathOf(a, BOLT_PATH);
    const acc = lengths(V);
    const L = acc.at(-1)!;
    const W = (0.04 + 0.14 * unit(a, 'width', 0.5)) * L;
    const tp = unit(a, 'taper', 0.8);
    const t = mo.strike!;
    // frappe : descend en un éclair (un tiers du geste), puis deux extinctions brèves
    if (t >= 0 && t < 1 && ((t > 0.5 && t < 0.58) || (t > 0.7 && t < 0.76))) return NONE;
    const P = t >= 0 && t < 1 ? headOf(V, Math.max(0.02, Math.min(1, t / 0.33))) : V;
    const wOf = (u: number) => W * (1 - tp * u * 0.97);
    const span = lengths(P).at(-1)! / Math.max(1e-9, L);
    const parts: MultiPolygon[] = [bandOf(P, (u) => wOf(u * span))];
    const nf = clamp(Math.round(numOf(a, 'forks', 0)), 0, 4);
    if (nf && span >= 1) {
      const r = rng(mix(Math.max(1, Math.round(numOf(a, 'seed', 1))), 13));
      for (let k = 0; k < nf; k++) {
        // une fourche part d'un sommet intérieur (ou d'un point du chemin), vers l'extérieur du coude
        const u = 0.2 + 0.6 * r();
        const at = headOf(V, u).at(-1)!;
        const i = Math.max(1, acc.findIndex((d) => d >= u * L));
        const d = dirAt(V, Math.min(V.length - 1, i));
        const side = r() < 0.5 ? -1 : 1;
        const ang = side * (0.5 + 0.4 * r());
        const len = L * (0.12 + 0.12 * r());
        const dd = { x: d.x * Math.cos(ang) - d.y * Math.sin(ang), y: d.x * Math.sin(ang) + d.y * Math.cos(ang) };
        const mid = { x: at.x + dd.x * len * 0.5 + d.y * side * len * 0.12, y: at.y + dd.y * len * 0.5 - d.x * side * len * 0.12 };
        const end = { x: at.x + dd.x * len, y: at.y + dd.y * len };
        const w0 = wOf(u) * 0.5;
        parts.push(bandOf([at, mid, end], (v) => w0 * (1 - 0.97 * v)));
      }
    }
    return uni(parts);
  },
  sig: { input: 'open', extent: 'inside', rules: ['zigzag'] },
  read: (_a, g) => {
    // les sommets : le départ, chaque brisure, l'arrivée (dans l'ordre du tracé)
    const { P } = strokeOf(g);
    const b = g.bounds;
    const S = Math.max(1e-6, b.x1 - b.x0, b.y1 - b.y0);
    const bends = g.bends.map((p) => ({ x: (p.x - b.x0) / S, y: (p.y - b.y0) / S }));
    return { path: enc([P[0]!, ...bends, P.at(-1)!]) };
  },
  guide: { read: (a) => pathOf(a, BOLT_PATH), write: (_a, P) => ({ path: enc(P) }) },
  place: (f, g) => placePath(f, g),
});

// --- spirale ---

const spiralSpec = (): Spec => ({
  kind: 'spiral',
  name: 'Spirale',
  hint: 'tours, sens et serrage sont lus dans le trait ; épaisseur et rotation se règlent ensuite',
  size: 0.45,
  params: [
    range('turns', 'Tours', 'Nombre de tours', 3, 1, 6),
    range('tight', 'Serrage', 'Tours réguliers, serrés au centre ou au bord', 1, 0.5, 2.5),
    range('weight', 'Épaisseur', 'Trait fin ou épais', 0.4),
    { key: 'grow', name: 'S’épaissit', title: 'Le trait s’épaissit vers l’extérieur', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'cw', name: 'Sens', title: 'Coché : sens des aiguilles d’une montre', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'snail', name: 'Escargot', set: { turns: 3, tight: 1, weight: 0.4, grow: 1 } },
    { id: 'hypno', name: 'Hypnose', set: { turns: 5, tight: 1, weight: 0.3, grow: 0 } },
    { id: 'curl', name: 'Volute', set: { turns: 1.75, tight: 1.8, weight: 0.6, grow: 1 } },
  ],
  moves: [{ ...DRAW, note: 'la spirale se déroule depuis le centre' }, { id: 'spin', name: 'Tourbillon', note: 'la spirale tourne sur elle-même', loop: true, cycle: 2, start: false }],
  probes: [0, 0.125, 0.25, 0.375, 0.5],
  geom: (a, mo) => {
    const T = clamp(numOf(a, 'turns', 3), 1, 6);
    const p = clamp(numOf(a, 'tight', 1), 0.5, 2.5);
    const dir = numOf(a, 'cw', 1) > 0 ? 1 : -1;
    const spin = mo.spin! >= 0 ? 2 * Math.PI * mo.spin! : 0;
    const a0 = deg(numOf(a, 'tilt', 0)) + dir * spin;
    const th = 2 * Math.PI * T;
    const n = Math.round(40 * T);
    // l'angle est tel que le bout extérieur (u = 1) tombe à `tilt` : la rotation ne change pas le cadre au repos
    const P = Array.from({ length: n + 1 }, (_, i) => {
      const u = 0.02 + (0.98 * i) / n;
      const r = Math.pow(u, p);
      const ang = a0 + dir * th * (u - 1);
      return { x: r * Math.cos(ang), y: r * Math.sin(ang) };
    });
    const w = (0.025 + 0.1 * unit(a, 'weight', 0.4)) * (3 / (T + 1.5));
    const grow = numOf(a, 'grow', 1) > 0;
    const Q = drawn(P, mo);
    const span = lengths(Q).at(-1)! / Math.max(1e-9, lengths(P).at(-1)!);
    return bandOf(Q, (u) => w * (grow ? 0.3 + 0.7 * u * span : 1), { caps: true });
  },
  sig: { input: 'open', extent: 'inside', rules: ['coiled'] },
  read: (_a, g) => {
    const raw = g.reversed ? [...g.pts].reverse() : g.pts;
    let [cx, cy] = [0, 0];
    for (const p of raw) [cx, cy] = [cx + p.x / raw.length, cy + p.y / raw.length];
    // du centre vers le bord : le bout le plus près du centre est le départ
    const inward = dist(raw[0]!, { x: cx, y: cy }) > dist(raw.at(-1)!, { x: cx, y: cy });
    const P = inward ? [...raw].reverse() : raw;
    // le centre : moyenne du premier tour intérieur (un tour lu à partir du début)
    const c = { x: cx, y: cy };
    let wind = 0;
    const thetas = [0];
    for (let i = 1; i < P.length; i++) {
      const a1 = Math.atan2(P[i - 1]!.y - c.y, P[i - 1]!.x - c.x);
      const a2 = Math.atan2(P[i]!.y - c.y, P[i]!.x - c.x);
      wind += Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1));
      thetas.push(wind);
    }
    // tours et sens : ce que la direction du trait a tourné (plus sûr que les angles vus d'un centre deviné)
    const T = clamp(Math.round(Math.abs(g.winding) * 4) / 4, 1, 6);
    const cw = (inward ? -g.winding : g.winding) > 0 ? 1 : 0;
    // serrage : r ∝ (θ / θmax)^p, lu par moindres carrés sur la moitié extérieure
    const R = P.map((q) => dist(q, c));
    const Rmax = Math.max(...R.slice(Math.floor(P.length * 0.8)));
    let [sxx, sxy] = [0, 0];
    for (let i = 0; i < P.length; i++) {
      const u = Math.abs(thetas[i]!) / Math.max(1e-9, Math.abs(wind));
      if (u < 0.3 || !(R[i]! > 0)) continue;
      const [x, y] = [Math.log(u), Math.log(R[i]! / Rmax)];
      [sxx, sxy] = [sxx + x * x, sxy + x * y];
    }
    const tight = sxx > 0 ? r2(clamp(sxy / sxx, 0.5, 2.5)) : 1;
    const out = P.at(-1)!;
    const tilt = wrapDeg((Math.atan2(out.y - c.y, out.x - c.x) * 180) / Math.PI);
    return { turns: T, cw, tight, tilt, cx: c.x, cy: c.y, R: Rmax };
  },
  // le centre de la spirale sur le centre du tracé, le bord sur son tour extérieur
  place: (f, _g, _ext, set) => {
    const [cx, cy, R] = [Number(set.cx), Number(set.cy), Number(set.R)];
    delete set.cx;
    delete set.cy;
    delete set.R;
    return { x: cx + f.x0 * R, y: cy + f.y0 * R, w: f.w * R, h: f.h * R };
  },
});

// --- infini ---

const infinitySpec = (): Spec => ({
  kind: 'infinity',
  name: 'Infini',
  hint: 'hauteur, largeur des boucles et rotation se lisent dans le 8 tracé ; épaisseur et pincement se règlent ensuite',
  size: 0.45,
  params: [
    range('height', 'Hauteur', 'Boucles aplaties ou rondes', 0.5),
    range('balance', 'Boucles', 'La boucle de gauche ou celle de droite plus grande', 0, -0.5, 0.5),
    range('weight', 'Épaisseur', 'Trait fin ou épais', 0.45),
    range('pinch', 'Pincement', 'Le trait s’affine au croisement', 0.4),
    tiltParam(),
  ],
  presets: [
    { id: 'classic', name: 'Classique', set: { height: 0.5, balance: 0, weight: 0.45, pinch: 0.4 } },
    { id: 'ribbon', name: 'Ruban', set: { height: 0.65, balance: 0, weight: 0.8, pinch: 0.8 } },
    { id: 'thin', name: 'Fil', set: { height: 0.45, balance: 0, weight: 0.15, pinch: 0 } },
  ],
  moves: [{ ...DRAW, note: 'le 8 se trace d’un seul trait' }, { id: 'flow', name: 'Courant', note: 'un renflement fait le tour des boucles', loop: true, cycle: 2, start: false }],
  probes: [0],
  geom: (a, mo) => {
    const h = 0.55 + 0.9 * unit(a, 'height', 0.5);
    const bal = clamp(numOf(a, 'balance', 0), -0.5, 0.5);
    const n = 120;
    const P = Array.from({ length: n }, (_, i) => {
      const t = (2 * Math.PI * i) / n;
      const d = 1 + Math.sin(t) ** 2;
      const x = Math.cos(t) / d;
      return { x: x * (1 + Math.sign(x) * bal), y: (h * Math.sin(t) * Math.cos(t)) / d * (1 + Math.sign(x) * bal) };
    });
    const w = 0.05 + 0.16 * unit(a, 'weight', 0.45);
    const pinch = unit(a, 'pinch', 0.4);
    const f = mo.flow!;
    const wOf = (u: number) => {
      // au croisement (u = ¼ et ¾), le trait s'amincit ; le courant y ajoute un renflement qui fait le tour
      const near = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75));
      let k = 1 - pinch * 0.6 * Math.exp(-((near / 0.07) ** 2));
      if (f >= 0) {
        const dd = Math.abs(u - f) % 1;
        k *= 1 + 0.6 * Math.exp(-((Math.min(dd, 1 - dd) / 0.06) ** 2));
      }
      return w * k;
    };
    const body = mo.draw! >= 0 && mo.draw! < 1 ? bandOf(headOf([...P, P[0]!], Math.max(0.02, mo.draw!)), wOf, { caps: true }) : bandOf(P, wOf, { closed: true });
    return turn(body, deg(numOf(a, 'tilt', 0)));
  },
  sig: { input: 'closed', extent: 'inside', rules: ['crossed'] },
  read: (_a, g) => {
    // le grand axe donne la rotation (à peine penché : droit), les proportions la hauteur
    let ang = (g.ellipse.angle * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const tilt = Math.abs(ang) <= 8 ? 0 : Math.round(ang);
    const [c, s] = [Math.cos(deg(tilt)), Math.sin(deg(tilt))];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    let [left, right] = [0, 0];
    for (const p of g.pts) {
      const [dx, dy] = [p.x - g.ellipse.cx, p.y - g.ellipse.cy];
      const u = dx * c + dy * s;
      const v = -dx * s + dy * c;
      [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
    }
    const mid = (u0 + u1) / 2;
    for (const p of g.pts) {
      const u = (p.x - g.ellipse.cx) * c + (p.y - g.ellipse.cy) * s;
      if (u < mid) left = Math.max(left, mid - u);
      else right = Math.max(right, u - mid);
    }
    // forme au repos : largeur 2, hauteur ≈ 0,7 × h (0,55 à 1,45)
    const ratio = (v1 - v0) / Math.max(1e-9, u1 - u0);
    const height = r2(clamp01((ratio / 0.36 - 0.55) / 0.9));
    const balance = r2(clamp((right - left) / Math.max(1e-9, right + left), -0.5, 0.5));
    return { tilt, height, balance: Math.abs(balance) < 0.08 ? 0 : balance };
  },
});

export const rule = make(ruleSpec());
export const arrow = make(arrowSpec());
export const banner = make(ribbonSpec());
export const road = make(roadSpec());
export const lightning = make(boltSpec());
export const spiral = make(spiralSpec());
export const infinity = make(infinitySpec());
/** Pour les essais. */
export const _band = bandOf;
