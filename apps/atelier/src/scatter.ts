import type { Pt } from './shape-kit/types';

/**
 * Répartition le long d'un contour : la brique commune aux semis de tampons, à l'écume de la vague
 * et, plus tard, aux poils, ramures, électricité et givre.
 *
 * Le contour est un « guide » : une longueur et un repère en chaque abscisse. `scatterAlong` y
 * avance pas à pas, pose une instance à chaque arrêt et rend la liste des repères (position,
 * normale, tangente, abscisse) avec ce que l'appelant y a construit.
 *
 * Aléa. Trois suites indépendantes :
 * - `place` : où tombent les instances le long du contour (l'irrégularité du pas) ;
 * - `shape` : orientation et échelle de chaque instance ;
 * - `warp`  : déformation propre à chaque copie.
 * Les suites `shape` et `warp` sont tirées par instance (graine + numéro de l'instance) : régler la
 * taille ne décale pas les copies voisines, et la n-ième copie garde son allure quand on change le
 * pas. Mode historique (`rand`) : une seule suite pour tout, dans l'ordre où les anciens générateurs
 * tiraient (instance d'abord, puis le pas) ; il rend exactement l'ancien dessin à graine égale.
 */

/** Repère posé sur le guide. `t` tangente et `n` normale (à gauche du sens de marche) sont unitaires. */
export interface Repere {
  p: Pt;
  t: Pt;
  n: Pt;
  /** Abscisse curviligne. */
  s: number;
}

/** Un contour qu'on peut parcourir : sa longueur et son repère à une abscisse donnée. */
export interface Guide<F> {
  length: number;
  at(s: number): F;
}

/** Repère d'une ligne brisée : avec le segment `i` où il tombe, la fraction `u` dans ce segment et l'angle `a` du segment. */
export interface LineRepere extends Repere {
  i: number;
  u: number;
  a: number;
}

/**
 * Ligne brisée (ouverte) vue comme un guide. Les segments plus courts que 1e-6 sont ignorés
 * (ni longueur ni direction). Le repère est celui du segment : sur un sommet, on prend le segment qui
 * y arrive (comme les anciens semis).
 */
export function polyline(pts: ReadonlyArray<Pt>): Guide<LineRepere> & { segs: number } {
  type Seg = {
    i: number;
    ax: number;
    ay: number;
    dx: number;
    dy: number;
    len: number;
    L: number;
    a: number;
  };
  const segs: Seg[] = [];
  let L = 0;
  for (let j = 1; j < pts.length; j++) {
    const ax = pts[j - 1]!.x;
    const ay = pts[j - 1]!.y;
    const dx = pts[j]!.x - ax;
    const dy = pts[j]!.y - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    segs.push({ i: j - 1, ax, ay, dx, dy, len, L, a: Math.atan2(dy, dx) });
    L += len;
  }
  const one = pts[0] ?? { x: 0, y: 0 };
  // on avance le plus souvent dans l'ordre : on repart du dernier segment trouvé
  let last = 0;
  return {
    length: L,
    segs: segs.length,
    at(s: number): LineRepere {
      if (!segs.length)
        return {
          p: { x: one.x, y: one.y },
          t: { x: 1, y: 0 },
          n: { x: 0, y: -1 },
          s: 0,
          i: 0,
          u: 0,
          a: 0,
        };
      // premier segment dont la fin atteint s (sur un sommet : le segment qui y arrive)
      let k = last < segs.length && segs[last]!.L < s ? last : 0;
      while (k < segs.length - 1 && segs[k]!.L + segs[k]!.len < s) k++;
      last = k;
      const g = segs[k]!;
      const u = (s - g.L) / g.len;
      const tx = g.dx / g.len;
      const ty = g.dy / g.len;
      return {
        p: { x: g.ax + g.dx * u, y: g.ay + g.dy * u },
        t: { x: tx, y: ty },
        n: { x: ty, y: -tx },
        s,
        i: g.i,
        u,
        a: g.a,
      };
    },
  };
}

/** Générateur pseudo-aléatoire (mulberry32), réel dans [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange d'entiers en une graine (pour dériver des suites indépendantes d'une même graine). */
export function mix(...k: number[]): number {
  let h = 0x811c9dc5;
  for (const v of k) {
    h = Math.imul(h ^ (Math.round(v) >>> 0), 0x01000193) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Graines des trois suites. Une seule graine les dérive toutes ; chacune peut être fixée à part. */
export interface Seeds {
  place: number;
  shape: number;
  warp: number;
}
export const seedsOf = (seed: number, over?: Partial<Seeds>): Seeds => ({
  place: over?.place ?? mix(seed, 1),
  shape: over?.shape ?? mix(seed, 2),
  warp: over?.warp ?? mix(seed, 3),
});

/** Ce qu'une instance reçoit pour se construire : son repère, son numéro et ses deux suites. */
export interface Draw {
  /** Numéro de l'instance (0, 1, 2…). */
  k: number;
  /** Abscisse où elle tombe. */
  s: number;
  /** Orientation et échelle. */
  shape: () => number;
  /** Déformation propre à la copie. */
  warp: () => number;
}

export interface ScatterOpts<F, T> {
  /** Abscisse de départ (0 par défaut) et de fin (la longueur du guide par défaut). */
  from?: number;
  to?: number;
  /** La fin est-elle comprise (une instance tombe pile au bout) ? Non par défaut. */
  closedEnd?: boolean;
  /** Pas de base entre deux instances, ou fonction de l'instance qu'on vient de poser (une boule plus grosse pousse la suivante). */
  step: number | ((f: F, item: T) => number);
  /** Irrégularité du pas : pas × (a + b·aléa). [1, 0] (régulier) par défaut. */
  jitter?: readonly [number, number];
  /** Graine (trois suites dérivées), ou les trois graines. */
  seed?: number | Seeds;
  /** Mode historique : une seule suite pour tout, tirée instance d'abord, pas ensuite. Prend le pas sur `seed`. */
  rand?: () => number;
  /** Construit l'instance au repère. Sans elle, l'instance est le repère. */
  make?: (f: F, d: Draw) => T;
  /** Garde-fou sur le nombre d'instances. */
  max?: number;
}

/** Une instance posée : son abscisse, son repère sur le guide et ce que `make` en a fait. */
export interface Placed<F, T> {
  s: number;
  f: F;
  item: T;
}

/** Parcourt le guide et pose les instances. Voir l'en-tête du module. */
export function scatterAlong<F, T = F>(guide: Guide<F>, o: ScatterOpts<F, T>): Array<Placed<F, T>> {
  const from = o.from ?? 0;
  const to = o.to ?? guide.length;
  const [ja, jb] = o.jitter ?? [1, 0];
  const max = o.max ?? 100000;
  let place: () => number;
  let draw: (k: number, s: number) => Draw;
  if (o.rand) {
    const r = o.rand;
    place = r;
    draw = (k, s) => ({ k, s, shape: r, warp: r });
  } else {
    const sd = typeof o.seed === 'object' ? o.seed : seedsOf(o.seed ?? 0);
    place = rng(sd.place);
    draw = (k, s) => ({
      k,
      s,
      shape: rng(mix(sd.shape, k)),
      warp: rng(mix(sd.warp, k)),
    });
  }
  const out: Array<Placed<F, T>> = [];
  let s = from;
  for (let k = 0; out.length < max && (o.closedEnd ? s <= to : s < to); k++) {
    const f = guide.at(s);
    const item = o.make ? o.make(f, draw(k, s)) : (f as unknown as T);
    out.push({ s, f, item });
    const base = typeof o.step === 'number' ? o.step : o.step(f, item);
    // un pas nul ou négatif bloquerait la boucle
    const d = base * (jb ? ja + jb * place() : ja);
    s += d > 1e-9 ? d : Math.max(1e-6, (to - from) / max);
  }
  return out;
}
