/**
 * Blocs de la bibliothèque (dialogue du ＋) : un objet à poser, ou un réglage tiré d'un objet (couleur,
 * palette, matière, vernis, bord, volume) à donner à un autre. Rangés comme les objets préparés (objets.ts),
 * avec leur section ; un réglage y est porté par une couche réduite à ce réglage.
 */
import type { Format } from '@ftd/core';
import { guideColor, uid, anchorFor, guideFrameNow, type Doc, type Guide, type Layer } from './model';
import { isVarnish, varnishOf } from './palettes';
import type { SlotPayload } from './slot-drag';
import { packAttrs, type BlockKind, type ObjetDoc } from './objets';

/** Les champs du volume d'un objet : ce qu'un bloc Volume emporte et redonne. */
export const VOLUME_KEYS = ['volume', 'extrude', 'bevel', 'bevelProfile', 'bevelSoft', 'bevelAxis', 'bevelHeight', 'bevelBorder'] as const;

export const BLOCK_WORD: Record<BlockKind, string> = {
  objet: 'Objet',
  color: 'Couleur',
  palette: 'Palette',
  material: 'Matière',
  varnish: 'Vernis',
  edge: 'Bord',
  volume: 'Volume',
};

/** Un bloc prêt à ranger : son nom, son contenu, et l'objet d'exemple qui en fait la vignette. */
export interface BlockDraft {
  title: string;
  doc: ObjetDoc;
  /** Couches dessinées pour la vignette (l'objet lui-même, ou un carré d'exemple qui porte le réglage). */
  sample?: Layer[];
  /** Vignette déjà faite (palette : des bandes de couleur). */
  thumb?: string;
}

/** Un carré arrondi d'exemple au centre du format, qui reçoit le réglage du bloc. */
export function sampleLayer(f: Format, guide: number, extra: Partial<Layer> = {}): Layer {
  const a = anchorFor(guideFrameNow(), f, f.width / 2, f.height / 2);
  return { id: uid(), name: 'Exemple', kind: 'shape', shape: 'rounded', anchor: a.anchor, dx: a.dx, dy: a.dy, w: 0.4, h: 0.4, guide, height: 0, visible: true, strokes: [], ...extra } as Layer;
}

/** Le réglage d'une couche, seul : les champs que le bloc emporte. */
function attrsOf(from: Layer, kind: BlockKind, edge?: 'border' | 'glow' | 'trim'): Partial<Layer> {
  if (kind === 'material') return { material: from.material, ...(from.opacity !== undefined ? { opacity: from.opacity } : {}) };
  if (kind === 'varnish') {
    const v = varnishOf(from);
    return { fx: v ? [{ ...v, off: undefined }] : [] };
  }
  if (kind === 'edge' && edge) return { [edge]: JSON.parse(JSON.stringify(from[edge])) } as Partial<Layer>;
  if (kind === 'volume') {
    const out: Record<string, unknown> = {};
    for (const k of VOLUME_KEYS) if (from[k] !== undefined) out[k] = JSON.parse(JSON.stringify(from[k]));
    return out as Partial<Layer>;
  }
  return {};
}

/** Un réglage tiré d'une pastille des attributs (teinte, vernis, matière, bord, volume) devenu bloc. */
export function draftOfSlot(p: SlotPayload | { kind: 'volume' }, from: Layer, doc: Doc, f: Format, name: string): BlockDraft | null {
  if (p.kind === 'image') return null;
  if (p.kind === 'tint') return draftOfColor(from.guide, doc, f);
  const kind: BlockKind = p.kind === 'edge' ? 'edge' : p.kind;
  const edge = p.kind === 'edge' ? p.k : undefined;
  const attrs = attrsOf(from, kind, edge);
  // la couche réduite garde la teinte de l'objet (un bord la reprend souvent), renumérotée avec celles du réglage
  const bare = { ...sampleLayer(f, from.guide), ...attrs } as Layer;
  const { layer, guides } = packAttrs(bare, doc);
  const title = name || `${BLOCK_WORD[kind]} de « ${from.name} »`;
  return {
    title,
    doc: { layers: [layer], guides, at: [[0, 0]], block: kind, ...(edge ? { edge } : {}) },
    sample: [{ ...bare, id: uid() }],
  };
}

export function draftOfColor(i: number, doc: Doc, f: Format): BlockDraft | null {
  const g = doc.guides[i];
  if (!g) return null;
  const s = sampleLayer(f, i);
  return { title: g.name || 'Couleur', doc: { layers: [], guides: [g], at: [], block: 'color' }, sample: [s] };
}

/** La palette entière du document (couleurs et revêtements), en un bloc. */
export function draftOfPalette(doc: Doc, title = 'Palette'): BlockDraft | null {
  const guides = doc.guides.filter((g) => g.type !== 'image');
  if (!guides.length) return null;
  return { title, doc: { layers: [], guides, at: [], block: 'palette' }, thumb: stripes(guides) };
}

/** Vignette d'une palette : une bande par couleur. */
export function stripes(gs: Guide[]): string {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const ctx = c.getContext('2d')!;
  const n = Math.min(gs.length, 12);
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = guideColor(gs[k]);
    ctx.fillRect(Math.floor((k * 160) / n), 0, Math.ceil(160 / n) + 1, 160);
  }
  return c.toDataURL('image/png');
}

/**
 * Ce qu'une couche reçoit d'un bloc réglage, une fois ses guides versés dans la palette (`attrs` déjà
 * renuméroté). Sans `patch`, rien à donner.
 */
export function patchOfBlock(kind: BlockKind, attrs: Layer, to: Layer, edge?: 'border' | 'glow' | 'trim'): { patch?: Partial<Layer>; msg: string } {
  const name = to.name;
  if (kind === 'material') return attrs.material ? { patch: { material: attrs.material, ...(attrs.opacity !== undefined ? { opacity: attrs.opacity } : {}) }, msg: `« ${name} » prend la matière` } : { msg: '' };
  if (kind === 'varnish') {
    const v = (attrs.fx ?? []).find(isVarnish);
    return v ? { patch: { fx: [...(to.fx ?? []).filter((x) => !isVarnish(x)), v] }, msg: `« ${name} » prend le vernis` } : { msg: '' };
  }
  if (kind === 'edge' && edge) {
    if (to.kind === 'surface') return { msg: 'La surface de fond n’a pas de bord' };
    return attrs[edge] ? { patch: { [edge]: attrs[edge] } as Partial<Layer>, msg: `« ${name} » prend ${edge === 'border' ? 'le bord' : edge === 'glow' ? 'la lueur' : 'le rognage'}` } : { msg: '' };
  }
  if (kind === 'volume') {
    const patch: Record<string, unknown> = {};
    for (const k of VOLUME_KEYS) patch[k] = attrs[k];
    return { patch: patch as Partial<Layer>, msg: `« ${name} » prend le volume` };
  }
  return { msg: '' };
}
