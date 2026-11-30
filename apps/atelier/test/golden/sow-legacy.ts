/** Copie figée de l'ancien sowPrints (brush.ts avant la répartition commune) : la référence du test de comparaison. */
import type { Pt, Stroke } from "../../src/model";
import type { StampDef } from "../../src/stamps";
type Target = { pw: number; ph: number; pxPerMin: number };
/**
 * Semis : des copies du motif éparpillées autour du geste, à intervalles irréguliers.
 * Chacune suit le sens du pinceau, varie un peu en taille et en angle, et penche au hasard
 * comme si elle était posée sur une surface qui fuit.
 */
export function oldSowPrints(
  s: Stroke,
  t: Target,
  r: () => number,
  def: StampDef,
) {
  const o = s.sow!;
  const base = s.size * t.pxPerMin * 2;
  const out: Array<Pt & { R: number; flip?: boolean }> = [];
  const rot0 = s.pts[0]?.r ?? 0;
  const ahead = def.ahead ?? 0;
  let foot = 0;
  // pas entre deux copies : serré à forte densité
  const gap = base * (1.6 - 1.4 * o.density);
  let next = 0;
  let L = 0;
  const pts = s.pts;
  const put = (x: number, y: number, dir: number, p: number) => {
    // traces de pas : en file, gauche puis droite, à peine irrégulières
    const pair = !!def.pair;
    const side = pair ? (foot++ % 2 ? 1 : -1) : 0;
    const R =
      base * (0.75 + 0.35 * p) * (pair ? 0.95 + 0.1 * r() : 0.6 + 0.6 * r());
    const off = pair
      ? side * (0.25 + o.spread) * base * 0.8 + (r() - 0.5) * base * 0.1
      : (r() - 0.5) * 2 * o.spread * base * 1.6;
    const along = (r() - 0.5) * gap * (pair ? 0.1 : 0.6);
    const px = x + Math.cos(dir) * along - Math.sin(dir) * off;
    const py = y + Math.sin(dir) * along + Math.cos(dir) * off;
    const k = o.persp * (0.25 + 0.75 * r());
    out.push({
      x: px / t.pw,
      y: py / t.ph,
      p,
      R,
      r: dir - ahead + rot0 + (r() - 0.5) * (pair ? 0.25 : 0.5),
      k: k > 0.02 ? Math.min(0.9, k) : undefined,
      d: r() * Math.PI * 2,
      flip: side > 0,
    });
  };
  if (pts.length === 1) {
    put(pts[0]!.x * t.pw, pts[0]!.y * t.ph, 0, pts[0]!.p ?? 0.7);
    return out;
  }
  for (let j = 1; j < pts.length; j++) {
    const a = pts[j - 1]!;
    const b = pts[j]!;
    const ax = a.x * t.pw;
    const ay = a.y * t.ph;
    const dx = b.x * t.pw - ax;
    const dy = b.y * t.ph - ay;
    const seg = Math.hypot(dx, dy);
    if (seg < 1e-6) continue;
    const dir = Math.atan2(dy, dx);
    while (next <= L + seg) {
      const u = (next - L) / seg;
      put(
        ax + dx * u,
        ay + dy * u,
        dir,
        (a.p ?? 0.7) + ((b.p ?? 0.7) - (a.p ?? 0.7)) * u,
      );
      next += def.pair ? gap * (0.95 + 0.1 * r()) : gap * (0.6 + 0.8 * r());
    }
    L += seg;
  }
  return out;
}
