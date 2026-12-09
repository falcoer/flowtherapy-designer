import { access } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Découpe de tous les objets d'une image (« segmenter tout »), sur le serveur, avec MobileSAM
 * (Apache 2.0) exporté en deux fichiers ONNX : encoder.onnx (l'image, une fois) et decoder.onnx
 * (des lots de points). Un point est posé sur une grille régulière ; chaque point donne trois
 * masques candidats, on garde le meilleur s'il est sûr et stable, puis on retire les doublons.
 * Les objets ne sont pas nommés : une guitare, un pupitre ou un micro sont des objets comme les autres.
 * Chaque objet garde son masque à part, même quand il en recouvre un autre (superpositions).
 */

/** Côté du masque basse définition rendu par le décodeur (repère 1024 rembourré). */
const LOW = 256;
const SIDE = 1024;

export interface SegObject {
  id: number;
  /** Boîte en fractions de l'image : x0, y0, x1, y1. */
  box: [number, number, number, number];
  /** Confiance (iou prédite) et stabilité du masque. */
  score: number;
  /** Part de l'image couverte (0..1). */
  area: number;
  /** Masque sur la grille w × h : longueurs alternées, en commençant par une suite de 0. */
  rle: number[];
}

export interface SegResult {
  /** Grille des masques (l'image ramenée à 256 px sur son plus grand côté). */
  w: number;
  h: number;
  objects: SegObject[];
  model: string;
}

/** Longueurs alternées 0/1 (en commençant par 0). */
export function encodeRle(bits: Uint8Array): number[] {
  const out: number[] = [];
  let cur = 0;
  let run = 0;
  for (let i = 0; i < bits.length; i++) {
    const b = bits[i] ? 1 : 0;
    if (b === cur) run++;
    else {
      out.push(run);
      cur = b;
      run = 1;
    }
  }
  out.push(run);
  return out;
}

export function decodeRle(rle: number[], n: number): Uint8Array {
  const out = new Uint8Array(n);
  let at = 0;
  rle.forEach((len, k) => {
    if (k % 2) out.fill(1, at, Math.min(n, at + len));
    at += len;
  });
  return out;
}

/** Candidat d'un point : logits basse définition (LOW × LOW) et confiance. */
export interface Candidate {
  logits: Float32Array;
  iou: number;
}

/**
 * Tri des candidats (sans réseau, donc testable) : seuils de confiance et de stabilité, taille,
 * puis suppression des doublons (recouvrement > `dup`). La grille rendue couvre la partie du repère
 * 1024 occupée par l'image (gw × gh cases sur LOW).
 */
export function pickObjects(cands: Candidate[], gw: number, gh: number, o: { iou?: number; stable?: number; dup?: number; min?: number; max?: number; most?: number } = {}): SegObject[] {
  const { iou = 0.86, stable = 0.9, dup = 0.7, min = 0.0015, max = 0.92, most = 48 } = o;
  const n = gw * gh;
  type K = { bits: Uint8Array; area: number; score: number; box: [number, number, number, number] };
  const keep: K[] = [];
  const scored: K[] = [];
  for (const c of cands) {
    if (c.iou < iou) continue;
    const bits = new Uint8Array(n);
    let hi = 0;
    let lo = 0;
    let x0 = gw;
    let y0 = gh;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const v = c.logits[y * LOW + x]!;
        if (v > 1) hi++;
        if (v > -1) lo++;
        if (v > 0) {
          bits[y * gw + x] = 1;
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x > x1) x1 = x;
          if (y > y1) y1 = y;
        }
      }
    // stabilité : le masque change peu quand on bouge le seuil
    const st = lo ? hi / lo : 0;
    let area = 0;
    for (let i = 0; i < n; i++) area += bits[i]!;
    const a = area / n;
    if (st < stable || a < min || a > max) continue;
    scored.push({ bits, area, score: c.iou * st, box: [x0 / gw, y0 / gh, (x1 + 1) / gw, (y1 + 1) / gh] });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored) {
    if (keep.length >= most) break;
    const twin = keep.some((k) => {
      // boîtes disjointes : rien à comparer
      if (k.box[0] >= s.box[2] || s.box[0] >= k.box[2] || k.box[1] >= s.box[3] || s.box[1] >= k.box[3]) return false;
      let inter = 0;
      for (let i = 0; i < n; i++) if (k.bits[i] && s.bits[i]) inter++;
      return inter / (k.area + s.area - inter) > dup;
    });
    if (!twin) keep.push(s);
  }
  return keep.map((k, i) => ({ id: i + 1, box: k.box, score: Math.round(k.score * 1000) / 1000, area: Math.round((k.area / n) * 10000) / 10000, rle: encodeRle(k.bits) }));
}

type Ort = typeof import('onnxruntime-node');
type Session = import('onnxruntime-node').InferenceSession;

/** Dossier des modèles : FTD_MODELS, sinon <données>/modeles. */
export class Segmenter {
  private sessions: Promise<{ ort: Ort; enc: Session; dec: Session }> | null = null;
  constructor(private readonly dir: string) {}

  /** Les deux fichiers du modèle sont-ils là ? */
  async available() {
    try {
      await access(path.join(this.dir, 'encoder.onnx'));
      await access(path.join(this.dir, 'decoder.onnx'));
      return true;
    } catch {
      return false;
    }
  }

  private load() {
    this.sessions ??= (async () => {
      const ort = (await import('onnxruntime-node')) as Ort;
      // deux fils au plus : la machine reste disponible pour le reste du serveur. Sans arène ni
      // plan mémoire, onnxruntime rend la mémoire de chaque passe au lieu de garder son pic
      // (le VPS n'a que ~2,5 Go libres à côté d'Odoo).
      const opt = {
        intraOpNumThreads: Math.max(1, Math.min(2, Number(process.env.FTD_SEG_THREADS) || 2)),
        interOpNumThreads: 1,
        enableCpuMemArena: false,
        enableMemPattern: false,
      };
      const [enc, dec] = await Promise.all([ort.InferenceSession.create(path.join(this.dir, 'encoder.onnx'), opt), ort.InferenceSession.create(path.join(this.dir, 'decoder.onnx'), opt)]);
      return { ort, enc, dec };
    })().catch((e) => {
      this.sessions = null;
      throw e;
    });
    return this.sessions;
  }

  /**
   * Découpe les objets d'une image. `report` reçoit la progression (0..1) et l'étape ;
   * `stop` arrête le travail entre deux lots (tâche annulée).
   */
  async segment(file: string, report: (p: number, step: string) => void = () => {}, stop: () => boolean = () => false, grid = 16): Promise<SegResult | null> {
    try {
      return await this.run(file, report, stop, grid);
    } finally {
      // le modèle se recharge en ~1 s : on ne le garde pas en mémoire entre deux analyses
      await this.release();
    }
  }

  /** Libère les sessions onnxruntime (rechargées à la prochaine analyse). */
  async release() {
    const s = this.sessions;
    this.sessions = null;
    if (!s) return;
    try {
      const { enc, dec } = await s;
      await Promise.all([enc.release(), dec.release()]);
    } catch {
      /* déjà échoué au chargement */
    }
  }

  private async run(file: string, report: (p: number, step: string) => void, stop: () => boolean, grid: number): Promise<SegResult | null> {
    report(0.02, 'chargement du modèle');
    const { ort, enc, dec } = await this.load();
    report(0.08, 'lecture de l’image');
    const meta = await sharp(file).rotate().metadata();
    const W0 = meta.autoOrient?.width ?? meta.width ?? 1;
    const H0 = meta.autoOrient?.height ?? meta.height ?? 1;
    const k = SIDE / Math.max(W0, H0);
    const w = Math.max(1, Math.round(W0 * k));
    const h = Math.max(1, Math.round(H0 * k));
    const { data } = await sharp(file).rotate().resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // normalisation de SAM (moyenne et écart des images d'ImageNet), image posée en haut à gauche du carré 1024
    const mean = [123.675, 116.28, 103.53];
    const std = [58.395, 57.12, 57.375];
    const x = new Float32Array(3 * SIDE * SIDE);
    for (let y = 0; y < h; y++)
      for (let xx = 0; xx < w; xx++)
        for (let c = 0; c < 3; c++) x[c * SIDE * SIDE + y * SIDE + xx] = (data[(y * w + xx) * 3 + c]! - mean[c]!) / std[c]!;
    if (stop()) return null;
    report(0.15, 'analyse de l’image');
    const out = await enc.run({ image: new ort.Tensor('float32', x, [1, 3, SIDE, SIDE]) });
    const emb = out.embeddings!;
    // une grille de points sur l'image (pas sur le rembourrage)
    const pts: Array<[number, number]> = [];
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) pts.push([((i + 0.5) / grid) * w, ((j + 0.5) / grid) * h]);
    const cands: Candidate[] = [];
    // taille du lot : le décodeur étend l'image à chaque point (B × 256 × 64 × 64 et des cartes
    // B × 32 × 256 × 256), la mémoire croît avec B ; mesuré sur le VPS (2 cœurs) : 4 → 24 s et 540 Mo, 8 → 31 s et 620 Mo, 16 → 38 s et 760 Mo, 32 → 2,5 Go
    const B = Math.max(1, Math.min(64, Number(process.env.FTD_SEG_BATCH) || 4));
    report(0.15, `points 0 / ${pts.length}`);
    for (let s = 0; s < pts.length; s += B) {
      if (stop()) return null;
      const batch = pts.slice(s, s + B);
      const coords = new Float32Array(batch.length * 2);
      batch.forEach(([px, py], i) => {
        coords[i * 2] = px;
        coords[i * 2 + 1] = py;
      });
      const r = await dec.run({
        embeddings: emb,
        coords: new ort.Tensor('float32', coords, [batch.length, 1, 2]),
        labels: new ort.Tensor('float32', new Float32Array(batch.length).fill(1), [batch.length, 1]),
      });
      const masks = r.masks!.data as Float32Array;
      const ious = r.iou!.data as Float32Array;
      const per = r.masks!.dims[1]!;
      for (let b = 0; b < batch.length; b++) {
        // des trois masques du point, le plus sûr
        let best = 0;
        for (let m = 1; m < per; m++) if (ious[b * per + m]! > ious[b * per + best]!) best = m;
        const at = (b * per + best) * LOW * LOW;
        cands.push({ logits: masks.slice(at, at + LOW * LOW), iou: ious[b * per + best]! });
      }
      for (const t of Object.values(r)) t.dispose?.();
      report(0.15 + 0.75 * Math.min(1, (s + B) / pts.length), `points ${Math.min(pts.length, s + B)} / ${pts.length}`);
    }
    emb.dispose?.();
    report(0.92, 'tri des objets');
    const gw = Math.max(1, Math.round((w / SIDE) * LOW));
    const gh = Math.max(1, Math.round((h / SIDE) * LOW));
    return { w: gw, h: gh, objects: pickObjects(cands, gw, gh), model: 'mobile-sam' };
  }
}
