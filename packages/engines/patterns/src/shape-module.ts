import { assemble, flatPieces, type Pieces } from './assemble';
import { evaluate, type Expr, type Vars } from './expr';
import type { Pt } from '@ftd/shape-kit/types';
import { runModule, type Drawn, type ModuleDef, type Registry } from './pattern';
import { polyline, type LineRepere } from '@ftd/shape-kit/scatter';

/*
 * Formes décrites en patterns (pattern.ts), prêtes à poser : une description complète (réglages exposés, chemin de départ,
 * module et patterns, pièces, trait d'encre), son déploiement sur un chemin (une ligne droite, ou un trait dessiné et ses
 * bosses), son rendu en pièces (assemble.ts) et la lecture d'un geste à main levée qui la fait naître.
 * Ce sont des données : une description venue d'ailleurs ne peut que calculer (formules sans eval, expr.ts).
 */

export interface ParamDef {
  key: string;
  name: string;
  title?: string;
  min: number;
  max: number;
  def: number;
  step?: number;
}

export interface ShapeModule {
  id: string;
  name: string;
  /** Réglages exposés ; les formules les lisent par leur clé, avec `seed` (graine), `detail` (1…4) et `time` (0..1, une boucle). */
  params: ParamDef[];
  /** Longueur du chemin de départ (une ligne horizontale) quand aucun tracé n'est donné ; un tracé y est ramené. */
  base: Expr;
  module: ModuleDef;
  patterns: Registry;
  /** Ordre des pièces, du fond vers le dessus. */
  pieces: string[];
  /**
   * Rendu assemblé (une gravure) : chaque ensemble devient un seul chemin cerné d'un trait (`width`, en unités du dessin ; la
   * formule peut lire `L`, la longueur du chemin de départ), lissé aux jonctions sur `smooth`. Absent : un aplat réuni par pièce.
   */
  outline?: { width: Expr; piece: string; smooth?: Expr };
  /** Pièce de la nappe du fond (les bandes `under`) : le fond du rendu assemblé. */
  ground?: string;
  /** Plafond d'instances posées. */
  max?: number;
}

/** Une ancre sur le chemin de départ : sa place (0..1 le long du chemin) et sa taille. */
export interface Anchor {
  s: number;
  size: number;
}
/** Ce qu'un geste apporte : le chemin de départ (dans les unités de la description) et ses ancres. */
export interface Start {
  base?: Pt[];
  anchors?: Anchor[];
}

export interface Grown {
  drawn: Drawn;
  /** Le chemin de départ et sa longueur. */
  base: Pt[];
  width: number;
  /** Les réglages lus au déploiement. */
  env: Vars;
}

const NONE = { rnd: () => 0, rw: () => 0 };
/** Les réglages d'une description : ceux donnés, sinon ceux de départ, puis graine, détail et temps. */
export function valuesOf(def: ShapeModule, values: Record<string, number> = {}): Vars {
  const v: Vars = { seed: 1, detail: 3, time: 0 };
  for (const p of def.params) v[p.key] = values[p.key] ?? p.def;
  for (const k of ['seed', 'detail', 'time']) if (values[k] !== undefined) v[k] = values[k]!;
  return v;
}

/**
 * Déploie une description sur son chemin de départ (le tracé donné, ou une ligne horizontale de la longueur prévue) :
 * le module pose ses briques, les patterns se déploient récursivement jusqu'au détail demandé.
 * Les formules lisent aussi `unit` et `L` (longueur du chemin), `low` (son point le plus bas), `anchors` (nombre d'ancres)
 * et les fonctions `anchor(k)` (place de l'ancre k, 0..1) et `anchorSize(k)`.
 */
export function grow(def: ShapeModule, values: Record<string, number> = {}, start: Start = {}): Grown {
  const P = valuesOf(def, values);
  const flat = Math.max(0.1, evaluate(def.base, P, NONE));
  const base = start.base && start.base.length > 1 ? start.base : Array.from({ length: 65 }, (_, k) => ({ x: (flat * k) / 64, y: 0 }));
  const guide = polyline(base);
  const W = guide.length;
  const anchors = start.anchors ?? [];
  const env: Vars = { ...P, unit: W, L: W, low: Math.max(...base.map((p) => p.y)), anchors: anchors.length };
  const pick = (k: number) => anchors[Math.max(0, Math.min(anchors.length - 1, Math.round(k)))];
  const drawn = runModule(def.module, guide, {
    frame: (f: LineRepere) => ({ px: f.p.x, py: f.p.y, dx: f.t.x, dy: f.t.y, nx: f.n.x, ny: f.n.y }),
    inputs: env,
    seed: Math.round(P.seed!),
    registry: def.patterns,
    fn: { anchor: (k) => pick(k)?.s ?? 0, anchorSize: (k) => pick(k)?.size ?? 0 },
    max: def.max ?? 1500,
  });
  return { drawn, base, width: W, env };
}

/** Le rendu en pièces d'une forme déployée : assemblé (gravure) si la description le demande, sinon un aplat par pièce. */
export function render(def: ShapeModule, g: Grown): Pieces {
  if (!def.outline) return flatPieces(g.drawn.parts);
  const e = { ...g.env, L: g.width };
  const o = def.outline;
  return assemble(g.drawn.parts, def.pieces, { width: evaluate(o.width, e, NONE), piece: o.piece, smooth: o.smooth === undefined ? 0 : evaluate(o.smooth, e, NONE) }, def.ground);
}

// --- geste : d'un trait dessiné à main levée à une forme générée ---

export type Allure = 'houle' | 'trait' | 'boucle';

/** Une bosse d'une houle : son sommet, sa hauteur au-dessus de la ligne des creux, sa largeur d'un creux à l'autre. */
export interface Bump {
  x: number;
  y: number;
  height: number;
  width: number;
}

export interface Gesture {
  allure: Allure;
  /** Zone couverte par le trait. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Le trait, rééchantillonné et adouci, de gauche à droite pour une houle. */
  path: Pt[];
  /** Houle : la ligne des creux (le niveau de la surface), et les bosses de gauche à droite. */
  baseline: Pt[];
  bumps: Bump[];
}

const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const lengthOf = (pts: Pt[]) => pts.reduce((s, p, k) => (k ? s + dist(pts[k - 1]!, p) : 0), 0);

/** `n` points à pas régulier le long d'un trait. */
export function resample(pts: Pt[], n: number): Pt[] {
  const L = lengthOf(pts);
  if (pts.length < 2 || !(L > 0)) return pts.slice();
  const out: Pt[] = [pts[0]!];
  let [k, done] = [1, 0];
  for (let i = 1; i < n - 1; i++) {
    const want = (L * i) / (n - 1);
    while (k < pts.length - 1 && done + dist(pts[k - 1]!, pts[k]!) < want) done += dist(pts[k - 1]!, pts[k++]!);
    const seg = dist(pts[k - 1]!, pts[k]!) || 1;
    const u = (want - done) / seg;
    out.push({ x: pts[k - 1]!.x + (pts[k]!.x - pts[k - 1]!.x) * u, y: pts[k - 1]!.y + (pts[k]!.y - pts[k - 1]!.y) * u });
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** Adoucit un trait ouvert (ses bouts restent en place). */
function smooth(pts: Pt[], passes: number): Pt[] {
  let cur = pts;
  for (let k = 0; k < passes; k++) cur = cur.map((p, i) => (i === 0 || i === cur.length - 1 ? p : { x: (cur[i - 1]!.x + 2 * p.x + cur[i + 1]!.x) / 4, y: (cur[i - 1]!.y + 2 * p.y + cur[i + 1]!.y) / 4 }));
  return cur;
}

/** Hauteur d'une ligne brisée à l'abscisse x (ses points vont de gauche à droite). */
function yAt(line: Pt[], x: number): number {
  if (x <= line[0]!.x) return line[0]!.y;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1]!, line[k]!];
    if (x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1);
  }
  return line[line.length - 1]!.y;
}

/** Lit un trait dessiné : sa zone, son allure, et pour une houle ses bosses et sa ligne des creux. */
export function readGesture(raw: Pt[]): Gesture {
  let path = smooth(resample(raw, 160), 3);
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  const L = lengthOf(path);
  const none = { box, path, baseline: [], bumps: [] };
  if (path.length < 3 || !(L > 0)) return { allure: 'trait', ...none };
  if (dist(path[0]!, path[path.length - 1]!) < 0.2 * Math.hypot(w, h) && L > 2 * Math.hypot(w, h)) return { allure: 'boucle', ...none };
  // une houle avance d'un bord à l'autre sans trop revenir sur ses pas, plus large que haute
  const travel = path.reduce((s, p, k) => (k ? s + Math.abs(p.x - path[k - 1]!.x) : 0), 0);
  if (!(w > 1.3 * h) || travel > 1.5 * w) return { allure: 'trait', ...none };
  if (path[0]!.x > path[path.length - 1]!.x) path = path.slice().reverse();
  // sommets et creux : on ne retient un retournement que s'il dépasse un seuil (le tremblé de la main ne compte pas)
  const th = 0.15 * h;
  const turns: { k: number; top: boolean }[] = [];
  let [lo, hi, dir] = [0, 0, 0];
  path.forEach((p, k) => {
    if (p.y < path[lo]!.y) lo = k;
    if (p.y > path[hi]!.y) hi = k;
    // y vers le bas : un sommet est un minimum de y
    if (dir >= 0 && p.y > path[lo]!.y + th) {
      turns.push({ k: lo, top: true });
      [dir, hi] = [-1, k];
    } else if (dir <= 0 && p.y < path[hi]!.y - th) {
      if (dir < 0 || hi > 0) turns.push({ k: hi, top: false });
      [dir, lo] = [1, k];
    }
  });
  const tops = turns.filter((t) => t.top && t.k > 0 && t.k < path.length - 1);
  if (!tops.length) return { allure: 'trait', ...none };
  // la ligne des creux : les creux, et les deux bouts ramenés au niveau du creux voisin s'ils sont sur une pente
  const dips = turns.filter((t) => !t.top).map((t) => path[t.k]!);
  const [first, last] = [path[0]!, path[path.length - 1]!];
  const near = (p: Pt) => dips.reduce((best, d) => (Math.abs(d.x - p.x) < Math.abs(best.x - p.x) ? d : best), dips[0] ?? p);
  const knots = [{ x: first.x, y: Math.max(first.y, dips.length ? near(first).y : first.y) }, ...dips.filter((d) => d.x > first.x && d.x < last.x), { x: last.x, y: Math.max(last.y, dips.length ? near(last).y : last.y) }].sort((a, b) => a.x - b.x);
  const baseline = smooth(resample(knots, 48), 6);
  const bumps = tops.map((t): Bump => {
    const p = path[t.k]!;
    const left = [...knots].reverse().find((q) => q.x < p.x) ?? knots[0]!;
    const right = knots.find((q) => q.x > p.x) ?? knots[knots.length - 1]!;
    return { x: p.x, y: p.y, height: Math.max(0, yAt(baseline, p.x) - p.y), width: right.x - left.x };
  });
  return { allure: 'houle', box, path, baseline, bumps: bumps.filter((b) => b.height > th * 0.5) };
}

/** Les descriptions compatibles avec chaque allure (par identifiant), la première par défaut. */
export function compatible(g: Gesture, defs: Record<string, ShapeModule & { allure?: Allure }>): string[] {
  return Object.values(defs)
    .filter((d) => d.allure === g.allure)
    .map((d) => d.id);
}

/** Une forme prête à être déployée sur un geste : la description, le départ tiré du geste, et le retour vers la page. */
export interface Materialized {
  def: ShapeModule;
  values: Record<string, number>;
  start: Start;
  /** Des unités de la description vers celles du dessin. */
  toPage: (p: Pt) => Pt;
}

/**
 * Le réglage de base : le geste est mis à l'échelle de la description (sa largeur ou sa longueur devient celle du chemin
 * de départ prévu), et chaque bosse devient une ancre. La taille d'une ancre est calée sur une forme d'essai : on mesure
 * de combien la forme ancrée s'élève et avance pour une taille de 1, et on en déduit la taille qui atteint le sommet dessiné.
 */
export function materialize(g: Gesture, def: ShapeModule, values: Record<string, number> = {}): Materialized {
  const unit = evaluate(def.base, valuesOf(def, values), NONE);
  if (g.allure === 'houle') {
    const k = unit / (g.box.x1 - g.box.x0 || 1);
    const o = { x: g.box.x0, y: g.box.y1 };
    const to = (p: Pt) => ({ x: (p.x - o.x) * k, y: (p.y - o.y) * k });
    const base = g.baseline.map(to);
    // forme d'essai : une seule ancre de taille 1 sur une ligne droite
    const probe = grow(def, { ...values, detail: 1 }, { base: [{ x: 0, y: 0 }, { x: 8, y: 0 }], anchors: [{ s: 0.5, size: 1 }] });
    const pts = probe.drawn.parts.filter((p) => p.depth === 0 && !p.under && !p.mark).flatMap((p) => p.ring);
    const top = pts.reduce<Pt | undefined>((best, p) => (!best || p.y < best.y ? p : best), undefined);
    const [rise, reach] = top ? [Math.max(0.05, -top.y), top.x - 4] : [1, 0];
    const total = base.reduce((s, p, i) => (i ? s + dist(base[i - 1]!, p) : 0), 0) || 1;
    const sOf = (x: number) => {
      let run = 0;
      for (let i = 1; i < base.length; i++) {
        const [a, b] = [base[i - 1]!, base[i]!];
        if (x <= b.x) return (run + dist(a, b) * Math.max(0, (x - a.x) / (b.x - a.x || 1))) / total;
        run += dist(a, b);
      }
      return 1;
    };
    const anchors = g.bumps.map((b) => {
      const size = (b.height * k) / rise;
      return { s: Math.max(0, Math.min(1, sOf((b.x - o.x) * k - reach * size))), size };
    });
    return { def, values, start: { base, anchors }, toPage: (p) => ({ x: p.x / k + o.x, y: p.y / k + o.y }) };
  }
  // un trait : il devient le chemin de départ tel quel, à la longueur prévue par la description
  const k = unit / (lengthOf(g.path) || 1);
  const o = g.path[0]!;
  return { def, values, start: { base: g.path.map((p) => ({ x: (p.x - o.x) * k, y: (p.y - o.y) * k })) }, toPage: (p) => ({ x: p.x / k + o.x, y: p.y / k + o.y }) };
}

export interface Refined {
  grown: Grown;
  pieces: Pieces;
  /** Niveau de détail atteint, et le temps pris par chaque étape (ms). */
  detail: number;
  steps: number[];
}

/**
 * Enrichit par étapes dans un temps accordé : niveau 1 (l'allure), puis 2, 3… Avant chaque étape on estime son coût
 * d'après la précédente ; si elle ne tient pas dans le temps restant, on s'arrête sur la dernière étape finie.
 * Une image fixe reçoit un temps large, une image d'animation un temps court : elle aura moins de détail.
 */
export function refine(m: Materialized, budgetMs: number, maxDetail = 4, now: () => number = () => performance.now()): Refined {
  const t0 = now();
  const steps: number[] = [];
  let best: Refined | null = null;
  for (let detail = 1; detail <= maxDetail; detail++) {
    const last = steps[steps.length - 1];
    if (best && last !== undefined && now() - t0 + last * 2.5 > budgetMs) break;
    const a = now();
    const grown = grow(m.def, { ...m.values, detail }, m.start);
    const p = render(m.def, grown);
    steps.push(now() - a);
    best = { grown, pieces: p, detail, steps: [...steps] };
  }
  return best!;
}
