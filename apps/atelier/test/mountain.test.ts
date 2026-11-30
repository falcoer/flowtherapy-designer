import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';

const g = SHAPE_GENERATORS.mountain!;
const none = { each: () => [] };
const cutOf = (a: Record<string, unknown>, part: string, ctx = none, p = 0) => g.cut({ ...newAnim(g), ...a, part } as never, 0, () => p, ctx);

describe('montagne', () => {
  it('chaque style donne ses trois pièces', () => {
    for (const p of g.presets!) {
      const rock = cutOf(p.set, 'rock');
      expect(rock.length, p.name).toBeGreaterThan(40);
      expect(cutOf(p.set, 'shade').length, p.name).toBeGreaterThan(0);
      if (Number(p.set.snow) > 0) expect(cutOf(p.set, 'snow').length, p.name).toBeGreaterThan(40);
      else expect(cutOf(p.set, 'snow'), p.name).toBe('');
    }
  });

  it('la graine change la chaîne, les mêmes réglages redonnent la même', () => {
    expect(cutOf({ seed: 3 }, 'rock')).toBe(cutOf({ seed: 3 }, 'rock'));
    expect(cutOf({ seed: 3 }, 'rock')).not.toBe(cutOf({ seed: 4 }, 'rock'));
  });

  it('surgissement : les sommets sortent du sol dans le même cadre', () => {
    const rise = { each: (id: string) => (id === 'rise' ? [{} as never] : []) };
    const half = cutOf({}, 'rock', rise, 0.3);
    const full = cutOf({}, 'rock', rise, 1);
    expect(full).toBe(cutOf({}, 'rock'));
    expect(half).not.toBe(full);
  });

  it('saisons : la neige fond puis revient', () => {
    const season = { each: (id: string) => (id === 'season' ? [{} as never] : []) };
    const winter = cutOf({}, 'snow', season, 0);
    const summer = cutOf({}, 'snow', season, 0.5);
    expect(winter).toBe(cutOf({}, 'snow'));
    expect(summer.length).toBeLessThan(winter.length);
  });
});
