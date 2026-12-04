import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, readGesture, rankGenerators, type EdgeSet } from '@falcoer/engine-gesture/gesture-match';
import type { Pt } from '../src/model';
import { GENERATORS } from '../src/stickers';

const KINDS = ['ring', 'cross', 'speech', 'balloon', 'pennant', 'seal'] as const;
const none = { each: () => [] as never[] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (k: string, a: Record<string, unknown> = {}, ctx: { each: (id: string) => never[] } = none, p = 0) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a } as never, 0, () => p, ctx);
};
const ALL = [...GENERATORS, ...Object.values(SHAPE_GENERATORS)].filter((g) => g.gesture && g.fromGesture);
const rankOf = (pts: Pt[]) => rankGenerators(ALL, readGesture(pts)).map((c) => c.gen.kind);
/** Un trait à main levée passant par des sommets : points tous les 4 px environ, un peu tremblé. */
function hand(pts: Pt[], close = false, jitter = 0.6): Pt[] {
  const V = close ? [...pts, pts[0]!] : pts;
  const out: Pt[] = [];
  for (let i = 0; i < V.length - 1; i++) {
    const [a, b] = [V[i]!, V[i + 1]!];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n + jitter * Math.sin(out.length * 1.7), y: a.y + ((b.y - a.y) * k) / n + jitter * Math.cos(out.length * 2.3) });
  }
  if (!close) out.push(V.at(-1)!);
  return out;
}
const P = (xy: Array<[number, number]>) => xy.map(([x, y]) => ({ x, y }));
const curve = (f: (t: number) => [number, number], n = 60) => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = f(i / n); return { x, y }; });
const edges: EdgeSet = { page: { left: 0, right: 1000, top: 0, bottom: 800 }, margin: { left: 60, right: 940, top: 60, bottom: 740 }, zone: null };
const smooth = (a: number, b: number, t: number) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };

const plus: Array<[number, number]> = [[-40, -150], [40, -150], [40, -40], [150, -40], [150, 40], [40, 40], [40, 150], [-40, 150], [-40, 40], [-150, 40], [-150, -40], [-40, -40]];
export const STROKES: Record<(typeof KINDS)[number] | 'bird' | 'eye', Pt[]> = {
  ring: hand(curve((t) => { const a = 2 * Math.PI * 2 * t; const r = 150 - 55 * smooth(0.45, 0.55, t); return [500 + r * Math.cos(a), 400 + r * Math.sin(a)]; }, 240)),
  cross: hand(P(plus.map(([x, y]) => [500 + x, 400 + y])), true),
  speech: hand([...curve((t) => { const a = 2.35 + 0.5 + (2 * Math.PI - 1.0) * t; return [500 + 170 * Math.cos(a), 380 + 110 * Math.sin(a)]; }, 80), { x: 330, y: 560 }], true),
  balloon: hand([...curve((t) => { const a = Math.PI / 2 + 2 * Math.PI * t; return [500 + 80 * Math.cos(a), 300 + 95 * Math.sin(a)]; }, 80), ...curve((t) => [500 + 15 * Math.sin(5 * t), 395 + 230 * t], 20)]),
  pennant: hand(P([[300, 300], [620, 360], [300, 420]]), true),
  seal: hand(curve((t) => { const i = Math.round(t * 48); const a = (2 * Math.PI * i) / 48; const r = i % 2 ? 136 : 152; return [500 + r * Math.cos(a), 400 + r * Math.sin(a)]; }, 48).slice(0, -1), true),
  bird: hand([...curve((t) => [300 + 200 * t, 300 + 120 * t - 25 * Math.sin(Math.PI * t)], 20), ...curve((t) => [500 + 200 * t, 420 - 120 * t - 25 * Math.sin(Math.PI * t)], 20)]),
  eye: hand([...curve((t) => [300 + 400 * t, 400 - 95 * Math.sin(Math.PI * t)], 50), ...curve((t) => [700 - 400 * t, 400 + 85 * Math.sin(Math.PI * t)], 50).slice(1, -1)], true),
};

describe('formes composées et stickers (lot 6)', () => {
  it('chaque forme, à chaque style : une seule pièce, des réglages qui la changent', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      expect(g.parts, k).toBeUndefined();
      for (const p of g.presets!) expect(cutOf(k, p.set).length, `${k} ${p.name}`).toBeGreaterThan(15);
      const base = cutOf(k);
      for (const p of g.params.filter((x) => x.type === 'range' || x.type === 'steps' || x.type === 'check')) {
        const v = p.key === 'tilt' ? 15 : p.type === 'check' ? (Number(p.def) === Number(p.on) ? p.off : p.on) : Number(p.def) === Number(p.max) ? Number(p.min) : Number(p.max);
        expect(cutOf(k, { [p.key]: v }), `${k} ${p.key}`).not.toBe(base);
      }
    }
  });

  it('chaque geste bouge la forme puis revient au repos ; le cadre ne bouge pas', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      const a = k === 'ring' ? { segs: 6 } : {};
      const rest = cutOf(k, a);
      const ratio = g.ratio(newAnim(g));
      for (const m of g.gestures(newAnim(g))) {
        expect(cutOf(k, a, on(m.id), 0.3), `${k} ${m.id}`).not.toBe(rest);
        if (!m.loop) expect(cutOf(k, a, on(m.id), 1), `${k} ${m.id}`).toBe(rest);
      }
      expect(g.ratio(newAnim(g))).toBe(ratio);
    }
  });

  it('un trait à main levée propose d’abord la bonne forme', () => {
    for (const k of [...KINDS, 'bird', 'eye'] as const) expect(rankOf(STROKES[k])[0], `${k} : ${rankOf(STROKES[k]).join(', ')}`).toBe(k);
  });

  it('ce que le trait règle', () => {
    const read = (k: string, pts: Pt[]) => {
      const g = ALL.find((x) => x.kind === k)!;
      const r = readGesture(pts);
      return g.fromGesture!(newAnim(g), r, extentOf(g.gesture!, r, edges, 30));
    };
    const ring = read('ring', STROKES.ring);
    expect(Number(ring.set.thick)).toBeGreaterThan(0.25);
    expect(Number(ring.set.thick)).toBeLessThan(0.55);
    expect(ring.set.cx).toBeUndefined();
    expect(Math.abs(ring.box.x + ring.box.w / 2 - 500)).toBeLessThan(15);
    expect(read('cross', STROKES.cross).set.tilt).toBe(0);
    const sp = read('speech', STROKES.speech).set;
    // la pointe part vers le bas à gauche
    expect(Number(sp.aim)).toBeGreaterThan(-150);
    expect(Number(sp.aim)).toBeLessThan(-100);
    expect(read('pennant', STROKES.pennant).set.left).toBe(0);
    expect(Math.abs(Number(read('seal', STROKES.seal).set.teeth) - 24)).toBeLessThanOrEqual(2);
    expect(Number(read('balloon', STROKES.balloon).set.string)).toBeGreaterThan(0.2);
    const eye = read('eye', STROKES.eye);
    expect(eye.box.w).toBeCloseTo(400, -1);
    const bird = read('bird', STROKES.bird);
    expect(bird.box.w).toBeGreaterThan(380);
  });
});
