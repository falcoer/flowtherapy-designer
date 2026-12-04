import { describe, expect, it } from 'vitest';
import { GENERATORS } from '../src/stickers';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, rankGenerators, readGesture } from '@falcoer/engine-gesture/gesture-match';

const ALL = [...GENERATORS, ...Object.values(SHAPE_GENERATORS)];
const none = { each: () => [] };
const edges = { page: { left: 0, right: 1100, top: 0, bottom: 600 }, margin: null, zone: null };
/** Polyligne à main levée passant par des sommets. */
const poly = (vs: Array<[number, number]>, per = 12) =>
  vs.flatMap(([x, y], i) => {
    if (!i) return [{ x, y }];
    const [x0, y0] = vs[i - 1]!;
    return Array.from({ length: per }, (_, k) => ({ x: x0 + ((x - x0) * (k + 1)) / per + 0.8 * Math.sin(i * 3 + k), y: y0 + ((y - y0) * (k + 1)) / per + 0.8 * Math.cos(i * 2 + k) }));
  });
/** Une ligne de toits : des paliers à des hauteurs inégales, reliés par des murs d'aplomb. */
const roofs = () => {
  const v: Array<[number, number]> = [[100, 400]];
  let x = 100;
  for (const h of [300, 180, 240, 120, 260, 200, 90, 220, 280]) {
    v.push([x, h]);
    x += 85;
    v.push([x, h]);
  }
  v.push([x, 400]);
  return poly(v);
};
/** Des créneaux réguliers entre trois tours. */
const crenels = () => {
  const v: Array<[number, number]> = [[100, 400], [100, 300]];
  let x = 100;
  const tower = () => {
    v.push([x, 160]);
    x += 70;
    v.push([x, 160], [x, 300]);
  };
  const teeth = () => {
    for (let i = 0; i < 8; i++) {
      v.push([x, 300]);
      x += 25;
      v.push([x, 300], [x, 275]);
      x += 25;
      v.push([x, 275], [x, 300]);
    }
  };
  tower();
  teeth();
  tower();
  teeth();
  tower();
  v.push([x, 400]);
  return poly(v, 6);
};
/** Une lisière : beaucoup de petites cimes sur une colline. */
const treeline = () =>
  Array.from({ length: 600 }, (_, i) => {
    const t = i / 599;
    return { x: 100 + 900 * t, y: 300 - 60 * Math.sin(Math.PI * t) - 25 * Math.abs(Math.sin(Math.PI * 14 * t)) ** 0.7 + 1.2 * Math.sin(i) };
  });

describe('lignes d’horizon : ville, rempart, forêt lointaine', () => {
  it('chaque style donne ses pièces, la graine change le tirage', () => {
    for (const kind of ['city', 'rampart', 'forest']) {
      const g = SHAPE_GENERATORS[kind]!;
      for (const p of g.presets!) {
        const a = { ...newAnim(g), ...p.set };
        expect(g.cut({ ...a, part: g.parts![g.parts!.length - 1]!.id === 'front' ? 'front' : g.parts![0]!.id } as never, 0, () => 1, none).length, `${kind} ${p.name}`).toBeGreaterThan(40);
        expect(Number.isFinite(g.ratio(a)) && g.ratio(a) > 0.3).toBe(true);
      }
      const cut = (seed: number) => g.cut({ ...newAnim(g), seed, part: g.parts![0]!.id === 'back' ? 'front' : g.parts![0]!.id } as never, 0, () => 1, none);
      expect(cut(3)).toBe(cut(3));
      expect(cut(3)).not.toBe(cut(4));
    }
  });

  it('un trait en marches propose la ville, des créneaux le rempart, une lisière la forêt', () => {
    expect(rankGenerators(ALL, readGesture(roofs()))[0]!.gen.kind).toBe('city');
    expect(rankGenerators(ALL, readGesture(crenels()))[0]!.gen.kind).toBe('rampart');
    expect(rankGenerators(ALL, readGesture(treeline()))[0]!.gen.kind).toBe('forest');
    // une vague de trois bosses reste une vague
    const wave = Array.from({ length: 200 }, (_, i) => ({ x: 100 + 800 * (i / 199), y: 500 - 80 * Math.abs(Math.sin(Math.PI * 3 * (i / 199))) }));
    expect(rankGenerators(ALL, readGesture(wave))[0]!.gen.kind).toBe('wave');
  });

  it('la ville tirée d’un tracé : un immeuble par toit, son toit glissable', () => {
    const g = SHAPE_GENERATORS.city!;
    const read = readGesture(roofs());
    const { set, box } = g.fromGesture!(newAnim(g), read, extentOf(g.gesture!, read, edges, 10));
    expect(set.count).toBe(9);
    expect(box.y + box.h).toBeCloseTo(600, 0);
    const a = { ...newAnim(g), ...set };
    const all = g.guide!.points(a);
    const pts = all.slice(0, all.length - g.guide!.tail!(a));
    expect(pts).toHaveLength(9);
    // le plus haut toit du tracé (le 7e) est le plus haut point
    expect(pts.reduce((k, p, i) => (p.y < pts[k]!.y ? i : k), 0)).toBe(6);
    const moved = pts.map((p, i) => (i === 0 ? { x: p.x, y: p.y - 0.2 } : p));
    const b = { ...a, ...g.guide!.set(a, [...moved, ...all.slice(pts.length)]) };
    const back = g.guide!.points(b);
    expect(back[0]!.y).toBeLessThan(pts[0]!.y);
  });

  it('le rempart tiré d’un tracé : trois tours, les dents lues ; tours et mur glissables', () => {
    const g = SHAPE_GENERATORS.rampart!;
    const read = readGesture(crenels());
    const { set } = g.fromGesture!(newAnim(g), read, extentOf(g.gesture!, read, edges, 10));
    expect(set.towers).toBe(3);
    const a = { ...newAnim(g), ...set };
    const all = g.guide!.points(a);
    const pts = all.slice(0, all.length - g.guide!.tail!(a));
    expect(pts).toHaveLength(4);
    const higher = g.guide!.set(a, all.map((p, i) => (i === 3 ? { x: p.x, y: p.y - 0.1 } : p)));
    expect(Number(higher.wallH)).toBeGreaterThan(Number(set.wallH));
    expect(g.cut({ ...a, part: 'stone' } as never, 0, () => 1, none).length).toBeGreaterThan(100);
  });

  it('la forêt tirée d’un tracé suit l’enveloppe ; poivrières seulement dans la pièce Toits', () => {
    const g = SHAPE_GENERATORS.forest!;
    const read = readGesture(treeline());
    const { set } = g.fromGesture!(newAnim(g), read, extentOf(g.gesture!, read, edges, 10));
    const a = { ...newAnim(g), ...set };
    const pts = g.guide!.points(a);
    expect(pts.length).toBeGreaterThan(4);
    // la colline du tracé : le milieu plus haut que les bouts
    expect(pts[Math.floor(pts.length / 2)]!.y).toBeLessThan(pts[0]!.y);
    const r = SHAPE_GENERATORS.rampart!;
    expect(r.cut({ ...newAnim(r), roof: 'crenel', part: 'roofs' } as never, 0, () => 1, none)).toBe('');
    expect(r.cut({ ...newAnim(r), roof: 'cone', part: 'roofs' } as never, 0, () => 1, none).length).toBeGreaterThan(20);
  });

  it('gestes : construction, lumières, surgissement, vent changent la découpe', () => {
    const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
    const c = SHAPE_GENERATORS.city!;
    const ca = { ...newAnim(c), part: 'body' } as never;
    expect(c.cut(ca, 0, () => 0.3, on('rise'))).not.toBe(c.cut(ca, 0, () => 1, none));
    const cw = { ...newAnim(c), part: 'windows' } as never;
    expect(c.cut(cw, 0, () => 0.4, on('lights'))).not.toBe(c.cut(cw, 0, () => 1, none));
    const f = SHAPE_GENERATORS.forest!;
    const fa = { ...newAnim(f), part: 'front' } as never;
    expect(f.cut(fa, 0, () => 0.25, on('wind'))).not.toBe(f.cut(fa, 0, () => 1, none));
  });
});

describe('ville : rues', () => {
  it('les rues se creusent aussi entre les immeubles d’un tracé, sans s’ajouter à chaque reprise du squelette', () => {
    const g = SHAPE_GENERATORS.city!;
    const traced = { ...newAnim(g), crest: '0,1,1;1,2,2;2,3,1.5', count: 3, span: 3, deep: 0.2, roofs: 0, tiers: 0, spires: 0, windows: 0 };
    const body = (a: object) => g.cut({ ...a, part: 'body' } as never, 0, () => 1, none);
    const streets = { ...traced, gap: 0.6 };
    expect(body(streets)).not.toBe(body(traced));
    const once = { ...streets, ...g.guide!.set(streets, g.guide!.points(streets)) };
    expect(once.crest).toBe(traced.crest);
    expect(body(once)).toBe(body(streets));
  });
});
