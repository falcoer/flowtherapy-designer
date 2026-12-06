import { ImageSegmenter } from '@mediapipe/tasks-vision';

/**
 * Détection des personnes (et des objets reconnus) d'une image, hors du fil principal :
 * un segmenteur MediaPipe rend, pour chaque pixel, la confiance « ceci est une personne ».
 * Sans geste de l'utilisateur : tout se fait d'un coup, à l'arrivée de l'image.
 */

type In = { id: number; bitmap: ImageBitmap; wasmLoaderPath: string; wasmBinaryPath: string; model: string };

const ctx = self as unknown as {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<In>) => void) | null;
};

/** Le modèle est gardé dans le cache du navigateur : téléchargé une seule fois. */
async function fileBytes(url: string): Promise<Uint8Array> {
  const cache = 'caches' in self ? await caches.open('ftd-models').catch(() => undefined) : undefined;
  let res = await cache?.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`modèle introuvable (${res.status})`);
    await cache?.put(url, res.clone()).catch(() => undefined);
  }
  return new Uint8Array(await res.arrayBuffer());
}

let seg: Promise<ImageSegmenter> | null = null;
function segmenter(m: In) {
  seg ??= (async () =>
    ImageSegmenter.createFromOptions(
      { wasmLoaderPath: m.wasmLoaderPath, wasmBinaryPath: m.wasmBinaryPath },
      {
        baseOptions: { modelAssetBuffer: await fileBytes(m.model) },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
        canvas: new OffscreenCanvas(1, 1),
      },
    ))().catch((e) => {
    seg = null;
    throw e;
  });
  return seg;
}

/** Confiance « personne » d'une image (taille du masque du modèle). */
function personOf(s: ImageSegmenter, img: ImageBitmap | OffscreenCanvas) {
  const r = s.segment(img);
  const masks = r.confidenceMasks ?? [];
  const labels = s.getLabels().map((x) => x.toLowerCase());
  const first = masks[0];
  if (!first) throw new Error('aucun masque');
  const w = first.width;
  const h = first.height;
  const data = new Float32Array(w * h);
  // modèle à classes : la classe « person » ; modèle de silhouette (selfie) : tout sauf le fond
  const person = labels.indexOf('person');
  if (person >= 0 && masks[person]) data.set(masks[person]!.getAsFloat32Array());
  else {
    const bg = first.getAsFloat32Array();
    for (let i = 0; i < data.length; i++) data[i] = 1 - bg[i]!;
  }
  for (const x of masks) x.close();
  return { w, h, data };
}

/**
 * Le modèle voit l'image en petit (256 px) : les personnes lointaines d'une scène lui échappent.
 * On l'analyse entière, puis en neuf carreaux qui se chevauchent ; chaque pixel garde la plus forte confiance.
 */
ctx.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    const s = await segmenter(m);
    const W = m.bitmap.width;
    const H = m.bitmap.height;
    const out = new Float32Array(W * H);
    const paste = (r: { w: number; h: number; data: Float32Array }, x0: number, y0: number, tw: number, th: number) => {
      for (let y = 0; y < th; y++) {
        const sy = Math.min(r.h - 1, Math.floor(((y + 0.5) / th) * r.h));
        for (let x = 0; x < tw; x++) {
          const sx = Math.min(r.w - 1, Math.floor(((x + 0.5) / tw) * r.w));
          const v = r.data[sy * r.w + sx]!;
          const i = (y0 + y) * W + x0 + x;
          if (v > out[i]!) out[i] = v;
        }
      }
    };
    paste(personOf(s, m.bitmap), 0, 0, W, H);
    const tw = Math.round(W * 0.5);
    const th = Math.round(H * 0.5);
    const c = new OffscreenCanvas(tw, th);
    const cx = c.getContext('2d')!;
    for (const fy of [0, 0.5, 1])
      for (const fx of [0, 0.5, 1]) {
        const x0 = Math.round((W - tw) * fx);
        const y0 = Math.round((H - th) * fy);
        cx.clearRect(0, 0, tw, th);
        cx.drawImage(m.bitmap, x0, y0, tw, th, 0, 0, tw, th);
        paste(personOf(s, c), x0, y0, tw, th);
      }
    m.bitmap.close();
    ctx.postMessage({ id: m.id, ok: true, w: W, h: H, data: out }, [out.buffer]);
  } catch (err) {
    ctx.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
