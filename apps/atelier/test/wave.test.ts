import { describe, expect, it } from 'vitest';
import { animCut, animRatio, generatorOf, newAnim, setAnimTiming, SHAPE_GENERATORS } from '../src/anim';
import type { Act, Anim } from '@falcoer/shape-kit/kit';

const wave = SHAPE_GENERATORS.wave!;
const cutOf = (a: Anim, part?: string) => wave.cut(part ? { ...a, part } : a, 0, () => 0, { each: () => [] });

describe('vague paramétrable', () => {
  it('se retrouve par sa sorte et se pose sans geste', () => {
    expect(generatorOf('wave')).toBe(wave);
    const a = newAnim(wave);
    expect(wave.gestures(a).every((g) => g.start === false)).toBe(true);
  });

  it('chaque style donne de l’eau, et l’écume ou les lignes demandées', () => {
    for (const ps of wave.presets!) {
      const a = newAnim(wave, ps.set);
      expect(cutOf(a, 'water').length, ps.name).toBeGreaterThan(50);
      if (a.foam !== 'none') expect(cutOf(a, 'foam').length, ps.name).toBeGreaterThan(20);
      if (a.lines !== 'none') expect(cutOf(a, 'lines').length, ps.name).toBeGreaterThan(20);
      expect(Number.isFinite(wave.ratio(a)) && wave.ratio(a) > 0).toBe(true);
    }
  });

  it('plus de vagues, plus large ; la graine change la suite', () => {
    const a = newAnim(wave);
    expect(wave.ratio({ ...a, count: 8 })).toBeGreaterThan(wave.ratio({ ...a, count: 2 }));
    expect(cutOf({ ...a, seed: 2 }, 'water')).not.toBe(cutOf(a, 'water'));
    expect(cutOf({ ...a, foam: 'none' }, 'foam')).toBe('');
  });

  it('écumes ramifiées : griffes, serres, dentelle, irrégulières et reproductibles', () => {
    const a = newAnim(wave, wave.presets!.find((p) => p.id === 'kanagawa')!.set);
    expect(a.foam).toBe('claws');
    const rings = (s: string) => (s.match(/M/g) ?? []).length;
    for (const foam of ['claws', 'talons', 'lace']) {
      const b = { ...a, foam };
      const f = cutOf(b, 'foam');
      expect(f.length, foam).toBeGreaterThan(200);
      expect(cutOf(b, 'foam'), foam).toBe(f);
      // une autre graine d'écume redessine l'écume
      expect(cutOf({ ...b, foamSeed: 5 }, 'foam'), foam).not.toBe(f);
    }
    const c = { ...a, foam: 'claws' };
    expect(cutOf({ ...c, foamJ: 0 }, 'foam')).not.toBe(cutOf({ ...c, foamJ: 1 }, 'foam'));
    // plus de ramification, plus de contour
    expect(cutOf({ ...c, foamR: 1 }, 'foam').length).toBeGreaterThan(cutOf({ ...c, foamR: 0 }, 'foam').length);
    expect(rings(cutOf(c, 'foam'))).toBeGreaterThan(0);
    // seconde teinte : le dessous des langues, seulement pour les écumes ramifiées
    expect(cutOf(c, 'foamShade').length).toBeGreaterThan(100);
    expect(cutOf({ ...c, foam: 'volute' }, 'foamShade')).toBe('');
  }, 60000);

  it('la découpe reste dans sa boîte', () => {
    const a = newAnim(wave);
    const nums = cutOf(a).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(-0.001);
    expect(Math.max(...nums)).toBeLessThanOrEqual(1.001);
  });

  it('houle et défilement bouclent sans saut', () => {
    setAnimTiming({ period: 1, count: 4 });
    const base = newAnim(wave);
    for (const g of ['swell', 'roll']) {
      const cycle = wave.gestures(base).find((x) => x.id === g)!.cycle!;
      const act: Act = { id: 'x', g, at: 0, len: cycle * 2, cycle };
      const a = { ...base, acts: [act] };
      const rest = animCut({ ...base, acts: [] }, 0);
      expect(animCut(a, 0), g).toBe(rest);
      expect(animCut(a, cycle), g).toBe(rest);
      expect(animCut(a, cycle / 4), g).not.toBe(rest);
    }
    expect(animRatio(base)).toBe(wave.ratio(base));
  });
});
