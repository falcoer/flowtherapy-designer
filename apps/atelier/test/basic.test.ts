import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { fillet } from '../src/stickers/basic';

const KINDS = ['circle', 'oval', 'rounded', 'diamond', 'polystar'] as const;
const none = { each: () => [] as never[] };
const on = (id: string) => ({ each: (x: string) => (x === id ? [{} as never] : []) });
const cutOf = (k: string, a: Record<string, unknown>, part: string, ctx: { each: (id: string) => never[]; light?: { x: number; y: number } } = none, p = 0) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a, part } as never, 0, () => p, ctx);
};

describe('surfaces simples', () => {
  it('chaque forme, à chaque style : un fond ; ombre, reflet et bord quand le style en a', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      expect(g.gesture?.input, k).toBe('closed');
      for (const p of g.presets!) {
        expect(cutOf(k, p.set, 'body').length, `${k} ${p.name}`).toBeGreaterThan(30);
        if (Number(p.set.shade) > 0) expect(cutOf(k, p.set, 'shade').length, `${k} ${p.name}`).toBeGreaterThan(20);
        else expect(cutOf(k, p.set, 'shade'), `${k} ${p.name}`).toBe('');
        if (Number(p.set.border) > 0 || Number(p.set.dots) > 0) expect(cutOf(k, p.set, 'trim').length, `${k} ${p.name}`).toBeGreaterThan(20);
        else expect(cutOf(k, p.set, 'trim'), `${k} ${p.name}`).toBe('');
      }
    }
  });

  it('les réglages de forme changent la forme ; ceux qu’une forme ne montre pas restent sans effet', () => {
    const star = cutOf('polystar', {}, 'body');
    for (const a of [{ n: 6 }, { inner: 0 }, { turn: 20 }, { stretch: 0.5 }, { round: 0.6 }]) expect(cutOf('polystar', a, 'body'), JSON.stringify(a)).not.toBe(star);
    expect(cutOf('oval', { tilt: 30 }, 'body')).not.toBe(cutOf('oval', {}, 'body'));
    expect(cutOf('rounded', { round: 0.9 }, 'body')).not.toBe(cutOf('rounded', {}, 'body'));
    // un rond n'a ni proportions ni inclinaison
    expect(cutOf('circle', { stretch: 0.8, tilt: 30 }, 'body')).toBe(cutOf('circle', {}, 'body'));
    expect(SHAPE_GENERATORS.circle!.ratio(newAnim(SHAPE_GENERATORS.circle!))).toBeCloseTo(1, 3);
    expect(SHAPE_GENERATORS.oval!.ratio(newAnim(SHAPE_GENERATORS.oval!, { stretch: 0.5 }))).toBeCloseTo(2, 2);
  });

  it('un congé arrondit le coin sans dépasser la moitié des côtés voisins', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const r = fillet(sq, 10);
    // rayon limité à 0,5 : un rond de rayon 0,5 centré en (0,5 ; 0,5)
    for (const p of r) expect(Math.hypot(p.x - 0.5, p.y - 0.5)).toBeCloseTo(0.5, 6);
    expect(fillet(sq, 0)).toBe(sq);
  });

  it('apparition, battement et ronde bougent dans le même cadre et reviennent au repos', () => {
    const rest = cutOf('polystar', { dots: 12, border: 0.3 }, 'body');
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'body', on('pop'), 0)).toBe('');
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'body', on('pop'), 0.5)).not.toBe(rest);
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'body', on('pop'), 1)).toBe(rest);
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'body', on('pulse'), 0.5)).not.toBe(rest);
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'body', on('pulse'), 1)).toBe(rest);
    const trim = cutOf('polystar', { dots: 12, border: 0.3 }, 'trim');
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'trim', on('ronde'), 0.5)).not.toBe(trim);
    expect(cutOf('polystar', { dots: 12, border: 0.3 }, 'trim', on('ronde'), 1)).toBe(trim);
  });

  it('posée par défaut en aplat ; ombre et reflet dans la teinte du fond, fondus dessus', () => {
    for (const k of KINDS) {
      const g = SHAPE_GENERATORS[k]!;
      expect(cutOf(k, {}, 'shade'), k).toBe(cutOf(k, { shade: 0 }, 'shade'));
      expect(cutOf(k, {}, 'light'), k).toBe(cutOf(k, { light: 0 }, 'light'));
      expect(g.parts!.find((p) => p.id === 'shade'), k).toMatchObject({ tint: 0, blend: 'multiply' });
      expect(g.parts!.find((p) => p.id === 'light'), k).toMatchObject({ tint: 0, blend: 'screen' });
    }
  });

  it('lumière de la scène : ombre et reflet tournent avec la lampe, la forme ne bouge pas', () => {
    const lamp = (x: number, y: number) => ({ each: () => [] as never[], light: { x, y } });
    const R = { shade: 0.35, light: 0.25 };
    for (const k of KINDS) {
      const def = cutOf(k, R, 'shade');
      expect(cutOf(k, R, 'shade', lamp(-0.4472, -0.8944)), k).toBe(def);
      expect(cutOf(k, R, 'shade', lamp(0.7071, 0.7071)), k).not.toBe(def);
      expect(cutOf(k, { ...R, lightFrom: 'left' }, 'shade', lamp(1, 0)), k).toBe(def);
      expect(cutOf(k, {}, 'body', lamp(1, 0)), k).toBe(cutOf(k, {}, 'body'));
    }
  });
});
