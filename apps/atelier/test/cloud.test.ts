import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';

const g = SHAPE_GENERATORS.cloud!;
const none = { each: () => [] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (a: Record<string, unknown>, part: string, ctx = none, p = 0) => g.cut({ ...newAnim(g), ...a, part } as never, 0, () => p, ctx);

describe('nuage', () => {
  it('chaque style donne le nuage, et l’ombre ou le reflet quand il en a', () => {
    for (const p of g.presets!) {
      expect(cutOf(p.set, 'body').length, p.name).toBeGreaterThan(40);
      if (Number(p.set.shade) > 0) expect(cutOf(p.set, 'shade').length, p.name).toBeGreaterThan(20);
      else expect(cutOf(p.set, 'shade'), p.name).toBe('');
      if (Number(p.set.light) > 0) expect(cutOf(p.set, 'light').length, p.name).toBeGreaterThan(20);
    }
  });

  it('graine, bouffées et base plate changent le nuage ; mêmes réglages, même nuage', () => {
    const base = cutOf({}, 'body');
    expect(cutOf({}, 'body')).toBe(base);
    expect(cutOf({ seed: 2 }, 'body')).not.toBe(base);
    expect(cutOf({ puffs: 20 }, 'body')).not.toBe(base);
    expect(cutOf({ flat: 0 }, 'body')).not.toBe(base);
  });

  it('respiration et formation bougent dans le même cadre et reviennent au repos', () => {
    const rest = cutOf({}, 'body');
    expect(cutOf({}, 'body', on('breathe'), 0.25)).not.toBe(rest);
    expect(cutOf({}, 'body', on('form'), 0.3)).not.toBe(rest);
    expect(cutOf({}, 'body', on('form'), 1)).toBe(rest);
    expect(cutOf({}, 'body', on('form'), 0)).toBe('');
  });

  it('une seule pièce : relief et bord se calculent dans l’atelier, les anciennes ombre et reflet restent vides', () => {
    expect(SHAPE_GENERATORS.cloud.parts).toBeUndefined();
    expect(SHAPE_GENERATORS.cloud.params.some((x) => ['shade', 'light', 'lightFrom'].includes(x.key))).toBe(false);
    expect(cutOf({}, 'shade')).toBe('');
    expect(cutOf({}, 'light')).toBe('');
    expect(cutOf({}, 'body').length).toBeGreaterThan(30);
  });

});
