import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS, valueOf } from '../src/anim';

const g = SHAPE_GENERATORS.mountain!;
const none = { each: () => [] };
const cutOf = (a: Record<string, unknown>, part: string, ctx = none, p = 0) => g.cut({ ...newAnim(g), ...a, part } as never, 0, () => p, ctx);

/** Les points d'une grille 80 × 50 de la boîte couverts par la découpe (pair-impair). */
function grid(d: string): boolean[] {
  const rings = d
    .split(/[Mm]/)
    .filter((r) => r.trim())
    .map((r) => [...r.matchAll(/(-?\d*\.?\d+)[ ,](-?\d*\.?\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const));
  const out: boolean[] = [];
  for (let j = 0; j < 50; j++)
    for (let i = 0; i < 80; i++) {
      const [x, y] = [(i + 0.5) / 80, (j + 0.5) / 50];
      let inside = false;
      for (const R of rings)
        for (let k = 0, l = R.length - 1; k < R.length; l = k++) {
          const [xk, yk] = R[k]!;
          const [xl, yl] = R[l]!;
          if (yk > y !== yl > y && x < ((xl - xk) * (y - yk)) / (yl - yk) + xk) inside = !inside;
        }
      out.push(inside);
    }
  return out;
}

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

  it('lumière à droite : même roche, même neige, l’ombre change de flanc', () => {
    const a = { seed: 5, chaos: 0.9 };
    const b = { ...a, lightFrom: 'right' };
    // même contour (le tracé peut partir d'un autre point, tourner dans l'autre sens) : on compare les points couverts d'une grille
    const [ga, gb] = [grid(cutOf(a, 'rock')), grid(cutOf(b, 'rock'))];
    expect(ga.filter(Boolean).length).toBeGreaterThan(800);
    const diff = ga.filter((v, i) => v !== gb[i]).length;
    expect(diff / ga.length).toBeLessThan(0.01);
    expect(cutOf(b, 'shade')).not.toBe(cutOf(a, 'shade'));
    expect(g.ratio({ ...newAnim(g), ...b })).toBeCloseTo(g.ratio({ ...newAnim(g), ...a }), 9);
  });

  it('sommets d’un tracé : la hauteur les règle, un autre nombre de sommets tire une nouvelle chaîne sur la même largeur', () => {
    const traced = { crest: '0,1,0.5,0.6;1,2,1.4,1;2,3,2.6,0.4', count: 3, span: 3, deep: 0.3 };
    const base = cutOf(traced, 'rock');
    expect(cutOf({ ...traced, height: 0.9 }, 'rock')).not.toBe(base);
    expect(cutOf({ ...traced, chaos: 0 }, 'rock')).toBe(base);
    const one = cutOf({ ...traced, count: 1 }, 'rock');
    expect(one).not.toBe(base);
    const r = (x: Record<string, unknown>) => g.ratio({ ...newAnim(g), ...x });
    expect(r({ ...traced, count: 1 }) * (1 + 0)).toBeGreaterThan(0);
    // même largeur de chaîne (le tracé) : seule la hauteur du cadre change
    expect(r({ ...traced, count: 5 }) / r(traced)).toBeGreaterThan(0.3);
  });

  it('lumière de la scène : l’ombre passe du côté opposé à la lampe ; un côté choisi l’emporte ; les anciennes gardent le leur', () => {
    const lamp = (x: number) => ({ each: () => [], light: { x, y: -0.5 } });
    const left = cutOf({}, 'shade', lamp(-0.86));
    const right = cutOf({}, 'shade', lamp(0.86));
    expect(left).toBe(cutOf({}, 'shade'));
    expect(right).not.toBe(left);
    expect(right).toBe(cutOf({ lightFrom: 'right' }, 'shade'));
    expect(cutOf({ lightFrom: 'left' }, 'shade', lamp(0.86))).toBe(left);
    expect(cutOf({ lightFrom: undefined, mirror: 1 }, 'shade', lamp(-0.86))).toBe(right);
  });
  it('un ancien document en miroir affiche « Droite » dans le choix de la lumière', () => {
    const g = SHAPE_GENERATORS.mountain;
    const p = g.params.find((x) => x.key === 'lightFrom')!;
    expect(valueOf(p, { kind: g.kind, mirror: 1 } as never)).toBe('right');
    expect(valueOf(p, newAnim(g))).toBe('lamp');
    expect(valueOf(p, { ...newAnim(g), mirror: 1, lightFrom: 'lamp' })).toBe('lamp');
  });
});
