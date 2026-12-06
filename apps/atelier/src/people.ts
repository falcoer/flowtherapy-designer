import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url&no-inline';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url&no-inline';

/**
 * Personnes d'une image, trouvées d'office (sans geste) : un segmenteur MediaPipe (silhouettes
 * multiclasses, 16 Mo, Apache 2.0) donne pour chaque pixel la confiance « personne ».
 *
 * Le calcul se fait une fois par image, dès qu'elle entre dans une page, en tâche de fond.
 * Le masque est rangé sur le serveur (/api/masques/<sha1 de l'adresse>) et dans le cache du
 * navigateur : l'outil Consumer le retrouve sans rien recalculer, sur tous les appareils.
 */

export const PEOPLE_MODEL: string =
  import.meta.env.VITE_PEOPLE_MODEL || 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

/** Côté le plus long du masque rangé. */
const SIZE = 512;

export interface PeopleMask {
  w: number;
  h: number;
  /** Confiance « personne », 0..1, ligne par ligne. */
  data: Float32Array;
}

type Reply = { id: number; ok: boolean; error?: string; w?: number; h?: number; data?: Float32Array };

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (r: Reply) => void>();
function call(bitmap: ImageBitmap): Promise<Reply> {
  if (!worker) {
    worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
    };
    worker.onerror = (e) => {
      for (const [, done] of waiting) done({ id: 0, ok: false, error: e.message || 'la détection a échoué' });
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++seq;
  const abs = (u: string) => new URL(u, location.href).href;
  return new Promise((done) => {
    waiting.set(id, done);
    worker!.postMessage({ id, bitmap, wasmLoaderPath: abs(wasmLoaderUrl), wasmBinaryPath: abs(wasmBinaryUrl), model: abs(PEOPLE_MODEL) }, [bitmap]);
  });
}

/** Empreinte de l'adresse de l'image (une data URI aussi) : la clé du masque. */
export async function peopleKey(src: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`v1|${src}`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Masque → PNG (la confiance dans l'alpha). */
export function maskToPng(m: PeopleMask): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = m.w;
  c.height = m.h;
  const x = c.getContext('2d')!;
  const img = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) img.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, m.data[i]!)) * 255);
  x.putImageData(img, 0, 0);
  return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('PNG impossible'))), 'image/png'));
}

/** PNG → masque. */
export async function pngToMask(b: Blob): Promise<PeopleMask> {
  const bmp = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0);
  bmp.close();
  const px = x.getImageData(0, 0, c.width, c.height).data;
  const data = new Float32Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3]! / 255;
  return { w: c.width, h: c.height, data };
}

const LOCAL = 'ftd-masques';
const localUrl = (key: string) => new URL(`/__masques/${key}.png`, location.href).href;

async function stored(key: string): Promise<Blob | null> {
  const cache = 'caches' in self ? await caches.open(LOCAL).catch(() => undefined) : undefined;
  const hit = await cache?.match(localUrl(key));
  if (hit) return hit.blob();
  try {
    const r = await fetch(`/api/masques/${key}`, { credentials: 'same-origin' });
    if (r.ok && r.headers.get('content-type')?.startsWith('image/png')) {
      const b = await r.blob();
      await cache?.put(localUrl(key), new Response(b, { headers: { 'content-type': 'image/png' } })).catch(() => undefined);
      return b;
    }
  } catch {
    /* sans serveur (démo, hors ligne) : on calcule */
  }
  return null;
}

async function keep(key: string, b: Blob) {
  const cache = 'caches' in self ? await caches.open(LOCAL).catch(() => undefined) : undefined;
  await cache?.put(localUrl(key), new Response(b, { headers: { 'content-type': 'image/png' } })).catch(() => undefined);
  await fetch(`/api/masques/${key}`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'image/png' }, body: b }).catch(() => undefined);
}

async function compute(src: string): Promise<PeopleMask | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const k = Math.min(1, SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const bitmap = await createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(img.naturalWidth * k)), resizeHeight: Math.max(1, Math.round(img.naturalHeight * k)), resizeQuality: 'high' });
  const r = await call(bitmap);
  if (!r.ok) throw new Error(r.error);
  return { w: r.w!, h: r.h!, data: r.data! };
}

const known = new Map<string, Promise<PeopleMask | null>>();

/**
 * Masque des personnes d'une image : relu (cache du navigateur, puis serveur) ou calculé puis rangé.
 * Une seule demande par image, même appelée plusieurs fois ; null si la détection est impossible.
 */
export function peopleMask(src: string): Promise<PeopleMask | null> {
  let p = known.get(src);
  if (!p) {
    p = (async () => {
      const key = await peopleKey(src);
      const b = await stored(key);
      if (b) return pngToMask(b);
      const m = await compute(src);
      if (m) void maskToPng(m).then((png) => keep(key, png));
      return m;
    })().catch(() => null);
    known.set(src, p);
  }
  return p;
}

/** Le masque est-il déjà prêt (sans attendre) ? */
const ready = new Map<string, PeopleMask | null>();
export function peopleReady(src: string): PeopleMask | null | undefined {
  if (ready.has(src)) return ready.get(src);
  void peopleMask(src).then((m) => ready.set(src, m));
  return undefined;
}

/** Prépare en tâche de fond les masques de ces images, une à la fois, quand le navigateur est libre. */
const queue: string[] = [];
let busy = false;
export function preparePeople(srcs: string[]) {
  for (const s of srcs) if (!known.has(s) && !queue.includes(s)) queue.push(s);
  const next = () => {
    if (busy) return;
    const s = queue.shift();
    if (!s) return;
    busy = true;
    const go = () =>
      void peopleMask(s).then((m) => {
        ready.set(s, m);
        busy = false;
        next();
      });
    if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 });
    else setTimeout(go, 500);
  };
  next();
}
