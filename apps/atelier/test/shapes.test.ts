import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { compile, evalExpr } from '../src/shapes/expr';
import { plume, vagueEstampe } from '../src/shapes/defs';
import { grow, pieces } from '../src/shapes/tree';
import { compatible, materialize, readGesture, refine } from '../src/shapes/gesture';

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
    expect(grow(vagueEstampe, { vagues: 4, detail: 1 }).nodes.filter((n) => n.form === 'lame').length).toBe(4);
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
    const flat = (k: string) => (p.rings[k] ?? []).map((R) => [[R.map((q) => [Math.round(q.x * 1e4) / 1e4, Math.round(q.y * 1e4) / 1e4] as [number, number])]]);
    const mp = (k: string) => polygonClipping.xor(flat(k)[0]!, ...flat(k).slice(1));
    const area = (g: [number, number][][][]) =>
      g.reduce((s, pg) => s + pg.reduce((t, R, i) => t + (i ? -1 : 1) * Math.abs(R.reduce((a, q, j) => a + q[0] * R[(j + 1) % R.length]![1] - R[(j + 1) % R.length]![0] * q[1], 0) / 2), 0), 0);
    expect(p.lines.some((l) => l.piece === 'encre')).toBe(true);
    expect(p.rings.ecume!.length).toBeGreaterThan(0);
    const both = polygonClipping.intersection(mp('eau'), mp('ecume'));
    // les replis sur grille laissent au plus un liseré le long des bords
    expect(area(both)).toBeLessThan(0.05 * area(mp('ecume')));
  });
  it('empile des plans : chacun a son chemin de départ, plus haut et plus petit vers le fond', () => {
    const stacked = { ...vagueEstampe, plans: { count: 3, rise: 0.2, scale: 0.78 } };
    const g = grow(stacked, { vagues: 2, detail: 1 });
    expect(g.bases).toHaveLength(3);
    expect(g.nodes.filter((n) => n.form === 'lame').map((n) => n.plan)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(g.bases[2]![0]!.y).toBeLessThan(g.bases[0]![0]!.y);
    const p = pieces(stacked, g);
    expect(p.lines.length).toBeGreaterThan(2);
    for (const l of p.lines) for (const q of l.pts) expect(Number.isFinite(q.x + q.y)).toBe(true);
  });
  it('ajoute des couches avec le détail : chaque rang devant le précédent', () => {
    const layers = (detail: number) => new Set(grow(vagueEstampe, { detail, vagues: 1 }).nodes.map((n) => `${n.root}/${n.layer}`)).size;
    expect(layers(1)).toBe(1);
    expect(layers(3)).toBeGreaterThan(layers(1));
  });
  it('une forme posée soulève le chemin qui la porte : le niveau n\'est plus plat', () => {
    const ys = (def: typeof vagueEstampe) => grow(def, { detail: 1 }).base.map((p) => p.y);
    const flat = ys(vagueEstampe);
    expect(Math.max(...flat) - Math.min(...flat)).toBe(0);
    const dug = ys({ ...vagueEstampe, rules: vagueEstampe.rules.map((r) => (r.pose === 'lame' ? { ...r, swell: { rise: 0.2, dig: 0.1, width: 0.5 } } : r)) });
    // y vers le bas : une bosse (au-dessus de 0) et un creux (en dessous)
    expect(Math.min(...dug)).toBeLessThan(-0.05);
    expect(Math.max(...dug)).toBeGreaterThan(0.02);
  });
  it('pose un motif dessiné tel quel, à la taille et à l\'angle de la règle, et un profil qui change de sens', () => {
    const def = {
      name: 'essai',
      params: [],
      base: { length: 1 },
      motifs: { carre: { outline: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][], lines: [[[0.2, 0.5], [0.8, 0.5]] as [number, number][]] } },
      forms: { m: { motif: 'carre', width: 1, piece: 'a' }, s: { width: 0.1, turn: '-40*sin(pi*x)', piece: 'a' } },
      rules: [
        { on: 'base', pose: 'm', from: 0.5, to: 0.5, count: 1, size: 0.2, angle: 0 },
        { on: 'base', pose: 's', from: 0.2, to: 0.2, count: 1, size: 0.5, angle: 90 },
      ],
      pieces: ['a'],
    };
    const [m, limb] = grow(def).nodes;
    const xs = m!.ring.map((q) => q.x);
    const ys = m!.ring.map((q) => q.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.2, 5);
    // y vers le bas : le motif se dresse au-dessus de la base
    expect(Math.min(...ys)).toBeCloseTo(-0.2, 5);
    expect(m!.strokes).toHaveLength(1);
    // le membre part droit, s'écarte, puis revient à sa direction de départ
    const sp = limb!.spine;
    expect(sp[sp.length - 1]!.d.x).toBeCloseTo(sp[0]!.d.x, 5);
    expect(Math.abs(sp[Math.floor(sp.length / 2)]!.d.x - sp[0]!.d.x)).toBeGreaterThan(0.3);
  });
  it('les bandes d\'une nappe suivent son profil et restent dans son corps', () => {
    const g = grow(vagueEstampe, { detail: 1, vagues: 1 });
    const lame = g.nodes.find((n) => n.form === 'lame')!;
    expect(lame.strokes.map((st) => st.piece)).toEqual(['bandes', 'bandes', 'bandes', 'ecume']);
    const p = pieces(vagueEstampe, g);
    expect(p.rings.bandes!.length).toBeGreaterThanOrEqual(3);
    expect(p.rings.ecume!.length).toBeGreaterThanOrEqual(1);
  });
  it('la graine change le tirage, la même graine redonne la même forme', () => {
    const band = (values: Record<string, number>) => JSON.stringify(grow(vagueEstampe, { detail: 1, vagues: 1, ...values }).nodes[0]!.strokes[0]!.ring);
    expect(band({ seed: 1 })).toBe(band({ seed: 1 }));
    expect(band({ seed: 2 })).not.toBe(band({ seed: 1 }));
  });
  it('respecte le plafond de formes', () => {
    const g = grow({ ...plume, maxForms: 50 }, { detail: 4 });
    expect(g.nodes.length).toBeLessThanOrEqual(50);
    expect(g.capped).toBe(true);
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
    expect(compatible(g)).toContain('vagueEstampe');
  });
  it('lit la même houle dessinée de droite à gauche', () => {
    expect(readGesture([...houle].reverse()).bumps).toHaveLength(3);
  });
  it('lit un trait simple et une boucle', () => {
    expect(readGesture(trait).allure).toBe('trait');
    expect(compatible(readGesture(trait))).toContain('plumeTrait');
    const loop = Array.from({ length: 50 }, (_, i) => ({ x: 100 + 50 * Math.cos(i / 8), y: 100 + 50 * Math.sin(i / 8) }));
    expect(readGesture(loop).allure).toBe('boucle');
    expect(materialize(readGesture(loop))).toBeNull();
  });
  it('pose une lame par bosse, dont la crête arrive au sommet dessiné', () => {
    const g = readGesture(houle);
    const m = materialize(g)!;
    expect(m.start.anchors).toHaveLength(3);
    const lames = grow(m.def, { detail: 1 }, 0, m.start).nodes.filter((n) => n.form === 'lame');
    expect(lames).toHaveLength(3);
    lames.forEach((n, i) => {
      const top = n.ring.map(m.toPage).reduce((a, b) => (b.y < a.y ? b : a));
      expect(Math.abs(top.y - g.bumps[i]!.y)).toBeLessThan(0.2 * g.bumps[i]!.height);
      expect(Math.abs(top.x - g.bumps[i]!.x)).toBeLessThan(0.5 * g.bumps[i]!.width);
    });
  });
  it('la plume suit le trait dessiné', () => {
    const m = materialize(readGesture(trait))!;
    const p = pieces(m.def, grow(m.def, { detail: 1 }, 0, m.start));
    const tip = m.toPage(m.start.base![m.start.base!.length - 1]!);
    expect(Math.hypot(tip.x - trait[39]!.x, tip.y - trait[39]!.y)).toBeLessThan(2);
    expect(p.rings.tige!.length).toBeGreaterThan(0);
    expect(p.rings.barbes!.length).toBeGreaterThan(0);
  });
  it("s'arrête au détail que le temps accordé permet", () => {
    const m = materialize(readGesture(trait))!;
    // horloge d'essai : chaque étape « coûte » 100 ms
    let clock = 0;
    const tick = () => (clock += 50);
    expect(refine(m, 10, 0, 4, tick).detail).toBe(1);
    clock = 0;
    expect(refine(m, 1e6, 0, 4, tick).detail).toBe(4);
    clock = 0;
    const mid = refine(m, 500, 0, 4, tick).detail;
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(4);
  });
});
