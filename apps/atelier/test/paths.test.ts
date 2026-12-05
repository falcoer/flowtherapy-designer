import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, readGesture, rankGenerators, type EdgeSet } from '@falcoer/engine-gesture/gesture-match';
import type { Pt } from '../src/model';

const KINDS = ['rule', 'arrow', 'spiral', 'banner', 'road', 'lightning', 'infinity'] as const;
const none = { each: () => [] as never[] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (k: string, a: Record<string, unknown> = {}, ctx: { each: (id: string) => never[] } = none, p = 0) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a } as never, 0, () => p, ctx);
};
const ALL = Object.values(SHAPE_GENERATORS);
const rankOf = (pts: Pt[]) => rankGenerators(ALL, readGesture(pts)).map((c) => c.gen.kind);
/** Un trait à main levée : points tous les 4 px environ, un peu tremblé. */
function hand(pts: Pt[], jitter = 0.6): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n + jitter * Math.sin(out.length * 1.7), y: a.y + ((b.y - a.y) * k) / n + jitter * Math.cos(out.length * 2.3) });
  }
  out.push(pts.at(-1)!);
  return out;
}
const curve = (f: (t: number) => [number, number], n = 60) => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = f(i / n); return { x, y }; });
const edges: EdgeSet = { page: { left: 0, right: 1000, top: 0, bottom: 800 }, margin: { left: 60, right: 940, top: 60, bottom: 740 }, zone: null };

export const STROKES: Record<(typeof KINDS)[number], Pt[]> = {
  rule: hand([{ x: 150, y: 400 }, { x: 850, y: 408 }]),
  arrow: hand(curve((t) => [700 - 450 * Math.cos((Math.PI / 2) * t), 650 - 400 * Math.sin((Math.PI / 2) * t)])),
  spiral: hand(curve((t) => { const a = 3 * 2 * Math.PI * t; const r = 10 + 140 * t; return [500 + r * Math.cos(a), 400 + r * Math.sin(a)]; }, 180)),
  banner: hand(curve((t) => [150 + 700 * t, 380 + 70 * Math.sin(Math.PI * t)])),
  road: hand(curve((t) => [450 + 120 * Math.sin(Math.PI * 1.3 * t), 720 - 560 * t])),
  lightning: hand([{ x: 560, y: 150 }, { x: 440, y: 380 }, { x: 560, y: 400 }, { x: 430, y: 650 }]),
  infinity: hand(curve((t) => { const a = 2 * Math.PI * t; const d = 1 + Math.sin(a) ** 2; return [500 + (260 * Math.cos(a)) / d, 400 + (200 * Math.sin(a) * Math.cos(a)) / d]; }, 120)),
};

describe('traits qui suivent un chemin (lot 4)', () => {
  it('chaque forme, à chaque style : une seule pièce, des réglages qui la changent', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      expect(g.parts, k).toBeUndefined();
      for (const p of g.presets!) expect(cutOf(k, p.set).length, `${k} ${p.name}`).toBeGreaterThan(15);
      const base = cutOf(k);
      for (const p of g.params.filter((x) => x.type === 'range' || x.type === 'steps' || x.type === 'check')) {
        if (p.key === 'seed') continue;
        const v = p.type === 'check' ? (Number(p.def) === Number(p.on) ? p.off : p.on) : Number(p.def) === Number(p.max) ? Number(p.min) : Number(p.max);
        expect(cutOf(k, { [p.key]: v, ...(k === 'lightning' && p.key !== 'forks' ? {} : {}) }), `${k} ${p.key}`).not.toBe(base);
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

  it('un trait à main levée propose d’abord la bonne forme', () => {
    for (const k of KINDS) expect(rankOf(STROKES[k])[0], `${k} : ${rankOf(STROKES[k]).join(', ')}`).toBe(k);
  });

  it('ce que le trait règle', () => {
    const read = (k: string, pts: Pt[]) => {
      const g = SHAPE_GENERATORS[k]!;
      const r = readGesture(pts);
      return g.fromGesture!(newAnim(g), r, extentOf(g.gesture!, r, edges, 30));
    };
    // spirale : trois tours, dans le sens des aiguilles d'une montre, réguliers
    const s = read('spiral', STROKES.spiral).set;
    expect(s.turns).toBe(3);
    expect(s.cw).toBe(1);
    expect(Number(s.tight)).toBeGreaterThan(0.7);
    expect(Number(s.tight)).toBeLessThan(1.4);
    expect(s.cx).toBeUndefined();
    // la spirale couvre le tracé
    const b = read('spiral', STROKES.spiral).box;
    expect(Math.abs(b.x + b.w / 2 - 500)).toBeLessThan(25);
    expect(b.w).toBeGreaterThan(260);
    expect(b.w).toBeLessThan(340);
    // filet : couché ; près des marges il s'y accroche
    const near = hand([{ x: 70, y: 400 }, { x: 930, y: 405 }]);
    const r = read('rule', near);
    expect(r.set.tilt).toBe(0);
    const ext = extentOf(SHAPE_GENERATORS.rule!.gesture!, readGesture(near), edges, 30);
    expect(ext.pins).toEqual({ left: 'margin', right: 'margin' });
    expect(r.box.w).toBeGreaterThan(870);
    // flèche, ruban, route, éclair : le chemin tracé est gardé ; la boîte couvre le trait
    for (const k of ['arrow', 'banner', 'road', 'lightning'] as const) {
      const { set, box } = read(k, STROKES[k]);
      expect(String(set.path).split(';').length, k).toBeGreaterThanOrEqual(4);
      const rb = readGesture(STROKES[k]).bounds;
      expect(box.x, k).toBeLessThanOrEqual(rb.x0 + 1);
      expect(box.x + box.w, k).toBeGreaterThanOrEqual(rb.x1 - 1);
      expect(box.w, k).toBeLessThan((rb.x1 - rb.x0) * 1.6 + 120);
    }
    // éclair : départ, deux brisures, arrivée
    expect(String(read('lightning', STROKES.lightning).set.path).split(';').length).toBe(4);
    // route tracée en montant : elle fuit
    expect(read('road', STROKES.road).set.vanish).toBeGreaterThan(0);
    // infini : couché, boucles égales
    const inf = read('infinity', STROKES.infinity).set;
    expect(inf.tilt).toBe(0);
    expect(inf.balance).toBe(0);
  });

  it('une vague, une montagne, une arche restent devant les chemins', () => {
    const wavy = curve((t) => [100 + 800 * t, 500 - 80 * Math.abs(Math.sin(Math.PI * 3 * t))], 200);
    expect(rankOf(wavy)[0]).toBe('wave');
  });
});
