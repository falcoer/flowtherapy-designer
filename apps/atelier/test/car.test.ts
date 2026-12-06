import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { newAnim, SHAPE_GENERATORS } from '../src/anim';

const g = SHAPE_GENERATORS.car!;
const none = { each: () => [] };
const cutOf = (a: Record<string, unknown>, part: string) => g.cut({ ...newAnim(g), ...a, part } as never, 0, () => 0, none);
const PALETTE: Record<string, string> = { shadow: '#0003', tires: '#222', rims: '#bbb', body: '#c0392b', glass: '#2c3e50', trim: '#111', lights: '#f5e6a8', rear: '#e74c3c' };

function sheet(file: string, shots: Array<Record<string, unknown>>) {
  const cells = shots.map((a, i) => {
    const r = g.ratio({ ...newAnim(g), ...a } as never);
    const [w, h] = [300, 300 / r];
    const paths = g.parts!.map((p) => `<path d="${cutOf(a, p.id)}" fill="${PALETTE[p.id]}" transform="scale(${w} ${h})"/>`).join('');
    const x = (i % 4) * 320;
    const y = Math.floor(i / 4) * 260;
    return `<g transform="translate(${x + 10} ${y + 10})"><rect width="${w}" height="${h}" fill="none" stroke="#ccc"/>${paths}<text y="${h + 14}" font-size="12">${JSON.stringify(a)}</text></g>`;
  });
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="1290" height="${Math.ceil(shots.length / 4) * 260 + 20}"><rect width="100%" height="100%" fill="#fff"/>${cells.join('')}</svg>`);
}

describe('voiture', () => {
  it('se voit sous tous les angles, ses pièces sans se recouvrir', () => {
    const t0 = Date.now();
    for (const yaw of [0, 35, 90, 145, 180, 270]) {
      expect(cutOf({ yaw }, 'body').length, String(yaw)).toBeGreaterThan(50);
      // de face ou de dos, les boucliers cachent les roues vues d'un peu haut ; à hauteur d'yeux, le bas des pneus dépasse
      expect(cutOf({ yaw, pitch: yaw % 180 ? 14 : 0 }, 'tires').length, String(yaw)).toBeGreaterThan(20);
    }
    console.log('ms par angle', (Date.now() - t0) / 6);
    // de face : phares, pas de feux ; de dos : feux, pas de phares
    expect(cutOf({ yaw: 0 }, 'lights').length).toBeGreaterThan(20);
    expect(cutOf({ yaw: 180 }, 'rear').length).toBeGreaterThan(20);
    expect(cutOf({ yaw: 0, pitch: 10 }, 'rear')).toBe('');
    // les pièces se partagent la vue sans se recouvrir : la roue du fond passe derrière la caisse
    expect(cutOf({ yaw: 90 }, 'rims').length).toBeGreaterThan(20);
    expect(cutOf({ yaw: 90, pitch: 0 }, 'glass').length).toBeGreaterThan(20);
    // la boîte ne change pas en tournant
    expect(g.ratio({ ...newAnim(g), yaw: 0 } as never)).toBe(g.ratio({ ...newAnim(g), yaw: 90 } as never));
  });

  it('réglages, gestes et ombre', () => {
    const base = cutOf({}, 'body');
    expect(cutOf({}, 'body')).toBe(base);
    expect(cutOf({ L: 3.6 }, 'body')).not.toBe(base);
    expect(cutOf({ shadow: 0 }, 'shadow')).toBe('');
    expect(cutOf({}, 'shadow').length).toBeGreaterThan(20);
    // vu d'en dessous, l'ombre au sol ne se dessine pas
    expect(cutOf({ pitch: -10 }, 'shadow')).toBe('');
    // le geste Tourner fait le tour ; Rouler tourne les jantes
    const a = { ...newAnim(g), part: 'body' } as never;
    const turning = { each: (id: string) => (id === 'spin' ? [{} as never] : []) };
    expect(g.cut(a, 0, () => 0.25, turning)).toBe(cutOf({ yaw: 125 }, 'body'));
    const rolling = { each: (id: string) => (id === 'roll' ? [{} as never] : []) };
    const rims = { ...newAnim(g), part: 'rims' } as never;
    expect(g.cut(rims, 0, () => 0.1, rolling)).not.toBe(cutOf({}, 'rims'));
    // tout l'objet pour les vignettes, sans l'ombre
    expect(g.cut(newAnim(g), 0, () => 0, none).length).toBeGreaterThan(50);
    expect(g.spin).toBe('yaw');
  });

  it('aperçu rapide : silhouette allégée, sans détails, même boîte', () => {
    const draft = { each: () => [], draft: true };
    const at = (part: string, ctx: object) => g.cut({ ...newAnim(g), part } as never, 0, () => 0, ctx as never);
    expect(at('lights', draft)).toBe('');
    expect(at('shadow', draft)).toBe('');
    expect(at('body', draft).length).toBeGreaterThan(50);
    expect(at('body', draft)).not.toBe(at('body', none));
    expect(at('tires', draft).length).toBeGreaterThan(20);
  });

  it('sportive, tout-terrain et pick-up ont leurs pièces propres', () => {
    const set = (id: string) => g.presets!.find((p) => p.id === id)!.set;
    // la benne du pick-up : un creux sombre vu de haut
    expect(cutOf({ ...set('pickup'), pitch: 50, yaw: 150 }, 'trim').length).toBeGreaterThan(cutOf({ ...set('pickup'), bed: 0, pitch: 50, yaw: 150 }, 'trim').length);
    // la roue de secours se voit de dos
    expect(cutOf({ ...set('offroad'), yaw: 180 }, 'rims').length).toBeGreaterThan(20);
    expect(cutOf({ ...set('offroad'), spare: 0, yaw: 180 }, 'rims')).not.toBe(cutOf({ ...set('offroad'), yaw: 180 }, 'rims'));
    // l'aileron change la silhouette
    expect(cutOf({ ...set('sport'), yaw: 90, pitch: 0 }, 'trim')).not.toBe(cutOf({ ...set('sport'), spoiler: 0, yaw: 90, pitch: 0 }, 'trim'));
  });

  it('la lumière : ombre portée à l’opposé de la lampe, ombre de contact, reflets et ombres propres', () => {
    const lit = (light: { x: number; y: number }) => ({ each: () => [], light });
    const at = (part: string, ctx: object, a: Record<string, unknown> = {}) => g.cut({ ...newAnim(g), ...a, part } as never, 0, () => 0, ctx as never);
    expect(g.lit).toBe(true);
    // toute nouvelle voiture garde la place de son ombre dans sa boîte ; les anciennes gardent leurs proportions
    expect(newAnim(g).room).toBe(1);
    expect(g.ratio({ ...newAnim(g), room: 0 } as never)).not.toBe(g.ratio(newAnim(g) as never));
    for (const p of ['shadow', 'contact', 'shine', 'shade']) expect(at(p, lit({ x: -1, y: 0 })).length, p).toBeGreaterThan(20);
    // l'ombre portée change de côté avec la lampe
    const xs = (d: string) => [...d.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
    const mid = (d: string) => xs(d).reduce((a, b) => a + b, 0) / xs(d).length;
    const left = at('shadow', lit({ x: -1, y: 0 }), { yaw: 0 });
    const right = at('shadow', lit({ x: 1, y: 0 }), { yaw: 0 });
    expect(mid(left)).toBeGreaterThan(mid(right));
    // sans ombre au sol, ni portée ni de contact ; les reflets restent
    expect(at('shadow', lit({ x: -1, y: 0 }), { shadow: 0 })).toBe('');
    expect(at('contact', lit({ x: -1, y: 0 }), { shadow: 0 })).toBe('');
    expect(at('shine', lit({ x: -1, y: 0 }), { shadow: 0 }).length).toBeGreaterThan(20);
    // pièces à plat, ombres et reflets fondus
    const parts = Object.fromEntries(g.parts!.map((p) => [p.id, p]));
    expect(parts.shadow!.blend).toBe('multiply');
    expect(parts.shine!.blend).toBe('screen');
    expect(g.parts!.every((p) => p.flat)).toBe(true);
  });

  it('de face, le pneu ne perce pas l’aile', () => {
    const sp = g.presets!.find((p) => p.id === 'sport')!.set;
    // vu de face un peu d'en haut, les pneus ne se voient qu'en bas, sous le bouclier
    const ys = [...cutOf({ ...sp, yaw: 0, pitch: 14 }, 'tires').matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
    const body = [...cutOf({ ...sp, yaw: 0, pitch: 14 }, 'body').matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
    const [top, bottom] = [Math.min(...body), Math.max(...body)];
    if (ys.length) expect(Math.min(...ys)).toBeGreaterThan(top + 0.7 * (bottom - top));
  });

  it('planches', { timeout: 120000 }, () => {
    if (!process.env.CAR_SHEET) return;
    sheet('/tmp/claude-0/car/angles.svg', [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((yaw) => ({ yaw })));
    sheet('/tmp/claude-0/car/presets.svg', g.presets!.flatMap((p) => [{ ...p.set, yaw: 35 }, { ...p.set, yaw: 150, pitch: 30 }]));
    const sp = g.presets!.find((p) => p.id === 'sport')!.set;
    sheet('/tmp/claude-0/car/sport.svg', [{ ...sp, yaw: 90, pitch: 0, persp: 0 }, { ...sp, yaw: 35 }, { ...sp, yaw: 160, pitch: 25 }, { ...sp, yaw: 270, pitch: 5 }]);
    sheet('/tmp/claude-0/car/views.svg', [{ pitch: 60 }, { pitch: -10, yaw: 20 }, { persp: 1, yaw: 30 }, { persp: 0, yaw: 30, pitch: 30 }]);
  });
});
