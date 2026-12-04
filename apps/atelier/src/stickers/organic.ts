import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '../cut';
import type { Extent, GestureRead, GestureSig } from '../gesture-match';
import type { Pt } from '../shape-kit/types';
import { mix, rng } from '../scatter';
import { fillet } from './basic';
import { cached, frac, numOf, type Anim, type Context, type Generator, type Gesture, type Guide, type Param, type Preset, type Progress } from './kit';

/*
 * Surfaces libres (lot 3) : tache, cœur, goutte, feuille, lune, demi-cercle, parallélogramme. Chacune est une description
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
function tangent(t: Pt, c: Pt, r: number, side: number): Pt {
  const D = Math.hypot(c.x - t.x, c.y - t.y);
  if (D <= r + 1e-9) return { x: c.x + side * r, y: c.y };
  const th = Math.atan2(c.y - t.y, c.x - t.x);
  const b = Math.asin(r / D);
  const L = Math.sqrt(D * D - r * r);
  const a = th + side * b;
  return { x: t.x + L * Math.cos(a), y: t.y + L * Math.sin(a) };
}
/** Arc d'un cercle, de l'angle `a0` à `a1` (sens croissant), `n` pas. */
function arc(c: Pt, r: number, a0: number, a1: number, n: number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + ((a1 - a0) * i) / n), y: c.y + r * Math.sin(a0 + ((a1 - a0) * i) / n) }));
}
/** Une goutte : un cercle prolongé de deux tangentes jusqu'à la pointe `t`. */
function dropOutline(c: Pt, r: number, t: Pt): Pt[] {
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
const tiltFrom = (dx: number, dy: number, snapDeg = 10) => {
  const d = wrapDeg((Math.atan2(dy, dx) * 180) / Math.PI + 90);
  return Math.abs(d) <= snapDeg ? 0 : d;
};
const centroid = (pts: Pt[]) => {
  let [x, y] = [0, 0];
  for (const p of pts) [x, y] = [x + p.x / pts.length, y + p.y / pts.length];
  return { x, y };
};
/** Étendue des points le long d'un axe (angle en radians) et en travers. */
function spans(pts: Pt[], ang: number) {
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

// --- tache ---

/** Contour repris à pas égal (n points), lissé d'une moyenne glissante sur `win` points. */
function resampleClosed(pts: Pt[], n: number, win = 0): Pt[] {
  const R = [...pts, pts[0]!];
  const acc = [0];
  for (let i = 1; i < R.length; i++) acc.push(acc[i - 1]! + Math.hypot(R[i]!.x - R[i - 1]!.x, R[i]!.y - R[i - 1]!.y));
  const L = acc[acc.length - 1]!;
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / n;
    while (j < R.length - 1 && acc[j]! < d) j++;
    const t = (d - acc[j - 1]!) / Math.max(1e-9, acc[j]! - acc[j - 1]!);
    out.push({ x: R[j - 1]!.x + (R[j]!.x - R[j - 1]!.x) * t, y: R[j - 1]!.y + (R[j]!.y - R[j - 1]!.y) * t });
  }
  if (win <= 0) return out;
  return out.map((_, i) => {
    let [x, y] = [0, 0];
    for (let d = -win; d <= win; d++) {
      const p = out[(i + d + n) % n]!;
      [x, y] = [x + p.x, y + p.y];
    }
    return { x: x / (2 * win + 1), y: y / (2 * win + 1) };
  });
}
function outlineOf(a: Anim): Pt[] {
  const s = typeof a.outline === 'string' ? a.outline : '';
  const pts = s
    ? s.split(';').map((xy) => {
        const [x, y] = xy.split(',').map(Number);
        return { x: x!, y: y! };
      })
    : [];
  return pts.length >= 8 && pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? pts : disc(0.5, 0.5, 0.5, 64);
}

const blobSpec = (): Spec => ({
  kind: 'blob',
  name: 'Tache',
  hint: 'ondulation, nombre de vagues du bord et éclaboussures se règlent ensuite ; relief et bord dans les attributs',
  size: 0.45,
  params: [
    range('wobble', 'Ondulation', 'Bord lisse ou bien ondulé', 0.5),
    { key: 'lumps', name: 'Vagues du bord', title: 'Nombre d’ondulations sur le tour', type: 'steps', min: 3, max: 14, def: 7, reshape: true },
    { key: 'drops', name: 'Éclaboussures', title: 'Gouttelettes autour de la tache ; 0 = sans', type: 'steps', min: 0, max: 12, def: 0, reshape: true },
    { key: 'seed', name: 'Graine', title: 'Autre tirage', type: 'steps', min: 1, max: 30, def: 1, reshape: true },
  ],
  presets: [
    { id: 'ink', name: 'Encre', set: { wobble: 0.5, lumps: 7, drops: 5 } },
    { id: 'soft', name: 'Galet', set: { wobble: 0.2, lumps: 4, drops: 0 } },
    { id: 'splash', name: 'Éclaboussure', set: { wobble: 0.9, lumps: 11, drops: 9 } },
  ],
  moves: [{ id: 'quiver', name: 'Frémissement', note: 'le bord ondule', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const wob = unit(a, 'wobble', 0.5);
    const L = clamp(Math.round(numOf(a, 'lumps', 7)), 3, 14);
    const drops = clamp(Math.round(numOf(a, 'drops', 0)), 0, 12);
    const seed = Math.max(1, Math.round(numOf(a, 'seed', 1)));
    const r = rng(mix(seed, 7));
    const ph = [r(), r(), r()].map((x) => x * 2 * Math.PI);
    const t = mo.quiver! >= 0 ? mo.quiver! * 2 * Math.PI : 0;
    const P = resampleClosed(outlineOf(a), 160, 3);
    const c = centroid(P);
    const R0 = P.reduce((s, p) => s + Math.hypot(p.x - c.x, p.y - c.y), 0) / P.length;
    const out = P.map((p, i) => {
      const th = (2 * Math.PI * i) / P.length;
      const n = 0.6 * Math.sin(L * th + ph[0]! + t) + 0.3 * Math.sin((L + 3) * th + ph[1]! - 1.3 * t) + 0.15 * Math.sin((2 * L + 1) * th + ph[2]!);
      const [dx, dy] = [p.x - c.x, p.y - c.y];
      const d = Math.hypot(dx, dy) || 1;
      const k = 1 + 0.14 * wob * n * (R0 / d);
      return { x: c.x + dx * k, y: c.y + dy * k };
    });
    const parts: MultiPolygon[] = [[ring(out)]];
    for (let i = 0; i < drops; i++) {
      const th = r() * 2 * Math.PI;
      const dist = R0 * (1.25 + 0.35 * r());
      const rr = R0 * (0.04 + 0.08 * r()) * (mo.quiver! >= 0 ? 1 + 0.15 * Math.sin(t + i) : 1);
      parts.push([ring(disc(c.x + dist * Math.cos(th), c.y + dist * Math.sin(th), rr, 24))]);
    }
    return uni(parts);
  },
  sig: { input: 'closed', extent: 'inside', rules: ['blobby'] },
  read: (_a, g, ext) => {
    // le contour tracé, repris à pas égal et ramené à la hauteur du trait
    const H = Math.max(1e-6, ext.y1 - ext.y0);
    const C = resampleClosed(g.pts, 64);
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return { outline: C.map((p) => `${r3((p.x - ext.x0) / H)},${r3((p.y - ext.y0) / H)}`).join(';') };
  },
  guide: { read: outlineOf, write: (_a, P) => ({ outline: encPts(P) }), closed: true, dense: true },
});

// --- cœur ---

const heartSpec = (): Spec => ({
  kind: 'heart',
  name: 'Cœur',
  hint: 'creux, pointe et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [range('cleft', 'Creux', 'Creux du haut, léger ou profond', 0.5), range('point', 'Pointe', 'Pointe courte (cœur rond) ou longue', 0.5), range('round', 'Arrondi', 'Pointe vive ou arrondie', 0.1), tiltParam()],
  presets: [
    { id: 'classic', name: 'Classique', set: { cleft: 0.5, point: 0.5, round: 0.1 } },
    { id: 'plump', name: 'Dodu', set: { cleft: 0.3, point: 0.15, round: 0.35 } },
    { id: 'slim', name: 'Élancé', set: { cleft: 0.7, point: 0.95, round: 0 } },
  ],
  moves: [{ id: 'beat', name: 'Cœur qui bat', note: 'deux battements rapprochés', loop: true, cycle: 1, start: false }],
  probes: [0],
  geom: (a, mo) => {
    const cleft = unit(a, 'cleft', 0.5);
    const point = unit(a, 'point', 0.5);
    const dx = 0.45 + 0.5 * cleft;
    const H = 1.3 + 1.5 * point;
    const T = { x: 0, y: H };
    const [Cl, Cr] = [{ x: -dx, y: 0 }, { x: dx, y: 0 }];
    const tr = tangent(T, Cr, 1, -1);
    const tl = tangent(T, Cl, 1, 1);
    const pick = (a1: Pt, a2: Pt, out: number) => (a1.x * out > a2.x * out ? a1 : a2);
    const pr = pick(tr, tangent(T, Cr, 1, 1), 1);
    const pl = pick(tl, tangent(T, Cl, 1, -1), -1);
    const wedge: MultiPolygon = [ring(fillet([T, pr, Cr, Cl, pl], 0))];
    let body = uni([[ring(disc(Cl.x, Cl.y, 1, 72))], [ring(disc(Cr.x, Cr.y, 1, 72))], wedge]);
    const rd = unit(a, 'round', 0.1);
    if (rd > 0.01) {
      // pointe arrondie : un disque tangent aux deux flancs remplace la pointe
      const side = Math.atan2(pr.y - T.y, pr.x - T.x);
      const half = Math.abs(Math.PI / 2 - Math.abs(side)) || 0.3;
      const rr = 0.6 * rd;
      const dist = rr / Math.sin(half);
      const O = { x: 0, y: H - dist };
      const cutY = O.y + rr * Math.sin(half);
      body = minus(body, [ring([{ x: -5, y: cutY }, { x: 5, y: cutY }, { x: 5, y: H + 1 }, { x: -5, y: H + 1 }])]);
      body = uni([body, [ring(disc(O.x, O.y, rr, 48))]]);
    }
    const t = mo.beat!;
    const k = t >= 0 ? 1 - 0.1 * (Math.exp(-(((t - 0.12) / 0.06) ** 2)) + 0.7 * Math.exp(-(((t - 0.32) / 0.06) ** 2))) : 1;
    const ctr = { x: 0, y: H / 2 - 0.3 };
    return turnGeom(scaleGeom(body, k, ctr), deg(numOf(a, 'tilt', 0)), ctr);
  },
  sig: { input: 'closed', extent: 'inside', rules: ['notched'] },
  read: (a, g) => {
    // l'axe du creux à la pointe, lu sur la silhouette ; à défaut, les coins
    const sure = g.heart.score >= 0.5;
    const tip = sure ? g.heart.tip : g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn)[0];
    const notch = sure ? g.heart.cleft : g.corners.filter((c) => !c.convex).sort((x, y) => y.turn - x.turn)[0];
    const c = centroid(g.pts);
    const from = notch ?? c;
    const set: Partial<Anim> = {};
    if (tip) set.tilt = wrapDeg(tiltFrom(tip.x - from.x, tip.y - from.y) + 180);
    const ang = deg((set.tilt as number) ?? 0);
    const sp = spans(g.pts, ang);
    set.point = fitRatio(heartSpec, a, 'point', steps(0, 1, 10), sp.across / Math.max(1e-9, sp.along));
    return set;
  },
});

// --- goutte ---

const dropSpec = (): Spec => ({
  kind: 'drop',
  name: 'Goutte',
  hint: 'longueur de la pointe, arrondi et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.35,
  params: [range('length', 'Pointe', 'Pointe courte ou longue', 0.45), range('round', 'Arrondi', 'Pointe vive ou arrondie', 0.05), tiltParam()],
  presets: [
    { id: 'water', name: 'Eau', set: { length: 0.45, round: 0.05 } },
    { id: 'tear', name: 'Larme', set: { length: 0.8, round: 0 } },
    { id: 'pearl', name: 'Perle', set: { length: 0.2, round: 0.4 } },
  ],
  moves: [{ id: 'drip', name: 'Suspension', note: 'la goutte s’étire et revient, prête à tomber', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const t = mo.drip!;
    const s = t >= 0 ? 0.5 - 0.5 * Math.cos(2 * Math.PI * t) : 0;
    const L = (1.4 + 1.6 * unit(a, 'length', 0.45)) * (1 + 0.25 * s);
    const P = dropOutline({ x: 0, y: 0 }, 1 - 0.06 * s, { x: 0, y: -L });
    const rd = unit(a, 'round', 0.05);
    const V = rd > 0.01 ? roundTip(P, 0.5 * rd) : P;
    return turnGeom([ring(V)], deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['tipped'] },
  read: (a, g) => {
    const tip = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn)[0];
    const c = centroid(g.pts);
    const set: Partial<Anim> = {};
    if (tip) set.tilt = tiltFrom(tip.x - c.x, tip.y - c.y);
    const sp = spans(g.pts, deg(((set.tilt as number) ?? 0) - 90));
    set.length = fitRatio(dropSpec, a, 'length', steps(0, 1, 10), sp.along / Math.max(1e-9, sp.across));
    return set;
  },
});
/** Arrondit la pointe (premier point) d'un contour de goutte : un arc tangent aux deux flancs remplace la pointe. */
function roundTip(P: Pt[], r: number): Pt[] {
  const n = P.length;
  const [T, A, B] = [P[0]!, P[1]!, P[n - 1]!];
  const la = Math.hypot(A.x - T.x, A.y - T.y);
  const lb = Math.hypot(B.x - T.x, B.y - T.y);
  const ua = { x: (A.x - T.x) / la, y: (A.y - T.y) / la };
  const ub = { x: (B.x - T.x) / lb, y: (B.y - T.y) / lb };
  const half = Math.acos(clamp(ua.x * ub.x + ua.y * ub.y, -1, 1)) / 2;
  // le congé ne dépasse pas la moitié des flancs
  const d = Math.min(r / Math.tan(half), 0.5 * Math.min(la, lb));
  const rr = d * Math.tan(half);
  const bl = Math.hypot(ua.x + ub.x, ua.y + ub.y) || 1;
  const O = { x: T.x + ((ua.x + ub.x) / bl) * (rr / Math.sin(half)), y: T.y + ((ua.y + ub.y) / bl) * (rr / Math.sin(half)) };
  const Ta = { x: T.x + ua.x * d, y: T.y + ua.y * d };
  const Tb = { x: T.x + ub.x * d, y: T.y + ub.y * d };
  // de Tb à Ta par le côté de la pointe (le petit arc)
  const a0 = Math.atan2(Tb.y - O.y, Tb.x - O.x);
  let da = Math.atan2(Ta.y - O.y, Ta.x - O.x) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const tip = Array.from({ length: 13 }, (_, k) => ({ x: O.x + rr * Math.cos(a0 + (da * k) / 12), y: O.y + rr * Math.sin(a0 + (da * k) / 12) }));
  // les flancs commencent aux points de tangence : on retire ce qui est plus près de la pointe
  const keep = P.slice(1).filter((p) => Math.hypot(p.x - T.x, p.y - T.y) > d + 1e-9);
  return [...tip, ...keep];
}

// --- feuille ---

const leafSpec = (): Spec => ({
  kind: 'leaf',
  name: 'Feuille',
  hint: 'largeur, pointes, nervure, tige et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [
    range('width', 'Largeur', 'Feuille fine ou large', 0.45),
    range('pointy', 'Pointes', 'Bouts arrondis ou effilés', 0.5),
    range('belly', 'Ventre', 'Le plus large vers la tige ou vers la pointe', 0.4),
    { key: 'vein', name: 'Nervure', title: 'Nervure centrale percée', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'stem', name: 'Tige', title: 'Une petite tige au bout', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'laurel', name: 'Laurier', set: { width: 0.35, pointy: 0.6, belly: 0.5, vein: 0, stem: 1 } },
    { id: 'beech', name: 'Hêtre', set: { width: 0.6, pointy: 0.35, belly: 0.4, vein: 1, stem: 1 } },
    { id: 'willow', name: 'Saule', set: { width: 0.18, pointy: 0.8, belly: 0.45, vein: 0, stem: 0 } },
    { id: 'petal', name: 'Pétale', set: { width: 0.55, pointy: 0.2, belly: 0.75, vein: 0, stem: 0 } },
  ],
  moves: [{ id: 'sway', name: 'Balancement', note: 'la feuille se balance depuis sa tige', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const w = 0.12 + 0.75 * unit(a, 'width', 0.45);
    const k = 0.45 + 0.9 * unit(a, 'pointy', 0.5);
    const belly = unit(a, 'belly', 0.4);
    // abscisse le long de la feuille (y : 1 à la tige, -1 à la pointe), largeur en chaque point
    const n = 60;
    const half = (s: number) => {
      // le ventre déplace le plus large : s' = s décalé puis remis dans [-1, 1]
      const b = (belly - 0.5) * 0.9;
      const u = (s - b) / (1 - b * Math.sign(s - b));
      return w * Math.pow(Math.max(0, 1 - u * u), k);
    };
    const right: Pt[] = [];
    const left: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const s = -1 + (2 * i) / n;
      const h = half(s);
      right.push({ x: h, y: s });
      left.push({ x: -h, y: s });
    }
    let body: MultiPolygon = [ring([...right, ...left.reverse().slice(1, -1)])];
    if (numOf(a, 'stem', 1)) body = uni([body, [ring([{ x: -0.025, y: 0.9 }, { x: 0.025, y: 0.9 }, { x: 0.04, y: 1.35 }, { x: -0.01, y: 1.35 }])]]);
    if (numOf(a, 'vein', 0)) body = minus(body, [ring([{ x: -0.012, y: -0.75 }, { x: 0.012, y: -0.75 }, { x: 0.02, y: 0.85 }, { x: -0.02, y: 0.85 }])]);
    const t = mo.sway!;
    const sway = t >= 0 ? deg(9) * Math.sin(2 * Math.PI * t) : 0;
    return turnGeom(turnGeom(body, sway, { x: 0, y: 1 }), deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['twotips'] },
  read: (a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const set: Partial<Anim> = { stem: 0 };
    if (tips.length === 2) {
      // la tige : le bout le plus bas
      const [base, top] = tips[0]!.y > tips[1]!.y ? [tips[0]!, tips[1]!] : [tips[1]!, tips[0]!];
      set.tilt = tiltFrom(top.x - base.x, top.y - base.y);
    }
    const sp = spans(g.pts, deg(((set.tilt as number) ?? 0) - 90));
    set.width = fitRatio(leafSpec, a, 'width', steps(0, 1, 20), sp.along / Math.max(1e-9, sp.across), { stem: 0 });
    return set;
  },
});

// --- lune ---

const moonSpec = (): Spec => ({
  kind: 'moon',
  name: 'Lune',
  hint: 'épaisseur du croissant et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [range('thick', 'Épaisseur', 'Croissant fin ou presque plein', 0.4), tiltParam(0)],
  presets: [
    { id: 'thin', name: 'Fine', set: { thick: 0.2 } },
    { id: 'quarter', name: 'Quartier', set: { thick: 0.45 } },
    { id: 'gibbous', name: 'Gibbeuse', set: { thick: 0.75 } },
  ],
  moves: [{ id: 'phase', name: 'Phases', note: 'le croissant s’épaissit et s’affine', loop: true, cycle: 4, start: false }],
  geom: (a, mo) => {
    let th = unit(a, 'thick', 0.4);
    const t = mo.phase!;
    if (t >= 0) th = clamp01(th * (0.55 + 0.45 * Math.cos(2 * Math.PI * t)) + 0.05);
    // l'ombre : un disque de même rayon décalé vers l'ouverture (à droite avant rotation)
    // plus l'ombre s'éloigne, plus le croissant est épais
    const o = 0.25 + 1.45 * th;
    const body = minus([ring(disc(0, 0, 1, 96))], [ring(disc(o, 0, 1.04, 96))]);
    return turnGeom(body, deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  probes: [0],
  sig: { input: 'closed', extent: 'inside', rules: ['crescent'] },
  read: (a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const c = centroid(g.pts);
    const set: Partial<Anim> = {};
    if (tips.length === 2) {
      const m = { x: (tips[0]!.x + tips[1]!.x) / 2, y: (tips[0]!.y + tips[1]!.y) / 2 };
      // l'ouverture : du centre du croissant vers le milieu de ses pointes ; rotation 0 = ouvert à droite
      set.tilt = wrapDeg(tiltFrom(m.x - c.x, m.y - c.y) - 90);
      // épaisseur : les proportions du croissant, le long de l'ouverture et en travers
      const sp = spans(g.pts, deg(set.tilt as number));
      set.thick = fitRatio(moonSpec, a, 'thick', steps(0, 1, 20), sp.across / Math.max(1e-9, sp.along));
    } else set.thick = 0.4;
    return set;
  },
});

// --- demi-cercle ---

const halfSpec = (): Spec => ({
  kind: 'semicircle',
  name: 'Demi-cercle',
  hint: 'ouverture, anneau et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [
    range('sweep', 'Ouverture', 'Part du cercle (en degrés) : quart, demi, trois quarts…', 180, 30, 330),
    range('hole', 'Anneau', 'Plein, ou creusé en arc', 0),
    tiltParam(),
  ],
  presets: [
    { id: 'half', name: 'Demi', set: { sweep: 180, hole: 0 } },
    { id: 'rainbow', name: 'Arc-en-ciel', set: { sweep: 180, hole: 0.6 } },
    { id: 'quarter', name: 'Quart', set: { sweep: 90, hole: 0 } },
    { id: 'pac', name: 'Trois quarts', set: { sweep: 300, hole: 0 } },
  ],
  moves: [{ id: 'open', name: 'Éventail', note: 'la part s’ouvre et se referme', loop: true, cycle: 2, start: false }],
  probes: [0],
  geom: (a, mo) => {
    let sw = clamp(numOf(a, 'sweep', 180), 30, 330);
    const t = mo.open!;
    if (t >= 0) sw *= 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(2 * Math.PI * t));
    const hole = unit(a, 'hole', 0);
    const a0 = -Math.PI / 2 - deg(sw) / 2;
    const a1 = -Math.PI / 2 + deg(sw) / 2;
    const n = Math.max(8, Math.round(sw / 3));
    const outer = arc({ x: 0, y: 0 }, 1, a0, a1, n);
    const inner = hole > 0.01 ? arc({ x: 0, y: 0 }, 0.95 * hole, a1, a0, n) : [{ x: 0, y: 0 }];
    return turnGeom([ring([...outer, ...inner])], deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['halfround'] },
  read: (_a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const c = centroid(g.pts);
    const set: Partial<Anim> = { sweep: 180, hole: 0 };
    if (tips.length === 2) {
      const m = { x: (tips[0]!.x + tips[1]!.x) / 2, y: (tips[0]!.y + tips[1]!.y) / 2 };
      // l'arc bombe du côté du centre du tracé ; rotation 0 = bombé vers le haut
      set.tilt = tiltFrom(c.x - m.x, c.y - m.y);
    }
    return set;
  },
});

// --- parallélogramme ---

const paraSpec = (): Spec => ({
  kind: 'parallelogram',
  name: 'Parallélogramme',
  hint: 'biais, proportions et arrondi se règlent ensuite ; relief et bord dans les attributs',
  size: 0.45,
  params: [
    range('slant', 'Biais', 'Penché à gauche ou à droite', 0.35, -0.8, 0.8),
    range('stretch', 'Proportions', 'Plus large ou plus haut (de ¼ à 4 fois)', 0.35, -1, 1),
    range('round', 'Arrondi', 'Coins vifs ou arrondis', 0.05),
  ],
  presets: [
    { id: 'banner', name: 'Bandeau', set: { slant: 0.35, stretch: 0.6, round: 0.05 } },
    { id: 'tile', name: 'Carreau', set: { slant: 0.5, stretch: 0, round: 0 } },
    { id: 'speed', name: 'Vitesse', set: { slant: 0.8, stretch: 0.8, round: 0.15 } },
  ],
  moves: [{ id: 'lean', name: 'Balancier', note: 'le biais va et vient', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const asp = Math.pow(2, 2 * clamp(numOf(a, 'stretch', 0.35), -1, 1));
    const [w, h] = [Math.sqrt(asp), 1 / Math.sqrt(asp)];
    let sl = clamp(numOf(a, 'slant', 0.35), -0.8, 0.8);
    const t = mo.lean!;
    if (t >= 0) sl *= Math.cos(2 * Math.PI * t);
    const k = sl * h;
    const V = [
      { x: -w + k, y: -h },
      { x: w + k, y: -h },
      { x: w - k, y: h },
      { x: -w - k, y: h },
    ];
    const minEdge = Math.min(2 * w, 2 * Math.hypot(k, h));
    return [ring(fillet(V, unit(a, 'round', 0.05) * 0.5 * minEdge))];
  },
  sig: { input: 'closed', extent: 'inside', rules: ['slanted'] },
  read: (_a, g) => {
    const C = g.corners.filter((c) => c.convex);
    const set: Partial<Anim> = { round: 0.05 };
    if (C.length === 4) {
      // les deux côtés presque horizontaux, et le biais des deux autres
      const sides = C.map((p, i) => [p, C[(i + 1) % 4]!] as const);
      const flat = sides.filter(([p, q]) => Math.abs(q.y - p.y) < 0.35 * Math.abs(q.x - p.x));
      const lean = sides.filter(([p, q]) => !(Math.abs(q.y - p.y) < 0.35 * Math.abs(q.x - p.x)));
      if (flat.length === 2 && lean.length === 2) {
        const sl = lean.map(([p, q]) => {
          const [top, bot] = p.y < q.y ? [p, q] : [q, p];
          return (top.x - bot.x) / Math.max(1e-9, bot.y - top.y);
        });
        const avg = (sl[0]! + sl[1]!) / 2;
        const W = flat.reduce((s, [p, q]) => s + Math.abs(q.x - p.x), 0) / 2;
        const H = lean.reduce((s, [p, q]) => s + Math.abs(q.y - p.y), 0) / 2;
        // biais rapporté à la hauteur : k = slant × h (demi-hauteur), décalage d'un bord à l'autre = 2k = avg × 2h
        set.slant = r2(clamp(avg, -0.8, 0.8));
        set.stretch = r2(clamp(Math.log2(W / Math.max(1e-9, H)) / 2, -1, 1));
      }
    }
    return set;
  },
});

export const blob = make(blobSpec());
export const heart = make(heartSpec());
export const drop = make(dropSpec());
export const leaf = make(leafSpec());
export const moon = make(moonSpec());
export const half = make(halfSpec());
export const parallelogram = make(paraSpec());
/** Pour les essais : les silhouettes à plat (unités de la forme). */
export const _area = areaOf;
