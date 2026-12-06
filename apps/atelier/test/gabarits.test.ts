import { describe, expect, it } from 'vitest';
import { SEED_GABARITS } from '@ftd/core';
import { applyGabarit, assignSlot, seatNew, layoutOf, slotChoices, withLayoutRef, zoneAt } from '../src/gabarits-ui';
import { formatOf, layerBox, setAnchorFrames, type Doc, type Layer } from '../src/model';

const f = formatOf('a4');
const layer = (id: string, kind: Layer['kind'], w: number, h: number, extra: Partial<Layer> = {}): Layer => ({
  id,
  name: id,
  kind,
  anchor: { frame: 'repartition', point: 'h1/2 v1/2' },
  dx: 0,
  dy: 0,
  w,
  h,
  guide: 0,
  height: 0,
  visible: true,
  strokes: [],
  ...extra,
});
const doc = (layers: Layer[], targets?: Doc['targets']): Doc => ({ formatId: 'a4', frame: 'repartition', guides: [], light: 0, layers, ...(targets ? { targets, target: 0 } : {}) });

describe('gabarits dans l’atelier', () => {
  setAnchorFrames({ margins: { top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 }, zone: { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 } });
  const g = SEED_GABARITS.find((x) => x.id === 'haut-image-haut')!;

  it('range les objets et garde le gabarit sur la publication affichée', () => {
    const d = doc([layer('fond', 'surface', 1, 1), layer('titre', 'text', 0.6, 0.15), layer('infos', 'text', 0.5, 0.05, { text: { content: '{date} · {lieu}', font: 'x', weight: 400, italic: false, align: 'left' } }), layer('libre', 'text', 0.3, 0.3, { role: null })], [{ format: 'a4' }]);
    const out = applyGabarit(d, g, { align: 'right' }, f, 'repartition');
    expect(layoutOf(out)).toEqual({ id: g.id, v: 1, p: { align: 'right' } });
    expect(out.targets![0]!.layout?.id).toBe(g.id);
    const by = new Map(out.layers.map((l) => [l.id, l]));
    expect(by.get('titre')!.role).toBe('titre');
    expect(by.get('infos')!.role).toBe('infos');
    expect(by.get('infos')!.text!.align).toBe('right');
    expect(by.get('libre')).toEqual(d.layers[3]);
    const t = layerBox(by.get('titre')!, f);
    expect(zoneAt(g, undefined, f, 'text', t.cx, t.cy)).toBe('titre');
    expect(layoutOf(withLayoutRef(out, undefined))).toBeUndefined();
  });

  it('propose les emplacements compatibles et échange l’occupant', () => {
    const d = applyGabarit(doc([layer('a', 'text', 0.6, 0.15), layer('b', 'text', 0.5, 0.05)]), g, undefined, f, 'repartition');
    const b = d.layers.find((l) => l.id === 'b')!;
    const ch = slotChoices(g, b, d.layers);
    expect(ch.map((c) => c.role)).toEqual(['titre', 'infos', 'image', 'signature', null]);
    expect(ch.find((c) => c.role === 'image')!.off).toBe(true);
    expect(ch.find((c) => c.role === 'titre')!.taken).toBe('a');
    const sw = assignSlot(d, 'b', 'titre', g, undefined, f, 'repartition');
    expect(sw.layers.find((l) => l.id === 'b')!.role).toBe('titre');
    expect(sw.layers.find((l) => l.id === 'a')!.role).toBe('infos');
    expect(assignSlot(d, 'b', null, g, undefined, f, 'repartition').layers.find((l) => l.id === 'b')!.role).toBeNull();
  });

  it('pose un nouvel objet dans l’emplacement libre qu’il élit, jamais sur un occupé', () => {
    const d = applyGabarit(doc([layer('titre', 'text', 0.6, 0.15)]), g, undefined, f, 'repartition');
    const before = d.layers[0]!;
    const withInfos = { ...d, layers: [...d.layers, layer('neuf', 'text', 0.3, 0.05)] };
    const out = seatNew(withInfos, ['neuf'], g, undefined, f, 'repartition');
    const neuf = out.layers.find((l) => l.id === 'neuf')!;
    expect(neuf.role).toBe('infos');
    expect(zoneAt(g, undefined, f, 'text', layerBox(neuf, f).cx, layerBox(neuf, f).cy)).toBe('infos');
    expect(out.layers[0]).toEqual(before);
    // l'emplacement des infos est pris : le suivant reste où il est
    const again = { ...out, layers: [...out.layers, layer('autre', 'text', 0.3, 0.05)] };
    expect(seatNew(again, ['autre'], g, undefined, f, 'repartition')).toBe(again);
  });
});
