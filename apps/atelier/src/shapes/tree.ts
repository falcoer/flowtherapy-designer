import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { Pt } from '../model';
import { evalExpr, type Env, type Expr } from './expr';

/*
 * Langage de formes en arbre (« shader de la forme »).
 * Une forme se décrit par des données : des sous-formes (un catalogue de « membres » : une colonne qui se courbe,
 * avec une épaisseur le long de son parcours) et des règles de pose (« sur telle forme, pose telle sous-forme, à tels endroits,
 * de telle taille »). Chaque sous-forme posée devient à son tour un chemin pour les règles qui la visent : la description
 * se déploie récursivement, comme une fractale. Toute valeur est une expression qui lit la position sur le chemin (s),
 * le rang (i, n), le niveau (d), le temps (t), le hasard (rnd) et les réglages exposés à l'utilisateur.
 * Le moteur ne connaît aucune forme par son nom : la vague d'estampe et la plume sont deux descriptions (defs.ts).
 */

/** Une sous-forme du catalogue : un membre (colonne courbée + épaisseur) ou un disque. Longueurs en parts de sa taille. */
export interface FormDef {
  /** Disque (goutte, bulle) au lieu d'un membre : `width` = son diamètre. */
  disc?: boolean;
  /** Épaisseur à la base. */
  width: Expr;
  /**
   * Motif dessiné (nom dans `ShapeDef.motifs`) : la sous-forme n'est pas calculée, c'est un petit dessin posé tel quel,
   * à la taille et à l'angle de la règle. `width` l'étire en hauteur (1 = tel que dessiné).
   */
  motif?: string;
  /** Courbure totale, en degrés : le membre tourne de sa direction de départ vers l'avant du chemin qui le porte. */
  bend?: Expr;
  /** Où la courbure se fait : 1 = régulière, > 1 = surtout vers le bout (une crosse, une volute). */
  bendPow?: Expr;
  /** Effilement : 0 = épaisseur constante, 1 = en pointe droite, < 1 = bout rond, > 1 = pointe fine. */
  taper?: Expr;
  /** Épaisseur au pied, en part de `width` (0 = le membre part d'une pointe, comme une feuille ; > 1 = il s'évase, comme une vague qui sort de l'eau). */
  foot?: Expr;
  /** Raccord au pied : le membre s'élargit en rejoignant son porteur, presque tangent à lui (0 = angle vif, 1 = large raccord). */
  /**
   * Profil du membre : de combien il a tourné à la position `x` de sa longueur (0 au pied, 1 au bout), en degrés. Remplace
   * `bend`/`bendPow` (un arc) : la courbure peut changer de sens en route, par exemple un dos creusé puis une lèvre qui déferle.
   */
  turn?: Expr;
  fillet?: Expr;
  /** Côté du raccord : les deux (par défaut), ou seulement l'extérieur de la courbe (le dos d'une vague ; sa face rejoint l'eau à angle vif). */
  filletSide?: 'out' | 'both';
  /** Racine : le membre se prolonge en arrière de son pied, en parts de sa taille, pour que la réunion avec son porteur absorbe la jonction. */
  root?: Expr;
  /** Pièce (couche) qui reçoit l'aplat. Absente : pas d'aplat (un simple trait). */
  piece?: string;
  /** Trait de contour : son épaisseur (en parts de la taille) et sa pièce. */
  contour?: Expr;
  contourPiece?: string;
  /** Traits intérieurs qui suivent le membre (stries d'une gravure) : nombre, épaisseur, pièce. */
  ribs?: Expr;
  ribWidth?: Expr;
  ribPiece?: string;
  /** Longueur des traits intérieurs : part du membre que chacun couvre au moins (0,6 par défaut ; près de 1 = d'un bout à l'autre, racine comprise). */
  ribSpan?: Expr;
  /**
   * Bandes : le membre est une nappe, et ses bandes en sont les lignes. Chacune court le long du membre (`from` → `to`,
   * 0 au pied, 1 au bout) à une place fixe de son épaisseur (`at` : −1 = bord intérieur, 1 = bord extérieur) sur une
   * largeur `width` (en parts de la demi-épaisseur). Elles suivent donc exactement son profil, effilées aux bouts.
   */
  bands?: { at: Expr; width: Expr; from?: Expr; to?: Expr; piece: string }[];
}

/** Une règle de pose : sur chaque forme `on` (« base » = le chemin de départ), poser des `pose`. */
export interface Rule {
  on: string;
  pose: string;
  /** Niveau de détail à partir duquel la règle joue (1 par défaut). */
  level?: number;
  /**
   * Pose aux ancres données avec le chemin de départ (les bosses lues dans un geste) au lieu d'une répartition régulière :
   * une sous-forme par ancre, à sa place, et l'expression `anchorSize` (qui lit `a`, la taille de l'ancre) remplace `size`.
   * Sans ancres, la règle joue comme les autres.
   */
  anchored?: boolean;
  anchorSize?: Expr;
  /**
   * Couche (rendu assemblé) : les formes d'une même couche d'un ensemble sont unies et cernées d'un trait ; une couche plus
   * haute passe devant et masque les plus basses (une expression peut la tirer du rang : « 1 + i »). Sans valeur, la sous-forme reste dans la couche de son porteur (0 au départ).
   * Plus la description a de règles à couches, plus le dessin a de plans : un rang d'écume derrière l'autre.
   */
  layer?: Expr;
  /** Règle posée sur le chemin de départ : toutes ses sous-formes forment un seul ensemble (un rang d'écume au pied des vagues). */
  together?: boolean;
  /**
   * La forme posée soulève le chemin qui la porte (règles `on: 'base'` seulement) : une bosse sous elle (`rise`), un creux
   * devant elle (`dig`), en parts de sa taille ; `width` est la largeur de la bosse, en parts de sa taille aussi.
   * Le chemin de départ est creusé avant que quoi que ce soit s'y pose : tout ce qui s'y pose suit le nouveau niveau.
   */
  swell?: { rise: Expr; dig?: Expr; width?: Expr };
  /** Plage sur le chemin (0..1) et nombre de sous-formes. */
  from?: Expr;
  to?: Expr;
  count: Expr;
  /** Taille de la sous-forme. Lit L (longueur du porteur) et W (son épaisseur à cet endroit). */
  size: Expr;
  /** Angle de départ, en degrés, depuis la direction du chemin vers l'extérieur (90 = droit vers l'extérieur). */
  angle?: Expr;
  /** Côté du porteur : extérieur de sa courbe, intérieur, les deux en alternance, ou son axe. */
  side?: 'out' | 'in' | 'both' | 'axis';
  /** Écart au bord, vers l'extérieur, en parts de la taille (une goutte détachée). */
  lift?: Expr;
  /** Décalage le long du chemin, en parts de l'écart entre deux poses (du jeu). */
  jitter?: Expr;
  /** Réglages de la sous-forme remplacés pour cette pose (mêmes clés que FormDef). */
  set?: Partial<Record<'width' | 'bend' | 'bendPow' | 'taper' | 'foot' | 'fillet' | 'ribs', Expr>>;
}

export interface ParamDef {
  key: string;
  name: string;
  title?: string;
  min: number;
  max: number;
  def: number;
  step?: number;
}

/**
 * Un motif dessiné, la « micro-représentation » qui décore la forme principale. Ses points sont en parts de sa taille :
 * x le long de la direction de pose (0 au pied, 1 au bout), y vers l'extérieur du porteur. Le contour est fermé ;
 * il descend un peu sous y = 0 pour entrer dans son porteur. `lines` : les traits à l'encre dessinés dedans.
 */
export interface Motif {
  outline: [number, number][];
  lines?: [number, number][][];
  /** Épaisseur des traits du dedans, en part de la taille. */
  lineWidth?: number;
}

export interface ShapeDef {
  name: string;
  params: ParamDef[];
  /** Chemin de départ : une ligne horizontale (longueur) ; les règles `on: 'base'` s'y posent. */
  base: { length: Expr; /** Le chemin de départ est lui-même dessiné (une tige) : son épaisseur, en parts de sa longueur, et sa pièce. */ stroke?: { width: Expr; piece: string } };
  /** Nappe sous la ligne de base (une eau) : sa profondeur et sa pièce. */
  ground?: {
    depth: Expr;
    piece: string;
    /**
     * Bandes de la nappe : elles courent sous la surface, d'un bord à l'autre, et relient ce qui s'y pose. `at` est leur
     * profondeur (0 = la surface, 1 = le fond) et `width` leur épaisseur, en parts de la profondeur ; les deux se lisent
     * en chaque point (`x` le long du chemin de départ).
     */
    bands?: { at: Expr; width: Expr; piece: string }[];
  };
  forms: Record<string, FormDef>;
  /** Les petits dessins que les formes `motif` posent : voir `Motif`. */
  motifs?: Record<string, Motif>;
  rules: Rule[];
  /**
   * Assemblage : les formes posées se fondent en un seul chemin (un contour résultant par ensemble posé sur la base),
   * les couleurs deviennent des zones incluses qui ne se recouvrent pas, et le trait suit ce contour et le bord des zones.
   * Absent : chaque forme garde son aplat et ses traits, superposés.
   */
  outline?: { width: Expr; piece: string; /** Rayon de lissage du chemin après la réunion (les jonctions s'arrondissent). */ smooth?: Expr };
  /**
   * Plans : la description est déployée plusieurs fois, du premier plan (0) vers le fond. Chaque plan est uni (ses formes et
   * sa nappe) et cerné de son contour ; un plan masque ceux qui sont derrière lui. D'un plan au suivant, le chemin de départ
   * monte de `rise` et les formes posées sur lui rapetissent de `scale`. Les expressions lisent `plan` (0 = premier plan).
   */
  plans?: { count: Expr; rise: Expr; scale: Expr };
  /** Garde-fous : taille minimale d'une sous-forme et nombre maximal de formes. */
  minSize?: number;
  maxForms?: number;
  /** Ordre des pièces, du fond vers le dessus. */
  pieces: string[];
}

interface Frame {
  p: Pt;
  /** Direction du chemin et côté extérieur (pas forcément direct : un miroir est permis). */
  d: Pt;
  n: Pt;
}
/** Une forme posée : son contour, sa colonne (le chemin offert aux règles qui la visent) et ses traits. */
export interface Node {
  form: string;
  /** Rang de l'ensemble (la forme posée sur la base dont celle-ci descend). */
  root: number;
  /** Plan (0 = premier plan). */
  plan?: number;
  /** Couche dans son ensemble (0 = le fond). */
  layer?: number;
  depth: number;
  size: number;
  piece?: string;
  ring: Pt[];
  spine: Frame[];
  /** Demi-épaisseur à chaque point de la colonne. */
  half: number[];
  strokes: { piece: string; ring: Pt[] }[];
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Tirage reproductible d'après des entiers (graine, niveau, rang…). */
function hash(...k: number[]): number {
  let h = 2166136261;
  for (const x of k) {
    h ^= Math.round(x * 1000) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Un trait effilé autour d'une suite de points. */
function strand(pts: Pt[], w: (u: number) => number): Pt[] {
  const n = pts.length;
  if (n < 2) return [];
  const [L, R]: [Pt[], Pt[]] = [[], []];
  pts.forEach((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(b.y - a.y) / l, -(b.x - a.x) / l];
    const h = Math.max(0, w(i / (n - 1))) / 2;
    L.push({ x: p.x + nx * h, y: p.y + ny * h });
    R.push({ x: p.x - nx * h, y: p.y - ny * h });
  });
  return [...L, ...R.reverse()];
}

function circle(c: Pt, r: number, n = 20): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));
}

/** Construit une sous-forme posée sur un repère. */
function build(name: string, f: FormDef, at: Frame, size: number, angle: number, depth: number, env: Env, over: Rule['set'], root = 0, motifs: ShapeDef['motifs'] = undefined): Node {
  const val = (k: keyof NonNullable<Rule['set']>, def: number) => evalExpr(over?.[k] ?? (f[k] as Expr | undefined), env, def);
  const width = val('width', 0.3) * size;
  const strokes: Node['strokes'] = [];
  const cw = evalExpr(f.contour, env, 0) * size;
  // une petite forme n'a pas besoin d'autant de points qu'une grande : sa finesse suit sa taille dans l'ensemble
  const fine = Math.max(0.3, Math.min(1, 0.3 + (3 * size) / (env.unit || size || 1)));
  const motif = f.motif ? motifs?.[f.motif] : undefined;
  if (motif) {
    const a = rad(angle);
    const d = { x: at.d.x * Math.cos(a) + at.n.x * Math.sin(a), y: at.d.y * Math.cos(a) + at.n.y * Math.sin(a) };
    const n = { x: -at.d.x * Math.sin(a) + at.n.x * Math.cos(a), y: -at.d.y * Math.sin(a) + at.n.y * Math.cos(a) };
    const h = val('width', 1);
    const put = ([x, y]: [number, number]): Pt => ({ x: at.p.x + (d.x * x + n.x * y * h) * size, y: at.p.y + (d.y * x + n.y * y * h) * size });
    const lw = (motif.lineWidth ?? 0.03) * size;
    for (const l of motif.lines ?? []) if (l.length > 1) strokes.push({ piece: f.contourPiece ?? 'encre', ring: strand(l.map(put), (u) => lw * (0.4 + 0.6 * Math.sin(Math.PI * u))) });
    return { form: name, root, depth, size, piece: f.piece, ring: motif.outline.map(put), spine: [{ p: at.p, d, n }, { p: put([1, 0]), d, n }], half: [0, 0], strokes };
  }
  if (f.disc) {
    const r = width / 2;
    const c = { x: at.p.x + at.n.x * r, y: at.p.y + at.n.y * r };
    const ring = circle(c, r, Math.round(8 + 12 * fine));
    if (cw > 0) strokes.push({ piece: f.contourPiece ?? 'encre', ring: strand([...ring, ring[0]!, ring[1]!], () => cw) });
    return { form: name, root, depth, size, piece: f.piece, ring, spine: [{ p: c, d: at.d, n: at.n }], half: [r], strokes };
  }
  const bend = rad(val('bend', 0));
  const bp = Math.max(0.2, val('bendPow', 1));
  const taper = Math.max(0, val('taper', 1));
  const foot = Math.max(0, Math.min(4, val('foot', 1)));
  const fillet = Math.max(0, Math.min(2, val('fillet', 0)));
  const a0 = rad(angle);
  const along: Env = { ...env, x: 0 };
  const N = Math.max(6, Math.min(56, Math.round((8 + (f.turn === undefined ? Math.abs(bend) : 4) * 6) * fine)));
  const spine: Frame[] = [];
  const half: number[] = [];
  // le raccord n'élargit que le contour : les sous-formes se posent sur l'épaisseur vraie
  const flare: number[] = [];
  let p = at.p;
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    const a = a0 - (f.turn === undefined ? bend * Math.pow(u, bp) : rad(evalExpr(f.turn, ((along.x = u), along), 0)));
    const d = { x: at.d.x * Math.cos(a) + at.n.x * Math.sin(a), y: at.d.y * Math.cos(a) + at.n.y * Math.sin(a) };
    const n = { x: -at.d.x * Math.sin(a) + at.n.x * Math.cos(a), y: -at.d.y * Math.sin(a) + at.n.y * Math.cos(a) };
    if (k) p = { x: p.x + (d.x * size) / N, y: p.y + (d.y * size) / N };
    spine.push({ p, d, n });
    // l'épaisseur : pleine (ou réduite au pied) puis effilée jusqu'au bout
    const rise = foot === 1 ? 1 : foot + (1 - foot) * Math.min(1, u / 0.3) * (2 - Math.min(1, u / 0.3));
    half.push((width / 2) * rise * (taper > 0 ? Math.pow(1 - u, taper) : 1));
    flare.push(fillet && u < 0.25 ? (width / 2) * fillet * Math.pow(1 - u / 0.25, 4) : 0);
  }
  const both = f.filletSide !== 'out';
  const outer = spine.map((s, k) => ({ x: s.p.x + s.n.x * (half[k]! + flare[k]!), y: s.p.y + s.n.y * (half[k]! + flare[k]!) }));
  const inner = spine.map((s, k) => ({ x: s.p.x - s.n.x * (half[k]! + (both ? flare[k]! : 0)), y: s.p.y - s.n.y * (half[k]! + (both ? flare[k]! : 0)) }));
  const tail = Math.max(0, evalExpr(f.root, env, 0)) * size;
  const d0 = spine[0]!.d;
  const back = (q: Pt) => ({ x: q.x - d0.x * tail, y: q.y - d0.y * tail });
  const ring = tail > 0 ? [back(outer[0]!), ...outer, ...inner.reverse(), back(inner[inner.length - 1]!)] : [...outer, ...inner.reverse()];
  if (cw > 0) {
    const piece = f.contourPiece ?? 'encre';
    // le trait de contour : plein le long du bord extérieur, plus fin le long du bord intérieur, effilé aux bouts
    strokes.push({ piece, ring: strand(outer, (u) => cw * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.15)))) });
    strokes.push({ piece, ring: strand([...inner].reverse(), (u) => cw * 0.6 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.15)))) });
  }
  const ribs = Math.round(val('ribs', 0));
  const span = Math.max(0, Math.min(1, evalExpr(f.ribSpan, env, 0.6)));
  if (ribs > 0) {
    const rw = evalExpr(f.ribWidth, env, 0.012) * size;
    for (let j = 0; j < ribs; j++) {
      // chaque strie court à une part fixe de l'épaisseur, sur une portion du membre tirée au hasard
      const off = ((j + 1) / (ribs + 1)) * 2 - 1;
      const [r1, r2] = [hash(env.seed ?? 1, depth, j, env.i ?? 0, 11), hash(env.seed ?? 1, depth, j, env.i ?? 0, 23)];
      const [k0, k1] = [Math.round(N * 0.125 * (1 - span) * (1 + 3 * r1)), Math.round(N * (span + (1 - span) * 0.875 * r2))];
      const run = spine.slice(k0, k1 + 1).map((s, k) => ({ x: s.p.x + s.n.x * half[k0 + k]! * off * 0.92, y: s.p.y + s.n.y * half[k0 + k]! * off * 0.92 }));
      // un trait long part de la racine : il se prolonge sous le pied avec le membre
      const pts = tail > 0 && k0 === 0 && run.length ? [back(run[0]!), ...run] : run;
      const ringR = strand(pts, (u) => rw * Math.sin(Math.PI * u));
      if (ringR.length) strokes.push({ piece: f.ribPiece ?? 'stries', ring: ringR });
    }
  }
  for (const b of f.bands ?? []) {
    const [u0, u1] = [Math.max(0, evalExpr(b.from, env, 0)), Math.min(1, evalExpr(b.to, env, 1))];
    const [k0, k1] = [Math.round(u0 * N), Math.round(u1 * N)];
    if (k1 - k0 < 2) continue;
    // la place et la largeur se lisent en chaque point (`x` le long du membre) : une bande peut onduler, s'épaissir, naître de rien
    const spot = spine.slice(k0, k1 + 1).map((_, j) => ((along.x = (k0 + j) / N), [evalExpr(b.at, along, 0), Math.max(0, evalExpr(b.width, along, 0.2)) / 2] as const));
    const edge = (sign: 1 | -1) =>
      spine.slice(k0, k1 + 1).map((sp, j) => {
        const v = j / (k1 - k0);
        // effilée au bout, et au départ si elle ne part pas du pied
        const pinch = Math.pow(Math.max(0, Math.min(1, (1 - v) * 3, k0 > 0 ? v * 3 : 1)), 0.6);
        const o = half[k0 + j]! * Math.max(-1, Math.min(1, spot[j]![0] + sign * spot[j]![1] * pinch));
        return { x: sp.p.x + sp.n.x * o, y: sp.p.y + sp.n.y * o };
      });
    const [hi, lo] = [edge(1), edge(-1)];
    const foot = tail > 0 && k0 === 0 ? [back(lo[0]!), back(hi[0]!)] : [];
    strokes.push({ piece: b.piece, ring: [...foot, ...hi, ...lo.reverse()] });
  }
  return { form: name, root, depth, size, piece: f.piece, ring, spine, half, strokes };
}

/** Repère à la position s (0..1) d'une colonne, sur le côté demandé. */
function frameAt(spine: Frame[], half: number[], s: number, side: 1 | -1 | 0): { f: Frame; w: number } {
  const x = Math.max(0, Math.min(1, s)) * (spine.length - 1);
  const k = Math.min(spine.length - 2, Math.floor(x));
  const u = x - k;
  const [a, b] = [spine[Math.max(0, k)]!, spine[Math.min(spine.length - 1, k + 1)]!];
  const mix = (p: Pt, q: Pt) => ({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u });
  const h = (half[Math.max(0, k)] ?? 0) + ((half[Math.min(half.length - 1, k + 1)] ?? 0) - (half[Math.max(0, k)] ?? 0)) * u;
  const [p, d, n0] = [mix(a.p, b.p), mix(a.d, b.d), mix(a.n, b.n)];
  const n = side === -1 ? { x: -n0.x, y: -n0.y } : n0;
  return { f: { p: side === 0 ? p : { x: p.x + n.x * h, y: p.y + n.y * h }, d, n }, w: h * 2 };
}

/** Une ancre sur le chemin de départ : sa place (0..1 le long du chemin) et sa taille. */
export interface Anchor {
  s: number;
  size: number;
}
/** Ce qu'un geste apporte au déploiement : le chemin de départ (dans les unités de la description) et ses ancres. */
export interface Start {
  base?: Pt[];
  anchors?: Anchor[];
}

export interface Grown {
  nodes: Node[];
  /** Le chemin de départ, de gauche à droite, et celui de chaque plan (le premier plan d'abord). */
  base: Pt[];
  bases: Pt[][];
  width: number;
  depth: number;
  /** Vrai si le plafond de formes a coupé le déploiement. */
  capped: boolean;
  /** Les réglages lus au déploiement (pour ce qui se calcule au rendu). */
  env: Env;
}

/** Le même chemin en `n` points à pas égal. */
function resampleLine(pts: Pt[], n: number): Pt[] {
  const acc = [0];
  for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y));
  const total = acc[acc.length - 1] || 1;
  let j = 1;
  return Array.from({ length: n }, (_, k) => {
    const at = (total * k) / (n - 1);
    while (j < pts.length - 1 && acc[j]! < at) j++;
    const [a, b] = [pts[j - 1]!, pts[j]!];
    const f = Math.max(0, Math.min(1, (at - acc[j - 1]!) / (acc[j]! - acc[j - 1]! || 1)));
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  });
}

/**
 * Déploie une description : les règles « base » se posent sur la ligne de départ, puis chaque forme posée reçoit
 * les règles qui la visent, niveau après niveau, jusqu'au détail demandé (`detail`), à la taille minimale ou au plafond.
 * `t` est le temps (0..1, une boucle) ; `seed` la graine.
 */
export function grow(def: ShapeDef, values: Record<string, number> = {}, t = 0, start: Start = {}): Grown {
  const P: Env = { t, seed: 1, detail: 3, plan: 0 };
  for (const p of def.params) P[p.key] = values[p.key] ?? p.def;
  if (values.seed !== undefined) P.seed = values.seed;
  if (values.detail !== undefined) P.detail = values.detail;
  const depth = def.ground ? Math.max(0, evalExpr(def.ground.depth, P, 0)) : 0;
  const max = def.maxForms ?? 1500;
  const minSize = def.minSize ?? 0.006;
  const nodes: Node[] = [];
  let capped = false;
  // le chemin de départ : celui du geste, ou une ligne horizontale ; son côté extérieur est le dessus
  const flat = Math.max(0.1, evalExpr(def.base.length, P, 1));
  let line: Pt[] = start.base && start.base.length > 1 ? start.base : Array.from({ length: 65 }, (_, k) => ({ x: (flat * k) / 64, y: 0 }));
  const framesOf = (pts: Pt[]): Frame[] =>
    pts.map((p, k) => {
      const [a, b] = [pts[Math.max(0, k - 1)]!, pts[Math.min(pts.length - 1, k + 1)]!];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
      return { p, d, n: { x: d.y, y: -d.x } };
    });
  let base = framesOf(line);
  let W = line.reduce((sum, p, k) => (k ? sum + Math.hypot(p.x - line[k - 1]!.x, p.y - line[k - 1]!.y) : 0), 0);
  P.L = W;
  P.unit = W;
  if (def.base.stroke) {
    const w = evalExpr(def.base.stroke.width, P, 0.02) * W;
    nodes.push({ form: 'base', root: 0, depth: 0, size: W, piece: def.base.stroke.piece, ring: strand(line, (u) => w * Math.pow(1 - u, 0.9)), spine: base, half: base.map(() => 0), strokes: [] });
  }
  let roots = 0;
  let plan = 0;
  let shrink = 1;
  /** Passe d'essai : on relève seulement où se posent les formes qui soulèvent la base. */
  let probe: { x: number; size: number; rise: number; dig: number; width: number }[] | null = null;
  const visit = (on: string, spine: Frame[], half: number[], L: number, d: number, path: number, root = -1, layer = 0) => {
    def.rules.forEach((r, ri) => {
      let shared = -1;
      if (r.on !== on || (r.level ?? 1) > P.detail! || d > 8) return;
      if (probe && !r.swell) return;
      const f = def.forms[r.pose];
      if (!f) return;
      const env0: Env = { ...P, d, L, s: 0, i: 0, n: 1, u: 0, W: 0, rnd: 0, rnd2: 0, rnd3: 0 };
      const anchors = r.anchored && on === 'base' && start.anchors?.length ? start.anchors : null;
      const n = anchors ? anchors.length : Math.max(0, Math.min(200, Math.round(evalExpr(r.count, env0, 1))));
      const [s0, s1] = [evalExpr(r.from, env0, 0), evalExpr(r.to, env0, 1)];
      for (let i = 0; i < n; i++) {
        if (nodes.length >= max) {
          capped = true;
          return;
        }
        const u = n > 1 ? i / (n - 1) : 0.5;
        const id = path * 31 + ri * 7 + i + 1;
        const rnd = hash(P.seed!, d, ri, i, path, 1);
        const env: Env = { ...env0, i, n, u, rnd, rnd2: hash(P.seed!, d, ri, i, path, 2), rnd3: hash(P.seed!, d, ri, i, path, 3) };
        const jit = evalExpr(r.jitter, env, 0) * (n > 1 ? (s1 - s0) / (n - 1) : 0) * (env.rnd3! - 0.5);
        // les ancres du geste sont celles du premier plan ; derrière, les formes se décalent
        const s = anchors ? (plan ? 0.04 + 0.92 * ((anchors[i]!.s + 0.37 * plan) % 1) : anchors[i]!.s) : Math.max(0, Math.min(1, s0 + (s1 - s0) * (n > 1 ? u : 1) + jit));
        if (anchors) env.a = anchors[i]!.size;
        env.s = s;
        const side: 1 | -1 | 0 = r.side === 'axis' ? 0 : r.side === 'in' ? -1 : r.side === 'both' ? (i % 2 ? -1 : 1) : 1;
        const at = frameAt(spine, half, s, side);
        env.W = at.w;
        const size = evalExpr(anchors ? (r.anchorSize ?? r.size) : r.size, env, 0.1) * (d === 1 ? shrink : 1);
        if (size < minSize) continue;
        if (probe) {
          const w = r.swell!;
          probe.push({ x: at.f.p.x, size, rise: evalExpr(w.rise, env, 0), dig: evalExpr(w.dig, env, 0), width: Math.max(0.05, evalExpr(w.width, env, 1)) });
          continue;
        }
        const lift = evalExpr(r.lift, env, 0) * size;
        const fr: Frame = lift ? { ...at.f, p: { x: at.f.p.x + at.f.n.x * lift, y: at.f.p.y + at.f.n.y * lift } } : at.f;
        const g = root >= 0 ? root : r.together ? (shared < 0 ? (shared = roots++) : shared) : roots++;
        const z = r.layer === undefined ? layer : Math.round(evalExpr(r.layer, env, layer));
        const node = build(r.pose, f, fr, size, evalExpr(r.angle, env, 90), d, env, r.set, g, def.motifs);
        node.plan = plan;
        node.layer = z;
        nodes.push(node);
        visit(r.pose, node.spine, node.half, size, d + 1, id, g, z);
      }
    });
  };
  const count = def.plans ? Math.max(1, Math.min(6, Math.round(evalExpr(def.plans.count, P, 1)))) : 1;
  const rise = def.plans ? evalExpr(def.plans.rise, P, 0) : 0;
  const scale = def.plans ? evalExpr(def.plans.scale, P, 1) : 1;
  if (def.rules.some((r) => r.on === 'base' && r.swell)) {
    probe = [];
    visit('base', base, line.map(() => 0), W, 1, 0);
    const lifts = probe;
    probe = null;
    if (lifts.length) {
      // y vers le bas : la bosse monte derrière la forme (son dos), le creux se creuse devant elle (sa face)
      const bell = (v: number) => Math.exp(-v * v);
      line = resampleLine(line, 96).map((p) => {
        let y = p.y;
        for (const l of lifts) {
          const w = l.width * l.size;
          y += l.size * (l.dig * bell((p.x - l.x - 1.1 * w) / (0.6 * w)) - l.rise * bell((p.x - l.x + 0.15 * w) / w));
        }
        return { x: p.x, y };
      });
      base = framesOf(line);
      W = line.reduce((sum, p, k) => (k ? sum + Math.hypot(p.x - line[k - 1]!.x, p.y - line[k - 1]!.y) : 0), 0);
      P.L = W;
      P.unit = W;
    }
  }
  const bases: Pt[][] = [];
  for (plan = 0; plan < count; plan++) {
    const pts = plan ? line.map((q) => ({ x: q.x, y: q.y - rise * plan })) : line;
    bases.push(pts);
    P.plan = plan;
    shrink = Math.pow(scale, plan);
    visit('base', plan ? framesOf(pts) : base, pts.map(() => 0), W, 1, plan * 977);
  }
  return { nodes, base: line, bases, width: W, depth, capped, env: P };
}

// --- rendu en pièces (aplats réunis + traits), pour l'atelier ---

const poly = (R: Pt[]): Polygon => [R.map((p) => [Math.round(p.x * 1e5) / 1e5, Math.round(p.y * 1e5) / 1e5] as [number, number])];
/** Les mêmes polygones posés sur une grille (points doublés retirés) : le repli quand polygon-clipping échoue. */
function onGrid(mp: MultiPolygon, q: number): MultiPolygon {
  const out: MultiPolygon = [];
  for (const pg of mp) {
    const rings = pg
      .map((R) => {
        const r: [number, number][] = [];
        for (const [x, y] of R) {
          const pt: [number, number] = [Math.round(x / q) * q, Math.round(y / q) * q];
          const last = r[r.length - 1];
          if (!last || last[0] !== pt[0] || last[1] !== pt[1]) r.push(pt);
        }
        return r;
      })
      .filter((r) => r.length > 3);
    if (rings.length) out.push(rings);
  }
  return out;
}
/** Opération entre polygones qui ne lance jamais : en cas d'échec, on réessaie sur une grille de plus en plus large. */
function bool(kind: 'union' | 'difference' | 'intersection', a: MultiPolygon, b: MultiPolygon, fallback: MultiPolygon): MultiPolygon {
  for (const q of [0, 2e-4, 1e-3]) {
    try {
      return q ? polygonClipping[kind](onGrid(a, q), onGrid(b, q)) : polygonClipping[kind](a, b);
    } catch {
      // grille suivante
    }
  }
  return fallback;
}
/** Réunion par moitiés (bien plus rapide qu'une réunion un par un quand les formes sont nombreuses). */
function unionAll(list: MultiPolygon[]): MultiPolygon {
  const ok = list.filter((g) => g.length);
  if (!ok.length) return [];
  if (ok.length === 1) return ok[0]!;
  if (ok.length === 2) return bool('union', ok[0]!, ok[1]!, [...ok[0]!, ...ok[1]!]);
  const mid = ok.length >> 1;
  const [a, b] = [unionAll(ok.slice(0, mid)), unionAll(ok.slice(mid))];
  return bool('union', a, b, [...a, ...b]);
}

const open = (R: [number, number][]) => (R.length > 1 && R[0]![0] === R[R.length - 1]![0] && R[0]![1] === R[R.length - 1]![1] ? R.slice(0, -1) : R);

/** La nappe sous le chemin de départ : du chemin jusqu'à `depth` sous son point le plus bas. */
function groundOf(def: ShapeDef, g: Grown, plan = 0): MultiPolygon {
  const base = g.bases[plan];
  if (!def.ground || !(g.depth > 0) || !base) return [];
  const [a, b] = [base[0]!, base[base.length - 1]!];
  const bottom = Math.max(...g.base.map((p) => p.y)) + g.depth;
  return [poly([...base, { x: b.x, y: bottom }, { x: a.x, y: bottom }])];
}
function boxOf(g: Grown): [number, number, number, number] {
  const xs = g.bases.flatMap((b) => b.map((p) => p.x));
  const ys = g.bases.flatMap((b) => b.map((p) => p.y));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...g.base.map((p) => p.y)) + g.depth];
}

/** Un trait laissé à l'écran : sa pièce, son épaisseur, ses points, fermé ou non. */
export interface Line {
  piece: string;
  width: number;
  pts: Pt[];
  closed: boolean;
}

export interface Pieces {
  /** Par pièce : ses anneaux (aplat réuni, ou traits réunis). */
  rings: Record<string, Pt[][]>;
  /** Traits à tracer par l'écran (rendu assemblé) : le contour visible de chaque ensemble et le bord des zones. */
  lines: Line[];
  box: { x0: number; y0: number; x1: number; y1: number };
}

/** Les pièces d'une forme déployée : un aplat réuni par pièce, les traits réunis par pièce, la nappe de base. */
export function pieces(def: ShapeDef, g: Grown): Pieces {
  if (def.outline) return assembled(def, g);
  const fills: Record<string, MultiPolygon[]> = {};
  const lines: Record<string, MultiPolygon[]> = {};
  for (const n of g.nodes) {
    if (n.piece && n.ring.length > 2) (fills[n.piece] ??= []).push([poly(n.ring)]);
    for (const s of n.strokes) if (s.ring.length > 2) (lines[s.piece] ??= []).push([poly(s.ring)]);
  }
  if (def.ground && g.depth > 0) (fills[def.ground.piece] ??= []).push(groundOf(def, g));
  const out: Pieces['rings'] = {};
  let [x0, y0, x1, y1] = boxOf(g);
  for (const [k, list] of [...Object.entries(fills), ...Object.entries(lines)]) {
    const u = unionAll(list);
    // polygon-clipping referme ses anneaux (dernier point = premier) ; une pièce d'un seul polygone ne passe pas par lui
    const rs = u.flatMap((pg) => pg.map((R) => open(R).map(([x, y]) => ({ x, y }))));
    out[k] = [...(out[k] ?? []), ...rs];
    for (const R of rs)
      for (const p of R) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
  }
  return { rings: out, lines: [], box: { x0, y0, x1, y1 } };
}

const minus = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? bool('difference', a, b, a) : a);

/** Le point est-il dans la surface (parité sur les anneaux de chaque polygone) ? */
function inside(mp: MultiPolygon, x: number, y: number): boolean {
  for (const pg of mp) {
    let odd = false;
    for (const R of pg)
      for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
        const [a, b] = [R[i]!, R[j]!];
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
      }
    if (odd) return true;
  }
  return false;
}

/**
 * Les traits visibles d'un contour : chaque anneau, coupé là où `hidden` le cache (ce qui passe devant, ou le bord du cadre).
 * Rien n'est calculé en polygones : c'est l'écran qui trace le trait, à son épaisseur.
 */
function edgesOf(mp: MultiPolygon, piece: string, width: number, hidden: (x: number, y: number) => boolean): Line[] {
  const out: Line[] = [];
  for (const pg of mp)
    for (const R0 of pg) {
      const R = open(R0);
      if (R.length < 3) continue;
      const seen = R.map(([x, y]) => !hidden(x, y));
      if (seen.every(Boolean)) {
        out.push({ piece, width, closed: true, pts: R.map(([x, y]) => ({ x, y })) });
        continue;
      }
      // on part d'un point caché pour ne pas couper un tronçon visible en deux
      const from = seen.indexOf(false);
      let run: Pt[] = [];
      for (let k = 1; k <= R.length; k++) {
        const i = (from + k) % R.length;
        if (seen[i]) run.push({ x: R[i]![0], y: R[i]![1] });
        else {
          if (run.length > 1) out.push({ piece, width, closed: false, pts: run });
          run = [];
        }
      }
    }
  return out;
}

/**
 * Lisse un contour fermé : rééchantillonné à pas régulier puis adouci sur un rayon `r`. Les points que `pin` retient ne bougent pas.
 * On garde la réunion avec le contour d'origine : les pointes restent, seuls les creux (les jonctions) s'arrondissent.
 */
function soften(mp: MultiPolygon, r: number, pin?: (x: number, y: number) => boolean): MultiPolygon {
  if (!(r > 0) || !mp.length) return mp;
  const h = r / 3;
  const round: MultiPolygon = [];
  for (const pg of mp) {
    const rings: [number, number][][] = [];
    for (const R0 of pg) {
      const R = open(R0);
      const pts: [number, number][] = [];
      R.forEach((a, k) => {
        const b = R[(k + 1) % R.length]!;
        const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / h));
        for (let j = 0; j < n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
      });
      if (pts.length < 8) continue;
      const fixed = pts.map(([x, y]) => !!pin?.(x, y));
      let cur = pts;
      for (let pass = 0; pass < 8; pass++) {
        const N = cur.length;
        cur = cur.map((q, k) => {
          if (fixed[k]) return q;
          const [a, b] = [cur[(k + N - 1) % N]!, cur[(k + 1) % N]!];
          return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] as [number, number];
        });
      }
      rings.push(cur.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]));
    }
    if (rings.length) round.push(rings);
  }
  return bool('union', mp, round, mp);
}

/**
 * Rendu assemblé : chaque ensemble (une vague et tout ce qu'elle porte) devient un seul chemin, lissé aux jonctions ;
 * l'ensemble posé après passe devant et cache ce qu'il recouvre ; la nappe de base passe devant tout. Les pièces d'aplat
 * sont des zones incluses dans ce chemin (la dernière de `pieces` l'emporte), les stries restent dans leur zone, et le
 * trait suit le contour résultant, le bord des zones et les coutures (le `contour` d'une sous-forme, gardé dans le chemin).
 * Le trait de contour n'est pas calculé : il sort en lignes (`lines`) que l'écran trace.
 */
function assembled(def: ShapeDef, g: Grown): Pieces {
  const order = def.pieces;
  const ink = def.outline!;
  const frame = boxOf(g);
  const bounded = !!def.ground && g.depth > 0;
  const w = Math.max(0, evalExpr(ink.width, { L: g.width }, 0.01));
  const r = Math.max(0, evalExpr(ink.smooth, { L: g.width }, 0));
  const zones: Record<string, MultiPolygon[]> = {};
  const inks: MultiPolygon[] = [];
  const lines: Line[] = [];
  const off = (x: number, y: number) => bounded && (x < frame[0] - 1e-6 || x > frame[2] + 1e-6 || y > frame[3] - 1e-6);
  // une nappe de base borne la forme : rien ne dépasse de ses côtés (un pied de vague au bord du dessin)
  const side: MultiPolygon = [poly([{ x: frame[0], y: frame[1] - 1e3 }, { x: frame[2], y: frame[1] - 1e3 }, { x: frame[2], y: frame[3] }, { x: frame[0], y: frame[3] }])];
  // du premier plan vers le fond : `front` est tout ce qui passe devant le plan en cours
  let front: MultiPolygon = [];
  for (let plan = 0; plan < g.bases.length; plan++) {
    // un groupe = une couche d'un ensemble ; rangés par ensemble puis par couche, le dernier est devant
    const byKey = new Map<number, Node[]>();
    for (const n of g.nodes) {
      if ((n.plan ?? 0) !== plan) continue;
      const key = n.root * 64 + Math.max(0, Math.min(63, n.layer ?? 0));
      byKey.set(key, [...(byKey.get(key) ?? []), n]);
    }
    const groups = [...byKey.keys()].sort((a, b) => a - b).map((k) => byKey.get(k)!);
    const ground = groundOf(def, g, plan);
    // dans un plan, la nappe est le fond : ses formes passent devant elle, chaque ensemble devant ceux posés avant lui, chaque couche
    // devant les plus basses. Un corps de la même pièce que la nappe se fond en elle : son contour ne se trace pas sous le niveau.
    let cover = front;
    for (let gi = groups.length - 1; gi >= 0; gi--) {
      const nodes = groups[gi];
      if (!nodes) continue;
      const fill: Record<string, MultiPolygon> = {};
      const marks: Record<string, MultiPolygon[]> = {};
      for (const k of order) {
        const list = nodes.filter((n) => n.piece === k && n.ring.length > 2).map((n) => [poly(n.ring)] as MultiPolygon);
        if (list.length) fill[k] = unionAll(list);
      }
      for (const n of nodes) for (const st of n.strokes) if (st.ring.length > 2) (marks[st.piece] ??= []).push([poly(st.ring)]);
      const whole = soften(unionAll(Object.values(fill)), r);
      // les zones : la première pièce est le corps du chemin ; les suivantes s'y incluent, la dernière l'emporte
      const first = order.find((k) => fill[k]);
      const kept: Record<string, MultiPolygon> = {};
      order.forEach((k, i) => {
        if (!fill[k] || k === first) return;
        const above = unionAll(order.slice(i + 1).flatMap((q) => (fill[q] ? [fill[q]!] : [])));
        kept[k] = bool('intersection', minus(fill[k]!, above), whole, []);
      });
      let body = minus(whole, unionAll(Object.values(kept)));
      const banded: MultiPolygon[] = [];
      const inked: MultiPolygon[] = [];
      for (const [k, list] of Object.entries(marks)) {
        // les stries et les bandes restent dans le corps ; les coutures (traits à l'encre) dans tout le chemin
        const within = bool('intersection', unionAll(list), k === ink.piece ? whole : body, []);
        if (k === ink.piece) inked.push(within);
        // une bande de la même pièce qu'une zone posée se fond en elle (l'ourlet d'écume et ses griffes : un seul contour)
        else if (kept[k]) kept[k] = unionAll([kept[k]!, within]);
        else banded.push(((zones[k] ??= []).push(minus(within, cover)), within));
      }
      if (banded.length || Object.keys(marks).some((k) => kept[k])) body = minus(whole, unionAll(Object.values(kept)));
      if (first) (zones[first] ??= []).push(minus(body, cover));
      for (const [k, z] of Object.entries(kept)) (zones[k] ??= []).push(minus(z, cover));
      for (const z of inked) inks.push(minus(z, cover));
      if (w > 0) {
        const before = cover;
        const hidden = (x: number, y: number) => off(x, y) || inside(before, x, y);
        const melts = !!def.ground && first === def.ground.piece && !(nodes[0]?.layer ?? 0);
        const sunk = melts ? (x: number, y: number) => hidden(x, y) || inside(ground, x, y) : hidden;
        lines.push(...edgesOf(whole, ink.piece, w, sunk), ...Object.values(kept).flatMap((z) => edgesOf(z, ink.piece, w * 0.7, hidden)), ...banded.flatMap((z) => edgesOf(z, ink.piece, w * 0.6, hidden)));
      }
      cover = unionAll([cover, whole]);
    }
    // le chemin résultant du plan : tout réuni (et lissé si la description le demande : la nappe garde ses côtés et son fond droits)
    const all = unionAll([cover, ground]);
    const result = r > 0 ? soften(all, r, (x, y) => x < frame[0] + 1e-4 || x > frame[2] - 1e-4 || y > frame[3] - 1e-4) : all;
    if (def.ground) (zones[def.ground.piece] ??= []).push(minus(ground, cover), r > 0 ? minus(result, all) : []);
    const line = g.bases[plan];
    if (def.ground?.bands && ground.length && line) {
      const env: Env = { ...g.env, x: 0, L: g.width };
      for (const b of def.ground.bands) {
        const [hi, lo]: [Pt[], Pt[]] = [[], []];
        line.forEach((q, k) => {
          env.x = k / (line.length - 1);
          const [c, hw] = [evalExpr(b.at, env, 0.3), Math.max(0, evalExpr(b.width, env, 0.1)) / 2];
          hi.push({ x: q.x, y: q.y + Math.max(0, c - hw) * g.depth });
          lo.push({ x: q.x, y: q.y + Math.min(1, c + hw) * g.depth });
        });
        const seen = minus(bool('intersection', [poly([...hi, ...lo.reverse()])], ground, []), cover);
        (zones[b.piece] ??= []).push(seen);
        if (w > 0) lines.push(...edgesOf(seen, ink.piece, w * 0.6, off));
      }
    }
    // le contour du plan : là où il n'est pas derrière un plan plus proche, il cerne tout ce qui est uni jusqu'ici
    if (w > 0) lines.push(...edgesOf(bounded ? bool('intersection', result, side, result) : result, ink.piece, w, () => false));
    front = result;
  }
  if (inks.length) zones[ink.piece] = inks;
  const out: Pieces['rings'] = {};
  let [x0, y0, x1, y1] = boxOf(g);
  for (const [k, list] of Object.entries(zones)) {
    const whole = unionAll(list);
    const rs = (bounded ? bool('intersection', whole, side, whole) : whole).flatMap((pg) => pg.map((R) => open(R).map(([x, y]) => ({ x, y }))));
    if (!rs.length) continue;
    out[k] = rs;
    for (const R of rs)
      for (const q of R) {
        x0 = Math.min(x0, q.x);
        y0 = Math.min(y0, q.y);
        x1 = Math.max(x1, q.x);
        y1 = Math.max(y1, q.y);
      }
  }
  return { rings: out, lines, box: { x0, y0, x1, y1 } };
}

/** La silhouette entière (tous les aplats réunis, nappe comprise) : la forme vue comme une seule pièce. */
export function silhouette(def: ShapeDef, g: Grown): Pt[][] {
  const list = g.nodes.filter((n) => n.piece && n.ring.length > 2).map((n) => [poly(n.ring)] as MultiPolygon);
  for (let p = 0; p < g.bases.length; p++) {
    const ground = groundOf(def, g, p);
    if (ground.length) list.push(ground);
  }
  return unionAll(list).flatMap((pg) => pg.map((R) => open(R).map(([x, y]) => ({ x, y }))));
}
