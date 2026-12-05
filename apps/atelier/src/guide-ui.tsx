import { useRef, useState } from 'react';
import type { Anim, Guide } from '@falcoer/shape-kit/kit';
import type { BoxMap } from './gradient-ui';

type Pt = { x: number; y: number };

/**
 * Poignées d'un tracé dense : les bouts et les coudes (Douglas-Peucker sur l'écran, `tol` pixels), au plus `max`.
 * Un contour fermé part de son point 0 et du point le plus loin, puis chaque moitié se simplifie.
 */
export function handlesOf(P: Pt[], closed: boolean, tol = 14, max = 12): number[] {
  const n = P.length;
  if (n <= 2) return P.map((_, i) => i);
  const keep = new Set<number>();
  const segDist = (p: Pt, a: Pt, b: Pt) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  // indices pris modulo n : la seconde moitié d'un contour fermé repasse par 0
  const at = (i: number) => P[((i % n) + n) % n]!;
  const dp = (i0: number, i1: number) => {
    if (i1 - i0 < 2) return;
    let [best, k] = [-1, -1];
    for (let i = i0 + 1; i < i1; i++) {
      const d = segDist(at(i), at(i0), at(i1));
      if (d > best) [best, k] = [d, i];
    }
    if (best > tol) {
      keep.add(k % n);
      dp(i0, k);
      dp(k, i1);
    }
  };
  keep.add(0);
  if (closed) {
    let [far, kf] = [-1, 0];
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(P[i]!.x - P[0]!.x, P[i]!.y - P[0]!.y);
      if (d > far) [far, kf] = [d, i];
    }
    keep.add(kf);
    dp(0, kf);
    dp(kf, n);
    // un contour presque rond : au moins quatre poignées réparties
    for (const q of [0.25, 0.75]) if (keep.size < 4) keep.add(Math.round(kf + (n - kf) * q) % n);
    if (keep.size < 4) keep.add(Math.round(kf / 2));
  } else {
    keep.add(n - 1);
    dp(0, n - 1);
  }
  let out = [...keep].sort((a, b) => a - b);
  // trop de poignées sur un trait très tremblé : on en garde à pas réguliers (les bouts toujours)
  if (out.length > max) {
    const step = (out.length - 1) / (max - 1);
    out = Array.from({ length: max }, (_, j) => out[Math.round(j * step)]!);
    if (closed) out = [...new Set(out)];
  }
  return out;
}

/**
 * Poids de chaque point quand on tire la poignée `j` : 1 sur elle, qui retombe en douceur jusqu'aux poignées voisines
 * (0 au-delà). Le détail du trait entre deux poignées suit au lieu d'être redessiné.
 */
export function weightsOf(n: number, H: number[], j: number, closed: boolean): number[] {
  const w = new Array<number>(n).fill(0);
  const h = H[j]!;
  w[h] = 1;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const m = H.length;
  const prev = closed ? H[(j - 1 + m) % m]! : j > 0 ? H[j - 1]! : null;
  const next = closed ? H[(j + 1) % m]! : j < m - 1 ? H[j + 1]! : null;
  if (prev !== null && prev !== h) {
    const span = (h - prev + n) % n || n;
    for (let d = 1; d < span; d++) w[(h - d + n) % n] = Math.max(w[(h - d + n) % n]!, smooth(1 - d / span));
  }
  if (next !== null && next !== h) {
    const span = (next - h + n) % n || n;
    for (let d = 1; d < span; d++) w[(h + d) % n] = Math.max(w[(h + d) % n]!, smooth(1 - d / span));
  }
  return w;
}

/**
 * Tracé d'une forme, à reprendre après la pose : ses poignées se glissent, la forme se refait avec ses réglages.
 * `onEdit` reçoit les points (coordonnées de la boîte au début du glissé) et le point qui ne bouge pas (`pin`) ;
 * `start` est appelé au premier contact, pour que tout le glissé se calcule depuis la forme d'avant.
 */
export function GuideOverlay({
  anim,
  guide,
  map,
  onStart,
  onEdit,
}: {
  anim: Anim;
  guide: Guide;
  map: BoxMap;
  onStart: () => void;
  onEdit: (pts: Pt[], pin: number | null, commit: boolean) => void;
}) {
  const pts = guide.points(anim);
  const S = pts.map((p) => map.toScreen(p.x, p.y));
  const closed = !!guide.closed;
  const drag = useRef<{ j: number; base: Pt[]; H: number[]; w: number[]; map: BoxMap; from: Pt; pin: number | null; moved: boolean } | null>(null);
  const [, redraw] = useState(0);
  // pendant un glissé, les poignées restent les mêmes points du tracé (elles ne sautent pas d'un coude à l'autre)
  const H = drag.current?.H ?? (guide.dense ? handlesOf(S, closed) : pts.map((_, i) => i));
  const grab = (j: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const n = pts.length;
    const w = guide.dense ? weightsOf(n, H, j, closed) : pts.map((_, i) => (i === H[j] ? 1 : 0));
    // le point qui reste en place : le plus loin de la poignée parmi ceux qu'elle n'emmène pas
    let pin: number | null = null;
    let far = -1;
    for (let i = 0; i < n; i++) {
      if (w[i]! > 0) continue;
      const d = Math.min(Math.abs(i - H[j]!), closed ? n - Math.abs(i - H[j]!) : Infinity);
      if (d > far) [far, pin] = [d, i];
    }
    drag.current = { j, base: pts, H, w, map, from: map.fromScreen(e.clientX, e.clientY), pin, moved: false };
    onStart();
    redraw((k) => k + 1);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const q = d.map.fromScreen(e.clientX, e.clientY);
    const [dx, dy] = [q.x - d.from.x, q.y - d.from.y];
    const next = d.base.map((p, i) => ({ x: p.x + dx * d.w[i]!, y: p.y + dy * d.w[i]! }));
    // le premier pas du glissé garde la forme d'avant pour l'annulation ; les suivants passent sans historique
    onEdit(next, d.pin, !d.moved);
    d.moved = true;
  };
  const drop = () => {
    drag.current = null;
    redraw((k) => k + 1);
  };
  // un second tracé en fin de liste : le chemin du pied (forme posée sur un chemin)
  const tail = Math.min(pts.length, guide.tail?.(anim) ?? 0);
  const own = pts.length - tail;
  const line = S.slice(0, own).map((p) => `${p.x},${p.y}`).join(' ');
  const foot = S.slice(own).map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <div className="grad-overlay guide-overlay">
      <svg aria-hidden>
        {!guide.spots && own > 1 && (closed ? <polygon points={line} className="guide-line" /> : <polyline points={line} className="guide-line" />)}
        {tail > 1 && <polyline points={foot} className="guide-line guide-foot" />}
      </svg>
      {H.map((i, j) => {
        const p = S[i];
        if (!p) return null;
        if (i >= own)
          return (
            <span
              key={`${j}-${i}`}
              className={`guide-pt foot ${drag.current?.j === j ? 'held' : ''}`}
              style={{ left: p.x, top: p.y }}
              title="Pied de la forme : glisse ce point pour courber le chemin sur lequel elle est posée"
              onPointerDown={grab(j)}
              onPointerMove={move}
              onPointerUp={drop}
              onPointerCancel={drop}
            />
          );
        const end = !closed && !guide.spots && (i === 0 || i === own - 1);
        return (
          <span
            key={`${j}-${i}`}
            className={`guide-pt ${end ? 'end' : ''} ${drag.current?.j === j ? 'held' : ''}`}
            style={{ left: p.x, top: p.y }}
            title={end ? 'Bout du tracé : glisse-le pour prolonger ou raccourcir la forme' : guide.spots ? 'Glisse ce sommet : plus haut, plus bas, de côté' : 'Glisse ce point : le tracé suit, la forme se refait'}
            onPointerDown={grab(j)}
            onPointerMove={move}
            onPointerUp={drop}
            onPointerCancel={drop}
          />
        );
      })}
    </div>
  );
}
