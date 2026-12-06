import { describe, expect, it } from 'vitest';
import { advance, burntAlpha, fan, footprint, guardDisc, holdMask, ignite, makeField, sweep } from '../src/consume';

/** Image 64 × 64 : fond gris uni, un disque rouge au centre (l'objet à garder). */
function scene(w = 64, h = 64) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const inDisc = (x - 32) ** 2 + (y - 32) ** 2 < 12 ** 2;
      px.set(inDisc ? [210, 40, 40, 255] : [128, 128, 128, 255], o);
    }
  return makeField(px, w, h);
}
const count = (a: Uint8Array) => a.reduce((s, v) => s + v, 0);

describe('Consumer', () => {
  it('une pression plus longue consume davantage', () => {
    const F = scene();
    const P = ignite(F, 4, 4, 2, { edges: 0.7 });
    advance(F, P, 10, 0);
    const short = count(F.burnt);
    advance(F, P, 20, 0.5);
    expect(count(F.burnt)).toBeGreaterThan(short);
  });

  it('le fond uni part, l’objet contrasté résiste', () => {
    const F = scene();
    const P = ignite(F, 4, 4, 2, { edges: 0.7 });
    advance(F, P, 120, 1);
    // tout le fond est atteint (le coin opposé brûle) mais le centre du disque rouge tient
    expect(F.burnt[60 * 64 + 60]).toBe(1);
    expect(F.burnt[32 * 64 + 32]).toBe(0);
  });

  it('sans bords (réglage à 0), la flamme traverse tout', () => {
    const F = scene();
    const P = ignite(F, 4, 4, 2, { edges: 0 });
    advance(F, P, 120, 1);
    expect(F.burnt[32 * 64 + 32]).toBe(1);
  });

  it('une zone protégée ne brûle jamais', () => {
    const F = scene();
    guardDisc(F, 50, 10, 5, true);
    const P = ignite(F, 4, 4, 2, { edges: 0 });
    advance(F, P, 1000, 1);
    expect(F.burnt[10 * 64 + 50]).toBe(0);
    expect(F.burnt[60 * 64 + 4]).toBe(1);
  });

  it('glisser étend le foyer ; le consumé sort en alpha', () => {
    const F = scene();
    const P = ignite(F, 4, 4, 2, { edges: 0.7 });
    advance(F, P, 1, 0);
    fan(F, P, 4, 58, 2);
    advance(F, P, 1, 0);
    expect(F.burnt[58 * 64 + 4]).toBe(1);
    const a = burntAlpha(F);
    expect(a[(58 * 64 + 4) * 4 + 3]).toBeGreaterThan(128);
    expect(a[(32 * 64 + 32) * 4 + 3]).toBe(0);
  });
});

describe('Consumer : miettes', () => {
  it('un petit îlot coupé du reste brûle avec lui, pas l’objet', () => {
    const F = scene();
    // tout brûle sauf le disque et un îlot de 2 × 2 pixels
    for (let i = 0; i < F.burnt.length; i++) {
      const x = i % 64;
      const y = (i - x) / 64;
      const inDisc = (x - 32) ** 2 + (y - 32) ** 2 < 12 ** 2;
      const crumb = x >= 5 && x < 7 && y >= 5 && y < 7;
      F.burnt[i] = inDisc || crumb ? 0 : 1;
    }
    expect(sweep(F, 1)).toBe(4);
    expect(F.burnt[5 * 64 + 5]).toBe(1);
    expect(F.burnt[32 * 64 + 32]).toBe(0);
  });
});

describe('Consumer : validation', () => {
  it('un trait protégé d’un pixel entouré de cendre reste protégé après le lissage', () => {
    const F = scene();
    F.burnt.fill(1);
    for (let y = 10; y < 50; y++) {
      F.guard[y * 64 + 20] = 1;
      F.burnt[y * 64 + 20] = 0;
    }
    const a = burntAlpha(F);
    for (let y = 10; y < 50; y++) expect(a[(y * 64 + 20) * 4 + 3]).toBe(0);
  });
});

describe('Consumer : personnes détectées', () => {
  it('une personne détectée résiste longtemps sans être intouchable', () => {
    const F = scene();
    // la « personne » : la moitié droite de l'image, de même couleur que le fond
    holdMask(F, { w: 2, h: 1, data: new Float32Array([0, 1]) });
    const P = ignite(F, 4, 4, 2, { edges: 0.7 });
    advance(F, P, 40, 1);
    expect(F.burnt[4 * 64 + 20]).toBe(1);
    expect(F.burnt[4 * 64 + 40]).toBe(0);
    advance(F, P, 4000, 2);
    expect(F.burnt[4 * 64 + 40]).toBe(1);
  });
  it('une nouvelle pression repart de la pointe, pas de tout le bord déjà consumé', () => {
    // fond uni : une première pression dans le coin, puis une seconde posée au milieu de la cendre
    const px = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) px.set([128, 128, 128, 255], i * 4);
    const F = makeField(px, 64, 64);
    advance(F, ignite(F, 0, 0, 2, { edges: 0.7 }), 6, 0);
    const before = F.burnt.slice();
    const P = ignite(F, 1, 1, 2, { edges: 0.7 });
    advance(F, P, 14, 1);
    // avant : la flamme traversait toute la cendre et rongeait tout son bord ; maintenant rien
    // ne brûle loin de la pointe (le bord de la cendre est hors de portée)
    let far = 0;
    for (let i = 0; i < F.burnt.length; i++) if (F.burnt[i] && !before[i] && Math.hypot((i % 64) - 1, Math.floor(i / 64) - 1) > 2 * 3 + 1) far++;
    expect(far).toBe(0);
    // posée au bord de la cendre, elle mord à cet endroit seulement
    const Q = ignite(F, 14, 14, 2, { edges: 0.7 });
    advance(F, Q, 2.4, 2);
    expect(F.burnt[17 * 64 + 17]).toBe(1);
    expect(F.burnt[0 * 64 + 26]).toBe(0);
  });
  it('les pointes : plate plus fine que ronde, tournée ; le lissage garde le bord au même endroit', () => {
    const G = { w: 64, h: 64 };
    const n = (tip?: { shape: 'round' | 'flat' | 'triangle'; rot: number }) => {
      let k = 0;
      footprint(G, 32, 32, 10, tip, () => k++);
      return k;
    };
    expect(n({ shape: 'flat', rot: 0 })).toBeLessThan(n() / 3);
    expect(n({ shape: 'triangle', rot: 0 })).toBeLessThan(n());
    // plate horizontale : (40, 32) dedans, (32, 40) dehors ; tournée d'un quart de tour, l'inverse
    const has = (rot: number, x: number, y: number) => {
      let hit = false;
      footprint(G, 32, 32, 10, { shape: 'flat', rot }, (i) => (hit ||= i === y * 64 + x));
      return hit;
    };
    expect(has(0, 40, 32) && !has(0, 32, 40)).toBe(true);
    expect(has(Math.PI / 2, 32, 40) && !has(Math.PI / 2, 40, 32)).toBe(true);
    const F = scene();
    for (let i = 0; i < F.burnt.length; i++) F.burnt[i] = i % 64 < 20 ? 1 : 0;
    const soft = burntAlpha(F, 1);
    expect(soft[(32 * 64 + 10) * 4 + 3]).toBe(255);
    expect(soft[(32 * 64 + 30) * 4 + 3]).toBe(0);
  });
});
