import { describe, expect, it } from 'vitest';
import type { Stroke } from '../src/model';

// le calcul des branches n'a pas besoin de canevas, mais brush.ts en crée au chargement
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => ({}) }) };
const { ramifyHit } = await import('../src/ramify');

const t = { pw: 1000, ph: 1000, pxPerMin: 1000 };
const bolt = (pts: Array<[number, number]>, seed = 7): Stroke => ({
  brush: 'branch',
  ramify: 'bolt',
  focus: 1,
  branches: 2,
  converge: 0.45,
  grow: 1,
  guide: 0,
  size: 0.05,
  opacity: 1,
  seed,
  pts: pts.map(([x, y]) => ({ x, y, p: 0.7 })),
});

describe('raccord des ramifications', () => {
  const old = bolt([
    [0.2, 0.2],
    [0.3, 0.4],
    [0.4, 0.6],
    [0.5, 0.8],
  ]);
  it('un nouveau trait parti près d’un éclair se pose sur une de ses branches', () => {
    const hit = ramifyHit([old], bolt([[0.31, 0.41]]), t, 310, 410, 40);
    expect(hit).not.toBeNull();
    expect(Math.hypot(hit!.x - 310, hit!.y - 410)).toBeLessThan(40);
    expect(hit!.w).toBeGreaterThan(0);
    expect(hit!.f).toBeGreaterThanOrEqual(0);
  });
  it('loin de toute branche, ou d’un autre rendu, le trait reste indépendant', () => {
    expect(ramifyHit([old], bolt([[0.9, 0.1]]), t, 900, 100, 40)).toBeNull();
    expect(ramifyHit([old], { ...bolt([[0.31, 0.41]]), ramify: 'frost' }, t, 310, 410, 40)).toBeNull();
    expect(ramifyHit([old], { ...bolt([[0.31, 0.41]]), ramify: 'foam' }, t, 310, 410, 40)).toBeNull();
  });
});

describe('couleur d’un raccord', () => {
  it('le trait part de la couleur de la branche touchée et se fond dans la sienne', async () => {
    const { inkTint } = await import('../src/ramify');
    const guides = [
      { name: 'bleu', type: 'color' as const, color: '#0000ff' },
      { name: 'rouge', type: 'color' as const, color: '#ff0000' },
    ];
    const s = { ...bolt([[0.5, 0.5]]), guide: 1, join: { w: 0.002, f: 0, g: 0 } };
    const tint = inkTint(s, guides, t, 100);
    expect(tint(0, 500, 500)).toBe('#0000ff');
    expect(tint(0, 550, 500)).not.toBe('#0000ff');
    expect(tint(0, 550, 500)).not.toBe('#ff0000');
    expect(tint(0, 700, 500)).toBe('#ff0000');
    // même couleur, ou raccord d’avant le guide retenu : la couleur du trait
    expect(inkTint({ ...s, join: { w: 0.002, f: 0 } }, guides, t, 100)(0, 500, 500)).toBe('#ff0000');
  });
});

describe('raccord sur un raccord', () => {
  it('touché près du départ d’un trait raccordé, on reprend la couleur d’origine', async () => {
    const { ramifyHit, blendReach } = await import('../src/ramify');
    const red = { ...bolt([[0.5, 0.5], [0.55, 0.6], [0.6, 0.7], [0.65, 0.8]], 3), guide: 1, join: { w: 0.002, f: 0.2, g: 0 } };
    const near = ramifyHit([red], bolt([[0.505, 0.51]]), t, 505, 510, 40);
    expect(near?.g).toBe(0);
    expect(near?.f).toBe(0.2);
    const far = ramifyHit([red], bolt([[0.65, 0.8]]), t, 650, 800, 40);
    expect(Math.hypot(650 - 500, 800 - 500)).toBeGreaterThan(blendReach(red, t) * 0.6);
    expect(far?.g).toBe(1);
  });
});

describe('plantes', () => {
  it('un arbre se raccorde à un arbre, pas à un éclair', async () => {
    const { ramifyHit } = await import('../src/ramify');
    const tree = { ...bolt([[0.5, 0.9]], 4), ramify: 'plant' as const, focus: 0.9, branches: 4, density: 0.7 };
    const hit = ramifyHit([tree], { ...tree, pts: [{ x: 0.5, y: 0.85, p: 0.7 }] }, t, 500, 850, 40);
    expect(hit).not.toBeNull();
    expect(ramifyHit([tree], bolt([[0.5, 0.85]]), t, 500, 850, 40)).toBeNull();
  });
});
