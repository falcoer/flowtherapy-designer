import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Extent, GestureRead, GestureSig } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Gesture, type Guide, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Moteur des surfaces libres (les formes elles-mêmes sont dans organic-forms.ts : tache, cœur, goutte, feuille, lune,
 * demi-cercle, parallélogramme ; d'autres familles s'en servent aussi). Chaque forme est une description
 * (`Spec`) : ses réglages, sa silhouette en fonction d'eux et des gestes en cours, sa signature de geste et ce qu'elle lit
 * dans un tracé. Un même assemblage en fait un générateur.
 * Une seule pièce : on est en 2.5D, le relief et le bord se calculent dans l'atelier comme pour toute forme.
 * Unité : la forme tient dans un rayon de l'ordre de 1 ; y vers le bas.
 */

// --- géométrie ---

export const NONE: MultiPolygon = [];
export const ring = (R: Pt[]): Polygon => [[...R.map((p) => [p.x, p.y] as [number, number]), [R[0]!.x, R[0]!.y]]];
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
export const uni = (gs: MultiPolygon[]): MultiPolygon => {
  const ok = gs.filter((g) => g.length);
  if (!ok.length) return NONE;
  if (ok.length === 1) return ok[0]!;
  return safe(
    (k) => polygonClipping.union(snap(ok[0]!, k), ...ok.slice(1).map((g) => snap(g, k))),
    () => ok.flat(),
  );
};
export const minus = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => (a.length && b.length ? safe((k) => polygonClipping.difference(snap(a, k), snap(b, k)), () => a) : a);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const unit = (a: Anim, k: string, d: number) => clamp01(numOf(a, k, d));
export const deg = (d: number) => (d * Math.PI) / 180;

export function disc(cx: number, cy: number, r: number, n = 64): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n) }));
}
export const turnPt = (p: Pt, a: number, o: Pt = { x: 0, y: 0 }): Pt => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [dx, dy] = [p.x - o.x, p.y - o.y];
  return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
};
export const turnGeom = (g: MultiPolygon, a: number, o: Pt = { x: 0, y: 0 }): MultiPolygon =>
  a ? g.map((pg) => pg.map((R) => R.map(([x, y]) => { const q = turnPt({ x, y }, a, o); return [q.x, q.y] as [number, number]; }))) : g;
export const scaleGeom = (g: MultiPolygon, k: number, o: Pt): MultiPolygon =>
  k === 1 ? g : g.map((pg) => pg.map((R) => R.map(([x, y]) => [o.x + (x - o.x) * k, o.y + (y - o.y) * k] as [number, number])));
const rings = (g: MultiPolygon): Pt[][] => g.flatMap((pg) => pg.map((R) => R.slice(0, -1).map(([x, y]) => ({ x, y }))));
export function boxOf(g: MultiPolygon) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const pg of g) for (const [x, y] of pg[0] ?? []) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 1, y1: 1 };
}
function areaOf(g: MultiPolygon): number {
  let s = 0;
  for (const pg of g)
    pg.forEach((R, k) => {
      let a = 0;
      for (let i = 0, j = R.length - 1; i < R.length; j = i++) a += (R[j]![0] + R[i]![0]) * (R[j]![1] - R[i]![1]);
      s += (k ? -1 : 1) * Math.abs(a / 2);
    });
  return s;
}

/** Point de tangence, sur le cercle (centre `c`, rayon `r`), d'une droite issue de `t` : du côté `side` (+1 ou −1). */
export function tangent(t: Pt, c: Pt, r: number, side: number): Pt {
  const D = Math.hypot(c.x - t.x, c.y - t.y);
  if (D <= r + 1e-9) return { x: c.x + side * r, y: c.y };
  const th = Math.atan2(c.y - t.y, c.x - t.x);
  const b = Math.asin(r / D);
  const L = Math.sqrt(D * D - r * r);
  const a = th + side * b;
  return { x: t.x + L * Math.cos(a), y: t.y + L * Math.sin(a) };
}
/** Arc d'un cercle, de l'angle `a0` à `a1` (sens croissant), `n` pas. */
export function arc(c: Pt, r: number, a0: number, a1: number, n: number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + ((a1 - a0) * i) / n), y: c.y + r * Math.sin(a0 + ((a1 - a0) * i) / n) }));
}
/** Une goutte : un cercle prolongé de deux tangentes jusqu'à la pointe `t`. */
export function dropOutline(c: Pt, r: number, t: Pt): Pt[] {
  const pr = tangent(t, c, r, -1);
  const pl = tangent(t, c, r, 1);
  let a0 = Math.atan2(pr.y - c.y, pr.x - c.x);
  let a1 = Math.atan2(pl.y - c.y, pl.x - c.x);
  // le grand arc, du côté opposé à la pointe
  const ta = Math.atan2(t.y - c.y, t.x - c.x);
  while (a1 < a0) a1 += 2 * Math.PI;
  const mid = (a0 + a1) / 2;
  if (Math.cos(mid - ta) > 0) [a0, a1] = [a1, a0 + 2 * Math.PI];
  return [t, ...arc(c, r, a0, a1, 72)];
}

// --- assemblage ---

/** Avancée des gestes posés : -1 quand le geste n'est pas posé. */
export type Motion = Record<string, number>;

export interface Spec {
  kind: string;
  name: string;
  hint: string;
  size: number;
  params: Param[];
  presets: Preset[];
  /** Gestes propres (l'apparition et le battement sont communs). */
  moves: Gesture[];
  /** Avancées d'essai des gestes propres pour le cadre (le cadre les contient toutes). */
  probes?: number[];
  /**
   * Géométrie de la forme. Avec `parts`, `part` demande une seule pièce (son identifiant) ; absent, la forme entière
   * (vignette, cadre, anciens documents posés d'un seul tenant).
   */
  geom: (a: Anim, mo: Motion, part?: string) => MultiPolygon;
  /** Pièces de la forme posée (Generator.parts) : chacune sa couche, sa teinte, son bord ; elles restent solidaires. */
  parts?: Generator['parts'];
  sig: GestureSig;
  /** Réglages lus dans le tracé (la boîte suit la forme obtenue). */
  read: (a: Anim, g: GestureRead, ext: Extent) => Partial<Anim>;
  /**
   * Place de la forme sur la page, d'après son cadre (unités de la forme) : par défaut elle couvre le tracé, même centre ;
   * une forme qui épouse le trait le reprend à son échelle.
   */
  place?: (f: { x0: number; y0: number; w: number; h: number }, g: GestureRead, ext: Extent, set: Partial<Anim>) => { x: number; y: number; w: number; h: number };
  /**
   * Tracé gardé, éditable après la pose (Generator.guide) : `read` le donne dans les unités de la géométrie (là où
   * `geom` le dessine), `write` en refait les réglages.
   */
  guide?: { read: (a: Anim) => Pt[]; write: (a: Anim, P: Pt[]) => Partial<Anim>; closed?: boolean; dense?: boolean };
}

const COMMON: Gesture[] = [
  { id: 'pop', name: 'Apparition', note: 'la forme grandit depuis son centre', len: 0.4, start: false },
  { id: 'pulse', name: 'Battement', note: 'la forme bat doucement', loop: true, cycle: 1, start: false },
];
const FRAMES = 30;
const q = (x: number, n = FRAMES) => Math.round(x * n) / n;

function motionOf(spec: Spec, g: Progress, ctx: Context): { mo: Motion; scale: number } {
  const has = (id: string) => ctx.each(id).length > 0;
  let scale = 1;
  if (has('pop')) scale *= 1 - Math.pow(1 - q(clamp01(g('pop'))), 3);
  if (has('pulse')) scale *= 1 - 0.08 * (0.5 - 0.5 * Math.cos(2 * Math.PI * q(frac(g('pulse')))));
  const mo: Motion = {};
  for (const m of spec.moves) mo[m.id] = has(m.id) ? q(m.loop ? frac(g(m.id)) : clamp01(g(m.id))) : -1;
  return { mo, scale: Math.round(scale * 1e4) / 1e4 };
}

export function make(spec: Spec): Generator {
  // un réglage relu (ancien document) compte par sa valeur relue : deux anciens réglages différents ne partagent pas leur découpe
  const keyOf = (a: Anim) => spec.params.map((p) => `${p.read ? p.read(a) : (a[p.key] ?? '')}`).join('|') + `|${typeof a.outline === 'string' ? a.outline : ''}|${typeof a.path === 'string' ? a.path : ''}`;
  const rest: Motion = Object.fromEntries(spec.moves.map((m) => [m.id, -1]));
  const frames = new Map<string, { x0: number; y0: number; w: number; h: number }>();
  /** Cadre : la forme au repos et à chaque avancée d'essai de ses gestes ; il ne bouge pas pendant les gestes. */
  const frameOf = (a: Anim) => {
    const key = keyOf(a);
    let f = frames.get(key);
    if (!f) {
      const all = [spec.geom(a, rest)];
      for (const m of spec.moves) for (const t of spec.probes ?? [0.25, 0.5, 0.75]) all.push(spec.geom(a, { ...rest, [m.id]: t }));
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const g of all) {
        const b = boxOf(g);
        [x0, y0, x1, y1] = [Math.min(x0, b.x0), Math.min(y0, b.y0), Math.max(x1, b.x1), Math.max(y1, b.y1)];
      }
      f = { x0, y0, w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0) };
      if (frames.size > 300) frames.clear();
      frames.set(key, f);
    }
    return f;
  };
  const cut = (a: Anim, _phase: number, g: Progress, ctx: Context): string => {
    const part0 = typeof a.part === 'string' ? a.part : '';
    // une pièce inconnue ne dessine rien ; une forme en pièces posée d'un seul tenant (sans pièce) se dessine entière
    const part = spec.parts?.some((p) => p.id === part0) ? part0 : undefined;
    if (part0 && !part && part0 !== 'body') return '';
    const { mo, scale } = motionOf(spec, g, ctx);
    return cached(`or|${spec.kind}|${part ?? ''}|${keyOf(a)}|${JSON.stringify(mo)}|${scale}`, () => {
      const f = frameOf(a);
      if (scale <= 0.001) return '';
      const geom = scaleGeom(spec.geom(a, mo, part), scale, { x: f.x0 + f.w / 2, y: f.y0 + f.h / 2 });
      const rs = rings(geom).map((R) => R.map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h })));
      return ringsToPath(rs, 0.0003, 30, false);
    });
  };
  const fromGesture = (a: Anim, g: GestureRead, ext: Extent) => {
    const set = spec.read(a, g, ext);
    const f = frameOf({ ...a, ...set });
    if (spec.place) return { set, box: spec.place(f, g, ext, set) };
    // la forme couvre le tracé : même centre, taille moyenne entre largeur et hauteur
    const bw = Math.max(1e-6, ext.x1 - ext.x0);
    const bh = Math.max(1e-6, ext.y1 - ext.y0);
    const k = Math.sqrt((bw / f.w) * (bh / f.h));
    const [w, h] = [f.w * k, f.h * k];
    const [cx, cy] = [(ext.x0 + ext.x1) / 2, (ext.y0 + ext.y1) / 2];
    return { set, box: { x: cx - w / 2, y: cy - h / 2, w, h } };
  };
  return {
    kind: spec.kind,
    name: spec.name,
    cycle: 1,
    cycleName: 'Battement',
    cycleWhat: 'La forme bat doucement',
    presetName: 'Style',
    presets: spec.presets,
    params: spec.params,
    gestures: () => [...COMMON, ...spec.moves],
    cut,
    ratio: (a) => {
      const f = frameOf(a);
      return f.w / f.h;
    },
    gesture: spec.sig,
    fromGesture,
    ...(spec.guide ? { guide: guideOf(spec.guide, frameOf) } : {}),
    hint: spec.hint,
    size: spec.size,
    ...(spec.parts ? { parts: spec.parts } : {}),
  };
}

/** Le tracé d'une forme faite par `make`, ramené à sa boîte : le cadre fait le lien entre unités de la forme et boîte. */
function guideOf(gd: NonNullable<Spec['guide']>, frameOf: (a: Anim) => { x0: number; y0: number; w: number; h: number }): Guide {
  return {
    points: (a) => {
      const f = frameOf(a);
      return gd.read(a).map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h }));
    },
    set: (a, pts) => {
      const f = frameOf(a);
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      return gd.write(a, pts.map((p) => ({ x: r3(f.x0 + p.x * f.w), y: r3(f.y0 + p.y * f.h) })));
    },
    units: (a) => {
      const f = frameOf(a);
      return { w: f.w, h: f.h };
    },
    ...(gd.closed ? { closed: true } : {}),
    ...(gd.dense ? { dense: true } : {}),
  };
}

/** Un chemin en texte (« x,y;x,y… ») et retour : la forme du réglage `path` ou `outline`. */
export const encPts = (P: Pt[]) => P.map((p) => `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`).join(';');

export const range = (key: string, name: string, title: string, def: number, min = 0, max = 1): Param => ({ key, name, title, type: 'range', min, max, def, reshape: true });
export const tiltParam = (def = 0): Param => range('tilt', 'Rotation', 'Tourne la forme (en degrés)', def, -180, 180);
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const wrapDeg = (d: number) => {
  let x = d % 360;
  if (x > 180) x -= 360;
  if (x < -180) x += 360;
  return Math.round(x);
};
/** Rotation lue : l'angle d'un vecteur (y vers le bas), compté depuis « vers le haut » ; à peine penché, droit. */
export const tiltFrom = (dx: number, dy: number, snapDeg = 10) => {
  const d = wrapDeg((Math.atan2(dy, dx) * 180) / Math.PI + 90);
  return Math.abs(d) <= snapDeg ? 0 : d;
};
export const centroid = (pts: Pt[]) => {
  let [x, y] = [0, 0];
  for (const p of pts) [x, y] = [x + p.x / pts.length, y + p.y / pts.length];
  return { x, y };
};
/** Étendue des points le long d'un axe (angle en radians) et en travers. */
export function spans(pts: Pt[], ang: number) {
  const [c, s] = [Math.cos(ang), Math.sin(ang)];
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of pts) {
    const u = p.x * c + p.y * s;
    const v = -p.x * s + p.y * c;
    [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
  }
  return { along: u1 - u0, across: v1 - v0 };
}
/**
 * Valeur du réglage `key` (parmi `values`) dont la forme, droite (rotation 0), a le rapport hauteur / largeur le plus proche
 * de `target`.
 */
export function fitRatio(spec: () => Spec, a: Anim, key: string, values: number[], target: number, extra: Partial<Anim> = {}): number {
  const S = spec();
  const rest: Motion = Object.fromEntries(S.moves.map((m) => [m.id, -1]));
  let best = values[0]!;
  let err = Infinity;
  for (const v of values) {
    const b = boxOf(S.geom({ ...a, ...extra, tilt: 0, [key]: v }, rest));
    const r = (b.y1 - b.y0) / Math.max(1e-9, b.x1 - b.x0);
    const e = Math.abs(Math.log(r / Math.max(1e-9, target)));
    if (e < err) [best, err] = [v, e];
  }
  return best;
}
export const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => r2(a + ((b - a) * i) / n));

export const _area = areaOf;
