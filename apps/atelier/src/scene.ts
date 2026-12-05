import { axisDist, bevelField, bevelProfile, blurField, bumpHeights, encodeBump, fullField, distField, lightKey, seedOf, shadeBump, shadeField, skinField, soften, volumeField, type BumpLight } from './bump';
import { burnLayers, paintStroke, paintWash, type Target } from './brush';
import type { Flames } from './fire';
import { paintPass, passKind } from './fresh';
import { drawBlurred, rng } from './brush';
import { pathToRings, ringsOfGeom, ringsToPath, simplifyRing, type Ring, insideRings, unionAll } from '@falcoer/shape-kit/cut';
import { isSilhouette, silhouetteRings } from './silhouettes';
import { textCut, textEpoch } from './text';
import { animCut, carved, generatorOf, posed } from './anim';
import { bentCut, bonesOf, meshOf, moldMesh, surfaceWarp, type Mesh } from './warp';
import { drawFlatOnMesh, drawFlatPieces, pruneWarpSurfaces } from './warp-gl';
import type { Warp } from './stickers';
export { restCut, surfaceWarp, warpFor } from './warp';
import { EDGE_ELEMENTS, edgeStroke } from './elements';
import { bevelLift, bevelSoftOf, blendStops, BLEED, DEFAULT_SHAPE, edgeLines, genPath, guideColor, roundCorners, roundedRect, layerBox, resolvePoint, pinLine, type Pin, shapePath, volumeOn, type Doc, type EdgeElementStyle, type Stroke, type Guide, type Lamp, type Layer, type Pt, type ShapeKind } from './model';
import type { Format } from '@ftd/core';
import { keepLinks, type LinkShapes } from './links';
import { fillEpoch, shapedFill } from './gradient';
export { linkShapes } from './links';
import { applyLook, lookGuides, lookOf } from './looks';
import { applyPixelFx, castsShadow, fxOn, hasPixelFx, hexRGB, opacityOf, type Fx, type FxId } from './fx';

/**
 * Rendu de la scène sur un canevas 2D. Chaque couche est dessinée dans sa
 * découpe : ombre (déduite de sa hauteur et de la lumière unique), matière
 * (support, photo, forme), peinture, puis un liseré d'épaisseur côté lumière.
 */

const images = new Map<string, HTMLImageElement>();
/** Préfixe des copies rendues hors de la page (vignettes du pad Objet) : leurs caches sont à part, leur allure non. */
export const THUMB_ID = 'pt-';
/** Identité qui tire les graines (rognage, bord déchiré, peau du volume) : la même pour l'objet et sa vignette. */
export const seedId = (id: string) => (id.startsWith(THUMB_ID) ? id.slice(THUMB_ID.length) : id);

/** Prévient quand une image demandée par imageFor finit de charger (en plus de celui qui l'a demandée le premier). */
export function whenImage(src: string, fn: () => void) {
  const im = images.get(src);
  if (im && !(im.complete && im.naturalWidth)) im.addEventListener('load', fn, { once: true });
}

export function imageFor(src: string, onLoad: () => void): HTMLImageElement | null {
  let im = images.get(src);
  if (!im) {
    im = new Image();
    im.onload = onLoad;
    im.src = src;
    images.set(src, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

const RECT = 'M0 0L1 0L1 1L0 1Z';
const shapeCuts = new Map<ShapeKind, string>();
export function shapeCut(k: ShapeKind): string {
  let d = shapeCuts.get(k);
  // silhouettes : plusieurs contours (ouvertures comprises), angles vifs gardés
  if (!d) shapeCuts.set(k, (d = isSilhouette(k) ? ringsToPath(silhouetteRings(k), 0.0008, 30) : ringsToPath([shapePath(k)], 0.0005)));
  return d;
}

/**
 * La scène qu'on dessine (sa lampe, son format) : les formes qui suivent la lumière (Generator.lit) y lisent d'où elle vient.
 * Posée par l'atelier pour la page ouverte (setLitScene), et le temps de chaque dessin (drawLayers) ; absente, ces formes prennent leur lumière par défaut.
 */
let litScene: { doc: Doc; f: Format } | null = null;
export function setLitScene(doc: Doc | null, f?: Format) {
  litScene = doc && f ? { doc, f } : null;
}
/** Direction vers la lampe dans le repère de la boîte de l'objet, arrondie à 15° (la découpe se garde en cache par direction). */
function lightFor(l: Layer): { x: number; y: number } | undefined {
  if (!litScene || !l.anim || !generatorOf(l.anim)?.lit) return undefined;
  const { doc, f } = litScene;
  const L = lampOf(doc);
  const c = localToPage(l, f, 0.5, 0.5);
  const p = pageToLocal(l, f, L.x * f.width, L.y * f.height);
  const b = layerBox(l, f);
  if (!Number.isFinite(p.x + p.y) || !(Math.hypot(L.x * f.width - c.x, L.y * f.height - c.y) > 1e-6)) return undefined;
  const a = Math.round(Math.atan2((p.y - 0.5) * b.h, (p.x - 0.5) * b.w) / (Math.PI / 12)) * (Math.PI / 12);
  return { x: Math.round(Math.cos(a) * 1e4) / 1e4, y: Math.round(Math.sin(a) * 1e4) / 1e4 };
}

/**
 * Aperçu rapide : les objets en train d'être réglés ou tournés (doigt posé sur un potard, sur l'anneau…) se dessinent
 * simplement : leur générateur fait une découpe allégée, et ni ombre, ni lueur, ni épaisseur, ni bord, ni biseau, ni effet
 * de matière. Le rendu complet revient au lâcher, ou quand le réglage n'a plus bougé depuis un instant (App, settleDraft).
 * Les caches du rendu complet (bord, biseau, ombre) restent ceux de la dernière découpe complète.
 */
let drafting: ReadonlySet<string> = new Set();
export function setDraft(ids: Iterable<string>) {
  drafting = new Set(ids);
}
export const inDraft = (id: string) => drafting.has(id);

/** Découpe d'une couche (tracé SVG, coordonnées de la couche). */
const genCuts = new Map<string, string>();
export function cutOf(l: Layer): string {
  // un objet animé par un générateur (texte) : sa découpe de l'instant part de la sienne ; générateur inconnu = la découpe de l'objet
  if (!l.cut && l.anim && (!l.text || generatorOf(l.anim))) return animCut(l.anim, undefined, l.text ? { text: l.text } : undefined, lightFor(l), drafting.has(l.id));
  // forme animée sculptée : sa découpe est celle de la forme au repos, pliée comme la surface
  if (l.cut && carved(l)) {
    const w = surfaceWarp(l);
    if (w) return bentCut(l.cut, w);
  }
  if (!l.cut && l.gen) {
    const r = l.radius ?? 0;
    const key = `${l.gen.sides}|${l.gen.depth}|${r}`;
    let d = genCuts.get(key);
    if (!d) genCuts.set(key, (d = ringsToPath([roundCorners(genPath(l.gen), r)], 0.0002)));
    return d;
  }
  // rectangle arrondi au rayon réglé (sans rayon : celui d'origine, en cache par forme)
  if (!l.cut && l.shape === 'rounded' && l.radius !== undefined) {
    const key = `rounded|${l.radius}`;
    let d = genCuts.get(key);
    if (!d) genCuts.set(key, (d = ringsToPath([roundedRect(l.radius)], 0.0005)));
    return d;
  }
  return l.cut ?? (l.text ? textCut(l.text).d : l.shape ? shapeCut(l.shape) : RECT);
}

/** Contours de la découpe en coordonnées de la couche. */
export function localRings(l: Layer): Ring[] {
  return pathToRings(cutOf(l));
}

/** Contours de la découpe en unités du format. */
const pageRings = new WeakMap<Ring[], { key: string; rings: Ring[] }>();
export function maskRings(l: Layer, f: Format): Ring[] {
  const local = localRings(l);
  // boîte calculée une fois pour tous les points, résultat gardé tant que l'objet ne bouge pas
  const b = layerBox(l, f);
  const r = l.rot ?? 0;
  const key = `${b.cx},${b.cy},${b.w},${b.h},${r}`;
  const hit = pageRings.get(local);
  if (hit?.key === key) return hit.rings;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  const rings = local.map((ring) =>
    ring.map((p) => {
      const x = (p.x - 0.5) * b.w;
      const y = (p.y - 0.5) * b.h;
      return { x: b.cx + x * c - y * s, y: b.cy + x * s + y * c };
    }),
  );
  pageRings.set(local, { key, rings });
  return rings;
}

/** Matrice coordonnées de la couche (0..1) → unités du format, rotation comprise. */
export function layerMatrix(l: Layer, f: Format): DOMMatrix {
  const b = layerBox(l, f);
  return new DOMMatrix()
    .translate(b.cx, b.cy)
    .rotate(((l.rot ?? 0) * 180) / Math.PI)
    .translate(-b.w / 2, -b.h / 2)
    .scale(b.w, b.h);
}

export function localToPage(l: Layer, f: Format, u: number, v: number): Pt {
  const b = layerBox(l, f);
  const r = l.rot ?? 0;
  const x = (u - 0.5) * b.w;
  const y = (v - 0.5) * b.h;
  return { x: b.cx + x * Math.cos(r) - y * Math.sin(r), y: b.cy + x * Math.sin(r) + y * Math.cos(r) };
}

export function pageToLocal(l: Layer, f: Format, x: number, y: number): Pt {
  const b = layerBox(l, f);
  const r = -(l.rot ?? 0);
  const dx = x - b.cx;
  const dy = y - b.cy;
  return { x: (dx * Math.cos(r) - dy * Math.sin(r)) / b.w + 0.5, y: (dx * Math.sin(r) + dy * Math.cos(r)) / b.h + 0.5 };
}

/** Rectangle serré de la découpe, en coordonnées de la couche. */
export function localBounds(l: Layer) {
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of localRings(l))
    for (const p of r) {
      u0 = Math.min(u0, p.x);
      v0 = Math.min(v0, p.y);
      u1 = Math.max(u1, p.x);
      v1 = Math.max(v1, p.y);
    }
  return u0 === Infinity ? { u0: 0, v0: 0, u1: 1, v1: 1 } : { u0, v0, u1, v1 };
}

/** Encombrement de la découpe dans la page (rectangle aligné sur la page). */
export function pageBounds(l: Layer, f: Format) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of maskRings(l, f))
    for (const p of r) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  return { x0, y0, x1, y1 };
}

const paths = new Map<string, Path2D>();
/** Découpe en Path2D, en unités du format. */
export function maskPath2D(l: Layer, f: Format): Path2D {
  const d = cutOf(l);
  let local = paths.get(d);
  if (!local) {
    if (paths.size > 400) paths.clear();
    paths.set(d, (local = new Path2D(d)));
  }
  const tr = l.trim;
  if (tr && (tr.float > 0.01 || tr.zigzag > 0.01)) return trimPath(l, f, tr);
  const p = new Path2D();
  p.addPath(local, layerMatrix(l, f));
  return p;
}

const trims = new Map<string, { key: string; local: Path2D }>();
/**
 * Rognage : la découpe rééchantillonnée, arrondie et ondulée (flottant), puis entaillée
 * de dents anguleuses (zigzag) dont la largeur, la profondeur et la pente varient selon l'aléa.
 * Calculé dans le repère de la boîte (centré, en unités du format) : déplacer ou tourner
 * l'objet ne refait pas le calcul.
 */
function trimPath(l: Layer, f: Format, tr: NonNullable<Layer['trim']>): Path2D {
  const b = layerBox(l, f);
  const minSide = Math.min(f.width, f.height);
  const key = `${cutOf(l)}|${b.w},${b.h}|${tr.float},${tr.zigzag},${tr.chaos ?? 0.5}|${minSide}`;
  let local = trims.get(l.id)?.key === key ? trims.get(l.id)!.local : null;
  if (!local) {
    local = buildTrim(l, b.w, b.h, minSide, tr);
    if (trims.size > 200) trims.clear();
    trims.set(l.id, { key, local });
  }
  const p = new Path2D();
  p.addPath(local, new DOMMatrix().translate(b.cx, b.cy).rotate(((l.rot ?? 0) * 180) / Math.PI));
  return p;
}

function buildTrim(l: Layer, w: number, h: number, minSide: number, tr: NonNullable<Layer['trim']>): Path2D {
  let seed = 7;
  for (const ch of seedId(l.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = rng(seed);
  const ph = Array.from({ length: 4 }, () => rnd() * Math.PI * 2);
  const chaos = tr.chaos ?? 0.5;
  const amp = tr.zigzag * 0.016 * minSide;
  const period = Math.max(minSide * 0.007, amp * 1.3 + minSide * 0.004);
  const step = amp ? Math.min(period / 5, minSide * 0.006) : minSide * 0.006;
  const wave = tr.float * 0.022 * minSide;
  const path = new Path2D();
  for (const ring0 of localRings(l)) {
    const ring = ring0.map((q) => ({ x: (q.x - 0.5) * w, y: (q.y - 0.5) * h }));
    const pts = resampleArc(ring, step);
    const n = pts.length;
    if (n < 8) continue;
    const nr = outwardNormals(ring, pts);
    // arrondi : moyenne glissante (somme cumulée), d'autant plus large que le bord flotte
    const K = Math.min(Math.floor(n / 4), Math.round((tr.float * 0.03 * minSide) / step));
    let sm = pts;
    if (K > 0) {
      const cx = new Float64Array(n + 1);
      const cy = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) {
        cx[i + 1] = cx[i]! + pts[i]!.x;
        cy[i + 1] = cy[i]! + pts[i]!.y;
      }
      const sum = (a: Float64Array, i0: number, i1: number) => (i0 < 0 ? a[n]! - a[n + i0]! + a[i1 + 1]! : i1 >= n ? a[n]! - a[i0]! + a[i1 - n + 1]! : a[i1 + 1]! - a[i0]!);
      sm = pts.map((_, i) => ({ x: sum(cx, i - K, i + K) / (2 * K + 1), y: sum(cy, i - K, i + K) / (2 * K + 1) }));
    }
    // ondes basses, propres à la couche, qui bouclent sur le contour
    const turns = Math.max(2, Math.round((n * step) / (minSide * 0.12)));
    const at = (i: number, depth: number) => {
      const k = ((i % n) + n) % n;
      const u = k / n;
      const fl = wave ? wave * (0.6 * Math.sin(u * Math.PI * 2 * turns + ph[0]!) + 0.3 * Math.sin(u * Math.PI * 2 * (turns * 2 + 1) + ph[1]!) + 0.1 * Math.sin(u * Math.PI * 2 * (turns * 5 + 3) + ph[2]!)) : 0;
      const d = fl - depth;
      return { x: sm[k]!.x + nr[k]!.x * d, y: sm[k]!.y + nr[k]!.y * d };
    };
    if (!amp) {
      for (let i = 0; i < n; i++) {
        const q = at(i, 0);
        if (i) path.lineTo(q.x, q.y);
        else path.moveTo(q.x, q.y);
      }
    } else {
      // dents : une pointe sur le bord, un creux taillé vers l'intérieur, à angles vifs
      const per = period / step;
      let i = 0;
      let q = at(0, 0);
      path.moveTo(q.x, q.y);
      while (i < n) {
        const span = Math.max(2, Math.round(per * (1 + chaos * (rnd() * 1.6 - 0.8))));
        const end = Math.min(n, i + span);
        const mid = i + Math.max(1, Math.min(end - i - 1, Math.round((end - i) * (0.5 + chaos * (rnd() - 0.5) * 0.9))));
        const depth = amp * (1 - chaos * 0.75 * rnd()) * (end - i < span ? (end - i) / span : 1);
        q = at(mid, depth);
        path.lineTo(q.x, q.y);
        q = at(end, chaos * amp * 0.25 * rnd());
        path.lineTo(q.x, q.y);
        i = end;
      }
    }
    path.closePath();
  }
  return path;
}

export function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

/** Peinture d'une couche, mise en cache à la résolution d'affichage. */
interface PaintCache {
  canvas: HTMLCanvasElement;
  key: string;
  done: number;
  /** La peinture avant la dernière passe humide, et l'indice de son premier trait : la passe se refait d'un bloc quand un trait la rejoint. */
  before?: HTMLCanvasElement;
  from?: number;
  /** Dernier usage (ms) : le moins récemment servi part en premier quand la mémoire manque. */
  used: number;
  /** Pixels par unité du format, repères de la clé, et point du repère d'origine de la couche sous le pixel (0, 0). */
  k?: number;
  guides?: string;
  ox?: number;
  oy?: number;
  /** Taille de la boîte d'origine (avant modelage) : si elle change, la couche a été agrandie ou réduite. */
  w0?: number;
  h0?: number;
}

/**
 * Coin de la boîte dans le repère d'origine de la couche (unités du format, sans rotation) : un modelage
 * ou un débordement déplace ce coin, la peinture déjà posée reste au même endroit de ce repère.
 */
function boxOrigin(l: Layer, f: Format): { x: number; y: number; w0: number; h0: number } {
  const b = layerBox(l, f);
  const fr = l.molded?.frame ?? [0, 0, 1, 1];
  const [w0, h0] = [b.w / (fr[2] - fr[0] || 1), b.h / (fr[3] - fr[1] || 1)];
  return { x: fr[0] * w0, y: fr[1] * h0, w0, h0 };
}
/** Deux traits consécutifs de la même passe fraîche (aquarelle, acrylique ou bombe) se peignent ensemble. */
const sameWash = (a: Stroke | undefined, b: Stroke | undefined) => !!a && !!b && a.wash !== undefined && a.wash === b.wash && passKind(a) !== null && passKind(a) === passKind(b);
/**
 * Par couche, une peinture par taille (la plus récente d'abord) : la vignette de l'enregistrement
 * automatique, la Vue 3D ou l'export peignent à une autre taille sans effacer celle de l'écran,
 * qui sinon se repeignait en entier (toutes les passes d'aquarelle) après chaque enregistrement.
 */
const paints = new Map<string, PaintCache[]>();
const PAINT_SIZES = 3;
/**
 * Mémoire des peintures en cache, toutes couches confondues (octets RGBA). Safari sur iPad
 * plafonne la mémoire de tous les canevas de la page : au-delà, des canevas restent blancs.
 * Les peintures les moins récemment servies sont lâchées d'abord (refaites au besoin) ; celles
 * servies il y a moins de PAINT_KEEP ms restent, pour ne jamais repeindre l'écran en boucle.
 */
const PAINT_BUDGET = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 200e6 : 600e6;
const PAINT_KEEP = 2000;
const bytesOf = (c: HTMLCanvasElement | undefined) => (c ? c.width * c.height * 4 : 0);
/** Rend la mémoire d'un canevas tout de suite (Safari la garde sinon jusqu'au ramasse-miettes). */
const release = (c: HTMLCanvasElement | undefined) => {
  if (c) c.width = c.height = 0;
};

/** Tient le cache dans son budget, sans toucher à la peinture `keep` qu'on est en train de servir. */
function trimPaints(keep: PaintCache) {
  const now = performance.now();
  const all: Array<{ id: string; c: PaintCache }> = [];
  let total = 0;
  for (const [id, list] of paints)
    for (const c of list) {
      all.push({ id, c });
      total += bytesOf(c.canvas) + bytesOf(c.before);
    }
  if (total <= PAINT_BUDGET) return;
  all.sort((a, b) => a.c.used - b.c.used);
  // d'abord les copies « avant la passe » des autres peintures (une passe qui les rejoint se refait), puis les peintures
  for (const { c } of all) {
    if (total <= PAINT_BUDGET) return;
    if (c === keep || !c.before || now - c.used < PAINT_KEEP) continue;
    total -= bytesOf(c.before);
    release(c.before);
    c.before = undefined;
    c.from = undefined;
  }
  for (const { id, c } of all) {
    if (total <= PAINT_BUDGET) return;
    if (c === keep || now - c.used < PAINT_KEEP) continue;
    total -= bytesOf(c.canvas) + bytesOf(c.before);
    release(c.canvas);
    release(c.before);
    const list = paints.get(id)!;
    list.splice(list.indexOf(c), 1);
    if (!list.length) paints.delete(id);
  }
}

/**
 * Résolution arrondie au quart d'octave au-dessus : pendant un zoom, les images mises en cache
 * (peinture, bords, lueurs, effets de matière) ne se refont qu'en passant un palier, pas à chaque pas.
 */
export const quarterOctave = (x: number) => 2 ** (Math.ceil(Math.log2(Math.max(1e-6, x)) * 4) / 4);

export function paintTarget(l: Layer, f: Format, pxPerUnit: number): Target {
  const b = layerBox(l, f);
  // résolution arrondie au quart d'octave au-dessus : pendant un zoom, la peinture ne se refait
  // qu'en passant un palier (et non à chaque image) ; au plus 2048 px de côté
  const k = Math.min(quarterOctave(pxPerUnit), 2048 / Math.max(b.w, b.h));
  return { pw: Math.max(1, Math.round(b.w * k)), ph: Math.max(1, Math.round(b.h * k)), pxPerMin: Math.min(f.width, f.height) * k };
}

/**
 * Réglage en direct d'une couleur de la palette (curseur, tracé) : la peinture et les effets déjà
 * calculés restent affichés tels quels, ils se refont une fois le geste fini.
 */
let held = false;
export function holdPaint(on: boolean) {
  held = on;
}

/** Couleurs de la palette qu'emploient les traits d'une couche, en texte (clé de cache). */
const strokeGuideKeys = new WeakMap<Layer['strokes'], { guides: Doc['guides']; key: string }>();
function strokeGuides(l: Layer, doc: Doc): string {
  const hit = strokeGuideKeys.get(l.strokes);
  if (hit && hit.guides === doc.guides) return hit.key;
  const used = new Set<number>([0]);
  for (const s of l.strokes) {
    used.add(s.guide);
    // raccord d'une autre couleur : sa couleur de départ compte aussi
    if (s.join?.g !== undefined) used.add(s.join.g);
  }
  const key = JSON.stringify([...used].sort((a, b) => a - b).map((i) => [i, doc.guides[i] ?? null]));
  strokeGuideKeys.set(l.strokes, { guides: doc.guides, key });
  return key;
}

/**
 * Peinture faite par morceaux (écran seulement) : une couche lourde (des milliers de points de bombe)
 * figeait la page des secondes entières à l'ouverture et à chaque palier de zoom sur un ordinateur
 * sans carte graphique. Les traits se peignent alors par tranches de quelques millisecondes ; en
 * attendant, la peinture déjà faite à une autre taille reste affichée, mise à l'échelle.
 */
export interface PaintLive {
  redraw: () => void;
  /** Temps accordé à cet appel (ms). */
  ms: number;
  /** Appel de reprise, hors rendu : redessiner une fois la peinture finie. */
  resumed?: boolean;
}
const resumes = new Map<string, () => void>();
let resumeTimer = 0;
function resumeLater(id: string, fn: () => void) {
  resumes.set(id, fn);
  if (!resumeTimer) resumeTimer = window.setTimeout(runResumes, 0);
}
function runResumes() {
  resumeTimer = 0;
  const first = resumes.entries().next().value;
  if (!first) return;
  resumes.delete(first[0]);
  first[1]();
  if (resumes.size && !resumeTimer) resumeTimer = window.setTimeout(runResumes, 0);
}
let lastProgress = 0;

/** La peinture de la couche à cette résolution est-elle déjà entière dans le cache ? */
export function paintReady(l: Layer, doc: Doc, f: Format, pxPerUnit: number): boolean {
  if (!l.strokes.length) return true;
  const t = paintTarget(l, f, pxPerUnit);
  const key = `${t.pw}x${t.ph}:${l.molded?.frame.join(',') ?? ''}:${strokeGuides(l, doc)}`;
  return !!paints.get(l.id)?.some((x) => x.key === key && x.done === l.strokes.length);
}

export function paintFor(l: Layer, doc: Doc, f: Format, pxPerUnit: number, live?: PaintLive): HTMLCanvasElement | null {
  if (!l.strokes.length) return null;
  const t = paintTarget(l, f, pxPerUnit);
  // cadre du modelage : quand il change, les points de la peinture ont été repris dans la nouvelle boîte ;
  // seules les couleurs que ses traits emploient (et la première, couleur par défaut) font repeindre la couche
  const guides = strokeGuides(l, doc);
  const key = `${t.pw}x${t.ph}:${l.molded?.frame.join(',') ?? ''}:${guides}`;
  const k = t.pxPerMin / Math.min(f.width, f.height);
  const o = boxOrigin(l, f);
  if (held) {
    const size = `${t.pw}x${t.ph}:${l.molded?.frame.join(',') ?? ''}:`;
    const kept = paints.get(l.id)?.find((x) => x.key.startsWith(size) && x.done === l.strokes.length);
    if (kept) return kept.canvas;
  }
  const list = paints.get(l.id) ?? [];
  paints.set(l.id, list);
  const at = list.findIndex((x) => x.key === key);
  let c = at >= 0 ? list.splice(at, 1)[0]! : undefined;
  // la boîte vient de changer (modelage, débordement) à la même résolution : la peinture déjà posée
  // est reprise telle quelle, décalée d'un nombre entier de pixels, et seuls les nouveaux traits se peignent
  const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  const moved = !c ? list.find((x) => x.k === k && x.guides === guides && x.ox !== undefined && x.done <= l.strokes.length && near(x.w0, o.w0) && near(x.h0, o.h0)) : undefined;
  if (moved) {
    const dx = Math.round((moved.ox! - o.x) * k);
    const dy = Math.round((moved.oy! - o.y) * k);
    const shift = (src: HTMLCanvasElement, dst?: HTMLCanvasElement) => {
      const out = dst ?? document.createElement('canvas');
      out.width = t.pw;
      out.height = t.ph;
      out.getContext('2d')!.drawImage(src, dx, dy);
      return out;
    };
    const canvas = shift(moved.canvas);
    const before = moved.before ? shift(moved.before) : undefined;
    // l'ancienne taille n'est plus montrée : sa mémoire est rendue
    list.splice(list.indexOf(moved), 1);
    release(moved.canvas);
    release(moved.before);
    c = { canvas, key, done: moved.done, used: 0, before, from: before ? moved.from : undefined, k, guides, ox: moved.ox! - dx / k, oy: moved.oy! - dy / k, w0: o.w0, h0: o.h0 };
  }
  // peinture complète à une autre taille (même cadre, mêmes couleurs) : montrée le temps de peindre celle-ci
  const frame = key.slice(key.indexOf(':'));
  const alt = live && !(c && c.done === l.strokes.length) ? list.find((x) => x !== c && x.done === l.strokes.length && x.key.slice(x.key.indexOf(':')) === frame) : undefined;
  if (!c || c.done > l.strokes.length) {
    // nouvelle taille : on reprend le canevas de la plus ancienne quand il y en a assez (jamais celle montrée en attendant)
    const spare = list.length >= PAINT_SIZES ? [...list].reverse().find((x) => x !== alt) : undefined;
    if (spare) list.splice(list.indexOf(spare), 1);
    const canvas = c?.canvas ?? spare?.canvas ?? document.createElement('canvas');
    canvas.width = t.pw;
    canvas.height = t.ph;
    release(c?.before);
    c = { canvas, key, done: 0, used: 0, k, guides, ox: o.x, oy: o.y, w0: o.w0, h0: o.h0 };
  }
  c.used = performance.now();
  list.unshift(c);
  const ctx = c.canvas.getContext('2d')!;
  const S = l.strokes;
  const until = live ? performance.now() + live.ms : Infinity;
  while (c.done < S.length) {
    if (performance.now() > until) break;
    let i = c.done;
    if (i > 0 && sameWash(S[i - 1], S[i]) && !c.before) {
      // la copie d'avant la passe a été lâchée (mémoire) : on repeint la couche depuis le début
      ctx.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.done = 0;
      c.ox = o.x;
      c.oy = o.y;
      continue;
    }
    if (i > 0 && sameWash(S[i - 1], S[i]) && c.before && c.from !== undefined) {
      // le trait rejoint la passe encore humide : on repart d'avant la passe et on la refait entière
      i = c.from;
      ctx.clearRect(0, 0, c.canvas.width, c.canvas.height);
      ctx.drawImage(c.before, 0, 0);
    } else if (S[i]!.wash !== undefined) {
      // une nouvelle passe commence : on garde la peinture d'avant
      const b = c.before ?? document.createElement('canvas');
      b.width = c.canvas.width;
      b.height = c.canvas.height;
      b.getContext('2d')!.drawImage(c.canvas, 0, 0);
      c.before = b;
      c.from = i;
    }
    let j = i + 1;
    while (j < S.length && sameWash(S[j - 1], S[j])) j++;
    const kind = S[i]!.wash !== undefined ? passKind(S[i]) : null;
    if (kind === 'aquarelle' && j - i > 1) paintWash(ctx, S.slice(i, j), doc.guides, t);
    else if (kind === 'acrylic' || kind === 'spray' || kind === 'water') paintPass(ctx, S.slice(i, j), doc.guides, t);
    else paintStroke(ctx, S[i]!, doc.guides, t);
    c.done = j;
  }
  trimPaints(c);
  if (live && c.done < S.length) {
    // la suite au prochain tour, hors rendu ; la page est redessinée de temps en temps pour la montrer
    if (alt) alt.used = performance.now();
    if (live.resumed && !alt && performance.now() - lastProgress > 500) {
      lastProgress = performance.now();
      live.redraw();
    }
    resumeLater(l.id, () => paintFor(l, doc, f, pxPerUnit, { redraw: live.redraw, ms: 40, resumed: true }));
    return alt?.canvas ?? c.canvas;
  }
  if (live?.resumed) live.redraw();
  return c.canvas;
}

export function forgetPaint(id?: string) {
  for (const [k, list] of paints) {
    if (id && k !== id) continue;
    for (const c of list) {
      release(c.canvas);
      release(c.before);
    }
    paints.delete(k);
  }
}

/** Lâche la peinture des couches qui ne sont plus dans le document (supprimées, document changé). */
export function prunePaints(ids: Iterable<string>) {
  const keep = new Set(ids);
  for (const k of [...paints.keys()]) if (!keep.has(k)) forgetPaint(k);
  pruneWarpSurfaces(keep);
}

/** La lampe du document ; les anciens documents n'ont qu'une direction : lampe posée dans cette direction. */
export function lampOf(doc: Doc): Lamp {
  if (doc.lamp) return doc.lamp;
  const a = (doc.light * Math.PI) / 180;
  return { x: 0.5 + Math.sin(a) * 0.9, y: 0.5 - Math.cos(a) * 0.9, z: 0.5, color: '#ffffff' };
}

/**
 * Lumière vue depuis un point de la page : direction vers la lampe (lx, ly),
 * angle en degrés, et allongement des ombres (lampe basse et lointaine = ombres longues).
 */
export function lightAt(doc: Doc, f: Format, x: number, y: number) {
  const L = lampOf(doc);
  const m = Math.min(f.width, f.height);
  const dx = L.x * f.width - x;
  const dy = L.y * f.height - y;
  const d = Math.hypot(dx, dy);
  const Z = (0.15 + L.z * 1.6) * m;
  const lx = d > 1e-6 ? dx / d : 0;
  const ly = d > 1e-6 ? dy / d : -1;
  return { lx, ly, deg: (Math.atan2(lx, -ly) * 180) / Math.PI, k: Math.min(3, d / Z) };
}

/** Vecteur d'ombre : à l'opposé de la lampe, proportionnel à la hauteur de la couche. */
export function shadowVector(doc: Doc, f: Format, x: number, y: number, height: number) {
  const minSide = Math.min(f.width, f.height);
  const li = lightAt(doc, f, x, y);
  const d = height * 0.06 * minSide * li.k;
  return { dx: -li.lx * d, dy: -li.ly * d, blur: height * 0.07 * minSide * (0.6 + 0.4 * li.k) + 0.004 * minSide };
}

/** Teinte et pénombre de la lampe sur la page : plus elle est basse, plus la lumière tombe vite. */
export function drawLampTint(ctx: CanvasRenderingContext2D, doc: Doc, f: Format) {
  if (!doc.lamp) return;
  const L = doc.lamp;
  const m = Math.min(f.width, f.height);
  const X = L.x * f.width;
  const Y = L.y * f.height;
  const R = (0.6 + L.z * 2.2) * m;
  const [r, g, b] = hexRGB(L.color).map((v) => Math.round(v * 255));
  const dark = 0.24 * (1 - L.z);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, f.width, f.height);
  ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  const mix = (t: number) => `rgb(${Math.round((255 + (r - 255) * 0.22) * (1 - dark * t))},${Math.round((255 + (g - 255) * 0.22) * (1 - dark * t))},${Math.round((255 + (b - 255) * 0.22) * (1 - dark * t))})`;
  const grad = ctx.createRadialGradient(X, Y, 0, X, Y, R);
  grad.addColorStop(0, mix(0));
  grad.addColorStop(0.5, mix(0.45));
  grad.addColorStop(1, mix(1));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, f.width, f.height);
  // le point le plus proche de la lampe s'éclaire de sa couleur
  ctx.globalCompositeOperation = 'screen';
  const R2 = (0.25 + L.z * 0.6) * m;
  const hot = ctx.createRadialGradient(X, Y, 0, X, Y, R2);
  hot.addColorStop(0, `rgba(${r},${g},${b},${0.22 * (1 - L.z * 0.5)})`);
  hot.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = hot;
  ctx.fillRect(0, 0, f.width, f.height);
  ctx.restore();
}

export interface DrawOptions {
  /** Pixels du canevas par unité du format (ombre et résolution de la peinture). */
  scale: number;
  /** Rotation de la vue (radians) : les décalages d'ombre du canevas ne la suivent pas. */
  rot?: number;
  onImage: () => void;
  /** Page entière à l'instant courant : chaque objet prend sa pose (frise, consigne du sticker). Jamais pour un rendu cadré sur un objet au repos. */
  posed?: boolean;
  /** Rendu de l'écran : la peinture lourde se fait par morceaux (voir paintFor), jamais pour un export. */
  progressive?: boolean;
  /** Résolution de la peinture quand elle diffère de `scale` (celle du tampon d'effets en cours de calcul). */
  paintAt?: number;
  /** Couche peinte en direct : aperçu dessiné par-dessus, dans sa découpe. */
  /** `win` : fenêtre du canevas dans la boîte (0..1) quand l'encre déborde de la découpe. */
  wet?: { id: string; canvas: HTMLCanvasElement; win?: [number, number, number, number] };
  /** Brûlure en cours sur une couche : prise en compte avant d'être enregistrée. */
  burning?: { id: string; stroke: Stroke };
  /** Vue « os seuls » (mode animation) : une forme qui a des os ne montre que son contour et ses os, la chair cachée. */
  bones?: boolean;
  /** Couche de travail (outil actif) : celles au-dessus se voient en transparence, celles en dessous s'assombrissent. */
  focus?: string;
}

const layerBuffers: HTMLCanvasElement[] = [];
let depth = 0;
// couches en train d'être rendues à part pour leur brûlure (pas de seconde passe)
const flattening = new Set<string>();
const featherMasks = new Map<string, { key: string; canvas: HTMLCanvasElement; w: number; h: number }>();
/**
 * Masque du rognage flou, dans le repère de la boîte de la couche (centré, non tourné) : déplacer,
 * tourner l'objet ou zoomer le garde tel quel (au plus 1536 px de côté). Le fondu s'y dessine en traits de plus en plus fins, puis un seul flou adoucit
 * les marches de la rampe (un flou par trait, sur tout l'écran, coûtait des secondes sans carte graphique).
 */
function featherMask(l: Layer, f: Format, path: Path2D) {
  const b = layerBox(l, f);
  const fw = l.trim!.blur * 0.12 * Math.min(f.width, f.height);
  const pad = fw + 0.05 * Math.max(b.w, b.h);
  const [W, H] = [b.w + 2 * pad, b.h + 2 * pad];
  // le fondu n'a pas de détail fin : une trentaine de pixels pour la rampe suffisent, à tous les zooms
  const k = Math.min(32 / Math.max(1e-6, fw), 1536 / Math.max(W, H));
  const key = `${cutId(l)}|${JSON.stringify(l.trim)}|${b.w}|${b.h}|${f.width}x${f.height}|${k}`;
  const hit = featherMasks.get(l.id);
  if (hit?.key === key) return hit;
  const c = hit?.canvas ?? document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(W * k));
  c.height = Math.max(1, Math.ceil(H * k));
  const mx = c.getContext('2d')!;
  // page → masque : repère de la boîte, centré au milieu du masque
  mx.setTransform(new DOMMatrix().translate(c.width / 2, c.height / 2).scale(k).rotate((-(l.rot ?? 0) * 180) / Math.PI).translate(-b.cx, -b.cy));
  mx.fillStyle = '#000';
  mx.fill(path, 'evenodd');
  // fondu vers l'intérieur : des traits de plus en plus fins effacent le bord en rampe régulière
  const N = 32;
  mx.globalCompositeOperation = 'destination-out';
  mx.lineJoin = 'round';
  for (let j = 1; j <= N; j++) {
    mx.globalAlpha = 1 / (N - j + 1);
    mx.lineWidth = 2 * fw * (1 - (j - 1) / N);
    mx.stroke(path);
  }
  mx.globalAlpha = 1;
  mx.globalCompositeOperation = 'source-over';
  mx.setTransform(1, 0, 0, 1, 0, 0);
  // là où le navigateur sait flouter, les marches de la rampe disparaissent
  if (typeof (mx as { filter?: unknown }).filter === 'string') {
    const tmp = (featherTmp ??= document.createElement('canvas'));
    tmp.width = c.width;
    tmp.height = c.height;
    tmp.getContext('2d')!.drawImage(c, 0, 0);
    mx.clearRect(0, 0, c.width, c.height);
    mx.filter = `blur(${Math.max(0.5, (fw / N) * 1.5 * k)}px)`;
    mx.drawImage(tmp, 0, 0);
    mx.filter = 'none';
    tmp.width = tmp.height = 0;
  }
  if (!hit && featherMasks.size >= 12) {
    const [id, old] = featherMasks.entries().next().value!;
    old.canvas.width = old.canvas.height = 0;
    featherMasks.delete(id);
  }
  const out = { key, canvas: c, w: c.width / k, h: c.height / k };
  featherMasks.set(l.id, out);
  return out;
}
let featherTmp: HTMLCanvasElement | null = null;
const burnsOf = (l: Layer, o: DrawOptions) => [...l.strokes.filter((s) => s.brush === 'burn'), ...(o.burning?.id === l.id ? [o.burning.stroke] : [])];
const burnCache = new Map<string, { key: string; hole: HTMLCanvasElement; edge: HTMLCanvasElement; flame: Flames | null }>();
function burnFor(l: Layer, f: Format, o: DrawOptions) {
  const list = burnsOf(l, o);
  if (!list.length) return null;
  const t = paintTarget(l, f, o.scale);
  // un feu brûle tant qu'on ne l'a pas éteint
  const live = (s: Stroke) => s.flame !== undefined && !s.out;
  // second moteur des feux (étincelles, fumée) : peint avec les flammes
  const over = l.strokes.filter((s) => s.over && !s.out);
  const key = JSON.stringify([t.pw, t.ph, list.map((s) => [s.seed, s.pts.length, s.grow, s.size, s.guide, s.opacity, s.char, s.hole, s.flame, s.out]), [...new Set([...list, ...over].map((s) => s.guide))].map((g) => burnGuides[g]), over.map((s) => [s.seed, s.size, s.opacity, s.matter, s.focus])]);
  const hit = burnCache.get(l.id);
  if (hit?.key === key) return hit;
  // seul le front qui court sur la matière de la couche porte des flammes
  const rings = localRings(l);
  const r = { key, ...burnLayers(list, burnGuides, t, live, (x, y) => insideRings(rings, x / t.pw, y / t.ph), over) };
  if (burnCache.size > 40) burnCache.clear();
  burnCache.set(l.id, r);
  return r;
}
let burnGuides: Guide[] = [];

/** Dessine les couches ; le contexte est déjà transformé en unités du format. */
/** Hauteur effective : positive au-dessus de la feuille, négative quand la couche est creusée. */
/** Rayon du flou de profondeur de champ d'une couche, en pixels du canevas (0 = nette). */
export function dofRadius(l: Layer, doc: Doc, f: Format, scale: number): number {
  const cam = doc.scene?.camera;
  if (!cam || cam.aperture < 0.01) return 0;
  const h = (x: Layer) => (x.kind === 'surface' ? 0 : x.height - (x.inner ?? 0));
  const target = cam.focus ? doc.layers.find((x) => x.id === cam.focus) : undefined;
  const hf = target ? h(target) : (cam.at ?? 0);
  const dh = Math.abs(h(l) - hf);
  return cam.aperture * dh * 0.035 * Math.min(f.width, f.height) * scale;
}

export const levelOf = (l: Layer) => (l.kind === 'surface' ? (l.front ? Infinity : -Infinity) : l.height - (l.inner ?? 0));

/**
 * Ordre d'affichage, du dessous au-dessus : la surface de fond, puis les couches
 * de la plus basse à la plus haute, puis la surface de premier plan ; à hauteur égale, l'ordre des couches départage.
 */
export function renderOrder(layers: Layer[]): Layer[] {
  return layers
    .map((l, i) => ({ l, i }))
    .sort((a, b) => levelOf(a.l) - levelOf(b.l) || a.i - b.i)
    .map((x) => x.l);
}

/**
 * Ombre portée d'une couche, tombant d'une hauteur relative `h`.
 * La forme est dessinée hors champ et seule son ombre est ramenée : rien de noir ne reste sous l'objet.
 */
const shadowSprites = new Map<string, { key: string; c: HTMLCanvasElement; w: number; h: number }>();
let canFilter: boolean | null = null;
/**
 * Ombre portée mise en image : la silhouette floutée une fois, dans le repère de la boîte de la couche
 * (déplacer, tourner, zoomer la garde), puis simplement posée. Le flou d'ombre du canevas, refait à
 * chaque image et pour chaque couche touchée, coûte très cher sans carte graphique.
 */
function shadowSprite(l: Layer, doc: Doc, f: Format, path: Path2D, blur: number) {
  const b = layerBox(l, f);
  const minSide = Math.min(f.width, f.height);
  // flou arrondi à 4 % près : les hauteurs voisines partagent la même image
  const bl = 2 ** (Math.round(Math.log2(Math.max(1e-6, blur)) * 16) / 16);
  const bpad = l.border && l.border.width > 0 ? l.border.width * minSide * 7 + minSide * 0.01 : 0;
  const pad = 1.6 * bl + bpad + 0.03 * minSide;
  const [W, H] = [b.w + 2 * pad, b.h + 2 * pad];
  // le flou n'a pas de détail fin : une dizaine de pixels pour le flou suffit, au plus 1024 px de côté
  const k = Math.min(12 / bl, 1024 / Math.max(W, H));
  const g = (i?: number) => (i === undefined ? '' : JSON.stringify(doc.guides[i] ?? null));
  const key = [cutId(l), b.w, b.h, f.width, f.height, JSON.stringify(l.trim ?? 0), JSON.stringify(l.border ?? 0), l.border ? g(l.border.guide) : '', bl, k, hollowOf(l)].join('|');
  const id = `${l.id}|${bl}`;
  const hit = shadowSprites.get(id);
  if (hit?.key === key) return hit;
  const c = hit?.c ?? document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(W * k));
  c.height = Math.max(1, Math.ceil(H * k));
  const sx = c.getContext('2d')!;
  const tmp = document.createElement('canvas');
  tmp.width = c.width;
  tmp.height = c.height;
  const tx = tmp.getContext('2d')!;
  // page → image : repère de la boîte, centré au milieu de l'image
  tx.setTransform(new DOMMatrix().translate(c.width / 2, c.height / 2).scale(k).rotate((-(l.rot ?? 0) * 180) / Math.PI).translate(-b.cx, -b.cy));
  tx.fillStyle = '#000';
  // sans surface, seul le bord porte ombre
  if (!hollowOf(l)) tx.fill(path, 'evenodd');
  // le bord déborde de l'objet : il porte ombre lui aussi
  if (bpad) {
    const bb = pageBounds(l, f);
    const outside = new Path2D();
    outside.rect(bb.x0 - bpad, bb.y0 - bpad, bb.x1 - bb.x0 + 2 * bpad, bb.y1 - bb.y0 + 2 * bpad);
    outside.addPath(path);
    tx.save();
    tx.clip(outside, 'evenodd');
    drawBorder(tx, l, doc, f, path);
    tx.restore();
  }
  tx.setTransform(1, 0, 0, 1, 0, 0);
  tx.globalCompositeOperation = 'source-in';
  tx.fillStyle = 'rgb(20, 16, 30)';
  tx.fillRect(0, 0, c.width, c.height);
  sx.clearRect(0, 0, c.width, c.height);
  // flou d'ombre du canevas (shadowBlur) = écart type de moitié
  sx.filter = `blur(${(bl * k) / 2}px)`;
  sx.drawImage(tmp, 0, 0);
  sx.filter = 'none';
  tmp.width = tmp.height = 0;
  if (!hit && shadowSprites.size >= 48) {
    const [first, old] = shadowSprites.entries().next().value!;
    old.c.width = old.c.height = 0;
    shadowSprites.delete(first);
  }
  const out = { key, c, w: c.width / k, h: c.height / k };
  shadowSprites.set(id, out);
  return out;
}

function castShadow(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, path: Path2D, h: number) {
  // sans surface ni bord, rien ne porte ombre
  if (hollowOf(l) && !(l.border && l.border.width > 0)) return;
  const b = layerBox(l, f);
  const s = shadowVector(doc, f, b.cx, b.cy, h);
  if ((canFilter ??= typeof (ctx as { filter?: unknown }).filter === 'string')) {
    const sp = shadowSprite(l, doc, f, path, s.blur);
    ctx.save();
    ctx.globalAlpha *= Math.min(0.62, 0.3 + 0.3 * h);
    ctx.translate(b.cx + s.dx, b.cy + s.dy);
    ctx.rotate(l.rot ?? 0);
    ctx.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
    ctx.restore();
    return;
  }
  const far = 4 * Math.max(f.width, f.height);
  ctx.save();
  ctx.translate(-far, 0);
  ctx.shadowColor = `rgba(20, 16, 30, ${Math.min(0.62, 0.3 + 0.3 * h)})`;
  const off = deviceOffset(s.dx + far, s.dy, o);
  ctx.shadowOffsetX = off.x;
  ctx.shadowOffsetY = off.y;
  ctx.shadowBlur = s.blur * o.scale;
  ctx.fillStyle = '#000';
  if (!hollowOf(l)) ctx.fill(path, 'evenodd');
  // le bord déborde de l'objet : il porte ombre lui aussi
  if (l.border && l.border.width > 0) borderSprite(ctx, l, doc, f, o, path);
  ctx.restore();
}

/** Surface inversée (masque) : une forme, un texte ou une image dont la surface couvre la page, la découpe en fenêtre. */
export const invertOf = (l: Layer) => !!l.invert && !l.hollow && (l.kind === 'shape' || l.kind === 'text' || l.kind === 'photo');

const plates = new Map<string, { key: string; cut: string }>();
/** Débord de la plaque autour de la page, en fraction du petit côté (plus large que le biseau le plus large). */
const PLATE_PAD = 0.2;
/**
 * Plaque d'une surface inversée : la même couche (teinte, matière, vernis, volume, bord, lueur, hauteur),
 * posée sur toute la page (avec un large débord) et percée de la découpe de l'objet. Le bord et la lueur,
 * dessinés hors de la découpe de la plaque, tombent dans la fenêtre ; le volume monte depuis son bord.
 */
export function plateOf(l: Layer, f: Format, guides?: Guide[], mates: Layer[] = []): Layer {
  const m = Math.min(f.width, f.height);
  // la plaque dépasse largement la page : son biseau, son bord et son ombre ne se voient qu'autour de la fenêtre
  const pad = Math.max(BLEED, PLATE_PAD) * m;
  const [W, H] = [f.width + 2 * pad, f.height + 2 * pad];
  const b = layerBox(l, f);
  // un ensemble inversé : une seule plaque, percée des fenêtres de toutes ses pièces
  const holes = [l, ...mates];
  const key = [f.width, f.height, ...holes.map((x) => { const xb = layerBox(x, f); return [cutId(x), xb.cx, xb.cy, xb.w, xb.h, x.rot ?? 0].join(','); })].join('|');
  let cut = plates.get(l.id)?.key === key ? plates.get(l.id)!.cut : null;
  if (!cut) {
    const [x0, y0] = [-pad, -pad];
    const q = (n: number) => +n.toFixed(5);
    // plusieurs pièces : la fenêtre est leur réunion (là où elles se chevauchent, le cache ne revient pas)
    let rings = holes.flatMap((x) => maskRings(x, f));
    if (holes.length > 1)
      try {
        rings = ringsOfGeom(unionAll(holes.map((x) => maskRings(x, f))));
      } catch {
        /* réunion impossible (contour dégénéré) : chaque fenêtre telle quelle */
      }
    cut = RECT + rings.map((r) => (r.length > 2 ? `M${r.map((p) => `${q((p.x - x0) / W)} ${q((p.y - y0) / H)}`).join('L')}Z` : '')).join('');
    if (plates.size > 64) plates.clear();
    plates.set(l.id, { key, cut });
  }
  let a = { x: 0.5, y: 0.5 };
  try {
    a = resolvePoint(l.anchor.frame, l.anchor.point, f);
  } catch {
    /* ancrage absent de ce format : centre */
  }
  // le dégradé (ou l'image) garde sa place sur la page : son repère passe de la boîte de l'objet à celle de la plaque
  const g = guides?.[l.guide];
  const place = l.grad ?? (g?.type === 'gradient' || g?.type === 'image' ? { cx: DEFAULT_SHAPE.cx, cy: DEFAULT_SHAPE.cy, angle: DEFAULT_SHAPE.angle, spread: DEFAULT_SHAPE.spread } : undefined);
  let grad = l.grad;
  if (l.plateGrad) grad = l.plateGrad;
  else if (place) {
    const c = localToPage(l, f, place.cx, place.cy);
    grad = { cx: (c.x + pad) / W, cy: (c.y + pad) / H, angle: place.angle + ((l.rot ?? 0) * 180) / Math.PI, spread: (place.spread * Math.max(b.w, b.h)) / Math.max(W, H) };
  }
  return {
    ...l,
    kind: 'shape',
    invert: undefined,
    grad,
    dx: 0.5 - a.x,
    dy: 0.5 - a.y,
    grip: undefined,
    w: W / m,
    h: H / m,
    rot: undefined,
    pivot: undefined,
    cut,
    shape: undefined,
    gen: undefined,
    text: undefined,
    anim: undefined,
    molded: undefined,
    bump: undefined,
    // une image donne seulement sa silhouette : la plaque prend la teinte de l'objet, pas la photo
    src: undefined,
    views: undefined,
    view: undefined,
    ref: undefined,
    look: undefined,
    // la peinture de la fenêtre ne passe pas sur la plaque ; celle du cache y est rangée à part
    strokes: l.platePaint ?? [],
    platePaint: undefined,
    plateGrad: undefined,
    // rognage : seul le flou se garde (les dents et les flottants rongeraient aussi le tour de la page)
    trim: l.trim && l.trim.blur > 0.01 ? { blur: l.trim.blur, float: 0, zigzag: 0 } : undefined,
  };
}

/** Pièces inversées d'un même ensemble que `l` (objets solidaires), `l` compris : elles partagent une plaque. */
export const invertMates = (l: Layer, layers: Layer[]) => (l.link ? layers.filter((x) => x.link === l.link && invertOf(x)) : [l]);

/**
 * Couches à dessiner : chaque surface inversée devient sa plaque ; les pièces inversées d'un ensemble
 * n'en font qu'une, portée par la première et percée de toutes leurs fenêtres.
 */
export function platesOf(layers: Layer[], f: Format, guides?: Guide[]): Layer[] {
  const out: Layer[] = [];
  const done = new Set<string>();
  for (const l of layers) {
    if (!invertOf(l)) {
      out.push(l);
      continue;
    }
    if (l.link && done.has(l.link)) continue;
    if (l.link) done.add(l.link);
    const mates = invertMates(l, layers).filter((x) => x !== l && x.visible);
    out.push(plateOf(l, f, guides, mates));
  }
  return out;
}

/** Pièce qui porte la plaque d'un ensemble inversé (la première de l'ensemble) : c'est elle qui garde la peinture du cache. */
export const plateCarrier = (l: Layer, layers: Layer[]) => invertMates(l, layers)[0] ?? l;
/** Plaque telle qu'elle se dessine (repère de la peinture du cache), pour la pièce qui la porte. */
export const plateFor = (l: Layer, layers: Layer[], f: Format, guides?: Guide[]) => platesOf(layers, f, guides).find((x) => x.id === l.id) ?? plateOf(l, f, guides);

/** Objet sans surface : seuls son bord et sa lueur se dessinent (le fond de la page garde toujours la sienne). */
export const hollowOf = (l: Layer) => !!l.hollow && l.kind !== 'surface';

/** Profondeur de l'extrusion à 1, en fraction du petit côté, et sa part dans la hauteur d'ombre. */
export const EXTRUDE_DEPTH = 0.05;
/** Une couche de lumière (fusion Lumière ou Addition) ne porte pas d'ombre. */
const lightBlend = (l: Layer) => l.blend === 'screen' || l.blend === 'lighter';
const shadowLevel = (l: Layer) => (lightBlend(l) ? 0 : l.height + (hollowOf(l) ? 0 : (l.extrude ?? 0) * 0.4));

/**
 * Extrusion à plat : le flanc de l'objet, sa silhouette répétée vers l'ombre (à l'opposé de la
 * lampe) dans sa couleur assombrie, avant de poser l'objet lui-même par-dessus.
 */
function drawExtrude(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, path: Path2D) {
  const e = l.extrude ?? 0;
  if (e < 0.005 || l.kind === 'surface') return;
  const b = layerBox(l, f);
  const li = lightAt(doc, f, b.cx, b.cy);
  const D = e * EXTRUDE_DEPTH * Math.min(f.width, f.height) * (0.6 + 0.4 * Math.min(1.5, li.k));
  const n = Math.max(2, Math.min(48, Math.ceil(D * o.scale)));
  const side = new Path2D();
  for (let i = n; i >= 1; i--) side.addPath(path, new DOMMatrix().translate((-li.lx * D * i) / n, (-li.ly * D * i) / n));
  ctx.save();
  ctx.fillStyle = guideColor(doc.guides[l.guide], 0.5);
  ctx.fill(side, 'nonzero');
  ctx.fillStyle = 'rgba(20, 16, 30, 0.42)';
  ctx.fill(side, 'nonzero');
  ctx.restore();
}

/** Masque de découpe (`Layer.clipMask`) : une pièce d'ensemble, hors fond, qui découpe les autres pièces de son ensemble. */
export const clipMaskOf = (l: Layer) => !!l.clipMask && !!l.link && l.kind !== 'surface';
/** Masques visibles qui découpent `l` (pièces de son ensemble marquées masque) ; vide quand rien ne la découpe. */
export const clippersOf = (l: Layer, layers: Layer[]) =>
  l.link && !clipMaskOf(l) && l.kind !== 'surface' ? layers.filter((x) => x.link === l.link && x.visible && clipMaskOf(x)) : [];
/** Le point (x, y) de la page est-il dans la part visible d'une pièce découpée par ses masques ? */
export const insideClippers = (masks: Layer[], f: Format, x: number, y: number, rings: (m: Layer) => Ring[]) => {
  // percer : la découpe troue les pièces
  if (masks.some((m) => holeMaskOf(m) && insideRings(rings(m), x, y))) return false;
  const keep = masks.filter((m) => !holeMaskOf(m));
  if (!keep.length) return true;
  if (keep.some((m) => !invertOf(m) && insideRings(rings(m), x, y))) return true;
  // les masques inversés d'un ensemble ne font qu'une plaque, percée de toutes leurs fenêtres
  const inv = keep.filter(invertOf);
  return inv.length > 0 && x >= 0 && y >= 0 && x <= f.width && y <= f.height && !inv.some((m) => insideRings(rings(m), x, y));
};
/** Masque qui perce : sa découpe troue les autres pièces de l'ensemble, lui-même ne se dessine pas. */
export const holeMaskOf = (l: Layer) => l.clipMask === 'hole';

/** Ensemble découpé : ses masques (dans l'ordre du dessin) et les pièces qu'ils découpent. */
interface ClipSet {
  masks: Layer[];
  mates: Layer[];
}
const clipBuffers: HTMLCanvasElement[] = [];
const clipMaskBuffers: HTMLCanvasElement[] = [];
const CLIP_MARK = '\u0000clip:';

/**
 * Pièces découpées par un masque : elles sont rendues à part, toutes ensemble, juste au-dessus du dernier masque
 * de leur ensemble, puis gardées seulement dans la découpe des masques (l'union quand il y en a plusieurs).
 */
function drawClipSet(ctx: CanvasRenderingContext2D, g: ClipSet, doc: Doc, f: Format, o: DrawOptions) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const c = (clipBuffers[depth] ??= document.createElement('canvas'));
  c.width = W;
  c.height = H;
  const bx = c.getContext('2d')!;
  bx.setTransform(ctx.getTransform());
  depth++;
  try {
    drawLayers(bx, { ...doc, layers: g.mates }, f, { ...o, focus: undefined });
    const keep = g.masks.filter((k) => !holeMaskOf(k));
    const holes = g.masks.filter(holeMaskOf);
    bx.save();
    bx.fillStyle = '#000';
    if (keep.length === 1) {
      bx.globalCompositeOperation = 'destination-in';
      bx.fill(maskPath2D(keep[0]!, f), 'evenodd');
    } else if (keep.length > 1) {
      const m = (clipMaskBuffers[depth - 1] ??= document.createElement('canvas'));
      m.width = W;
      m.height = H;
      const mx = m.getContext('2d')!;
      mx.setTransform(ctx.getTransform());
      mx.fillStyle = '#000';
      for (const k of keep) mx.fill(maskPath2D(k, f), 'evenodd');
      bx.save();
      bx.globalCompositeOperation = 'destination-in';
      bx.setTransform(1, 0, 0, 1, 0, 0);
      bx.drawImage(m, 0, 0);
      bx.restore();
      m.width = 0;
    }
    // percer : chaque découpe troue les pièces
    bx.globalCompositeOperation = 'destination-out';
    for (const k of holes) bx.fill(maskPath2D(k, f), 'evenodd');
    bx.restore();
    // bord et lueur des masques : par-dessus les pièces découpées, le long de la découpe
    const edged = g.masks.filter((k) => (k.border && k.border.width > 0) || k.glow);
    if (edged.length) drawLayers(bx, { ...doc, layers: edged.map((k) => ({ ...k, hollow: true, height: 0, extrude: 0, opacity: 1, blend: undefined })) }, f, { ...o, focus: undefined });
  } finally {
    depth--;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(c, 0, 0);
  ctx.restore();
}

/**
 * Masques de découpe de la page : l'ordre de dessin où chaque masque perd son bord et sa lueur (reportés au-dessus
 * des pièces découpées), suivi d'une marque qui pose son ensemble découpé ; les pièces découpées en sont retirées.
 */
function clipOrder(order: Layer[], layers: Layer[], hit = false): { order: Layer[]; sets: Map<string, ClipSet> } {
  const sets = new Map<string, ClipSet>();
  if (!order.some(clipMaskOf)) return { order, sets };
  // un masque qui perce sans pièce à trouer ne garde que son bord et sa lueur
  const bare = (l: Layer) => (!hit && clipMaskOf(l) && holeMaskOf(l) ? { ...l, hollow: true, height: 0, extrude: 0 } : l);
  const byLink = new Map<string, ClipSet>();
  for (const l of order) {
    if (!l.link) continue;
    const masks = clippersOf(l, layers);
    if (!masks.length) continue;
    let g = byLink.get(l.link);
    if (!g) byLink.set(l.link, (g = { masks: order.filter((x) => masks.includes(x)), mates: [] }));
    g.mates.push(l);
  }
  if (!byLink.size) return { order: order.map(bare), sets };
  const out: Layer[] = [];
  for (const l of order) {
    const g = l.link ? byLink.get(l.link) : undefined;
    if (!g) {
      out.push(bare(l));
      continue;
    }
    if (g.mates.includes(l)) continue;
    // un masque qui perce ne se dessine pas (son bord et sa lueur passent avec l'ensemble découpé)
    if (!g.masks.includes(l) || hit) out.push(l);
    else if (!holeMaskOf(l)) out.push({ ...l, border: undefined, glow: undefined });
    if (l === g.masks[g.masks.length - 1]) {
      if (hit) {
        out.push(...g.mates);
        continue;
      }
      const id = CLIP_MARK + l.link;
      sets.set(id, g);
      out.push({ ...l, id });
    }
  }
  return { order: out, sets };
}

/** Ordre de dessin tel que la page le montre, masques de découpe compris : les pièces découpées juste au-dessus du dernier masque de leur ensemble (pour le toucher). */
export const clippedOrder = (layers: Layer[]) => clipOrder(renderOrder(layers), layers, true).order;

export function drawLayers(ctx: CanvasRenderingContext2D, doc: Doc, f: Format, o: DrawOptions) {
  // les formes qui suivent la lumière la lisent ici, le temps de ce dessin : un rendu hors de la page (vignette, export)
  // rend ensuite la main à la page ouverte (posée par l'atelier avec setLitScene)
  if (depth) return paintLayers(ctx, doc, f, o);
  const before = litScene;
  setLitScene(doc, f);
  try {
    paintLayers(ctx, doc, f, o);
  } finally {
    litScene = before;
  }
}

function paintLayers(ctx: CanvasRenderingContext2D, doc: Doc, f: Format, o: DrawOptions) {
  const minSide = Math.min(f.width, f.height);
  // mouvement général : sur une page entière et au premier niveau seulement, chaque objet prend sa pose de l'instant (frise + consigne du sticker)
  if (o.posed && !depth && !flattening.size) {
    const layers = posed(doc.layers, f);
    if (layers !== doc.layers) doc = { ...doc, layers };
  }
  // surfaces inversées : chacune devient sa plaque percée, dessinée comme n'importe quelle forme
  if (doc.layers.some(invertOf)) doc = { ...doc, layers: platesOf(doc.layers, f, doc.guides) };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, f.width, f.height);
  ctx.clip();
  // masques de découpe : les pièces découpées se dessinent ensemble, au-dessus du dernier masque de leur ensemble
  const { order, sets: clipSets } = clipOrder(
    renderOrder(doc.layers).filter((l) => l.visible && opacityOf(l) > 0),
    doc.layers,
  );
  // couches déjà posées (hors fond) : les suivantes y projettent leur ombre, raccourcie de leur hauteur
  const below: Array<{ l: Layer; path: Path2D; box: Box }> = [];
  let pageShadows = false;
  const big = new Path2D();
  big.rect(-f.width, -f.height, 3 * f.width, 3 * f.height);
  // zone de travail : seul l'écran de l'atelier la demande, et seulement au premier niveau
  const focusAt = o.focus && !depth ? order.findIndex((x) => x.id === o.focus) : -1;
  for (const [oi, l] of order.entries()) {
    if (focusAt >= 0) {
      // les couches au-dessus de la visée s'effacent ; ce qui est posé en dessous s'assombrit juste avant elle
      ctx.globalAlpha = oi > focusAt ? 0.26 : 1;
      if (oi === focusAt && oi > 0 && !l.front) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgba(18, 14, 28, 0.3)';
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
      }
    }
    // une fois le fond posé : toutes les ombres tombent d'abord sur la feuille (hauteur entière) ;
    // les couches plus basses les recouvrent là où elles sont
    if (!pageShadows && l.kind !== 'surface') {
      pageShadows = true;
      for (const x of order) if (x.kind !== 'surface' && !clipSets.has(x.id) && !drafting.has(x.id) && shadowLevel(x) > 0.001 && opacityOf(x) >= 1 && castsShadow(x) && !(o.bones && bonesOf(x) && x.anim?.kind !== 'rig')) castShadow(ctx, x, doc, f, o, maskPath2D(x, f), shadowLevel(x));
    }
    const clipSet = clipSets.get(l.id);
    if (clipSet) {
      drawClipSet(ctx, clipSet, doc, f, o);
      continue;
    }
    // aperçu rapide : la couche réglée en ce moment, sans ombre ni détails (aussi dans son tampon, quand elle est translucide)
    const quick = drafting.has(l.id);
    // couche translucide ou brûlée : rendue à part, puis posée d'un bloc (son ombre ne transparaît pas)
    const burnt = !flattening.has(l.id) && l.kind !== 'surface' ? ((burnGuides = doc.guides), burnFor(l, f, o)) : null;
    const feather = !quick && !flattening.has(l.id) && l.kind !== 'surface' && (l.trim?.blur ?? 0) > 0.01;
    // profondeur de champ : hors de la hauteur mise au point, la couche se floute (rayon en pixels du canevas)
    const dof = quick || flattening.has(l.id) ? 0 : dofRadius(l, doc, f, o.scale);
    const blend = flattening.has(l.id) || l.kind === 'surface' ? undefined : l.blend;
    if (opacityOf(l) < 1 || burnt || feather || dof > 0.4 || blend) {
      const c = (layerBuffers[depth] ??= document.createElement('canvas'));
      c.width = ctx.canvas.width;
      c.height = ctx.canvas.height;
      const bx = c.getContext('2d')!;
      bx.setTransform(ctx.getTransform());
      depth++;
      flattening.add(l.id);
      // bords flous : le bord et la lueur restent nets, posés à part autour de la couche adoucie
      drawLayers(bx, { ...doc, layers: [{ ...l, opacity: 1, ...(feather ? { border: undefined, glow: undefined } : {}) }] }, f, o);
      flattening.delete(l.id);
      depth--;
      if (burnt) {
        // la brûlure, dans le repère de la couche (qui peut tourner) : bords roussis puis trou
        const b = layerBox(l, f);
        bx.save();
        if (l.rot) {
          bx.translate(b.cx, b.cy);
          bx.rotate(l.rot);
          bx.translate(-b.cx, -b.cy);
        }
        bx.globalCompositeOperation = 'source-atop';
        bx.drawImage(burnt.edge, b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h);
        bx.globalCompositeOperation = 'destination-out';
        bx.drawImage(burnt.hole, b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h);
        bx.restore();
      }
      const fpath = feather ? maskPath2D(l, f) : null;
      if (fpath) {
        // rognage flou : la couche s'efface vers son bord (masque calculé une fois, puis gardé)
        const T = ctx.getTransform();
        const fm = featherMask(l, f, fpath);
        const b = layerBox(l, f);
        bx.save();
        bx.setTransform(T.translate(b.cx, b.cy).rotate(((l.rot ?? 0) * 180) / Math.PI));
        bx.globalCompositeOperation = 'destination-in';
        bx.drawImage(fm.canvas, -fm.w / 2, -fm.h / 2, fm.w, fm.h);
        bx.restore();
        drawGlow(ctx, l, doc, f, o, true);
        if (l.border && l.border.width > 0) {
          ctx.save();
          const outside = new Path2D();
          outside.rect(-f.width, -f.height, 3 * f.width, 3 * f.height);
          outside.addPath(fpath);
          ctx.clip(outside, 'evenodd');
          drawBorder(ctx, l, doc, f, fpath);
          ctx.restore();
        }
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= opacityOf(l);
      if (blend) ctx.globalCompositeOperation = blend;
      // un fond flou garde ses bords pleins : la version nette dessous, la floue par-dessus
      if (dof > 0.4 && l.kind === 'surface') ctx.drawImage(c, 0, 0);
      drawBlurred(ctx, c, dof);
      ctx.restore();
      if (burnt?.flame) {
        // flammes du feu vivant : au-dessus de la couche, libres de dépasser de sa découpe
        const fl = burnt.flame;
        const b = layerBox(l, f);
        ctx.save();
        if (l.rot) {
          ctx.translate(b.cx, b.cy);
          ctx.rotate(l.rot);
          ctx.translate(-b.cx, -b.cy);
        }
        ctx.globalAlpha = opacityOf(l);
        if (blend) ctx.globalCompositeOperation = blend;
        ctx.drawImage(fl.c, b.cx - b.w / 2 + fl.x * b.w, b.cy - b.h / 2 + fl.y * b.h, fl.w * b.w, fl.h * b.h);
        ctx.restore();
      }
      if (fpath) drawGlow(ctx, l, doc, f, o, false);
      continue;
    }
    ctx.save();
    const path = maskPath2D(l, f);
    const b = layerBox(l, f);
    const x0 = b.cx - b.w / 2;
    const y0 = b.cy - b.h / 2;
    const bones = o.bones ? bonesOf(l) : null;
    // un squelette posé dans une photo : l'image reste visible sous ses os, pour caler les articulations dessus
    const overImage = !!bones && l.anim?.kind === 'rig';
    if (bones && !overImage) {
      drawBones(ctx, l, f, path, bones);
      ctx.restore();
      continue;
    }

    // ombre sur les couches plus basses : seulement la différence de hauteur,
    // et seulement sur la partie visible de chacune (les couches posées après la cachent)
    // seules les couches que l'ombre peut toucher sont visitées : chaque découpe est un masque
    // à rastériser, très coûteux sans carte graphique quand il y en a des dizaines par image
    const box = boxOf(l, f, minSide);
    if (!quick && l.kind !== 'surface' && shadowLevel(l) > 0.001 && castsShadow(l)) {
      below.forEach((B, i) => {
        const dh = shadowLevel(l) - Math.max(0, levelOf(B.l));
        if (dh <= 0.001) return;
        const sv = shadowVector(doc, f, b.cx, b.cy, dh);
        const reach = meet(B.box, grow({ x0: box.x0 + sv.dx, y0: box.y0 + sv.dy, x1: box.x1 + sv.dx, y1: box.y1 + sv.dy }, 1.5 * sv.blur));
        if (!reach) return;
        ctx.save();
        ctx.clip(B.path, 'evenodd');
        for (const C of below.slice(i + 1)) {
          if (!meet(C.box, reach)) continue;
          const ex = new Path2D(big);
          ex.addPath(C.path);
          ctx.clip(ex, 'evenodd');
        }
        castShadow(ctx, l, doc, f, o, path, dh);
        ctx.restore();
      });
    }
    // sans surface, rien ne reçoit l'ombre des objets posés plus haut
    const hollow = hollowOf(l);
    if (l.kind !== 'surface' && !hollow) below.push({ l, path, box });

    if (!quick) drawGlow(ctx, l, doc, f, o, true);
    if (!hollow && !quick) drawExtrude(ctx, l, doc, f, o, path);
    // bord : à l'extérieur de la découpe, en débordement de l'objet
    if (l.border && l.border.width > 0 && !quick) borderSprite(ctx, l, doc, f, o, path);
    if (hollow && quick && l.border && l.border.width > 0) {
      // sans surface : son bord est tout ce qu'on voit ; en aperçu rapide, un trait simple de sa couleur, sans sprite
      ctx.save();
      ctx.strokeStyle = guideColor(doc.guides[l.border.guide]);
      ctx.lineWidth = Math.max(1 / o.scale, l.border.width * minSide);
      ctx.lineJoin = 'round';
      ctx.stroke(path);
      ctx.restore();
    }
    if (hollow) {
      // ni teinte, ni matière, ni peinture, ni volume : il reste le chemin du bord et la lueur
      drawGlow(ctx, l, doc, f, o, false);
      if (overImage) drawBones(ctx, l, f, path, bones!);
      ctx.restore();
      continue;
    }

    ctx.save();
    ctx.clip(path, 'evenodd');
    // matière et peinture tournent avec la couche
    ctx.save();
    if (l.rot) {
      ctx.translate(b.cx, b.cy);
      ctx.rotate(l.rot);
      ctx.translate(-b.cx, -b.cy);
    }
    // forme animée qui se plie (aile qui bat) : sa surface, posée sur la forme au repos, suit le maillage
    const wp = surfaceWarp(l);
    if (wp) drawWarpedSurface(ctx, l, doc, f, o, wp);
    else drawSurface(ctx, l, doc, f, o);
    ctx.restore();
    if (!quick) drawFxInside(ctx, l, doc, f, o, path);

    ctx.restore();
    // encre qui déborde : vue en entier, dedans comme dehors, jusqu'à ce que la découpe s'élargisse
    if (o.wet?.id === l.id && o.wet.win) {
      const [u0, v0, u1, v1] = o.wet.win;
      ctx.save();
      if (l.rot) {
        ctx.translate(b.cx, b.cy);
        ctx.rotate(l.rot);
        ctx.translate(-b.cx, -b.cy);
      }
      ctx.drawImage(o.wet.canvas, x0 + u0 * b.w, y0 + v0 * b.h, (u1 - u0) * b.w, (v1 - v0) * b.h);
      ctx.restore();
    }
    // volume et biseau : un relief tiré du contour (ou du bord ajouté), éclairé comme le relief sculpté
    if (!quick && ((l.bevel ?? 0) > 0.001 || volumeOn(l.volume)) && l.kind !== 'surface') drawBevel(ctx, l, doc, f, path, b);
    if (!quick) drawGlow(ctx, l, doc, f, o, false);
    if (overImage) drawBones(ctx, l, f, path, bones!);
    ctx.restore();
  }
  ctx.restore();
}

/** Vue « os seuls » : le contour en pointillé, les os en traits pleins, une pastille à chaque articulation. */
function drawBones(ctx: CanvasRenderingContext2D, l: Layer, f: Format, path: Path2D, sk: { lines: Array<Array<[number, number]>>; flesh?: number[] }) {
  const bones = sk.lines;
  const b = layerBox(l, f);
  const m = Math.min(f.width, f.height);
  const ink = '#7a5cff';
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([m * 0.008, m * 0.006]);
  ctx.lineWidth = m * 0.0025;
  ctx.strokeStyle = 'rgba(122,92,255,0.55)';
  ctx.stroke(path);
  ctx.setLineDash([]);
  if (l.rot) {
    ctx.translate(b.cx, b.cy);
    ctx.rotate(l.rot);
    ctx.translate(-b.cx, -b.cy);
  }
  const X = (u: number) => b.cx - b.w / 2 + u * b.w;
  const Y = (v: number) => b.cy - b.h / 2 + v * b.h;
  // la chair de chaque os (le gras), en transparence : la peau et les objets attachés choisissent leur os d'après elle
  if (sk.flesh) {
    ctx.strokeStyle = 'rgba(122,92,255,0.16)';
    bones.forEach((line, i) => {
      const r = sk.flesh![i] ?? 0;
      if (r <= 0) return;
      ctx.lineWidth = 2 * r * b.h;
      ctx.beginPath();
      line.forEach(([u, v], k) => (k ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
      ctx.stroke();
    });
  }
  for (const [w, c] of [
    [m * 0.011, 'rgba(255,255,255,0.9)'],
    [m * 0.006, ink],
  ] as const) {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    for (const line of bones) {
      ctx.beginPath();
      line.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
      ctx.stroke();
    }
  }
  for (const line of bones)
    for (const [u, v] of line) {
      ctx.beginPath();
      ctx.arc(X(u), Y(v), m * 0.009, 0, 2 * Math.PI);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = m * 0.004;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
  ctx.restore();
}

type Box = { x0: number; y0: number; x1: number; y1: number };
/** Boîte de la découpe sur la page, bord ajouté et ondulation du rognage compris (large). */
function boxOf(l: Layer, f: Format, minSide: number): Box {
  return grow(pageBounds(l, f), 2 * borderOut(l, f) + 0.03 * minSide);
}
const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });
/** Partie commune de deux boîtes, ou null si elles ne se touchent pas. */
function meet(a: Box, b: Box): Box | null {
  const r = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return r.x0 < r.x1 && r.y0 < r.y1 ? r : null;
}

/** Numéro court d'une découpe : les clés de cache restent petites même pour un texte modelé. */
const cutIds = new Map<string, number>();
export function cutId(l: Layer): number {
  const d = cutOf(l);
  let n = cutIds.get(d);
  if (n === undefined) {
    if (cutIds.size > 2000) cutIds.clear();
    cutIds.set(d, (n = cutIds.size + 1));
  }
  return n;
}

/**
 * Bord mis en image : calculé une fois (contour épais, timbre, explosion…) puis recollé.
 * Déplacer l'objet ne le recalcule pas ; l'ombre portée reprend la même image.
 */
const borderCache = new Map<string, { key: string; c: HTMLCanvasElement; dx: number; dy: number; w: number; h: number }>();
const borderSeen = new Map<string, { key: string; t: number }>();
function borderSprite(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, path: Path2D) {
  const bd = l.border!;
  const minSide = Math.min(f.width, f.height);
  const bb = pageBounds(l, f);
  if (!isFinite(bb.x0)) return;
  const pad = bd.width * minSide * 7 + minSide * 0.01;
  const bw = bb.x1 - bb.x0 + 2 * pad;
  const bh = bb.y1 - bb.y0 + 2 * pad;
  // résolution au quart d'octave au-dessus : pendant un zoom, l'image ne se refait qu'en passant un palier
  const S = Math.min(quarterOctave(o.scale), 4096 / bw, 4096 / bh);
  const g = (i?: number) => (i === undefined ? '' : JSON.stringify(doc.guides[i] ?? null));
  const shape = [f.id, l.w, l.h, l.rot ?? 0, cutId(l), JSON.stringify(l.trim ?? 0), JSON.stringify(bd), g(bd.guide), g(bd.guide2 ?? 1)].join('|');
  const key = `${Math.round(S * 100)}|${shape}`;
  let hit = borderCache.get(l.id);
  // la découpe change à chaque image (texte modelé, tapé) : on dessine directement, sans mettre en image
  const seen = borderSeen.get(l.id);
  const now = performance.now();
  if (seen?.key !== shape) borderSeen.set(l.id, { key: shape, t: now });
  // image faite seulement quand la découpe n'a pas bougé depuis un instant (un zoom seul la refait tout de suite)
  if (hit?.key !== key && (seen?.key !== shape || now - seen.t < 200)) {
    ctx.save();
    const outside = new Path2D();
    outside.rect(bb.x0 - pad, bb.y0 - pad, bw, bh);
    outside.addPath(path);
    ctx.clip(outside, 'evenodd');
    drawBorder(ctx, l, doc, f, path);
    ctx.restore();
    return;
  }
  if (!hit || hit.key !== key) {
    const c = hit?.c ?? document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(bw * S));
    c.height = Math.max(1, Math.ceil(bh * S));
    const gx = c.getContext('2d')!;
    gx.setTransform(S, 0, 0, S, -(bb.x0 - pad) * S, -(bb.y0 - pad) * S);
    const outside = new Path2D();
    outside.rect(bb.x0 - pad, bb.y0 - pad, bw, bh);
    outside.addPath(path);
    gx.clip(outside, 'evenodd');
    drawBorder(gx, l, doc, f, path);
    hit = { key, c, dx: bb.x0 - pad, dy: bb.y0 - pad, w: c.width / S, h: c.height / S };
    if (borderCache.size > 64) borderCache.clear();
    borderCache.set(l.id, hit);
  }
  // l'image a été faite ailleurs sur la page : elle suit l'objet
  const ox = bb.x0 - pad;
  const oy = bb.y0 - pad;
  ctx.drawImage(hit.c, ox, oy, hit.w, hit.h);
}

/** Canevas de passage de la bande extérieure d'un double bord écarté. */
let doubleBuf: HTMLCanvasElement | undefined;
/** Bord extérieur de la découpe (débordement) : arrondi, droit (facettes) ou déchiré. */
function drawBorder(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, path: Path2D) {
  const bd = l.border;
  if (!bd || bd.width <= 0) return;
  const minSide = Math.min(f.width, f.height);
  const wd = bd.width * minSide;
  const g = doc.guides[bd.guide];
  const box = pageBounds(l, f);
  const shaped = shapedFill(ctx, g, box);
  if (shaped) ctx.strokeStyle = shaped;
  else if (g?.type === 'gradient') {
    const grad = ctx.createLinearGradient(box.x0, box.y0, box.x1, box.y1);
    blendStops(g.stops, g.blend).forEach(([p, c]) => grad.addColorStop(p, c));
    ctx.strokeStyle = grad;
  } else ctx.strokeStyle = guideColor(g);
  // le trait est centré sur la découpe : sa moitié extérieure fait la largeur voulue
  ctx.lineWidth = 2 * wd;
  ctx.lineCap = 'round';
  if (bd.style === 'round') {
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    return;
  }
  if (bd.style === 'double') {
    // deux bandes concentriques : la seconde couleur à l'extérieur, séparées d'un écart vide (on voit ce qui est dessous)
    ctx.lineJoin = 'round';
    const save = ctx.strokeStyle;
    const gap = Math.max(0, bd.gap ?? 0) * wd;
    const outer = guideStyle(ctx, doc.guides[bd.guide2 ?? 1], box);
    if (gap < 1e-9) {
      ctx.strokeStyle = outer;
      ctx.lineWidth = 4 * wd;
      ctx.stroke(path);
    } else {
      // la bande extérieure à part, creusée de l'écart, puis posée : rien n'est effacé dessous
      const c = (doubleBuf ??= document.createElement('canvas'));
      c.width = ctx.canvas.width;
      c.height = ctx.canvas.height;
      const bx = c.getContext('2d')!;
      bx.setTransform(ctx.getTransform());
      bx.lineJoin = 'round';
      bx.lineCap = 'round';
      bx.strokeStyle = outer;
      bx.lineWidth = 2 * (2 * wd + gap);
      bx.stroke(path);
      bx.globalCompositeOperation = 'destination-out';
      bx.lineWidth = 2 * (wd + gap);
      bx.stroke(path);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(c, 0, 0);
      ctx.restore();
      c.width = c.height = 0;
    }
    ctx.strokeStyle = save;
    ctx.lineWidth = 2 * wd;
    ctx.stroke(path);
    return;
  }
  const rings = maskRings(l, f);
  if (bd.style === 'stamp' || bd.style === 'burst') {
    const z = new Path2D();
    let seed = 3;
    for (const ch of seedId(l.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = rng(seed);
    for (const r of rings) {
      if (bd.style === 'stamp') continue;
      // explosion : des pointes de longueur et d'écart irréguliers, comme une onomatopée de BD
      const pts = resampleArc(r, Math.max(wd * 0.5, minSide * 0.002));
      if (pts.length < 8) continue;
      const raw = outwardNormals(r, pts);
      const n = pts.length;
      // normales lissées sur un large voisinage : les pointes voisines restent presque parallèles
      // et ne se croisent pas dans les creux de la forme
      const K = 5;
      const nr = raw.map((_, i) => {
        let x = 0;
        let y = 0;
        for (let d = -K; d <= K; d++) {
          const q = raw[(i + d + n) % n]!;
          const w = 1 - Math.abs(d) / (K + 1);
          x += q.x * w;
          y += q.y * w;
        }
        const l = Math.hypot(x, y) || 1;
        return { x: x / l, y: y / l };
      });
      // creux tenus à distance de l'objet, pointes larges posées entre deux creux
      const valley = wd * 0.9;
      const at = (i: number, k: number) => ({ x: pts[i % n]!.x + nr[i % n]!.x * k, y: pts[i % n]!.y + nr[i % n]!.y * k });
      let i = 0;
      while (i < n) {
        const gap = Math.min(n - i, 3 + Math.floor(rnd() * 4));
        if (gap < 2) break;
        const A = at(i, valley);
        const B = at(i + gap, valley);
        const t = i + Math.round(gap * (0.4 + rnd() * 0.2));
        const tip = at(t, wd * (2 + rnd() * 1.8 + rnd() ** 3 * 2.5));
        const cross = (B.x - A.x) * (tip.y - A.y) - (B.y - A.y) * (tip.x - A.x);
        const [p1, p2] = cross > 0 ? [A, B] : [B, A];
        z.moveTo(p1.x, p1.y);
        z.lineTo(p2.x, p2.y);
        z.lineTo(tip.x, tip.y);
        z.closePath();
        i += gap;
      }
    }
    if (bd.style === 'stamp') {
      // timbre : une bande pleine, mordue de demi-cercles réguliers sur son bord extérieur.
      // Rendue à part pour que les morsures n'effacent que la bande.
      const c = (stampBuffer ??= document.createElement('canvas'));
      c.width = ctx.canvas.width;
      c.height = ctx.canvas.height;
      const sx = c.getContext('2d')!;
      sx.setTransform(ctx.getTransform());
      sx.strokeStyle = ctx.strokeStyle;
      sx.lineJoin = 'round';
      sx.lineWidth = 2 * wd;
      sx.stroke(path);
      sx.globalCompositeOperation = 'destination-out';
      const period = Math.max(wd * 1.1, minSide * 0.004);
      const bites = new Path2D();
      for (const r of rings) {
        const pts = resampleArc(r, period);
        if (pts.length < 4) continue;
        const nr = outwardNormals(r, pts);
        pts.forEach((q, i) => {
          const x = q.x + nr[i]!.x * wd * 1.02;
          const y = q.y + nr[i]!.y * wd * 1.02;
          bites.moveTo(x + period * 0.3, y);
          bites.arc(x, y, period * 0.3, 0, Math.PI * 2);
        });
      }
      sx.fill(bites);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(c, 0, 0);
      ctx.restore();
      return;
    }
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill(z, 'nonzero');

    // la bande pleine jusqu'aux creux : pas de jour entre l'objet et ses pointes
    ctx.lineWidth = wd * 1.9;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    return;
  }
  const p2 = new Path2D();
  if (bd.style === 'straight') {
    ctx.lineJoin = 'miter';
    for (const r of rings) {
      const s = simplifyRing(r, Math.max(wd * 0.9, minSide * 0.004));
      s.forEach((q, i) => (i ? p2.lineTo(q.x, q.y) : p2.moveTo(q.x, q.y)));
      p2.closePath();
    }
  } else {
    // déchiré : un liseré dont le bord extérieur suit un bruit irrégulier
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.2 * wd;
    let seed = 0;
    for (const ch of seedId(l.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = rng(seed);
    for (const r of rings) {
      const step = Math.max(wd * 0.45, minSide * 0.002);
      const pts = resample(r, step);
      if (pts.length < 3) continue;
      // sens de la normale intérieure
      const a0 = pts[0]!;
      const c0 = pts[1]!;
      const t = Math.hypot(c0.x - a0.x, c0.y - a0.y) || 1;
      const probe = { x: (a0.x + c0.x) / 2 - ((c0.y - a0.y) / t) * step * 0.2, y: (a0.y + c0.y) / 2 + ((c0.x - a0.x) / t) * step * 0.2 };
      // vers l'extérieur
      const sign = insideRing(r, probe.x, probe.y) ? -1 : 1;
      let slow = rnd();
      pts.forEach((q, i) => {
        const a = pts[(i - 1 + pts.length) % pts.length]!;
        const c = pts[(i + 1) % pts.length]!;
        const nl = Math.hypot(c.x - a.x, c.y - a.y) || 1;
        const nx = (-(c.y - a.y) / nl) * sign;
        const ny = ((c.x - a.x) / nl) * sign;
        slow += (rnd() - slow) * 0.25;
        const k = (0.15 + 0.55 * slow + 0.2 * rnd()) * wd;
        const x = q.x + nx * k;
        const y = q.y + ny * k;
        if (i) p2.lineTo(x, y);
        else p2.moveTo(x, y);
      });
      p2.closePath();
    }
    // le papier entre la découpe et la déchirure
    ctx.save();
    ctx.lineWidth = 0.6 * wd;
    ctx.stroke(path);
    ctx.restore();
  }
  ctx.stroke(p2);
}

function insideRing(pts: Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

function resample(r: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(d / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/** Damier de transparence sous la page. */
export function drawChecker(ctx: CanvasRenderingContext2D, f: Format) {
  const s = Math.min(f.width, f.height) / 24;
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, f.width, f.height);
  ctx.fillStyle = '#ececec';
  for (let y = 0; y < f.height; y += s) for (let x = ((y / s) % 2) * s; x < f.width; x += 2 * s) ctx.fillRect(x, y, Math.min(s, f.width - x), Math.min(s, f.height - y));
  ctx.restore();
}

/**
 * Au changement de format, les couches dont la découpe touche des bords de
 * la page y restent : deux bords opposés aimantés gardent le remplissage
 * (mise à l'échelle sans déformation), un seul bord garde son appui.
 */
export function holdPins(doc: Doc, f: Format, links?: LinkShapes): Doc {
  const held: Doc = {
    ...doc,
    layers: doc.layers.map((l) => {
      const p = l.pins;
      if (!p || l.kind === 'surface' || !(p.left || p.right || p.top || p.bottom)) return l;
      // lignes tenues dans le nouveau format : bord de page ou ligne de marge
      const L = pinLine(f, 'left', p.left);
      const R = pinLine(f, 'right', p.right);
      const T = pinLine(f, 'top', p.top);
      const B = pinLine(f, 'bottom', p.bottom);
      let bb = pageBounds(l, f);
      const kx = p.left && p.right ? (R - L) / (bb.x1 - bb.x0) : 0;
      const ky = p.top && p.bottom ? (B - T) / (bb.y1 - bb.y0) : 0;
      const k = Math.max(kx, ky) || 1;
      let n: Layer = k !== 1 ? { ...l, w: l.w * k, h: l.h * k } : l;
      bb = pageBounds(n, f);
      const sx = p.left && p.right ? (L + R - bb.x1 - bb.x0) / 2 : p.left ? L - bb.x0 : p.right ? R - bb.x1 : 0;
      const sy = p.top && p.bottom ? (T + B - bb.y1 - bb.y0) / 2 : p.top ? T - bb.y0 : p.bottom ? B - bb.y1 : 0;
      n = { ...n, dx: n.dx + sx / f.width, dy: n.dy + sy / f.height };
      return n;
    }),
  };
  return links ? keepLinks(held, f, links) : held;
}

/** Bords de la découpe posés sur un bord de page, sur la marge ou sur la zone d'intérêt (à `tol` près, unités du format). */
export function pinsOf(l: Layer, f: Format, tol: number): Layer['pins'] {
  const bb = pageBounds(l, f);
  const e = edgeLines(f);
  const at = (side: 'left' | 'right' | 'top' | 'bottom', v: number): Pin | undefined =>
    Math.abs(v - e.page[side]) < tol
      ? e.margin
        ? true
        : 'margin'
      : e.margin && Math.abs(v - e.margin[side]) < tol
        ? 'margin'
        : e.zone && Math.abs(v - e.zone[side]) < tol
          ? 'zone'
          : undefined;
  const pins = { left: at('left', bb.x0), right: at('right', bb.x1), top: at('top', bb.y0), bottom: at('bottom', bb.y1) };
  return pins.left || pins.right || pins.top || pins.bottom ? pins : undefined;
}

/** Matière de la couche (photo avec son style, ou aplat du guide) et sa peinture, dans sa boîte. */
function drawMaterial(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions) {
  const b = layerBox(l, f);
  const x0 = b.cx - b.w / 2;
  const y0 = b.cy - b.h / 2;
  // matière
  if (l.kind === 'photo' && l.src) {
    const im = imageFor(l.src, o.onImage);
    if (im) {
      const k = Math.max(b.w / im.naturalWidth, b.h / im.naturalHeight);
      const w = im.naturalWidth * k;
      const h = im.naturalHeight * k;
      const look = l.look && lookOf(l.look.style);
      const m = look ? Math.max(0, Math.min(1, l.look!.mix)) : 0;
      if (m < 1) ctx.drawImage(im, b.cx - w / 2, b.cy - h / 2, w, h);
      if (look && m > 0) {
        const t = applyLook(
          im,
          l.src.length + l.src.slice(-40),
          look,
          lookGuides(look, l.look).map((i) => doc.guides[i]),
        );
        ctx.save();
        ctx.globalAlpha *= m;
        ctx.drawImage(t, b.cx - w / 2, b.cy - h / 2, w, h);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#ccc';
      ctx.fillRect(x0, y0, b.w, b.h);
    }
  } else if (!l.front) {
    const g = doc.guides[l.guide];
    // forme modelée : le dégradé ou l'image posés sur la forme d'origine suivent la matière tirée
    const mm = l.molded && g && g.type !== 'color' ? moldMesh(l) : null;
    if (mm && !surfaceWarp(l)) drawMoldedFill(ctx, l, g!, mm, x0, y0, b.w, b.h);
    else {
      const shaped = shapedFill(ctx, g, { x0, y0, x1: x0 + b.w, y1: y0 + b.h }, l.grad);
      if (shaped) ctx.fillStyle = shaped;
      else if (g?.type === 'gradient') {
        const grad = ctx.createLinearGradient(x0, y0, x0, y0 + b.h);
        blendStops(g.stops, g.blend).forEach(([p, c]) => grad.addColorStop(p, c));
        ctx.fillStyle = grad;
      } else ctx.fillStyle = guideColor(g);
      // lettres animées (chute, décrochage), forme animée sur place (goutte en flaque) : elles sortent de la boîte, la teinte les suit partout où la page les montre
      // (un carré autour de l'objet qui couvre toute la page, même tourné ; la découpe limite le remplissage)
      if (l.anim && (l.text || generatorOf(l.anim)?.on || generatorOf(l.anim)?.spill?.(l.anim))) {
        const R = 2 * (f.width + f.height + b.w + b.h);
        ctx.fillRect(b.cx - R, b.cy - R, 2 * R, 2 * R);
      } else ctx.fillRect(x0, y0, b.w, b.h);
    }
  }
  // peinture
  const paint = paintFor(l, doc, f, o.paintAt ?? o.scale, o.progressive ? { redraw: o.onImage, ms: 6 } : undefined);
  if (paint) ctx.drawImage(paint, x0, y0, b.w, b.h);
}

// la teinte d'une forme modelée, rendue à plat sur sa boîte d'origine avant d'être posée sur sa grille
const MOLD_MAX = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 1024 : 1536;
/**
 * Teinte (dégradé, image) d'une forme modelée : posée sur la boîte d'origine, emmenée par la grille du modelage (Layer.molded.mesh).
 * Dessous, hors de la grille, la teinte posée sur la boîte actuelle couvre ce que la grille, plus grossière que le contour, laisserait à nu.
 */
function drawMoldedFill(ctx: CanvasRenderingContext2D, l: Layer, g: Guide, mesh: Mesh, x0: number, y0: number, bw: number, bh: number) {
  const fr = l.molded!.frame;
  const [W, H] = [fr[2] - fr[0] || 1, fr[3] - fr[1] || 1];
  // la boîte d'origine, dans le repère courant
  const [pw, ph] = [bw / W, bh / H];
  const [px0, py0] = [x0 - fr[0] * pw, y0 - fr[1] * ph];
  const paint = (c: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number) => {
    const shaped = shapedFill(c, g, { x0: X, y0: Y, x1: X + w, y1: Y + h }, l.grad);
    if (shaped) c.fillStyle = shaped;
    else if (g.type === 'gradient') {
      const grad = c.createLinearGradient(X, Y, X, Y + h);
      blendStops(g.stops, g.blend).forEach(([p, col]) => grad.addColorStop(p, col));
      c.fillStyle = grad;
    } else c.fillStyle = guideColor(g);
  };
  // dessous, seulement hors de la grille déformée : une image transparente ne montre pas sa copie non déformée
  const n = mesh.us.length;
  const ring: number[] = [];
  const add = (i: number, j: number) => ring.push(px0 + mesh.P[(j * n + i) * 2]! * pw, py0 + mesh.P[(j * n + i) * 2 + 1]! * ph);
  for (let i = 0; i < n; i++) add(i, 0);
  for (let j = 1; j < mesh.vs.length; j++) add(n - 1, j);
  for (let i = n - 2; i >= 0; i--) add(i, mesh.vs.length - 1);
  for (let j = mesh.vs.length - 2; j > 0; j--) add(0, j);
  const out = new Path2D();
  out.rect(x0, y0, bw, bh);
  out.moveTo(ring[0]!, ring[1]!);
  for (let k = 2; k < ring.length; k += 2) out.lineTo(ring[k]!, ring[k + 1]!);
  out.closePath();
  ctx.save();
  ctx.clip(out, 'evenodd');
  paint(ctx, x0, y0, bw, bh);
  ctx.fillRect(x0, y0, bw, bh);
  ctx.restore();
  const T = ctx.getTransform();
  const px = Math.hypot(T.a, T.b);
  const k = Math.min(quarterOctave(px), MOLD_MAX / Math.max(pw, ph));
  const iw = Math.max(1, Math.ceil(pw * k));
  const ih = Math.max(1, Math.ceil(ph * k));
  // la teinte à plat ne dépend que de la couleur, de sa place et de la taille : gardée d'une image à l'autre
  const key = JSON.stringify([iw, ih, refOf(g), refOf(l.grad), fillEpoch()]);
  drawFlatOnMesh(ctx, `${l.id}|mold`, key, iw, ih, (bx) => {
    paint(bx, 0, 0, iw, ih);
    bx.fillRect(0, 0, iw, ih);
    return true;
  }, mesh, px0, py0, pw, ph);
}

/**
 * Matière et peinture de la couche (effets de matière compris), son encre fraîche et son relief, dans sa boîte.
 * Rend `false` quand la surface n'est pas encore entière (image en route, peinture faite par morceaux, encre fraîche) : elle ne se garde pas.
 */
function drawSurface(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions): boolean {
  const b = layerBox(l, f);
  const x0 = b.cx - b.w / 2;
  const y0 = b.cy - b.h / 2;
  // matière et peinture, passées par les effets de matière s'il y en a
  // aperçu rapide : la matière et la peinture seules, sans les effets de matière
  const buf = !drafting.has(l.id) && hasPixelFx(pixelFx(l)) ? fxBuffer(l, doc, f, o) : null;
  if (buf instanceof HTMLCanvasElement) ctx.drawImage(buf, x0, y0, b.w, b.h);
  // effets pas encore prêts : la peinture se montre à mesure, sans eux
  else drawMaterial(ctx, l, doc, f, typeof buf === 'number' ? { ...o, paintAt: buf } : o);
  const wet = o.wet?.id === l.id && !o.wet.win;
  if (wet) ctx.drawImage(o.wet!.canvas, x0, y0, b.w, b.h);
  if (l.bump) drawBump(ctx, l, doc, f, b, x0, y0);
  return (
    typeof buf !== 'number' &&
    // couleur de la palette réglée en direct : peinture et effets montrés tels qu'avant, à refaire au lâcher
    !held &&
    !wet &&
    o.burning?.id !== l.id &&
    !(l.kind === 'photo' && l.src && !imageFor(l.src, o.onImage)) &&
    (!o.progressive || paintReady(l, doc, f, o.paintAt ?? o.scale))
  );
}

// identité des réglages d'une couche (objets remplacés à chaque changement) : la clé d'une surface gardée
const refIds = new WeakMap<object, number>();
let refNext = 0;
const refOf = (x: unknown) => {
  if (x === null || typeof x !== 'object') return x ?? null;
  let n = refIds.get(x);
  if (n === undefined) refIds.set(x, (n = ++refNext));
  return `#${n}`;
};
/**
 * Ce dont dépend la surface au repos d'une couche, rendue à plat sur iw × ih pixels : tant que cette clé ne change pas,
 * la surface gardée (warp-gl.ts) sert telle quelle d'une image à l'autre. La lumière compte par paliers (8°), comme les effets de matière.
 */
function flatKey(l: Layer, doc: Doc, f: Format, iw: number, ih: number): string {
  const b = layerBox(l, f);
  const li = lightAt(doc, f, b.cx, b.cy);
  return JSON.stringify([
    iw,
    ih,
    b.w,
    b.h,
    l.kind,
    l.guide,
    refOf(doc.guides),
    refOf(l.grad),
    l.src?.length ?? 0,
    l.src?.slice(-40) ?? '',
    refOf(l.look),
    refOf(l.material),
    refOf(l.fx),
    refOf(l.strokes),
    l.strokes.length,
    refOf(l.bump),
    refOf(l.text),
    refOf(l.molded),
    l.anim && (l.text || generatorOf(l.anim)?.on || generatorOf(l.anim)?.spill?.(l.anim)) ? 1 : 0,
    textEpoch(),
    fillEpoch(),
    l.rot ?? 0,
    Math.round(li.deg / 8),
    l.bump ? Math.round(li.k * 20) : 0,
    // le relief prend la teinte de la lampe
    l.bump ? lampOf(doc).color : '',
  ]);
}

// à la résolution de l'écran, sans dépasser le budget d'une tablette
const WARP_MAX = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 1536 : 2304;
/**
 * Surface d'une forme qui se plie : rendue à plat sur la forme au repos, gardée tant qu'elle ne change pas,
 * puis posée sur le maillage (par la carte graphique quand elle est là, voir warp-gl.ts).
 */
function drawWarpedSurface(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, wp: Warp) {
  const b = layerBox(l, f);
  const x0 = b.cx - b.w / 2;
  const y0 = b.cy - b.h / 2;
  const T = ctx.getTransform();
  const px = Math.hypot(T.a, T.b);
  // au quart d'octave au-dessus : un zoom ne refait la surface qu'en passant un palier
  const k = Math.min(quarterOctave(px), WARP_MAX / Math.max(b.w, b.h));
  const iw = Math.max(1, Math.ceil(b.w * k));
  const ih = Math.max(1, Math.ceil(b.h * k));
  const key = o.wet?.id === l.id || o.burning?.id === l.id ? null : flatKey(l, doc, f, iw, ih);
  const flat = (bx: CanvasRenderingContext2D) => {
    bx.beginPath();
    bx.rect(0, 0, iw, ih);
    bx.clip();
    bx.setTransform(iw / b.w, 0, 0, ih / b.h, (-x0 * iw) / b.w, (-y0 * ih) / b.h);
    return drawSurface(bx, l, doc, f, o);
  };
  // personnage détouré : en pièces rigides, comme une marionnette ; sinon la surface suit le maillage
  if (wp.pieces) drawFlatPieces(ctx, l.id, key, iw, ih, flat, wp.pieces, x0, y0, b.w, b.h);
  else drawFlatOnMesh(ctx, l.id, key, iw, ih, flat, meshOf(wp), x0, y0, b.w, b.h);
}

/** Traitements de la couche : filtre dessin de la photo, puis la matière, puis les effets. */
function pixelFx(l: Layer): Fx[] {
  return [...(l.kind === 'photo' && l.look?.draw ? [l.look.draw] : []), ...fxOn([l.material]), ...fxOn(l.fx)];
}

const fxBuffers = new Map<string, { key: string; canvas: HTMLCanvasElement; k: number }>();

/** Matière passée par les effets de matière, mise en cache (au plus 1000 px de côté). */
/**
 * Rendu de l'écran : un zoom arrière garde le tampon plus fin déjà fait, un zoom avant garde l'ancien
 * le temps que la peinture se refasse par morceaux à la nouvelle taille. Sinon (export, vignette),
 * tout se fait d'un coup. Renvoie la résolution de la peinture quand rien n'est encore prêt à montrer.
 */
function fxBuffer(l: Layer, doc: Doc, f: Format, o: DrawOptions): HTMLCanvasElement | number | null {
  const b = layerBox(l, f);
  const k = Math.min(quarterOctave(o.scale), 1000 / Math.max(b.w, b.h));
  const pw = Math.max(1, Math.round(b.w * k));
  const ph = Math.max(1, Math.round(b.h * k));
  const im = l.kind === 'photo' && l.src ? imageFor(l.src, o.onImage) : null;
  if (l.kind === 'photo' && !im) return null;
  const key = JSON.stringify([
    b.w,
    b.h,
    l.molded?.frame,
    l.molded?.mesh ? moldMesh(l)?.key : 0,
    cutId(l),
    l.kind,
    l.text,
    textEpoch(),
    l.guide,
    l.grad,
    fillEpoch(),
    l.src?.length,
    l.src?.slice(-40),
    l.look,
    l.material,
    l.fx,
    l.strokes.length,
    l.rot ?? 0,
    Math.round(lightAt(doc, f, layerBox(l, f).cx, layerBox(l, f).cy).deg / 8),
    doc.guides,
  ]);
  const hit = fxBuffers.get(l.id);
  if (hit?.key === key && (o.progressive ? hit.k >= k * 0.999 : Math.abs(hit.k - k) <= k * 0.001)) return hit.canvas;
  if (held && hit) return hit.canvas;
  if (o.progressive && !paintReady(l, doc, f, k)) {
    // la peinture se fait par morceaux ; le tampon sera calculé une fois qu'elle sera entière
    // (elle peut aussi finir tout de suite : un trait ajouté, quelques traits courts)
    paintFor(l, doc, f, k, { redraw: o.onImage, ms: 6 });
    if (!paintReady(l, doc, f, k)) return hit?.canvas ?? k;
  }
  const c = hit?.canvas ?? document.createElement('canvas');
  c.width = pw;
  c.height = ph;
  const bx = c.getContext('2d', { willReadFrequently: true })!;
  bx.setTransform(k, 0, 0, k, -(b.cx - b.w / 2) * k, -(b.cy - b.h / 2) * k);
  // mis en cache : la peinture doit y être entière, jamais par morceaux
  drawMaterial(bx, l, doc, f, { ...o, progressive: false, paintAt: k });
  bx.setTransform(1, 0, 0, 1, 0, 0);
  const img = bx.getImageData(0, 0, pw, ph);
  // la lumière, ramenée dans le repère de la couche (qui peut tourner)
  const a = (Math.round(lightAt(doc, f, b.cx, b.cy).deg / 8) * 8 * Math.PI) / 180 - (l.rot ?? 0);
  applyPixelFx(img, pixelFx(l), doc.guides, Math.min(f.width, f.height) * k, Math.sin(a), -Math.cos(a));
  bx.putImageData(img, 0, 0);
  if (fxBuffers.size > 60) fxBuffers.clear();
  fxBuffers.set(l.id, { key, canvas: c, k });
  return c;
}

function guideStyle(ctx: CanvasRenderingContext2D, g: Guide | undefined, box: { x0: number; y0: number; x1: number; y1: number }) {
  const shaped = shapedFill(ctx, g, box);
  if (shaped) return shaped;
  if (g?.type === 'gradient') {
    const grad = ctx.createLinearGradient(box.x0, box.y0, box.x1, box.y1);
    blendStops(g.stops, g.blend).forEach(([p, c]) => grad.addColorStop(p, c));
    return grad;
  }
  return guideColor(g);
}

/** Décalage du canevas (en pixels) d'un vecteur du format : les ombres ne suivent pas la transformation. */
function deviceOffset(dx: number, dy: number, o: DrawOptions) {
  const cr = Math.cos(o.rot ?? 0);
  const sr = Math.sin(o.rot ?? 0);
  return { x: (dx * cr - dy * sr) * o.scale, y: (dx * sr + dy * cr) * o.scale };
}

const fxList = (l: Layer, id: FxId) => fxOn(l.fx).filter((x) => x.id === id);

/** Dans la découpe : ombre intérieure (côté lumière) et reflet brillant. */
function drawFxInside(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, path: Path2D) {
  const minSide = Math.min(f.width, f.height);
  const lb = layerBox(l, f);
  const { lx, ly } = lightAt(doc, f, lb.cx, lb.cy);
  if ((l.inner ?? 0) > 0.001) {
    const e = { amount: l.inner! };
    // on remplit tout sauf l'objet : seule l'ombre de ce cadre tombe dans la découpe
    const outside = new Path2D();
    outside.rect(-f.width, -f.height, 3 * f.width, 3 * f.height);
    outside.addPath(path);
    const d = (0.004 + e.amount * 0.03) * minSide;
    const off = deviceOffset(-lx * d, -ly * d, o);
    ctx.save();
    ctx.shadowColor = `rgba(16, 12, 28, ${0.5 + 0.4 * e.amount})`;
    ctx.shadowBlur = d * 1.6 * o.scale;
    ctx.shadowOffsetX = off.x;
    ctx.shadowOffsetY = off.y;
    ctx.fillStyle = '#000';
    ctx.fill(outside, 'evenodd');
    ctx.restore();
  }
  for (const e of fxList(l, 'gloss')) {
    const box = pageBounds(l, f);
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    const r = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2;
    const k = e.amount;
    // vernis : lumière forte côté lampe, puis un éclat net en diagonale
    const g = ctx.createLinearGradient(cx + lx * r, cy + ly * r, cx - lx * r, cy - ly * r);
    g.addColorStop(0, `rgba(255,255,255,${0.55 * k})`);
    g.addColorStop(0.3, `rgba(255,255,255,${0.12 * k})`);
    g.addColorStop(0.42, `rgba(255,255,255,${0.5 * k})`);
    g.addColorStop(0.47, `rgba(255,255,255,${0.04 * k})`);
    g.addColorStop(0.75, 'rgba(255,255,255,0)');
    g.addColorStop(1, `rgba(0,0,0,${0.18 * k})`);
    ctx.fillStyle = g;
    ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }
}

let stampBuffer: HTMLCanvasElement | null = null;

/** Points pris à intervalle régulier le long du contour (longueur d'arc). */
function resampleArc(r: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  let carry = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    let t = carry;
    while (t < d) {
      out.push({ x: a.x + ((b.x - a.x) * t) / d, y: a.y + ((b.y - a.y) * t) / d });
      t += step;
    }
    carry = t - d;
  }
  return out;
}

/** Normales vers l'extérieur de la découpe, pour des points pris le long d'un contour. */
function outwardNormals(ring: Pt[], pts: Pt[]): Pt[] {
  const n = pts.length;
  const a0 = pts[0]!;
  const c0 = pts[1 % n]!;
  const t = Math.hypot(c0.x - a0.x, c0.y - a0.y) || 1;
  const e = t * 0.2;
  const probe = { x: (a0.x + c0.x) / 2 - ((c0.y - a0.y) / t) * e, y: (a0.y + c0.y) / 2 + ((c0.x - a0.x) / t) * e };
  const sign = insideRing(ring, probe.x, probe.y) ? -1 : 1;
  return pts.map((_, i) => {
    const a = pts[(i - 1 + n) % n]!;
    const c = pts[(i + 1) % n]!;
    const nl = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    return { x: (-(c.y - a.y) / nl) * sign, y: ((c.x - a.x) / nl) * sign };
  });
}

/** Lueurs posées derrière l'objet (aucune : toutes passent devant l'image, sur son bord). */
const GLOW_BEHIND = new Set<string>();

/**
 * Lueur autour de la découpe, à une distance du bord et sur une largeur
 * réglables : néon, laser, électricité, particules, fumée, halo, énergie.
 */
/**
 * Lueurs mises en cache : leurs flammes, faisceaux et flous coûtent cher, on les peint une fois
 * dans une image à part, recalculée seulement quand la forme, la lueur, la couleur ou le zoom changent.
 * Déplacer l'objet ne la recalcule pas : l'image suit sa boîte.
 */
const glowCache = new Map<string, { c: HTMLCanvasElement; back?: HTMLCanvasElement; x: number; y: number; w: number; h: number }>();
function drawGlow(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, behind: boolean) {
  const gl = l.glow;
  if (!gl || GLOW_BEHIND.has(gl.style) !== behind) return;
  const minSide = Math.min(f.width, f.height);
  const bb = pageBounds(l, f);
  if (!isFinite(bb.x0)) return;
  const dist = gl.distance * 0.08 * minSide + (l.border ? l.border.width * minSide * borderBands(l.border) : 0);
  const w = (0.002 + gl.width * gl.width * 0.05) * minSide;
  const pad = Math.abs(dist) + w * 18 + minSide * 0.06;
  const bw = bb.x1 - bb.x0 + 2 * pad;
  const bh = bb.y1 - bb.y0 + 2 * pad;
  const S = Math.min(quarterOctave(o.scale), 4096 / bw, 4096 / bh);
  const key = JSON.stringify([l.id, behind, f.id, Math.round(S * 100), l.w, l.h, l.rot, cutId(l), l.trim, l.border?.width, l.border?.style, gl, doc.guides[gl.guide], l.grad]);
  let hit = glowCache.get(key);
  if (!hit) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(bw * S));
    c.height = Math.max(1, Math.ceil(bh * S));
    const gx = c.getContext('2d')!;
    gx.setTransform(S, 0, 0, S, -(bb.x0 - pad) * S, -(bb.y0 - pad) * S);
    paintGlow(gx, l, doc, f, { ...o, scale: S }, gl);
    if (!(gl.style in EDGE_ELEMENTS)) tintGlow(gx, l, doc.guides[gl.guide], f);
    hit = { c, back: gl.style === 'neon' ? neonBacking(c, w * S) : undefined, x: bb.x0 - pad, y: bb.y0 - pad, w: c.width / S, h: c.height / S };
    // une seule image par lueur et par passe : on oublie l'ancienne
    for (const k of glowCache.keys()) if (k.startsWith(JSON.stringify([l.id, behind]).slice(0, -1) + ',')) glowCache.delete(k);
    glowCache.set(key, hit);
    if (glowCache.size > 64) glowCache.delete(glowCache.keys().next().value!);
  }
  if (hit.back) {
    // néon : le fond s'assombrit d'abord sous la lueur, de sa propre couleur (Produit) : sur un fond vif (le rouge d'une
    // affiche), la lueur ne s'y noie plus ; sur un fond sombre, rien ne change ; sur un fond clair, un voile de sa teinte
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(hit.back, bb.x0 - pad, bb.y0 - pad, hit.w, hit.h);
    ctx.restore();
  }
  ctx.drawImage(hit.c, bb.x0 - pad, bb.y0 - pad, hit.w, hit.h);
  if (hit.back) {
    // et la lumière s'ajoute (Lumière) : sur un fond sombre, la lueur ressort au lieu de s'y éteindre
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.45;
    ctx.drawImage(hit.c, bb.x0 - pad, bb.y0 - pad, hit.w, hit.h);
    ctx.restore();
  }
}

/**
 * Ombre d'un néon : sa lueur à demi-résolution, élargie et floutée, plus sombre et plus saturée (posée en Produit).
 * Le cœur blanc du tube y devient la teinte du néon : le fond s'assombrit aussi sous les lettres.
 */
function neonBacking(c: HTMLCanvasElement, wPx: number): HTMLCanvasElement {
  const b = document.createElement('canvas');
  b.width = Math.max(1, Math.ceil(c.width / 2));
  b.height = Math.max(1, Math.ceil(c.height / 2));
  const x = b.getContext('2d')!;
  if (typeof (x as { filter?: unknown }).filter === 'string') x.filter = `blur(${Math.max(1, wPx * 0.9)}px) saturate(1.6) brightness(0.55)`;
  x.drawImage(c, 0, 0, b.width, b.height);
  x.filter = 'none';
  // l'ombre ne monte pas au noir : elle garde le fond lisible
  x.globalCompositeOperation = 'destination-in';
  x.fillStyle = 'rgba(0,0,0,0.75)';
  x.fillRect(0, 0, b.width, b.height);
  return b;
}

/**
 * Lueur sur un guide en dégradé : elle prend, à chaque endroit, la teinte du dégradé posé sur l'objet
 * (même placement que la surface), en gardant la clarté de son rendu : les cœurs blancs restent blancs.
 */
function tintGlow(gx: CanvasRenderingContext2D, l: Layer, g: Guide | undefined, f: Format) {
  if (g?.type !== 'gradient' || g.stops.length < 2) return;
  const b = layerBox(l, f);
  const m = new DOMMatrix().translate(b.cx, b.cy).rotate(((l.rot ?? 0) * 180) / Math.PI);
  const box = { x0: -b.w / 2, y0: -b.h / 2, x1: b.w / 2, y1: b.h / 2 };
  // le dégradé doit couvrir toute la lueur : au-delà de sa marge, elle gardait sa couleur d'origine (le milieu du dégradé),
  // une bavure d'une autre teinte au bout des lettres qui débordent le plus (le D et le r d'un titre en arche)
  const T0 = gx.getTransform();
  const reach = Math.max(gx.canvas.width, gx.canvas.height) / Math.max(1e-6, Math.hypot(T0.a, T0.b));
  const pad = Math.min(4, reach / Math.max(1e-6, Math.min(b.w, b.h)));
  let paint: CanvasPattern | CanvasGradient | null = shapedFill(gx, g, box, l.grad, m, pad);
  if (!paint) {
    // comme la surface : de haut en bas dans la boîte de l'objet
    const a = m.transformPoint(new DOMPoint(0, box.y0));
    const z = m.transformPoint(new DOMPoint(0, box.y1));
    const lin = gx.createLinearGradient(a.x, a.y, z.x, z.y);
    blendStops(g.stops, g.blend).forEach(([p, c]) => lin.addColorStop(p, c));
    paint = lin;
  }
  const c = gx.canvas;
  // l'alpha d'origine, pour rendre à la lueur sa forme après la teinte
  const keep = document.createElement('canvas');
  keep.width = c.width;
  keep.height = c.height;
  keep.getContext('2d')!.drawImage(c, 0, 0);
  const T = gx.getTransform();
  gx.save();
  gx.globalCompositeOperation = 'color';
  gx.fillStyle = paint;
  gx.setTransform(1, 0, 0, 1, 0, 0);
  const inv = T.inverse();
  // on couvre tout le canevas en coordonnées de la page
  const p0 = inv.transformPoint(new DOMPoint(0, 0));
  const p1 = inv.transformPoint(new DOMPoint(c.width, c.height));
  gx.setTransform(T);
  gx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
  gx.setTransform(1, 0, 0, 1, 0, 0);
  gx.globalCompositeOperation = 'destination-in';
  gx.drawImage(keep, 0, 0);
  gx.restore();
}

function paintGlow(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, o: DrawOptions, gl: NonNullable<Layer['glow']>) {
  const minSide = Math.min(f.width, f.height);
  const dist = gl.distance * 0.08 * minSide + (l.border ? l.border.width * minSide * borderBands(l.border) : 0);
  const w = (0.002 + gl.width * gl.width * 0.05) * minSide;
  const col = guideColor(doc.guides[gl.guide], 0.5);
  const S = o.scale;
  let seed = 7;
  for (const ch of seedId(l.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = rng(seed);
  const rings = maskRings(l, f);
  const step = Math.max(minSide * 0.004, w * 0.5);
  const lines = rings
    .map((r) => {
      const pts = resample(r, step);
      return pts.length < 3 ? null : { pts, nr: outwardNormals(r, pts) };
    })
    .filter((x): x is { pts: Pt[]; nr: Pt[] } => !!x);
  const offset = (k: number) => {
    const p = new Path2D();
    for (const { pts, nr } of lines) {
      if (k >= 0) {
        pts.forEach((q, i) => (i ? p.lineTo(q.x + nr[i]!.x * k, q.y + nr[i]!.y * k) : p.moveTo(q.x + nr[i]!.x * k, q.y + nr[i]!.y * k)));
        p.closePath();
        continue;
      }
      // vers l'intérieur : les coins se croisent ; on écarte les points passés trop près du bord d'origine
      const d = -k;
      const cell = Math.max(d, step);
      const grid = new Map<string, Pt[]>();
      for (const q of pts) {
        const key = `${Math.floor(q.x / cell)},${Math.floor(q.y / cell)}`;
        (grid.get(key) ?? grid.set(key, []).get(key)!).push(q);
      }
      const keep = (x: number, y: number) => {
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get(`${gx + a},${gy + b}`) ?? []) if (Math.hypot(q.x - x, q.y - y) < d * 0.9) return false;
        return true;
      };
      let open = false;
      pts.forEach((q, i) => {
        const x = q.x + nr[i]!.x * k;
        const y = q.y + nr[i]!.y * k;
        if (!keep(x, y)) return;
        if (open) p.lineTo(x, y);
        else p.moveTo(x, y);
        open = true;
      });
      if (open) p.closePath();
    }
    return p;
  };
  const mid = dist + w / 2;
  if (gl.style in EDGE_ELEMENTS) {
    // lueur d'élément : le contour, décalé, devient le geste du moteur ; rien ne se pose sur l'objet lui-même
    const T = ctx.getTransform();
    const [W, H] = [ctx.canvas.width, ctx.canvas.height];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    lines.forEach(({ pts, nr }, i) => {
      const P = pts.map((q, k) => ({ x: (T.a * (q.x + nr[k]!.x * mid) + T.c * (q.y + nr[k]!.y * mid) + T.e) / W, y: (T.b * (q.x + nr[k]!.x * mid) + T.d * (q.y + nr[k]!.y * mid) + T.f) / H }));
      P.push(P[0]!);
      paintStroke(ctx, edgeStroke(gl.style as EdgeElementStyle, P, gl.guide, gl.width, (seed + i * 7919) >>> 0), doc.guides, { pw: W, ph: H, pxPerMin: minSide * S });
    });
    ctx.setTransform(T);
    ctx.globalCompositeOperation = 'destination-out';
    const inner = new Path2D();
    for (const r of rings) r.forEach((q, k) => (k ? inner.lineTo(q.x, q.y) : inner.moveTo(q.x, q.y)));
    ctx.fill(inner, 'evenodd');
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (gl.style) {
    case 'neon': {
      const p = offset(mid);
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      for (const b of [4, 2.2, 1]) {
        ctx.shadowBlur = w * b * S;
        ctx.lineWidth = w;
        ctx.stroke(p);
      }
      ctx.shadowBlur = w * 0.8 * S;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = w * 0.35;
      ctx.stroke(p);
      break;
    }
    case 'laser': {
      // laser : un trait fin et dur, des faisceaux droits qui filent dans le prolongement
      // des angles, et un point d'impact qui crépite
      const p = offset(mid);
      const [r0, g0, b0] = hexRGB(col).map((v) => Math.round(v * 255));
      ctx.lineJoin = 'miter';
      ctx.shadowColor = col;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.45;
      ctx.shadowBlur = w * 2 * S;
      ctx.lineWidth = w * 0.5;
      ctx.stroke(p);
      ctx.globalAlpha = 1;
      ctx.shadowBlur = w * 0.7 * S;
      ctx.lineWidth = w * 0.3;
      ctx.stroke(p);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(w * 0.11, 0.6 / S);
      ctx.stroke(p);
      const beam = (x: number, y: number, dx: number, dy: number, len: number) => {
        const g = ctx.createLinearGradient(x, y, x + dx * len, y + dy * len);
        g.addColorStop(0, `rgba(${r0},${g0},${b0},0.95)`);
        g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
        ctx.strokeStyle = g;
        ctx.lineCap = 'butt';
        ctx.shadowBlur = w * 1 * S;
        ctx.lineWidth = w * 0.28;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx * len, y + dy * len);
        ctx.stroke();
      };
      let hot: Pt | null = null;
      for (const { pts, nr } of lines) {
        const n = pts.length;
        const at = (i: number) => {
          const q = pts[((i % n) + n) % n]!;
          const m = nr[((i % n) + n) % n]!;
          return { x: q.x + m.x * mid, y: q.y + m.y * mid };
        };
        const K = 3;
        const turn = pts.map((_, i) => {
          const a0 = at(i - K),
            c = at(i),
            a1 = at(i + K);
          const t0 = Math.atan2(c.y - a0.y, c.x - a0.x);
          const t1 = Math.atan2(a1.y - c.y, a1.x - c.x);
          let d = Math.abs(t1 - t0);
          if (d > Math.PI) d = 2 * Math.PI - d;
          return d;
        });
        let corners = turn
          .map((_, i) => i)
          .filter((i) => {
            if (turn[i]! < 0.55) return false;
            for (let d = -K; d <= K; d++) {
              const u = turn[(((i + d) % n) + n) % n]!;
              if (d && (u > turn[i]! || (u === turn[i]! && d < 0))) return false;
            }
            return true;
          });
        if (!corners.length) {
          // forme douce : les quatre points extrêmes
          const ext = (f: (q: Pt) => number) => pts.reduce((bi, q, i) => (f(q) > f(pts[bi]!) ? i : bi), 0);
          corners = [ext((q) => -q.y), ext((q) => q.y), ext((q) => -q.x), ext((q) => q.x)];
        }
        for (const i of corners) {
          const c = at(i);
          for (const [j, sgn] of [
            [i - K, 1],
            [i + K, -1],
          ] as const) {
            const o2 = at(j);
            const dx = (c.x - o2.x) * sgn;
            const dy = (c.y - o2.y) * sgn;
            const dl = Math.hypot(dx, dy) || 1;
            beam(c.x, c.y, dx / dl, dy / dl, w * (8 + rnd() * 8));
          }
        }
        for (const q of pts.map((_, i) => at(i))) if (!hot || q.x - q.y > hot.x - hot.y) hot = q;
      }
      if (hot) {
        // point d'impact : éclat blanc, croix fine et étincelles
        const R = w * 1.6;
        const g = ctx.createRadialGradient(hot.x, hot.y, 0, hot.x, hot.y, R);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.25, `rgba(${r0},${g0},${b0},0.8)`);
        g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
        ctx.fillStyle = g;
        ctx.shadowBlur = 0;
        ctx.fillRect(hot.x - R, hot.y - R, R * 2, R * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(w * 0.06, 0.5 / S);
        ctx.beginPath();
        ctx.moveTo(hot.x - R * 1.8, hot.y);
        ctx.lineTo(hot.x + R * 1.8, hot.y);
        ctx.moveTo(hot.x, hot.y - R * 1.2);
        ctx.lineTo(hot.x, hot.y + R * 1.2);
        ctx.stroke();
        ctx.lineCap = 'round';
        for (let k = 0; k < 14; k++) {
          const an = rnd() * Math.PI * 2;
          const r1 = R * (0.3 + rnd() * 0.3);
          const r2 = r1 + R * (0.4 + rnd() * 1.2);
          ctx.strokeStyle = rnd() < 0.5 ? '#fff' : col;
          ctx.lineWidth = Math.max(w * (0.04 + rnd() * 0.06), 0.5 / S);
          ctx.beginPath();
          ctx.moveTo(hot.x + Math.cos(an) * r1, hot.y + Math.sin(an) * r1);
          ctx.lineTo(hot.x + Math.cos(an) * r2, hot.y + Math.sin(an) * r2);
          ctx.stroke();
        }
      }
      break;
    }
    case 'fire': {
      // flammes : des langues qui ondulent et montent, plus hautes sur le dessus,
      // bord de la couleur choisie, cœur jaune puis blanc
      const [r0, g0, b0] = hexRGB(col).map((v) => Math.round(v * 255));
      const tongues: Array<{ x: number; y: number; dx: number; dy: number; len: number; wid: number; sway: number; ph: number }> = [];
      for (const { pts, nr } of lines)
        for (let i = 0; i < pts.length; i++) {
          if (rnd() < 0.55) continue;
          const n = nr[i]!;
          const up = Math.max(0, -n.y);
          let dx = n.x * 0.35;
          let dy = n.y * 0.35 - 1;
          const dl = Math.hypot(dx, dy) || 1;
          dx /= dl;
          dy /= dl;
          const big = rnd() < 0.18 ? 1.7 : 1;
          tongues.push({
            x: pts[i]!.x + n.x * dist,
            y: pts[i]!.y + n.y * dist,
            dx,
            dy,
            // sous l'objet, les flammes lèchent le bord sans couvrir l'image
            len: w * (2.6 + 7 * up + rnd() * 3.5) * big * (1 - 0.65 * Math.max(0, n.y)),
            wid: w * (0.7 + rnd() * 0.6) * (0.8 + 0.4 * big),
            sway: (rnd() - 0.5) * 1.2,
            ph: rnd() * Math.PI * 2,
          });
        }
      const tongue = (t: (typeof tongues)[number], kLen: number, kWid: number, c0: string, c1: string) => {
        const L = t.len * kLen;
        const W2 = t.wid * kWid;
        const tx = -t.dy;
        const ty = t.dx;
        const sx = (u: number) => Math.sin(u * 2.6 + t.ph) * t.sway * W2 * 1.4 * u;
        const P = (u: number, side: number) => {
          const half = W2 * Math.pow(1 - u, 0.8) * Math.sin(Math.min(1, u * 4 + 0.35) * Math.PI * 0.5);
          const off = sx(u) + side * half;
          return [t.x + t.dx * L * u + tx * off, t.y + t.dy * L * u + ty * off] as const;
        };
        const g = ctx.createLinearGradient(t.x, t.y, t.x + t.dx * L, t.y + t.dy * L);
        g.addColorStop(0, c0);
        g.addColorStop(0.55, c0);
        g.addColorStop(1, c1);
        ctx.fillStyle = g;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) ctx.lineTo(...P(k / 10, 1));
        for (let k = 10; k >= 0; k--) ctx.lineTo(...P(k / 10, -1));
        ctx.closePath();
        ctx.fill();
      };
      ctx.shadowColor = col;
      ctx.shadowBlur = w * 1.2 * S;
      for (const t of tongues) tongue(t, 1, 1, `rgba(${r0},${g0},${b0},0.9)`, `rgba(${r0},${g0},${b0},0)`);
      ctx.shadowBlur = 0;
      for (const t of tongues) tongue(t, 0.7, 0.62, 'rgba(255,196,64,0.9)', 'rgba(255,170,40,0)');
      for (const t of tongues) tongue(t, 0.4, 0.32, 'rgba(255,250,220,0.95)', 'rgba(255,240,180,0)');
      // braises qui s'échappent
      for (const t of tongues)
        if (rnd() < 0.12) {
          const u = 1.05 + rnd() * 0.6;
          const x = t.x + t.dx * t.len * u + (rnd() - 0.5) * w;
          const y = t.y + t.dy * t.len * u;
          ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,210,90,0.9)' : `rgba(${r0},${g0},${b0},0.8)`;
          ctx.beginPath();
          ctx.arc(x, y, w * (0.05 + rnd() * 0.08), 0, Math.PI * 2);
          ctx.fill();
        }
      break;
    }
    case 'electric': {
      // éclairs : un tracé brisé qui suit le bord, et des branches qui s'en échappent
      const bolt = new Path2D();
      const branches = new Path2D();
      for (const { pts, nr } of lines)
        for (let pass = 0; pass < 2; pass++) {
          const every = 2;
          for (let i = 0; i <= pts.length; i += every) {
            const j = i % pts.length;
            const k = mid + (rnd() - 0.5) * w * 2.4;
            const x = pts[j]!.x + nr[j]!.x * k;
            const y = pts[j]!.y + nr[j]!.y * k;
            if (i) bolt.lineTo(x, y);
            else bolt.moveTo(x, y);
            if (rnd() < 0.06) {
              let bx = x;
              let by = y;
              branches.moveTo(bx, by);
              for (let s2 = 0; s2 < 4; s2++) {
                const len = w * (0.8 + rnd() * 1.6);
                const tx = -nr[j]!.y;
                const ty = nr[j]!.x;
                const side = (rnd() - 0.5) * 1.6;
                bx += (nr[j]!.x + tx * side) * len;
                by += (nr[j]!.y + ty * side) * len;
                branches.lineTo(bx, by);
              }
            }
          }
        }
      ctx.shadowColor = col;
      ctx.strokeStyle = col;
      ctx.lineJoin = 'miter';
      ctx.shadowBlur = w * 3 * S;
      ctx.lineWidth = w * 0.5;
      ctx.stroke(bolt);
      ctx.lineWidth = w * 0.3;
      ctx.stroke(branches);
      ctx.shadowBlur = w * S;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = w * 0.16;
      ctx.stroke(bolt);
      ctx.stroke(branches);
      break;
    }
    case 'particles': {
      ctx.shadowColor = col;
      for (const { pts, nr } of lines) {
        const n = Math.round(pts.length * 1.6);
        for (let c = 0; c < n; c++) {
          const j = Math.floor(rnd() * pts.length);
          const k = dist + rnd() * rnd() * w * 3;
          const r = w * (0.06 + 0.3 * rnd() * rnd());
          const x = pts[j]!.x + nr[j]!.x * k + (rnd() - 0.5) * step;
          const y = pts[j]!.y + nr[j]!.y * k + (rnd() - 0.5) * step;
          ctx.fillStyle = rnd() < 0.3 ? '#fff' : col;
          ctx.globalAlpha = 0.5 + 0.5 * rnd();
          ctx.shadowBlur = r * 4 * S;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'smoke': {
      // volutes : des bouffées douces qui s'éloignent en pâlissant
      const [r0, g0, b0] = hexRGB(col).map((v) => Math.round(v * 255));
      for (const { pts, nr } of lines)
        for (let i = 0; i < pts.length; i += 1) {
          for (let layer = 0; layer < 2; layer++) {
            const k = dist + w * (layer ? 1.2 + rnd() * 1.5 : rnd() * 0.8);
            const rad = w * (layer ? 1.2 + rnd() * 1.4 : 0.6 + rnd() * 0.8);
            const x = pts[i]!.x + nr[i]!.x * k + (rnd() - 0.5) * w;
            const y = pts[i]!.y + nr[i]!.y * k - (layer ? rnd() * w : 0);
            const a = (layer ? 0.06 : 0.12) * (0.5 + rnd());
            const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
            g.addColorStop(0, `rgba(${r0},${g0},${b0},${a})`);
            g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
          }
        }
      break;
    }
    case 'halo': {
      const p = offset(mid);
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      ctx.globalAlpha = 0.35;
      ctx.shadowBlur = w * 6 * S;
      ctx.lineWidth = w * 1.5;
      ctx.stroke(p);
      ctx.globalAlpha = 0.25;
      ctx.shadowBlur = w * 12 * S;
      ctx.lineWidth = w * 3;
      ctx.stroke(p);
      break;
    }
    case 'aura': {
      // aura d'énergie : des flammes qui montent depuis le bord, cœur blanc
      const [r0, g0, b0] = hexRGB(col).map((v) => Math.round(v * 255));
      const flame = (x: number, y: number, dx: number, dy: number, len: number, wid: number, inner: boolean) => {
        const tx = -dy;
        const ty = dx;
        const ex = x + dx * len;
        const ey = y + dy * len;
        const g = ctx.createLinearGradient(x, y, ex, ey);
        if (inner) {
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
        } else {
          g.addColorStop(0, `rgba(${r0},${g0},${b0},0.85)`);
          g.addColorStop(0.6, `rgba(${r0},${g0},${b0},0.35)`);
          g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + tx * wid, y + ty * wid);
        ctx.quadraticCurveTo(x + dx * len * 0.5 + tx * wid * 0.9, y + dy * len * 0.5 + ty * wid * 0.9, ex, ey);
        ctx.quadraticCurveTo(x + dx * len * 0.5 - tx * wid * 0.9, y + dy * len * 0.5 - ty * wid * 0.9, x - tx * wid, y - ty * wid);
        ctx.closePath();
        ctx.fill();
      };
      ctx.shadowColor = col;
      ctx.shadowBlur = w * 1.5 * S;
      for (const inner of [false, true])
        for (const { pts, nr } of lines)
          for (let i = 0; i < pts.length; i++) {
            const n = nr[i]!;
            // les flammes montent : la normale penche vers le haut
            let dx = n.x * 0.75;
            let dy = n.y * 0.75 - 0.65;
            const dl = Math.hypot(dx, dy) || 1;
            dx /= dl;
            dy /= dl;
            const up = Math.max(0.25, 0.6 - n.y * 0.5);
            const len = w * (inner ? 0.8 + rnd() * 1.2 : 1.5 + rnd() * 3) * up;
            const x = pts[i]!.x + n.x * dist;
            const y = pts[i]!.y + n.y * dist;
            flame(x, y, dx, dy, len, w * (inner ? 0.18 : 0.35), inner);
          }
      break;
    }
  }
  ctx.restore();
}

/** Relief sculpté : son éclairage (calculé dans bump.ts) posé sur la matière, dans le repère de l'objet. */
function drawBump(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, b: { cx: number; cy: number; w: number; h: number }, x0: number, y0: number) {
  const li = lightAt(doc, f, b.cx, b.cy);
  // la lampe vue depuis l'objet tourné
  const r = -(l.rot ?? 0);
  const lx = li.lx * Math.cos(r) - li.ly * Math.sin(r);
  const ly = li.lx * Math.sin(r) + li.ly * Math.cos(r);
  const img = shadeBump(l.bump!, { lx, ly, ...surfaceLight(l, doc, li.k) });
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x0, y0, b.w, b.h);
  ctx.restore();
}

/** Ce que la surface renvoie de la lampe : hauteur de la lampe, sa couleur, le reflet du vernis. */
function surfaceLight(l: Layer, doc: Doc, k: number): Omit<BumpLight, 'lx' | 'ly'> {
  const ids = new Set(fxOn(l.fx).map((x) => x.id));
  const [shine, spec] = ids.has('gloss') ? [60, 0.9] : ids.has('satin') ? [18, 0.45] : ids.has('matte-varnish') ? [0, 0] : [8, 0.12];
  return { elev: Math.atan2(1, Math.max(0.05, k)), color: hexRGB(lampOf(doc).color) as [number, number, number], shine, spec };
}

/** Largeur du bord ajouté, vers l'extérieur de la découpe (unités de la page). */
/** Épaisseur d'un bord en largeurs de bande : 2 pour un double bord, plus son écart. */
export const borderBands = (b: NonNullable<Layer['border']>) => (b.style === 'double' ? 2 + Math.max(0, b.gap ?? 0) : 1);
export const borderOut = (l: Layer, f: Format) => (l.border && l.border.width > 0 ? l.border.width * Math.min(f.width, f.height) * borderBands(l.border) : 0);

const bevelCache = new Map<string, { key: string; shade: string; c: HTMLCanvasElement; W: number; H: number; field: Float32Array; mask: Float32Array; gw: number; gh: number; s: number }>();
/**
 * Biseau : la distance au bord de la découpe (bord ajouté compris si demandé) donne une hauteur,
 * arrondie ou en chanfrein, puis le même éclairage que le relief sculpté.
 */
function bevelFor(l: Layer, doc: Doc, f: Format, path: Path2D, b: { cx: number; cy: number; w: number; h: number }) {
  const minSide = Math.min(f.width, f.height);
  const out = l.bevelBorder ? borderOut(l, f) : 0;
  // largeur du biseau : jusqu'à 0,8 comme avant, puis elle gagne le milieu de la forme (bombé entier)
  const bv = l.bevel ?? 0;
  const width = bv > 0.001 ? 0.18 * Math.min(bv, 0.8) * minSide : 0;
  const toCenter = Math.max(0, (bv - 0.8) / 0.2);
  const [W, H] = [b.w + 2 * out + 0.01 * minSide, b.h + 2 * out + 0.01 * minSide];
  // une peau (plis, fissures) demande une grille plus fine que le seul bombé
  const skin = l.volume?.skin && l.volume.skin.depth > 0.001 ? l.volume.skin : undefined;
  const s = (skin ? 512 : 320) / Math.max(W, H);
  const [gw, gh] = [Math.max(8, Math.round(W * s)), Math.max(8, Math.round(H * s))];
  const li = lightAt(doc, f, b.cx, b.cy);
  const r = -(l.rot ?? 0);
  const L: BumpLight = { lx: li.lx * Math.cos(r) - li.ly * Math.sin(r), ly: li.lx * Math.sin(r) + li.ly * Math.cos(r), ...surfaceLight(l, doc, li.k) };
  const soft = bevelSoftOf(l);
  const axis = l.bevelAxis;
  const lift = bevelLift(l);
  // la carte de hauteurs ne dépend que de la forme : un objet qu'on déplace (la lampe le voit sous un autre angle) n'en refait que l'éclairage
  const key = JSON.stringify([cutId(l), b.w, b.h, l.rot ?? 0, l.trim, out, l.border?.style, width.toFixed(4), toCenter.toFixed(3), soft, axis, lift, l.volume, gw, gh]);
  const shade = lightKey(L);
  let hit = bevelCache.get(l.id);
  if (hit?.key === key) {
    if (hit.shade !== shade) {
      hit.c = shadeField(gw, gh, hit.field, L, 1, hit.mask, 0.65);
      hit.shade = shade;
    }
  } else {
    const m = document.createElement('canvas');
    m.width = gw;
    m.height = gh;
    const mx = m.getContext('2d')!;
    mx.setTransform(s, 0, 0, s, gw / 2, gh / 2);
    mx.rotate(r);
    mx.translate(-b.cx, -b.cy);
    mx.fill(path, 'evenodd');
    if (out > 0) {
      mx.lineWidth = 2 * out;
      mx.lineJoin = 'round';
      mx.stroke(path);
    }
    const px = mx.getImageData(0, 0, gw, gh).data;
    const mask = new Float32Array(gw * gh);
    for (let n = 0; n < mask.length; n++) mask[n] = px[n * 4 + 3]! / 255;
    const D = distField(gw, gh, mask);
    let Hf: Float32Array;
    if (width > 0) {
      // orienté : la distance au bord sur la ligne (pentes à gauche et à droite) ou sur la colonne
      const DB = axis ? axisDist(gw, gh, mask, axis === 'vertical' ? 'h' : 'v') : D;
      const wpx = width * s;
      // biseau large : la distance lissée, sans arête au milieu ni stries ; hors de la découpe, rien
      let DS = DB;
      if (wpx > 10) {
        DS = blurField(DB, gw, gh, Math.min(24, wpx * 0.12));
        for (let n = 0; n < DS.length; n++) DS[n] = mask[n]! < 0.5 ? 0 : Math.min(DS[n]!, DB[n]! + wpx * 0.05);
      }
      Hf = bevelField(gw, gh, DS, wpx, soft);
      if (toCenter > 0) {
        // au-delà de 80 : vers le bombé entier (dôme, coussin, colonne), sans arête au milieu
        const { T, S } = fullField(gw, gh, mask, axis ? (axis === 'vertical' ? 'h' : 'v') : undefined);
        for (let n = 0; n < Hf.length; n++) {
          const full = T[n]! > 0 ? S[n]! * bevelProfile(T[n]!, soft) : 0;
          Hf[n] = Hf[n]! + (full - Hf[n]!) * toCenter;
        }
        // les tranches calculées une à une laissent des stries : un léger flou, toujours nul hors de la découpe
        const B = blurField(Hf, gw, gh, axis ? 5 : 2.5);
        for (let n = 0; n < Hf.length; n++) Hf[n] = mask[n]! < 0.5 ? 0 : Hf[n]! + (Math.min(B[n]!, Hf[n]! + 2) - Hf[n]!) * toCenter;
      }
      // hauteur du biseau : la pente monte plus ou moins haut sur la même largeur
      if (lift !== 1) for (let n = 0; n < Hf.length; n++) Hf[n] = Hf[n]! * lift;
    } else Hf = new Float32Array(gw * gh);
    let Hk: Float32Array | null = null;
    if (volumeOn(l.volume)) {
      // le volume ne prend que la découpe : le bord ajouté reste à plat (sauf biseau)
      const cm = out > 0 ? cutMask(path, gw, gh, s, r, b) : mask;
      const cD = out > 0 ? distField(gw, gh, cm) : D;
      const V = volumeField(gw, gh, cm, cD, l.volume!);
      for (let n = 0; n < Hf.length; n++) Hf[n] += V[n]!;
      if (skin) Hk = skinField(gw, gh, cD, skin, seedOf(seedId(l.id)));
    }
    // le bombé est lissé (marches de la distance), la peau à peine : ses arêtes restent nettes
    const Hs = soften(Hf, gw, gh, 3);
    if (Hk) {
      const K = soften(Hk, gw, gh, 1);
      for (let n = 0; n < Hs.length; n++) Hs[n] += K[n]!;
    }
    hit = { key, shade, c: shadeField(gw, gh, Hs, L, 1, mask, 0.65), W, H, field: Hs, mask, gw, gh, s };
    if (bevelCache.size > 64) bevelCache.clear();
    bevelCache.set(l.id, hit);
  }
  return hit;
}

function drawBevel(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format, path: Path2D, b: { cx: number; cy: number; w: number; h: number }) {
  const hit = bevelFor(l, doc, f, path, b);
  ctx.save();
  ctx.translate(b.cx, b.cy);
  ctx.rotate(l.rot ?? 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(hit.c, -hit.W / 2, -hit.H / 2, hit.W, hit.H);
  ctx.restore();
}

/**
 * Relief d'une couche (volume et biseau) pour la Vue 3D : la carte de hauteurs en niveaux d'opacité
 * (1 = le plus haut), posée sur la page comme le biseau, et sa hauteur maximale en unités du format.
 */
export function drawRelief(ctx: CanvasRenderingContext2D, l: Layer, doc: Doc, f: Format): number {
  if (l.kind === 'surface' || !((l.bevel ?? 0) > 0.001 || volumeOn(l.volume))) return 0;
  const b = layerBox(l, f);
  const hit = bevelFor(l, doc, f, maskPath2D(l, f), b);
  let max = 0;
  for (let n = 0; n < hit.field.length; n++) if (hit.field[n]! > max) max = hit.field[n]!;
  if (max <= 0) return 0;
  const c = document.createElement('canvas');
  c.width = hit.gw;
  c.height = hit.gh;
  const x = c.getContext('2d')!;
  const img = x.createImageData(hit.gw, hit.gh);
  for (let n = 0; n < hit.field.length; n++) img.data[n * 4 + 3] = Math.round((hit.field[n]! / max) * 255);
  x.putImageData(img, 0, 0);
  ctx.save();
  ctx.translate(b.cx, b.cy);
  ctx.rotate(l.rot ?? 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, -hit.W / 2, -hit.H / 2, hit.W, hit.H);
  ctx.restore();
  return max / hit.s;
}

/** Masque de la seule découpe, sur la grille du biseau (quand le bord ajouté est compris). */
function cutMask(path: Path2D, gw: number, gh: number, s: number, r: number, b: { cx: number; cy: number }): Float32Array {
  const m = document.createElement('canvas');
  m.width = gw;
  m.height = gh;
  const mx = m.getContext('2d')!;
  mx.setTransform(s, 0, 0, s, gw / 2, gh / 2);
  mx.rotate(r);
  mx.translate(-b.cx, -b.cy);
  mx.fill(path, 'evenodd');
  const px = mx.getImageData(0, 0, gw, gh).data;
  const out = new Float32Array(gw * gh);
  for (let n = 0; n < out.length; n++) out[n] = px[n * 4 + 3]! / 255;
  return out;
}
