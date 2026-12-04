import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { polyline, scatterAlong } from '@ftd/shape-kit/scatter';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Guide, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Montagne paramétrique : une chaîne de sommets posée sur une bande de sol. Chaque sommet a un profil (des collines
 * rondes aux pics aux flancs creusés), un plateau possible (mesa, cratère), et la crête reçoit un bruit fractal
 * (arêtes, éboulis) proportionnel à la hauteur : le pied reste net. Les sommets se chevauchent : la crête est le plus haut
 * des profils, les cols naissent de leur rencontre.
 * Trois pièces solidaires : la roche, l'ombre (le flanc tourné vers l'ombre, sous une arête) et la neige (le haut de
 * chaque sommet, sa limite festonnée de coulées posées le long de la ligne de neige par la répartition commune).
 * Unité : un sommet moyen mesure 1 de large ; y vers le bas, le pied des sommets à y = 0.
 */

interface Morph {
  count: number;
  height: number;
  sharp: number;
  plateau: number;
  rough: number;
  snow: number;
  shade: number;
  depth: number;
  chaos: number;
  seed: number;
  mirror: number;
  /** Sommets lus dans un tracé : par sommet, pied gauche, pied droit, place du sommet (unités depuis le bord gauche) et hauteur ; vide = tirés de la graine. */
  crest: string;
  /** Épaisseur de sol sous les pieds (unités) imposée par le tracé : jusqu'à la marge basse ; 0 = réglage Sol. */
  deep: number;
  /** Largeur totale imposée par le tracé (unités) ; 0 = celle des sommets. */
  span: number;
}

const DEF = { count: 4, height: 0.65, sharp: 0.8, plateau: 0, rough: 0.45, snow: 0.45, shade: 0.5, depth: 0.2, chaos: 0.55, seed: 1 } as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));

function morphOf(a: Anim): Morph {
  return {
    count: Math.max(1, Math.min(12, Math.round(numOf(a, 'count', DEF.count)))),
    height: unit(a, 'height', DEF.height),
    sharp: unit(a, 'sharp', DEF.sharp),
    plateau: unit(a, 'plateau', DEF.plateau),
    rough: unit(a, 'rough', DEF.rough),
    snow: unit(a, 'snow', DEF.snow),
    shade: unit(a, 'shade', DEF.shade),
    depth: unit(a, 'depth', DEF.depth),
    chaos: unit(a, 'chaos', DEF.chaos),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    mirror: 0,
    crest: typeof a.crest === 'string' ? a.crest : '',
    deep: Math.max(0, numOf(a, 'deep', 0)),
    span: Math.max(0, numOf(a, 'span', 0)),
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');

/** Tirage pseudo-aléatoire reproductible (mulberry32). */
function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Bruit de valeurs sur une grille entière, lissé (−1..1). */
function hash(i: number, seed: number) {
  let h = Math.imul(i ^ Math.imul(seed, 0x27d4eb2d), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
function vnoise(x: number, seed: number) {
  const i = Math.floor(x);
  const u = x - i;
  const s = u * u * (3 - 2 * u);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
}
/** Bruit fractal : quatre octaves, de la grande arête au petit éboulis. */
const fbm = (x: number, seed: number) => (vnoise(x * 2.5, seed) + 0.5 * vnoise(x * 5, seed + 1) + 0.25 * vnoise(x * 10, seed + 2) + 0.125 * vnoise(x * 20, seed + 3)) / 1.875;

// --- outils de contour ---

const NONE: MultiPolygon = [];
const ring = (R: Pt[]): Polygon => [[...R.map((p) => [p.x, p.y] as [number, number]), [R[0]!.x, R[0]!.y]]];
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
const uni = (gs: MultiPolygon[]): MultiPolygon => {
  const ok = gs.filter((g) => g.length);
  if (!ok.length) return NONE;
  return safe(
    (k) => polygonClipping.union(snap(ok[0]!, k), ...ok.slice(1).map((g) => snap(g, k))),
    () => ok.flat(),
  );
};
const inter = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? safe((k) => polygonClipping.intersection(snap(a, k), snap(b, k)), () => NONE) : NONE);

// --- la chaîne ---

interface Peak {
  /** Pieds (gauche, droit), place du sommet, hauteur. */
  xa: number;
  xb: number;
  xp: number;
  H: number;
}

/** Les sommets : lus dans le tracé, sinon tirés de la graine ; et la largeur de la chaîne. */
function peaksOf(m: Morph): { peaks: Peak[]; W: number } {
  const OV = 0.35;
  const cr = m.crest
    ? m.crest
        .split(';')
        .map((s) => s.split(',').map(Number))
        .filter((v) => v.length === 4 && v.every(Number.isFinite))
    : [];
  // sommets du tracé : gardés tant que leur nombre est celui du réglage Sommets (un autre nombre, un style à un sommet,
  // et la chaîne est tirée de la graine sur la même largeur) ; la Hauteur les grandit ou les tasse depuis celle du tracé
  if (cr.length && cr.length === m.count) {
    const W = m.span || Math.max(...cr.map((c) => c[1]!));
    const k = (0.25 + 1.35 * m.height) / (0.25 + 1.35 * DEF.height);
    // les pieds restent dans la zone : la chaîne redescend au sol aux bords
    const peaks = cr.map(([x0, x1, xc, h]) => ({ xa: Math.max(0, x0! - OV * (xc! - x0!)), xb: Math.min(W, x1! + OV * (x1! - xc!)), xp: xc!, H: h! * k }));
    return { peaks, W };
  }
  const r = rng(m.seed);
  const H0 = 0.25 + 1.35 * m.height;
  const peaks: Peak[] = [];
  let c = 0;
  for (let i = 0; i < m.count; i++) {
    const L = Math.max(0.35, 1 + m.chaos * 0.7 * (r() - 0.5));
    const H = H0 * Math.max(0.25, 1 + m.chaos * 0.9 * (r() - 0.5));
    const pc = 0.5 + m.chaos * 0.45 * (r() - 0.5);
    const xp = c + pc * L;
    peaks.push({ xa: c - OV * L * pc * 2, xb: c + L + OV * L * (1 - pc) * 2, xp, H });
    c += L;
  }
  // la chaîne commence et finit au pied de ses sommets extrêmes ; une largeur imposée (tracé) l'étire pour la remplir
  const x0 = Math.min(...peaks.map((p) => p.xa));
  const w = Math.max(...peaks.map((p) => p.xb)) - x0;
  const sx = m.span ? m.span / w : 1;
  for (const p of peaks) [p.xa, p.xb, p.xp] = [(p.xa - x0) * sx, (p.xb - x0) * sx, (p.xp - x0) * sx];
  return { peaks, W: m.span || w };
}

/** Profil d'un sommet (0 au pied, 1 au sommet) : collines rondes à `sharp` 0, flancs creusés et pointe vive à 1 ; plateau écrêté. */
function profile(m: Morph, u: number) {
  if (u <= 0) return 0;
  const round = (1 - Math.cos(Math.PI * Math.min(1, u))) / 2;
  const pointy = Math.pow(Math.min(1, u), 1.15 + 0.9 * m.sharp);
  const f = round + (pointy - round) * m.sharp;
  return Math.min(1, f / (1 - 0.6 * m.plateau));
}

interface Motion {
  rise: number;
  snow: number;
}
const REST: Motion = { rise: 1, snow: 1 };

interface Built {
  rock: MultiPolygon;
  shade: MultiPolygon;
  snow: MultiPolygon;
  W: number;
  D: number;
}

function build(m: Morph, mo: Motion): Built {
  // lumière à droite : on construit la chaîne retournée (l'ombre tombe alors sur le flanc droit), puis on la remet à
  // l'endroit ; le bruit se lit à la place d'origine, donc la roche et la neige restent les mêmes, seule l'ombre change de flanc
  const base = peaksOf(m);
  const W = base.W;
  const flip = m.mirror === 1;
  const peaks = flip ? base.peaks.map((p) => ({ xa: W - p.xb, xb: W - p.xa, xp: W - p.xp, H: p.H })) : base.peaks;
  const wx = (x: number) => (flip ? W - x : x);
  const D = m.deep > 0 ? m.deep : 0.06 + 0.5 * m.depth;
  const N = Math.max(120, Math.min(1400, Math.ceil(W * 90)));
  const xs = Array.from({ length: N + 1 }, (_, i) => (W * i) / N);
  // crête : le plus haut des profils, puis l'arête fractale (proportionnelle à la hauteur : le pied reste net)
  const dom: number[] = [];
  const ridge: Pt[] = xs.map((x) => {
    let best = 0;
    let k = -1;
    peaks.forEach((p, i) => {
      const u = x <= p.xp ? (x - p.xa) / Math.max(1e-6, p.xp - p.xa) : (p.xb - x) / Math.max(1e-6, p.xb - p.xp);
      const h = p.H * profile(m, u);
      if (h > best) [best, k] = [h, i];
    });
    dom.push(k);
    const h = best * mo.rise;
    return { x, y: -(h * (1 + m.rough * 0.35 * fbm(wx(x), m.seed))) };
  });
  const rock: MultiPolygon = [ring([...ridge, { x: W, y: D }, { x: 0, y: D }])];

  // ombre : pour chaque sommet, le flanc droit derrière une arête qui descend du sommet (un peu tordue par le bruit).
  // Au col, l'ombre s'arrête sous le flanc du sommet suivant, prolongé jusqu'au sol : il passe devant.
  const heightOf = (p: Peak, x: number) => p.H * mo.rise * profile(m, x <= p.xp ? (x - p.xa) / Math.max(1e-6, p.xp - p.xa) : (p.xb - x) / Math.max(1e-6, p.xb - p.xp));
  const shades: MultiPolygon[] = [];
  if (m.shade > 0.01)
    peaks.forEach((p, k) => {
      let top = Infinity;
      for (let i = 0; i <= N; i++) if (dom[i] === k) top = Math.min(top, ridge[i]!.y);
      if (!Number.isFinite(top)) return;
      // l'arête part du bord droit du sommet (d'un plateau : son rebord)
      let ip = -1;
      for (let i = 0; i <= N; i++) if (dom[i] === k && ridge[i]!.y <= top + 0.04 * p.H) ip = i;
      let ie = ip;
      while (ie + 1 <= N && dom[ie + 1] === k) ie++;
      if (ie <= ip) return;
      const tip = ridge[ip]!;
      // sous le col : le flanc gauche du sommet suivant, descendu jusqu'au sol
      const next = ie < N ? peaks[dom[ie + 1]!] : undefined;
      const under: Pt[] = [];
      if (next) {
        const xEnd = Math.max(tip.x, next.xa);
        for (let j = 1; j <= 12; j++) {
          const x = xs[ie]! + (xEnd - xs[ie]!) * (j / 12);
          under.push({ x, y: -heightOf(next, x) });
        }
        under[under.length - 1] = { x: under[under.length - 1]!.x, y: 0 };
      } else under.push({ x: xs[ie]!, y: 0 });
      const end = under[under.length - 1]!.x;
      const foot = Math.min(end, tip.x + m.shade * 0.75 * (end - tip.x));
      const spine: Pt[] = Array.from({ length: 9 }, (_, j) => {
        const t = j / 8;
        return { x: tip.x + (foot - tip.x) * Math.pow(t, 0.8) + m.rough * 0.06 * p.H * fbm(t * 3 + k * 7, m.seed + 11) * Math.sin(Math.PI * t), y: tip.y * (1 - t) };
      });
      const side = ridge.slice(ip, ie + 1);
      shades.push([ring([...side, ...under, ...spine.slice(1).reverse()])]);
    });
  const shade = inter(rock, uni(shades));

  // neige : le haut de chaque sommet ; sa limite festonnée de coulées posées le long de la ligne de neige
  let snow = NONE;
  const c = m.snow * mo.snow;
  if (c > 0.01) {
    const line: Pt[] = xs.map((x, i) => {
      const p = peaks[dom[i]!];
      return { x, y: p ? -p.H * mo.rise * (1 - 0.6 * c) + 0.04 * c * p.H * vnoise(wx(x) * 6, m.seed + 21) : 0 };
    });
    const top = Math.min(...ridge.map((q) => q.y)) - 0.5;
    const cap: MultiPolygon = [ring([{ x: 0, y: top }, { x: W, y: top }, ...line.slice().reverse()])];
    const g = polyline(line);
    const tongues = scatterAlong(g, {
      step: 0.09,
      jitter: [0.6, 0.9],
      seed: m.seed + 31,
      max: 400,
      make: (f, d) => {
        const p = peaks[dom[Math.min(N, Math.round((f.p.x / W) * N))]!];
        const H = p ? p.H : 0.5;
        const w = (0.025 + 0.05 * d.shape()) * (0.6 + 0.4 * H);
        const l = (0.04 + 0.18 * d.warp() * d.warp()) * c * H;
        return ring([
          { x: f.p.x - w, y: f.p.y - 0.005 },
          { x: f.p.x + w, y: f.p.y - 0.005 },
          { x: f.p.x + w * 0.2, y: f.p.y + l },
        ]);
      },
    });
    // une coulée ne tombe que d'un sommet (pas du sol entre deux chaînes)
    snow = inter(rock, uni([cap, ...tongues.filter((t) => t.f.p.y < -1e-3).map((t) => [t.item] as MultiPolygon)]));
  }
  const back = (g: MultiPolygon): MultiPolygon => (flip ? g.map((pg) => pg.map((R) => R.map(([x, y]) => [W - x, y] as [number, number]))) : g);
  return { rock: back(rock), shade: back(shade), snow: back(snow), W, D };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.rise}|${mo.snow}`;
  let b = builds.get(key);
  if (!b) {
    // lumière à droite : la roche et la neige sont celles de la chaîne à l'endroit (mêmes tracés), seule l'ombre vient de la chaîne retournée
    if (m.mirror) {
      const b0 = built({ ...m, mirror: 0 }, mo);
      b = { ...b0, shade: build(m, mo).shade };
    } else b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre : la largeur de la chaîne, du plus haut sommet (au repos) au bas du sol. Il ne bouge pas pendant les gestes. */
const frames = new Map<string, { y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    const b = built(m, REST);
    let y0 = 0;
    for (const pg of b.rock) for (const [, y] of pg[0]!) y0 = Math.min(y0, y);
    y0 -= 0.02;
    f = { y0, w: b.W, h: b.D - y0 };
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const RISE_FRAMES = 24;
const SEASON_FRAMES = 24;
const q = (x: number, n: number) => Math.round(x * n) / n;

function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const t = has('rise') ? q(clamp01(g('rise')), RISE_FRAMES) : 1;
  const rise = 1 - Math.pow(1 - t, 3);
  const snow = has('season') ? q(0.5 + 0.5 * Math.cos(2 * Math.PI * frac(g('season'))), SEASON_FRAMES) : 1;
  return { rise, snow };
}

const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));

/**
 * Côté de la lumière : la lampe de la Scène (vue depuis la montagne), ou un côté choisi. Lampe à droite = la chaîne
 * se construit retournée et l'ombre passe sur le flanc gauche. Les montagnes d'avant (case « Lumière à droite ») gardent leur côté.
 */
function sideOf(a: Anim, ctx: Context): number {
  const v = a.lightFrom;
  if (v === 'left') return 0;
  if (v === 'right') return 1;
  if (v === undefined && numOf(a, 'mirror', 0)) return 1;
  return ctx.light && ctx.light.x > 0.05 ? 1 : 0;
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = { ...morphOf(a), mirror: sideOf(a, ctx) };
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`mt|${part}|${keyOf(m)}|${mo.rise}|${mo.snow}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'shade' ? b.shade : part === 'snow' ? b.snow : b.rock;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: p.x / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0003, 30, false);
  });
}

const shape = (key: string, name: string, title: string, def: number): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });

const PRESETS: Preset[] = [
  { id: 'alps', name: 'Alpes', set: { count: 4, height: 0.65, sharp: 0.8, plateau: 0, rough: 0.45, snow: 0.45, shade: 0.5, chaos: 0.55 } },
  { id: 'hills', name: 'Collines', set: { count: 3, height: 0.25, sharp: 0.05, plateau: 0, rough: 0.08, snow: 0, shade: 0.35, chaos: 0.4 } },
  { id: 'dolomites', name: 'Dolomites', set: { count: 6, height: 0.8, sharp: 1, plateau: 0.15, rough: 0.85, snow: 0.2, shade: 0.6, chaos: 0.75 } },
  { id: 'fuji', name: 'Estampe', set: { count: 1, height: 0.85, sharp: 0.55, plateau: 0.12, rough: 0.05, snow: 0.5, shade: 0.45, chaos: 0 } },
  { id: 'volcano', name: 'Volcan', set: { count: 1, height: 0.6, sharp: 1, plateau: 0.4, rough: 0.15, snow: 0, shade: 0.55, chaos: 0 } },
  { id: 'mesa', name: 'Désert', set: { count: 3, height: 0.45, sharp: 0.25, plateau: 0.9, rough: 0.3, snow: 0, shade: 0.4, chaos: 0.5 } },
];

/**
 * Montagne tirée d'un tracé : chaque pointe du trait devient un sommet (pieds aux creux qui l'entourent, hauteur de la
 * pointe au-dessus du niveau des creux), la vivacité des pointes règle le profil (collines ou pics), le sol descend
 * jusqu'au bas de la zone. Les sommets restent à leur place sur la page.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const bumps = g.bumps.length ? g.bumps : [{ x0: ext.x0, x1: ext.x1, xc: (ext.x0 + ext.x1) / 2, yc: g.bounds.y0, sharp: 0.5 }];
  const L0 = bumps.reduce((s, b) => s + Math.max(1e-6, b.x1 - b.x0), 0) / bumps.length;
  const X = (x: number) => Math.round(((x - ext.x0) / L0) * 1000) / 1000;
  const crest = bumps
    .slice(0, 12)
    .map((b) => `${X(b.x0)},${X(b.x1)},${X(b.xc)},${Math.round(Math.max(0.02, (g.base - b.yc) / L0) * 1000) / 1000}`)
    .join(';');
  const sharp = Math.round(clamp01(g.peaky) * 100) / 100;
  const set: Partial<Anim> = { count: Math.min(12, bumps.length), crest, sharp, deep: Math.max(0.05, (ext.y1 - g.base) / L0), span: (ext.x1 - ext.x0) / L0 };
  const f = frameOf(morphOf({ ...a, ...set }));
  return { set, box: { x: ext.x0, y: g.base + f.y0 * L0, w: f.w * L0, h: f.h * L0 } };
}

/**
 * Sommets glissables (Generator.guide) : ceux lus dans le tracé, tant que leur nombre est celui du réglage Sommets.
 * Glisser un sommet le monte, le baisse ou le décale ; ses pieds s'écartent s'il passe au-delà.
 */
function crestOf(a: Anim): number[][] | null {
  const m = morphOf(a);
  const cr = m.crest ? m.crest.split(';').map((s) => s.split(',').map(Number)).filter((v) => v.length === 4 && v.every(Number.isFinite)) : [];
  return cr.length && cr.length === m.count ? cr : null;
}
const heightK = (a: Anim) => (0.25 + 1.35 * morphOf(a).height) / (0.25 + 1.35 * DEF.height);
const guide: Guide = {
  spots: true,
  points: (a) => {
    const cr = crestOf(a);
    if (!cr) return [];
    const m = { ...morphOf(a), mirror: 0 };
    const f = frameOf(m);
    const k = heightK(a);
    return cr.map(([, , xc, h]) => ({ x: xc! / f.w, y: (-h! * k - f.y0) / f.h }));
  },
  set: (a, pts) => {
    const cr = crestOf(a);
    if (!cr) return {};
    const m = { ...morphOf(a), mirror: 0 };
    const f = frameOf(m);
    const k = heightK(a);
    const W = m.span || Math.max(...cr.map((c) => c[1]!));
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    const crest = cr
      .map(([x0, x1, , ], i) => {
        const p = pts[i]!;
        const xc = Math.max(0.01, Math.min(W - 0.01, p.x * f.w));
        const h = Math.max(0.02, -(f.y0 + p.y * f.h) / k);
        return `${r3(Math.max(0, Math.min(x0!, xc - 0.05)))},${r3(Math.min(W, Math.max(x1!, xc + 0.05)))},${r3(xc)},${r3(h)}`;
      })
      .join(';');
    return { crest };
  },
  units: (a) => {
    const f = frameOf({ ...morphOf(a), mirror: 0 });
    return { w: f.w, h: f.h };
  },
  // le sol, à gauche : la chaîne reste posée là où elle est quand un sommet monte
  anchor: (a) => {
    const f = frameOf({ ...morphOf(a), mirror: 0 });
    return { x: 0, y: -f.y0 / f.h };
  },
};

export const mountain: Generator = {
  guide,
  kind: 'mountain',
  name: 'Montagne',
  cycle: 2,
  cycleName: 'Saisons',
  cycleWhat: 'La neige descend puis remonte',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    { key: 'count', name: 'Sommets', title: 'Nombre de sommets dans la chaîne (un autre nombre que celui du tracé tire une nouvelle chaîne)', type: 'steps', min: 1, max: 12, def: DEF.count, reshape: true },
    shape('height', 'Hauteur', 'Hauteur des sommets', DEF.height),
    shape('sharp', 'Pointe', 'Des collines rondes aux pics aux flancs creusés', DEF.sharp),
    shape('plateau', 'Plateau', 'Sommets écrêtés : mesa, cratère', DEF.plateau),
    shape('rough', 'Arêtes', 'Crête lisse ou découpée d’arêtes et d’éboulis', DEF.rough),
    { key: 'snow', name: 'Neige', title: 'Part de chaque sommet sous la neige (pièce « Neige »)', type: 'range', min: 0, max: 1, def: DEF.snow },
    { key: 'shade', name: 'Ombre', title: 'Largeur du flanc à l’ombre (pièce « Ombre »)', type: 'range', min: 0, max: 1, def: DEF.shade },
    shape('depth', 'Sol', 'Épaisseur du sol sous les sommets', DEF.depth),
    shape('chaos', 'Aléatoire', 'Écarts de largeur, de hauteur et de place d’un sommet à l’autre (sans effet sur les sommets d’un tracé)', DEF.chaos),
    { key: 'seed', name: 'Graine', title: 'Autre tirage de la chaîne et de ses arêtes', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
    {
      key: 'lightFrom',
      name: 'Lumière',
      title: 'D’où vient la lumière : la lampe de la Scène (elle suit la lampe quand on la déplace), ou un côté fixe',
      type: 'choice',
      def: 'lamp',
      // un ancien document « miroir » sans ce choix garde sa lumière à droite : le réglage l'affiche ainsi
      read: (a) => (typeof a.lightFrom === 'string' ? a.lightFrom : numOf(a, 'mirror', 0) ? 'right' : 'lamp'),
      options: [
        { id: 'lamp', name: 'Lampe de la scène' },
        { id: 'left', name: 'Gauche' },
        { id: 'right', name: 'Droite' },
      ],
    },
  ],
  gestures: () => [
    { id: 'rise', name: 'Surgissement', note: 'les sommets sortent du sol', len: 0.5, start: false },
    { id: 'season', name: 'Saisons', note: 'la neige descend puis remonte', loop: true, cycle: 2, start: false },
  ],
  parts: [
    { id: 'rock', name: 'Roche', tint: 0 },
    { id: 'shade', name: 'Ombre', tint: 0, blend: 'multiply' },
    { id: 'snow', name: 'Neige', tint: 2 },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert, à peu près horizontal, à pointes ; la roche va du trait jusqu'à la marge basse
  gesture: { input: 'open', extent: 'down', rules: ['horizontal', 'peaky'] },
  lit: true,
  fromGesture,
  hint: 'style, nombre de sommets, pointe, arêtes, neige et ombre se règlent ensuite ; superposez plusieurs chaînes pour la profondeur',
  size: 0.8,
};

/** Cadre droit (unités) : largeur, haut, bas du sol ; le pied à y = 0 (forme posée sur un chemin, along.ts). */
export function lineOf(a: Anim) {
  const f = frameOf(morphOf(a));
  return { w: f.w, y0: f.y0, D: f.h + f.y0 };
}
