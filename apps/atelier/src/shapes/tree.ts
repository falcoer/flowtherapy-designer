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
  /** Courbure totale, en degrés : le membre tourne de sa direction de départ vers l'avant du chemin qui le porte. */
  bend?: Expr;
  /** Où la courbure se fait : 1 = régulière, > 1 = surtout vers le bout (une crosse, une volute). */
  bendPow?: Expr;
  /** Effilement : 0 = épaisseur constante, 1 = en pointe droite, < 1 = bout rond, > 1 = pointe fine. */
  taper?: Expr;
  /** Épaisseur au pied, en part de `width` (0 = le membre part d'une pointe, comme une feuille). */
  foot?: Expr;
  /** Pièce (couche) qui reçoit l'aplat. Absente : pas d'aplat (un simple trait). */
  piece?: string;
  /** Trait de contour : son épaisseur (en parts de la taille) et sa pièce. */
  contour?: Expr;
  contourPiece?: string;
  /** Traits intérieurs qui suivent le membre (stries d'une gravure) : nombre, épaisseur, pièce. */
  ribs?: Expr;
  ribWidth?: Expr;
  ribPiece?: string;
}

/** Une règle de pose : sur chaque forme `on` (« base » = le chemin de départ), poser des `pose`. */
export interface Rule {
  on: string;
  pose: string;
  /** Niveau de détail à partir duquel la règle joue (1 par défaut). */
  level?: number;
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
  set?: Partial<Record<'width' | 'bend' | 'bendPow' | 'taper' | 'foot' | 'ribs', Expr>>;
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

export interface ShapeDef {
  name: string;
  params: ParamDef[];
  /** Chemin de départ : une ligne horizontale (longueur) ; les règles `on: 'base'` s'y posent. */
  base: { length: Expr };
  /** Nappe sous la ligne de base (une eau) : sa profondeur et sa pièce. */
  ground?: { depth: Expr; piece: string };
  forms: Record<string, FormDef>;
  rules: Rule[];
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
function build(name: string, f: FormDef, at: Frame, size: number, angle: number, depth: number, env: Env, over: Rule['set']): Node {
  const val = (k: keyof NonNullable<Rule['set']>, def: number) => evalExpr(over?.[k] ?? (f[k] as Expr | undefined), env, def);
  const width = val('width', 0.3) * size;
  const strokes: Node['strokes'] = [];
  const cw = evalExpr(f.contour, env, 0) * size;
  if (f.disc) {
    const r = width / 2;
    const c = { x: at.p.x + at.n.x * r, y: at.p.y + at.n.y * r };
    const ring = circle(c, r);
    if (cw > 0) strokes.push({ piece: f.contourPiece ?? 'encre', ring: strand([...ring, ring[0]!, ring[1]!], () => cw) });
    return { form: name, depth, size, piece: f.piece, ring, spine: [{ p: c, d: at.d, n: at.n }], half: [r], strokes };
  }
  const bend = rad(val('bend', 0));
  const bp = Math.max(0.2, val('bendPow', 1));
  const taper = Math.max(0, val('taper', 1));
  const foot = Math.max(0, Math.min(1, val('foot', 1)));
  const a0 = rad(angle);
  const N = Math.max(8, Math.min(56, Math.round(8 + Math.abs(bend) * 6)));
  const spine: Frame[] = [];
  const half: number[] = [];
  let p = at.p;
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    const a = a0 - bend * Math.pow(u, bp);
    const d = { x: at.d.x * Math.cos(a) + at.n.x * Math.sin(a), y: at.d.y * Math.cos(a) + at.n.y * Math.sin(a) };
    const n = { x: -at.d.x * Math.sin(a) + at.n.x * Math.cos(a), y: -at.d.y * Math.sin(a) + at.n.y * Math.cos(a) };
    if (k) p = { x: p.x + (d.x * size) / N, y: p.y + (d.y * size) / N };
    spine.push({ p, d, n });
    // l'épaisseur : pleine (ou réduite au pied) puis effilée jusqu'au bout
    const rise = foot >= 1 ? 1 : foot + (1 - foot) * Math.min(1, u / 0.3) * (2 - Math.min(1, u / 0.3));
    half.push((width / 2) * rise * (taper > 0 ? Math.pow(1 - u, taper) : 1));
  }
  const outer = spine.map((s, k) => ({ x: s.p.x + s.n.x * half[k]!, y: s.p.y + s.n.y * half[k]! }));
  const inner = spine.map((s, k) => ({ x: s.p.x - s.n.x * half[k]!, y: s.p.y - s.n.y * half[k]! }));
  const ring = [...outer, ...inner.reverse()];
  if (cw > 0) {
    const piece = f.contourPiece ?? 'encre';
    // le trait de contour : plein le long du bord extérieur, plus fin le long du bord intérieur, effilé aux bouts
    strokes.push({ piece, ring: strand(outer, (u) => cw * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.15)))) });
    strokes.push({ piece, ring: strand([...inner].reverse(), (u) => cw * 0.6 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.15)))) });
  }
  const ribs = Math.round(val('ribs', 0));
  if (ribs > 0) {
    const rw = evalExpr(f.ribWidth, env, 0.012) * size;
    for (let j = 0; j < ribs; j++) {
      // chaque strie court à une part fixe de l'épaisseur, sur une portion du membre tirée au hasard
      const off = ((j + 1) / (ribs + 1)) * 2 - 1;
      const [r1, r2] = [hash(env.seed ?? 1, depth, j, env.i ?? 0, 11), hash(env.seed ?? 1, depth, j, env.i ?? 0, 23)];
      const [k0, k1] = [Math.round(N * 0.05 * (1 + 3 * r1)), Math.round(N * (0.6 + 0.35 * r2))];
      const pts = spine.slice(k0, k1 + 1).map((s, k) => ({ x: s.p.x + s.n.x * half[k0 + k]! * off * 0.92, y: s.p.y + s.n.y * half[k0 + k]! * off * 0.92 }));
      const ringR = strand(pts, (u) => rw * Math.sin(Math.PI * u));
      if (ringR.length) strokes.push({ piece: f.ribPiece ?? 'stries', ring: ringR });
    }
  }
  return { form: name, depth, size, piece: f.piece, ring, spine, half, strokes };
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

export interface Grown {
  nodes: Node[];
  width: number;
  depth: number;
  /** Vrai si le plafond de formes a coupé le déploiement. */
  capped: boolean;
}

/**
 * Déploie une description : les règles « base » se posent sur la ligne de départ, puis chaque forme posée reçoit
 * les règles qui la visent, niveau après niveau, jusqu'au détail demandé (`detail`), à la taille minimale ou au plafond.
 * `t` est le temps (0..1, une boucle) ; `seed` la graine.
 */
export function grow(def: ShapeDef, values: Record<string, number> = {}, t = 0): Grown {
  const P: Env = { t, seed: 1, detail: 3 };
  for (const p of def.params) P[p.key] = values[p.key] ?? p.def;
  if (values.seed !== undefined) P.seed = values.seed;
  if (values.detail !== undefined) P.detail = values.detail;
  const W = Math.max(0.1, evalExpr(def.base.length, P, 1));
  const depth = def.ground ? Math.max(0, evalExpr(def.ground.depth, P, 0)) : 0;
  const max = def.maxForms ?? 1500;
  const minSize = def.minSize ?? 0.006;
  const nodes: Node[] = [];
  let capped = false;
  const base: Frame[] = Array.from({ length: 33 }, (_, k) => ({ p: { x: (W * k) / 32, y: 0 }, d: { x: 1, y: 0 }, n: { x: 0, y: -1 } }));
  const visit = (on: string, spine: Frame[], half: number[], L: number, d: number, path: number) => {
    def.rules.forEach((r, ri) => {
      if (r.on !== on || (r.level ?? 1) > P.detail! || d > 8) return;
      const f = def.forms[r.pose];
      if (!f) return;
      const env0: Env = { ...P, d, L, s: 0, i: 0, n: 1, u: 0, W: 0, rnd: 0, rnd2: 0, rnd3: 0 };
      const n = Math.max(0, Math.min(200, Math.round(evalExpr(r.count, env0, 1))));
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
        const s = Math.max(0, Math.min(1, s0 + (s1 - s0) * (n > 1 ? u : 1) + jit));
        env.s = s;
        const side: 1 | -1 | 0 = r.side === 'axis' ? 0 : r.side === 'in' ? -1 : r.side === 'both' ? (i % 2 ? -1 : 1) : 1;
        const at = frameAt(spine, half, s, side);
        env.W = at.w;
        const size = evalExpr(r.size, env, 0.1);
        if (size < minSize) continue;
        const lift = evalExpr(r.lift, env, 0) * size;
        const fr: Frame = lift ? { ...at.f, p: { x: at.f.p.x + at.f.n.x * lift, y: at.f.p.y + at.f.n.y * lift } } : at.f;
        const node = build(r.pose, f, fr, size, evalExpr(r.angle, env, 90), d, env, r.set);
        nodes.push(node);
        visit(r.pose, node.spine, node.half, size, d + 1, id);
      }
    });
  };
  visit('base', base, base.map(() => 0), W, 1, 0);
  return { nodes, width: W, depth, capped };
}

// --- rendu en pièces (aplats réunis + traits), pour l'atelier ---

const poly = (R: Pt[]): Polygon => [R.map((p) => [Math.round(p.x * 1e5) / 1e5, Math.round(p.y * 1e5) / 1e5] as [number, number])];
function safe(op: () => MultiPolygon, fallback: MultiPolygon): MultiPolygon {
  try {
    return op();
  } catch {
    return fallback;
  }
}
/** Réunion par moitiés (bien plus rapide qu'une réunion un par un quand les formes sont nombreuses). */
function unionAll(list: MultiPolygon[]): MultiPolygon {
  const ok = list.filter((g) => g.length);
  if (!ok.length) return [];
  if (ok.length === 1) return ok[0]!;
  if (ok.length <= 8) return safe(() => polygonClipping.union(ok[0]!, ...ok.slice(1)), ok.flat());
  const mid = ok.length >> 1;
  const [a, b] = [unionAll(ok.slice(0, mid)), unionAll(ok.slice(mid))];
  return safe(() => polygonClipping.union(a, b), [...a, ...b]);
}

export interface Pieces {
  /** Par pièce : ses anneaux (aplat réuni, ou traits réunis). */
  rings: Record<string, Pt[][]>;
  box: { x0: number; y0: number; x1: number; y1: number };
}

/** Les pièces d'une forme déployée : un aplat réuni par pièce, les traits réunis par pièce, la nappe de base. */
export function pieces(def: ShapeDef, g: Grown): Pieces {
  const fills: Record<string, MultiPolygon[]> = {};
  const lines: Record<string, MultiPolygon[]> = {};
  for (const n of g.nodes) {
    if (n.piece && n.ring.length > 2) (fills[n.piece] ??= []).push([poly(n.ring)]);
    for (const s of n.strokes) if (s.ring.length > 2) (lines[s.piece] ??= []).push([poly(s.ring)]);
  }
  if (def.ground && g.depth > 0) (fills[def.ground.piece] ??= []).push([poly([{ x: 0, y: -0.001 }, { x: g.width, y: -0.001 }, { x: g.width, y: g.depth }, { x: 0, y: g.depth }])]);
  const out: Pieces['rings'] = {};
  let [x0, y0, x1, y1] = [0, 0, g.width, g.depth];
  for (const [k, list] of [...Object.entries(fills), ...Object.entries(lines)]) {
    const u = unionAll(list);
    // polygon-clipping referme ses anneaux (dernier point = premier) ; une pièce d'un seul polygone ne passe pas par lui
    const open = (R: [number, number][]) => (R.length > 1 && R[0]![0] === R[R.length - 1]![0] && R[0]![1] === R[R.length - 1]![1] ? R.slice(0, -1) : R);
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
  return { rings: out, box: { x0, y0, x1, y1 } };
}
