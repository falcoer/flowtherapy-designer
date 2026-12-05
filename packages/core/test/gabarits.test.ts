import { describe, expect, it } from 'vitest';
import { SEED_GABARITS, arrange, cleanGabarit, familyOf, guessRoles, placedZones } from '../src/gabarits.js';

const frames = { zone: { l: 0.1, r: 0.1, t: 0.1, b: 0.1 }, marge: { l: 0.05, r: 0.05, t: 0.05, b: 0.05 } };
const story = { width: 1080, height: 1920 };

describe('gabarits de mise en page', () => {
  it('range les formats par famille de proportions', () => {
    expect(familyOf(story)).toBe('tres-haut');
    expect(familyOf({ width: 210, height: 297 })).toBe('haut');
    expect(familyOf({ width: 1080, height: 1080 })).toBe('carre');
    expect(familyOf({ width: 1920, height: 1080 })).toBe('large');
    expect(familyOf({ width: 1640, height: 624 })).toBe('bandeau');
    for (const g of SEED_GABARITS) expect(cleanGabarit(g)).toEqual(g);
  });

  it('pose les emplacements dans leur cadre, avec la part du titre, le miroir et la zone calme', () => {
    const g = SEED_GABARITS.find((x) => x.id === 'colonne-image-fond')!;
    const z = placedZones(g, undefined, frames);
    const titre = z.find((q) => q.role === 'titre')!.rect;
    expect(titre.x0).toBeCloseTo(0.1);
    expect(titre.y0).toBeCloseTo(0.1);
    expect(z.find((q) => q.role === 'image')!.rect).toEqual({ x0: 0, x1: 1, y0: 0, y1: 1 });
    const big = placedZones(g, { title: 1.5 }, frames).find((q) => q.role === 'titre')!.rect;
    expect(big.y1 - big.y0).toBeCloseTo((titre.y1 - titre.y0) * 1.5);
    const infos = placedZones(g, { title: 1.5 }, frames).find((q) => q.role === 'infos')!.rect;
    expect(infos.y1).toBeLessThanOrEqual(0.9 + 1e-9);
    const flip = placedZones(g, { mirror: true }, frames).find((q) => q.role === 'titre')!.rect;
    expect(flip.y1).toBeCloseTo(0.9);
    expect(placedZones(g, { calm: false }, frames).some((q) => q.role === 'calme')).toBe(false);
  });

  it('devine les rôles et range les objets, le libre ne bouge pas', () => {
    const items = [
      { id: 't', kind: 'text', w: 600, h: 200, cx: 500, cy: 300 },
      { id: 'i', kind: 'text', w: 500, h: 80, cx: 500, cy: 900, fields: true },
      { id: 'p', kind: 'photo', w: 800, h: 600, cx: 540, cy: 900 },
      { id: 'n', kind: 'text', w: 300, h: 300, cx: 100, cy: 100, role: null },
    ];
    const roles = guessRoles(items, story);
    expect(roles.get('t')).toBe('titre');
    expect(roles.get('i')).toBe('infos');
    expect(roles.get('p')).toBe('image');
    expect(roles.get('n')).toBe(null);
    const g = SEED_GABARITS.find((x) => x.id === 'colonne-image-haut')!;
    const boxes = arrange(g, { align: 'left' }, frames, story, items);
    expect(boxes.map((b) => b.id).sort()).toEqual(['i', 'p', 't']);
    const t = boxes.find((b) => b.id === 't')!;
    expect(t.w / t.h).toBeCloseTo(3);
    expect(t.cx - t.w / 2).toBeCloseTo(108);
    const p = boxes.find((b) => b.id === 'p')!;
    expect(p.w).toBeLessThanOrEqual(1080 + 1e-6);
    expect(p.cy + p.h / 2).toBeLessThanOrEqual(1920 * 0.5 + 1e-6);
    // image de fond : elle couvre toute la page
    const fond = arrange(SEED_GABARITS.find((x) => x.id === 'colonne-image-fond')!, undefined, frames, story, items).find((b) => b.id === 'p')!;
    expect(fond.h).toBeGreaterThanOrEqual(1920 - 1e-6);
  });
});
