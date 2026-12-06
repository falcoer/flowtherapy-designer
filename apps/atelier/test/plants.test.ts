import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, readGesture, rankGenerators, type EdgeSet } from '@falcoer/engine-gesture/gesture-match';
import type { Pt } from '../src/model';

const KINDS = ['tree', 'fir', 'palm', 'cactus', 'flower', 'sun', 'lotus'] as const;
const none = { each: () => [] as never[] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (k: string, a: Record<string, unknown> = {}, ctx: { each: (id: string) => never[] } = none, p = 0) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a } as never, 0, () => p, ctx);
};
const ALL = Object.values(SHAPE_GENERATORS);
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
const ring = (n: number, f: (t: number) => number, cx = 500, cy = 400) => curve((t) => { const a = 2 * Math.PI * t; return [cx + f(a) * Math.cos(a), cy + f(a) * Math.sin(a)]; }, 240).slice(0, -1);

export const STROKES: Record<(typeof KINDS)[number], Pt[]> = {
  tree: hand(P([[500, 735], [504, 300]])),
  fir: hand(P([[500, 735], [370, 680], [630, 620], [400, 540], [600, 480], [440, 400], [560, 350], [500, 280]])),
  palm: hand(curve((t) => [480 + 110 * t * t, 735 - 420 * t])),
  cactus: hand(P([[500, 735], [500, 560], [420, 560], [420, 460]])),
  flower: hand(ring(6, (a) => 100 + 35 * Math.cos(6 * a)), true),
  sun: hand(curve((t) => { const i = Math.round(t * 24); const a = (2 * Math.PI * i) / 24; const r = i % 2 ? 100 : 150; return [500 + r * Math.cos(a), 400 + r * Math.sin(a)]; }, 24).slice(0, -1), true),
  lotus: hand(P([[500, 600], [360, 430], [440, 470], [440, 320], [482, 420], [500, 280], [518, 420], [560, 320], [560, 470], [640, 430]]), true),
};

describe('végétaux (lot 5)', () => {
  it('chaque forme, à chaque style : une seule pièce, des réglages qui la changent', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      // chaque végétal se pose en pièces, et le réglage Détail va de 1 à 3
      expect(g.parts?.length, k).toBeGreaterThanOrEqual(2);
      expect(g.params.find((x) => x.key === 'detail'), k).toMatchObject({ min: 1, max: 3, def: 2 });
      for (const p of g.presets!) expect(cutOf(k, p.set).length, `${k} ${p.name}`).toBeGreaterThan(30);
      const base = cutOf(k);
      for (const p of g.params.filter((x) => x.type === 'range' || x.type === 'steps' || x.type === 'check')) {
        // Trait n'agit que sur les styles à traits ; Visible est vérifié avec les briques
        if (p.key === 'seed' || p.key === 'line') continue;
        const v = p.key === 'tilt' ? 15 : p.type === 'check' ? (Number(p.def) === Number(p.on) ? p.off : p.on) : Number(p.def) === Number(p.max) ? Number(p.min) : Number(p.max);
        expect(cutOf(k, { [p.key]: v }), `${k} ${p.key}`).not.toBe(base);
      }
    }
  });

  it('végétaux en pièces : chaque pièce dessinée, chaque niveau de détail différent', () => {
    const PARTS: Record<string, string[]> = { tree: ['trunk', 'foliage'], fir: ['trunk', 'foliage'], palm: ['trunk', 'fronds', 'nuts'], cactus: ['body', 'spines', 'flower'], flower: ['stem', 'petals', 'petals2', 'petals3', 'heart', 'seeds'], sun: ['rays', 'disc', 'core'], lotus: ['leaves', 'back', 'outer', 'middle', 'center'] };
    for (const k of KINDS) {
      expect(SHAPE_GENERATORS[k]!.parts!.map((x) => x.id), k).toEqual(PARTS[k]);
      const full = { stem: 1, leaves: 1 };
      // au détail 3, chaque pièce est dessinée (les rangs et les graines n'arrivent qu'avec le détail)
      for (const id of PARTS[k]!) expect(cutOf(k, { ...full, part: id, detail: 3 }).length, `${k} ${id}`).toBeGreaterThan(30);
      const whole = [1, 2, 3].map((detail) => cutOf(k, { ...full, detail }));
      expect(new Set(whole).size, k).toBe(3);
    }
  });

  it('palmier en pièces : chacune sa découpe, la forme entière sans pièce, les noix retirées', () => {
    const whole = cutOf('palm');
    const trunk = cutOf('palm', { part: 'trunk' });
    const fronds = cutOf('palm', { part: 'fronds' });
    const nuts = cutOf('palm', { part: 'nuts' });
    for (const c of [trunk, fronds, nuts]) expect(c.length).toBeGreaterThan(30);
    expect(new Set([whole, trunk, fronds, nuts]).size).toBe(4);
    expect(cutOf('palm', { part: 'nuts', nuts: 0 })).toBe('');
    expect(cutOf('palm', { part: 'leaf' })).toBe('');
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
    // un tronc qui finit en boucle : un arbre au grand houppier
    const loop = [...STROKES.tree, ...curve((t) => [504 + 90 * Math.sin(2 * Math.PI * t), 300 - 90 * (1 - Math.cos(2 * Math.PI * t))], 60)];
    expect(rankOf(loop)[0]).toBe('tree');
  });

  it('ce que le trait règle ; les plantes se posent sur la marge basse', () => {
    const read = (k: string, pts: Pt[]) => {
      const g = SHAPE_GENERATORS[k]!;
      const r = readGesture(pts);
      const ext = extentOf(g.gesture!, r, edges, 30);
      return { ...g.fromGesture!(newAnim(g), r, ext), ext };
    };
    for (const k of ['tree', 'fir', 'palm', 'cactus'] as const) {
      const { box, ext } = read(k, STROKES[k]);
      expect(ext.pins.bottom, k).toBe('margin');
      expect(box.y + box.h, k).toBeCloseTo(740, 0);
      // le sommet de la forme au sommet du trait
      expect(Math.abs(box.y - readGesture(STROKES[k]).bounds.y0), k).toBeLessThan(12);
    }
    expect(read('fir', STROKES.fir).set.tiers).toBe(3);
    expect(read('cactus', STROKES.cactus).set).toMatchObject({ armL: 1, armR: 0 });
    expect(String(read('palm', STROKES.palm).set.path).split(';').length).toBeGreaterThan(8);
    expect(read('flower', STROKES.flower).set.petals).toBe(6);
    expect(read('sun', STROKES.sun).set.rays).toBe(12);
    expect(read('lotus', STROKES.lotus).set.petals).toBe(5);
  });
});
