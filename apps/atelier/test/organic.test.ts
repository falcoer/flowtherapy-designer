import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { readGesture, rankGenerators } from '@falcoer/engine-gesture/gesture-match';
import type { Pt } from '../src/model';

const KINDS = ['blob', 'heart', 'drop', 'leaf', 'moon', 'semicircle', 'parallelogram'] as const;
const none = { each: () => [] as never[] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (k: string, a: Record<string, unknown> = {}, ctx: { each: (id: string) => never[] } = none, p = 0) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a } as never, 0, () => p, ctx);
};
const ALL = Object.values(SHAPE_GENERATORS);
const rankOf = (pts: Pt[]) => rankGenerators(ALL, readGesture(pts)).map((c) => c.gen.kind);

/** Un contour fermé dessiné à la main : repris à pas presque égal, légèrement tremblé. */
function hand(pts: Pt[], jitter = 0.6): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i]!, pts[(i + 1) % pts.length]!];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n + jitter * Math.sin(out.length * 1.7), y: a.y + ((b.y - a.y) * k) / n + jitter * Math.cos(out.length * 2.3) });
  }
  return out;
}
const at = (cx: number, cy: number, k: number, f: (t: number) => [number, number], n = 120) => Array.from({ length: n }, (_, i) => {
  const [x, y] = f((2 * Math.PI * i) / n);
  return { x: cx + k * x, y: cy + k * y };
});

describe('surfaces libres (lot 3)', () => {
  it('chaque forme, à chaque style : une seule pièce, des réglages qui la changent', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      expect(g.parts, k).toBeUndefined();
      expect(g.gesture?.input, k).toBe('closed');
      for (const p of g.presets!) expect(cutOf(k, p.set).length, `${k} ${p.name}`).toBeGreaterThan(30);
      const base = cutOf(k);
      for (const p of g.params.filter((x) => x.type === 'range' || x.type === 'steps')) {
        const v = Number(p.def) === Number(p.max) ? Number(p.min) : Number(p.max);
        if (k === 'blob' && p.key === 'seed') continue;
        expect(cutOf(k, { [p.key]: v }), `${k} ${p.key}`).not.toBe(base);
      }
    }
  });

  it('chaque geste bouge la forme puis revient au repos ; le cadre ne bouge pas', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      const rest = cutOf(k);
      const ratio = g.ratio(newAnim(g));
      for (const m of g.gestures(newAnim(g))) {
        expect(cutOf(k, {}, on(m.id), 0.25), `${k} ${m.id}`).not.toBe(rest);
        if (!m.loop) expect(cutOf(k, {}, on(m.id), 1), `${k} ${m.id}`).toBe(rest);
      }
      expect(g.ratio(newAnim(g))).toBe(ratio);
    }
  });

  it('les anciennes pièces sont vides', () => {
    for (const k of KINDS) expect(cutOf(k, { part: 'shade' })).toBe('');
  });

  it('un tracé à main levée propose d’abord la bonne forme', () => {
    const heart = at(400, 300, 6, (t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    // goutte : un cercle et sa pointe en haut
    const drop: Pt[] = [{ x: 400, y: 150 }, ...Array.from({ length: 50 }, (_, i) => { const a = -Math.PI / 2 + 0.55 + ((2 * Math.PI - 1.1) * i) / 49; return { x: 400 + 70 * Math.cos(a), y: 300 + 70 * Math.sin(a) }; })];
    // feuille : deux arcs entre deux pointes
    const leaf = at(400, 300, 1, (t) => [70 * Math.sin(t) * Math.abs(Math.sin(t)) ** 0.0, 140 * Math.cos(t)]).map((p, i, all) => {
      const t = (2 * Math.PI * i) / all.length;
      return { x: 400 + 60 * Math.sin(t) * Math.pow(Math.abs(Math.sin(t)), 0.6), y: p.y };
    });
    // croissant : l'arc du grand disque hors du disque d'ombre, puis l'arc de l'ombre en retour (ouvert à droite)
    const moon: Pt[] = [];
    const [c1, c2, r1, r2] = [{ x: 400, y: 300 }, { x: 450, y: 290 }, 100, 92];
    for (let i = 0; i < 120; i++) {
      const a = (2 * Math.PI * i) / 120;
      const p = { x: c1.x + r1 * Math.cos(a), y: c1.y + r1 * Math.sin(a) };
      if (Math.hypot(p.x - c2.x, p.y - c2.y) > r2) moon.push(p);
    }
    // de l'angle le plus haut au plus bas en passant par la gauche
    moon.sort((p, q) => Math.atan2(p.y - c1.y, -(p.x - c1.x)) - Math.atan2(q.y - c1.y, -(q.x - c1.x)));
    const back: Pt[] = [];
    for (let i = 0; i < 120; i++) {
      const a = (2 * Math.PI * i) / 120;
      const p = { x: c2.x + r2 * Math.cos(a), y: c2.y + r2 * Math.sin(a) };
      if (Math.hypot(p.x - c1.x, p.y - c1.y) < r1) back.push(p);
    }
    back.sort((p, q) => Math.atan2(q.y - c2.y, -(q.x - c2.x)) - Math.atan2(p.y - c2.y, -(p.x - c2.x)));
    moon.push(...back);
    const half = [...Array.from({ length: 50 }, (_, i) => { const a = Math.PI + (Math.PI * i) / 49; return { x: 400 + 100 * Math.cos(a), y: 320 + 100 * Math.sin(a) }; })];
    const para = hand([{ x: 330, y: 250 }, { x: 530, y: 250 }, { x: 470, y: 350 }, { x: 270, y: 350 }]);
    const blob = at(400, 300, 1, (t) => [(90 + 18 * Math.sin(3 * t) + 10 * Math.sin(5 * t + 1)) * Math.cos(t), (80 + 18 * Math.sin(3 * t) + 10 * Math.sin(5 * t + 1)) * Math.sin(t)]);
    const cases: Array<[string, Pt[]]> = [
      ['heart', hand(heart)],
      ['drop', hand(drop)],
      ['leaf', hand(leaf)],
      ['moon', hand(moon)],
      ['semicircle', hand(half)],
      ['parallelogram', para],
      ['blob', hand(blob)],
    ];
    for (const [k, pts] of cases) expect(rankOf(pts)[0], `${k} : ${rankOf(pts).join(', ')}`).toBe(k);
    // une feuille fine tracée en biais reste une feuille (la part remplie se mesure dans ses axes)
    const slim = at(0, 0, 1, (t) => [40 * Math.sin(t) * Math.pow(Math.abs(Math.sin(t)), 0.6), 140 * Math.cos(t)]).map((p) => ({ x: 400 + (p.x - p.y) * Math.SQRT1_2, y: 300 + (p.x + p.y) * Math.SQRT1_2 }));
    expect(rankOf(hand(slim))[0], rankOf(hand(slim)).join(', ')).toBe('leaf');
    // ce que le tracé règle : formes droites, biais du parallélogramme, contour de la tache
    const read = (k: string, pts: Pt[]) => {
      const g = SHAPE_GENERATORS[k]!;
      const r = readGesture(pts);
      return g.fromGesture!(newAnim(g), r, { ...r.bounds, pins: {} });
    };
    for (const [k, pts] of cases.filter(([k]) => ['heart', 'drop', 'leaf', 'moon', 'semicircle'].includes(k))) expect(Math.abs(Number(read(k, pts).set.tilt ?? 0)), k).toBeLessThanOrEqual(15);
    expect(read('parallelogram', para).set.slant).toBeCloseTo(0.6, 1);
    expect(String(read('blob', hand(blob)).set.outline).split(';').length).toBe(64);
    // la boîte couvre le tracé
    const b = read('heart', hand(heart)).box;
    const r = readGesture(hand(heart)).bounds;
    expect(Math.abs(b.x + b.w / 2 - (r.x0 + r.x1) / 2)).toBeLessThan(2);
    expect(b.w / (r.x1 - r.x0)).toBeGreaterThan(0.8);
    expect(b.w / (r.x1 - r.x0)).toBeLessThan(1.25);
  });
});
