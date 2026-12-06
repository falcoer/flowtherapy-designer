import { describe, expect, it } from 'vitest';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';
import { extentOf, rankGenerators, readGesture, type EdgeSet } from '@falcoer/engine-gesture/gesture-match';
import { GENERATORS } from '../src/stickers';

const wave = SHAPE_GENERATORS.wave!;
const mountain = SHAPE_GENERATORS.mountain!;
const cloud = SHAPE_GENERATORS.cloud!;
const arch = SHAPE_GENERATORS.arch!;
/** Contour fermé passant par des sommets (un peu tremblé, comme à main levée). */
const shapeOf = (vs: Array<[number, number]>, per = 30) =>
  vs.flatMap(([x, y], i) => {
    const [x1, y1] = vs[(i + 1) % vs.length]!;
    return Array.from({ length: per }, (_, k) => ({ x: x + ((x1 - x) * k) / per + 1.5 * Math.sin(k * 1.7 + i), y: y + ((y1 - y) * k) / per + 1.5 * Math.cos(k * 1.3 + i) }));
  });
const ellipseOf = (a: number, b: number, rot = 0) =>
  Array.from({ length: 120 }, (_, i) => {
    const t = (2 * Math.PI * i) / 120;
    const [x, y] = [a * Math.cos(t), b * Math.sin(t)];
    return { x: 500 + x * Math.cos(rot) - y * Math.sin(rot), y: 400 + x * Math.sin(rot) + y * Math.cos(rot) + 2 * Math.sin(7 * t) };
  });
const starOf = (n: number, r1: number, r2: number): Array<[number, number]> =>
  Array.from({ length: 2 * n }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / n;
    const r = i % 2 ? r2 : r1;
    return [500 + r * Math.cos(a), 400 + r * Math.sin(a)];
  });
/** Un ∩ : jambes verticales de x0 et x1 jusqu'à y1, voûte en demi-cercle (ou en ogive : pointu) au-dessus de yS. */
const arc = (x0: number, x1: number, yS: number, y1: number, pointed = false) => {
  const r = (x1 - x0) / 2;
  const cx = (x0 + x1) / 2;
  const up = Array.from({ length: 30 }, (_, i) => ({ x: x0, y: y1 - ((y1 - yS) * i) / 29 }));
  const top = Array.from({ length: 61 }, (_, i) => {
    const t = i / 60;
    const x = x0 + (x1 - x0) * t;
    const y = pointed ? yS - 1.6 * r * (1 - Math.abs(2 * t - 1)) ** 0.8 : yS - r * Math.sin(Math.PI * t);
    return { x, y };
  });
  const down = up.map((p) => ({ x: x1, y: p.y })).reverse();
  return [...up, ...top, ...down];
};
const ALL = [...GENERATORS, ...Object.values(SHAPE_GENERATORS)];
/** Trait ondulé : n bosses entre x0 et x1, autour de y, amplitude amp (y vers le bas). */
const wavy = (n: number, x0 = 100, x1 = 900, y = 500, amp = 80) =>
  Array.from({ length: 200 }, (_, i) => {
    const t = i / 199;
    return { x: x0 + (x1 - x0) * t, y: y - amp * Math.abs(Math.sin(Math.PI * n * t)) + (i % 3) * 0.7 };
  });
/** Trait en dents de scie : des pointes vives aux points donnés, reliées en ligne droite. */
const zigzag = (pts: Array<[number, number]>) =>
  pts.flatMap(([x, y], i) => {
    if (!i) return [{ x, y }];
    const [x0, y0] = pts[i - 1]!;
    return Array.from({ length: 24 }, (_, k) => ({ x: x0 + ((x - x0) * (k + 1)) / 24, y: y0 + ((y - y0) * (k + 1)) / 24 }));
  });
const SAW: Array<[number, number]> = [
  [60, 520],
  [200, 380],
  [300, 470],
  [450, 250],
  [560, 440],
  [700, 330],
  [940, 520],
];
const circle = Array.from({ length: 80 }, (_, i) => ({ x: 500 + 200 * Math.cos((i / 80) * 2 * Math.PI), y: 500 + 200 * Math.sin((i / 80) * 2 * Math.PI) }));
const edges: EdgeSet = { page: { left: 0, right: 1000, top: 0, bottom: 800 }, margin: { left: 60, right: 940, top: 60, bottom: 740 }, zone: null };

describe('reconnaissance du tracé', () => {
  it('un trait horizontal ondulé : la vague en tête, ses bosses lues', () => {
    const g = readGesture(wavy(3));
    expect(g.closed).toBe(false);
    expect(g.bumps.length).toBe(3);
    const r = rankGenerators(ALL, g);
    expect(r[0]?.gen).toBe(wave);
    expect(g.bumps[1]!.xc).toBeGreaterThan(450);
    expect(g.bumps[1]!.xc).toBeLessThan(550);
  });

  it('ni un rond, ni un trait droit, ni un trait vertical ne proposent la vague', () => {
    // un rond ne propose que des surfaces fermées, jamais la vague ni la montagne
    const r = rankGenerators(ALL, readGesture(circle));
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((c) => c.gen.gesture!.input === 'closed')).toBe(true);
    // un trait droit propose d'abord le filet ; ni lui ni un trait vertical ne proposent la vague ou la montagne
    const flat = rankGenerators(ALL, readGesture(wavy(0))).map((c) => c.gen);
    expect(flat[0]?.kind).toBe('rule');
    const vertical = wavy(3).map((p) => ({ x: p.y, y: p.x }));
    for (const r of [flat, rankGenerators(ALL, readGesture(vertical)).map((c) => c.gen)]) {
      expect(r).not.toContain(wave);
      expect(r).not.toContain(mountain);
    }
  });

  it('les signatures sont des données : aucun générateur sans signature n’est proposé', () => {
    const r = rankGenerators(ALL, readGesture(wavy(2)));
    expect(r.every((c) => c.gen.gesture)).toBe(true);
  });

  it('étendue : jusqu’à la marge basse ; un bout près de la marge s’y accroche, l’autre reste libre', () => {
    const g = readGesture(wavy(2, 70, 700));
    const ext = extentOf(wave.gesture!, g, edges, 30);
    expect(ext.y1).toBe(740);
    expect(ext.pins.bottom).toBe('margin');
    expect(ext.x0).toBe(60);
    expect(ext.pins.left).toBe('margin');
    expect(ext.x1).toBe(700);
    expect(ext.pins.right).toBeUndefined();
    // près du bord de la page plutôt que de la marge : tenu au bord
    const e2 = extentOf(wave.gesture!, readGesture(wavy(2, 5, 700)), edges, 30);
    expect([e2.x0, e2.pins.left]).toEqual([0, true]);
    // sans marge : le bas de la page, tenu comme une marge (il suivra la marge si on en ajoute une)
    const e3 = extentOf(wave.gesture!, g, { ...edges, margin: null }, 30);
    expect([e3.y1, e3.pins.bottom]).toEqual([800, 'margin']);
  });

  it('la vague tirée du trait : une vague par bosse, eau jusqu’à la marge, boîte calée sur le trait', () => {
    const g = readGesture(wavy(3, 60, 940, 500, 90));
    const ext = extentOf(wave.gesture!, g, edges, 30);
    const { set, box } = wave.fromGesture!(newAnim(wave), g, ext);
    expect(set.count).toBe(3);
    expect(String(set.crest).split(';').length).toBe(3);
    expect(box.x).toBeCloseTo(60, 6);
    expect(box.y + box.h).toBeCloseTo(740, 3);
    expect(box.w / box.h).toBeCloseTo(wave.ratio(newAnim(wave, set)), 6);
    // la crête la plus haute est au-dessus du trait (la lèvre et l’écume dépassent un peu)
    expect(box.y).toBeLessThan(500 - 90);
    // la découpe reste lisible
    const cut = wave.cut({ ...newAnim(wave, set), part: 'water' }, 0, () => 0, { each: () => [] });
    expect(cut.length).toBeGreaterThan(50);
    // tracé de droite à gauche : vague en miroir, toujours calée sur la zone
    const back = readGesture(wavy(3, 60, 940, 500, 90).reverse());
    expect(back.reversed).toBe(true);
    const m = wave.fromGesture!(newAnim(wave), back, extentOf(wave.gesture!, back, edges, 30));
    expect(m.set.mirror).toBe(1);
    expect(m.box.x + m.box.w).toBeCloseTo(940, 3);
  });

  it('des pointes vives : la montagne en tête, la vague ensuite ; des bosses rondes : l’inverse', () => {
    const z = readGesture(zigzag(SAW));
    expect(z.bumps.length).toBe(3);
    expect(z.peaky).toBeGreaterThan(0.8);
    const rz = rankGenerators(ALL, z).map((c) => c.gen);
    expect(rz.slice(0, 2)).toEqual([mountain, wave]);
    const w = readGesture(wavy(3));
    expect(w.peaky).toBeLessThan(0.45);
    const rw = rankGenerators(ALL, w).map((c) => c.gen);
    expect(rw.slice(0, 2)).toEqual([wave, mountain]);
  });

  it('la montagne tirée du trait : un sommet par pointe, à sa place, sol jusqu’à la marge, pointe lue', () => {
    const g = readGesture(zigzag(SAW));
    const ext = extentOf(mountain.gesture!, g, edges, 30);
    const { set, box } = mountain.fromGesture!(newAnim(mountain), g, ext);
    expect(set.count).toBe(3);
    expect(Number(set.sharp)).toBeGreaterThan(0.8);
    expect(box.x).toBeCloseTo(60, 6);
    expect(box.w).toBeCloseTo(880, 3);
    expect(box.y + box.h).toBeCloseTo(740, 3);
    expect(box.w / box.h).toBeCloseTo(mountain.ratio(newAnim(mountain, set)), 6);
    // le plus haut sommet (450, 250) est au haut de la boîte, à sa place en x
    expect(box.y).toBeGreaterThan(250 - 40);
    expect(box.y).toBeLessThan(250 + 5);
    const crest = String(set.crest).split(';').map((c) => c.split(',').map(Number));
    const unit = box.w / Number(set.span);
    expect(60 + crest[1]![2]! * unit).toBeCloseTo(450, 0);
  });

  it('le nuage tiré d’un contour fermé : il épouse le trait, sa base plate est lue', () => {
    // trois bosses en haut, base droite
    const pts = Array.from({ length: 160 }, (_, i) => {
      const t = (2 * Math.PI * i) / 160;
      const s = Math.sin(t);
      const r = s > 0 ? 1 + 0.18 * Math.abs(Math.sin(3 * t)) : 1;
      return { x: 500 + 260 * Math.cos(t) * r, y: 400 - (s > 0 ? 130 * s * r : 0) };
    });
    const g = readGesture(pts);
    expect(g.closed).toBe(true);
    expect(rankGenerators(ALL, g)[0]?.gen).toBe(cloud);
    const ext = extentOf(cloud.gesture!, g, edges, 30);
    expect(ext.pins).toEqual({});
    const { set, box } = cloud.fromGesture!(newAnim(cloud), g, ext);
    expect(Number(set.flat)).toBeGreaterThan(0.8);
    expect(String(set.outline).split(';').length).toBe(64);
    expect(box.w / box.h).toBeCloseTo(cloud.ratio(newAnim(cloud, set)), 6);
    // les bouffées débordent un peu du trait, sans s'en éloigner
    expect(box.x).toBeLessThan(ext.x0 + 1);
    expect(box.x).toBeGreaterThan(ext.x0 - 0.25 * (ext.x1 - ext.x0));
    expect(box.y).toBeLessThan(ext.y0 + 1);
    expect(box.y + box.h).toBeCloseTo(ext.y1, -1);
  });

  it('un ∩ propose l’arche en tête ; ses piliers vont aux pieds du trait, ou à la marge basse tout près', () => {
    const g = readGesture(arc(300, 600, 300, 600));
    expect(g.bumps.length).toBe(1);
    expect(rankGenerators(ALL, g)[0]?.gen).toBe(arch);
    const ext = extentOf(arch.gesture!, g, edges, 30);
    expect(ext.y1).toBeCloseTo(600, 0);
    expect(ext.pins.bottom).toBeUndefined();
    const { set, box } = arch.fromGesture!(newAnim(arch), g, ext);
    expect(box.w / box.h).toBeCloseTo(arch.ratio(newAnim(arch, set)), 6);
    expect(box.x).toBeCloseTo(300, 0);
    expect(box.y + box.h).toBeCloseTo(600, 0);
    // le haut de l'arche tombe près du haut du trait
    expect(Math.abs(box.y - g.bounds.y0)).toBeLessThan(40);
    expect(Number(set.point)).toBeLessThan(0.3);
    // pieds tout près de la marge basse : posés dessus et accrochés
    const near = extentOf(arch.gesture!, readGesture(arc(300, 600, 300, 725)), edges, 30);
    expect(near.y1).toBe(740);
    expect(near.pins.bottom).toBe('margin');
  });

  it('un ∩ pointu donne une ogive ; une colline basse reste à la vague', () => {
    const g = readGesture(arc(300, 600, 400, 650, true));
    expect(rankGenerators(ALL, g)[0]?.gen).toBe(arch);
    const { set } = arch.fromGesture!(newAnim(arch), g, extentOf(arch.gesture!, g, edges, 30));
    expect(Number(set.point)).toBeGreaterThan(0.5);
    const hill = readGesture(wavy(1, 100, 900, 500, 120));
    expect(rankGenerators(ALL, hill)[0]?.gen).toBe(wave);
  });

  it('surfaces fermées : chaque contour propose sa forme en tête', () => {
    const top = (pts: Array<{ x: number; y: number }>) => rankGenerators(ALL, readGesture(pts))[0]?.gen.kind;
    expect(top(circle)).toBe('circle');
    expect(top(ellipseOf(260, 140))).toBe('oval');
    expect(top(ellipseOf(260, 140, 0.6))).toBe('oval');
    expect(top(shapeOf([[200, 250], [800, 250], [800, 550], [200, 550]]))).toBe('rounded');
    expect(top(shapeOf([[500, 150], [750, 400], [500, 650], [250, 400]]))).toBe('diamond');
    expect(top(shapeOf(starOf(3, 220, 110).filter((_, i) => i % 2 === 0)))).toBe('polystar');
    expect(top(shapeOf(starOf(5, 220, 90), 12))).toBe('polystar');
    expect(top(shapeOf(starOf(6, 220, 220 * Math.cos(Math.PI / 6)).filter((_, i) => i % 2 === 0), 24))).toBe('polystar');
  });

  it('surfaces fermées : ce que le trait règle (proportions, inclinaison, côtés, creux, arrondi), boîte au contour', () => {
    const fit = (kind: string, pts: Array<{ x: number; y: number }>) => {
      const gen = SHAPE_GENERATORS[kind]!;
      const g = readGesture(pts);
      const ext = extentOf(gen.gesture!, g, edges, 30);
      const r = gen.fromGesture!(newAnim(gen), g, ext);
      expect(r.box.w / r.box.h, kind).toBeCloseTo(gen.ratio(newAnim(gen, r.set)), 6);
      return r;
    };
    const ov = fit('oval', ellipseOf(260, 140, 0.6));
    expect(Number(ov.set.tilt)).toBeGreaterThan(25);
    expect(Number(ov.set.tilt)).toBeLessThan(45);
    expect(Number(ov.set.stretch)).toBeGreaterThan(0.35);
    const rect = fit('rounded', shapeOf([[200, 250], [800, 250], [800, 550], [200, 550]]));
    expect(Number(rect.set.round)).toBeLessThan(0.1);
    expect(rect.box.x).toBeCloseTo(198, -1);
    expect(rect.box.w).toBeGreaterThan(590);
    const st = fit('polystar', shapeOf(starOf(5, 220, 90), 12));
    expect(st.set.n).toBe(5);
    expect(Number(st.set.inner)).toBeGreaterThan(0.4);
    expect(st.set.turn).toBe(0);
    const hex = fit('polystar', shapeOf(starOf(6, 220, 220 * Math.cos(Math.PI / 6)).filter((_, i) => i % 2 === 0), 24));
    expect(hex.set.n).toBe(6);
    expect(Number(hex.set.inner)).toBeLessThan(0.15);
    const c = fit('circle', circle);
    expect(c.box.w).toBeCloseTo(400, -1);
  });
});

describe('étendue : le bout de départ choisit ses repères', () => {
  const zoned: EdgeSet = { ...edges, zone: { left: 200, right: 800, top: 150, bottom: 600 } };
  /** Trait ondulé de x0 à x1 ; à rebours, il est tracé de droite à gauche. */
  const stroke = (x0: number, x1: number, back = false) => {
    const p = wavy(2, x0, x1, 400, 60);
    return readGesture(back ? [...p].reverse() : p);
  };

  it('départ au bord de la page : seul le bord d’en face attire l’autre bout, le bas est celui de la page', () => {
    // l'autre bout est près de la marge droite (940) mais pas du bord (1000) : il reste libre
    const e = extentOf(wave.gesture!, stroke(5, 930), edges, 30);
    expect([e.x0, e.pins.left]).toEqual([0, true]);
    expect([e.x1, e.pins.right]).toEqual([930, undefined]);
    expect([e.y1, e.pins.bottom]).toEqual([800, true]);
    const e2 = extentOf(wave.gesture!, stroke(5, 985), edges, 30);
    expect([e2.x1, e2.pins.right]).toEqual([1000, true]);
  });

  it('départ sur la marge : marge d’en face et marge basse', () => {
    const e = extentOf(wave.gesture!, stroke(65, 990), edges, 30);
    expect([e.x0, e.pins.left]).toEqual([60, 'margin']);
    // près du bord de la page (1000) mais loin de la marge (940) : il ne s'accroche qu'à la marge, il reste donc libre
    expect([e.x1, e.pins.right]).toEqual([990, undefined]);
    expect([e.y1, e.pins.bottom]).toEqual([740, 'margin']);
    const e2 = extentOf(wave.gesture!, stroke(65, 925), edges, 30);
    expect([e2.x1, e2.pins.right]).toEqual([940, 'margin']);
  });

  it('départ sur la zone d’intérêt : l’autre extrémité de la zone et le bas de la zone, même tracé de droite à gauche', () => {
    const e = extentOf(wave.gesture!, stroke(210, 790, true), zoned, 30);
    expect([e.x0, e.pins.left, e.x1, e.pins.right]).toEqual([200, 'zone', 800, 'zone']);
    expect([e.y1, e.pins.bottom]).toEqual([600, 'zone']);
  });

  it('jamais au-delà de la page', () => {
    const e = extentOf(wave.gesture!, stroke(-40, 1060), edges, 30);
    expect(e.x0).toBeGreaterThanOrEqual(0);
    expect(e.x1).toBeLessThanOrEqual(1000);
    expect(e.y1).toBeLessThanOrEqual(800);
  });
});
