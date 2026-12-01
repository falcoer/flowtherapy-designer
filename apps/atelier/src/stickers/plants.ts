import type { MultiPolygon } from 'polygon-clipping';
import type { Extent, GestureRead } from '../gesture-match';
import type { Pt } from '../model';
import { mix, rng } from '../scatter';
import { numOf, type Anim } from './kit';
import { clamp, clamp01, deg, disc, fitRatio, make, minus, r2, range, ring, steps, tiltParam, uni, unit, wrapDeg, type Motion, type Spec } from './organic';

/*
 * Végétaux (lot 5) : arbre, sapin, palmier, cactus montent du sol ; fleur, soleil et lotus sont des surfaces fermées.
 * Unités des végétaux plantés : le pied en (0, 0), la hauteur vaut 1 (le sommet vers y = -1). Le feuillage et les rayons
 * sont des motifs réglés par des nombres et une graine. Une seule pièce : relief et bord viennent des attributs de l'atelier.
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
/** Une feuille (deux arcs) de `a` à `b`, largeur `w`, courbée de `bend` (part de la longueur, sur le côté gauche). */
function blade(a: Pt, b: Pt, w: number, bend = 0, n = 16): MultiPolygon {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const at = (t: number, off: number) => {
    const c = bend * l * 4 * t * (1 - t) + off;
    return { x: a.x + ux * l * t - uy * c, y: a.y + uy * l * t + ux * c };
  };
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const hw = (w / 2) * Math.sin(Math.PI * t) ** 0.8;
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
  probes: [0.25, 0.75],
  geom: (a, mo) => {
    const cr = 0.18 + 0.3 * unit(a, 'crown', 0.55);
    const tall = 1 + 1.2 * unit(a, 'tall', 0.4);
    const n = clamp(Math.round(numOf(a, 'lobes', 6)), 1, 9);
    const tw = 0.03 + 0.08 * unit(a, 'trunk', 0.4);
    const lean = deg(clamp(numOf(a, 'lean', 0), -30, 30));
    const r = rng(mix(Math.max(1, Math.round(numOf(a, 'seed', 1))), 31));
    const [rx, ry] = [cr, Math.min(0.48, cr * tall * 0.75)];
    const top = { x: Math.sin(lean) * (1 - ry), y: -1 + ry };
    const C = { x: top.x, y: top.y };
    const trunk = stem(Array.from({ length: 9 }, (_, i) => ({ x: C.x * 0.9 * (i / 8) ** 1.5, y: (C.y + ry * 0.2) * (i / 8) })), (u) => tw * (1 - 0.35 * u));
    const parts: MultiPolygon[] = [trunk];
    if (n === 1) parts.push(oval(C.x, C.y, rx, ry));
    else {
      parts.push(oval(C.x, C.y, rx * 0.72, ry * 0.72));
      for (let i = 0; i < n; i++) {
        const t = -Math.PI / 2 + (2 * Math.PI * (i + 0.3 * r())) / n;
        const k = 0.42 + 0.12 * r();
        const s = 0.42 + 0.14 * r();
        parts.push(oval(C.x + Math.cos(t) * rx * (1 - s) * 1.05, C.y + Math.sin(t) * ry * (1 - s) * 1.05, rx * s * (1 + k * 0.2), ry * s * (1 + k * 0.2), 0, 28));
      }
    }
    return plantMotion(uni(parts), mo);
  },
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
  probes: [0.25, 0.75],
  geom: (a, mo) => {
    const n = clamp(Math.round(numOf(a, 'tiers', 3)), 2, 7);
    const W = 0.25 + 0.4 * unit(a, 'width', 0.5);
    const droop = unit(a, 'droop', 0.4);
    const th = 0.06 + 0.12 * unit(a, 'trunk', 0.35);
    const parts: MultiPolygon[] = [[ring([{ x: -0.05, y: 0 }, { x: 0.05, y: 0 }, { x: 0.05, y: -th - 0.05 }, { x: -0.05, y: -th - 0.05 }])]];
    const span = 1 - th;
    for (let i = 0; i < n; i++) {
      // étage i (0 en haut) : son sommet et sa base ; les étages se chevauchent
      const top = -1 + (span * i) / (n + 0.4) * 1.0;
      const bot = -1 + (span * (i + 1.4)) / (n + 0.4);
      const hw = W * (0.35 + 0.65 * ((i + 1) / n));
      const tip = bot + droop * 0.08;
      const mid = bot - 0.05 * (1 - droop * 0.3);
      parts.push([ring([{ x: 0, y: top }, { x: hw, y: tip }, { x: hw * 0.55, y: mid + 0.01 }, { x: 0, y: mid }, { x: -hw * 0.55, y: mid + 0.01 }, { x: -hw, y: tip }])]);
    }
    return plantMotion(uni(parts), mo, 0.08);
  },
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
  geom: (a, mo, part) => {
    const s = typeof a.path === 'string' ? a.path : '';
    const read = s ? s.split(';').map((xy) => { const [x, y] = xy.split(',').map(Number); return { x: x!, y: y! }; }) : [];
    const P = read.length >= 2 && read.every((p) => Number.isFinite(p.x + p.y)) ? read : PALM_PATH;
    const sw = mo.sway! >= 0 ? Math.sin(2 * Math.PI * mo.sway!) : 0;
    // le tronc part du sol (y = 0) et y entre un peu : le pied est coupé net au sol
    const T = [{ x: 0, y: 0.02 }, ...P.map((p) => ({ x: p.x - P[0]!.x, y: p.y - P[0]!.y }))].map((p) => ({ x: p.x + 0.05 * sw * Math.max(0, -p.y) ** 2, y: p.y }));
    const tw = 0.035 + 0.06 * unit(a, 'trunk', 0.4);
    let trunk = stem(T, (u) => tw * (1 - 0.4 * u));
    if (numOf(a, 'rings', 1) > 0) {
      // entailles en V sur un côté, régulières
      const cuts: MultiPolygon[] = [];
      for (let k = 1; k < 9; k++) {
        const i = Math.round(((T.length - 1) * k) / 9);
        const p = T[i]!;
        const q = T[Math.min(T.length - 1, i + 1)]!;
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const [ux, uy] = [(q.x - p.x) / l, (q.y - p.y) / l];
        const w = tw * (1 - (0.4 * i) / (T.length - 1));
        const e = { x: p.x - uy * w * 0.55, y: p.y + ux * w * 0.55 };
        cuts.push([ring([{ x: e.x - ux * w * 0.22, y: e.y - uy * w * 0.22 }, { x: p.x - uy * w * 0.15, y: p.y + ux * w * 0.15 }, { x: e.x + ux * w * 0.22, y: e.y + uy * w * 0.22 }])]);
      }
      trunk = minus(trunk, uni(cuts));
    }
    const top = T.at(-1)!;
    const n = clamp(Math.round(numOf(a, 'fronds', 6)), 4, 9);
    const reach = 0.25 + 0.3 * unit(a, 'reach', 0.5);
    const fronds: MultiPolygon[] = [];
    for (let i = 0; i < n; i++) {
      // palmes en éventail, du côté gauche au côté droit, qui retombent ; la brise les agite
      const u = n === 1 ? 0.5 : i / (n - 1);
      const ang = -Math.PI + 0.15 + (Math.PI - 0.3) * u + 0.12 * sw * Math.sin(3 * u + 1);
      const droop = 0.35 * (1 - Math.sin(Math.PI * u) * 0.8);
      const tip = { x: top.x + Math.cos(ang) * reach, y: top.y + Math.sin(ang) * reach + droop * reach };
      fronds.push(blade(top, tip, reach * 0.26, Math.cos(ang) > 0 ? -0.12 : 0.12));
    }
    const nuts: MultiPolygon[] = numOf(a, 'nuts', 1) > 0 ? [-0.04, 0.035].map((dx) => oval(top.x + dx, top.y + 0.04, 0.032, 0.032, 0, 20)) : [];
    const pick = part === 'trunk' ? [trunk] : part === 'fronds' ? fronds : part === 'nuts' ? nuts : [trunk, ...fronds, ...nuts];
    return pick.length ? plantMotion(uni(pick), { ...mo, sway: -1 }) : [];
  },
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
    { key: 'armL', name: 'Bras gauche', title: 'Un bras à gauche', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'armR', name: 'Bras droit', title: 'Un bras à droite', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    range('arms', 'Hauteur des bras', 'Bras bas ou hauts', 0.5),
    range('fat', 'Embonpoint', 'Cactus fin ou dodu', 0.45),
    { key: 'ribs', name: 'Côtes', title: 'Fines côtes le long du tronc et des bras', type: 'check', on: 1, off: 0, def: 0, reshape: true },
  ],
  presets: [
    { id: 'saguaro', name: 'Saguaro', set: { armL: 1, armR: 1, arms: 0.5, fat: 0.45, ribs: 0 } },
    { id: 'ribbed', name: 'À côtes', set: { armL: 1, armR: 1, arms: 0.35, fat: 0.6, ribs: 1 } },
    { id: 'one', name: 'Un bras', set: { armL: 0, armR: 1, arms: 0.6, fat: 0.4, ribs: 0 } },
  ],
  moves: [{ id: 'sway', name: 'Danse', note: 'le cactus se dandine', loop: true, cycle: 1, start: false }, COMMON_PLANT[1]!],
  probes: [0.25, 0.75],
  geom: (a, mo) => {
    const w = 0.14 + 0.14 * unit(a, 'fat', 0.45);
    const ah = unit(a, 'arms', 0.5);
    const parts: MultiPolygon[] = [capsule({ x: 0, y: -w / 2 }, { x: 0, y: -1 + w / 2 }, w)];
    const aw = w * 0.75;
    const ribs: MultiPolygon[] = [];
    const rib = (a1: Pt, b1: Pt, ww: number) => {
      for (const o of [-0.22, 0.22]) {
        const l = Math.hypot(b1.x - a1.x, b1.y - a1.y) || 1;
        const [nx, ny] = [-(b1.y - a1.y) / l, (b1.x - a1.x) / l];
        const k = o * ww;
        ribs.push(capsule({ x: a1.x + nx * k, y: a1.y + ny * k }, { x: b1.x + nx * k, y: b1.y + ny * k }, ww * 0.06));
      }
    };
    rib({ x: 0, y: -w * 0.6 }, { x: 0, y: -1 + w * 0.6 }, w);
    for (const [key, side, dy] of [['armL', -1, 0], ['armR', 1, -0.12]] as const) {
      if (numOf(a, key, 1) <= 0) continue;
      const y0 = -(0.3 + 0.3 * ah) + dy;
      const out = side * (w / 2 + 0.17);
      const y1 = y0 - (0.2 + 0.12 * (1 - ah));
      parts.push(capsule({ x: 0, y: y0 }, { x: out, y: y0 }, aw), capsule({ x: out, y: y0 }, { x: out, y: y1 }, aw));
      rib({ x: out, y: y0 - aw * 0.4 }, { x: out, y: y1 + aw * 0.3 }, aw);
    }
    let body = uni(parts);
    if (numOf(a, 'ribs', 0) > 0) body = minus(body, uni(ribs));
    if (mo.sway! >= 0) {
      // dandinement : le haut part d'un côté puis de l'autre, le pied reste
      const s = 0.08 * Math.sin(2 * Math.PI * mo.sway!);
      body = map(body, (x, y) => [x + s * (-y) ** 2, y]);
    }
    return plantMotion(body, { ...mo, sway: -1 });
  },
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

const flowerSpec = (): Spec => ({
  kind: 'flower',
  name: 'Fleur',
  hint: 'pétales lus dans le contour ; forme des pétales, cœur et tige se règlent ensuite',
  size: 0.4,
  params: [
    { key: 'petals', name: 'Pétales', title: 'Nombre de pétales', type: 'steps', min: 4, max: 12, def: 6, reshape: true },
    range('length', 'Longueur', 'Pétales courts ou longs', 0.5),
    range('width', 'Largeur', 'Pétales fins ou larges', 0.5),
    range('pointy', 'Pointe', 'Pétales ronds ou pointus', 0.2),
    { key: 'heart', name: 'Cœur', title: 'Un cœur rond, détaché des pétales par un fin jour', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'stem', name: 'Tige', title: 'Une tige et deux feuilles', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'daisy', name: 'Marguerite', set: { petals: 12, length: 0.7, width: 0.25, pointy: 0.1, heart: 1 } },
    { id: 'simple', name: 'Simple', set: { petals: 5, length: 0.45, width: 0.75, pointy: 0, heart: 1 } },
    { id: 'star', name: 'Étoilée', set: { petals: 6, length: 0.6, width: 0.4, pointy: 0.9, heart: 1 } },
    { id: 'stem', name: 'Avec tige', set: { petals: 6, length: 0.5, width: 0.5, pointy: 0.2, heart: 1, stem: 1 } },
  ],
  moves: [
    { id: 'spin', name: 'Tourne', note: 'la fleur tourne doucement', loop: true, cycle: 4, start: false },
    { id: 'bloom', name: 'Éclosion', note: 'les pétales s’ouvrent', len: 1, start: false },
  ],
  probes: [0, 0.5],
  geom: (a, mo) => {
    const n = clamp(Math.round(numOf(a, 'petals', 6)), 4, 12);
    const len = 0.55 + 0.45 * unit(a, 'length', 0.5);
    const wid = clamp(unit(a, 'width', 0.5), 0, 1);
    const pointy = unit(a, 'pointy', 0.2);
    const hr = 0.24;
    const open = mo.bloom! >= 0 && mo.bloom! < 1 ? 0.15 + 0.85 * (1 - Math.pow(1 - mo.bloom!, 2)) : 1;
    const spin = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
    const a0 = deg(numOf(a, 'tilt', 0)) - Math.PI / 2 + spin;
    const pw = Math.min((2 * Math.PI * hr * 1.6) / n, 0.9) * (0.45 + 0.75 * wid);
    const petals: MultiPolygon[] = [];
    for (let i = 0; i < n; i++) {
      const t = a0 + (2 * Math.PI * i) / n;
      const L = len * open;
      const base = { x: Math.cos(t) * hr * 0.5, y: Math.sin(t) * hr * 0.5 };
      const tip = { x: Math.cos(t) * (hr * 0.5 + L), y: Math.sin(t) * (hr * 0.5 + L) };
      // rond : une ellipse ; pointu : une feuille
      petals.push(pointy > 0.5 ? blade(base, tip, pw * (0.8 + 0.4 * (1 - pointy))) : oval((base.x + tip.x) / 2, (base.y + tip.y) / 2, L / 2, (pw / 2) * (1 - 0.3 * pointy), t, 28));
    }
    let body = uni(petals);
    if (numOf(a, 'heart', 1) > 0) body = uni([minus(body, oval(0, 0, hr + 0.04, hr + 0.04, 0, 48)), oval(0, 0, hr, hr, 0, 48)]);
    else body = uni([body, oval(0, 0, hr, hr, 0, 48)]);
    if (numOf(a, 'stem', 0) > 0) {
      const R = hr * 0.5 + len;
      body = uni([body, stem([{ x: 0, y: hr }, { x: 0.05, y: R + 1 }, { x: 0, y: R + 1.9 }], () => 0.07), blade({ x: 0.03, y: R + 1.2 }, { x: 0.55, y: R + 0.85 }, 0.22, -0.1), blade({ x: 0.01, y: R + 1.5 }, { x: -0.5, y: R + 1.2 }, 0.2, 0.1)]);
    }
    return body;
  },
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

const sunSpec = (): Spec => ({
  kind: 'sun',
  name: 'Soleil',
  hint: 'rayons lus dans le contour ; longueur, style des rayons et anneau se règlent ensuite',
  size: 0.4,
  params: [
    { key: 'rays', name: 'Rayons', title: 'Nombre de rayons', type: 'steps', min: 6, max: 24, def: 12, reshape: true },
    range('length', 'Longueur', 'Rayons courts ou longs', 0.5),
    { key: 'style', name: 'Style', title: 'Rayons pointus, ronds ou en flammes', type: 'steps', min: 0, max: 2, def: 0, reshape: true },
    { key: 'gap', name: 'Anneau', title: 'Un fin jour entre le disque et les rayons', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'classic', name: 'Classique', set: { rays: 12, length: 0.5, style: 0, gap: 1 } },
    { id: 'soft', name: 'Doux', set: { rays: 10, length: 0.4, style: 1, gap: 1 } },
    { id: 'flame', name: 'Flammes', set: { rays: 16, length: 0.6, style: 2, gap: 0 } },
  ],
  moves: [
    { id: 'spin', name: 'Tourne', note: 'les rayons tournent', loop: true, cycle: 4, start: false },
    { id: 'shine', name: 'Rayonne', note: 'les rayons s’allongent et reviennent', loop: true, cycle: 1, start: false },
  ],
  probes: [0, 0.5],
  geom: (a, mo) => {
    const n = clamp(Math.round(numOf(a, 'rays', 12)), 6, 24);
    let len = 0.3 + 0.6 * unit(a, 'length', 0.5);
    if (mo.shine! >= 0) len *= 0.8 + 0.2 * Math.cos(2 * Math.PI * mo.shine!);
    const style = clamp(Math.round(numOf(a, 'style', 0)), 0, 2);
    const gap = numOf(a, 'gap', 1) > 0;
    const R = 0.6;
    const r0 = gap ? R + 0.07 : R - 0.05;
    const spin = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
    const a0 = deg(numOf(a, 'tilt', 0)) - Math.PI / 2 + spin;
    const half = (Math.PI / n) * 0.55;
    const rays: MultiPolygon[] = [];
    for (let i = 0; i < n; i++) {
      const t = a0 + (2 * Math.PI * i) / n;
      const P = (ang: number, r: number) => ({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
      if (style === 0) rays.push([ring([P(t - half, r0), P(t, r0 + len), P(t + half, r0)])]);
      else if (style === 1) rays.push(capsule(P(t, r0 + 0.06), P(t, r0 + len), 2 * r0 * Math.sin(half) * 0.8));
      else {
        // flamme : un pétale pointu courbé
        rays.push(blade(P(t, r0 - 0.02), P(t + 0.12, r0 + len), 2 * r0 * Math.sin(half) * 1.1, 0.18));
      }
    }
    const ringOut = oval(0, 0, r0, r0, 0, 72);
    const sun = gap ? uni([minus(uni(rays), ringOut), oval(0, 0, R, R, 0, 72)]) : uni([...rays, oval(0, 0, R, R, 0, 72)]);
    return sun;
  },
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
  hint: 'pétales lus dans le contour ; ouverture, pointe, jours et feuilles couchées se règlent ensuite',
  size: 0.45,
  params: [
    { key: 'petals', name: 'Pétales', title: 'Nombre de pétales (impair : un pétale au milieu)', type: 'steps', min: 3, max: 9, def: 5, reshape: true },
    range('open', 'Ouverture', 'Fleur fermée ou grande ouverte', 0.55),
    range('pointy', 'Pointe', 'Pétales ronds ou pointus', 0.6),
    { key: 'gaps', name: 'Jours', title: 'Un fin jour entre les pétales', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    { key: 'leaves', name: 'Feuilles', title: 'Deux feuilles couchées à la base', type: 'check', on: 1, off: 0, def: 1, reshape: true },
  ],
  presets: [
    { id: 'lotus', name: 'Lotus', set: { petals: 5, open: 0.55, pointy: 0.6, gaps: 1, leaves: 1 } },
    { id: 'bud', name: 'Bouton', set: { petals: 3, open: 0.2, pointy: 0.8, gaps: 1, leaves: 0 } },
    { id: 'wide', name: 'Épanoui', set: { petals: 7, open: 0.9, pointy: 0.4, gaps: 1, leaves: 1 } },
  ],
  moves: [
    { id: 'bloom', name: 'Éclosion', note: 'les pétales s’ouvrent et se referment', loop: true, cycle: 3, start: false },
    { id: 'float', name: 'Flotte', note: 'la fleur se balance sur l’eau', loop: true, cycle: 2, start: false },
  ],
  probes: [0, 0.25, 0.5, 0.75],
  geom: (a, mo) => {
    const n = clamp(Math.round(numOf(a, 'petals', 5)), 3, 9);
    let open = unit(a, 'open', 0.55);
    if (mo.bloom! >= 0) open = clamp01(open * (0.6 + 0.4 * Math.cos(2 * Math.PI * mo.bloom!)));
    const pointy = unit(a, 'pointy', 0.6);
    const B = { x: 0, y: 0 };
    const spread = 0.35 + 1.15 * open;
    // pétales du fond vers l'avant : les plus inclinés d'abord (derrière), le pétale du milieu devant
    const order = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -1 + (2 * i) / (n - 1))).sort((x, y) => Math.abs(y) - Math.abs(x));
    let body: MultiPolygon = [];
    const gaps = numOf(a, 'gaps', 1) > 0;
    for (const u of order) {
      const ang = u * spread;
      const L = 1.4 * (1 - 0.3 * Math.abs(u));
      const w = 0.32 * (1 - 0.1 * Math.abs(u));
      const petal: MultiPolygon = [ring(lotusPetal(B, L, w, ang, pointy))];
      if (gaps && body.length) {
        // le pétale de devant, entouré d'un fin jour, recouvre ceux de derrière
        const halo: MultiPolygon = [ring(lotusPetal({ x: B.x, y: B.y + 0.05 }, L + 0.08, w + 0.05, ang, pointy))];
        body = uni([minus(body, halo), petal]);
      } else body = uni([body, petal]);
    }
    if (numOf(a, 'leaves', 1) > 0) {
      const lv = [blade({ x: -0.05, y: 0.06 }, { x: -1.25, y: -0.05 }, 0.3, 0.06), blade({ x: 0.05, y: 0.06 }, { x: 1.25, y: -0.05 }, 0.3, -0.06)];
      body = gaps ? uni([minus(uni(lv), oval(0, -0.4, 0.62, 0.5, 0, 40)), body]) : uni([...lv, body]);
    }
    if (mo.float! >= 0) body = rot(body, 0.06 * Math.sin(2 * Math.PI * mo.float!), { x: 0, y: 0.1 });
    return body;
  },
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
export const flower = make(flowerSpec());
export const sun = make(sunSpec());
export const lotus = make(lotusSpec());
