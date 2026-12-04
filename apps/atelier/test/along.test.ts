import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, readGesture } from '@falcoer/engine-gesture/gesture-match';
import { basePoints } from '@falcoer/engine-surfaces/along';

const none = { each: () => [] };
const edges = { page: { left: 0, right: 1100, top: 0, bottom: 600 }, margin: null, zone: null };
/** Une ligne de sommets posée sur une pente : le pied monte de gauche à droite. */
const slope = (n: number, rise: number) =>
  Array.from({ length: 200 }, (_, i) => {
    const t = i / 199;
    const x = 100 + 800 * t;
    const foot = 500 - rise * t;
    return { x, y: foot - 60 * Math.abs(Math.sin(Math.PI * n * t)) };
  });

describe('formes posées sur un chemin', () => {
  it('un trait droit garde un pied droit', () => {
    const g = SHAPE_GENERATORS.mountain!;
    const read = readGesture(slope(3, 0));
    const { set } = g.fromGesture!(newAnim(g), read, extentOf(g.gesture!, read, edges, 10));
    expect(basePoints({ ...newAnim(g), ...set })).toEqual([]);
  });

  for (const id of ['mountain', 'forest', 'wave']) {
    it(`${id} sur une pente : le chemin se lit, la découpe se courbe, la boîte grandit`, () => {
      const g = SHAPE_GENERATORS[id]!;
      const read = readGesture(slope(4, 200));
      const flatRead = readGesture(slope(4, 0));
      const ext = extentOf(g.gesture!, read, edges, 10);
      const r = g.fromGesture!(newAnim(g), read, ext);
      const a = { ...newAnim(g), ...r.set };
      const P = basePoints(a);
      expect(P.length).toBeGreaterThan(2);
      // le pied monte vers la droite : la fin est plus haute (plus négative) que le début
      expect(P.at(-1)![1]).toBeLessThan(P[0]![1] - 0.05);
      const flat = g.fromGesture!(newAnim(g), flatRead, extentOf(g.gesture!, flatRead, edges, 10));
      expect(r.box.h).toBeGreaterThan(flat.box.h);
      const straight = g.cut({ ...a, base: '' }, 0, () => 0, none);
      expect(g.cut(a, 0, () => 0, none)).not.toBe(straight);
    });
  }

  it('les poignées du pied reprennent le chemin au squelette', () => {
    const g = SHAPE_GENERATORS.city!;
    const a = newAnim(g);
    const pts = g.guide!.points(a);
    const tail = g.guide!.tail!(a);
    expect(tail).toBeGreaterThanOrEqual(3);
    const r0 = g.ratio(a);
    // la poignée du milieu du pied monte : le chemin fait une colline
    const mid = pts.length - tail + Math.floor(tail / 2);
    const b = { ...a, ...g.guide!.set(a, pts.map((p, i) => (i === mid ? { x: p.x, y: p.y - 0.2 } : p))) };
    const P = basePoints(b);
    expect(P.length).toBe(tail);
    expect(Math.min(...P.map((p) => p[1]))).toBeLessThan(-0.01);
    // les bouts restent aux bords de la forme
    expect(P[0]![0]).toBe(0);
    expect(P.at(-1)![0]).toBe(1);
    // la forme grandit en hauteur : le rapport largeur/hauteur baisse
    expect(g.ratio(b)).toBeLessThan(r0);
    expect(g.cut(b, 0, () => 0, none).length).toBeGreaterThan(20);
  });
});
