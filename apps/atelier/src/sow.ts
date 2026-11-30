import type { Pt, Stroke } from "./model";
import { polyline, scatterAlong } from "./scatter";
import type { StampDef } from "./stamps";

/** Une empreinte posée : sa position (fraction de la couche), son rayon en pixels, et pied miroir. */
export type Print = Pt & { R: number; flip?: boolean };

/**
 * Semis : des copies du motif éparpillées autour du geste, à intervalles irréguliers.
 * Chacune suit le sens du pinceau, varie un peu en taille et en angle, et penche au hasard
 * comme si elle était posée sur une surface qui fuit.
 *
 * Répartition commune (scatter.ts) en mode historique : une seule suite `r`, tirée dans l'ordre
 * d'avant (empreinte d'abord, puis le pas), pour que les semis déjà peints restent identiques.
 */
export function sowPrints(
  s: Stroke,
  t: { pw: number; ph: number; pxPerMin: number },
  r: () => number,
  def: StampDef,
): Print[] {
  const o = s.sow!;
  const base = s.size * t.pxPerMin * 2;
  const rot0 = s.pts[0]?.r ?? 0;
  const ahead = def.ahead ?? 0;
  const pair = !!def.pair;
  // pas entre deux copies : serré à forte densité
  const gap = base * (1.6 - 1.4 * o.density);
  const put = (
    x: number,
    y: number,
    dir: number,
    p: number,
    k: number,
    shape: () => number,
    warp: () => number,
  ): Print => {
    // traces de pas : en file, gauche puis droite, à peine irrégulières
    const side = pair ? (k % 2 ? 1 : -1) : 0;
    const R =
      base *
      (0.75 + 0.35 * p) *
      (pair ? 0.95 + 0.1 * shape() : 0.6 + 0.6 * shape());
    const off = pair
      ? side * (0.25 + o.spread) * base * 0.8 + (warp() - 0.5) * base * 0.1
      : (warp() - 0.5) * 2 * o.spread * base * 1.6;
    const along = (warp() - 0.5) * gap * (pair ? 0.1 : 0.6);
    const px = x + Math.cos(dir) * along - Math.sin(dir) * off;
    const py = y + Math.sin(dir) * along + Math.cos(dir) * off;
    const lean = o.persp * (0.25 + 0.75 * warp());
    return {
      x: px / t.pw,
      y: py / t.ph,
      p,
      R,
      r: dir - ahead + rot0 + (shape() - 0.5) * (pair ? 0.25 : 0.5),
      k: lean > 0.02 ? Math.min(0.9, lean) : undefined,
      d: warp() * Math.PI * 2,
      flip: side > 0,
    };
  };
  const pts = s.pts;
  if (pts.length === 1)
    return [
      put(pts[0]!.x * t.pw, pts[0]!.y * t.ph, 0, pts[0]!.p ?? 0.7, 0, r, r),
    ];
  const line = polyline(pts.map((q) => ({ x: q.x * t.pw, y: q.y * t.ph })));
  if (!line.segs) return [];
  return scatterAlong(line, {
    rand: r,
    closedEnd: true,
    step: gap,
    jitter: pair ? [0.95, 0.1] : [0.6, 0.8],
    make: (f, d) => {
      const a = pts[f.i]!.p ?? 0.7;
      const b = pts[f.i + 1]!.p ?? 0.7;
      return put(f.p.x, f.p.y, f.a, a + (b - a) * f.u, d.k, d.shape, d.warp);
    },
  }).map((q) => q.item);
}
