import { dropToken, KIND_NAMES, liftToken, putToken, tokenId, tokenValue, type Charte, type CharteLevel, type CharteMode, type ColorValue, type Resolved, type TokenKind, type TokenValues } from '@ftd/core';
import { FIELD_KIND, fieldValue, guideValue, guideWith, linkField, linkOf, revertField, revertGuide, unlinkField } from './charte';
import type { CharteField, CharteLink, Doc, Guide, Layer } from './model';

/**
 * Les champs du panneau des attributs qui reçoivent une bulle de la charte : ceux de l'objet (Layer.tokens)
 * et ses couleurs, qui passent par une couleur du document (Guide.token) partagée par les objets qui l'utilisent.
 */
export type ColorField = 'tint' | 'border.color' | 'border.color2' | 'glow.color';
export type UiField = CharteField | ColorField;
export const COLOR_FIELDS: readonly ColorField[] = ['tint', 'border.color', 'border.color2', 'glow.color'];
export const isColorField = (f: UiField): f is ColorField => (COLOR_FIELDS as readonly string[]).includes(f);
export const uiKind = (f: UiField): TokenKind => (isColorField(f) ? 'color' : FIELD_KIND[f]);
export const FIELD_NAMES: Record<UiField, string> = {
  tint: 'Teinte',
  'border.color': 'Couleur du bord',
  'border.color2': 'Couleur extérieure',
  'glow.color': 'Couleur de la lueur',
  border: 'Bord',
  'border.width': 'Épaisseur du bord',
  radius: 'Arrondi',
  'text.font': 'Police',
  'text.style': 'Style de texte',
};

/** Le numéro de couleur d'un champ couleur, si l'objet a ce champ. */
export function guideOf(l: Layer, f: ColorField): number | undefined {
  if (f === 'tint') return l.kind === 'photo' ? undefined : l.guide;
  if (f === 'border.color') return l.border?.guide;
  if (f === 'border.color2') return l.border?.style === 'double' ? (l.border.guide2 ?? 1) : undefined;
  return l.glow?.guide;
}
function withGuide(l: Layer, f: ColorField, i: number): Layer {
  if (f === 'tint') return { ...l, guide: i };
  if (f === 'border.color') return l.border ? { ...l, border: { ...l.border, guide: i } } : l;
  if (f === 'border.color2') return l.border ? { ...l, border: { ...l.border, guide2: i } } : l;
  return l.glow ? { ...l, glow: { ...l.glow, guide: i } } : l;
}

/** Le lien d'un champ (pour une couleur : celui de la couleur qu'il utilise). */
export function linkAt(l: Layer, f: UiField, guides: Guide[]): CharteLink | undefined {
  if (!isColorField(f)) return l.tokens?.[f];
  const i = guideOf(l, f);
  const g = i === undefined ? undefined : guides[i];
  return g && g.type !== 'image' ? g.token : undefined;
}
/** La valeur d'un champ, dans la forme d'un jeton de son type. */
export function uiValue(l: Layer, f: UiField, guides: Guide[]): TokenValues[TokenKind] | undefined {
  if (!isColorField(f)) return fieldValue(l, f);
  const i = guideOf(l, f);
  const g = i === undefined ? undefined : guides[i];
  return g ? guideValue(g) : undefined;
}
/** L'objet a-t-il ce champ (un bord pour l'épaisseur du bord, un texte pour la police…) ? */
export const hasField = (l: Layer, f: UiField, guides: Guide[]) => (f === 'border' ? l.kind !== 'surface' : f === 'radius' ? l.shape === 'rounded' || !!l.gen : uiValue(l, f, guides) !== undefined);

/** Les jetons qu'utilise le document (objets de toutes les publications, couleurs). */
export function usedTokens(d: Doc): Set<string> {
  const out = new Set<string>();
  for (const g of d.guides) if (g.type !== 'image' && g.token) out.add(g.token.t);
  for (const l of [...d.layers, ...(d.pubs ?? []).flatMap((p) => p?.layers ?? [])]) for (const k of Object.values(l.tokens ?? {})) if (k) out.add(k.t);
  return out;
}

const mapLayers = (d: Doc, ids: ReadonlySet<string>, fn: (l: Layer) => Layer): Doc => ({ ...d, layers: d.layers.map((l) => (ids.has(l.id) ? fn(l) : l)) });

/**
 * La couleur du document qui tient un jeton : celle déjà liée, sinon celle de même rôle (une couleur de variante),
 * sinon une nouvelle à la suite (les numéros des autres ne bougent pas).
 */
function guideFor(guides: Guide[], r: Resolved, mode: CharteMode): { guides: Guide[]; i: number } {
  const id = r.token.id;
  const value = tokenValue(r.token, mode) as ColorValue;
  let i = guides.findIndex((g) => g.type !== 'image' && g.token?.t === id && !g.token.own);
  if (i >= 0) return { guides, i };
  i = guides.findIndex((g) => g.type !== 'image' && !g.token && (g.role === id || (id === 'principale' && g.role === 'accent')));
  if (i >= 0) return { guides: guides.map((g, j) => (j === i ? guideWith(g, value, linkOf(r, mode), r.token.name) : g)), i };
  const fresh = guideWith({ name: r.token.name, type: 'color', color: value.hex }, value, linkOf(r, mode));
  return { guides: [...guides, fresh], i: guides.length };
}

/** Dépose une bulle sur un champ des objets choisis : lien (pas copie). Rien ne change si le type ne correspond pas. */
export function dropOnField(d: Doc, ids: ReadonlySet<string>, f: UiField, r: Resolved, mode: CharteMode): Doc {
  if (uiKind(f) !== r.token.kind) return d;
  if (isColorField(f)) {
    const { guides, i } = guideFor(d.guides, r, mode);
    return mapLayers({ ...d, guides }, ids, (l) => (guideOf(l, f) === undefined ? l : withGuide(l, f, i)));
  }
  return mapLayers(d, ids, (l) => (hasField(l, f, d.guides) ? (linkField(l, f, r, mode, d.guides) ?? l) : l));
}

/** Détache un champ : il garde sa valeur, redevenue libre (une couleur : une copie à soi, les autres objets restent liés). */
export function detachField(d: Doc, ids: ReadonlySet<string>, f: UiField): Doc {
  if (!isColorField(f)) return mapLayers(d, ids, (l) => unlinkField(l, f));
  let guides = d.guides;
  const copies = new Map<number, number>();
  const layers = d.layers.map((l) => {
    if (!ids.has(l.id)) return l;
    const i = guideOf(l, f);
    const g = i === undefined ? undefined : guides[i];
    if (i === undefined || !g || g.type === 'image' || !g.token) return l;
    if (!copies.has(i)) {
      const { token: _t, ...free } = g;
      guides = [...guides, free as Guide];
      copies.set(i, guides.length - 1);
    }
    return withGuide(l, f, copies.get(i)!);
  });
  return { ...d, guides, layers };
}

/**
 * Revenir à la valeur héritée : une retouche du document est oubliée ; un jeton surchargé par le document
 * (charte du document) est retiré, la campagne ou la marque reprend la main.
 */
export function revertOnField(d: Doc, ids: ReadonlySet<string>, f: UiField, sel: Layer): Doc {
  const k = linkAt(sel, f, d.guides);
  if (!k) return d;
  if (k.own) {
    if (!isColorField(f)) return mapLayers(d, ids, (l) => revertField(l, f));
    const i = guideOf(sel, f);
    return i === undefined ? d : { ...d, guides: revertGuide(d.guides, i) };
  }
  if (k.at === 'doc') {
    const charte = dropToken(d.charte, k.t);
    return { ...d, charte: charte?.tokens.length ? charte : undefined };
  }
  return d;
}

/** Peut-on revenir à l'hérité ? (retouche du document, ou jeton défini sur le document qui en surcharge un autre) */
export function canRevert(k: CharteLink | undefined, r: Resolved | undefined): boolean {
  return !!k && (!!k.own || (k.at === 'doc' && !!r && r.level === 'doc' && r.overrides.length > 0));
}

/**
 * Remonte la valeur d'un champ au niveau du dessus (« appliquer à toute la campagne ») : le jeton du document
 * y passe, ou la retouche (ou la valeur libre) y devient un jeton. Le champ reste lié, sans retouche.
 * Renvoie le document et la nouvelle charte du niveau visé.
 */
export function liftField(d: Doc, sel: Layer, ids: ReadonlySet<string>, f: UiField, to: Exclude<CharteLevel, 'doc'>, target: Charte | undefined, res: Map<string, Resolved>, mode: CharteMode): { doc: Doc; charte: Charte } | null {
  const k = linkAt(sel, f, d.guides);
  const kind = uiKind(f);
  if (k && !k.own && k.at === 'doc') {
    const up = liftToken(d.charte, target, k.t);
    if (!up) return null;
    return { doc: { ...d, charte: up.from?.tokens.length ? up.from : undefined }, charte: up.to };
  }
  const value = uiValue(sel, f, d.guides);
  if (value === undefined) return null;
  const taken = [...res.keys(), ...(target?.tokens.map((t) => t.id) ?? [])];
  const id = k?.t ?? tokenId(`${KIND_NAMES[kind]} ${sel.name}`, taken);
  const prev = res.get(id);
  const name = prev?.token.name ?? `${KIND_NAMES[kind]} de « ${sel.name} »`;
  // valeur d'un jeton de mode : on ne remplace que le côté du mode affiché
  const base = prev?.token.kind === 'color' ? prev.token : undefined;
  const dark = base?.dark;
  const token = mode === 'dark' && base && dark ? { id, kind, name, value: base.value, dark: value as ColorValue } : { id, kind, name, value, ...(dark ? { dark } : {}) };
  const charte = putToken(target, token as never, prev?.token);
  const lifted = charte.tokens.find((t) => t.id === id)!;
  const r: Resolved = { token: lifted, level: to, overrides: prev ? [...prev.overrides, prev.level].filter((x) => x !== to) : [] };
  // le document ne garde plus sa propre surcharge du jeton
  const own = dropToken(d.charte, id);
  let doc: Doc = { ...d, charte: own?.tokens.length ? own : undefined };
  if (isColorField(f)) {
    // la couleur utilisée par le champ devient celle du jeton : les objets qui la partagent suivent avec lui
    const i = guideOf(sel, f)!;
    const guides = doc.guides.map((g, j) => (j === i ? guideWith(g, tokenValue(lifted, mode) as ColorValue, linkOf(r, mode), lifted.name) : g));
    return { doc: mapLayers({ ...doc, guides }, ids, (l) => (guideOf(l, f) === undefined ? l : withGuide(l, f, i))), charte };
  }
  doc = dropOnField(doc, ids, f, r, mode);
  return { doc, charte };
}
