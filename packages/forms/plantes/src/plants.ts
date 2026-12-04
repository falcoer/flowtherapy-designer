import type { MultiPolygon } from 'polygon-clipping';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { mix, rng } from '@ftd/shape-kit/scatter';
import { numOf, type Anim, type Param } from '@ftd/shape-kit/kit';
import { inGroup, sizeParam, choiceOf, crownParam, drawCrown, drawRound, gapParam, lineParam, revealed, roundParam, roundStyle } from '@ftd/engine-surfaces/bricks';
import { clamp, clamp01, deg, disc, encPts, fitRatio, make, minus, r2, range, ring, steps, tiltParam, uni, unit, wrapDeg, type Motion, type Spec } from '@ftd/engine-surfaces/organic';

/*
 * Végétaux (lot 5) : arbre, sapin, palmier, cactus montent du sol ; fleur, soleil et lotus sont des surfaces fermées.
 * Unités des végétaux plantés : le pied en (0, 0), la hauteur vaut 1 (le sommet vers y = -1). Le feuillage et les rayons
 * sont des motifs réglés par des nombres et une graine. Chaque végétal se pose en pièces (tronc et feuillage, pétales et cœur…), chacune
 * d'un seul tenant : relief et bord viennent des attributs de l'atelier. Le réglage Détail (1 à 3) ajoute une itération au motif.
 */

type Box = { x0: number; y0: number; w: number; h: number };
const map = (g: MultiPolygon, f: (x: number, y: number) => [number, number]): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => f(x, y))));
const rot = (g: MultiPolygon, a: number, o: Pt = { x: 0, y: 0 }): MultiPolygon =>
  a ? map(g, (x, y) => [o.x + (x - o.x) * Math.cos(a) - (y - o.y) * Math.sin(a), o.y + (x - o.x) * Math.sin(a) + (y - o.y) * Math.cos(a)]) : g;
/** Ellipse (centre, demi-axes, angle). */
const oval = (cx: number, cy: number, rx: number, ry: number, a = 0, n = 40): MultiPolygon => [
  ring(
    Array.from({ length: n }, (_, i) => {
      const t = (2 * Math.PI * i) / n;
      const [x, y] = [rx * Math.cos(t), ry * Math.sin(t)];
      return { x: cx + x * Math.cos(a) - y * Math.sin(a), y: cy + x * Math.sin(a) + y * Math.cos(a) };
    }),
  ),
];
/** Rectangle aux bouts arrondis (une gélule), de `a` à `b`, largeur `w`. */
function capsule(a: Pt, b: Pt, w: number): MultiPolygon {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const r = w / 2;
  const side: Pt[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / 10;
    side.push({ x: b.x + r * (ux * Math.cos(t) - uy * Math.sin(t)), y: b.y + r * (uy * Math.cos(t) + ux * Math.sin(t)) });
  }
  for (let i = 0; i <= 10; i++) {
    const t = Math.PI / 2 + (Math.PI * i) / 10;
    side.push({ x: a.x + r * (ux * Math.cos(t) - uy * Math.sin(t)), y: a.y + r * (uy * Math.cos(t) + ux * Math.sin(t)) });
  }
  return [ring(side)];
}
/**
 * Une feuille (deux arcs) de `a` à `b`, largeur `w`, courbée de `bend` (part de la longueur, sur le côté gauche).
 * `saw` découpe ses bords en `k` folioles (ou dents) penchées vers la pointe, entaillées de `depth` (0 : bord lisse, 1 : jusqu'à la nervure).
 */
function blade(a: Pt, b: Pt, w: number, bend = 0, n = 16, saw?: { k: number; depth: number }): MultiPolygon {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const at = (t: number, off: number) => {
    const c = bend * l * 4 * t * (1 - t) + off;
    return { x: a.x + ux * l * t - uy * c, y: a.y + uy * l * t + ux * c };
  };
  const ts: number[] = [];
  if (saw && saw.k > 0) {
    ts.push(0);
    for (let j = 0; j < saw.k; j++) for (const q of [0.04, 0.3, 0.6, 0.85, 0.97]) ts.push((j + q) / saw.k);
    ts.push(1);
  } else for (let i = 0; i <= n; i++) ts.push(i / n);
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (const t of ts) {
    let hw = (w / 2) * Math.sin(Math.PI * t) ** 0.8;
    if (saw && saw.k > 0) {
      // chaque foliole s'élargit vers sa pointe puis retombe d'un coup : les pointes regardent le bout de la feuille
      const f = (t * saw.k) % 1;
      hw *= 1 - saw.depth * (1 - f ** 1.4) + 0.12 * saw.depth * Math.sin(Math.PI * f);
    }
    L.push(at(t, hw));
    R.push(at(t, -hw));
  }
  return [ring([...L, ...R.reverse().slice(1, -1)])];
}
/**
 * Tige ou tronc le long d'un chemin, épaisseur `wOf(u)` qui varie sans à-coup : un contour d'un seul tenant (côtés décalés
 * selon la normale en chaque point), bout du haut arrondi.
 */
function stem(P: Pt[], wOf: (u: number) => number): MultiPolygon {
  const n = P.length;
  if (n < 2) return [];
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [P[Math.max(0, i - 1)]!, P[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / l, (b.x - a.x) / l];
    const w = Math.max(1e-4, wOf(i / (n - 1))) / 2;
    L.push({ x: P[i]!.x + nx * w, y: P[i]!.y + ny * w });
    R.push({ x: P[i]!.x - nx * w, y: P[i]!.y - ny * w });
  }
  const top = P[n - 1]!;
  return uni([[ring([...L, ...R.reverse()])], oval(top.x, top.y, Math.max(1e-4, wOf(1)) / 2, Math.max(1e-4, wOf(1)) / 2, 0, 16)]);
}

/** Niveau de détail des végétaux : 1 simple ; 2 et 3, une itération de plus (touffes, aiguilles, folioles, épines, rangs de pétales). */
const detailParam = (): Param => ({ key: 'detail', name: 'Détail', title: 'Niveau de détail : 1 simple, 2 et 3 une itération de plus', type: 'steps', min: 1, max: 3, def: 2, reshape: true });
const detailOf = (a: Anim) => clamp(Math.round(numOf(a, 'detail', 2)), 1, 3);
/**
 * Pièces d'un végétal, calculées une fois par réglage et par instant : chaque pièce (Generator.parts) et la forme entière en sortent
 * (la forme entière sert à la vignette, au cadre et aux anciens objets posés d'un seul tenant).
 */
const pieceCache = new Map<string, Record<string, MultiPolygon>>();
function piecesOf(kind: string, a: Anim, mo: Motion, part: string | undefined, f: () => Record<string, MultiPolygon>): MultiPolygon {
  const key = `${kind}|${Object.keys(a).sort().map((k) => (k === 'part' || k === 'set' || k === 'acts' ? '' : `${k}=${typeof a[k] === 'object' ? '' : a[k]}`)).join('|')}|${JSON.stringify(mo)}`;
  let P = pieceCache.get(key);
  if (!P) {
    if (pieceCache.size > 400) pieceCache.clear();
    P = f();
    pieceCache.set(key, P);
  }
  if (part) return P[part] ?? [];
  if (!P['']) P[''] = uni(Object.values(P).filter((g) => g.length));
  return P['']!;
}
/** Petit triangle (épine, fibre, aiguille) : base de largeur `w` en `b`, pointe dans la direction `ang`, longueur `len`. */
function spike(b: Pt, ang: number, len: number, w: number): MultiPolygon {
  const [ux, uy] = [Math.cos(ang), Math.sin(ang)];
  return [ring([{ x: b.x - uy * w * 0.5, y: b.y + ux * w * 0.5 }, { x: b.x + ux * len, y: b.y + uy * len }, { x: b.x + uy * w * 0.5, y: b.y - ux * w * 0.5 }])];
}

const COMMON_PLANT = [
  { id: 'sway', name: 'Balancement', note: 'la plante se balance depuis son pied', loop: true, cycle: 2, start: false },
  { id: 'grow', name: 'Pousse', note: 'la plante sort du sol et grandit', len: 1, start: false },
];
/** Balancement (cisaillement qui grandit avec la hauteur) et pousse (depuis le pied). */
function plantMotion(g: MultiPolygon, mo: Motion, amp = 0.12): MultiPolygon {
  // rien sous le sol : le pied est la ligne y = 0
  let out = minus(g, [ring([{ x: -9, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }, { x: -9, y: 9 }])]);
  if (mo.sway! >= 0) {
    const s = amp * Math.sin(2 * Math.PI * mo.sway!);
    out = map(out, (x, y) => [x + s * Math.pow(Math.max(0, -y), 1.6), y]);
  }
  if (mo.grow! >= 0 && mo.grow! < 1) {
    const k = Math.max(0.03, 1 - Math.pow(1 - mo.grow!, 2.2));
    out = map(out, (x, y) => [x * k, y * k]);
  }
  return out;
}
/** Le pied du trait (son point le plus bas) et sa hauteur. */
function footOf(g: GestureRead, ext: Extent) {
  let foot = g.pts[0]!;
  for (const p of g.pts) if (p.y > foot.y) foot = p;
  return { x: foot.x, y: ext.y1, H: Math.max(1e-6, ext.y1 - g.bounds.y0) };
}
/** Plante posée : pied sur le pied du trait, hauteur du trait (la marge basse quand il y est accroché). */
const placePlant = (f: Box, g: GestureRead, ext: Extent) => {
  const ft = footOf(g, ext);
  // le cadre va de f.y0 (sommet, < 0) au sol (0) ; ce qui dépasse sous le sol (rien en principe) suit
  const k = ft.H / Math.max(1e-6, -f.y0);
  return { x: ft.x + f.x0 * k, y: ft.y + f.y0 * k, w: f.w * k, h: f.h * k };
};
/** Penché : angle (degrés) du pied au sommet du trait, compté depuis la verticale ; à peine penché, droit. */
function leanOf(g: GestureRead, ext: Extent, snap = 6): number {
  const ft = footOf(g, ext);
  let top = g.pts[0]!;
  for (const p of g.pts) if (p.y < top.y) top = p;
  const d = (Math.atan2(top.x - ft.x, ft.y - top.y) * 180) / Math.PI;
  return Math.abs(d) <= snap ? 0 : Math.round(clamp(d, -30, 30));
}

// --- arbre ---

const treeSpec = (): Spec => ({
  kind: 'tree',
  name: 'Arbre',
  hint: 'tracé du sol vers le haut ; un tour au sommet dessine le houppier. Feuillage, tronc et graine se règlent ensuite',
  size: 0.5,
  params: [
    detailParam(),
    range('crown', 'Houppier', 'Petit ou grand feuillage', 0.55),
    range('tall', 'Silhouette', 'Feuillage rond ou élancé', 0.4),
    { key: 'lobes', name: 'Touffes', title: 'Nombre de touffes du feuillage', type: 'steps', min: 1, max: 9, def: 6, reshape: true },
    range('trunk', 'Tronc', 'Tronc fin ou épais', 0.4),
    range('lean', 'Penché', 'Penché à gauche ou à droite (en degrés)', 0, -30, 30),
    { key: 'seed', name: 'Graine', title: 'Autre tirage du feuillage', type: 'steps', min: 1, max: 30, def: 1, reshape: true },
  ],
  presets: [
    { id: 'oak', name: 'Chêne', set: { crown: 0.65, tall: 0.25, lobes: 7, trunk: 0.55 } },
    { id: 'poplar', name: 'Peuplier', set: { crown: 0.7, tall: 0.95, lobes: 5, trunk: 0.3 } },
    { id: 'ball', name: 'Boule', set: { crown: 0.5, tall: 0.3, lobes: 1, trunk: 0.35 } },
  ],
  moves: COMMON_PLANT,
  parts: [
    { id: 'trunk', name: 'Tronc' },
    { id: 'foliage', name: 'Feuillage', tint: 1 },
  ],
  probes: [0.25, 0.75],
  geom: (a, mo, part) =>
    piecesOf('tree', a, mo, part, () => {
      const d = detailOf(a);
      const cr = 0.18 + 0.3 * unit(a, 'crown', 0.55);
      const tall = 1 + 1.2 * unit(a, 'tall', 0.4);
      const n = clamp(Math.round(numOf(a, 'lobes', 6)), 1, 9);
      const tw = 0.03 + 0.08 * unit(a, 'trunk', 0.4);
      const lean = deg(clamp(numOf(a, 'lean', 0), -30, 30));
      const r = rng(mix(Math.max(1, Math.round(numOf(a, 'seed', 1))), 31));
      const [rx, ry] = [cr, Math.min(0.48, cr * tall * 0.75)];
      const C = { x: Math.sin(lean) * (1 - ry), y: -1 + ry };
      // houppier : des touffes autour du centre ; chaque itération pose des touffes plus petites sur le bord extérieur des précédentes
      type Lobe = { x: number; y: number; rx: number; ry: number };
      const lobes: Lobe[] = [];
      let edge: Lobe[] = [];
      if (n === 1) lobes.push({ x: C.x, y: C.y, rx, ry });
      else {
        lobes.push({ x: C.x, y: C.y, rx: rx * 0.72, ry: ry * 0.72 });
        for (let i = 0; i < n; i++) {
          const t = -Math.PI / 2 + (2 * Math.PI * (i + 0.3 * r())) / n;
          const k = 0.42 + 0.12 * r();
          const s = 0.42 + 0.14 * r();
          const L = { x: C.x + Math.cos(t) * rx * (1 - s) * 1.05, y: C.y + Math.sin(t) * ry * (1 - s) * 1.05, rx: rx * s * (1 + k * 0.2), ry: ry * s * (1 + k * 0.2) };
          lobes.push(L);
          edge.push(L);
        }
      }
      if (n === 1) edge = [...lobes];
      for (let lv = 2; lv <= d; lv++) {
        const next: Lobe[] = [];
        for (const L of edge) {
          const centred = Math.hypot(L.x - C.x, L.y - C.y) < 1e-6;
          const out = Math.atan2((L.y - C.y) / ry, (L.x - C.x) / rx);
          const m = centred ? 9 : lv === 2 ? 5 : 3;
          for (let j = 0; j < m; j++) {
            const t = centred ? (2 * Math.PI * (j + 0.3 * r())) / m : out + (j - (m - 1) / 2) * (lv === 2 ? 0.55 : 0.62) + 0.2 * (r() - 0.5);
            const s = (lv === 2 ? 0.34 : 0.4) + 0.08 * r();
            const S = { x: L.x + Math.cos(t) * L.rx * (1 - s * 0.55), y: L.y + Math.sin(t) * L.ry * (1 - s * 0.55), rx: L.rx * s, ry: L.ry * s };
            lobes.push(S);
            next.push(S);
          }
        }
        edge = next;
      }
      const foliage = uni(lobes.map((L) => oval(L.x, L.y, L.rx, L.ry, 0, L.rx < rx * 0.15 ? 16 : 28)));
      // tronc : jusque dans le houppier au détail 1 ; ensuite il se divise sous le feuillage en branches, et en rameaux au détail 3
      const flare = (u: number) => (d >= 2 ? 1 + 0.7 * Math.pow(Math.max(0, 1 - u * 3), 2) : 1);
      const parts: MultiPolygon[] = [];
      if (d === 1) parts.push(stem(Array.from({ length: 9 }, (_, i) => ({ x: C.x * 0.9 * (i / 8) ** 1.5, y: (C.y + ry * 0.2) * (i / 8) })), (u) => tw * (1 - 0.35 * u)));
      else {
        const F = { x: C.x * 0.9 * 0.4, y: (C.y + ry) * 0.42 };
        parts.push(stem(Array.from({ length: 9 }, (_, i) => ({ x: F.x * (i / 8) ** 1.5, y: F.y * (i / 8) })), (u) => tw * (1 - 0.3 * u) * flare(u)));
        for (const t of [-Math.PI / 2 - 0.75, -Math.PI / 2, -Math.PI / 2 + 0.75]) {
          const E = { x: C.x + Math.cos(t) * rx * 0.62, y: C.y + Math.sin(t) * ry * 0.62 };
          // la branche s'écarte d'abord puis monte vers sa touffe
          const M = { x: F.x + (E.x - F.x) * 0.55 + Math.cos(t) * 0.04, y: F.y + (E.y - F.y) * 0.4 };
          const bw = tw * (t === -Math.PI / 2 ? 0.7 : 0.55);
          parts.push(stem([F, M, E], (u) => bw * (1 - 0.55 * u)));
          if (d === 3) {
            // rameaux : un de chaque côté de la branche, aux deux tiers
            const P = { x: F.x + (E.x - F.x) * 0.62, y: F.y + (E.y - F.y) * 0.62 };
            for (const s of [-1, 1]) parts.push(stem([P, { x: P.x + Math.cos(t + s * 0.8) * rx * 0.28, y: P.y + Math.sin(t + s * 0.8) * ry * 0.28 }], (u) => bw * 0.45 * (1 - 0.6 * u)));
          }
        }
      }
      return { trunk: plantMotion(uni(parts), mo), foliage: plantMotion(foliage, mo) };
    }),
  sig: { input: 'open', extent: 'plant', rules: ['upright', 'trunk'] },
  read: (_a, g, ext) => {
    const set: Partial<Anim> = { lean: leanOf(g, ext) };
    // un tour au sommet : le houppier en a la taille
    if (Math.abs(g.winding) >= 0.6) set.crown = r2(clamp01(((g.bounds.x1 - g.bounds.x0) / Math.max(1e-9, ext.y1 - g.bounds.y0) / 2 - 0.18) / 0.3));
    return set;
  },
  place: placePlant,
});

// --- sapin ---

const firSpec = (): Spec => ({
  kind: 'fir',
  name: 'Sapin',
  hint: 'un zigzag qui monte : chaque aller-retour fait un étage. Largeur, branches tombantes et tronc se règlent ensuite',
  size: 0.5,
  params: [
    detailParam(),
    { key: 'tiers', name: 'Étages', title: 'Nombre d’étages', type: 'steps', min: 2, max: 7, def: 3, reshape: true },
    range('width', 'Largeur', 'Sapin étroit ou large', 0.5),
    range('droop', 'Branches', 'Étages droits ou tombants', 0.4),
    range('trunk', 'Tronc', 'Tronc court ou haut', 0.35),
  ],
  presets: [
    { id: 'fir', name: 'Sapin', set: { tiers: 3, width: 0.5, droop: 0.4 } },
    { id: 'spruce', name: 'Épicéa', set: { tiers: 6, width: 0.35, droop: 0.7 } },
    { id: 'xmas', name: 'Noël', set: { tiers: 4, width: 0.65, droop: 0.2 } },
  ],
  moves: COMMON_PLANT,
  parts: [
    { id: 'trunk', name: 'Tronc' },
    { id: 'foliage', name: 'Feuillage', tint: 1 },
  ],
  probes: [0.25, 0.75],
  geom: (a, mo, part) =>
    piecesOf('fir', a, mo, part, () => {
      const d = detailOf(a);
      const n = clamp(Math.round(numOf(a, 'tiers', 3)), 2, 7);
      const W = 0.25 + 0.4 * unit(a, 'width', 0.5);
      const droop = unit(a, 'droop', 0.4);
      const th = 0.06 + 0.12 * unit(a, 'trunk', 0.35);
      // le tronc monte sous les étages (il ne se voit qu'en bas) ; plus évasé au pied à partir du détail 2
      const tb = d >= 2 ? 0.065 : 0.05;
      const trunk: MultiPolygon = [ring([{ x: -tb, y: 0 }, { x: tb, y: 0 }, { x: 0.04, y: -th - 0.05 }, { x: 0.03, y: -0.7 }, { x: -0.03, y: -0.7 }, { x: -0.04, y: -th - 0.05 }])];
      const tiers: MultiPolygon[] = [];
      const span = 1 - th;
      // dents au bas de chaque étage ; au détail 3, des aiguilles aussi le long des côtés
      const teeth = [2, 4, 7][d - 1]!;
      for (let i = 0; i < n; i++) {
        const top = -1 + (span * i) / (n + 0.4);
        const bot = -1 + (span * (i + 1.4)) / (n + 0.4);
        const hw = W * (0.35 + 0.65 * ((i + 1) / n));
        const tip = bot + droop * 0.08;
        const mid = bot - 0.05 * (1 - droop * 0.3);
        const side: Pt[] = [];
        if (d === 3) {
          // côté droit, du sommet à la pointe : de petites aiguilles qui pointent vers le bas
          const [dx, dy] = [hw, tip - top];
          const l = Math.hypot(dx, dy);
          const [nx, ny] = [dy / l, -dx / l];
          for (const t of [0.22, 0.36, 0.5, 0.64, 0.78, 0.9]) {
            side.push({ x: dx * (t - 0.06), y: top + dy * (t - 0.06) });
            side.push({ x: dx * t + nx * 0.012, y: top + dy * t + ny * 0.012 + 0.022 });
          }
        }
        const bottom: Pt[] = [];
        for (let j = 0; j <= teeth; j++) {
          const x = hw * (1 - (2 * j) / teeth);
          const edgeTooth = j === 0 || j === teeth;
          bottom.push({ x, y: edgeTooth ? tip : mid + (tip - mid) * 0.55 + 0.012 + 0.03 * droop * (Math.abs(x) / hw) });
          if (j < teeth) {
            const xn = hw * (1 - (2 * j + 1) / teeth);
            bottom.push({ x: xn, y: mid - 0.012 * (d - 1) + 0.01 * (Math.abs(xn) / hw) });
          }
        }
        const right = [{ x: 0, y: top }, ...side];
        const left = right.slice(1).reverse().map((p) => ({ x: -p.x, y: p.y }));
        tiers.push([ring([...right, ...bottom, ...left])]);
      }
      return { trunk: plantMotion(trunk, mo, 0.08), foliage: plantMotion(uni(tiers), mo, 0.08) };
    }),
  sig: { input: 'open', extent: 'plant', rules: ['upright', 'tiered'] },
  read: (a, g, ext) => {
    const tiers = clamp(Math.round(g.bends.length / 2), 2, 7);
    const ratio = (g.bounds.x1 - g.bounds.x0) / Math.max(1e-9, ext.y1 - g.bounds.y0);
    const S = () => firSpec();
    return { tiers, width: r2(clamp01(fitRatio(S, a, 'width', steps(0, 1, 20), 1 / Math.max(0.1, ratio), { tiers }))) };
  },
  place: placePlant,
});

// --- palmier ---

const PALM_PATH: Pt[] = Array.from({ length: 12 }, (_, i) => {
  const t = i / 11;
  return { x: 0.18 * Math.sin((Math.PI / 2) * t) ** 2, y: -0.72 * t };
});
const palmSpec = (): Spec => ({
  kind: 'palm',
  name: 'Palmier',
  hint: 'tracé du sol vers le haut, le tronc suit la courbe du trait. Palmes, anneaux et noix de coco se règlent ensuite',
  size: 0.55,
  params: [
    detailParam(),
    { key: 'fronds', name: 'Palmes', title: 'Nombre de palmes', type: 'steps', min: 4, max: 9, def: 6, reshape: true },
    range('reach', 'Longueur', 'Palmes courtes ou longues', 0.5),
    range('trunk', 'Tronc', 'Tronc fin ou épais', 0.4),
    { key: 'rings', name: 'Anneaux', title: 'Entailles en travers du tronc', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'nuts', name: 'Noix de coco', title: 'Des noix sous les palmes', type: 'check', on: 1, off: 0, def: 1, reshape: true },
  ],
  presets: [
    { id: 'beach', name: 'Plage', set: { fronds: 6, reach: 0.55, trunk: 0.4, rings: 1, nuts: 1 } },
    { id: 'oasis', name: 'Oasis', set: { fronds: 8, reach: 0.4, trunk: 0.5, rings: 1, nuts: 0 } },
    { id: 'sleek', name: 'Élancé', set: { fronds: 5, reach: 0.7, trunk: 0.25, rings: 0, nuts: 0 } },
  ],
  moves: [{ id: 'sway', name: 'Brise', note: 'les palmes ondulent et le tronc ploie', loop: true, cycle: 2, start: false }, COMMON_PLANT[1]!],
  probes: [0.25, 0.75],
  // tronc, palmes, noix : trois pièces à colorer chacune (les noix devant les palmes, les palmes devant le haut du tronc)
  parts: [
    { id: 'trunk', name: 'Tronc' },
    { id: 'fronds', name: 'Palmes', tint: 1 },
    { id: 'nuts', name: 'Noix de coco', tint: 2 },
  ],
  geom: (a, mo, part) =>
    piecesOf('palm', a, mo, part, () => {
      const d = detailOf(a);
      const s = typeof a.path === 'string' ? a.path : '';
      const read = s ? s.split(';').map((xy) => { const [x, y] = xy.split(',').map(Number); return { x: x!, y: y! }; }) : [];
      const P = read.length >= 2 && read.every((p) => Number.isFinite(p.x + p.y)) ? read : PALM_PATH;
      const sw = mo.sway! >= 0 ? Math.sin(2 * Math.PI * mo.sway!) : 0;
      // le tronc part du sol (y = 0) et y entre un peu : le pied est coupé net au sol
      const T = [{ x: 0, y: 0.02 }, ...P.map((p) => ({ x: p.x - P[0]!.x, y: p.y - P[0]!.y }))].map((p) => ({ x: p.x + 0.05 * sw * Math.max(0, -p.y) ** 2, y: p.y }));
      const tw = 0.035 + 0.06 * unit(a, 'trunk', 0.4);
      const widthAt = (i: number) => tw * (1 - (0.4 * i) / (T.length - 1));
      let trunk = stem(T, (u) => tw * (1 - 0.4 * u));
      // le long du tronc : position, direction et normale en un point (k de 0 à 1)
      const along = (k: number) => {
        const f = k * (T.length - 1);
        const i = Math.min(T.length - 2, Math.floor(f));
        const [p, q] = [T[i]!, T[i + 1]!];
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const [ux, uy] = [(q.x - p.x) / l, (q.y - p.y) / l];
        return { x: p.x + (q.x - p.x) * (f - i), y: p.y + (q.y - p.y) * (f - i), ux, uy, w: widthAt(f) };
      };
      if (numOf(a, 'rings', 1) > 0) {
        // entailles en V sur un côté, régulières
        const cuts: MultiPolygon[] = [];
        for (let k = 1; k < 9; k++) {
          const { x, y, ux, uy, w } = along(k / 9);
          const e = { x: x - uy * w * 0.55, y: y + ux * w * 0.55 };
          cuts.push([ring([{ x: e.x - ux * w * 0.22, y: e.y - uy * w * 0.22 }, { x: x - uy * w * 0.15, y: y + ux * w * 0.15 }, { x: e.x + ux * w * 0.22, y: e.y + uy * w * 0.22 }])]);
        }
        trunk = minus(trunk, uni(cuts));
      }
      if (d >= 2) {
        // tronc laineux : des fibres qui pendent des deux bords, en touffes à chaque anneau (détail 2) ou serrées sur toute la hauteur (détail 3)
        const fibres: MultiPolygon[] = [];
        const rows = d === 2 ? 9 : 22;
        const rnd = rng(mix(7, rows));
        for (let k = 1; k < rows; k++) {
          const { x, y, ux, uy, w } = along(k / rows);
          for (const side of [-1, 1]) {
            const per = d === 2 ? 3 : 2;
            for (let j = 0; j < per; j++) {
              // la fibre part du bord, vers l'extérieur et vers le bas (vers le pied)
              const b = { x: x + side * -uy * w * 0.45 + ux * j * w * 0.18, y: y + side * ux * w * 0.45 + uy * j * w * 0.18 };
              const out = Math.atan2(side * ux, side * -uy);
              const down = Math.atan2(-uy, -ux);
              const ang = out + (((down - out + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * (0.55 + 0.2 * rnd());
              fibres.push(spike(b, ang, w * (0.45 + 0.35 * rnd()) * (d === 3 ? 1.1 : 1.3), w * 0.16));
            }
          }
        }
        trunk = uni([trunk, ...fibres]);
      }
      const top = T.at(-1)!;
      const n = clamp(Math.round(numOf(a, 'fronds', 6)), 4, 9);
      const reach = 0.25 + 0.3 * unit(a, 'reach', 0.5);
      // palmes : feuilles pleines (détail 1), dentées (2), en folioles presque séparées jusqu'à la nervure (3)
      const saw = d === 1 ? undefined : d === 2 ? { k: 9, depth: 0.5 } : { k: 15, depth: 0.88 };
      const fronds: MultiPolygon[] = [];
      for (let i = 0; i < n; i++) {
        // palmes en éventail, du côté gauche au côté droit, qui retombent ; la brise les agite
        const u = n === 1 ? 0.5 : i / (n - 1);
        const ang = -Math.PI + 0.15 + (Math.PI - 0.3) * u + 0.12 * sw * Math.sin(3 * u + 1);
        const droop = 0.35 * (1 - Math.sin(Math.PI * u) * 0.8);
        const tip = { x: top.x + Math.cos(ang) * reach, y: top.y + Math.sin(ang) * reach + droop * reach };
        fronds.push(blade(top, tip, reach * (d === 3 ? 0.34 : d === 2 ? 0.3 : 0.26), Math.cos(ang) > 0 ? -0.12 : 0.12, 16, saw));
      }
      const nuts: MultiPolygon[] = numOf(a, 'nuts', 1) > 0 ? (d === 3 ? [-0.045, 0, 0.04] : [-0.04, 0.035]).map((dx, j) => oval(top.x + dx, top.y + 0.04 + (d === 3 && j === 1 ? 0.025 : 0), 0.032, 0.032, 0, 20)) : [];
      const M = { ...mo, sway: -1 };
      return { trunk: plantMotion(trunk, M), fronds: plantMotion(uni(fronds), M), nuts: nuts.length ? plantMotion(uni(nuts), M) : [] };
    }),
  sig: { input: 'open', extent: 'plant', rules: ['upright', 'bent'] },
  read: (_a, g, ext) => {
    // le tronc : le trait, du pied vers le haut, ramené à sa hauteur ; les palmes le prolongent un peu
    const raw = g.reversed ? [...g.pts].reverse() : g.pts;
    const P = raw[0]!.y < raw[raw.length - 1]!.y ? [...raw].reverse() : raw;
    const ft = footOf(g, ext);
    const H = ft.H * 1.25;
    const step = Math.max(1, Math.floor(P.length / 16));
    const Q = P.filter((_, i) => i % step === 0 || i === P.length - 1).map((p) => ({ x: (p.x - P[0]!.x) / H, y: (p.y - ft.y) / H }));
    return { path: Q.map((p) => `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`).join(';') };
  },
  // le tronc tel qu'il est dessiné : depuis son pied (le premier point), qui reste l'origine de la forme
  guide: {
    read: (a) => {
      const s = typeof a.path === 'string' ? a.path : '';
      const read = s ? s.split(';').map((xy) => { const [x, y] = xy.split(',').map(Number); return { x: x!, y: y! }; }) : [];
      const P = read.length >= 2 && read.every((p) => Number.isFinite(p.x + p.y)) ? read : PALM_PATH;
      return P.map((p) => ({ x: p.x - P[0]!.x, y: p.y - P[0]!.y }));
    },
    write: (_a, P) => ({ path: encPts(P.map((p) => ({ x: p.x - P[0]!.x, y: p.y - P[0]!.y }))) }),
    dense: true,
  },
  place: (f, g, ext) => {
    // le pied du palmier sous le début du tronc (le pied du trait)
    const ft = footOf(g, ext);
    const k = ft.H / Math.max(1e-6, -f.y0);
    return { x: ft.x + f.x0 * k, y: ft.y + f.y0 * k, w: f.w * k, h: f.h * k };
  },
});

// --- cactus ---

const cactusSpec = (): Spec => ({
  kind: 'cactus',
  name: 'Cactus',
  hint: 'un trait qui monte, avec des coudes à angle droit pour les bras. Bras, côtes et embonpoint se règlent ensuite',
  size: 0.45,
  params: [
    detailParam(),
    { key: 'armL', name: 'Bras gauche', title: 'Un bras à gauche', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'armR', name: 'Bras droit', title: 'Un bras à droite', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    range('arms', 'Hauteur des bras', 'Bras bas ou hauts', 0.5),
    range('fat', 'Embonpoint', 'Cactus fin ou dodu', 0.45),
    { key: 'ribs', name: 'Côtes', title: 'Fines côtes le long du tronc et des bras', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'bloom', name: 'Fleur', title: 'Une fleur au sommet', type: 'check', on: 1, off: 0, def: 1, reshape: true },
  ],
  presets: [
    { id: 'saguaro', name: 'Saguaro', set: { armL: 1, armR: 1, arms: 0.5, fat: 0.45, ribs: 0 } },
    { id: 'ribbed', name: 'À côtes', set: { armL: 1, armR: 1, arms: 0.35, fat: 0.6, ribs: 1 } },
    { id: 'one', name: 'Un bras', set: { armL: 0, armR: 1, arms: 0.6, fat: 0.4, ribs: 0 } },
  ],
  moves: [{ id: 'sway', name: 'Danse', note: 'le cactus se dandine', loop: true, cycle: 1, start: false }, COMMON_PLANT[1]!],
  parts: [
    { id: 'body', name: 'Corps' },
    { id: 'spines', name: 'Épines', tint: 2 },
    { id: 'flower', name: 'Fleur', tint: 1 },
  ],
  probes: [0.25, 0.75],
  geom: (a, mo, part) =>
    piecesOf('cactus', a, mo, part, () => {
      const d = detailOf(a);
      const w = 0.14 + 0.14 * unit(a, 'fat', 0.45);
      const ah = unit(a, 'arms', 0.5);
      // le corps : des gélules, tronc puis bras (chacun un coude) ; on garde leurs axes pour les épines
      const segs: Array<[Pt, Pt, number]> = [[{ x: 0, y: -w / 2 }, { x: 0, y: -1 + w / 2 }, w]];
      const aw = w * 0.75;
      for (const [key, side, dy] of [['armL', -1, 0], ['armR', 1, -0.12]] as const) {
        if (numOf(a, key, 1) <= 0) continue;
        const y0 = -(0.3 + 0.3 * ah) + dy;
        const out = side * (w / 2 + 0.17);
        const y1 = y0 - (0.2 + 0.12 * (1 - ah));
        segs.push([{ x: 0, y: y0 }, { x: out, y: y0 }, aw], [{ x: out, y: y0 }, { x: out, y: y1 }, aw]);
      }
      let body = uni(segs.map(([p, q, ww]) => capsule(p, q, ww)));
      if (numOf(a, 'ribs', 0) > 0) {
        const ribs: MultiPolygon[] = [];
        // côtes le long du tronc et des parties verticales des bras
        for (const [p, q, ww] of segs) {
          if (Math.abs(q.x - p.x) > Math.abs(q.y - p.y)) continue;
          const [a1, b1] = [{ x: p.x, y: Math.max(p.y, q.y) - ww * 0.1 }, { x: q.x, y: Math.min(p.y, q.y) + ww * 0.3 }];
          for (const o of [-0.22, 0.22]) ribs.push(capsule({ x: a1.x + o * ww, y: a1.y }, { x: b1.x + o * ww, y: b1.y }, ww * 0.06));
        }
        body = minus(body, uni(ribs));
      }
      // épines : de chaque côté des gélules, plus serrées à chaque détail ; par deux au détail 3
      const gap = [0.14, 0.085, 0.055][d - 1]!;
      const len = 0.03 + 0.012 * d;
      const thorns: MultiPolygon[] = [];
      for (const [p, q, ww] of segs) {
        const l = Math.hypot(q.x - p.x, q.y - p.y);
        const [ux, uy] = [(q.x - p.x) / (l || 1), (q.y - p.y) / (l || 1)];
        const cnt = Math.max(1, Math.floor(l / gap));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          for (const side of [-1, 1]) {
            const [nx, ny] = [-uy * side, ux * side];
            const b = { x: p.x + (q.x - p.x) * t + nx * (ww / 2 - 0.008), y: p.y + (q.y - p.y) * t + ny * (ww / 2 - 0.008) };
            const out = Math.atan2(ny, nx);
            for (const da of d === 3 ? [-0.45, 0.45] : [0]) thorns.push(spike(b, out + da, len, 0.012));
          }
        }
      }
      const spines = minus(uni(thorns), body);
      // fleur au sommet du tronc
      const flower: MultiPolygon[] = [];
      if (numOf(a, 'bloom', 1) > 0) {
        const c = { x: 0, y: -1 + w * 0.08 };
        const np = d === 3 ? 9 : 6;
        for (let i = 0; i < np; i++) {
          const t = -Math.PI / 2 + (Math.PI * (i - (np - 1) / 2)) / (np - 1) * 0.9;
          flower.push(oval(c.x + Math.cos(t) * w * 0.2, c.y + Math.sin(t) * w * 0.2, w * 0.2, w * 0.08, t, 20));
        }
      }
      const pieces: Record<string, MultiPolygon> = { body, spines, flower: uni(flower) };
      const out: Record<string, MultiPolygon> = {};
      for (const [k, g0] of Object.entries(pieces)) {
        let g = g0;
        if (mo.sway! >= 0) {
          // dandinement : le haut part d'un côté puis de l'autre, le pied reste
          const s = 0.08 * Math.sin(2 * Math.PI * mo.sway!);
          g = map(g, (x, y) => [x + s * (-y) ** 2, y]);
        }
        out[k] = g.length ? plantMotion(g, { ...mo, sway: -1 }) : [];
      }
      return out;
    }),
  sig: { input: 'open', extent: 'plant', rules: ['upright', 'armed'] },
  read: (_a, g, ext) => {
    // les bras : les coudes de chaque côté du tronc (la verticale du pied)
    const ft = footOf(g, ext);
    const h = Math.max(1e-6, ext.y1 - g.bounds.y0);
    const left = g.bends.filter((b) => b.x < ft.x - 0.06 * h).length;
    const right = g.bends.filter((b) => b.x > ft.x + 0.06 * h).length;
    const ys = g.bends.map((b) => (ext.y1 - b.y) / h);
    const mean = ys.length ? ys.reduce((s, y) => s + y, 0) / ys.length : 0.5;
    return { armL: left ? 1 : 0, armR: right ? 1 : 0, arms: r2(clamp01((mean - 0.3) / 0.4)), ...(left || right ? {} : { armL: 1, armR: 1 }) };
  },
  place: placePlant,
});

// --- fleur ---

const FLOWER_HEART = roundParam('heart', 'Cœur', 'plain', 'Style du cœur de la fleur : plein, anneau, spirale…');
const flowerSpec = (): Spec => ({
  kind: 'flower',
  name: 'Fleur',
  hint: 'pétales lus dans le contour ; forme des pétales, cœur et tige se règlent ensuite',
  size: 0.4,
  params: [
    detailParam(),
    { key: 'petals', name: 'Pétales', title: 'Nombre de pétales', type: 'steps', min: 4, max: 12, def: 6, reshape: true },
    range('length', 'Longueur', 'Pétales courts ou longs', 0.5),
    range('width', 'Largeur', 'Pétales fins ou larges', 0.5),
    range('pointy', 'Pointe', 'Pétales ronds ou pointus', 0.2),
    { key: 'stem', name: 'Tige', title: 'Une tige et deux feuilles', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    tiltParam(),
    ...inGroup('Cœur', FLOWER_HEART),
  ],
  presets: [
    { id: 'daisy', name: 'Marguerite', set: { petals: 12, length: 0.7, width: 0.25, pointy: 0.1 } },
    { id: 'simple', name: 'Simple', set: { petals: 5, length: 0.45, width: 0.75, pointy: 0 } },
    { id: 'star', name: 'Étoilée', set: { petals: 6, length: 0.6, width: 0.4, pointy: 0.9 } },
    { id: 'stem', name: 'Avec tige', set: { petals: 6, length: 0.5, width: 0.5, pointy: 0.2, stem: 1 } },
  ],
  moves: [
    { id: 'spin', name: 'Tourne', note: 'la fleur tourne doucement', loop: true, cycle: 4, start: false },
    { id: 'bloom', name: 'Éclosion', note: 'les pétales s’ouvrent', len: 1, start: false },
  ],
  parts: [
    { id: 'stem', name: 'Tige', tint: 2 },
    { id: 'petals', name: 'Pétales' },
    { id: 'petals2', name: 'Second rang', tint: 3 },
    { id: 'petals3', name: 'Troisième rang', tint: 4 },
    { id: 'heart', name: 'Cœur', tint: 1 },
    { id: 'seeds', name: 'Graines', tint: 2 },
  ],
  probes: [0, 0.5],
  geom: (a, mo, part) =>
    piecesOf('flower', a, mo, part, () => {
      const d = detailOf(a);
      const n = clamp(Math.round(numOf(a, 'petals', 6)), 4, 12);
      const len = 0.55 + 0.45 * unit(a, 'length', 0.5);
      const wid = clamp(unit(a, 'width', 0.5), 0, 1);
      const pointy = unit(a, 'pointy', 0.2);
      const hr = 0.24;
      const open = mo.bloom! >= 0 && mo.bloom! < 1 ? 0.15 + 0.85 * (1 - Math.pow(1 - mo.bloom!, 2)) : 1;
      const spin = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
      const a0 = deg(numOf(a, 'tilt', 0)) - Math.PI / 2 + spin;
      const pw = Math.min((2 * Math.PI * hr * 1.6) / n, 0.9) * (0.45 + 0.75 * wid);
      /** Un pétale à l'angle `t`, longueur `L` depuis le cœur, largeur `w` (rond : une ellipse ; pointu : une feuille). */
      const petal = (t: number, L: number, w: number): MultiPolygon => {
        const base = { x: Math.cos(t) * hr * 0.5, y: Math.sin(t) * hr * 0.5 };
        const tip = { x: Math.cos(t) * (hr * 0.5 + L), y: Math.sin(t) * (hr * 0.5 + L) };
        return pointy > 0.5 ? blade(base, tip, w * (0.8 + 0.4 * (1 - pointy))) : oval((base.x + tip.x) / 2, (base.y + tip.y) / 2, L / 2, (w / 2) * (1 - 0.3 * pointy), t, 28);
      };
      const outer: MultiPolygon[] = [];
      const notches: MultiPolygon[] = [];
      for (let i = 0; i < n; i++) {
        const t = a0 + (2 * Math.PI * i) / n;
        outer.push(petal(t, len * open, pw));
        // détail 3 : une encoche au bout de chaque pétale
        if (d === 3) {
          const R = hr * 0.5 + len * open;
          notches.push(oval(Math.cos(t) * (R + pw * 0.05), Math.sin(t) * (R + pw * 0.05), pw * 0.14, pw * 0.14, 0, 16));
        }
      }
      let petals = uni(outer);
      if (notches.length) petals = minus(petals, uni(notches));
      // rangs suivants : des pièces détachées posées par-dessus, entre les pétales du rang d'avant (pas de jour vide)
      const row = (L: number, w: number, off: number) => uni(Array.from({ length: n }, (_, i) => petal(a0 + (2 * Math.PI * (i + off)) / n, L, w)));
      const petals2 = d >= 2 ? row(len * open * 0.62, pw * 0.8, 0.5) : [];
      const petals3 = d === 3 ? row(len * open * 0.34, pw * 0.6, 0) : [];
      // le cœur est la brique commune des ronds (plein, anneau, spirale…), comme celui du soleil
      const hs = choiceOf(FLOWER_HEART, a);
      const heart = drawRound(hs, { r: hr, line: 0.4, detail: d, seed: 1, tilt: a0 });
      // graines du cœur en spirale, posées sur le cœur
      const seeds: MultiPolygon[] = [];
      if (d === 3 && hs === 'plain')
        for (let k = 1; k <= 13; k++) {
          const rr = hr * 0.78 * Math.sqrt(k / 13);
          const t = k * 2.39996 + spin;
          seeds.push(oval(Math.cos(t) * rr, Math.sin(t) * rr, hr * 0.075, hr * 0.075, 0, 12));
        }
      let stalk: MultiPolygon = [];
      if (numOf(a, 'stem', 0) > 0) {
        const R = hr * 0.5 + len;
        const saw = d === 3 ? { k: 6, depth: 0.25 } : undefined;
        stalk = uni([stem([{ x: 0, y: hr }, { x: 0.05, y: R + 1 }, { x: 0, y: R + 1.9 }], () => 0.07), blade({ x: 0.03, y: R + 1.2 }, { x: 0.55, y: R + 0.85 }, 0.22, -0.1, 16, saw), blade({ x: 0.01, y: R + 1.5 }, { x: -0.5, y: R + 1.2 }, 0.2, 0.1, 16, saw)]);
      }
      return { stem: stalk, petals, petals2, petals3, heart, seeds: uni(seeds) };
    }),
  sig: { input: 'closed', extent: 'inside', rules: ['petaled'] },
  read: (_a, g) => {
    // pétales : les renflements ; la rotation met un pétale sur le plus lointain
    const c = { x: g.ellipse.cx, y: g.ellipse.cy };
    let far = g.pts[0]!;
    for (const p of g.pts) if (Math.hypot(p.x - c.x, p.y - c.y) > Math.hypot(far.x - c.x, far.y - c.y)) far = p;
    const petals = clamp(g.lobes, 4, 12);
    let tilt = wrapDeg((Math.atan2(far.y - c.y, far.x - c.x) * 180) / Math.PI + 90);
    const sector = 360 / petals;
    tilt = Math.round(((((tilt % sector) + sector) % sector) > sector / 2 ? (tilt % sector) - sector : tilt % sector));
    return { petals, stem: 0, tilt: Math.abs(tilt) <= 4 ? 0 : wrapDeg(tilt) };
  },
});

// --- soleil ---

/** Couronne du soleil : les anciens documents réglaient « Style » 0, 1, 2 (pointes, bâtons, flammes). */
const SUN_CROWN = crownParam('crown', 'Style', 'spike', (a) => (typeof a.crown === 'string' ? a.crown : (['spike', 'round', 'flame'][clamp(Math.round(numOf(a, 'style', 0)), 0, 2)] ?? 'spike')));
const SUN_ROUND = roundParam('round', 'Style', 'plain', 'Style du cœur du soleil : plein, anneau, cercles, spirale, hachuré, gribouillé…');
const sunSpec = (): Spec => ({
  kind: 'sun',
  name: 'Soleil',
  hint: 'rayons lus dans le contour ; couronne, cœur, écart, longueur, part visible et détail se règlent ensuite',
  size: 0.4,
  params: [
    detailParam(),
    tiltParam(),
    ...inGroup(
      'Couronne',
      SUN_CROWN,
      { key: 'rays', name: 'Rayons', title: 'Nombre de rayons', type: 'steps', min: 6, max: 24, def: 12, reshape: true },
      sizeParam('length', 'Taille', 'Couronne courte ou longue (longueur des rayons)'),
      range('width', 'Largeur', 'Rayons fins ou larges', 0.45),
      gapParam('gap', 'Écart', 'Distance entre le cœur et la couronne'),
    ),
    ...inGroup(
      'Cœur',
      SUN_ROUND,
      sizeParam('core', 'Taille', 'Cœur petit ou grand'),
      lineParam(),
      { key: 'seed', name: 'Graine', title: 'Autre tirage du gribouillé', type: 'steps', min: 1, max: 30, def: 1, reshape: true },
    ),
  ],
  presets: [
    { id: 'classic', name: 'Classique', set: { crown: 'spike', round: 'plain', rays: 12, length: 0.5, gap: 0, visible: 100 } },
    { id: 'soft', name: 'Doux', set: { crown: 'round', round: 'plain', rays: 10, length: 0.4, gap: 0, visible: 100 } },
    { id: 'flame', name: 'Flammes', set: { crown: 'flame', round: 'plain', rays: 16, length: 0.6, gap: 0, visible: 100 } },
    { id: 'rising', name: 'Levant', set: { crown: 'spike', round: 'plain', rays: 16, length: 0.45, gap: 0.12, visible: 50, hide: 'bottom' } },
    { id: 'sketch', name: 'Croquis', set: { crown: 'round', round: 'scribble', rays: 10, length: 0.45, gap: 0.25, line: 0.3, visible: 100 } },
    { id: 'spiral', name: 'Spirale', set: { crown: 'drop', round: 'spiral', rays: 10, length: 0.4, gap: 0.2, visible: 100 } },
    { id: 'japan', name: 'Japonais', set: { crown: 'fan', round: 'plain', rays: 16, length: 0.3, width: 0.5, gap: 0, visible: 100 } },
    { id: 'whirl', name: 'Tourbillon', set: { crown: 'swirl', round: 'plain', rays: 14, length: 0.6, width: 0.5, gap: 0.1, visible: 100 } },
    { id: 'halo', name: 'Halo', set: { crown: 'thin', round: 'ring', rays: 18, length: 0.55, gap: 0.15, visible: 100 } },
  ],
  moves: [
    { id: 'spin', name: 'Tourne', note: 'les rayons tournent', loop: true, cycle: 4, start: false },
    { id: 'shine', name: 'Rayonne', note: 'les rayons s’allongent et reviennent', loop: true, cycle: 1, start: false },
  ],
  parts: [
    { id: 'rays', name: 'Rayons', tint: 1 },
    { id: 'disc', name: 'Disque' },
    { id: 'core', name: 'Cœur du disque', tint: 2 },
  ],
  probes: [0, 0.5],
  geom: (a, mo, part) =>
    piecesOf('sun', a, mo, part, () => {
      // deux briques communes : un rond (le cœur) et une couronne autour, à un écart réglable
      const d = detailOf(a);
      const n = clamp(Math.round(numOf(a, 'rays', 12)), 6, 24);
      let len = 0.3 + 0.6 * unit(a, 'length', 0.5);
      if (mo.shine! >= 0) len *= 0.8 + 0.2 * Math.cos(2 * Math.PI * mo.shine!);
      const crown = choiceOf(SUN_CROWN, a);
      const round = choiceOf(SUN_ROUND, a);
      const line = unit(a, 'line', 0.4);
      const seed = Math.max(1, Math.round(numOf(a, 'seed', 1)));
      const R = 0.25 + 0.7 * unit(a, 'core', 0.5);
      // écart nul : la couronne part sous un cœur plein (pas de jour) ; un cœur ajouré la laisse naître à son bord
      const gap = unit(a, 'gap', 0);
      const r0 = R + 0.5 * R * gap - (gap === 0 && !roundStyle(round).hollow ? 0.05 : 0);
      const spin = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
      const tilt = deg(numOf(a, 'tilt', 0));
      const rays = drawCrown(crown, { r0, len, n, a0: tilt - Math.PI / 2 + spin, width: unit(a, 'width', 0.45), line, detail: d, seed });
      const disc = drawRound(round, { r: R, line, detail: d, seed, tilt });
      // détail 3 d'un cœur plein : un second disque posé sur le premier
      const core = d === 3 && round === 'plain' ? oval(0, 0, R * 0.72, R * 0.72, 0, 72) : [];
      return { rays, disc, core };
    }),
  sig: { input: 'closed', extent: 'inside', rules: ['rayed'] },
  read: (_a, g) => {
    const C = g.corners.filter((c) => c.convex);
    const rays = clamp(C.length, 6, 24);
    const c = { x: g.ellipse.cx, y: g.ellipse.cy };
    const ds = g.pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y));
    const [lo, hi] = [Math.min(...ds), Math.max(...ds)];
    // rayon r0 ≈ 0,67, bout à r0 + longueur : (hi − lo) / lo ≈ longueur / 0,67
    const length = r2(clamp01((((hi - lo) / Math.max(1e-9, lo)) * 0.67 - 0.3) / 0.6));
    return { rays, length };
  },
});

// --- lotus ---

/** Pétale de lotus : de la base `B`, longueur `L`, largeur `w`, tourné de `a` depuis la verticale. */
function lotusPetal(B: Pt, L: number, w: number, a: number, pointy: number): Pt[] {
  const n = 18;
  const L1: Pt[] = [];
  const R1: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const hw = w * Math.sin(Math.PI * Math.min(1, t * (1 + 0.15 * pointy))) ** (0.6 + 0.6 * pointy) * (1 - 0.15 * t);
    L1.push({ x: -hw, y: -L * t });
    R1.push({ x: hw, y: -L * t });
  }
  const P = [...L1, ...R1.reverse().slice(1)];
  return P.map((p) => ({ x: B.x + p.x * Math.cos(a) - p.y * Math.sin(a), y: B.y + p.x * Math.sin(a) + p.y * Math.cos(a) }));
}
const lotusSpec = (): Spec => ({
  kind: 'lotus',
  name: 'Lotus',
  hint: 'pétales lus dans le contour ; ouverture, pointe, détail et feuilles couchées se règlent ensuite',
  size: 0.45,
  params: [
    detailParam(),
    { key: 'petals', name: 'Pétales', title: 'Nombre de pétales (impair : un pétale au milieu)', type: 'steps', min: 3, max: 9, def: 5, reshape: true },
    range('open', 'Ouverture', 'Fleur fermée ou grande ouverte', 0.55),
    range('pointy', 'Pointe', 'Pétales ronds ou pointus', 0.6),
    { key: 'leaves', name: 'Feuilles', title: 'Deux feuilles couchées à la base', type: 'check', on: 1, off: 0, def: 1, reshape: true },
  ],
  presets: [
    { id: 'lotus', name: 'Lotus', set: { petals: 5, open: 0.55, pointy: 0.6, leaves: 1 } },
    { id: 'bud', name: 'Bouton', set: { petals: 3, open: 0.2, pointy: 0.8, leaves: 0 } },
    { id: 'wide', name: 'Épanoui', set: { petals: 7, open: 0.9, pointy: 0.4, leaves: 1 } },
  ],
  moves: [
    { id: 'bloom', name: 'Éclosion', note: 'les pétales s’ouvrent et se referment', loop: true, cycle: 3, start: false },
    { id: 'float', name: 'Flotte', note: 'la fleur se balance sur l’eau', loop: true, cycle: 2, start: false },
  ],
  parts: [
    { id: 'leaves', name: 'Feuilles', tint: 2 },
    { id: 'back', name: 'Pétales du fond', tint: 3 },
    { id: 'outer', name: 'Pétales extérieurs' },
    { id: 'middle', name: 'Pétales du milieu', tint: 4 },
    { id: 'center', name: 'Pétale du centre' },
  ],
  probes: [0, 0.25, 0.5, 0.75],
  geom: (a, mo, part) =>
    piecesOf('lotus', a, mo, part, () => {
      const d = detailOf(a);
      const n = clamp(Math.round(numOf(a, 'petals', 5)), 3, 9);
      let open = unit(a, 'open', 0.55);
      if (mo.bloom! >= 0) open = clamp01(open * (0.6 + 0.4 * Math.cos(2 * Math.PI * mo.bloom!)));
      const pointy = unit(a, 'pointy', 0.6);
      const B = { x: 0, y: 0 };
      const spread = 0.35 + 1.15 * open;
      // les pétales en rangs, chacun une pièce posée sur celle de derrière (pas de jour vide) : au détail 2, un rang au fond,
      // entre les pétales de devant ; puis les plus inclinés, ceux du milieu, et le pétale (ou la paire) du centre devant
      const us = (k: number) => Array.from({ length: k }, (_, i) => (k === 1 ? 0 : -1 + (2 * i) / (k - 1)));
      const petal = (u: number, L: number, w: number, k = 1): MultiPolygon => [ring(lotusPetal(B, L, w, u * spread * k, pointy))];
      const back = d >= 2 && n > 1 ? uni(us(n).slice(0, -1).map((u) => u + 1 / (n - 1)).map((u) => petal(u, 1.5 * (1 - 0.25 * Math.abs(u)), 0.27, 1.12))) : [];
      const front = us(n);
      const ranks = [...new Set(front.map((u) => Math.round(Math.abs(u) * 1000)))].sort((x, y) => x - y);
      const rankOf = (u: number) => ranks.indexOf(Math.round(Math.abs(u) * 1000));
      const rowOf = (pick: (r: number) => boolean) => uni(front.filter((u) => pick(rankOf(u))).map((u) => petal(u, 1.4 * (1 - 0.3 * Math.abs(u)), 0.32 * (1 - 0.1 * Math.abs(u)))));
      let leaves: MultiPolygon = [];
      if (numOf(a, 'leaves', 1) > 0) {
        const saw = d === 3 ? { k: 5, depth: 0.18 } : undefined;
        const lv = [blade({ x: -0.05, y: 0.06 }, { x: -1.25, y: -0.05 }, 0.3, 0.06, 16, saw), blade({ x: 0.05, y: 0.06 }, { x: 1.25, y: -0.05 }, 0.3, -0.06, 16, saw)];
        if (d >= 2) lv.push(blade({ x: -0.1, y: 0.1 }, { x: -0.85, y: 0.12 }, 0.2, 0.04, 16, saw), blade({ x: 0.1, y: 0.1 }, { x: 0.85, y: 0.12 }, 0.2, -0.04, 16, saw));
        leaves = uni(lv);
      }
      const tilt = (g: MultiPolygon) => (mo.float! >= 0 && g.length ? rot(g, 0.06 * Math.sin(2 * Math.PI * mo.float!), { x: 0, y: 0.1 }) : g);
      return { leaves: tilt(leaves), back: tilt(back), outer: tilt(rowOf((r) => r >= 2)), middle: tilt(rowOf((r) => r === 1)), center: tilt(rowOf((r) => r === 0)) };
    }),
  sig: { input: 'closed', extent: 'inside', rules: ['fanned'] },
  read: (_a, g) => {
    const h = g.bounds.y1 - g.bounds.y0;
    const tips = g.corners.filter((c) => c.convex && c.y < g.bounds.y0 + 0.55 * h).length;
    const petals = clamp(tips, 3, 9);
    // ouverture : l'écart des pointes extrêmes à la verticale, vu de la base (le point le plus bas)
    let base = g.pts[0]!;
    for (const p of g.pts) if (p.y > base.y) base = p;
    const tipsAt = g.corners.filter((c) => c.convex && c.y < g.bounds.y0 + 0.55 * h).map((c) => Math.abs(Math.atan2(c.x - base.x, base.y - c.y)));
    const spread = tipsAt.length ? Math.max(...tipsAt) : 0.8;
    return { petals, leaves: 0, open: r2(clamp01((spread * 1.4 - 0.35) / 1.15)) };
  },
});

export const tree = make(treeSpec());
export const fir = make(firSpec());
export const palm = make(palmSpec());
export const cactus = make(cactusSpec());
export const flower = make(revealed(flowerSpec()));
export const sun = make(revealed(sunSpec()));
export const lotus = make(lotusSpec());
