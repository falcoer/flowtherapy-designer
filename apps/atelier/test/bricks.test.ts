import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { CROWNS, drawCrown, drawRound, reveal, ROUNDS } from '@falcoer/engine-surfaces/bricks';
import { boxOf } from '@falcoer/engine-surfaces/organic';

const none = { each: () => [] as never[] };
const cutOf = (k: string, a: Record<string, unknown> = {}) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.cut({ ...newAnim(g), ...a } as never, 0, () => 0, none);
};
const ratioOf = (k: string, a: Record<string, unknown> = {}) => {
  const g = SHAPE_GENERATORS[k]!;
  return g.ratio!({ ...newAnim(g), ...a } as never);
};

describe('briques communes des formes', () => {
  it('chaque style de rond et de couronne dessine quelque chose de différent', () => {
    const rounds = ROUNDS.map((s) => JSON.stringify(drawRound(s.id, { r: 1, line: 0.4, detail: 2, seed: 3 })));
    for (const [i, s] of ROUNDS.entries()) expect(rounds[i]!.length, s.id).toBeGreaterThan(50);
    expect(new Set(rounds).size).toBe(ROUNDS.length);
    const crowns = CROWNS.map((s) => JSON.stringify(drawCrown(s.id, { r0: 1, len: 0.6, n: 12, width: 0.45, line: 0.4, detail: 2, seed: 1 })));
    for (const [i, s] of CROWNS.entries()) expect(crowns[i]!.length, s.id).toBeGreaterThan(50);
    expect(new Set(crowns).size).toBe(CROWNS.length);
  });

  it('un rond ajouré laisse un jour au centre, un rond plein non', () => {
    const area = (g: ReturnType<typeof drawRound>) => g.reduce((s, pg) => s + pg.reduce((t, R, j) => t + (j ? -1 : 1) * Math.abs(R.reduce((u, [x, y], i) => u + x * R[(i + 1) % R.length]![1] - R[(i + 1) % R.length]![0] * y, 0) / 2), 0), 0);
    const full = area(drawRound('plain', { r: 1, line: 0.4, detail: 2, seed: 1 }));
    expect(full).toBeCloseTo(Math.PI, 1);
    for (const id of ['ring', 'rings', 'spiral', 'hatch', 'stripes', 'scribble']) expect(area(drawRound(id, { r: 1, line: 0.4, detail: 2, seed: 1 })), id).toBeLessThan(full * 0.85);
  });

  it('part visible : la coupe garde le bas, le haut, un côté ou un secteur', () => {
    const disc = drawRound('plain', { r: 1, line: 0, detail: 1, seed: 1 });
    const b = boxOf(reveal(disc, disc, 50, 'bottom'));
    expect(b.y1).toBeCloseTo(0, 2);
    expect(b.y0).toBeCloseTo(-1, 2);
    expect(boxOf(reveal(disc, disc, 50, 'top')).y0).toBeCloseTo(0, 2);
    expect(boxOf(reveal(disc, disc, 25, 'left')).x0).toBeCloseTo(0.5, 2);
    const q = boxOf(reveal(disc, disc, 25, 'sector'));
    expect([q.x0, q.y1]).toEqual([expect.closeTo(0, 2), expect.closeTo(0, 2)]);
    expect(reveal(disc, disc, 100, 'bottom')).toBe(disc);
  });

  it('soleil : couronne, cœur, écart et part visible se règlent ; un demi-soleil est deux fois plus large que haut', () => {
    const base = cutOf('sun');
    for (const set of [{ crown: 'drop' }, { round: 'spiral' }, { gap: 0.4 }, { visible: 50 }, { round: 'ring', line: 0.9 }]) expect(cutOf('sun', set), JSON.stringify(set)).not.toBe(base);
    expect(ratioOf('sun', { visible: 50 })).toBeCloseTo(2 * ratioOf('sun'), 1);
    // ancien document : « Style » 2 = flammes
    expect(cutOf('sun', { style: 2, crown: undefined })).toBe(cutOf('sun', { crown: 'flame' }));
    // deux anciens soleils qui ne diffèrent que par « Style » ne partagent pas leur découpe en cache
    expect(cutOf('sun', { style: 1, crown: undefined, rays: 11 })).not.toBe(cutOf('sun', { style: 0, crown: undefined, rays: 11 }));
    // chaque pièce reste dessinée sous la coupe
    for (const part of ['rays', 'disc']) expect(cutOf('sun', { visible: 50, part }).length, part).toBeGreaterThan(30);
  });

  it('la fleur pose la même brique de rond pour son cœur', () => {
    expect(cutOf('flower', { heart: 'spiral', part: 'heart' })).not.toBe(cutOf('flower', { part: 'heart' }));
    expect(cutOf('flower', { visible: 50 })).not.toBe(cutOf('flower'));
  });
});

describe('sections de l’onglet Forme', () => {
  it('chaque réglage nommé dans une section existe, et les formes riches ont au moins deux sections', async () => {
    const { SECTIONS } = await import('../src/stickers/sections');
    const { generatorOf } = await import('../src/stickers');
    for (const [kind, map] of Object.entries(SECTIONS)) {
      const g = generatorOf(kind)!;
      expect(g, kind).toBeTruthy();
      const keys = new Set(g.params.map((p) => p.key));
      for (const [name, ks] of Object.entries(map)) for (const k of ks) expect(keys.has(k), `${kind} › ${name} › ${k}`).toBe(true);
      for (const [name, ks] of Object.entries(map)) for (const k of ks) expect(g.params.find((p) => p.key === k)!.group, `${kind} ${k}`).toBe(name);
    }
  });
});

describe('règle de base : toute forme riche en réglages est rangée en sections', () => {
  it('dès 7 réglages de forme, au moins deux sections (nouvelles formes comprises)', async () => {
    const { generatorOf, GENERATORS, SHAPE_GENERATORS } = await import('../src/stickers');
    for (const g0 of [...GENERATORS, ...Object.values(SHAPE_GENERATORS)]) {
      const g = generatorOf(g0.kind)!;
      // réglages de forme : ceux qu'aucun geste ne déclare (les autres vont dans l'onglet Animation)
      const inGesture = new Set(g.gestures({ kind: g.kind } as never).flatMap((x) => x.params ?? []));
      const ps = g.params.filter((p) => p.type !== 'letters' && !inGesture.has(p.key));
      if (ps.length < 7) continue;
      const groups = new Set(ps.map((p) => p.group ?? 'Général'));
      expect(groups.size, `${g.kind} (${g.name}) : ${ps.length} réglages sans sections — les déclarer dans stickers/sections.ts ou par Param.group`).toBeGreaterThanOrEqual(2);
    }
  });
});
