import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Pt } from '@ftd/shape-kit/types';
import { runModule } from '@ftd/engine-patterns/pattern';
import { mix, scatterAlong, type Guide as Along } from '@ftd/shape-kit/scatter';
import { FOAM_MODULES, FOAM_PATTERNS } from './wave-foam';
import type { Extent, GestureRead } from '@ftd/shape-kit/gesture-types';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Vague paramétrique : un seul plan d'eau, une rangée de vagues posée sur une bande d'eau. Pour la perspective,
 * on superpose plusieurs vagues (une par plan), plus petites et plus claires vers le fond.
 * Chaque vague : un dos qui monte du creux à la crête, une face qui redescend (creusée quand la vague s'enroule)
 * et, si elle s'enroule, une lèvre en spirale qui part de la crête vers l'avant. La suite des vagues (largeur, hauteur,
 * enroulement) varie selon l'aléatoire, tirée de la graine.
 * Quatre pièces solidaires : l'eau, le creux (la face ombrée et le dessous de la lèvre), l'écume et les lignes
 * (traits d'estampe, contour ou reflets). Les styles (Kanagawa, frise, mer réaliste, lame de surf…) sont des jeux de réglages.
 * La rangée se raccorde d'un bord à l'autre : la lèvre qui dépasse à droite revient à gauche, et le défilement boucle sans saut.
 * Unité : une vague moyenne mesure 1 de large ; y vers le bas, le niveau des creux à y = 0.
 */

type Foam = 'none' | 'round' | 'volute' | 'diffuse' | 'claw' | 'claws' | 'talons' | 'lace' | 'froth';
type Lines = 'none' | 'print' | 'contour' | 'glint';
const FOAMS = ['none', 'round', 'volute', 'diffuse', 'claw', 'claws', 'talons', 'lace', 'froth'] as const;
/** Écumes ramifiées (griffes en doigts) : tirées de leur propre graine, en répartition irrégulière. */
const RAMIFIED = new Set<Foam>(['claws', 'talons', 'lace']);
const LINES = ['none', 'print', 'contour', 'glint'] as const;

interface Morph {
  foam: Foam;
  lines: Lines;
  count: number;
  height: number;
  depth: number;
  curl: number;
  sharp: number;
  foamS: number;
  volT: number;
  volN: number;
  /** Écume ramifiée : niveaux et nombre de doigts des griffes. */
  foamR: number;
  /** Écume ramifiée : grappes et trous le long de la crête, taille qui ondule. */
  foamJ: number;
  /** Écume ramifiée : autre tirage de l'écume seule, les vagues restent. */
  foamSeed: number;
  shade: number;
  chaos: number;
  seed: number;
  mirror: number;
  /** Crête lue dans un tracé (gesture-match.ts) : par vague, largeur et hauteur (unités) et place de la crête (0..1) ; vide = tirées de la graine. */
  crest: string;
  /** Profondeur d'eau sous les creux (unités) imposée par le tracé : jusqu'à la marge basse ; 0 = réglage Profondeur. */
  deep: number;
  /** Largeur totale imposée par le tracé (unités) ; 0 = celle des vagues et de l'eau plate qui suit. */
  span: number;
}

/**
 * Réglages de départ : le style Frise, le plus simple et le plus rapide à calculer (sans écume, un
 * liseré). Les styles plus riches (Kanagawa et son écume ramifiée…) se choisissent ensuite. Une vague
 * déjà posée garde ses réglages : ils sont écrits dans ses données à la pose.
 */
const DEF = {
  foam: 'none',
  lines: 'contour',
  count: 4,
  height: 0.4,
  depth: 0.35,
  curl: 0.6,
  sharp: 0,
  foamS: 0.3,
  volT: 2,
  volN: 0.5,
  foamR: 0.5,
  foamJ: 0.6,
  foamSeed: 1,
  shade: 0.5,
  chaos: 0.25,
  seed: 1,
  mirror: 0,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));
const pick = <T extends string>(a: Anim, k: string, ok: readonly T[], d: T): T => (ok.includes(a[k] as T) ? (a[k] as T) : d);

function morphOf(a: Anim): Morph {
  return {
    foam: pick(a, 'foam', FOAMS, DEF.foam),
    lines: pick(a, 'lines', LINES, DEF.lines),
    count: Math.max(1, Math.min(12, Math.round(numOf(a, 'count', DEF.count)))),
    height: unit(a, 'height', DEF.height),
    depth: unit(a, 'depth', DEF.depth),
    curl: unit(a, 'curl', DEF.curl),
    sharp: unit(a, 'sharp', DEF.sharp),
    foamS: unit(a, 'foamS', DEF.foamS),
    volT: Math.max(1, Math.min(8, Math.round(numOf(a, 'volT', DEF.volT)))),
    volN: unit(a, 'volN', DEF.volN),
    foamR: unit(a, 'foamR', DEF.foamR),
    foamJ: unit(a, 'foamJ', DEF.foamJ),
    foamSeed: Math.max(1, Math.min(30, Math.round(numOf(a, 'foamSeed', DEF.foamSeed)))),
    shade: unit(a, 'shade', DEF.shade),
    chaos: unit(a, 'chaos', DEF.chaos),
    seed: Math.max(1, Math.min(30, Math.round(numOf(a, 'seed', DEF.seed)))),
    mirror: a.mirror === 1 ? 1 : 0,
    crest: typeof a.crest === 'string' ? a.crest : '',
    deep: Math.max(0, numOf(a, 'deep', 0)),
    span: Math.max(0, numOf(a, 'span', 0)),
  };
}
/** Les vagues d'une crête lue : [largeur, hauteur, place de la crête]. */
const crestOf = (c: string): Array<[number, number, number]> =>
  c
    ? c.split(';').map((w) => {
        const [len = 1, h = 0.5, pc = 0.5] = w.split(',').map(Number);
        return [Math.max(0.2, len), Math.max(0.02, h), Math.max(0, Math.min(1, pc))];
      })
    : [];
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

// --- outils de contour ---

const poly = (R: Pt[]): Polygon => [R.map((p) => [Math.round(p.x * 1e5) / 1e5, Math.round(p.y * 1e5) / 1e5] as [number, number])];
const NONE: MultiPolygon = [];
/** Arrondit les coordonnées : polygon-clipping trébuche parfois sur des points presque confondus. */
const snap = (g: MultiPolygon, k: number): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => [Math.round(x * k) / k, Math.round(y * k) / k] as [number, number])));
/** Une opération de découpe, reprise sur une grille plus grossière si elle échoue ; en dernier recours, `fallback`. */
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
const union = (...g: Polygon[]): MultiPolygon => uni(g.map((p) => [p]));
const inter = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? safe((k) => polygonClipping.intersection(snap(a, k), snap(b, k)), () => a) : NONE);
const minus = (a: MultiPolygon, ...b: MultiPolygon[]): MultiPolygon => {
  const ok = b.filter((g) => g.length);
  return a.length && ok.length ? safe((k) => polygonClipping.difference(snap(a, k), ...ok.map((g) => snap(g, k))), () => a) : a;
};

function circle(cx: number, cy: number, r: number, n = 18): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n;
    return { x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) };
  });
}
/** Un point d'une ligne guide : sa place, sa direction, sa normale vers l'extérieur de l'eau (le haut), et la place qu'il y a dessous. */
interface Guide {
  p: Pt;
  d: Pt;
  n: Pt;
  /** Épaisseur d'eau sous ce point (la lèvre est mince). */
  room: number;
  /** Poids de l'écume ici : nul loin de la crête, plein au bout de la lèvre. */
  w: number;
}
/** Directions et normales d'une suite de points (normale = à gauche du sens de marche, vers le haut quand on va à droite). */
function guideOf(pts: Pt[], room: (i: number) => number, w: (i: number) => number): Guide[] {
  const n = pts.length;
  return pts.map((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    return { p, d, n: { x: d.y, y: -d.x }, room: room(i), w: w(i) };
  });
}
/** Longueurs cumulées le long d'une ligne guide. */
function lengths(G: Guide[]): number[] {
  const out = [0];
  for (let i = 1; i < G.length; i++) out.push(out[i - 1]! + Math.hypot(G[i]!.p.x - G[i - 1]!.p.x, G[i]!.p.y - G[i - 1]!.p.y));
  return out;
}
/** Le guide à une longueur donnée (interpolé). */
function at(G: Guide[], L: number[], s: number): Guide {
  const tot = L[L.length - 1]!;
  const x = Math.max(0, Math.min(tot, s));
  let i = 1;
  while (i < L.length - 1 && L[i]! < x) i++;
  const [a, b] = [G[i - 1]!, G[i]!];
  const t = L[i]! - L[i - 1]! > 1e-9 ? (x - L[i - 1]!) / (L[i]! - L[i - 1]!) : 0;
  const mix = (u: number, v: number) => u + (v - u) * t;
  const d = { x: mix(a.d.x, b.d.x), y: mix(a.d.y, b.d.y) };
  const dl = Math.hypot(d.x, d.y) || 1;
  return { p: { x: mix(a.p.x, b.p.x), y: mix(a.p.y, b.p.y) }, d: { x: d.x / dl, y: d.y / dl }, n: { x: d.y / dl, y: -d.x / dl }, room: mix(a.room, b.room), w: mix(a.w, b.w) };
}
/** La ligne guide vue par la répartition commune. */
const along = (G: Guide[], L: number[]): Along<Guide> => ({ length: L[L.length - 1]!, at: (s) => at(G, L, s) });
/** Un trait effilé autour d'une suite de points (largeur `w(t)`, t de 0 à 1 le long du trait). */
function strand(pts: Pt[], w: (t: number) => number): Pt[] {
  const n = pts.length;
  if (n < 2) return [];
  const left: Pt[] = [];
  const right: Pt[] = [];
  pts.forEach((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(b.y - a.y) / l, -(b.x - a.x) / l];
    const h = Math.max(0, w(i / (n - 1))) / 2;
    left.push({ x: p.x + nx * h, y: p.y + ny * h });
    right.push({ x: p.x - nx * h, y: p.y - ny * h });
  });
  return [...left, ...right.reverse()];
}

// --- la rangée de vagues ---

/** Une vague de la suite : sa place, sa largeur, sa hauteur, son enroulement. */
interface One {
  x0: number;
  len: number;
  h: number;
  c: number;
  /** Rang dans la suite (sert au déphasage de la houle et au tirage des détails). */
  i: number;
  /**
   * Écarts propres à cette vague (1 = comme les autres), tirés selon l'aléatoire : crête plus ou moins pointue,
   * crête avancée ou reculée, lèvre plus ou moins longue, enroulée, levée, épaisse, écume plus ou moins grosse.
   */
  sharp: number;
  lean: number;
  reach: number;
  wind: number;
  lift: number;
  thick: number;
  foam: number;
}

/** État animé : houle (0..1 d'une boucle), déferlement (0..1 du geste), défilement (0..1 de la largeur). */
interface Motion {
  swell: number;
  brk: number;
  roll: number;
  /** Houle posée : sans elle, les vagues restent à leur hauteur. */
  swellOn: boolean;
  /** Pour le cadre seulement : toutes les vagues au plus haut de la houle. */
  boost?: boolean;
}
const REST: Motion = { swell: 0, brk: 0, roll: 0, swellOn: false };

function suite(m: Morph, mo: Motion): { list: One[]; W: number } {
  const r = rng(m.seed * 97 + 13);
  const H = 0.08 + 0.85 * m.height;
  const k = m.chaos;
  const list: One[] = [];
  let x = 0;
  // second tirage pour la forme de chaque vague : la suite des largeurs et des hauteurs reste celle de la graine
  const r2 = rng(m.seed * 389 + 71);
  const v = (amp: number) => k * amp * (r2() - 0.5) * 2;
  const cr = crestOf(m.crest);
  for (let i = 0; i < m.count; i++) {
    let len = Math.max(0.4, 1 + k * 1.1 * (r() - 0.5));
    let h = H * Math.max(0.2, 1 + k * 1.5 * (r() - 0.5));
    let c = clamp01(m.curl * (1 + k * 1.4 * (r() - 0.5)));
    // parfois une petite vague intercalée, parfois une vague qui ne déferle pas (houle ronde)
    if (m.count > 1 && r2() < 0.22 * k) {
      h *= 0.4;
      len *= 0.65;
    }
    if (r2() < 0.2 * k) c *= 0.15;
    const shape = { sharp: v(0.45), lean: v(0.1), reach: 1 + v(0.45), wind: 1 + v(0.3), lift: v(0.35), thick: 1 + v(0.35), foam: 1 + v(0.6) };
    // vague lue dans un tracé : sa largeur, sa hauteur et la place de sa crête viennent du trait
    const ci = cr[i];
    if (ci) {
      [len, h] = [ci[0], ci[1]];
      shape.lean = Math.max(-0.2, Math.min(0.28, ci[2] - 0.5 - 0.18 * c));
    }
    const [h0, c0] = [Math.min(h, len * 1.05), c];
    // houle : chaque vague monte et descend à son tour
    if (mo.swellOn) {
      // écart au repos nul à chaque tour complet : la houle part et s'arrête sans saut
      const [ph, ph0] = [2 * Math.PI * (mo.swell + i * 0.31), 2 * Math.PI * i * 0.31];
      h *= 1 + 0.12 * (Math.sin(ph) - Math.sin(ph0));
      c = clamp01(c * (1 + 0.2 * (Math.sin(ph - 0.6) - Math.sin(ph0 - 0.6))));
    }
    if (mo.boost) {
      h *= 1.25;
      c = clamp01(c * 1.4);
    }
    // déferlement : la lèvre s'allonge et plonge, puis tout revient au repos
    if (mo.brk > 0) {
      const b = Math.sin(Math.PI * mo.brk);
      h *= 1 + 0.15 * b;
      c = clamp01(c + (1 - c) * 0.85 * b);
    }
    list.push({ x0: x, len, h: Math.min(h, len * 1.05), c, i, ...shape });
    x += len;
    // après la dernière vague, de l'eau plate pour que sa lèvre et son écume tiennent dans la boîte (au repos)
    if (i === m.count - 1 && !m.span) x += h0 * (0.95 * Math.pow(c0, 0.8) * shape.reach + 0.25 * m.foamS * shape.foam * (m.foam === 'none' ? 0 : 1));
  }
  return { list, W: m.span ? Math.max(m.span, x) : x };
}

interface WaveGeo {
  /** Dessus de la vague, du creux de gauche au creux de droite (sans la lèvre). */
  top: Pt[];
  /** Index de la crête dans `top`. */
  crest: number;
  /** Lèvre : bande, colonne (spine), épaisseur à chaque point. */
  lip: Pt[] | null;
  /** La face, de la crête au creux de droite : creusée en tube sous la lèvre. */
  front: Pt[];
  /** Début de la face à l'air dans `front`, et de la lèvre ombrée dans `spine`. */
  faceFrom: number;
  lipFrom: number;
  spine: Pt[];
  outer: Pt[];
  inner: Pt[];
  thick: number[];
  /** Part du rouleau (0 : lèvre simple, 1 : rouleau inscrit dans son cercle). */
  roll: number;
}

const smooth01 = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Deux lignes reprises au même nombre de points (le long de leur longueur), mêlées : 0 = la première, 1 = la seconde. */
function blendLines(a: Pt[], b: Pt[], k: number, n = 40): Pt[] {
  const re = (R: Pt[], n: number) => {
    const L = [0];
    for (let i = 1; i < R.length; i++) L.push(L[i - 1]! + Math.hypot(R[i]!.x - R[i - 1]!.x, R[i]!.y - R[i - 1]!.y));
    const tot = L[L.length - 1]! || 1;
    const out: Pt[] = [];
    let j = 1;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * tot;
      while (j < R.length - 1 && L[j]! < s) j++;
      const t = L[j]! - L[j - 1]! > 1e-9 ? (s - L[j - 1]!) / (L[j]! - L[j - 1]!) : 0;
      out.push({ x: R[j - 1]!.x + (R[j]!.x - R[j - 1]!.x) * t, y: R[j - 1]!.y + (R[j]!.y - R[j - 1]!.y) * t });
    }
    return out;
  };
  const [A, B] = [re(a, n), re(b, n)];
  return A.map((p, i) => ({ x: p.x + (B[i]!.x - p.x) * k, y: p.y + (B[i]!.y - p.y) * k }));
}

const bump = (t: number) => (1 - Math.cos(Math.PI * clamp01(t))) / 2;
/** Une suite de nombres reprise à n valeurs (interpolation linéaire). */
function resample(v: number[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const f = (i / (n - 1)) * (v.length - 1);
    const j = Math.min(v.length - 2, Math.floor(f));
    return v[j]! + (v[j + 1]! - v[j]!) * (f - j);
  });
}

/** Le rouleau commence ici (enroulement) et se referme pleinement à ROLL_C + ROLL_SPAN. */
const ROLL_C = 0.4;
const ROLL_SPAN = 0.45;

/**
 * Le rouleau : la vague inscrite dans un cercle de son diamètre. La crête s'affaisse, le dos rejoint le cercle,
 * la lèvre en fait le tour et s'effile, le dessous de la lèvre creuse le tube, puis l'avant de la vague se relève
 * sous le tube avant de redescendre au creux. `e` : 0 (lèvre qui commence à passer) à 1 (rouleau fermé en C).
 */
function rollOf(o: One, pc: number, sharp: number, e: number) {
  const { x0, len, h } = o;
  const H = h * (1 - 0.2 * e);
  const R = H / 2;
  const K = { x: Math.max(x0 + 0.85 * R, x0 + (pc - 0.06 * e) * len), y: -R };
  const at = (c: Pt, r: number, f: number): Pt => ({ x: c.x + r * Math.cos(f), y: c.y - r * Math.sin(f) });
  const PI = Math.PI;
  // le dos : du creux, il rejoint le cercle en tangente
  const fb = PI * (0.62 + 0.12 * e);
  const Pb = at(K, R, fb);
  const tb = { x: Math.sin(fb), y: Math.cos(fb) };
  const P0 = { x: x0, y: 0 };
  const lb = Math.hypot(Pb.x - P0.x, Pb.y - P0.y);
  const B1 = { x: x0 + (Pb.x - x0) * (0.45 + 0.25 * sharp), y: 0 };
  const B2 = { x: Pb.x - tb.x * lb * 0.4, y: Pb.y - tb.y * lb * 0.4 };
  const back: Pt[] = [];
  for (let k = 0; k <= 20; k++) {
    const t = k / 20;
    const u = 1 - t;
    back.push({
      x: u * u * u * P0.x + 3 * u * u * t * B1.x + 3 * u * t * t * B2.x + t * t * t * Pb.x,
      y: u * u * u * P0.y + 3 * u * u * t * B1.y + 3 * u * t * t * B2.y + t * t * t * Pb.y,
    });
  }
  for (let k = 1; k <= 8; k++) back.push(at(K, R, fb + ((PI / 2 - fb) * k) / 8));
  // la lèvre : le tour du cercle depuis la crête, de plus en plus mince, jusqu'à sa pointe
  const ft = PI * Math.max(-0.42, 0.32 - 0.47 * e * o.wind);
  const rh = R * (0.14 + 0.3 * e) * (2 - o.thick);
  const Kh = { x: K.x + 0.14 * R * e, y: K.y + 0.12 * R * e };
  const rT = (R + rh) / 2;
  const N = 48;
  const outer: Pt[] = [];
  const thick: number[] = [];
  for (let k = 0; k <= N; k++) {
    const s = k / N;
    const f = PI / 2 + (ft - PI / 2) * s;
    const ro = R - (R - rT) * smooth01((s - 0.35) / 0.65);
    outer.push(at(K, ro, f));
    thick.push(Math.max(0.002, (ro - rh) * (1 - smooth01((s - 0.7) / 0.3))));
  }
  const T = outer[N]!;
  // le dessous de la lèvre : le bord du tube, de la pointe vers l'arrière, en faisant le tour par le haut
  const fT = Math.atan2(-(T.y - Kh.y), T.x - Kh.x);
  const dT = Math.hypot(T.x - Kh.x, T.y - Kh.y);
  const ff = PI * (1.42 + 0.06 * e);
  const fT2 = fT < ff - 2 * PI ? fT + 2 * PI : fT;
  const HN = 56;
  const under: Pt[] = [T];
  for (let k = 1; k <= HN; k++) {
    const s = k / HN;
    const f = fT2 + (ff - fT2) * s;
    under.push(at(Kh, rh + (dT - rh) * (1 - smooth01(s / 0.22)), f));
  }
  // l'avant : sous le tube, l'eau remonte vers la pointe de la lèvre, puis redescend au creux
  const Pf = under[HN]!;
  const tf = { x: -Math.sin(ff), y: -Math.cos(ff) };
  const Tx = Math.max(x0 + len, Pf.x + 0.9 * R);
  const F1 = { x: Pf.x + tf.x * R * 0.45 + R * 0.1, y: Pf.y + tf.y * R * 0.45 - R * 0.24 * e };
  const F2 = { x: Pf.x + (Tx - Pf.x) * 0.55, y: -R * 0.02 };
  for (let k = 1; k <= 24; k++) {
    const t = k / 24;
    const u = 1 - t;
    under.push({
      x: u * u * u * Pf.x + 3 * u * u * t * F1.x + 3 * u * t * t * F2.x + t * t * t * Tx,
      y: u * u * u * Pf.y + 3 * u * u * t * F1.y + 3 * u * t * t * F2.y,
    });
  }
  return { back, outer, thick, under };
}

function waveGeo(o: One, sharp0: number): WaveGeo {
  const sharp = clamp01(sharp0 + o.sharp);
  const { x0, len, h, c } = o;
  const pc = Math.max(0.3, Math.min(0.78, 0.5 + 0.18 * c + o.lean));
  const top: Pt[] = [];
  const NB = 22;
  const NF = 22;
  // le dos : creux plat, crête plus ou moins pointue
  for (let k = 0; k <= NB; k++) {
    const t = k / NB;
    const f = bump(t) * (1 - sharp) + Math.pow(t, 1.8) * sharp;
    top.push({ x: x0 + t * pc * len, y: -h * f });
  }
  const crest = top.length - 1;
  // la face : la même pente de l'autre côté, creusée quand la vague s'enroule
  for (let k = 1; k <= NF; k++) {
    const v = k / NF;
    const plain = bump(1 - v) * (1 - sharp) + Math.pow(1 - v, 1.8) * sharp;
    const hollow = Math.pow(1 - v, 1 + 3 * c);
    const f = plain * (1 - c) + hollow * c;
    top.push({ x: x0 + (pc + v * (1 - pc)) * len, y: -h * f });
  }
  const spine: Pt[] = [];
  const outer: Pt[] = [];
  const inner: Pt[] = [];
  const thick: number[] = [];
  let lip: Pt[] | null = null;
  let front: Pt[] = top.slice(crest);
  let faceFrom = 0;
  let lipFrom = 0;
  if (c > 0.03) {
    // la lèvre : une spirale qui part de la crête vers l'avant et plonge, de plus en plus serrée, effilée jusqu'au bout
    const L = h * 1.15 * Math.pow(c, 0.8) * o.reach;
    const turn = c * 1.6 * Math.PI * o.wind;
    const phi0 = -0.2 * c + o.lift;
    const T0 = h * (0.26 - 0.06 * c) * o.thick;
    const N = 44;
    const C = top[crest]!;
    let n0 = { x: Math.sin(phi0), y: -Math.cos(phi0) };
    let p = { x: C.x - (n0.x * T0) / 2, y: C.y - (n0.y * T0) / 2 };
    for (let k = 0; k <= N; k++) {
      const s = k / N;
      const phi = phi0 + turn * Math.pow(s, 1.5);
      const d = { x: Math.cos(phi), y: Math.sin(phi) };
      n0 = { x: d.y, y: -d.x };
      if (k) {
        p = { x: p.x + (d.x * L) / N, y: p.y + (d.y * L) / N };
      }
      const t = T0 * Math.pow(1 - s, 0.85) + 0.002;
      spine.push(p);
      thick.push(t);
      outer.push({ x: p.x + (n0.x * t) / 2, y: p.y + (n0.y * t) / 2 });
      inner.push({ x: p.x - (n0.x * t) / 2, y: p.y - (n0.y * t) / 2 });
    }
    lip = [...outer, ...[...inner].reverse()];
    // la racine de la lèvre : comble le coin entre la crête, le dessous de la lèvre et le haut de la face
    // sous la lèvre, la face du tube : elle suit le dessous de la lèvre puis plonge, arrondie, jusqu'au creux
    const kt = Math.round(N * 0.4);
    const P0 = { ...inner[kt]! };
    const P3 = { x: x0 + len, y: 0 };
    P0.x = Math.min(P0.x, P3.x - 0.08 * len);
    const P1 = { x: P0.x - 0.04 * len * c, y: P0.y + (P3.y - P0.y) * 0.65 };
    const P2 = { x: P0.x + (P3.x - P0.x) * 0.35, y: P3.y };
    const tube: Pt[] = [];
    for (let k = 1; k <= 24; k++) {
      const t = k / 24;
      const u = 1 - t;
      tube.push({
        x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x,
        y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y,
      });
    }
    // la face sans lèvre et celle du tube se mêlent selon l'enroulement (pas de saut quand il commence)
    const k = smooth01(c / 0.25);
    const plainFace = top.slice(crest);
    const tubeFace = [C, ...inner.slice(0, kt), P0, ...tube];
    front = k >= 1 ? tubeFace : blendLines(plainFace, tubeFace, k);
    // le creux commence là où la face touche l'air : sous la lèvre, pas à la crête
    faceFrom = Math.round((k >= 1 ? kt + 1 : (40 * (kt + 1) * k) / tubeFace.length));
    lipFrom = kt;
    // enroulement prononcé : la vague passe au rouleau, d'un seul contour (la lèvre fait partie du corps)
    if (c > ROLL_C) {
      const b = smooth01((c - ROLL_C) / 0.15);
      const R = rollOf(o, pc, sharp, smooth01((c - ROLL_C) / ROLL_SPAN));
      const oldUnder = [...[...inner].reverse().slice(0, N - kt + 1), P0, ...tube];
      const back = blendLines(top.slice(0, crest + 1), R.back, b, 30);
      const out = blendLines([C, ...outer.slice(1)], R.outer, b, 50);
      const und = blendLines(oldUnder, R.under, b, 90);
      const th0 = resample(thick, 50);
      const th1 = resample(R.thick, 50);
      const th = th0.map((t, i) => t + (th1[i]! - t) * b);
      return {
        top: [...back, ...out.slice(1)],
        crest: back.length - 1,
        lip: null,
        front: [...out, ...und.slice(1)],
        faceFrom: out.length - 1,
        lipFrom: 0,
        spine: out,
        outer: out,
        inner: [],
        thick: th,
        roll: b,
      };
    }
  }
  return { top, crest, lip, front, faceFrom, lipFrom, spine, outer, inner, thick, roll: 0 };
}

/** La ligne guide d'une vague : du creux au bout de la lèvre (ou à la face, sans lèvre), le long du dessus de l'eau. */
function skinOf(g: WaveGeo, h: number): Guide[] {
  const back = g.top.slice(0, g.crest + 1);
  const crestX = g.top[g.crest]!.x;
  const span = Math.max(1e-6, crestX - back[0]!.x);
  // poids de l'écume : nul jusqu'aux deux tiers du dos, plein à la crête
  const wBack = (p: Pt) => clamp01(((p.x - back[0]!.x) / span - 0.62) / 0.38);
  if (g.lip || g.roll) {
    // l'écume et les traits s'arrêtent avant le bout de la lèvre, là où elle se retourne vers l'intérieur du tube
    const pts = [...back, ...g.outer.slice(1, Math.round(g.outer.length * (g.roll > 0.5 ? 0.9 : 0.72)))];
    const nb = back.length;
    return guideOf(
      pts,
      (i) => (i < nb ? g.thick[0]! + (h * 2 - g.thick[0]!) * smooth01((crestX - pts[i]!.x) / (0.35 * span)) : g.thick[i - nb + 1]!),
      (i) => (i < nb ? wBack(pts[i]!) : 1),
    );
  }
  // sans lèvre : le dos et le haut de la face, l'écume coiffe la crête
  const front = g.top.slice(g.crest + 1, g.crest + 1 + Math.round((g.top.length - g.crest) * 0.3));
  const pts = [...back, ...front];
  const nb = back.length;
  return guideOf(
    pts,
    () => h * 2,
    (i) => (i < nb ? wBack(pts[i]!) : clamp01(1 - (i - nb) / Math.max(1, front.length))),
  );
}

// --- l'écume ---

/**
 * Écume décrite en patterns (wave-foam.ts). L'ancien code (`foamOfLegacy`) reste à côté tant que la
 * comparaison n'est pas validée : test/scatter.test.ts vérifie que les deux donnent la même découpe.
 */
export const FOAM_FROM_PATTERNS = { on: true };
/** Les caches distinguent les deux écumes (pour la comparaison). */
const foamKey = () => (FOAM_FROM_PATTERNS.on ? 'p' : 'a');
/** L'écume d'une vague, en morceaux à réunir avec ceux des autres vagues. */
function foamOf(m: Morph, G: Guide[], h: number, r: () => number, i: number, shades: MultiPolygon[]): MultiPolygon[] {
  if (!FOAM_FROM_PATTERNS.on && !RAMIFIED.has(m.foam)) return [foamOfLegacy(m, G, h, r)];
  if (m.foam === 'none' || m.foamS < 0.01) return [];
  const mod = FOAM_MODULES[m.foam];
  if (!mod) return [];
  const L = lengths(G);
  // les écumes ramifiées tirent leurs trois suites (place, forme, déformation) de leur graine, par vague ;
  // les autres gardent la suite unique de la vague (rendu inchangé)
  const ram = RAMIFIED.has(m.foam);
  const d = runModule(mod, along(G, L), {
    frame: (g) => ({ px: g.p.x, py: g.p.y, dx: g.d.x, dy: g.d.y, nx: g.n.x, ny: g.n.y, w: g.w, room: g.room }),
    inputs: { foamS: m.foamS, volT: m.volT, volN: m.volN, h, ram: m.foamR, irr: m.foamJ, roll: 0.3 },
    rand: ram ? undefined : r,
    seed: ram ? mix(m.seed, m.foamSeed, i) : undefined,
    registry: FOAM_PATTERNS,
  });
  // écume ramifiée : ses pièces brutes, réunies une seule fois avec celles des autres vagues (deux fois moins de calcul)
  shades.push(...d.shades.map((p) => [poly(p)]));
  if (ram && !d.holes.length) return d.pieces.map((p) => [poly(p)]);
  return [minus(union(...d.pieces.map(poly)), d.holes.length ? union(...d.holes.map(poly)) : NONE)];
}
function foamOfLegacy(m: Morph, G: Guide[], h: number, r: () => number): MultiPolygon {
  if (m.foam === 'none' || m.foamS < 0.01) return NONE;
  const F = (0.025 + 0.22 * m.foamS) * (0.35 + h);
  const L = lengths(G);
  const tot = L[L.length - 1]!;
  const pieces: Polygon[] = [];
  const holes: Polygon[] = [];
  // on part de la crête vers l'arrière pour savoir où l'écume commence
  let s0 = 0;
  while (s0 < tot && at(G, L, s0).w <= 0.02) s0 += tot / 200;
  if (m.foam === 'round') {
    // des boules qui se chevauchent, comme un nuage, plus grosses vers le bout
    // répartition commune (scatter.ts), en mode historique : même suite, même ordre de tirage
    const balls = scatterAlong(along(G, L), {
      from: s0,
      rand: r,
      make: (g, d) => {
        const rr = F * (0.45 + 0.55 * d.shape()) * (0.45 + 0.55 * g.w);
        return { rr, lift: rr * (0.15 + 0.35 * d.warp()) };
      },
      step: (_, b) => b.rr,
      jitter: [0.8, 0.5],
    });
    for (const { f: g, item: b } of balls) pieces.push(poly(circle(g.p.x + g.n.x * b.lift, g.p.y + g.n.y * b.lift, b.rr)));
    const tip = at(G, L, tot);
    for (let k = 0; k < 3; k++) pieces.push(poly(circle(tip.p.x + (r() - 0.5) * F, tip.p.y + (r() - 0.3) * F, F * (0.35 + 0.35 * r()))));
  } else if (m.foam === 'diffuse') {
    // une fine bordure et des embruns : des gouttes de plus en plus petites en s'éloignant
    let s = s0;
    while (s < tot) {
      const g = at(G, L, s);
      const rr = F * 0.22 * (0.5 + 0.5 * g.w) * (0.7 + 0.6 * r());
      pieces.push(poly(circle(g.p.x, g.p.y, rr, 12)));
      s += rr * 0.9;
    }
    const n = Math.round(14 + 50 * m.foamS);
    for (let k = 0; k < n; k++) {
      const t = Math.pow(r(), 0.5);
      const g = at(G, L, s0 + (tot - s0) * t);
      const far = Math.pow(r(), 1.4);
      const dist = F * (0.3 + 3.2 * far);
      const fwd = (r() - 0.25) * F * 2.2 * far;
      const rr = Math.max(0.004, F * 0.2 * (1 - 0.8 * far) * (0.4 + 0.8 * r()) * (0.4 + 0.6 * g.w));
      pieces.push(poly(circle(g.p.x + g.n.x * dist + g.d.x * fwd, g.p.y + g.n.y * dist + g.d.y * fwd, rr, 10)));
    }
  } else if (m.foam === 'volute') {
    // volutes (estampe japonaise) : des boucles qui montent du dos, passent par-dessus et s'enroulent vers l'avant,
    // de plus en plus grosses vers le bout de la lèvre, chevauchées ; des gouttes rondes jaillissent devant
    // chaque volute est un crochet qui monte du dos, passe par-dessus et s'enroule vers l'avant ;
    // sa longueur se règle en quarts de tour (½ tour : un simple crochet, 2 tours : une spirale)
    const volute = (g: Guide, rr: number, turns: number) => {
      const c = { x: g.p.x + g.n.x * rr * 0.45, y: g.p.y + g.n.y * rr * 0.45 };
      // départ en arrière et un peu en bas, puis par-dessus vers l'avant
      const back = Math.atan2(-g.d.y, -g.d.x);
      const up = Math.atan2(g.n.y, g.n.x);
      const dir = Math.sin(up - back) >= 0 ? 1 : -1;
      const th0 = back - dir * 0.35;
      const T = turns + 0.35;
      const pts: Pt[] = [];
      const N = Math.max(10, Math.round(14 * T));
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const th = th0 + dir * t * T;
        const rho = rr * (1 - 0.8 * t * Math.min(1, T / (2 * Math.PI)));
        pts.push({ x: c.x + Math.cos(th) * rho, y: c.y + Math.sin(th) * rho });
      }
      const ring = strand(pts, (t) => rr * (0.55 * Math.pow(1 - t, 0.7) + 0.08));
      if (ring.length) pieces.push(poly(ring));
      // le pied, pour que le crochet tienne à la vague
      pieces.push(poly(circle(g.p.x, g.p.y, rr * 0.45, 14)));
    };
    // tours (en quarts) et nombre de volutes, réglables
    const turns = (m.volT / 4) * 2 * Math.PI;
    const gap = 1.45 - 0.85 * m.volN;
    let s = s0;
    while (s < tot) {
      const g = at(G, L, s);
      const rr = F * (0.45 + 0.35 * r()) * (0.45 + 0.75 * g.w);
      volute(g, rr, turns * (0.85 + 0.3 * r()));
      s += rr * gap * (0.85 + 0.3 * r());
    }
    // au bout : une grosse volute et une plus petite qui retombe
    const tip = at(G, L, tot);
    volute(tip, F * 0.95, turns * 1.1);
    const drop = at(G, L, tot * 0.93);
    volute({ ...drop, n: { x: drop.d.x * 0.7 + drop.n.x * 0.3, y: drop.d.y * 0.7 + drop.n.y * 0.3 }, d: drop.d }, F * 0.55, turns);
    // gouttes
    const nd = Math.round(6 + 16 * m.foamS);
    for (let k = 0; k < nd; k++) {
      const g = at(G, L, s0 + (tot - s0) * Math.pow(r(), 0.4));
      const dist = F * (1.3 + 1.6 * r());
      const fwd = (r() - 0.2) * F * 1.5;
      pieces.push(poly(circle(g.p.x + g.n.x * dist + g.d.x * fwd, g.p.y + g.n.y * dist + g.d.y * fwd, F * (0.06 + 0.1 * r()), 10)));
    }
  } else if (m.foam === 'claw') {
    // ciselée : des griffes qui partent de la lèvre et se recourbent vers l'avant, parfois fourchues (Kanagawa)
    let s = s0;
    const finger = (g: Guide, len: number, wid: number, bend: number, out: Polygon[]) => {
      const pts: Pt[] = [];
      let dir = Math.atan2(g.n.y * 0.85 + g.d.y * 0.55, g.n.x * 0.85 + g.d.x * 0.55);
      let p = { x: g.p.x - g.n.x * wid * 0.6, y: g.p.y - g.n.y * wid * 0.6 };
      const N = 12;
      for (let k = 0; k <= N; k++) {
        pts.push(p);
        dir += (bend * Math.pow(k / N, 1.3)) / N * 3;
        p = { x: p.x + (Math.cos(dir) * len) / N, y: p.y + (Math.sin(dir) * len) / N };
      }
      const ring = strand(pts, (t) => wid * Math.pow(1 - t, 0.9) + 0.002);
      if (ring.length) out.push(poly(ring));
      return pts;
    };
    while (s < tot) {
      const g = at(G, L, s);
      const len = F * (1 + 1.4 * r()) * (0.5 + 0.6 * g.w);
      const wid = F * (0.32 + 0.2 * r()) * (0.6 + 0.4 * g.w);
      const pts = finger(g, len, wid, 0.8 + 0.8 * r(), pieces);
      // une griffe sur deux se fourche
      if (r() < 0.5 && pts.length > 6) {
        const q = pts[Math.round(pts.length * 0.45)]!;
        finger({ ...g, p: q }, len * 0.5, wid * 0.55, 1.4, pieces);
      }
      s += wid * (1.1 + 0.6 * r());
    }
  } else {
    // mousseuse : une bordure gonflée, trouée de bulles, avec quelques bulles détachées
    const outer: Pt[] = [];
    const innerE: Pt[] = [];
    const N = Math.max(12, Math.round((tot - s0) / (F * 0.08)));
    const lam = F * 0.55;
    for (let k = 0; k <= N; k++) {
      const s = s0 + ((tot - s0) * k) / N;
      const g = at(G, L, s);
      const f = frac(s / lam);
      const puff = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
      const th = F * (0.35 + 0.45 * puff) * (0.35 + 0.65 * g.w);
      outer.push({ x: g.p.x + g.n.x * th, y: g.p.y + g.n.y * th });
      const dn = Math.min(F * 0.45, g.room * 0.9) * (0.3 + 0.7 * g.w);
      innerE.push({ x: g.p.x - g.n.x * dn, y: g.p.y - g.n.y * dn });
    }
    pieces.push(poly([...outer, ...innerE.reverse()]));
    const tip = at(G, L, tot);
    pieces.push(poly(circle(tip.p.x, tip.p.y, F * 0.55)));
    const nb = Math.round(8 + 30 * m.foamS);
    for (let k = 0; k < nb; k++) {
      const g = at(G, L, s0 + (tot - s0) * Math.pow(r(), 0.6));
      const off = (r() - 0.35) * F * 0.6;
      const rr = F * (0.05 + 0.1 * r());
      holes.push(poly(circle(g.p.x + g.n.x * off, g.p.y + g.n.y * off, rr, 10)));
    }
    for (let k = 0; k < Math.round(nb / 2); k++) {
      const g = at(G, L, s0 + (tot - s0) * Math.pow(r(), 0.5));
      const dist = F * (0.9 + 1.4 * r());
      pieces.push(poly(circle(g.p.x + g.n.x * dist, g.p.y + g.n.y * dist, F * (0.06 + 0.12 * r()), 10)));
    }
  }
  return minus(union(...pieces), holes.length ? union(...holes) : NONE);
}

// --- les lignes ---

function linesOf(m: Morph, G: Guide[], o: One, D: number, r: () => number, roll?: number): Polygon[] {
  const out: Polygon[] = [];
  const L = lengths(G);
  // les traits s'arrêtent à mi-lèvre : au-delà elle est trop mince et trop courbée pour les porter
  const lipAt = G.findIndex((g) => g.room < o.h * 1.5);
  const lipFrom = lipAt > 0 ? L[lipAt]! : L[L.length - 1]!;
  const tot = lipFrom + (L[L.length - 1]! - lipFrom) * 0.7;
  const h = o.h;
  const trace = (s0: number, s1: number, depth: number, wid: number, frac?: number) => {
    const N = Math.max(6, Math.round(((s1 - s0) / tot) * 60));
    const pts: Pt[] = [];
    for (let k = 0; k <= N; k++) {
      const g = at(G, L, s0 + ((s1 - s0) * k) / N);
      // dans le rouleau, chaque trait garde sa part de l'épaisseur : parallèles au chemin, ils suivent l'enroulement
      const dd = frac !== undefined ? frac * Math.min(depth, g.room) : Math.min(depth, g.room * 0.6);
      pts.push({ x: g.p.x - g.n.x * dd, y: g.p.y - g.n.y * dd });
    }
    const ring = strand(pts, (t) => wid * Math.pow(Math.sin(Math.PI * t), 0.6));
    if (ring.length) out.push(poly(ring));
  };
  if (m.lines === 'print' && roll) {
    // estampe d'un rouleau : des bandes parallèles au dessus de l'eau, sur l'épaisseur de la lèvre (depth = cette épaisseur),
    // qui partent du dos et font le tour du cercle ; les plus profondes partent plus tard et s'arrêtent plus tôt
    const full = L[L.length - 1]!;
    const n = 5 + Math.round(6 * Math.min(1, h));
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / n;
      const s1 = full * (0.995 - 0.14 * f - 0.04 * r());
      const s0 = full * (0.08 + 0.4 * f + 0.12 * r());
      if (s1 > s0 + full * 0.1) trace(s0, s1, roll, ((roll * 0.8) / n) * (0.55 + 0.45 * (1 - f)), 0.08 + 0.78 * f);
    }
  } else if (m.lines === 'print') {
    // estampe : des traits fins qui suivent le dos et la lèvre, de plus en plus longs vers la crête
    // estampe : des bandes parallèles qui suivent le dos jusqu'à la lèvre, serrées près de la surface ;
    // les plus profondes s'arrêtent plus tôt, comme les couches d'eau d'une gravure
    const n = 5 + Math.round(7 * Math.min(1, h));
    for (let j = 0; j < n; j++) {
      const f = j / n;
      const depth = h * (0.05 + 0.45 * Math.pow(f, 1.2)) * (0.9 + 0.2 * r());
      const s1 = tot * (0.97 - 0.45 * f - 0.08 * r());
      const s0 = tot * (0.12 + 0.3 * f + 0.15 * r());
      if (s1 > s0 + tot * 0.1) trace(s0, s1, depth, (0.012 + 0.016 * Math.min(1, h)) * (1 - 0.4 * f));
    }
  } else if (m.lines === 'contour') {
    // un liseré qui suit tout le dessus, juste sous la surface (une frise)
    trace(tot * 0.04, tot * 0.97, h * 0.12 + 0.015, 0.02 + 0.015 * Math.min(1, h));
  } else if (m.lines === 'glint') {
    // reflets : de courts traits couchés, plus nombreux près de la surface
    const n = 3 + Math.round(4 * o.len);
    for (let k = 0; k < n; k++) {
      const x = o.x0 + o.len * r();
      const y = -o.h * 0.8 * Math.pow(r(), 0.7) * 0.6 + (D + o.h * 0.2) * Math.pow(r(), 2);
      const len = o.len * (0.06 + 0.18 * r());
      const w = 0.006 + 0.008 * r();
      out.push(poly(strand([{ x: x - len / 2, y }, { x, y: y - w * 0.3 }, { x: x + len / 2, y }], (t) => w * Math.sin(Math.PI * t) + 0.0005)));
    }
  }
  return out;
}

// --- le plan entier ---

interface Built {
  water: MultiPolygon;
  shade: MultiPolygon;
  foam: MultiPolygon;
  /** Seconde teinte de l'écume (le dessous des langues ramifiées), posée sur l'écume. */
  foamShade: MultiPolygon;
  lines: MultiPolygon;
  W: number;
  D: number;
  /** Crête de la plus grande vague (pour zoomer les bulles dessus). */
  big: [number, number, number, number];
}

function build(m: Morph, mo: Motion): Built {
  const { list, W } = suite(m, mo);
  const D = m.deep > 0 ? m.deep : 0.05 + 1.1 * m.depth;
  const water: MultiPolygon[] = [];
  const shade: Polygon[] = [];
  const foam: MultiPolygon[] = [];
  const foamShade: MultiPolygon[] = [];
  const lines: Polygon[] = [];
  let big: Built['big'] = [0, -1, 1, 0];
  let bigH = -1;
  // deux copies de la rangée (décalées d'une largeur), puis on garde la bande [0, W] : la rangée se raccorde d'un bord à l'autre
  const shift = mo.roll * W;
  for (const copy of [-W, 0]) {
    // la nappe sous les creux, sur toute la largeur (l'eau plate après la dernière vague comprise)
    const x0 = copy + shift;
    water.push([poly([{ x: x0, y: 0 }, { x: x0 + W, y: 0 }, { x: x0 + W, y: D }, { x: x0, y: D }])]);
    for (const o0 of list) {
      const o = { ...o0, x0: o0.x0 + copy + shift };
      if (o.x0 > W + 2 || o.x0 + o.len < -2) continue;
      const g = waveGeo(o, m.sharp);
      const r = rng(m.seed * 7919 + o.i * 131 + 7);
      const body = [...g.top.slice(0, g.crest + 1), ...g.front.slice(1), { x: o.x0 + o.len, y: D }, { x: o.x0, y: D }];
      water.push(g.lip ? union(poly(body), poly(g.lip)) : [poly(body)]);
      // le creux : une bande ombrée le long de la face et sous la lèvre
      if (m.shade > 0.01) {
        // dans un rouleau, l'ombre borde le tube sans noircir toute la lèvre
        const ws = (0.04 + 0.5 * m.shade) * o.h * (1 - 0.45 * g.roll);
        const face = g.front.slice(Math.min(g.faceFrom, g.front.length - 3));
        const strip: Pt[] = [];
        const back: Pt[] = [];
        face.forEach((p, k) => {
          const [a, b] = [face[Math.max(0, k - 1)]!, face[Math.min(face.length - 1, k + 1)]!];
          const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const t = k / (face.length - 1);
          const w = ws * Math.min(1, 0.25 + t * 4) * Math.pow(1 - t, 0.6);
          strip.push(p);
          back.push({ x: p.x - ((b.y - a.y) / l) * w, y: p.y + ((b.x - a.x) / l) * w });
        });
        shade.push(poly([...strip, ...back.reverse()]));
        if (g.lip) shade.push(poly([...g.spine.slice(g.lipFrom), ...g.inner.slice(g.lipFrom).reverse()]));
      }
      const G = skinOf(g, o.h);
      foam.push(...foamOf(m, G, o.h * o.foam, r, o.i, foamShade));
      lines.push(...linesOf(m, G, o, D, r, g.roll > 0.5 ? g.thick[0] : undefined));
      const cr = g.top[g.crest]!;
      if (copy === 0 && o.h > bigH) {
        bigH = o.h;
        big = [cr.x - o.h * 0.6, cr.y - o.h * 0.5, cr.x + o.h * 1.2, cr.y + o.h * 0.8];
      }
    }
  }
  const clip: MultiPolygon = [poly([{ x: 0, y: -50 }, { x: W, y: -50 }, { x: W, y: 50 }, { x: 0, y: 50 }])];
  const wat = inter(uni(water), clip);
  const fo = inter(uni(foam), clip);
  return {
    water: wat,
    shade: inter(shade.length ? union(...shade) : NONE, wat),
    foam: fo,
    foamShade: foamShade.length ? inter(uni(foamShade), fo) : NONE,
    lines: inter(lines.length ? union(...lines) : NONE, wat),
    W,
    D,
    big,
  };
}

const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));
function topOf(g: MultiPolygon): number {
  let y0 = Infinity;
  for (const pg of g) for (const [, y] of pg[0]!) y0 = Math.min(y0, y);
  return y0;
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${foamKey()}|${keyOf(m)}|${mo.swell}|${mo.brk}|${mo.roll}|${mo.swellOn}|${mo.boost ?? ''}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

/** Cadre du plan : la largeur de la rangée, du plus haut (repos, houle et déferlement au plus fort) au fond de l'eau. Il ne bouge pas pendant les gestes. */
const frames = new Map<string, { y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = `${foamKey()}|${keyOf(m)}`;
  let f = frames.get(key);
  if (!f) {
    const states: Motion[] = [REST, { ...REST, brk: 0.5, boost: true }];
    let y0 = Infinity;
    let W = 1;
    let D = 0.3;
    for (const s of states) {
      const b = built(m, s);
      y0 = Math.min(y0, topOf(b.water), topOf(b.foam));
      W = b.W;
      D = b.D;
    }
    y0 -= 0.03;
    f = { y0, w: W, h: D - y0 };
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

const SWELL_FRAMES = 24;
const BREAK_FRAMES = 20;
const ROLL_FRAMES = 48;
const q = (x: number, n: number) => Math.round(x * n) / n;

function motionOf(g: Progress, ctx: Context): Motion {
  const has = (id: string) => ctx.each(id).length > 0;
  const swellOn = has('swell');
  const swell = swellOn ? q(frac(g('swell')), SWELL_FRAMES) % 1 : 0;
  const brk = has('break') ? q(clamp01(g('break')), BREAK_FRAMES) : 0;
  const roll = has('roll') ? q(frac(g('roll')), ROLL_FRAMES) % 1 : 0;
  return { swell, brk: brk >= 1 ? 0 : brk, roll, swellOn };
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = morphOf(a);
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`wv|${foamKey()}|${part}|${keyOf(m)}|${mo.swell}|${mo.brk}|${mo.roll}|${mo.swellOn}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'water' ? b.water : part === 'shade' ? b.shade : part === 'foam' ? b.foam : part === 'foamShade' ? b.foamShade : part === 'lines' ? b.lines : uni([minus(b.water, b.lines), b.foam]);
    const rs = rings(geom).map((R) => R.map((p) => ({ x: (m.mirror ? f.w - p.x : p.x) / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0003, 30, false);
  });
}

/** Les bulles de l'écume, de l'enroulement, de la crête et des lignes zooment sur la crête de la plus grande vague. */
const FOCUS = new Set(['foam', 'foamS', 'volT', 'volN', 'foamR', 'foamJ', 'foamSeed', 'curl', 'sharp', 'lines', 'shade']);
function focus(a: Anim, key: string) {
  if (!FOCUS.has(key)) return undefined;
  const m = morphOf(a);
  const f = frameOf(m);
  const [x0, y0, x1, y1] = built(m, REST).big;
  const [l, r] = m.mirror ? [f.w - x1, f.w - x0] : [x0, x1];
  return { x: l / f.w, y: (y0 - f.y0) / f.h, w: (r - l) / f.w, h: (y1 - y0) / f.h };
}

const shape = (key: string, name: string, title: string, def: number): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });

const PRESETS: Preset[] = [
  { id: 'kanagawa', name: 'Kanagawa', set: { foam: 'claws', foamR: 0.5, foamJ: 0.6, lines: 'print', count: 3, height: 0.8, depth: 0.3, curl: 0.85, sharp: 0.3, foamS: 0.55, shade: 0.35, chaos: 0.6 } },
  { id: 'frieze', name: 'Frise', set: { foam: 'none', lines: 'contour', count: 4, height: 0.4, depth: 0.35, curl: 0.6, sharp: 0, foamS: 0.3, shade: 0.5, chaos: 0.25 } },
  { id: 'cartoon', name: 'Dessin animé', set: { foam: 'round', lines: 'contour', count: 2, height: 0.75, depth: 0.3, curl: 0.7, sharp: 0.1, foamS: 0.65, shade: 0.45, chaos: 0.5 } },
  { id: 'real', name: 'Mer réaliste', set: { foam: 'diffuse', lines: 'glint', count: 7, height: 0.22, depth: 0.45, curl: 0.12, sharp: 0.75, foamS: 0.35, shade: 0.4, chaos: 0.7 } },
  { id: 'surf', name: 'Lame de surf', set: { foam: 'froth', lines: 'glint', count: 1, height: 0.95, depth: 0.25, curl: 0.72, sharp: 0.2, foamS: 0.4, shade: 0.5, chaos: 0.2 } },
  { id: 'chop', name: 'Clapot', set: { foam: 'froth', lines: 'glint', count: 10, height: 0.1, depth: 0.3, curl: 0, sharp: 0.85, foamS: 0.25, shade: 0.2, chaos: 0.8 } },
];

/**
 * Vague tirée d'un tracé : chaque bosse du trait devient une vague (largeur, hauteur, place de la crête), le niveau des
 * creux est celui du trait, l'eau descend jusqu'au bas de la zone. Tracé de droite à gauche : la vague déferle vers la gauche.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const bumps = g.bumps.length ? g.bumps.map((b) => ({ ...b })) : [{ x0: ext.x0, x1: ext.x1, xc: (ext.x0 + ext.x1) / 2, yc: g.bounds.y0 }];
  // le départ du trait (côté où la vague commence) est collé au bout de la zone
  const order = g.reversed ? [...bumps].reverse() : bumps;
  if (g.reversed) order[0]!.x1 = ext.x1;
  else order[0]!.x0 = ext.x0;
  const lens = order.map((b) => Math.max(1e-6, b.x1 - b.x0));
  const L0 = lens.reduce((s, l) => s + l, 0) / lens.length;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const crest = order
    .slice(0, 12)
    .map((b, i) => {
      const pc = (b.xc - b.x0) / lens[i]!;
      return `${r3(lens[i]! / L0)},${r3(Math.max(0.02, (g.base - b.yc) / L0))},${r3(g.reversed ? 1 - pc : pc)}`;
    })
    .join(';');
  const set: Partial<Anim> = { count: Math.min(12, order.length), crest, deep: Math.max(0.05, (ext.y1 - g.base) / L0), span: (ext.x1 - ext.x0) / L0, mirror: g.reversed ? 1 : 0 };
  const f = frameOf(morphOf({ ...a, ...set }));
  const w = f.w * L0;
  return { set, box: { x: g.reversed ? ext.x1 - w : ext.x0, y: g.base + f.y0 * L0, w, h: f.h * L0 } };
}

export const wave: Generator = {
  kind: 'wave',
  name: 'Vague',
  cycle: 1,
  cycleName: 'Houle',
  cycleWhat: 'Une montée et une descente de la houle',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    {
      key: 'foam',
      name: 'Écume',
      type: 'choice',
      def: DEF.foam,
      reshape: true,
      options: [
        { id: 'none', name: 'Sans' },
        { id: 'round', name: 'Arrondie' },
        { id: 'diffuse', name: 'Diffuse' },
        { id: 'volute', name: 'Volutes' },
        { id: 'claw', name: 'Ciselée' },
        { id: 'claws', name: 'Griffes' },
        { id: 'talons', name: 'Serres' },
        { id: 'lace', name: 'Dentelle' },
        { id: 'froth', name: 'Mousseuse' },
      ],
    },
    {
      key: 'lines',
      name: 'Lignes',
      type: 'choice',
      def: DEF.lines,
      options: [
        { id: 'none', name: 'Sans' },
        { id: 'print', name: 'Estampe' },
        { id: 'contour', name: 'Liseré' },
        { id: 'glint', name: 'Reflets' },
      ],
    },
    { key: 'count', name: 'Vagues', title: 'Nombre de vagues sur ce plan', type: 'steps', min: 1, max: 12, def: DEF.count, reshape: true },
    shape('height', 'Hauteur', 'Hauteur des crêtes au-dessus des creux', DEF.height),
    shape('depth', 'Profondeur', 'Épaisseur d’eau sous les creux (le bas du plan)', DEF.depth),
    shape('curl', 'Enroulement', 'De la houle ronde à la lèvre qui s’enroule en tube', DEF.curl),
    shape('sharp', 'Crête', 'Crête ronde ou pointue (creux plats)', DEF.sharp),
    shape('foamS', 'Taille écume', 'Taille de l’écume sur les crêtes', DEF.foamS),
    { key: 'volT', name: 'Tours volutes', title: 'Écume en volutes : longueur de chaque crochet, en quarts de tour (2 = ½ tour, 4 = 1 tour, 8 = 2 tours)', type: 'steps', min: 1, max: 8, def: DEF.volT, reshape: true },
    shape('volN', 'Nb volutes', 'Écume en volutes : nombre de boucles le long de la crête (serrées ou espacées)', DEF.volN),
    shape('foamR', 'Ramification', 'Écume en griffes, serres ou dentelle : niveaux de doigts et nombre de doigts par griffe', DEF.foamR),
    shape('foamJ', 'Irrégularité', 'Écume en griffes, serres ou dentelle : griffes en grappes et trous le long de la crête, tailles qui varient (0 = régulier)', DEF.foamJ),
    { key: 'foamSeed', name: 'Graine écume', title: 'Écume en griffes, serres ou dentelle : autre tirage de l’écume seule (les vagues ne bougent pas)', type: 'steps', min: 1, max: 30, def: DEF.foamSeed, reshape: true },
    { key: 'shade', name: 'Creux', title: 'Largeur de la face ombrée et du dessous de la lèvre (pièce « Creux »)', type: 'range', min: 0, max: 1, def: DEF.shade },
    shape('chaos', 'Aléatoire', 'Écarts de largeur, de hauteur et d’enroulement d’une vague à l’autre', DEF.chaos),
    { key: 'seed', name: 'Graine', title: 'Autre tirage de la suite de vagues et de leur écume', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
    { key: 'mirror', name: 'Vers la gauche', title: 'Les vagues déferlent vers la gauche', type: 'check', on: 1, off: 0, def: DEF.mirror },
  ],
  gestures: () => [
    { id: 'swell', name: 'Houle', note: 'les vagues montent et descendent', loop: true, cycle: 1, start: false },
    { id: 'roll', name: 'Défilement', note: 'les vagues avancent (boucle sans saut)', loop: true, cycle: 4, start: false },
    { id: 'break', name: 'Déferlement', note: 'les lèvres plongent puis reviennent', len: 0.5, start: false },
  ],
  parts: [
    { id: 'water', name: 'Eau', tint: 0 },
    { id: 'shade', name: 'Creux', tint: 1 },
    { id: 'foam', name: 'Écume', tint: 2 },
    { id: 'lines', name: 'Lignes', tint: 2 },
    // écumes ramifiées : le dessous des langues et de l'artère, dans une seconde teinte (vide pour les autres écumes)
    { id: 'foamShade', name: 'Écume ombrée', tint: 1 },
  ],
  cut,
  focus,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert, à peu près horizontal et ondulé ; l'eau va du trait jusqu'à la marge basse
  gesture: { input: 'open', extent: 'down', rules: ['horizontal', 'wavy'] },
  fromGesture,
  hint: 'style, nombre de vagues, hauteur, enroulement, écume se règlent ensuite ; un plan par forme, superposez-en pour la perspective',
  size: 0.8,
};

/** Cadre droit (unités) : largeur, haut, bas du sol ; le pied à y = 0 (forme posée sur un chemin, along.ts). */
export function lineOf(a: Anim) {
  const f = frameOf(morphOf(a));
  return { w: f.w, y0: f.y0, D: f.h + f.y0 };
}
