import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { handlesOf, weightsOf } from '../src/guide-ui';

const withGuide = ['arrow', 'banner', 'road', 'lightning', 'palm', 'blob'];

describe('tracé éditable des formes (Generator.guide)', () => {
  it('les formes qui gardent leur tracé en ont un', () => {
    for (const k of withGuide) expect(SHAPE_GENERATORS[k]!.guide, k).toBeTruthy();
    expect(SHAPE_GENERATORS.mountain!.guide).toBeTruthy();
  });

  it('remettre les mêmes points ne change pas la forme', () => {
    for (const k of withGuide) {
      const g = SHAPE_GENERATORS[k]!;
      const a = newAnim(g);
      const pts = g.guide!.points(a);
      expect(pts.length, k).toBeGreaterThanOrEqual(2);
      const b = { ...a, ...g.guide!.set(a, pts) };
      const back = g.guide!.points(b);
      pts.forEach((p, i) => {
        expect(back[i]!.x, k).toBeCloseTo(p.x, 2);
        expect(back[i]!.y, k).toBeCloseTo(p.y, 2);
      });
      expect(g.guide!.units(b).w, k).toBeCloseTo(g.guide!.units(a).w, 2);
    }
  });

  it('tirer le bout d’une flèche la prolonge (la forme grandit, en unités de la forme)', () => {
    const g = SHAPE_GENERATORS.arrow!;
    const a = newAnim(g);
    const pts = g.guide!.points(a);
    const n = pts.length;
    const end = pts[n - 1]!;
    const prev = pts[n - 2]!;
    const far = pts.map((p, i) => (i === n - 1 ? { x: end.x + (end.x - prev.x) * 10, y: end.y + (end.y - prev.y) * 10 } : p));
    const b = { ...a, ...g.guide!.set(a, far) };
    const [u0, u1] = [g.guide!.units(a), g.guide!.units(b)];
    expect(Math.max(u1.w, u1.h)).toBeGreaterThan(Math.max(u0.w, u0.h));
    expect(g.cut(b, 0, () => 0, { each: () => [] }).length).toBeGreaterThan(10);
  });

  it('un sommet de montagne glissé vers le haut monte', () => {
    const g = SHAPE_GENERATORS.mountain!;
    const a = { ...newAnim(g), count: 2, crest: '0,1,0.5,0.6;1,2,1.4,0.9', span: 2 };
    const pts = g.guide!.points(a);
    const tail = g.guide!.tail!(a);
    expect(pts.length - tail).toBe(2);
    const b = { ...a, ...g.guide!.set(a, pts.map((p, i) => (i === 0 ? { x: p.x, y: p.y - 0.2 } : p))) };
    const h0 = Number(String(a.crest).split(';')[0]!.split(',')[3]);
    const h1 = Number(String(b.crest).split(';')[0]!.split(',')[3]);
    expect(h1).toBeGreaterThan(h0);
    // sans tracé (posée depuis le menu), pas de sommets à glisser : seulement les pieds du chemin
    const fresh = newAnim(g);
    expect(g.guide!.points(fresh).length).toBe(g.guide!.tail!(fresh));
  });

  it('poignées : les bouts et les coudes, les voisins suivent en douceur', () => {
    const P = [...Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 0 })), ...Array.from({ length: 20 }, (_, i) => ({ x: 200, y: (i + 1) * 10 }))];
    const H = handlesOf(P, false);
    expect(H[0]).toBe(0);
    expect(H.at(-1)).toBe(P.length - 1);
    expect(H).toContain(19);
    const w = weightsOf(P.length, H, H.length - 1, false);
    expect(w.at(-1)).toBe(1);
    expect(w[0]).toBe(0);
    expect(w[30]!).toBeGreaterThan(0);
    expect(w[30]!).toBeLessThan(1);
    const C = Array.from({ length: 64 }, (_, i) => ({ x: 100 * Math.cos((i / 64) * 2 * Math.PI), y: 100 * Math.sin((i / 64) * 2 * Math.PI) }));
    expect(handlesOf(C, true).length).toBeGreaterThanOrEqual(4);
  });
});
