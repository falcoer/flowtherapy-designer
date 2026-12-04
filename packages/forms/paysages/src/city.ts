import type { MultiPolygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Guide, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';
import { clamp01, frameOfGeom, hash01, listOf, listText, NONE, rect, ring, rings, rng, skyline, type Column } from './skyline-kit';

/*
 * Ville : une ligne de toits posée sur une bande de sol. Chaque immeuble est une colonne (largeur, hauteur) qui peut porter
 * un pignon, un dôme sur son tambour, une flèche, des gradins (art déco) ou une antenne ; le contour est la plus haute des
 * colonnes en chaque point, les murs restent d'aplomb. Deux pièces solidaires : les immeubles et les fenêtres éclairées.
 * Unité : un immeuble moyen mesure 1 de large ; y vers le bas, le pied des immeubles à y = 0.
 */

interface Morph {
  count: number;
  height: number;
  vary: number;
  widths: number;
  gap: number;
  roofs: number;
  tiers: number;
  spires: number;
  windows: number;
  winSize: number;
  depth: number;
  seed: number;
  /** Immeubles lus dans un tracé : bord gauche, bord droit, hauteur (unités) ; vide = tirés de la graine. */
  crest: string;
  deep: number;
  span: number;
}

const DEF = { count: 9, height: 0.5, vary: 0.6, widths: 0.4, gap: 0, roofs: 0.3, tiers: 0.25, spires: 0.3, windows: 0.5, winSize: 0.4, depth: 0.12, seed: 1 } as const;
const unit = (a: Anim, k: keyof typeof DEF) => clamp01(numOf(a, k, DEF[k]));

function morphOf(a: Anim): Morph {
  return {
    count: Math.max(1, Math.min(30, Math.round(numOf(a, 'count', DEF.count)))),
    height: unit(a, 'height'),
    vary: unit(a, 'vary'),
    widths: unit(a, 'widths'),
    gap: unit(a, 'gap'),
    roofs: unit(a, 'roofs'),
    tiers: unit(a, 'tiers'),
    spires: unit(a, 'spires'),
    windows: unit(a, 'windows'),
    winSize: unit(a, 'winSize'),
    depth: unit(a, 'depth'),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    crest: typeof a.crest === 'string' ? a.crest : '',
    deep: Math.max(0, numOf(a, 'deep', 0)),
    span: Math.max(0, numOf(a, 'span', 0)),
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');
const H0 = (height: number) => 0.6 + 4 * height;

interface Building {
  x0: number;
  x1: number;
  h: number;
}

/** Les immeubles : lus dans le tracé (tant que leur nombre est celui du réglage), sinon tirés de la graine ; et la largeur de la ville. */
function buildingsOf(m: Morph, raw = false): { bs: Building[]; W: number } {
  const cr = listOf(m.crest, 3);
  if (cr.length && cr.length === m.count) {
    const k = H0(m.height) / H0(DEF.height);
    const W = m.span || Math.max(...cr.map((c) => c[1]!));
    // les rues se creusent entre les immeubles du tracé : chacun cède la moitié de la rue de chaque côté (sa place et sa hauteur restent)
    const street = m.gap > 0.01 && !raw ? 0.1 + 0.6 * m.gap : 0;
    const bs = cr.map(([x0, x1, h], i) => {
      const w = x1! - x0!;
      const cut = Math.min(street / 2, Math.max(0, (w - 0.2) / 2));
      return { x0: x0! + (i > 0 ? cut : 0), x1: x1! - (i < cr.length - 1 ? cut : 0), h: h! * k };
    });
    return { bs, W };
  }
  const r = rng(m.seed);
  const H = H0(m.height);
  const bs: Building[] = [];
  let c = 0;
  for (let i = 0; i < m.count; i++) {
    const w = Math.max(0.35, 1 + m.widths * 1.3 * (r() - 0.5));
    const h = H * Math.max(0.18, 1 + m.vary * 1.5 * (r() - 0.5));
    bs.push({ x0: c, x1: c + w, h });
    c += w + (i < m.count - 1 && m.gap > 0.01 ? (0.1 + m.gap * 0.8) * (0.5 + r()) : 0);
  }
  const sx = m.span ? m.span / c : 1;
  for (const b of bs) [b.x0, b.x1] = [b.x0 * sx, b.x1 * sx];
  // (lu pour être réécrit en tracé : les immeubles se touchent, les rues se creuseront de nouveau à la lecture)
  if (raw)
    for (let i = 1; i < bs.length; i++) {
      const mid = (bs[i - 1]!.x1 + bs[i]!.x0) / 2;
      [bs[i - 1]!.x1, bs[i]!.x0] = [mid, mid];
    }
  return { bs, W: m.span || c };
}

type Roof = 'flat' | 'gable' | 'dome' | 'spire' | 'tiers';
/** Le toit d'un immeuble et son antenne, tirés de sa place et de la graine (le même immeuble garde son toit quand on règle autre chose). */
function dressOf(m: Morph, i: number, b: Building): { roof: Roof; antenna: number } {
  const w = b.x1 - b.x0;
  const a = hash01(i * 7 + 1, m.seed);
  const t = hash01(i * 7 + 2, m.seed);
  let roof: Roof = 'flat';
  if (a < m.roofs) roof = t < 0.45 ? 'gable' : t < 0.75 && w > 0.55 ? 'dome' : 'spire';
  else if (hash01(i * 7 + 4, m.seed) < m.tiers && b.h > 0.6) roof = 'tiers';
  const antenna = roof !== 'spire' && hash01(i * 7 + 3, m.seed) < m.spires ? 0.3 + 0.7 * hash01(i * 7 + 5, m.seed) : 0;
  return { roof, antenna };
}

/** Colonnes d'un immeuble (le corps, puis ce qui le coiffe), à une avancée `f` de sa construction (0 : au sol, 1 : debout). */
function columnsOf(m: Morph, i: number, b: Building, f: number): Column[] {
  const w = b.x1 - b.x0;
  const h = b.h * f;
  const cx = (b.x0 + b.x1) / 2;
  const out: Column[] = [{ x0: b.x0, x1: b.x1, h }];
  const { roof, antenna } = dressOf(m, i, b);
  let top = h;
  let topW = w;
  if (roof === 'gable') {
    const rh = Math.min(0.45 * w, 0.6 * b.h) * f;
    out[0]!.top = (u) => rh * (1 - Math.abs(2 * u - 1));
    top = h + rh;
    topW = 0.1;
  } else if (roof === 'dome') {
    const dw = 0.62 * w;
    const drum = 0.1 * w * f;
    const r = (dw / 2) * f;
    out.push({ x0: cx - dw / 2, x1: cx + dw / 2, h: h + drum, top: (u) => r * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)), curved: true });
    top = h + drum + r;
    topW = 0.1;
  } else if (roof === 'spire') {
    const sw = Math.max(0.08, 0.24 * w);
    const sh = Math.min((0.9 + 0.8 * hash01(i * 7 + 6, m.seed)) * w, 1.2 * b.h + 0.3) * f;
    out.push({ x0: cx - sw / 2, x1: cx + sw / 2, h: h + 0.08 * w * f, top: (u) => sh * (1 - Math.abs(2 * u - 1)) });
    top = h + sh;
    topW = 0.05;
  } else if (roof === 'tiers') {
    // gradins : deux étages en retrait, centrés
    const t1 = 0.12 * b.h * f;
    const t2 = 0.1 * b.h * f;
    out.push({ x0: cx - 0.34 * w, x1: cx + 0.34 * w, h: h + t1 });
    out.push({ x0: cx - 0.18 * w, x1: cx + 0.18 * w, h: h + t1 + t2 });
    top = h + t1 + t2;
    topW = 0.36 * w;
  }
  if (antenna) {
    const aw = Math.max(0.025, 0.035 * w);
    const ax = cx + (hash01(i * 7 + 8, m.seed) - 0.5) * Math.max(0, topW - 2 * aw);
    out.push({ x0: ax - aw / 2, x1: ax + aw / 2, h: top + antenna * (0.25 + 0.35 * b.h) * f });
  }
  return out;
}

interface Motion {
  rise: number;
  /** Lumières qui changent : le pas de leur boucle (−1 : fixes). */
  blink: number;
}
const REST: Motion = { rise: 1, blink: -1 };

interface Built {
  body: MultiPolygon;
  windows: MultiPolygon;
  W: number;
  D: number;
}

const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

function build(m: Morph, mo: Motion): Built {
  const { bs, W } = buildingsOf(m);
  const D = m.deep > 0 ? m.deep : 0.05 + 0.5 * m.depth;
  const n = bs.length;
  // construction : les immeubles montent l'un après l'autre, de gauche à droite
  const grow = (i: number) => (mo.rise >= 1 ? 1 : easeOut((mo.rise - (0.5 * i) / Math.max(1, n)) / 0.5));
  const cols = bs.flatMap((b, i) => columnsOf(m, i, b, grow(i)));
  const body: MultiPolygon = [ring(skyline(cols, W, D, 24))];

  // fenêtres : une grille par immeuble, sous son toit ; une part éclairée, tirée fenêtre par fenêtre
  let windows: MultiPolygon = NONE;
  if (m.windows > 0.01) {
    let floor = 0.14 + 0.22 * m.winSize;
    const estimate = bs.reduce((s, b) => s + ((b.x1 - b.x0) / (floor * 0.85)) * (b.h / floor), 0);
    if (estimate > 2500) floor *= Math.sqrt(estimate / 2500);
    const pitch = floor * 0.85;
    const out: MultiPolygon = [];
    bs.forEach((b, i) => {
      const w = b.x1 - b.x0;
      const h = b.h * grow(i);
      const margin = Math.max(0.06, 0.12 * w);
      const cols = Math.floor((w - 2 * margin + 0.5 * pitch) / pitch);
      const rows = Math.floor((h - 0.18 - 0.1) / floor);
      if (cols < 1 || rows < 1) return;
      const x0 = b.x0 + (w - (cols - 1) * pitch) / 2;
      const ww = pitch * 0.48;
      const wh = floor * 0.52;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const id = i * 4096 + r * 64 + c;
          let lit = hash01(id, m.seed + 77) < m.windows;
          if (mo.blink >= 0 && hash01(id * 31 + mo.blink, m.seed + 5) < 0.12) lit = !lit;
          if (!lit) continue;
          const x = x0 + c * pitch;
          const y = -0.18 - r * floor;
          out.push(rect(x - ww / 2, y - wh, x + ww / 2, y));
        }
    });
    windows = out;
  }
  return { body, windows, W, D };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.rise}|${mo.blink}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre : la largeur de la ville, du plus haut toit (au repos) au bas du sol. Il ne bouge pas pendant les gestes. */
const frames = new Map<string, { y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    const b = built(m, REST);
    f = frameOfGeom([b.body], b.W, b.D);
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const q = (x: number, n: number) => Math.round(x * n) / n;
function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const rise = has('rise') ? q(clamp01(g('rise')), 30) : 1;
  const blink = has('lights') ? Math.floor(frac(g('lights')) * 8) : -1;
  return { rise, blink };
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = morphOf(a);
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`city|${part}|${keyOf(m)}|${mo.rise}|${mo.blink}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'windows' ? b.windows : b.body;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: p.x / f.w, y: (p.y - f.y0) / f.h })));
    // murs d'aplomb et toits en pente restent vifs ; seuls les dômes (finement échantillonnés) s'arrondissent
    return ringsToPath(rs, 0.0002, 8, false);
  });
}

const shape = (key: keyof typeof DEF, name: string, title: string): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def: DEF[key], reshape: true });

const PRESETS: Preset[] = [
  { id: 'metropolis', name: 'Métropole', set: { count: 12, height: 0.75, vary: 0.75, widths: 0.45, gap: 0, roofs: 0.12, tiers: 0.35, spires: 0.55, windows: 0.45, winSize: 0.3 } },
  { id: 'oldtown', name: 'Vieille ville', set: { count: 11, height: 0.15, vary: 0.35, widths: 0.5, gap: 0, roofs: 0.85, tiers: 0, spires: 0.05, windows: 0.3, winSize: 0.5 } },
  { id: 'deco', name: 'Art déco', set: { count: 7, height: 0.6, vary: 0.5, widths: 0.3, gap: 0.3, roofs: 0.15, tiers: 0.9, spires: 0.45, windows: 0.4, winSize: 0.35 } },
  { id: 'suburb', name: 'Banlieue', set: { count: 8, height: 0.08, vary: 0.3, widths: 0.8, gap: 0.4, roofs: 0.5, tiers: 0, spires: 0.1, windows: 0.35, winSize: 0.6 } },
  { id: 'night', name: 'Nuit', set: { count: 12, height: 0.6, vary: 0.7, widths: 0.4, gap: 0, roofs: 0.2, tiers: 0.3, spires: 0.4, windows: 0.75, winSize: 0.2 } },
  { id: 'silhouette', name: 'Silhouette', set: { count: 10, height: 0.55, vary: 0.65, widths: 0.4, gap: 0, roofs: 0.3, tiers: 0.3, spires: 0.35, windows: 0 } },
];

/**
 * Ville tirée d'un tracé : chaque palier du trait devient un toit (ses bords à mi-chemin des montées voisines), sa hauteur
 * au-dessus du point le plus bas du trait ; un trait sans marches est lu en colonnes. Le sol descend jusqu'au bas de la zone.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const Wp = Math.max(1e-6, ext.x1 - ext.x0);
  const Hp = Math.max(1e-6, g.bounds.y1 - g.bounds.y0);
  // paliers voisins à la même hauteur : un seul toit
  const flats = [...g.steps.flats].sort((p, q) => p.x0 - q.x0);
  const merged: typeof flats = [];
  for (const f of flats) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(f.y - last.y) < 0.05 * Hp && f.x0 - last.x1 < 0.03 * Wp) merged[merged.length - 1] = { x0: last.x0, x1: Math.max(last.x1, f.x1), y: (last.y + f.y) / 2 };
    else merged.push({ ...f });
  }
  let tops: Array<{ x0: number; x1: number; y: number }>;
  if (merged.length >= 2) {
    const bnd = [ext.x0, ...merged.slice(1).map((f, i) => (merged[i]!.x1 + f.x0) / 2), ext.x1];
    tops = merged.map((f, i) => ({ x0: bnd[i]!, x1: bnd[i + 1]!, y: f.y })).filter((t) => t.x1 - t.x0 > 0.005 * Wp);
  } else {
    // sans marches : des colonnes, chacune au plus haut du trait au-dessus d'elle
    const n = Math.max(4, Math.min(16, Math.round(Wp / Math.max(1e-6, 0.4 * Hp))));
    tops = Array.from({ length: n }, (_, i) => {
      const [x0, x1] = [ext.x0 + (Wp * i) / n, ext.x0 + (Wp * (i + 1)) / n];
      const ys = g.pts.filter((p) => p.x >= x0 && p.x <= x1).map((p) => p.y);
      return { x0, x1, y: ys.length ? Math.min(...ys) : g.base };
    });
  }
  // trente immeubles au plus : les deux voisins les plus étroits se réunissent (le plus haut toit l'emporte)
  while (tops.length > 30) {
    let k = 0;
    for (let i = 1; i < tops.length - 1; i++) if (tops[i + 1]!.x1 - tops[i]!.x0 < tops[k + 1]!.x1 - tops[k]!.x0) k = i;
    tops.splice(k, 2, { x0: tops[k]!.x0, x1: tops[k + 1]!.x1, y: Math.min(tops[k]!.y, tops[k + 1]!.y) });
  }
  const base = g.bounds.y1;
  const U = Wp / tops.length;
  const X = (x: number) => (x - ext.x0) / U;
  const crest = listText(tops.map((t) => [X(t.x0), X(t.x1), Math.max(0.05, (base - t.y) / U)]));
  // le tracé dessine les toits : ni pignons ni gradins ajoutés par-dessus
  const set: Partial<Anim> = { count: tops.length, crest, deep: Math.max(0.05, (ext.y1 - base) / U), span: Wp / U, roofs: 0, tiers: 0, spires: 0.15 };
  const f = frameOf(morphOf({ ...a, ...set }));
  return { set, box: { x: ext.x0, y: base + f.y0 * U, w: f.w * U, h: f.h * U } };
}

/** Toits glissables : le haut de chaque immeuble. Glisser un toit monte, baisse ou décale l'immeuble. */
const guide: Guide = {
  spots: true,
  points: (a) => {
    const m = morphOf(a);
    const f = frameOf(m);
    return buildingsOf(m).bs.map((b) => ({ x: (b.x0 + b.x1) / 2 / f.w, y: (-b.h - f.y0) / f.h }));
  },
  set: (a, pts) => {
    const m = morphOf(a);
    const f = frameOf(m);
    // le tracé gardé est celui des immeubles collés (les rues se creusent à la lecture) ; une poignée tirée le décale d'autant
    const shown = buildingsOf(m).bs;
    const { bs, W } = buildingsOf(m, true);
    const k = H0(m.height) / H0(DEF.height);
    const nb = bs.map((b) => ({ ...b, h: b.h / k }));
    nb.forEach((b, i) => {
      const p = pts[i];
      const s0 = shown[i]!;
      if (!p) return;
      const dx = p.x * f.w - (s0.x0 + s0.x1) / 2;
      const y = (-s0.h - f.y0) / f.h;
      if (Math.abs(dx) < 1e-6 && Math.abs(p.y - y) < 1e-6) return;
      const w = b.x1 - b.x0;
      b.h = Math.max(0.05, -(f.y0 + p.y * f.h)) / k;
      const lo = i > 0 ? nb[i - 1]!.x0 + 0.2 : 0;
      const hi = i < nb.length - 1 ? nb[i + 1]!.x1 - 0.2 : W;
      const x0 = Math.max(lo, Math.min(hi - w, b.x0 + dx));
      const x1 = x0 + w;
      if (i > 0 && Math.abs(nb[i - 1]!.x1 - b.x0) < 0.05) nb[i - 1]!.x1 = x0;
      if (i < nb.length - 1 && Math.abs(nb[i + 1]!.x0 - b.x1) < 0.05) nb[i + 1]!.x0 = x1;
      [b.x0, b.x1] = [x0, x1];
    });
    const crest = listText(nb.map((b) => [b.x0, b.x1, b.h]));
    return { crest, count: bs.length, span: W };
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

export const city: Generator = {
  guide,
  kind: 'city',
  name: 'Ville',
  cycle: 2,
  cycleName: 'Soirée',
  cycleWhat: 'Les fenêtres s’allument et s’éteignent',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    { key: 'count', name: 'Immeubles', title: 'Nombre d’immeubles (un autre nombre que celui du tracé tire une nouvelle ville)', type: 'steps', min: 1, max: 30, def: DEF.count, reshape: true },
    shape('height', 'Hauteur', 'Hauteur moyenne des immeubles'),
    shape('vary', 'Variation', 'Écarts de hauteur d’un immeuble à l’autre (sans effet sur ceux d’un tracé)'),
    shape('widths', 'Largeurs', 'Écarts de largeur d’un immeuble à l’autre (sans effet sur ceux d’un tracé)'),
    shape('gap', 'Rues', 'Écart entre les immeubles : collés, ou séparés par des rues'),
    shape('roofs', 'Toits', 'Part des immeubles coiffés d’un pignon, d’un dôme ou d’une flèche'),
    shape('tiers', 'Gradins', 'Part des tours à étages en retrait (art déco)'),
    shape('spires', 'Antennes', 'Part des toits qui portent une antenne'),
    { key: 'windows', name: 'Fenêtres', title: 'Part des fenêtres éclairées (pièce « Fenêtres »)', type: 'range', min: 0, max: 1, def: DEF.windows },
    { key: 'winSize', name: 'Étages', title: 'Taille des fenêtres et hauteur des étages', type: 'range', min: 0, max: 1, def: DEF.winSize },
    shape('depth', 'Sol', 'Épaisseur du sol sous les immeubles'),
    { key: 'seed', name: 'Graine', title: 'Autre tirage des immeubles, de leurs toits et de leurs fenêtres', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
  ],
  gestures: () => [
    { id: 'rise', name: 'Construction', note: 'les immeubles montent l’un après l’autre', len: 0.5, start: false },
    { id: 'lights', name: 'Lumières', note: 'des fenêtres s’allument, d’autres s’éteignent', loop: true, cycle: 2, start: false },
  ],
  parts: [
    { id: 'body', name: 'Immeubles', tint: 0 },
    { id: 'windows', name: 'Fenêtres', tint: 2 },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert, couché, en marches (des toits plats et des murs d'aplomb) ; les immeubles vont jusqu'à la marge basse
  gesture: { input: 'open', extent: 'down', rules: ['horizontal', 'stepped'] },
  fromGesture,
  hint: 'style, nombre et hauteur des immeubles, toits, antennes et fenêtres se règlent ensuite ; superposez plusieurs villes pour la profondeur',
  size: 0.8,
};

/** Cadre droit (unités) : largeur, haut, bas du sol ; le pied à y = 0 (forme posée sur un chemin, along.ts). */
export function lineOf(a: Anim) {
  const f = frameOf(morphOf(a));
  return { w: f.w, y0: f.y0, D: f.h + f.y0 };
}
