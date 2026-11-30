import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS, valueOf } from '../src/anim';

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

  it('lumière de la scène : l’ombre et le reflet tournent avec la lampe', () => {
    const lamp = (x: number, y: number) => ({ each: () => [], light: { x, y } });
    const def = cutOf({}, 'shade');
    expect(cutOf({}, 'shade', lamp(-0.4472, -0.8944))).toBe(def);
    expect(cutOf({}, 'shade', lamp(0.7071, -0.7071))).not.toBe(def);
    expect(cutOf({}, 'light', lamp(0, 1))).not.toBe(cutOf({}, 'light'));
    expect(cutOf({ lightFrom: 'left' }, 'shade', lamp(1, 0))).toBe(def);
    // la forme du nuage ne change pas
    expect(cutOf({}, 'body', lamp(1, 0))).toBe(cutOf({}, 'body'));
  });
  it('un ancien document en miroir affiche « Droite » dans le choix de la lumière', () => {
    const g = SHAPE_GENERATORS.cloud;
    const p = g.params.find((x) => x.key === 'lightFrom')!;
    expect(valueOf(p, { kind: g.kind, mirror: 1 } as never)).toBe('right');
    expect(valueOf(p, newAnim(g))).toBe('lamp');
    expect(valueOf(p, { ...newAnim(g), mirror: 1, lightFrom: 'lamp' })).toBe('lamp');
  });
});
