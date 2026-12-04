import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Stroke } from '../src/model';
import { polyline, rng, scatterAlong } from '@falcoer/shape-kit/scatter';
import { sowPrints } from '../src/sow';
import type { StampDef } from '../src/stamps';
import { oldSowPrints } from './golden/sow-legacy';
import { waveDigests } from './golden/wave-golden';
import { evaluate } from '@falcoer/engine-patterns/expr';
import { runModule, type Registry } from '@falcoer/engine-patterns/pattern';
import { FOAM_FROM_PATTERNS } from '@falcoer/forms-paysages/wave';
import { FOAM_MODULES, FOAM_PATTERNS } from '@falcoer/forms-paysages/wave-foam';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');

describe('écume de la vague : rendu identique à l’ancien', () => {
  it('chaque style × écume × graine donne la même découpe', () => {
    const now = waveDigests();
    const file = path.join(dir, 'wave.json');
    if (process.env.GOLDEN) writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
    const ref = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
    expect(Object.keys(now).length).toBe(Object.keys(ref).length);
    for (const k of Object.keys(ref)) expect(now[k], k).toBe(ref[k]);
  }, 120000);
});

describe('semis de tampons : rendu identique à l’ancien', () => {
  const T = { pw: 800, ph: 600, pxPerMin: 600 };
  const def = (pair: boolean, ahead?: number) =>
    ({
      id: 'x',
      name: 'x',
      w: 10,
      h: 10,
      parts: [],
      pair,
      ahead,
    }) as unknown as StampDef;
  const stroke = (seed: number, n: number, density: number): Stroke => {
    const r = rng(seed);
    const pts = [];
    let x = r(),
      y = r();
    for (let i = 0; i < n; i++) {
      // des points en double de temps en temps (segments nuls)
      if (i && r() < 0.1) pts.push({ ...pts[i - 1]! });
      else
        pts.push({
          x,
          y,
          p: r() < 0.2 ? undefined : r(),
          r: i === 0 ? r() * 3 : undefined,
        });
      x += (r() - 0.4) * 0.05;
      y += (r() - 0.5) * 0.05;
    }
    return {
      pts,
      size: 0.01 + r() * 0.03,
      seed,
      sow: { density, spread: r(), persp: r() },
    } as unknown as Stroke;
  };
  it('mêmes empreintes, et la suite aléatoire reste au même point', () => {
    let count = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const pair of [false, true]) {
        const s = stroke(seed, seed % 7 === 0 ? 1 : 5 + (seed % 40), (seed % 10) / 10);
        const d = def(pair, seed % 3 ? 0.3 : undefined);
        const [ra, rb] = [rng(seed * 31), rng(seed * 31)];
        const a = oldSowPrints(s, T, ra, d);
        const b = sowPrints(s, T, rb, d);
        expect(b).toStrictEqual(a);
        expect(rb()).toBe(ra());
        count += a.length;
      }
    }
    expect(count).toBeGreaterThan(500);
  });
});

describe('scatterAlong', () => {
  const line = polyline([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
  ]);
  it('repères : position, tangente, normale à gauche, abscisse', () => {
    const at = line.at(120);
    expect(at.p).toEqual({ x: 100, y: 20 });
    expect(at.t).toEqual({ x: 0, y: 1 });
    expect(at.n).toEqual({ x: 1, y: -0 });
    expect(at.s).toBe(120);
    expect(line.length).toBe(150);
  });
  it('pas régulier sans aléa, fin comprise ou non', () => {
    expect(scatterAlong(line, { step: 50 }).map((q) => q.s)).toEqual([0, 50, 100]);
    expect(scatterAlong(line, { step: 50, closedEnd: true }).map((q) => q.s)).toEqual([0, 50, 100, 150]);
  });
  it('trois graines : régler l’échelle ne déplace pas les copies, et la n-ième copie garde son allure', () => {
    const make = (k: number) => (_: unknown, d: { shape: () => number; warp: () => number }) => ({
      size: k * d.shape(),
      bend: d.warp(),
    });
    const a = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: 42,
      make: make(1),
    });
    const b = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: 42,
      make: make(3),
    });
    expect(b.map((q) => q.s)).toEqual(a.map((q) => q.s));
    expect(b.map((q) => q.item.bend)).toEqual(a.map((q) => q.item.bend));
    // changer le pas : les copies bougent, mais chacune garde sa déformation
    const c = scatterAlong(line, {
      step: 11,
      jitter: [0.5, 1],
      seed: 42,
      make: make(1),
    });
    expect(c.map((q) => q.item.bend)).toEqual(a.slice(0, c.length).map((q) => q.item.bend));
    // une graine à part par suite : changer celle des déformations ne bouge ni les places ni les tailles
    const d = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: { place: 1, shape: 2, warp: 3 },
      make: make(1),
    });
    const e = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: { place: 1, shape: 2, warp: 9 },
      make: make(1),
    });
    expect(e.map((q) => [q.s, q.item.size])).toEqual(d.map((q) => [q.s, q.item.size]));
    expect(e.map((q) => q.item.bend)).not.toEqual(d.map((q) => q.item.bend));
  });
});

describe('écume en patterns : chaque style comparé à l’ancien code', () => {
  const wave = SHAPE_GENERATORS.wave!;
  const cut = (a: object) => wave.cut({ ...(a as never), part: 'foam' }, 0, () => 0, { each: () => [] });
  for (const foam of ['round', 'diffuse', 'volute', 'claw', 'froth']) {
    it(
      foam,
      () => {
        const r = rng(foam.length * 977);
        for (let i = 0; i < 6; i++) {
          // réglages tirés au hasard : graine, quantité et forme d'écume, volutes, nombre de vagues
          const a = newAnim(wave, { foam, seed: 1 + Math.floor(r() * 1000), foamS: 0.05 + r() * 0.95, volT: 1 + Math.floor(r() * 8), volN: r(), count: 1 + Math.floor(r() * 4) });
          FOAM_FROM_PATTERNS.on = false;
          const old = cut(a);
          FOAM_FROM_PATTERNS.on = true;
          expect(cut(a), `${foam} #${i}`).toBe(old);
        }
      },
      60000,
    );
  }
});

describe('patterns', () => {
  const line = polyline([
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ]);
  const frame = (f: { p: { x: number; y: number }; t: { x: number; y: number }; n: { x: number; y: number } }) => ({ px: f.p.x, py: f.p.y, dx: f.t.x, dy: f.t.y, nx: f.n.x, ny: f.n.y, w: 1, room: 1 });
  const run = (reg: Registry, seed = 5) => runModule(FOAM_MODULES.round!, line, { frame, inputs: { foamS: 0.6, volT: 4, volN: 0.5, h: 1 }, seed, registry: reg });

  it('modifier le gabarit met à jour toutes les copies, sans les déplacer', () => {
    const a = run(FOAM_PATTERNS);
    const big: Registry = { ...FOAM_PATTERNS, boule: { ...FOAM_PATTERNS.boule!, shapes: [{ circle: ['px + nx * lift', 'py + ny * lift', 'r * 2'] }] } };
    const b = run(big);
    expect(b.instances).toEqual(a.instances);
    const n = a.instances.filter((i) => i.pattern === 'boule').length;
    expect(n).toBeGreaterThan(5);
    const radius = (ring: { x: number; y: number }[]) => Math.hypot(ring[0]!.x - (ring[0]!.x + ring[9]!.x) / 2, ring[0]!.y - (ring[0]!.y + ring[9]!.y) / 2);
    for (let i = 0; i < n; i++) expect(radius(b.pieces[i]!)).toBeCloseTo(radius(a.pieces[i]!) * 2, 6);
  });

  it('trois graines : la n-ième boule garde sa taille quand on change la graine des déformations', () => {
    const a = runModule(FOAM_MODULES.round!, line, { frame, inputs: { foamS: 0.6, volT: 4, volN: 0.5, h: 1 }, seed: { place: 1, shape: 2, warp: 3 }, registry: FOAM_PATTERNS });
    const b = runModule(FOAM_MODULES.round!, line, { frame, inputs: { foamS: 0.6, volT: 4, volN: 0.5, h: 1 }, seed: { place: 1, shape: 2, warp: 4 }, registry: FOAM_PATTERNS });
    expect(b.instances.map((i) => i.s)).toEqual(a.instances.map((i) => i.s));
    expect(b.pieces.length).toBe(a.pieces.length);
    expect(b.pieces).not.toEqual(a.pieces);
  });

  it('sous-pattern : des griffes fourchues, un seul niveau', () => {
    const d = runModule(FOAM_MODULES.claw!, line, { frame, inputs: { foamS: 0.8, volT: 4, volN: 0.5, h: 1 }, seed: 3, registry: FOAM_PATTERNS });
    expect(d.instances.some((i) => i.depth === 1)).toBe(true);
    expect(d.instances.every((i) => i.depth <= 1)).toBe(true);
  });

  it('expressions : priorités, court-circuit, aléa tiré dans l’ordre de lecture', () => {
    const r = rng(9);
    const seq = [r(), r(), r()];
    let i = 0;
    const d = { rnd: () => seq[i++]!, rw: () => 0 };
    expect(evaluate('1 + 2 * 3 ** 2', {}, d)).toBe(19);
    expect(evaluate('-2 ** 2', {}, d)).toBe(-4);
    expect(evaluate('rnd - rnd', {}, d)).toBe(seq[0]! - seq[1]!);
    expect(evaluate('0 && rnd', {}, d)).toBe(0);
    expect(i).toBe(2);
    expect(() => evaluate('alert(1)', {}, d)).toThrow();
    expect(() => evaluate('x', {}, d)).toThrow();
  });
});

describe('patterns : enfants en éventail', () => {
  it('n copies d’un enfant, chacune avec j et J, posées sur le chemin du parent', () => {
    const reg: Registry = {
      tige: {
        id: 'tige',
        name: 'Tige',
        args: ['lvl'],
        shapes: [{ strand: { walk: { n: 6, x: 'px', y: 'py', a: 'atan2(ny, nx)', da: 0, vx: 'cos(a) * 0.1', vy: 'sin(a) * 0.1' } }, width: 0.01 }],
        children: [
          {
            when: 'lvl >= 1',
            n: 3,
            vars: [['ang', 'pang(4) + 0.3 * (j - (J - 1) / 2)']],
            pattern: 'tige',
            frame: { px: 'ptx(4)', py: 'pty(4)', nx: 'cos(ang)', ny: 'sin(ang)' },
            args: { lvl: 'lvl - 1' },
          },
        ],
      },
    };
    const d = runModule({ id: 'm', name: 'm', bricks: [{ at: { s: 0, pattern: 'tige', args: { lvl: 2 } } }] }, polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }]), {
      frame: (f) => ({ px: f.p.x, py: f.p.y, dx: f.t.x, dy: f.t.y, nx: f.n.x, ny: f.n.y }),
      inputs: {},
      seed: 1,
      registry: reg,
    });
    // 1 tige, 3 doigts, 9 petits doigts
    expect(d.pieces.length).toBe(13);
    expect(d.instances.filter((i) => i.depth === 2).length).toBe(9);
  });
});
