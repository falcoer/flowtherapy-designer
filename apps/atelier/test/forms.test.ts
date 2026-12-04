import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { evaluate } from '@falcoer/engine-patterns/expr';
import { runModule, type Registry } from '@falcoer/engine-patterns/pattern';
import { polyline } from '@falcoer/shape-kit/scatter';
import { compatible, grow, materialize, readGesture, refine, render } from '@falcoer/engine-patterns/shape-module';
import { FORM_MODULES, plume, vagueEstampe } from '@falcoer/forms-estampes/forms';

const NONE = { rnd: () => 0, rw: () => 0 };
const lames = (g: ReturnType<typeof grow>) => g.drawn.parts.filter((p) => p.depth === 0 && p.piece === 'eau' && !p.under && !p.mark);

describe('formules communes', () => {
  it('lit les fonctions de forme (mix, smooth, bell, clamp, wave)', () => {
    expect(evaluate('mix(10, 20, s) + bell(0.5)', { s: 0.5 }, NONE)).toBeCloseTo(16);
    expect(evaluate('smooth(2) + clamp(-3) + clamp(5, 0, 4)', {}, NONE)).toBe(5);
    const w = [0, 0.1, 0.2, 0.7].map((x) => evaluate('wave(x, 3)', { x }, NONE));
    for (const v of w) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    expect(evaluate('wave(0.3, 1)', {}, NONE)).not.toBeCloseTo(evaluate('wave(0.3, 2)', {}, NONE), 5);
  });
});

describe('membres et enfants posés le long du parent (pattern.ts)', () => {
  const run = (reg: Registry, pattern: string, inputs = {}) =>
    runModule({ id: 'm', name: 'm', keyed: true, bricks: [{ at: { s: 0.5, pattern, args: { size: 1 } } }] }, polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }]), {
      frame: (f) => ({ px: f.p.x, py: f.p.y, dx: f.t.x, dy: f.t.y, nx: f.n.x, ny: f.n.y }),
      inputs,
      seed: 1,
      registry: reg,
    });
  it("un profil qui change de sens : le membre part droit, s'écarte, puis revient à sa direction de départ", () => {
    const d = run({ s: { id: 's', name: 's', args: ['size'], shapes: [{ piece: 'a', limb: { size: 'size', width: 0.1, turn: '-40*sin(PI*x)', n: 40 } }] } }, 's');
    const R = d.parts[0]!.ring;
    // y vers le bas : le membre se dresse au-dessus de la base, et revient vers la verticale
    expect(Math.min(...R.map((q) => q.y))).toBeLessThan(-0.8);
    expect(0.5 - Math.min(...R.map((q) => q.x))).toBeGreaterThan(0.15);
  });
  it('pose des copies de chaque côté, collées au bord du parent, et range les traits intérieurs à part', () => {
    const reg: Registry = {
      t: {
        id: 't',
        name: 't',
        args: ['size'],
        shapes: [{ piece: 'a', limb: { size: 'size', width: 0.2, taper: 0, bands: [{ at: 0, width: 0.5, piece: 'b' }] } }],
        children: [{ pattern: 'c', n: 4, on: { from: 0.2, to: 0.8, side: 'both' }, args: { size: 'L*0.1' } }],
      },
      c: { id: 'c', name: 'c', args: ['size'], shapes: [{ piece: 'a', circle: ['px', 'py', 'size'] }] },
    };
    const d = run(reg, 't');
    const discs = d.parts.filter((p) => p.depth === 1);
    expect(discs).toHaveLength(4);
    // centres à ± demi-épaisseur (0,1) de l'axe x = 0,5, en alternance (le membre monte : son extérieur est à gauche)
    const cx = discs.map((p) => p.ring.reduce((s, q) => s + q.x, 0) / p.ring.length);
    expect(cx.map((x) => Math.round((x - 0.5) * 100))).toEqual([-10, 10, -10, 10]);
    expect(d.parts.filter((p) => p.mark).map((p) => p.piece)).toEqual(['b']);
  });
});

describe('vague et plume en patterns', () => {
  it('déploie plus de formes à chaque niveau de détail', () => {
    for (const def of [vagueEstampe, plume]) {
      const n = [1, 2, 4].map((detail) => grow(def, { detail }).drawn.instances.length);
      expect(n[0]).toBeGreaterThan(0);
      expect(n[1]).toBeGreaterThan(n[0]!);
      expect(n[2]).toBeGreaterThan(n[1]!);
    }
  });
  it("ajouter un niveau de détail ne retire pas ce qui était là : les griffes restent à leur place", () => {
    const ring = (detail: number) => JSON.stringify(grow(vagueEstampe, { detail }).drawn.parts.filter((p) => p.depth === 1 && p.piece === 'ecume').slice(0, 3).map((p) => p.ring));
    expect(ring(3)).toBe(ring(2));
  });
  it('est reproductible, et la graine change le tirage', () => {
    const a = JSON.stringify(grow(vagueEstampe, { seed: 3 }).drawn.parts.map((n) => n.ring));
    expect(JSON.stringify(grow(vagueEstampe, { seed: 3 }).drawn.parts.map((n) => n.ring))).toBe(a);
    expect(JSON.stringify(grow(vagueEstampe, { seed: 4 }).drawn.parts.map((n) => n.ring))).not.toBe(a);
  });
  it('lit les réglages et le temps, et le temps boucle', () => {
    expect(lames(grow(vagueEstampe, { vagues: 4, detail: 1 }))).toHaveLength(4);
    const at = (time: number) =>
      grow(plume, { detail: 1, time })
        .drawn.parts.find((p) => p.piece === 'tige')!
        .ring.map((p) => [p.x.toFixed(6), p.y.toFixed(6)].join())
        .join(' ');
    expect(at(0.25)).not.toBe(at(0));
    expect(at(1)).toBe(at(0));
  });
  it('rend des pièces finies, dans les pièces annoncées', () => {
    for (const def of Object.values(FORM_MODULES)) {
      const p = render(def, grow(def));
      expect(Object.keys(p.rings).length).toBeGreaterThan(1);
      for (const [k, rs] of Object.entries(p.rings)) {
        expect(def.pieces).toContain(k);
        for (const R of rs) for (const q of R) expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
      }
      expect(p.box.x1 - p.box.x0).toBeGreaterThan(0.2);
    }
  });
  it('assemble la vague en zones incluses qui ne se recouvrent pas, avec un trait de contour', () => {
    const p = render(vagueEstampe, grow(vagueEstampe, { detail: 3 }));
    // les anneaux sont rendus à plat (trous compris) : on retrouve la surface par parité
    const flat = (k: string) => (p.rings[k] ?? []).map((R) => [[R.map((q) => [Math.round(q.x * 1e4) / 1e4, Math.round(q.y * 1e4) / 1e4] as [number, number])]]);
    const mp = (k: string) => polygonClipping.xor(flat(k)[0]!, ...flat(k).slice(1));
    const area = (g: [number, number][][][]) =>
      g.reduce((s, pg) => s + pg.reduce((t, R, i) => t + (i ? -1 : 1) * Math.abs(R.reduce((a, q, j) => a + q[0] * R[(j + 1) % R.length]![1] - R[(j + 1) % R.length]![0] * q[1], 0) / 2), 0), 0);
    expect(p.lines.some((l) => l.piece === 'encre')).toBe(true);
    expect(p.rings.ecume!.length).toBeGreaterThan(0);
    expect(p.rings.bandes!.length).toBeGreaterThanOrEqual(3);
    const both = polygonClipping.intersection(mp('eau'), mp('ecume'));
    // les replis sur grille laissent au plus un liseré le long des bords
    expect(area(both)).toBeLessThan(0.05 * area(mp('ecume')));
  });
  it('ajoute des couches avec le détail : les gouttes passent devant', () => {
    const layers = (detail: number) => new Set(grow(vagueEstampe, { detail, vagues: 1 }).drawn.parts.filter((p) => !p.under).map((n) => `${n.group}/${n.layer}`)).size;
    expect(layers(1)).toBe(1);
    expect(layers(3)).toBeGreaterThan(layers(1));
  });
  it('les bandes de la lame suivent son profil ; la nappe porte les siennes', () => {
    const g = grow(vagueEstampe, { detail: 1, vagues: 1 });
    expect(g.drawn.parts.filter((p) => p.mark && p.depth === 0).map((p) => p.piece)).toEqual(['bandes', 'bandes', 'bandes', 'ecume']);
    expect(g.drawn.parts.filter((p) => p.under).map((p) => p.piece)).toEqual(['eau', 'bandes', 'bandes', 'bandes']);
  });
  it('respecte le plafond de formes', () => {
    const g = grow({ ...plume, max: 50 }, { detail: 4 });
    expect(g.drawn.instances.length).toBeLessThanOrEqual(50);
    expect(g.drawn.capped).toBe(true);
  });
});

describe('du geste à la forme', () => {
  const bell = (u: number, c: number, w: number) => Math.exp(-Math.pow((u - c) / w, 2));
  // un trait horizontal à trois bosses (y vers le bas), avec un léger tremblé
  const houle = Array.from({ length: 90 }, (_, i) => {
    const u = i / 89;
    return { x: 40 + 560 * u, y: 300 - 150 * bell(u, 0.22, 0.09) - 70 * bell(u, 0.52, 0.07) - 105 * bell(u, 0.8, 0.08) + 3 * Math.sin(i * 1.7) };
  });
  const trait = Array.from({ length: 40 }, (_, i) => ({ x: 100 + 3 * i + 20 * Math.sin(i / 12), y: 400 - 8 * i }));

  it('lit une houle : sa zone, ses bosses à leur place et à leur hauteur', () => {
    const g = readGesture(houle);
    expect(g.allure).toBe('houle');
    expect(g.bumps).toHaveLength(3);
    expect(g.bumps.map((b) => Math.round((b.x - 40) / 56))).toEqual([2, 5, 8]);
    expect(g.bumps[0]!.height).toBeGreaterThan(g.bumps[2]!.height);
    expect(g.bumps[2]!.height).toBeGreaterThan(g.bumps[1]!.height);
    expect(Math.abs(g.bumps[0]!.height - 150)).toBeLessThan(25);
    expect(compatible(g, FORM_MODULES)).toEqual(['vagueEstampe']);
  });
  it('lit la même houle dessinée de droite à gauche', () => {
    expect(readGesture([...houle].reverse()).bumps).toHaveLength(3);
  });
  it('lit un trait simple et une boucle', () => {
    expect(readGesture(trait).allure).toBe('trait');
    expect(compatible(readGesture(trait), FORM_MODULES)).toEqual(['plumeTrait']);
    const loop = Array.from({ length: 50 }, (_, i) => ({ x: 100 + 50 * Math.cos(i / 8), y: 100 + 50 * Math.sin(i / 8) }));
    expect(readGesture(loop).allure).toBe('boucle');
    expect(compatible(readGesture(loop), FORM_MODULES)).toEqual([]);
  });
  it('pose une lame par bosse, dont la crête arrive au sommet dessiné', () => {
    const g = readGesture(houle);
    const m = materialize(g, vagueEstampe);
    expect(m.start.anchors).toHaveLength(3);
    const ls = lames(grow(m.def, { detail: 1 }, m.start));
    expect(ls).toHaveLength(3);
    ls.forEach((n, i) => {
      const top = n.ring.map(m.toPage).reduce((a, b) => (b.y < a.y ? b : a));
      expect(Math.abs(top.y - g.bumps[i]!.y)).toBeLessThan(0.2 * g.bumps[i]!.height);
      expect(Math.abs(top.x - g.bumps[i]!.x)).toBeLessThan(0.5 * g.bumps[i]!.width);
    });
  });
  it('la plume suit le trait dessiné', () => {
    const m = materialize(readGesture(trait), FORM_MODULES.plumeTrait!);
    const p = render(m.def, grow(m.def, { detail: 1 }, m.start));
    const tip = m.toPage(m.start.base![m.start.base!.length - 1]!);
    expect(Math.hypot(tip.x - trait[39]!.x, tip.y - trait[39]!.y)).toBeLessThan(2);
    expect(p.rings.tige!.length).toBeGreaterThan(0);
    expect(p.rings.barbes!.length).toBeGreaterThan(0);
  });
  it("s'arrête au détail que le temps accordé permet", () => {
    const m = materialize(readGesture(trait), FORM_MODULES.plumeTrait!);
    // horloge d'essai : chaque lecture avance de 50 ms
    let clock = 0;
    const tick = () => (clock += 50);
    expect(refine(m, 10, 4, tick).detail).toBe(1);
    clock = 0;
    expect(refine(m, 1e6, 4, tick).detail).toBe(4);
    clock = 0;
    const mid = refine(m, 500, 4, tick).detail;
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(4);
  });
});

describe("posées dans l'atelier (adaptateur vers les générateurs)", () => {
  const ctx = { each: () => [] };
  const g0 = () => 0;
  it('chaque pièce a sa découpe, dans la boîte', async () => {
    const { FORM_GENERATORS, newAnim } = await import('../src/stickers');
    for (const gen of FORM_GENERATORS) {
      const a = newAnim(gen, { detail: 2 });
      expect(gen.parts!.length).toBeGreaterThan(1);
      for (const p of gen.parts!) {
        const d = gen.cut({ ...a, part: p.id }, 0, g0, ctx);
        if (p.id === 'stries' && gen.kind === 'plume') continue;
        expect(d.length).toBeGreaterThan(10);
        const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
        for (const v of nums) expect(v).toBeGreaterThan(-0.05), expect(v).toBeLessThan(1.05);
      }
      expect(gen.ratio(a)).toBeGreaterThan(0.1);
    }
  });
  it('naît d’un trait : une vague par bosse de la houle, la plume le long du trait', async () => {
    const { readGesture: readStroke } = await import('@falcoer/engine-gesture/gesture-match');
    const { vagueEstampe: vg, plume: pl } = await import('@falcoer/forms-estampes/generated');
    const { newAnim } = await import('../src/stickers');
    const b = (u: number, c: number, w: number) => Math.exp(-Math.pow((u - c) / w, 2));
    const houle = Array.from({ length: 90 }, (_, i) => ({ x: 40 + 6.2 * i, y: 300 - 150 * b(i / 89, 0.22, 0.09) - 105 * b(i / 89, 0.75, 0.08) }));
    const ext = { x0: 40, x1: 600, y0: 150, y1: 300, pins: {} };
    const r = vg.fromGesture!(newAnim(vg), readStroke(houle), ext);
    expect(String(r.set.path).split('|')[1]!.split(';')).toHaveLength(2);
    expect(r.box.w).toBeGreaterThan(400);
    const trait = Array.from({ length: 40 }, (_, i) => ({ x: 100 + 3 * i, y: 400 - 8 * i }));
    const q = pl.fromGesture!(newAnim(pl), readStroke(trait), { x0: 100, x1: 220, y0: 90, y1: 400, pins: {} });
    expect(typeof q.set.path).toBe('string');
    expect(q.box.h).toBeGreaterThan(250);
    expect(pl.cut({ ...newAnim(pl), ...q.set, part: 'tige' }, 0, g0, ctx).length).toBeGreaterThan(10);
  });
});

describe('plume sur un trait (retours de revue)', () => {
  it('suit un trait arqué tel quel, et ondule avec le temps', async () => {
    const { readGesture: readStroke } = await import('@falcoer/engine-gesture/gesture-match');
    const { plume: pl } = await import('@falcoer/forms-estampes/generated');
    const { newAnim } = await import('../src/stickers');
    const arc = Array.from({ length: 60 }, (_, i) => ({ x: 100 + 8 * i, y: 300 - 50 * Math.sin((Math.PI * i) / 59) }));
    const q = pl.fromGesture!(newAnim(pl), readStroke(arc), { x0: 100, x1: 572, y0: 250, y1: 300, pins: {} });
    const P = String(q.set.path).split('|')[0]!.split(';').map((xy) => xy.split(',').map(Number) as [number, number]);
    // le milieu du trait est bien au-dessus de ses bouts (y vers le bas)
    expect(P[Math.floor(P.length / 2)]![1]).toBeLessThan(Math.min(P[0]![1], P[P.length - 1]![1]) - 0.05);
    const at = (time: number) => JSON.stringify(grow(FORM_MODULES.plumeTrait!, { detail: 1, time }).drawn.parts.filter((p) => p.piece === 'barbes').slice(0, 3).map((p) => p.ring));
    expect(at(0.25)).not.toBe(at(0));
  });
});
