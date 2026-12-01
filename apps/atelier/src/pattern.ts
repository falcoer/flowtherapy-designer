import { evaluate, type Draws, type Expr, type Vars } from './expr';
import type { Pt } from './model';
import { mix, rng, scatterAlong, seedsOf, type Guide, type Seeds } from './scatter';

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

export type ShapeDef =
  /** Disque : centre, rayon, nombre de côtés. */
  | { circle: readonly [Expr, Expr, Expr]; seg?: number; hole?: boolean; shade?: boolean }
  /** Trait effilé le long d'un chemin ; `width` en fonction de t (0 → 1 le long du trait). */
  | { strand: PathDef; width: Expr; hole?: boolean; shade?: boolean };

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
}
export type BrickDef =
  /** Répétition le long du contour : de `from` à `to`, pas `step` (calculé après l'instance, peut lire ses variables). */
  | { along: Put & { from?: Expr; to?: Expr; step: Expr } }
  /** `n` instances (1 par défaut), chacune à l'abscisse `s` (qui peut être tirée au hasard). */
  | { at: Put & { s: Expr; n?: Expr } }
  /** Bande continue : n+1 points d'abscisse `s` (selon k et N), bord `a` et bord `b`, refermée. */
  | { band: { n: Expr; s: Expr; vars?: Lets; a: Pair; b: Pair; hole?: boolean; shade?: boolean } };

/** Constante du module, ou recherche d'une abscisse : on avance de `step` tant que `while` est vrai au point. */
export type ConstDef = readonly [string, Expr] | { seek: string; from?: Expr; while: Expr; step: Expr };

export interface ModuleDef {
  id: string;
  name: string;
  consts?: readonly ConstDef[];
  bricks: readonly BrickDef[];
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

export interface Drawn {
  pieces: Pt[][];
  holes: Pt[][];
  /** Formes de la seconde teinte (`shade`) : l'ombre posée sur les pièces, à part pour être peinte d'une autre couleur. */
  shades: Pt[][];
  instances: Instance[];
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
}

const sub = (v: Vars, more?: Vars): Vars => Object.assign(Object.create(v) as Vars, more);

/** Exécute un module sur un guide : les formes (pleines et trous) dans l'ordre de pose, et la liste des instances. */
export function runModule<F>(mod: ModuleDef, guide: Guide<F>, o: RunOpts<F>): Drawn {
  const out: Drawn = { pieces: [], holes: [], shades: [], instances: [] };
  const legacy = o.rand;
  const sd = typeof o.seed === 'object' ? o.seed : seedsOf(o.seed ?? 0);
  const place = legacy ?? rng(sd.place);
  const placeDraws: Draws = { rnd: place, rw: place };
  const drawsOf = (brick: number, k: number): Draws => (legacy ? { rnd: legacy, rw: legacy } : { rnd: rng(mix(sd.shape, brick, k)), rw: rng(mix(sd.warp, brick, k)) });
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

  /** Pose un pattern dans le repère `frame` (objet simple) ; ses réglages sont déjà dans `args`. */
  const place1 = (id: string, frame: Vars, args: Vars, d: Draws, depth: number, inst: Omit<Instance, 'pattern' | 'depth'>) => {
    const p = o.registry[id];
    if (!p) throw new Error(`pattern inconnu : ${id}`);
    out.instances.push({ ...inst, pattern: id, depth });
    const e = lets(sub(env, { ...frame, ...args, depth }), p.vars, d);
    let last: Pt[] = [];
    for (const sh of p.shapes) {
      const dst = sh.shade ? out.shades : sh.hole ? out.holes : out.pieces;
      if ('circle' in sh) {
        const [x, y, r] = sh.circle.map((c) => evaluate(c, e, d)) as [number, number, number];
        dst.push(circle(x, y, r, sh.seg));
      } else {
        const path = pathOf(sh.strand, e, d);
        // une ombre ne déplace pas le point d'attache des enfants
        if (!sh.shade) last = path;
        const w = sub(e);
        const ring = strand(path, (t) => {
          w.t = t;
          return evaluate(sh.width, w, d);
        });
        if (ring.length) dst.push(ring);
      }
    }
    for (const c of p.children ?? []) {
      const pts = last;
      const n = pts.length;
      const pi = (i: number) => Math.max(0, Math.min(n - 1, Math.round(i)));
      const cd: Draws = {
        ...d,
        fn: {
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
      if (c.when !== undefined && !evaluate(c.when, ce, cd)) continue;
      const J = c.n === undefined ? 1 : evaluate(c.n, ce, cd);
      for (let j = 0; j < J; j++) {
        const cj = c.n === undefined ? ce : lets(sub(ce, { j, J }), c.vars, cd);
        if (c.n === undefined && c.vars) lets(cj, c.vars, cd);
        // l'enfant se pose dans le repère de son parent (déplacé), sans les variables internes du parent
        const cf = over(frame, c.frame, cj, cd);
        const ca: Vars = {};
        for (const [k, x] of Object.entries(c.args ?? {})) ca[k] = evaluate(x, cj, cd);
        place1(c.pattern, cf, ca, d, depth + 1, inst);
      }
    }
  };
  const argsOf = (put: Put, v: Vars, d: Draws) => {
    const a: Vars = {};
    for (const [k, x] of Object.entries(put.args ?? {})) a[k] = evaluate(x, v, d);
    return a;
  };

  mod.bricks.forEach((b, bi) => {
    if ('along' in b) {
      const A = b.along;
      const vs = new Map<number, Vars>();
      scatterAlong(guide, {
        from: A.from === undefined ? 0 : evaluate(A.from, env, placeDraws),
        to: A.to === undefined ? tot : evaluate(A.to, env, placeDraws),
        rand: legacy,
        seed: { place: sd.place, shape: mix(sd.shape, bi), warp: mix(sd.warp, bi) },
        make: (f, dr) => {
          const d: Draws = legacy ? { rnd: legacy, rw: legacy } : { rnd: dr.shape, rw: dr.warp };
          const frame = { ...o.frame(f), s: dr.s };
          const v = lets(sub(env, frame), A.vars, d);
          vs.set(dr.k, v);
          place1(A.pattern, over(frame, A.frame, v, d), argsOf(A, v, d), d, 0, { brick: bi, k: dr.k, s: dr.s });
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
      for (let k = 0; k < n; k++) {
        const s = evaluate(A.s, env, placeDraws);
        const d = drawsOf(bi, k);
        const frame = { ...o.frame(guide.at(s)), s };
        const v = lets(sub(env, frame), A.vars, d);
        place1(A.pattern, over(frame, A.frame, v, d), argsOf(A, v, d), d, 0, { brick: bi, k, s });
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
      (B.shade ? out.shades : B.hole ? out.holes : out.pieces).push([...ea, ...eb.reverse()]);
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
