import { describe, expect, it } from 'vitest';
import { resolveCharte, type Charte } from '@ftd/core';
import { barItems, blockFamily, tokenFamily } from '../src/palette-bar';
import type { Guide } from '../src/model';
import type { ObjetEntry } from '../src/objets';

const brand: Charte = { tokens: [
  { id: 'principale', kind: 'color', name: 'Principale', value: { hex: '#7a5cff' }, v: 1 },
  { id: 'police-titres', kind: 'font', name: 'Titres', value: 'inter', v: 1 },
  { id: 'trait', kind: 'width', name: 'Trait', value: 0.01, v: 1 },
] };
const campaign: Charte = { tokens: [{ id: 'principale', kind: 'color', name: 'Principale', value: { hex: '#e8862a' }, v: 1 }] };
const guides: Guide[] = [
  { name: 'Principale', type: 'color', color: '#e8862a', token: { t: 'principale', at: 'campaign', v: 1 } },
  { name: 'Rose', type: 'color', color: '#ff88aa' },
  { name: 'Photo', type: 'image', src: 'x.png' } as unknown as Guide,
];
const entry = (id: string, block: ObjetEntry['block']): ObjetEntry => ({ id, title: id, updated: '', at: [], block, thumb: '' }) as unknown as ObjetEntry;

describe('palette de la barre d’outils', () => {
  it('réunit la charte, les couleurs libres du document et les blocs de la bibliothèque', () => {
    const res = resolveCharte({ brand, campaign });
    const items = barItems(res, new Set(['principale']), guides, [entry('bois', 'material'), entry('vert', 'color'), entry('chat', 'objet')], new Set([1]));
    expect(items.map((x) => x.key)).toEqual(['t:principale', 'g:1', 't:trait', 't:police-titres', 'b:vert', 'b:bois']);
    const p = items[0]!;
    expect(p.type === 'token' && p.source).toBe('campaign'); // la campagne surcharge la marque : une seule bulle, à son niveau
    // la couleur liée au jeton et le revêtement d'image ne reviennent pas ; l'objet de la bibliothèque non plus
    expect(items.some((x) => x.key === 'g:0' || x.key === 'g:2' || x.key === 'b:chat')).toBe(false);
  });
  it('range chaque élément dans sa famille', () => {
    expect(tokenFamily('color')).toBe('color');
    expect(tokenFamily('border')).toBe('edge');
    expect(tokenFamily('radius')).toBe('shape');
    expect(tokenFamily('textStyle')).toBe('text');
    expect(blockFamily('palette')).toBe('color');
    expect(blockFamily('varnish')).toBe('varnish');
    expect(blockFamily('objet')).toBe(null);
  });
});
