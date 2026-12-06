import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { readGesture, rankGenerators } from '@falcoer/engine-gesture/gesture-match';
import { GENERATORS } from '../src/stickers';
import type { Pt } from '../src/model';

const ALL = [...GENERATORS, ...Object.values(SHAPE_GENERATORS)];
const rank = (pts: Pt[]) => rankGenerators(ALL, readGesture(pts)).map((c) => c.gen.kind);

// cœur « deux ronds et la pointe » : chaque rond réuni à la pointe par ses tangentes ; pointe arrondie (round), lobes inégaux (skew)
function hullOf(Q: Pt[]): Pt[] {
  const P = [...Q].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (L: Pt[]) => { const h: Pt[] = []; for (const p of L) { while (h.length >= 2 && cr(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(P), ...half([...P].reverse())];
}
const inPoly = (H: Pt[], x: number, y: number) => { let c = false; for (let i = 0, j = H.length - 1; i < H.length; j = i++) { const [a, b] = [H[i]!, H[j]!]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
function heartPath(o: { cleft?: number; len?: number; round?: number; skew?: number; n?: number }): Pt[] {
  const { cleft = 0.5, len = 1.4, round = 0, skew = 0, n = 400 } = o;
  const cl = { x: -0.45 - 0.4 * cleft, y: 0, r: 1 + skew };
  const cr = { x: 0.45 + 0.4 * cleft, y: 0, r: 1 - skew };
  const tipR = 0.05 + 0.45 * round;
  const T = { x: 0, y: 1 + len - tipR };
  const disc = (c: { x: number; y: number; r: number }) => Array.from({ length: 90 }, (_, i) => ({ x: c.x + c.r * Math.cos((i / 90) * 2 * Math.PI), y: c.y + c.r * Math.sin((i / 90) * 2 * Math.PI) }));
  const tipD = disc({ ...T, r: tipR });
  const HL = hullOf([...disc(cl), ...tipD]);
  const HR = hullOf([...disc(cr), ...tipD]);
  const inside = (x: number, y: number) => inPoly(HL, x, y) || inPoly(HR, x, y);
  const out: Pt[] = [];
  const c = { x: 0, y: 0.6 };
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    let [lo, hi] = [0, 6];
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (inside(c.x + m * Math.cos(a), c.y + m * Math.sin(a))) lo = m;
      else hi = m;
    }
    out.push({ x: c.x + lo * Math.cos(a), y: c.y + lo * Math.sin(a) });
  }
  return out;
}
const classic = (n = 300): Pt[] => Array.from({ length: n }, (_, i) => {
  const t = (2 * Math.PI * i) / n;
  return { x: (16 * Math.sin(t) ** 3) / 13, y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 13 };
});

function smoothRing(P: Pt[], k: number): Pt[] {
  if (k <= 0) return P;
  const n = P.length;
  return P.map((_, i) => {
    let [sx, sy] = [0, 0];
    for (let d = -k; d <= k; d++) {
      const q = P[(i + d + n) % n]!;
      sx += q.x;
      sy += q.y;
    }
    return { x: sx / (2 * k + 1), y: sy / (2 * k + 1) };
  });
}
interface Draw { start?: number; rev?: boolean; rot?: number; sx?: number; size?: number; wob?: number; jit?: number; gap?: number; over?: number; hand?: number; pause?: number; seed?: number }
function draw(P0: Pt[], d: Draw): Pt[] {
  const { start = 0, rev = false, rot = 0, sx = 1, size = 120, wob = 0, jit = 0.8, gap = 0, over = 0, hand = 0, pause = 0, seed = 1 } = d;
  let P = smoothRing(P0, hand);
  const n = P.length;
  const s0 = Math.round(start * n);
  P = [...P.slice(s0), ...P.slice(0, s0)];
  if (rev) P = [P[0]!, ...P.slice(1).reverse()];
  // fermeture : manque (gap) ou dépassement (over), en part du tour
  const m = Math.round((over - gap) * n);
  P = m >= 0 ? [...P, ...P.slice(0, m)] : P.slice(0, n + m);
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const out = P.map((p, i) => {
    const t = i / n;
    const w = wob * (Math.sin(2 * Math.PI * (3 * t) + seed) * 0.6 + Math.sin(2 * Math.PI * (5 * t) + 2 * seed) * 0.4);
    const x = p.x * sx * (1 + w);
    const y = p.y * (1 + w);
    return { x: 500 + size * (x * c - y * s) + jit * Math.sin(i * 1.7 + seed), y: 400 + size * (x * s + y * c) + jit * Math.cos(i * 2.3 + seed) };
  });
  for (let k = 0; k < pause; k++) out.push({ ...out[out.length - 1]! });
  return out;
}

/** Une graine : la même suite de tracés à chaque passage. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('reconnaissance du cœur', () => {
  const shapes: Record<string, Pt[]> = {
      classic: classic(),
      deep: heartPath({ cleft: 0.8, len: 1.4 }),
      shallow: heartPath({ cleft: 0.1, len: 1.2 }),
      round: heartPath({ cleft: 0.5, len: 1.2, round: 1 }),
      roundish: heartPath({ cleft: 0.4, len: 1.3, round: 0.5 }),
      plump: heartPath({ cleft: 0.3, len: 0.8, round: 0.4 }),
      long: heartPath({ cleft: 0.5, len: 2.2 }),
      skew: heartPath({ cleft: 0.5, len: 1.4, skew: 0.2 }),
    };
    const draws: Record<string, Draw> = {
      plain: {},
      fromCleft: { start: 0.5 },
      fromCleftRev: { start: 0.5, rev: true },
      fromSide: { start: 0.25 },
      hand3: { hand: 4 },
      hand8: { hand: 8 },
      wobble: { wob: 0.06, hand: 4 },
      gap: { start: 0.5, gap: 0.06, hand: 4 },
      over: { start: 0.5, over: 0.06, hand: 4 },
      overTip: { over: 0.08, hand: 4 },
      tilt30: { rot: 0.5, hand: 4 },
      upside: { rot: Math.PI, hand: 4 },
      wide: { sx: 1.4, hand: 4 },
      narrow: { sx: 0.75, hand: 4 },
      pause: { start: 0.5, pause: 30, hand: 4 },
    };

  it('chaque cœur, tracé de toutes les façons, est proposé en premier', () => {
    const miss: string[] = [];
    for (const [sn, P] of Object.entries(shapes))
      for (const [dn, d] of Object.entries(draws)) {
        const r = rank(draw(P, d));
        if (r[0] !== 'heart') miss.push(`${sn}/${dn} : ${r.slice(0, 3).join(', ')}`);
      }
    expect(miss).toEqual([]);
  });

  it('des cœurs au hasard (creux, pointe, lobes, sens, tremblé, fermeture) : presque tous reconnus', () => {
    const rnd = rng(7);
    let ok = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const shape = { cleft: rnd(), len: 0.7 + 1.5 * rnd(), round: rnd() * 0.8, skew: (rnd() - 0.5) * 0.3 };
      const d: Draw = { start: rnd(), rev: rnd() < 0.5, rot: (rnd() - 0.5) * 1.6, sx: 0.75 + 0.6 * rnd(), wob: 0.04 * rnd(), hand: Math.floor(rnd() * 8), gap: rnd() < 0.5 ? 0.06 * rnd() : 0, over: rnd() < 0.5 ? 0.08 * rnd() : 0, pause: rnd() < 0.5 ? 20 : 0, seed: i };
      if (rank(draw(heartPath(shape), d))[0] === 'heart') ok++;
    }
    // (ceux qui restent : un creux à peine marqué, aussi profond que les tremblements du trait)
    expect(ok / N).toBeGreaterThan(0.93);
  }, 30000);

  it('les autres surfaces fermées ne deviennent pas des cœurs', () => {
  const ring = (f: (t: number) => [number, number], n = 300) => Array.from({ length: n }, (_, i) => { const [x, y] = f((2 * Math.PI * i) / n); return { x, y }; });
    const poly = (vs: Array<[number, number]>) => { const out: Pt[] = []; for (let i = 0; i < vs.length; i++) { const [a, b] = [vs[i]!, vs[(i + 1) % vs.length]!]; for (let k = 0; k < 40; k++) out.push({ x: a[0] + ((b[0] - a[0]) * k) / 40, y: a[1] + ((b[1] - a[1]) * k) / 40 }); } return out; };
    const neg: Record<string, Pt[]> = {
      circle: ring((t) => [Math.cos(t), Math.sin(t)]),
      oval: ring((t) => [1.5 * Math.cos(t), Math.sin(t)]),
      drop: ring((t) => { const r = 1 - 0.45 * Math.pow(Math.max(0, -Math.sin(t)), 6); return [Math.cos(t) * (1 - 0.6 * Math.max(0, -Math.sin(t)) ** 2), Math.sin(t) * (1 + 0.5 * Math.max(0, -Math.sin(t)) ** 3) * r]; }),
      leaf: ring((t) => [0.6 * Math.sin(t) * Math.pow(Math.abs(Math.sin(t)), 0.6), 1.4 * Math.cos(t)]),
      blob: ring((t) => [(1 + 0.2 * Math.sin(3 * t) + 0.1 * Math.sin(5 * t + 1)) * Math.cos(t), (0.9 + 0.2 * Math.sin(3 * t) + 0.1 * Math.sin(5 * t + 1)) * Math.sin(t)]),
      blob2: ring((t) => [(1 + 0.15 * Math.sin(2 * t + 0.5)) * Math.cos(t), (1 + 0.15 * Math.sin(2 * t + 0.5)) * Math.sin(t)]),
      cloud: ring((t) => { const r = 1 + 0.18 * Math.abs(Math.sin(2.5 * t)); return [1.4 * r * Math.cos(t), r * Math.sin(t)]; }),
      triangle: poly([[0, -1], [1, 0.8], [-1, 0.8]]),
      square: poly([[-1, -1], [1, -1], [1, 1], [-1, 1]]),
      diamond: poly([[0, -1.3], [1, 0], [0, 1.3], [-1, 0]]),
      star5: poly(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 0.45 : 1; return [r * Math.cos(a), r * Math.sin(a)] as [number, number]; })),
      semicircle: [...ring((t) => [Math.cos(t / 2 + Math.PI), Math.sin(t / 2 + Math.PI)], 150), ...poly([[1, 0], [-1, 0]]).slice(0, 40)],
      moon: (() => { const o: Pt[] = []; for (let i = 0; i <= 100; i++) { const a = Math.PI / 2 + 0.3 + ((Math.PI - 0.6) * i) / 100 * 2 - 0; if (a > (5 * Math.PI) / 2 - 0.3) break; o.push({ x: Math.cos(a), y: Math.sin(a) }); } const e = o[o.length - 1]!, s0 = o[0]!; for (let i = 1; i < 60; i++) { const t = i / 60; o.push({ x: e.x + (s0.x - e.x) * t - 0.5 * Math.sin(Math.PI * t), y: e.y + (s0.y - e.y) * t }); } return o; })(),
      speech: (() => { const o = ring((t) => [1.3 * Math.cos(t), Math.sin(t)]).filter((p) => !(p.y > 0.6 && p.x > -0.6 && p.x < 0)); const k = o.findIndex((p, i) => i > 0 && Math.hypot(p.x - o[i - 1]!.x, p.y - o[i - 1]!.y) > 0.2); return [...o.slice(0, k), { x: -0.9, y: 1.6 }, ...o.slice(k)]; })(),
    };
    for (const [sn, P] of Object.entries(neg)) {
      const r = rank(draw(P, { hand: 4 }));
      expect(r[0], `${sn} : ${r.slice(0, 3).join(', ')}`).not.toBe('heart');
    }
    // au hasard : taches, nuages, gouttes, œufs, tracés de toutes les façons
    const rnd = rng(11);
    const ring2 = (f: (t: number) => [number, number], n = 300) => Array.from({ length: n }, (_, i) => { const [x, y] = f((2 * Math.PI * i) / n); return { x, y }; });
    let fp = 0;
    for (let i = 0; i < 60; i++) {
      const ph = rnd() * 6;
      const k = 2 + Math.floor(rnd() * 5);
      const am = 0.05 + 0.2 * rnd();
      const shapes: Pt[][] = [
        ring2((t) => [(1 + am * Math.sin(k * t + ph) + 0.05 * Math.sin(7 * t)) * Math.cos(t), (0.9 + am * Math.sin(k * t + ph)) * Math.sin(t)]),
        ring2((t) => { const r = 1 + am * Math.abs(Math.sin(((k + 2) * t) / 2 + ph)); return [1.4 * r * Math.cos(t), r * Math.sin(t)]; }),
        ring2((t) => { const u = Math.max(0, -Math.sin(t)); return [Math.cos(t) * (1 - (0.5 + 0.4 * am) * u * u), Math.sin(t) * (1 + (0.4 + am) * u ** 3)]; }),
        ring2((t) => [Math.cos(t) * (1 + 0.2 * am * Math.sin(t)), 1.3 * Math.sin(t)]),
      ];
      for (const P of shapes) {
        const d: Draw = { start: rnd(), rev: rnd() < 0.5, rot: (rnd() - 0.5) * 3, sx: 0.8 + 0.5 * rnd(), wob: 0.03 * rnd(), hand: Math.floor(rnd() * 6), gap: rnd() < 0.5 ? 0.05 * rnd() : 0, over: rnd() < 0.5 ? 0.06 * rnd() : 0, seed: i };
        if (rank(draw(P, d))[0] === 'heart') fp++;
      }
    }
    // (une tache à trois lobes dont un creux domine peut passer pour un cœur : rare, et le menu propose la tache juste après)
    expect(fp).toBeLessThanOrEqual(3);
  }, 30000);

  it('les formes reculées derrière le cœur restent dans le menu', () => {
    const P = draw(classic(), { hand: 4 });
    const g = readGesture(P);
    expect(g.heart.score).toBeGreaterThan(0.8);
    const kinds = rank(P);
    expect(kinds[0]).toBe('heart');
    // sans la lecture du cœur, les mêmes formes passaient le seuil : elles sont toujours proposées
    const plain = rankGenerators(ALL, { ...g, heart: { ...g.heart, score: 0 } }).map((c) => c.gen.kind).filter((k) => k !== 'heart');
    for (const k of plain) expect(kinds, k).toContain(k);
  });

  it('le cœur posé suit l’axe du tracé, du creux à la pointe', () => {
    for (const rot of [0, 0.5, -0.6, Math.PI]) {
      const g = readGesture(draw(heartPath({ cleft: 0.5, len: 1.4, round: 0.4 }), { rot, hand: 4 }));
      const gen = SHAPE_GENERATORS.heart!;
      const tilt = Number(gen.fromGesture!(newAnim(gen), g, { ...g.bounds, pins: {} }).set.tilt ?? 0);
      const want = ((rot * 180) / Math.PI + 540) % 360 - 180;
      const diff = Math.abs(((tilt - want + 540) % 360) - 180);
      expect(diff, `rot ${rot} → tilt ${tilt}`).toBeLessThanOrEqual(12);
    }
  });
});
