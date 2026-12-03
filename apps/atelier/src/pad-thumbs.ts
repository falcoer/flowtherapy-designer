import type { Format } from '@ftd/core';
import type { Doc, Layer } from './model';
import { drawLayers, forgetPaint, pageBounds, whenImage, THUMB_ID } from './scene';

/**
 * Vignettes du pad Objet rendues comme sur la page (matière, bord, relief, peinture), en temps masqué :
 * rien ne se calcule tant que le document bouge (glisser, peindre) ; une fois la page au repos, une vignette
 * par moment libre du navigateur, et seulement celles dont les objets ont changé. En attendant, le pad
 * montre l'ancienne vignette ou le schéma de la découpe.
 *
 * Les objets sont rendus sous un autre nom (`pt-…`) : les caches par objet de la page (peinture, biseau,
 * bord, effets) gardent leur résolution d'écran et ne sont pas refaits après chaque vignette.
 */

/** Côté de la vignette en pixels (44 px affichés × 2). */
const S = 96;
/** Calme demandé au document avant de rendre (ms). */
const QUIET = 700;

type Job = { key: string; layers: Layer[]; doc: Doc; f: Format };
type Done = { layers: Layer[]; guides: Doc['guides']; scene: Doc['scene']; lamp: Doc['lamp']; light: number; f: Format; canvas: HTMLCanvasElement };

const done = new Map<string, Done>();
let queue: Job[] = [];
let quiet = 0;
let slot = 0;
const listeners = new Map<string, Set<() => void>>();

const same = (a: Layer[], b: Layer[]) => a.length === b.length && a.every((l, i) => l === b[i]);
const fresh = (d: Done, j: { layers: Layer[]; doc: Doc; f: Format }) => same(d.layers, j.layers) && d.guides === j.doc.guides && d.scene === j.doc.scene && d.lamp === j.doc.lamp && d.light === j.doc.light && d.f === j.f;

/** La vignette rendue pour cette entrée (éventuellement d'avant la dernière retouche), ou null. */
export function padThumb(key: string): HTMLCanvasElement | null {
  return done.get(key)?.canvas ?? null;
}

/** Prévenu quand la vignette de cette entrée vient d'être rendue. */
export function onPadThumb(key: string, fn: () => void) {
  const set = listeners.get(key) ?? new Set();
  listeners.set(key, set.add(fn));
  return () => {
    set.delete(fn);
    if (!set.size) listeners.delete(key);
  };
}

// doigts (ou souris) posés : un geste est en cours, les vignettes attendent qu'il finisse
let touching = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => touching++, true);
  const up = () => (touching = Math.max(0, touching - 1));
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', () => (touching = 0));
}

const idle = (fn: () => void) => {
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => number }).requestIdleCallback;
  return ric ? ric(fn, { timeout: 2000 }) : window.setTimeout(fn, 60);
};

/**
 * Demande les vignettes de ces entrées (une entrée = un objet ou un ensemble). Les vignettes à jour restent,
 * celles des entrées disparues sont lâchées ; les autres se rendent quand la page est au repos.
 */
export function wantPadThumbs(entries: Array<{ key: string; layers: Layer[] }>, doc: Doc, f: Format) {
  const keys = new Set(entries.map((e) => e.key));
  for (const k of [...done.keys()]) if (!keys.has(k)) done.delete(k);
  queue = entries.filter((e) => e.layers.length && !(done.has(e.key) && fresh(done.get(e.key)!, { ...e, doc, f }))).map((e) => ({ ...e, doc, f }));
  // chaque retouche repousse le rendu : rien ne se calcule pendant un geste
  clearTimeout(quiet);
  if (queue.length) quiet = window.setTimeout(() => (slot ||= idle(step)), QUIET);
}

function step() {
  slot = 0;
  if (touching) {
    clearTimeout(quiet);
    quiet = window.setTimeout(() => (slot ||= idle(step)), QUIET);
    return;
  }
  const j = queue.shift();
  if (!j) return;
  // une photo pas encore chargée : la vignette se refait quand elle arrive
  const again = () => {
    const d = done.get(j.key);
    if (!d || !same(d.layers, j.layers)) return;
    d.layers = [];
    if (!queue.some((q) => q.key === j.key)) queue.push(j);
    slot ||= idle(step);
  };
  done.set(j.key, { layers: j.layers, guides: j.doc.guides, scene: j.doc.scene, lamp: j.doc.lamp, light: j.doc.light, f: j.f, canvas: render(j, again) });
  // une photo encore en route (demandée d'abord par la page) : la vignette se refait à son arrivée
  for (const l of j.layers) if (l.src) whenImage(l.src, again);
  listeners.get(j.key)?.forEach((fn) => fn());
  if (queue.length) slot = idle(step);
}

function render(j: Job, onImage: () => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of j.layers) {
    const b = l.kind === 'surface' ? { x0: 0, y0: 0, x1: j.f.width, y1: j.f.height } : pageBounds(l, j.f);
    x0 = Math.min(x0, b.x0);
    y0 = Math.min(y0, b.y0);
    x1 = Math.max(x1, b.x1);
    y1 = Math.max(y1, b.y1);
  }
  if (!(x1 > x0 && y1 > y0)) return c;
  // un peu d'air autour pour le bord, la lueur et l'ombre
  const s = (S * 0.84) / Math.max(x1 - x0, y1 - y0);
  ctx.setTransform(s, 0, 0, s, S / 2 - ((x0 + x1) / 2) * s, S / 2 - ((y0 + y1) / 2) * s);
  const layers = j.layers.map((l) => ({ ...l, id: `${THUMB_ID}${l.id}`, visible: true }));
  // ni flou de mise au point ni pose animée : l'objet tel qu'il est posé
  const doc: Doc = { ...j.doc, layers, scene: j.doc.scene ? { ...j.doc.scene, camera: undefined } : undefined };
  try {
    drawLayers(ctx, doc, j.f, { scale: s, onImage });
  } catch {
    // un rendu raté laisse le schéma de la découpe
  }
  // la peinture rendue pour la vignette n'a plus d'usage (elle est refaite si l'objet change)
  for (const l of layers) forgetPaint(l.id);
  return c;
}
