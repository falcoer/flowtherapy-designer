import { evaluate, type Draws, type Expr, type Vars } from './expr';
import type { Pt } from '@ftd/shape-kit/types';
import { mix, rng, scatterAlong, seedsOf, type Guide, type Seeds } from '@ftd/shape-kit/scatter';

/**
 * Patterns : des motifs enregistrables, posés le long d'un contour par la répartition commune
 * (scatter.ts). Tout est décrit par des données (aucun code libre) :
 *
 * - un **pattern** est un gabarit (formes dans le repère local du point où il est posé : cercles,
 *   traits effilés le long d'un chemin polaire ou d'une marche), ses règles de variation (des
 *   variables calculées par des formules, expr.ts, avec leur part d'aléa) et ses sous-patterns
 *   (une fourche au milieu d'une griffe, des gouttes au bout…) ;
 * - un **module** assemble des briques : répétition le long du contour (`along`), instances posées
 *   à une abscisse (`at`, n fois), bande continue le long du contour (`band`).
 *
 * Les instances ne gardent que le nom de leur pattern : modifier le pattern dans le registre
 * modifie toutes ses copies au prochain rendu.
 *
 * Repère d'un point du contour (variables) : px py (position), dx dy (tangente), nx ny (normale),
 * s (abscisse), et ce que le guide y ajoute (w, room… pour la vague).
 */

export type Pair = readonly [Expr, Expr];
export type Lets = ReadonlyArray<readonly [string, Expr]>;
/** Repère surchargé (pour une instance posée ailleurs que sur le contour, ou tournée). */
export type FrameOver = Partial<Record<'px' | 'py' | 'dx' | 'dy' | 'nx' | 'ny', Expr>>;

/** Chemin : polaire (t = k/n, k = 0…n) ou marche (n pas, l'angle `a` tourne de `da` à chaque pas). */
export type PathDef = { polar: { n: Expr; cx: Expr; cy: Expr; th: Expr; rho: Expr } } | { walk: { n: Expr; x: Expr; y: Expr; a: Expr; da: Expr; vx: Expr; vy: Expr } };

/**
 * Membre : une colonne qui part du point de pose et tourne selon son profil, avec une épaisseur le long de son parcours
 * (une lame de vague, une barbe de plume). Longueurs en parts de `size`. Les formules du profil, des bandes et de
 * l'épaisseur lisent `x` (0 au pied, 1 au bout) en plus des variables de l'instance.
 */
export interface LimbDef {
  /** Longueur, en unités du dessin. */
  size: Expr;
  /** Direction de départ, en degrés, de la direction du repère vers sa normale (90 = droit vers l'extérieur). */
  angle?: Expr;
  /** Épaisseur à la base, en parts de la longueur. */
  width: Expr;
  /** Profil : de combien le membre a tourné (degrés) à la place `x` ; le sens peut changer en route (dos creusé, lèvre qui déferle). */
  turn?: Expr;
  /** Effilement : 0 = épaisseur constante, 1 = en pointe droite, < 1 = bout rond, > 1 = pointe fine. */
  taper?: Expr;
  /** Épaisseur au pied, en part de `width` (0 = part d'une pointe ; > 1 = s'évase, comme une vague qui sort de l'eau). */
  foot?: Expr;
  /** Racine : le membre se prolonge en arrière de son pied (en parts de sa taille) pour que la réunion avec son porteur absorbe la jonction. */
  root?: Expr;
  /** Raccord au pied : il s'élargit en rejoignant son porteur (0 = angle vif) ; `filletSide` : les deux côtés, ou l'extérieur seul. */
  fillet?: Expr;
  filletSide?: 'out' | 'both';
  /** Nombre de pas de la colonne à pleine finesse (32 par défaut) ; une petite forme en prend moins (la finesse suit `size / unit`). */
  n?: Expr;
  /** Traits intérieurs qui suivent le membre (stries d'une gravure) : nombre, épaisseur (parts de la taille), part couverte au moins. */
  ribs?: { n: Expr; width: Expr; span?: Expr; piece: string };
  /**
   * Bandes : le membre est une nappe, ses bandes en sont les lignes. Chacune court de `from` à `to` (0 au pied, 1 au bout) à une
   * place `at` de son épaisseur (−1 = bord intérieur, 1 = bord extérieur), sur une largeur `width` (parts de la demi-épaisseur).
   */
  bands?: ReadonlyArray<{ at: Expr; width: Expr; from?: Expr; to?: Expr; piece: string }>;
}

/**
 * `piece` : la forme est une pièce nommée du dessin (rendu en pièces, assemble.ts) au lieu d'une forme pleine/trou/ombre ;
 * elle garde sa couche (`layer` de qui la pose) et son ensemble.
 */
export type ShapeDef =
  /** Disque : centre, rayon, nombre de côtés. */
  | { circle: readonly [Expr, Expr, Expr]; seg?: number; hole?: boolean; shade?: boolean; piece?: string }
  /** Trait effilé le long d'un chemin ; `width` en fonction de t (0 → 1 le long du trait). */
  | { strand: PathDef; width: Expr; hole?: boolean; shade?: boolean; piece?: string }
  /** Membre profilé (voir LimbDef) : il devient le chemin des enfants, qui peuvent s'y poser de côté (`on`). */
  | { limb: LimbDef; piece?: string };

/** Pose des copies d'un enfant le long du dernier chemin du parent (un membre, un trait), comme des barbes sur une tige. */
export interface OnDef {
  /** Plage (0 au pied, 1 au bout) : les copies s'y répartissent à pas égal (une seule copie : à `to`). */
  from?: Expr;
  to?: Expr;
  /** Décalage le long du chemin, après les variables de la copie (lit `gap`, l'écart entre deux copies). */
  shift?: Expr;
  /** Côté : extérieur (la normale), intérieur, les deux en alternance, ou l'axe. */
  side?: 'out' | 'in' | 'both' | 'axis';
  /** Écart au bord, vers l'extérieur (lu après les réglages : peut lire `size`). */
  lift?: Expr;
}

export interface ChildDef {
  /** Condition (évaluée avant tout le reste de l'enfant) ; l'enfant voit `depth`, `npts`, ptx(i) / pty(i) du dernier chemin, et son angle pang(i). */
  when?: Expr;
  /** Nombre de copies de l'enfant (1 par défaut) : chacune voit son numéro `j` et le total `J` (les doigts d'une griffe). */
  n?: Expr;
  /** Variables de la copie, calculées avant son repère et ses réglages (un tirage partagé par les deux). */
  vars?: Lets;
  pattern: string;
  frame?: FrameOver;
  args?: Readonly<Record<string, Expr>>;
  /**
   * Copies posées le long du chemin du parent : chacune voit `s` (sa place, 0..1), `u` (son rang de 0 à 1), `W` (l'épaisseur
   * du parent à cet endroit) et `L` (la longueur du parent). Son repère est ce point, tangente le long du chemin.
   */
  on?: OnDef;
  /** Après les réglages : la copie n'est gardée que si c'est vrai (une forme trop petite). */
  keep?: Expr;
  /** Couche de la copie (rendu en pièces) ; absente : celle du parent. */
  layer?: Expr;
}

export interface PatternDef {
  id: string;
  name: string;
  /** Réglages reçus de qui le pose. */
  args?: readonly string[];
  /** Variables de l'instance, calculées dans l'ordre. */
  vars?: Lets;
  shapes: readonly ShapeDef[];
  children?: readonly ChildDef[];
}

/** Pose d'un pattern : réglages calculés dans le repère du point, avant le pattern. */
interface Put {
  vars?: Lets;
  pattern: string;
  args?: Readonly<Record<string, Expr>>;
  frame?: FrameOver;
  /** Couche de l'instance (rendu en pièces), 0 par défaut. */
  layer?: Expr;
  /** Toutes les instances de la brique forment un seul ensemble (rendu en pièces) ; sinon une par instance. */
  together?: boolean;
}
export type BrickDef =
  /** Répétition le long du contour : de `from` à `to`, pas `step` (calculé après l'instance, peut lire ses variables). */
  | { along: Put & { from?: Expr; to?: Expr; step: Expr } }
  /** `n` instances (1 par défaut), chacune à l'abscisse `s` (qui peut être tirée au hasard). */
  | { at: Put & { s: Expr; n?: Expr } }
  /** Bande continue : n+1 points d'abscisse `s` (selon k et N), bord `a` et bord `b`, refermée. */
  | {
      band: {
        n: Expr;
        s: Expr;
        vars?: Lets;
        a: Pair;
        b: Pair;
        hole?: boolean;
        shade?: boolean;
        /** Pièce nommée (rendu en pièces). `under` : la bande appartient à la nappe du fond (l'eau sous la ligne de base, ses bandes). */
        piece?: string;
        under?: boolean;
      };
    };

/** Constante du module, ou recherche d'une abscisse : on avance de `step` tant que `while` est vrai au point. */
export type ConstDef = readonly [string, Expr] | { seek: string; from?: Expr; while: Expr; step: Expr };

export interface ModuleDef {
  id: string;
  name: string;
  consts?: readonly ConstDef[];
  bricks: readonly BrickDef[];
  /**
   * Chaque enfant tire son aléa dans sa propre suite (dérivée de celle de son parent, de son rang et de son numéro) au lieu de
   * la suite partagée de l'instance : ajouter un niveau de détail ne change pas le tirage de ce qui était déjà là.
   */
  keyed?: boolean;
}

export type Registry = Readonly<Record<string, PatternDef>>;

/** Une instance posée : son pattern (par nom, donc liée à son gabarit), sa brique, son numéro et son abscisse. */
export interface Instance {
  pattern: string;
  brick: number;
  k: number;
  s: number;
  depth: number;
}

/** Une forme posée dans une pièce nommée : aplat (ou trait intérieur, `mark`), sa couche, son ensemble, son niveau. */
export interface Part {
  ring: Pt[];
  piece: string;
  /** Trait intérieur (bande, strie) : il reste dans l'aplat de son ensemble. */
  mark: boolean;
  /** La nappe du fond (et ses bandes). */
  under: boolean;
  layer: number;
  group: number;
  depth: number;
}

export interface Drawn {
  pieces: Pt[][];
  holes: Pt[][];
  /** Formes de la seconde teinte (`shade`) : l'ombre posée sur les pièces, à part pour être peinte d'une autre couleur. */
  shades: Pt[][];
  instances: Instance[];
  /** Formes rangées en pièces nommées (`piece`). */
  parts: Part[];
  /** Le plafond d'instances (RunOpts.max) a coupé le déploiement. */
  capped: boolean;
}

/** Disque à n côtés. */
export function circle(cx: number, cy: number, r: number, n = 18): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n;
    return { x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) };
  });
}
/** Un trait effilé autour d'une suite de points (largeur `w(t)`, t de 0 à 1 le long du trait). */
export function strand(pts: Pt[], w: (t: number) => number): Pt[] {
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

export interface RunOpts<F> {
  /** Variables d'un point du contour (au moins px py dx dy nx ny). */
  frame: (f: F) => Vars;
  /** Réglages du module (lus par les formules). */
  inputs: Vars;
  /** Mode historique : une seule suite pour tout. */
  rand?: () => number;
  /** Sinon : graine (trois suites dérivées) ou les trois graines. */
  seed?: number | Seeds;
  registry: Registry;
  /** Fonctions offertes aux formules (les ancres d'un geste…). */
  fn?: Record<string, (...a: number[]) => number>;
  /** Plafond d'instances posées. */
  max?: number;
}

const sub = (v: Vars, more?: Vars): Vars => Object.assign(Object.create(v) as Vars, more);

/** Le dernier chemin d'une instance, offert à ses enfants : points, direction, normale (côté extérieur) et demi-épaisseur. */
interface Track {
  pts: Pt[];
  d: Pt[];
  n: Pt[];
  half: number[];
  /** Longueur du chemin. */
  len: number;
}
function trackOf(pts: Pt[], half?: number[], d?: Pt[], n?: Pt[]): Track {
  const N = pts.length;
  const dd: Pt[] = [];
  const nn: Pt[] = [];
  let len = 0;
  pts.forEach((p, i) => {
    if (i) len += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
    if (d && n) return;
    const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(N - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    dd.push({ x: (b.x - a.x) / l, y: (b.y - a.y) / l });
    nn.push({ x: (b.y - a.y) / l, y: -(b.x - a.x) / l });
  });
  return { pts, d: d ?? dd, n: n ?? nn, half: half ?? pts.map(() => 0), len };
}
/** Repère à la place s (0..1) d'un chemin, sur le côté demandé (1 extérieur, −1 intérieur, 0 l'axe), et l'épaisseur là. */
function trackAt(t: Track, s: number, side: 1 | -1 | 0): { p: Pt; d: Pt; n: Pt; w: number } {
  const N = t.pts.length;
  if (N < 2) return { p: t.pts[0] ?? { x: 0, y: 0 }, d: { x: 1, y: 0 }, n: { x: 0, y: -1 }, w: 0 };
  const x = Math.max(0, Math.min(1, s)) * (N - 1);
  const k = Math.min(N - 2, Math.floor(x));
  const u = x - k;
  const lerp = (a: Pt, b: Pt) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  const h = t.half[k]! + (t.half[k + 1]! - t.half[k]!) * u;
  const p = lerp(t.pts[k]!, t.pts[k + 1]!);
  const d = lerp(t.d[k]!, t.d[k + 1]!);
  const n0 = lerp(t.n[k]!, t.n[k + 1]!);
  const n = side === -1 ? { x: -n0.x, y: -n0.y } : n0;
  return { p: side === 0 ? p : { x: p.x + n.x * h, y: p.y + n.y * h }, d, n, w: 2 * h };
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Un membre posé dans le repère `f` (voir LimbDef) : son contour, son chemin, ses traits intérieurs. */
function limbOf(L: LimbDef, f: Vars, e: Vars, d: Draws): { ring: Pt[]; track: Track; marks: { piece: string; ring: Pt[] }[] } {
  const val = (x: Expr | undefined, def: number) => (x === undefined ? def : evaluate(x, e, d));
  const size = Math.max(0, val(L.size, 0));
  const width = val(L.width, 0.3) * size;
  const taper = Math.max(0, val(L.taper, 1));
  const foot = Math.max(0, Math.min(4, val(L.foot, 1)));
  const fillet = Math.max(0, Math.min(2, val(L.fillet, 0)));
  const a0 = rad(val(L.angle, 90));
  // une petite forme n'a pas besoin d'autant de points qu'une grande : sa finesse suit sa taille dans l'ensemble
  const unit = e.unit ?? size;
  const fine = Math.max(0.3, Math.min(1, 0.3 + (3 * size) / (unit || size || 1)));
  const N = Math.max(4, Math.min(64, Math.round(val(L.n, 32) * fine)));
  const along = sub(e, { x: 0 });
  const [fd, fn] = [{ x: f.dx!, y: f.dy! }, { x: f.nx!, y: f.ny! }];
  const pts: Pt[] = [];
  const ds: Pt[] = [];
  const ns: Pt[] = [];
  const half: number[] = [];
  // le raccord n'élargit que le contour : les enfants se posent sur l'épaisseur vraie
  const flare: number[] = [];
  let p = { x: f.px!, y: f.py! };
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    along.x = u;
    const a = a0 - (L.turn === undefined ? 0 : rad(evaluate(L.turn, along, d)));
    const dir = { x: fd.x * Math.cos(a) + fn.x * Math.sin(a), y: fd.y * Math.cos(a) + fn.y * Math.sin(a) };
    const nor = { x: -fd.x * Math.sin(a) + fn.x * Math.cos(a), y: -fd.y * Math.sin(a) + fn.y * Math.cos(a) };
    if (k) p = { x: p.x + (dir.x * size) / N, y: p.y + (dir.y * size) / N };
    pts.push(p);
    ds.push(dir);
    ns.push(nor);
    // l'épaisseur : pleine (ou réduite au pied) puis effilée jusqu'au bout
    const v = Math.min(1, u / 0.3);
    const rise = foot === 1 ? 1 : foot + (1 - foot) * v * (2 - v);
    half.push((width / 2) * rise * (taper > 0 ? Math.pow(1 - u, taper) : 1));
    flare.push(fillet && u < 0.25 ? (width / 2) * fillet * Math.pow(1 - u / 0.25, 4) : 0);
  }
  const both = L.filletSide !== 'out';
  const outer = pts.map((q, k) => ({ x: q.x + ns[k]!.x * (half[k]! + flare[k]!), y: q.y + ns[k]!.y * (half[k]! + flare[k]!) }));
  const inner = pts.map((q, k) => ({ x: q.x - ns[k]!.x * (half[k]! + (both ? flare[k]! : 0)), y: q.y - ns[k]!.y * (half[k]! + (both ? flare[k]! : 0)) }));
  const tail = Math.max(0, val(L.root, 0)) * size;
  const d0 = ds[0]!;
  const back = (q: Pt) => ({ x: q.x - d0.x * tail, y: q.y - d0.y * tail });
  const ring = tail > 0 ? [back(outer[0]!), ...outer, ...inner.reverse(), back(inner[inner.length - 1]!)] : [...outer, ...inner.reverse()];
  const marks: { piece: string; ring: Pt[] }[] = [];
  if (L.ribs) {
    const R = L.ribs;
    const n = Math.round(val(R.n, 0));
    const span = Math.max(0, Math.min(1, val(R.span, 0.6)));
    const rw = val(R.width, 0.012) * size;
    for (let j = 0; j < n; j++) {
      // chaque strie court à une part fixe de l'épaisseur, sur une portion du membre tirée au hasard
      const off = ((j + 1) / (n + 1)) * 2 - 1;
      const [r1, r2] = [d.rw(), d.rw()];
      const [k0, k1] = [Math.round(N * 0.125 * (1 - span) * (1 + 3 * r1)), Math.round(N * (span + (1 - span) * 0.875 * r2))];
      const run = pts.slice(k0, k1 + 1).map((q, k) => ({ x: q.x + ns[k0 + k]!.x * half[k0 + k]! * off * 0.92, y: q.y + ns[k0 + k]!.y * half[k0 + k]! * off * 0.92 }));
      const line = tail > 0 && k0 === 0 && run.length ? [back(run[0]!), ...run] : run;
      const r = strand(line, (u) => rw * Math.sin(Math.PI * u));
      if (r.length) marks.push({ piece: R.piece, ring: r });
    }
  }
  for (const b of L.bands ?? []) {
    const [u0, u1] = [Math.max(0, val(b.from, 0)), Math.min(1, val(b.to, 1))];
    const [k0, k1] = [Math.round(u0 * N), Math.round(u1 * N)];
    if (k1 - k0 < 2) continue;
    // la place et la largeur se lisent en chaque point : une bande peut onduler, s'épaissir, naître de rien
    const spot = pts.slice(k0, k1 + 1).map((_, j) => {
      along.x = (k0 + j) / N;
      return [evaluate(b.at, along, d), Math.max(0, evaluate(b.width, along, d)) / 2] as const;
    });
    const edge = (sign: 1 | -1) =>
      pts.slice(k0, k1 + 1).map((q, j) => {
        const v = j / (k1 - k0);
        // effilée au bout, et au départ si elle ne part pas du pied
        const pinch = Math.pow(Math.max(0, Math.min(1, (1 - v) * 3, k0 > 0 ? v * 3 : 1)), 0.6);
        const o = half[k0 + j]! * Math.max(-1, Math.min(1, spot[j]![0] + sign * spot[j]![1] * pinch));
        return { x: q.x + ns[k0 + j]!.x * o, y: q.y + ns[k0 + j]!.y * o };
      });
    const [hi, lo] = [edge(1), edge(-1)];
    const foot0 = tail > 0 && k0 === 0 ? [back(lo[0]!), back(hi[0]!)] : [];
    marks.push({ piece: b.piece, ring: [...foot0, ...hi, ...lo.reverse()] });
  }
  return { ring, track: trackOf(pts, half, ds, ns), marks };
}

/** Exécute un module sur un guide : les formes (pleines et trous) dans l'ordre de pose, et la liste des instances. */
export function runModule<F>(mod: ModuleDef, guide: Guide<F>, o: RunOpts<F>): Drawn {
  const out: Drawn = { pieces: [], holes: [], shades: [], instances: [], parts: [], capped: false };
  const legacy = o.rand;
  const sd = typeof o.seed === 'object' ? o.seed : seedsOf(o.seed ?? 0);
  const place = legacy ?? rng(sd.place);
  const fn0 = o.fn;
  const withFn = (d: Draws): Draws => (fn0 ? { ...d, fn: fn0 } : d);
  const placeDraws: Draws = withFn({ rnd: place, rw: place });
  const drawsOf = (brick: number, k: number): Draws => withFn(legacy ? { rnd: legacy, rw: legacy } : { rnd: rng(mix(sd.shape, brick, k)), rw: rng(mix(sd.warp, brick, k)) });
  const tot = guide.length;
  const env: Vars = sub({}, { ...o.inputs, tot });
  const frameAt = (s: number) => sub(env, { ...o.frame(guide.at(s)), s });
  for (const c of mod.consts ?? []) {
    if ('seek' in c) {
      let s = c.from === undefined ? 0 : evaluate(c.from, env, placeDraws);
      const step = evaluate(c.step, env, placeDraws);
      while (s < tot && evaluate(c.while, frameAt(s), placeDraws)) s += step;
      env[c.seek] = s;
    } else env[c[0]] = evaluate(c[1], env, placeDraws);
  }

  const lets = (v: Vars, l: Lets | undefined, d: Draws) => {
    for (const [k, e] of l ?? []) v[k] = evaluate(e, v, d);
    return v;
  };
  /** Repère surchargé : les surcharges sont lues dans `v` (repère d'origine et variables de qui pose). */
  const over = (frame: Vars, f: FrameOver | undefined, v: Vars, d: Draws): Vars => {
    if (!f) return frame;
    const out = { ...frame };
    for (const [k, e] of Object.entries(f)) out[k] = evaluate(e!, v, d);
    return out;
  };
  const max = o.max ?? Infinity;
  let groups = 0;
  /** Où va une forme : pièce nommée, ou pleine / trou / ombre. */
  const put = (sh: { piece?: string; hole?: boolean; shade?: boolean }, ring: Pt[], at: Ctx, mark = false, under = false) => {
    if (sh.piece !== undefined) out.parts.push({ ring, piece: sh.piece, mark, under, layer: at.layer, group: at.group, depth: at.depth });
    else (sh.shade ? out.shades : sh.hole ? out.holes : out.pieces).push(ring);
  };
  interface Ctx {
    depth: number;
    layer: number;
    group: number;
    /** Suite propre de l'instance (modules `keyed`). */
    key: number;
  }

  /** Pose un pattern dans le repère `frame` (objet simple) ; ses réglages sont déjà dans `args`. */
  const place1 = (id: string, frame: Vars, args: Vars, d: Draws, at: Ctx, inst: Omit<Instance, 'pattern' | 'depth'>) => {
    const p = o.registry[id];
    if (!p) throw new Error(`pattern inconnu : ${id}`);
    if (out.instances.length >= max || at.depth > 16) {
      out.capped = true;
      return;
    }
    const depth = at.depth;
    out.instances.push({ ...inst, pattern: id, depth });
    const e = lets(sub(env, { ...frame, ...args, depth }), p.vars, d);
    let last: Pt[] = [];
    let track: Track | null = null;
    for (const sh of p.shapes) {
      if ('limb' in sh) {
        const l = limbOf(sh.limb, frame, e, d);
        put(sh, l.ring, at);
        for (const m of l.marks) put({ piece: m.piece }, m.ring, at, true);
        last = l.track.pts;
        track = l.track;
      } else if ('circle' in sh) {
        const [x, y, r] = sh.circle.map((c) => evaluate(c, e, d)) as [number, number, number];
        put(sh, circle(x, y, r, sh.seg), at);
      } else {
        const path = pathOf(sh.strand, e, d);
        const w = sub(e);
        const half: number[] = [];
        const ring = strand(path, (t) => {
          w.t = t;
          const x = evaluate(sh.width, w, d);
          half.push(Math.max(0, x) / 2);
          return x;
        });
        // une ombre ne déplace pas le point d'attache des enfants
        if (!sh.shade) {
          last = path;
          track = null;
          if (p.children?.some((c) => c.on)) track = trackOf(path, half);
        }
        if (ring.length) put(sh, ring, at);
      }
    }
    (p.children ?? []).forEach((c, ci) => {
      const pts = last;
      const n = pts.length;
      const pi = (i: number) => Math.max(0, Math.min(n - 1, Math.round(i)));
      const cd: Draws = {
        ...d,
        fn: {
          ...d.fn,
          ptx: (i) => pts[pi(i)]!.x,
          pty: (i) => pts[pi(i)]!.y,
          // direction du chemin au point i (entre ses voisins)
          pang: (i) => {
            const [a, b] = [pts[pi(i - 1)]!, pts[pi(i + 1)]!];
            return Math.atan2(b.y - a.y, b.x - a.x);
          },
        },
      };
      const ce = sub(e, { npts: n });
      if (c.when !== undefined && !evaluate(c.when, ce, cd)) return;
      const J = c.n === undefined ? 1 : evaluate(c.n, ce, cd);
      for (let j = 0; j < J; j++) {
        // module `keyed` : chaque copie tire dans sa propre suite
        const key = mod.keyed ? mix(at.key, ci, j) : at.key;
        const dj: Draws = mod.keyed ? { ...cd, rnd: rng(mix(key, 1)), rw: rng(mix(key, 2)) } : cd;
        const dn: Draws = mod.keyed ? { ...d, rnd: dj.rnd, rw: dj.rw } : d;
        const u = J > 1 ? j / (J - 1) : 0.5;
        const cj = c.n === undefined && !c.on ? ce : lets(sub(ce, c.on ? { j, J, u } : { j, J }), c.vars, dj);
        if (c.n === undefined && !c.on && c.vars) lets(cj, c.vars, dj);
        let cf: Vars;
        let lift: Expr | undefined;
        if (c.on) {
          // posée le long du chemin du parent : sa place, son côté, l'épaisseur du parent là
          const O = c.on;
          const t = track ?? trackOf(pts);
          const [s0, s1] = [O.from === undefined ? 0 : evaluate(O.from, cj, dj), O.to === undefined ? 1 : evaluate(O.to, cj, dj)];
          cj.gap = J > 1 ? (s1 - s0) / (J - 1) : 0;
          const s = Math.max(0, Math.min(1, s0 + (s1 - s0) * (J > 1 ? u : 1) + (O.shift === undefined ? 0 : evaluate(O.shift, cj, dj))));
          const side = O.side === 'axis' ? 0 : O.side === 'in' ? -1 : O.side === 'both' ? (j % 2 ? -1 : 1) : 1;
          const f = trackAt(t, s, side);
          Object.assign(cj, { s, W: f.w, L: t.len });
          cf = { px: f.p.x, py: f.p.y, dx: f.d.x, dy: f.d.y, nx: f.n.x, ny: f.n.y };
          lift = O.lift;
        } else cf = over(frame, c.frame, cj, dj);
        // l'enfant se pose dans le repère de son parent (déplacé), sans les variables internes du parent
        const ca: Vars = {};
        for (const [k, x] of Object.entries(c.args ?? {})) ca[k] = evaluate(x, cj, dj);
        if (c.keep !== undefined || lift !== undefined || c.layer !== undefined) {
          const ck = sub(cj, ca);
          if (c.keep !== undefined && !evaluate(c.keep, ck, dj)) continue;
          if (lift !== undefined) {
            const l = evaluate(lift, ck, dj);
            cf = { ...cf, px: cf.px! + cf.nx! * l, py: cf.py! + cf.ny! * l };
          }
          if (c.layer !== undefined) {
            place1(c.pattern, cf, ca, dn, { ...at, depth: depth + 1, layer: Math.round(evaluate(c.layer, ck, dj)), key }, inst);
            continue;
          }
        }
        place1(c.pattern, cf, ca, dn, { ...at, depth: depth + 1, key }, inst);
      }
    });
  };
  const argsOf = (put: Put, v: Vars, d: Draws) => {
    const a: Vars = {};
    for (const [k, x] of Object.entries(put.args ?? {})) a[k] = evaluate(x, v, d);
    return a;
  };
  const ctxOf = (P: Put, v: Vars, d: Draws, shared: { g: number }, key: number): Ctx => ({
    depth: 0,
    layer: P.layer === undefined ? 0 : Math.round(evaluate(P.layer, v, d)),
    group: P.together ? (shared.g < 0 ? (shared.g = groups++) : shared.g) : groups++,
    key,
  });

  mod.bricks.forEach((b, bi) => {
    if ('along' in b) {
      const A = b.along;
      const vs = new Map<number, Vars>();
      const shared = { g: -1 };
      scatterAlong(guide, {
        from: A.from === undefined ? 0 : evaluate(A.from, env, placeDraws),
        to: A.to === undefined ? tot : evaluate(A.to, env, placeDraws),
        rand: legacy,
        seed: { place: sd.place, shape: mix(sd.shape, bi), warp: mix(sd.warp, bi) },
        make: (f, dr) => {
          const d: Draws = withFn(legacy ? { rnd: legacy, rw: legacy } : { rnd: dr.shape, rw: dr.warp });
          const frame = { ...o.frame(f), s: dr.s };
          const v = lets(sub(env, frame), A.vars, d);
          vs.set(dr.k, v);
          place1(A.pattern, over(frame, A.frame, v, d), argsOf(A, v, d), d, ctxOf(A, v, d, shared, mix(sd.shape, bi, dr.k)), { brick: bi, k: dr.k, s: dr.s });
          return dr.k;
        },
        step: (_, k) => {
          const v = vs.get(k)!;
          vs.delete(k);
          return evaluate(A.step, v, placeDraws);
        },
      });
    } else if ('at' in b) {
      const A = b.at;
      const n = A.n === undefined ? 1 : evaluate(A.n, env, placeDraws);
      const shared = { g: -1 };
      for (let k = 0; k < n; k++) {
        const s = evaluate(A.s, A.n === undefined ? env : sub(env, { k, n }), placeDraws);
        const d = drawsOf(bi, k);
        const frame = { ...o.frame(guide.at(s)), s };
        const v = lets(sub(env, A.n === undefined ? frame : { ...frame, k, n }), A.vars, d);
        place1(A.pattern, over(frame, A.frame, v, d), argsOf(A, v, d), d, ctxOf(A, v, d, shared, mix(sd.shape, bi, k)), { brick: bi, k, s });
      }
    } else {
      const B = b.band;
      const d = drawsOf(bi, 0);
      const N = evaluate(B.n, env, placeDraws);
      const ea: Pt[] = [];
      const eb: Pt[] = [];
      const kv = sub(env, { N });
      for (let k = 0; k <= N; k++) {
        kv.k = k;
        const s = evaluate(B.s, kv, d);
        const v = lets(sub(frameAt(s), { k, N }), B.vars, d);
        ea.push({ x: evaluate(B.a[0], v, d), y: evaluate(B.a[1], v, d) });
        eb.push({ x: evaluate(B.b[0], v, d), y: evaluate(B.b[1], v, d) });
      }
      put(B, [...ea, ...eb.reverse()], { depth: 0, layer: 0, group: B.under ? -1 : groups++, key: 0 }, false, !!B.under);
    }
  });
  return out;
}

/** Les points d'un chemin, dans le repère de l'instance. */
function pathOf(p: PathDef, v: Vars, d: Draws): Pt[] {
  const pts: Pt[] = [];
  if ('polar' in p) {
    const P = p.polar;
    const cx = evaluate(P.cx, v, d);
    const cy = evaluate(P.cy, v, d);
    const N = evaluate(P.n, v, d);
    const w = sub(v, { N });
    for (let k = 0; k <= N; k++) {
      w.k = k;
      w.t = k / N;
      const th = evaluate(P.th, w, d);
      const rho = evaluate(P.rho, w, d);
      pts.push({ x: cx + Math.cos(th) * rho, y: cy + Math.sin(th) * rho });
    }
  } else {
    const W = p.walk;
    const N = evaluate(W.n, v, d);
    const w = sub(v, { N });
    w.a = evaluate(W.a, w, d);
    let x = evaluate(W.x, w, d);
    let y = evaluate(W.y, w, d);
    for (let k = 0; k <= N; k++) {
      pts.push({ x, y });
      w.k = k;
      w.a = w.a! + evaluate(W.da, w, d);
      x = x + evaluate(W.vx, w, d);
      y = y + evaluate(W.vy, w, d);
    }
  }
  return pts;
}
