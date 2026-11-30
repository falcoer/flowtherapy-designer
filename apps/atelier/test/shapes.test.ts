import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { compile, evalExpr } from '../src/shapes/expr';
import { plume, vagueEstampe } from '../src/shapes/defs';
import { grow, pieces } from '../src/shapes/tree';

describe('expressions du langage de formes', () => {
  it('calcule avec priorités, fonctions et variables', () => {
    expect(compile('1 + 2*3')({})).toBe(7);
    expect(compile('2^3 - (4 - 1)')({})).toBe(5);
    expect(compile('mix(10, 20, s) + bell(0.5)')({ s: 0.5 })).toBeCloseTo(16);
    expect(evalExpr('L*0.5', { L: 4 }, 0)).toBe(2);
    expect(evalExpr(undefined, {}, 3)).toBe(3);
  });
  it("ne lance jamais : inconnue ou faute d'écriture donnent 0 ou la valeur par défaut", () => {
    expect(compile('inconnue + 1')({})).toBe(1);
    expect(Number.isFinite(evalExpr('1/0', {}, 5))).toBe(true);
    expect(Number.isFinite(evalExpr('2 +* (', {}, 5))).toBe(true);
    expect(Number.isFinite(evalExpr('constructor("x")', {}, 5))).toBe(true);
  });
});

describe('moteur de formes en arbre', () => {
  it('déploie plus de formes à chaque niveau de détail', () => {
    for (const def of [vagueEstampe, plume]) {
      const n = [1, 2, 4].map((detail) => grow(def, { detail }).nodes.length);
      expect(n[0]).toBeGreaterThan(0);
      expect(n[1]).toBeGreaterThan(n[0]!);
      expect(n[2]).toBeGreaterThan(n[1]!);
    }
  });
  it('est reproductible, et la graine change le tirage', () => {
    const a = JSON.stringify(grow(vagueEstampe, { seed: 3 }).nodes.map((n) => n.ring));
    expect(JSON.stringify(grow(vagueEstampe, { seed: 3 }).nodes.map((n) => n.ring))).toBe(a);
    expect(JSON.stringify(grow(vagueEstampe, { seed: 4 }).nodes.map((n) => n.ring))).not.toBe(a);
  });
  it('lit les réglages et le temps, et le temps boucle', () => {
    expect(grow(vagueEstampe, { vagues: 4, detail: 1 }).nodes.length).toBe(4);
    const at = (t: number) => grow(plume, { detail: 1 }, t).nodes[0]!.ring.map((p) => [p.x.toFixed(6), p.y.toFixed(6)].join()).join(' ');
    expect(at(0.25)).not.toBe(at(0));
    expect(at(1)).toBe(at(0));
  });
  it('rend des pièces finies, dans les pièces annoncées', () => {
    for (const def of [vagueEstampe, plume]) {
      const p = pieces(def, grow(def));
      expect(Object.keys(p.rings).length).toBeGreaterThan(1);
      for (const [k, rs] of Object.entries(p.rings)) {
        expect(def.pieces).toContain(k);
        for (const R of rs) for (const q of R) expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
      }
      expect(p.box.x1 - p.box.x0).toBeGreaterThan(0.2);
    }
  });
  it("garde tous les coins d'une pièce faite d'un seul polygone", () => {
    const p = pieces(plume, grow(plume, { detail: 1 }));
    const tige = grow(plume, { detail: 1 }).nodes[0]!;
    expect(p.rings.tige).toHaveLength(1);
    expect(p.rings.tige![0]).toHaveLength(tige.ring.length);
  });
  it('assemble la vague en zones incluses qui ne se recouvrent pas, avec un trait de contour', () => {
    const p = pieces(vagueEstampe, grow(vagueEstampe, { detail: 3 }));
    // les anneaux sont rendus à plat (trous compris) : on retrouve la surface par parité
    const flat = (k: string) => (p.rings[k] ?? []).map((R) => [[R.map((q) => [q.x, q.y] as [number, number])]]);
    const mp = (k: string) => polygonClipping.xor(flat(k)[0]!, ...flat(k).slice(1));
    const area = (g: [number, number][][][]) =>
      g.reduce((s, pg) => s + pg.reduce((t, R, i) => t + (i ? -1 : 1) * Math.abs(R.reduce((a, q, j) => a + q[0] * R[(j + 1) % R.length]![1] - R[(j + 1) % R.length]![0] * q[1], 0) / 2), 0), 0);
    expect(p.rings.encre!.length).toBeGreaterThan(0);
    expect(p.rings.ecume!.length).toBeGreaterThan(0);
    const both = polygonClipping.intersection(mp('eau'), mp('ecume'));
    // les replis sur grille laissent au plus un liseré le long des bords
    expect(area(both)).toBeLessThan(0.05 * area(mp('ecume')));
  });
  it('respecte le plafond de formes', () => {
    const g = grow({ ...plume, maxForms: 50 }, { detail: 4 });
    expect(g.nodes.length).toBeLessThanOrEqual(50);
    expect(g.capped).toBe(true);
  });
});
