import type { MultiPolygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Guide, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';
import { clamp01, fbm, frameOfGeom, hash01, heightRing, listOf, listText, NONE, ring, rings, vnoise } from './skyline-kit';

/*
 * Forêt lointaine : une lisière de cimes vue de loin. Chaque arbre est une cime (conifère en flèche, feuillu en dôme) ;
 * la lisière est la plus haute des cimes en chaque point, sous une enveloppe (des collines, ou le trait dessiné) qui
 * règle la hauteur des arbres. Derrière, des rangs plus lointains, plus hauts sur la page et plus petits.
 * Deux pièces solidaires : la lisière (devant) et les rangs du fond.
 * Unité : la lisière mesure 10 de long ; y vers le bas, le pied des cimes à y = 0.
 */

type Kind = 'fir' | 'leafy' | 'mixed';
interface Morph {
  trees: Kind;
  density: number;
  height: number;
  vary: number;
  relief: number;
  rows: number;
  clear: number;
  rough: number;
  depth: number;
  seed: number;
  /** Enveloppe lue dans un tracé : par point, sa place et la hauteur des cimes (unités) ; vide = des collines tirées de la graine. */
  crest: string;
  deep: number;
  span: number;
}

const DEF = { density: 0.45, height: 0.4, vary: 0.45, relief: 0.35, rows: 2, clear: 0.1, rough: 0.4, depth: 0.1, seed: 1 } as const;

function morphOf(a: Anim): Morph {
  const u = (k: keyof typeof DEF) => clamp01(numOf(a, k, DEF[k]));
  return {
    trees: a.trees === 'fir' || a.trees === 'leafy' ? a.trees : 'mixed',
    density: u('density'),
    height: u('height'),
    vary: u('vary'),
    relief: u('relief'),
    rows: Math.max(1, Math.min(4, Math.round(numOf(a, 'rows', DEF.rows)))),
    clear: u('clear'),
    rough: u('rough'),
    depth: u('depth'),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    crest: typeof a.crest === 'string' ? a.crest : '',
    deep: Math.max(0, numOf(a, 'deep', 0)),
    span: Math.max(0, numOf(a, 'span', 0)),
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');
const treeH = (height: number) => 0.4 + 2 * height;
const perUnit = (density: number) => 0.5 + 3.5 * density;

/** Points de l'enveloppe : ceux du tracé, sinon des collines tirées de la graine (huit points). */
function envPoints(m: Morph): { pts: number[][]; W: number; traced: boolean } {
  const cr = listOf(m.crest, 2);
  const k = treeH(m.height) / treeH(DEF.height);
  if (cr.length >= 2) return { pts: cr.map(([x, h]) => [x!, h! * k]), W: m.span || Math.max(...cr.map((c) => c[0]!)), traced: true };
  const W = m.span || 10;
  const H = treeH(m.height);
  const pts = Array.from({ length: 9 }, (_, i) => {
    const x = (W * i) / 8;
    // des collines : la lisière monte et descend, les bouts restent un peu plus bas
    const hill = m.relief * 0.9 * fbm(x * 0.22 + 3, m.seed + 50);
    const edge = 1 - 0.25 * m.relief * (1 - Math.sin((Math.PI * i) / 8));
    return [x, H * Math.max(0.25, (1 + hill) * edge)];
  });
  return { pts, W, traced: false };
}
/** Hauteur de l'enveloppe en x : interpolée en douceur entre ses points. */
function envAt(pts: number[][], x: number): number {
  if (x <= pts[0]![0]!) return pts[0]![1]!;
  for (let i = 1; i < pts.length; i++) {
    const [x0, h0] = pts[i - 1]!;
    const [x1, h1] = pts[i]!;
    if (x <= x1!) {
      const t = (x - x0!) / Math.max(1e-9, x1! - x0!);
      const s = t * t * (3 - 2 * t);
      return h0! + (h1! - h0!) * s;
    }
  }
  return pts[pts.length - 1]![1]!;
}

interface Tree {
  x: number;
  w: number;
  h: number;
  fir: boolean;
}

/** Les arbres d'un rang : espacés selon la densité, chacun sous l'enveloppe ; les clairières en retirent. */
function treesOf(m: Morph, env: number[][], W: number, row: number): Tree[] {
  const step = 1 / (perUnit(m.density) * (1 + 0.35 * row));
  const shrink = Math.pow(0.75, row);
  const out: Tree[] = [];
  let i = 0;
  for (let x = step * 0.5; x < W; x += step * (0.75 + 0.5 * hash01(i * 3 + row * 977, m.seed))) {
    i++;
    const s = m.seed + row * 101;
    const xi = x + step * 0.3 * (hash01(i, s + 1) - 0.5);
    // clairières : des trouées dans la lisière, lues dans un bruit lent (elles ont une largeur)
    if (m.clear > 0.01 && vnoise(xi * 0.6, s + 7) > 1 - 1.6 * m.clear) continue;
    const fir = m.trees === 'fir' || (m.trees === 'mixed' && hash01(i, s + 2) < 0.5);
    const h = envAt(env, xi) * shrink * Math.max(0.35, 1 + m.vary * 0.6 * (hash01(i, s + 3) - 0.5)) * (fir ? 1 : 0.85);
    const w = step * (fir ? 1.5 : 1.9) * (1 + 0.5 * m.vary * (hash01(i, s + 4) - 0.5));
    out.push({ x: xi, w, h, fir });
  }
  return out;
}

/** Profil d'une cime en u (−1 à 1 sur sa largeur) : flèche étagée pour un conifère, dôme bosselé pour un feuillu. */
function crown(t: Tree, u: number, rough: number, seed: number, id: number): number {
  const a = Math.abs(u);
  if (a >= 1) return 0;
  if (t.fir) {
    // flèche : les étages de branches font des dents le long des flancs
    const tiers = 4 + Math.round(2 * hash01(id, seed + 9));
    const saw = (a * tiers) % 1;
    return t.h * Math.max(0, 1 - a - rough * 0.12 * saw * (1 - a));
  }
  const dome = Math.pow(1 - a * a, 0.45);
  return t.h * dome * (1 + rough * 0.12 * vnoise(u * 3.5 + id * 1.7, seed + 11));
}

interface Motion {
  rise: number;
  /** Vent : l'avancée de la boucle (−1 : pas de vent). */
  wind: number;
}
const REST: Motion = { rise: 1, wind: -1 };

interface Built {
  front: MultiPolygon;
  back: MultiPolygon;
  W: number;
  D: number;
}

function rowField(m: Morph, env: number[][], W: number, row: number, mo: Motion): (x: number) => number {
  const ts = treesOf(m, env, W, row).sort((p, q) => p.x - q.x);
  const lift = row * 0.22 * treeH(m.height);
  // sous les cimes et dans les clairières : des broussailles basses, la lisière ne tombe jamais jusqu'au sol
  const brush = (x: number) => (0.1 + 0.05 * vnoise(x * 2.3, m.seed + row * 5)) * treeH(m.height) * Math.pow(0.82, row);
  const k = mo.rise;
  const sway = (t: Tree, i: number) => (mo.wind < 0 ? 0 : 0.06 * t.h * Math.sin(2 * Math.PI * (mo.wind + 0.13 * i)));
  const maxW = Math.max(0.01, ...ts.map((t) => t.w));
  return (x) => {
    let h = 0;
    // cimes voisines seulement (rangées par place)
    let lo = 0;
    let hi = ts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ts[mid]!.x < x - maxW) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < ts.length && ts[i]!.x <= x + maxW; i++) {
      const t = ts[i]!;
      const u = (x - t.x - sway(t, i)) / (t.w / 2);
      h = Math.max(h, crown(t, u, m.rough, m.seed + row * 13, i));
    }
    return (lift + Math.max(h, brush(x))) * k;
  };
}

function build(m: Morph, mo: Motion): Built {
  const { pts: env, W } = envPoints(m);
  const D = m.deep > 0 ? m.deep : 0.05 + 0.5 * m.depth;
  const N = Math.max(300, Math.min(3000, Math.ceil(W * 160)));
  const front: MultiPolygon = [ring(heightRing(rowField(m, env, W, 0, mo), W, D, N))];
  let back: MultiPolygon = NONE;
  if (m.rows > 1) {
    const fields = Array.from({ length: m.rows - 1 }, (_, r) => rowField(m, env, W, r + 1, mo));
    back = [ring(heightRing((x) => Math.max(...fields.map((f) => f(x))), W, D, N))];
  }
  return { front, back, W, D };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.rise}|${mo.wind}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

const frames = new Map<string, { y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    const b = built(m, REST);
    // un peu de marge en haut : le vent penche les cimes sans sortir du cadre
    f = frameOfGeom([b.front, b.back], b.W, b.D);
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const q = (x: number, n: number) => Math.round(x * n) / n;
function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const t = has('rise') ? q(clamp01(g('rise')), 30) : 1;
  return { rise: 1 - Math.pow(1 - t, 3), wind: has('wind') ? q(frac(g('wind')), 24) : -1 };
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = morphOf(a);
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`forest|${part}|${keyOf(m)}|${mo.rise}|${mo.wind}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'back' ? b.back : b.front;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: p.x / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0004, 40, false);
  });
}

const shape = (key: keyof typeof DEF, name: string, title: string): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def: DEF[key], reshape: true });

const PRESETS: Preset[] = [
  { id: 'taiga', name: 'Taïga', set: { trees: 'fir', density: 0.55, height: 0.45, vary: 0.5, relief: 0.3, rows: 3, clear: 0.05, rough: 0.5 } },
  { id: 'woods', name: 'Bois', set: { trees: 'leafy', density: 0.35, height: 0.35, vary: 0.4, relief: 0.25, rows: 2, clear: 0.1, rough: 0.5 } },
  { id: 'mixed', name: 'Forêt mêlée', set: { trees: 'mixed', density: 0.45, height: 0.4, vary: 0.45, relief: 0.35, rows: 2, clear: 0.1, rough: 0.4 } },
  { id: 'hills', name: 'Collines boisées', set: { trees: 'leafy', density: 0.6, height: 0.25, vary: 0.3, relief: 0.9, rows: 3, clear: 0.05, rough: 0.3 } },
  { id: 'edge', name: 'Lisière', set: { trees: 'mixed', density: 0.3, height: 0.55, vary: 0.7, relief: 0.1, rows: 1, clear: 0.3, rough: 0.55 } },
  { id: 'misty', name: 'Brume', set: { trees: 'fir', density: 0.75, height: 0.3, vary: 0.35, relief: 0.5, rows: 4, clear: 0, rough: 0.25 } },
];

/**
 * Forêt tirée d'un tracé : le trait est la lisière. Ses bosses comptent les arbres (la densité), leur vivacité choisit
 * les essences (pointes : conifères, dômes : feuillus) ; l'enveloppe passe par le haut du trait, le pied des cimes un peu sous
 * ses creux, et le sol descend jusqu'au bas de la zone.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const Wp = Math.max(1e-6, ext.x1 - ext.x0);
  const U = Wp / 10;
  const bumps = g.bumps;
  const amp = bumps.length ? bumps.reduce((s, b) => s + Math.max(0, g.base - b.yc), 0) / bumps.length : 0.1 * (g.bounds.y1 - g.bounds.y0);
  const base = g.base + 1.1 * amp;
  // enveloppe : le plus haut du trait par tranche (le haut des cimes)
  const n = Math.max(4, Math.min(14, Math.round(Math.max(bumps.length, g.crests) / 2) + 3));
  const env = Array.from({ length: n + 1 }, (_, i) => {
    const x = ext.x0 + (Wp * i) / n;
    const half = Wp / n / 1.5;
    const ys = g.pts.filter((p) => Math.abs(p.x - x) <= half).map((p) => p.y);
    const top = ys.length ? Math.min(...ys) : g.base;
    return [(x - ext.x0) / U, Math.max(0.1, (base - top) / U)];
  });
  const set: Partial<Anim> = { crest: listText(env), span: 10, deep: Math.max(0.05, (ext.y1 - base) / U) };
  // les cimes se chevauchent : il y a un peu plus d'arbres que de bosses visibles
  const count = Math.max(bumps.length, g.crests);
  if (count >= 4) set.density = Math.round(clamp01(((1.4 * count) / 10 - 0.5) / 3.5) * 100) / 100;
  set.trees = g.peaky >= 0.55 ? 'fir' : g.peaky <= 0.35 ? 'leafy' : 'mixed';
  set.vary = 0.3;
  const f = frameOf(morphOf({ ...a, ...set }));
  return { set, box: { x: ext.x0, y: base + f.y0 * U, w: f.w * U, h: f.h * U } };
}

/** L'enveloppe de la lisière, en chemin : tirer un point monte ou baisse les cimes autour de lui. */
const guide: Guide = {
  points: (a) => {
    const m = morphOf(a);
    const f = frameOf(m);
    return envPoints(m).pts.map(([x, h]) => ({ x: x! / f.w, y: (-h! - f.y0) / f.h }));
  },
  set: (a, pts) => {
    const m = morphOf(a);
    const f = frameOf(m);
    const { W } = envPoints(m);
    const k = treeH(m.height) / treeH(DEF.height);
    const rows = pts.map((p) => [Math.max(0, Math.min(W, p.x * f.w)), Math.max(0.05, -(f.y0 + p.y * f.h)) / k]).sort((p, q) => p[0]! - q[0]!);
    return { crest: listText(rows), span: W };
  },
  units: (a) => {
    const f = frameOf(morphOf(a));
    return { w: f.w, h: f.h };
  },
  anchor: (a) => {
    const f = frameOf(morphOf(a));
    return { x: 0, y: -f.y0 / f.h };
  },
};

export const forest: Generator = {
  guide,
  kind: 'forest',
  name: 'Forêt lointaine',
  cycle: 2,
  cycleName: 'Vent',
  cycleWhat: 'Les cimes se balancent',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    {
      key: 'trees',
      name: 'Essences',
      title: 'Conifères en flèche, feuillus en dôme, ou les deux mêlés',
      type: 'choice',
      def: 'mixed',
      options: [
        { id: 'fir', name: 'Conifères' },
        { id: 'leafy', name: 'Feuillus' },
        { id: 'mixed', name: 'Mêlés' },
      ],
    },
    shape('density', 'Densité', 'Nombre d’arbres sur la longueur de la lisière'),
    shape('height', 'Hauteur', 'Hauteur des arbres'),
    shape('vary', 'Variation', 'Écarts de taille d’un arbre à l’autre'),
    shape('relief', 'Relief', 'Collines sous la forêt (sans effet sur une lisière tracée)'),
    { key: 'rows', name: 'Rangs', title: 'Rangs d’arbres : la lisière, et les rangs plus lointains derrière (pièce « Fond »)', type: 'steps', min: 1, max: 4, def: DEF.rows, reshape: true },
    shape('clear', 'Clairières', 'Trouées dans la lisière'),
    shape('rough', 'Feuillage', 'Cimes lisses, ou découpées de branches et de touffes'),
    shape('depth', 'Sol', 'Épaisseur du sol sous les arbres'),
    { key: 'seed', name: 'Graine', title: 'Autre tirage des arbres, des collines et des clairières', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
  ],
  gestures: () => [
    { id: 'rise', name: 'Pousse', note: 'les arbres sortent de terre', len: 0.5, start: false },
    { id: 'wind', name: 'Vent', note: 'les cimes se balancent', loop: true, cycle: 2, start: false },
  ],
  parts: [
    { id: 'back', name: 'Fond', tint: 1 },
    { id: 'front', name: 'Lisière', tint: 0 },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert, couché, fait de beaucoup de petites bosses (des cimes) ; la forêt va jusqu'à la marge basse
  gesture: { input: 'open', extent: 'down', rules: ['horizontal', 'bushy'] },
  fromGesture,
  hint: 'essences, densité, hauteur, rangs, clairières et feuillage se règlent ensuite ; superposez plusieurs forêts pour la profondeur',
  size: 0.8,
};

/** Cadre droit (unités) : largeur, haut, bas du sol ; le pied à y = 0 (forme posée sur un chemin, along.ts). */
export function lineOf(a: Anim) {
  const f = frameOf(morphOf(a));
  return { w: f.w, y0: f.y0, D: f.h + f.y0 };
}
