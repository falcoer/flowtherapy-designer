import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';

const g = SHAPE_GENERATORS.arch!;
const none = { each: () => [] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (a: Record<string, unknown>, part: string, ctx: { each: (id: string) => never[]; light?: { x: number; y: number } } = none, p = 0) =>
  g.cut({ ...newAnim(g), ...a, part } as never, 0, () => p, ctx);

describe('arche', () => {
  it('chaque style donne la pierre ; claveaux et clé quand il en a', () => {
    for (const p of g.presets!) {
      expect(cutOf(p.set, 'stone').length, p.name).toBeGreaterThan(40);
      if (Number(p.set.stones) > 0) expect(cutOf(p.set, 'stones').length, p.name).toBeGreaterThan(40);
      else expect(cutOf(p.set, 'stones'), p.name).toBe('');
      if (Number(p.set.key) > 0) expect(cutOf(p.set, 'key').length, p.name).toBeGreaterThan(20);
      else expect(cutOf(p.set, 'key'), p.name).toBe('');
      expect(cutOf(p.set, 'shade').length, p.name).toBeGreaterThan(20);
    }
  });

  it('voûte, pointe, piliers, mur et pleine changent l’arche ; mêmes réglages, même arche', () => {
    const base = cutOf({}, 'stone');
    expect(cutOf({}, 'stone')).toBe(base);
    for (const k of [{ rise: 0.9 }, { point: 1 }, { legs: 0.8 }, { thick: 0.9 }, { wall: 1 }, { filled: 1 }]) expect(cutOf(k, 'stone'), JSON.stringify(k)).not.toBe(base);
    expect(cutOf({ wear: 0.8, seed: 2 }, 'stones')).not.toBe(cutOf({ wear: 0.8 }, 'stones'));
  });

  it('les proportions suivent les réglages : piliers plus hauts, arche plus haute', () => {
    expect(g.ratio(newAnim(g, { legs: 0.9 }))).toBeLessThan(g.ratio(newAnim(g)));
    expect(g.ratio(newAnim(g, { rise: 0.1, legs: 0 }))).toBeGreaterThan(1.5);
  });

  it('construction et ouverture bougent dans le même cadre et reviennent au repos', () => {
    const rest = cutOf({}, 'stone');
    expect(cutOf({}, 'stone', on('build'), 0.2)).not.toBe(rest);
    expect(cutOf({}, 'stone', on('build'), 0.6)).not.toBe(rest);
    expect(cutOf({}, 'stone', on('build'), 1)).toBe(rest);
    expect(cutOf({}, 'key', on('build'), 0.6)).toBe('');
    // un mur monte du sol : sa clé n'apparaît qu'une fois le mur arrivé là-haut
    expect(cutOf({ wall: 1 }, 'key', on('build'), 0.3)).toBe('');
    expect(cutOf({ wall: 1 }, 'key', on('build'), 1)).not.toBe('');
    expect(cutOf({}, 'stone', on('open'), 0.3)).not.toBe(rest);
    expect(cutOf({}, 'stone', on('open'), 1)).toBe(rest);
  });

  it('lumière de la scène : l’ombre tourne avec la lampe, la pierre ne bouge pas', () => {
    const lamp = (x: number, y: number) => ({ each: () => [] as never[], light: { x, y } });
    const def = cutOf({}, 'shade');
    expect(cutOf({}, 'shade', lamp(-0.4472, -0.8944))).toBe(def);
    expect(cutOf({}, 'shade', lamp(0.7071, -0.7071))).not.toBe(def);
    expect(cutOf({ lightFrom: 'left' }, 'shade', lamp(1, 0))).toBe(def);
    expect(cutOf({}, 'stone', lamp(1, 0))).toBe(cutOf({}, 'stone'));
  });
});
