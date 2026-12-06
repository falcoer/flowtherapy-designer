import { ViewRow } from './views-ui';
import type { SlotChoice } from './gabarits-ui';
import type { ZoneRole } from '@ftd/core';
import { CharteBadge, CharteField, charteAttrs } from './charte-ui';
import type { Format } from '@ftd/core';
import { cloneElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BORDER_TYPES, fxPreview, GLOW_TYPES, Knob, swatch } from './App';
import { FX, fxGuides, fxKnobs, fxOf, MATERIALS, newFx, type Fx, type FxGroup, type FxId } from './fx';
import { Icon } from './icons';
import { lookGuides, lookOf, LOOKS, type LookId, type LookSettings } from './looks';
import { animName, animOf, animRatio, CYCLES, cycleName, generatorOf, glyphCut, timingOf, valueOf, withActs, type Act, type Anim, type Param } from './anim';
import { presetOf } from './stickers';
import { ChoiceDial, ShapeFace } from './shape-dial';
import { Barrel, useBarrel } from './barrel';
import { GEN_DEFAULTS, LAYER_BLENDS, ROUNDED_RADIUS, SKINS, VOLUMES, bevelLift, guideColor, bevelSoftName, bevelSoftOf, volumeName, type Doc, type Layer } from './model';
import { ensureFont, lettersOf, shownOf, fontFamily, fontsFor, fontOf, leanOf, loadFonts, WARPS, withLean, type TextStyle, type WarpKind } from './text';
import { lettersPicked } from '@falcoer/forms-textes/letters';
import { FieldArea } from './fields-ui';
import { AlignGlyph, TextContent, useLazyText, WarpGlyph, weightName } from './textbar';
import { TiltPad } from './tilt';
import { borderDefaults } from './targets';
import { EDGE_SLOTS, EdgeGlyph, edgeName } from './edge-palette';
import { matterSwatch, toggleMatter, varnishOf, varnishSwatch } from './palettes';
import { slotFilled, slotOnto, slotToPalette, type SlotPayload } from './slot-drag';

/**
 * Coupe de l'objet : ses couches lues comme l'objet posé, du dessus au dessous.
 * Bords tout autour, vernis par-dessus, image (et son filtre) avec les transformations
 * en parallèle, support (la matière) dessous. Un aperçu éclaté montre chaque couche rendue.
 */
export type Section = 'edge' | 'coat' | 'image' | 'transform' | 'support' | 'depth';

/**
 * Forme des pastilles selon ce qu'elles posent : la couleur reste ronde, la matière est un hexagone,
 * le vernis un triangle, le carré est réservé aux bords.
 */
export const shapeClass = (sec: Section | 'color') => (sec === 'support' ? 'shape-matter' : sec === 'coat' ? 'shape-varnish' : sec === 'edge' ? 'shape-edge' : '');

export interface Item {
  sec: Section;
  /** border, bevel, glow, look, draw, paint, material, fx:<index dans l.fx> */
  key: string;
  name: string;
  bg: string;
  removable: boolean;
  /** Une police : la pastille et le nom s'affichent dans cette police. */
  font?: string;
  /** Pastille dessinée (contenu, déformation du texte). */
  glyph?: 'content' | 'molded' | WarpKind | 'none';
  /** Attribut d'origine d'un objet modelé : grisé, il revient avec « Revenir ». */
  locked?: boolean;
}

const groupOf = (x: Fx) => fxOf(x.id)?.group;

/** Vignettes des choix déjà calculées pour l'état présent d'une couche (palette, lumière, format). */
const thumbCache = new WeakMap<Layer, { deps: unknown[]; urls: Map<string, string> }>();
function thumbsFor(l: Layer, deps: unknown[]) {
  let c = thumbCache.get(l);
  if (!c || c.deps.length !== deps.length || c.deps.some((d, i) => d !== deps[i])) {
    c = { deps, urls: new Map() };
    thumbCache.set(l, c);
  }
  return c;
}
/** Dernier toucher ou mouvement du stylet : le préchargement s'efface pendant un geste. */
let lastInput = 0;
if (typeof window !== 'undefined')
  for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown'])
    window.addEventListener(t, () => (lastInput = performance.now()), { capture: true, passive: true });
const busy = () => performance.now() - lastInput < 400;
/** Ce que fait chaque choix, en quelques mots, et sa famille dans la liste. */
const HINTS: Record<string, [string, string]> = {
  trim: ['Rognage', 'bords flous, flottants, zigzag'],
  mono: ['Couleur', 'une seule teinte de la palette'],
  bw: ['Couleur', 'noir et blanc franc, grain'],
  duotone: ['Couleur', 'ombres et lumières en deux teintes'],
  tritone: ['Couleur', 'trois teintes, des ombres aux lumières'],
  vintage: ['Pellicule', 'tons jaunis, contraste doux'],
  sepia: ['Pellicule', 'virage brun des tirages anciens'],
  aging: ['Vieillissement', 'jauni, taches, rayures, coins usés'],
  polaroid: ['Pellicule', 'instantané délavé, blancs crème'],
  kodachrome: ['Pellicule', 'couleurs denses, rouges profonds'],
  chrome: ['Pellicule', 'couleurs retenues, ciels froids'],
  cross: ['Pellicule', 'couleurs décalées, vert et magenta'],
  bleach: ['Pellicule', 'désaturé, très contrasté, métallique'],
  matte: ['Pellicule', 'noirs levés, image voilée'],
  pastel: ['Lumière', 'tons clairs et tendres'],
  highkey: ['Lumière', 'très lumineux, ombres effacées'],
  lowkey: ['Lumière', 'très sombre, lumières isolées'],
  hdr: ['Lumière', 'détails poussés partout'],
  golden: ['Lumière', 'soleil bas, chaud et doré'],
  moody: ['Lumière', 'sombre, désaturé, dramatique'],
  cold: ['Ambiance', 'bleuté, froid'],
  warm: ['Ambiance', 'orangé, chaleureux'],
  cyber: ['Ambiance', 'néons cyan et magenta, nuit'],
  synth: ['Ambiance', 'violet et rose années 80'],
  cartoon: ['Dessin', 'aplats et contours noirs'],
  manga: ['Dessin', 'encre noire, trames, hachures'],
  sketch: ['Dessin', 'traits au crayon sur papier'],
  pencil: ['Dessin', 'crayon, ombres en dégradé de palette'],
  halftone: ['', 'points d’imprimerie, comme une affiche'],
  riso: ['', 'deux encres décalées, grain d’impression'],
  posterize: ['', 'quelques aplats de couleur'],
  gradmap: ['', 'les clairs et sombres repeints en dégradé'],
  gloss: ['', 'reflet de vernis côté lumière'],
  satin: ['', 'lueur douce, sans éclat'],
  'matte-varnish': ['', 'voile poudré, aucun reflet'],
  liquid: ['', 'couche épaisse et fraîche, surface qui ondule'],
  glazed: ['', 'lisse comme un glaçage, reflets nets'],
  glacis: ['', 'couche transparente teintée, densité réglable'],
  grain: ['', 'grain fin de papier'],
  kraft: ['', 'papier brun à fibres'],
  watercolor: ['', 'papier épais, grain marqué'],
  corrugated: ['', 'ondulations de carton'],
  newsprint: ['', 'papier gris, fibres et taches'],
  canvas: ['', 'tissage de toile'],
  wood: ['', 'veines de bois'],
  metal: ['', 'métal brossé, reflets en lignes'],
  felt: ['', 'feutre doux et duveteux'],
  glass: ['', 'transparent, reflets nets'],
  plexi: ['', 'transparent, couleur franche'],
  ice: ['', 'givrée, fêlures'],
  smoke: ['', 'volutes, on voit à travers'],
  haze: ['', 'de la brume au nuage, volume éclairé'],
  hologram: ['', 'irisé, lignes de balayage'],
  greyboard: ['', 'carton compact gris, fibres serrées'],
  bristol: ['', 'papier blanc lisse, grain léger'],
  tracing: ['', 'voile laiteux, on devine dessous'],
  frosted: ['', 'translucide, lumière diffuse'],
  mirror: ['', 'reflète, bande de lumière vive'],
  aluminium: ['', 'panneau alu lisse et satiné'],
  concrete: ['', 'gris, taches et bullages'],
  slate: ['', 'feuillets gris-bleu, mat'],
  cork: ['', 'granules bruns agglomérés'],
  carbon: ['', 'fibre tressée sombre et vernie'],
  leather: ['', 'grain de cuir, lustre discret'],
  'soft-leather': ['', 'grain fin, plis souples, satiné'],
  suede: ['', 'velours mat, poils couchés'],
  denim: ['', 'sergé indigo, délavé'],
};
const genOf = (l: Layer) => l.gen ?? (l.shape && !l.cut ? GEN_DEFAULTS[l.shape] : undefined);
/** Pour une forme, la section Image devient Forme : sa découpe et sa couleur. */
const secLabel = (sec: Section, l: Layer) => (sec === 'image' && l.kind === 'shape' ? 'Forme' : sec === 'image' && l.kind === 'text' ? 'Texte' : SECTIONS.find((s) => s.sec === sec)!.name);
const fxIn = (l: Layer, g: FxGroup) => (l.fx ?? []).map((x, i) => ({ x, i })).filter(({ x }) => groupOf(x) === g);

export function itemsOf(l: Layer, doc: Doc): Item[] {
  const out: Item[] = [];
  const g = (i: number) => swatch(doc.guides[i]);
  if (l.kind !== 'surface') {
    if (l.border) out.push({ sec: 'edge', key: 'border', name: BORDER_TYPES.find((x) => x[0] === l.border!.style)![1], bg: g(l.border.guide), removable: true });
    if (l.trim) out.push({ sec: 'edge', key: 'trim', name: 'Rognage', bg: 'repeating-linear-gradient(135deg,#c9c3d6 0 3px,transparent 3px 6px)', removable: true });
    // le volume : forme bombée, biseau, relief sculpté
    if ((l.extrude ?? 0) > 0.001) out.push({ sec: 'depth', key: 'extrude', name: 'Extrusion', bg: 'linear-gradient(160deg,#d8d3e4 0 45%,#6f6880 45%)', removable: true });
    if ((l.bevel ?? 0) > 0.001) out.push({ sec: 'depth', key: 'bevel', name: 'Biseau', bg: 'linear-gradient(135deg,#fff,#8a849a)', removable: true });
    if (l.glow) out.push({ sec: 'edge', key: 'glow', name: GLOW_TYPES.find((x) => x[0] === l.glow!.style)![1], bg: `radial-gradient(circle, #fff 20%, ${guideColor(doc.guides[l.glow.guide], 0.5)} 60%)`, removable: true });
  }
  if (l.molded) out.push({ sec: 'image', key: 'molded', name: 'Modelé', bg: '', removable: false, glyph: 'molded' });
  if (l.volume) out.push({ sec: 'depth', key: 'volume', name: volumeName(l.volume), bg: 'radial-gradient(circle at 35% 30%,#fff,#b9b2c9 55%,#6f6880)', removable: true });
  if (l.bump && l.kind !== 'surface') out.push({ sec: 'depth', key: 'relief', name: 'Relief sculpté', bg: 'radial-gradient(circle at 30% 30%,#fff,#b9b2c9 40%,#fff 55%,#8a849a)', removable: true });
  for (const { x, i } of fxIn(l, 'lumiere')) out.push({ sec: 'coat', key: `fx:${i}`, name: x.preset ?? fxOf(x.id)!.name, bg: 'linear-gradient(135deg,#fff,#c9c3d6)', removable: true });
  if (l.kind === 'shape') {
    const gen = genOf(l);
    out.push({
      sec: 'image',
      key: 'shape',
      name: l.anim ? animName(l.anim) : gen ? `${gen.sides} côtés` : 'Proportions',
      bg: 'conic-gradient(from 18deg,#8a849a 0 20%,#e8e4f0 0 40%,#8a849a 0 60%,#e8e4f0 0 80%,#8a849a 0)',
      removable: false,
    });
  }
  if (l.kind === 'text' && l.text) {
    out.push({ sec: 'image', key: 'content', name: 'Contenu', bg: '', removable: false, glyph: 'content' });
  }
  if (l.kind === 'text' && l.text) out.push({ sec: 'image', key: 'text', name: fontOf(l.text.font).family, bg: 'linear-gradient(135deg,#fff,#c9c3d6)', removable: false, font: l.text.font });
  if (l.kind === 'photo') {
    if (l.look?.style) out.push({ sec: 'image', key: 'look', name: lookOf(l.look.style)!.name, bg: 'linear-gradient(135deg,#2b3a8c,#9b4f9e,#ee6b5b)', removable: true });
  } else out.push({ sec: 'image', key: 'paint', name: doc.guides[l.guide]?.name ?? 'Couleur', bg: g(l.guide), removable: false });
  if (l.kind === 'text' && l.text) {
    const w = l.text.warp?.kind ?? 'none';
    out.push({ sec: 'image', key: 'warp', name: 'Disposition', bg: '', removable: false, glyph: w });
  }
  for (const { x, i } of fxIn(l, 'effet')) out.push({ sec: 'transform', key: `fx:${i}`, name: fxOf(x.id)!.name, bg: 'radial-gradient(circle,#1c1b3a 30%,#e3a83c 34%) 0 0/6px 6px', removable: true });
  if (l.material) out.push({ sec: 'support', key: 'material', name: l.material.preset ?? fxOf(l.material.id)!.name, bg: 'repeating-linear-gradient(45deg,#c79a63 0 3px,#b0814d 3px 6px)', removable: true });
  if (l.molded) for (const it of out) if (['shape', 'content', 'text', 'warp'].includes(it.key)) it.locked = true;
  return out;
}

/** Sur un objet sans surface : ce bord ou cette lueur est-il tout ce qui se dessine encore ? */
export const lastTrace = (l: Layer, key: string) => !!l.hollow && l.kind !== 'surface' && ((key === 'border' && !l.glow) || (key === 'glow' && !(l.border && l.border.width > 0)));

/** Ce qu'on retire quand on touche la croix d'un élément. */
export function removal(l: Layer, key: string): Partial<Layer> {
  // sans surface, l'objet ne tient que par son bord ou sa lueur : retirer le dernier rend la surface
  if (lastTrace(l, key)) return { [key]: undefined, hollow: undefined };
  if (key === 'border') return { border: undefined };
  if (key === 'bevel') return { bevel: 0, bevelProfile: undefined, bevelSoft: undefined, bevelAxis: undefined, bevelHeight: undefined, bevelBorder: undefined };
  if (key === 'extrude') return { extrude: undefined };
  if (key === 'trim') return { trim: undefined };
  if (key === 'volume') return { volume: undefined };
  if (key === 'relief') return { bump: undefined };
  if (key === 'glow') return { glow: undefined };
  if (key === 'material') return { material: undefined };
  if (key === 'look' || key === 'draw') {
    const look = { ...(l.look ?? { guides: [], mix: 1 }) } as LookSettings;
    if (key === 'look') {
      look.style = undefined;
      look.guides = [];
    } else look.draw = undefined;
    return { look: look.style || look.draw ? look : undefined };
  }
  const i = Number(key.slice(3));
  const fx = (l.fx ?? []).filter((_, j) => j !== i);
  return { fx: fx.length ? fx : undefined };
}

/** Ce qu'on peut ajouter dans chaque section, avec la retouche qui l'applique. */
export function choicesOf(l: Layer, sec: Section, doc?: Doc): Array<{ id: string; name: string; patch: Partial<Layer>; focus: string; text?: Partial<TextStyle>; font?: string }> {
  const fxAdd = (g: FxGroup) =>
    FX.filter((d) => d.group === g && !(l.fx ?? []).some((x) => x.id === d.id)).map((d) => ({
      id: d.id,
      name: d.name,
      patch: { fx: [...(l.fx ?? []), newFx(d.id)] },
      focus: `fx:${(l.fx ?? []).length}`,
    }));
  if (sec === 'edge')
    return [
      ...BORDER_TYPES.filter((x) => x[0] && x[0] !== l.border?.style).map(([st, name]) => ({
        id: `b-${st}`,
        name,
        patch: { border: { style: st!, ...borderDefaults(st!, l.border, doc?.guides ?? []), width: l.border?.width ?? 0.012 } },
        focus: 'border',
      })),
      ...(l.trim ? [] : [{ id: 'trim', name: 'Rognage', patch: { trim: { blur: 0.25, float: 0.3, zigzag: 0 } }, focus: 'trim' }]),
      ...GLOW_TYPES.filter((x) => x[0] && x[0] !== l.glow?.style).map(([st, name]) => ({
        id: `g-${st}`,
        name,
        patch: { glow: { style: st!, guide: l.glow?.guide ?? 3, distance: l.glow?.distance ?? 0.1, width: l.glow?.width ?? 0.4 } },
        focus: 'glow',
      })),
    ];
  if (sec === 'coat') {
    // un seul vernis : en choisir un autre remplace celui qui est posé
    const keep = (l.fx ?? []).filter((x) => groupOf(x) !== 'lumiere');
    const cur = (l.fx ?? []).find((x) => groupOf(x) === 'lumiere');
    return FX.filter((d) => d.group === 'lumiere' && d.id !== cur?.id).map((d) => ({ id: d.id, name: d.name, patch: { fx: [...keep, newFx(d.id)] } as Partial<Layer>, focus: `fx:${keep.length}` }));
  }
  if (sec === 'transform') return fxAdd('effet');
  if (sec === 'support')
    return MATERIALS()
      .filter((d) => d.id !== l.material?.id && !(d.transparent && l.kind === 'surface'))
      .map((d) => ({ id: d.id, name: d.name, patch: { material: newFx(d.id), ...(d.transparent ? { opacity: d.transparent } : {}) }, focus: 'material' }));
  if (sec === 'depth')
    // le relief : un seul, au choix (biseau et extrusion ont leurs propres encarts)
    return l.kind === 'surface'
      ? []
      : [
          // les bombés (dôme, coussin, cylindre, cône) se font maintenant avec le biseau : reste le relief de surface
          ...SKINS.filter(([kind]) => l.volume?.skin?.kind !== kind).map(([kind, name]) => ({ id: `v-${kind}`, name, patch: { volume: { kind: 'flat', amount: 0.7, skin: { kind, depth: 0.6, density: 0.4 } }, bump: undefined } as Partial<Layer>, focus: 'volume' })),
        ];
  return imageChoices(l);
}

function imageChoices(l: Layer): Array<{ id: string; name: string; patch: Partial<Layer>; focus: string; text?: Partial<TextStyle>; font?: string }> {
  // texte : le catalogue des polices, chacune montrée avec le texte lui-même
  if (l.kind === 'text' && l.text && l.molded) return [];
  if (l.kind === 'text' && l.text)
    return fontsFor('compositions')
      .filter((ft) => ft.id !== l.text!.font)
      .map((ft) => ({ id: `font-${ft.id}`, name: ft.family, patch: {}, focus: 'text', text: { font: ft.id }, font: ft.id }));
  if (l.kind !== 'photo') return [];
  const look = l.look ?? { guides: [], mix: 1 };
  return [
    ...LOOKS.filter((d) => d.id !== look.style).map((d) => ({
      id: d.id,
      name: d.name,
      patch: { look: { ...look, style: d.id as LookId, guides: d.slots.map((x) => x.def), mix: look.mix ?? 1 } },
      focus: 'look',
    })),
  ];
}

const SECTIONS: Array<{ sec: Section; name: string; role: string; empty: string; slab: string }> = [
  { sec: 'edge', name: 'Bords', role: 'tout autour', empty: 'Aucun', slab: 's-edge' },
  { sec: 'coat', name: 'Vernis', role: 'par-dessus', empty: 'Aucun', slab: 's-coat' },
  { sec: 'image', name: 'Image', role: 'et son filtre', empty: 'Originale', slab: 's-image' },
  { sec: 'transform', name: 'Transformations', role: 'en parallèle', empty: 'Aucune', slab: 's-fx' },
  { sec: 'depth', name: 'Volume', role: 'bombé, biseau, relief', empty: 'À plat', slab: 's-depth' },
  { sec: 'support', name: 'Support', role: 'la matière', empty: 'Papier', slab: 's-support' },
];

/** Onglets du panneau des attributs : l'objet lui-même (Texte, Forme ou Image), son support, ses bords, son volume. */
export type AttrTab = 'obj' | 'main' | 'support' | 'edge' | 'depth';
const TAB_KEY = 'ftd-atelier-attr-tab';
/** Section d'origine (forme qu'on vient de poser, double toucher) → onglet. */
const tabOfSec = (sec?: Section): AttrTab => (sec === 'support' || sec === 'coat' ? 'support' : sec === 'edge' ? 'edge' : sec === 'depth' ? 'depth' : 'main');

/**
 * Panneau des attributs (bandeau du bas, outil multicouche) : la liste des objets à gauche, puis à droite
 * les onglets Texte / Forme / Image (selon l'objet), Support (teinte, vernis, matière), Bord (trois
 * emplacements) et Volume. Teinte, vernis, matière et bords se posent depuis la palette (on y dépose une
 * pastille) ou par l'assistant (toucher un emplacement).
 */
export function CoupePanel({
  rename,
  slot,
  objTools,
  patchText,
  unmold,
  group,
  onMold,
  simple = true,
  onSculpt,
  onWizard,
  onPalette,
  layer: l,
  doc,
  f,
  patch,
  onClose,
  onToast,
  openOn,
  targetAt,
  patchOther,
  onDoc,
  onImageDrop,
  onImageDrag,
  onLibHover,
  onLibDrop,
}: {
  /** L'image d'une photo lâchée en (x, y) : rangée dans la palette, ou revêtement de la forme ou du réglage visé. */
  onImageDrop?: (from: Layer, x: number, y: number) => void;
  /** Le doigt pendant ce glisser (null à la fin), pour éclairer la cible. */
  onImageDrag?: (x: number | null, y?: number) => void;
  /** Une pastille portée vers le ＋ ou le dialogue de la bibliothèque (null à la fin). */
  onLibHover?: (x: number | null, y?: number) => void;
  /** Lâchée dans la bibliothèque : le réglage y devient un bloc ; true si elle y a été prise. */
  onLibDrop?: (p: SlotPayload, from: Layer, x: number, y: number, name: string) => boolean;
  /** Boutons de l'objet (œil, verrou, squelette), repris dans l'onglet Objet. */
  objTools?: React.ReactNode;
  /** Renomme l'objet (le nom se lit dans le pad Objet). */
  rename?: (name: string) => void;
  /** Emplacement du gabarit de la publication (absent sans gabarit) : les choix, le rôle actuel ou deviné, le changer. */
  slot?: { choices: SlotChoice[]; value: ZoneRole | null; set: (role: ZoneRole | null) => void };
  /** Retouche du texte (police, graisse) : les lettres gardent leur place sur la page. */
  patchText?: (next: Partial<TextStyle>, history: boolean) => void;
  /** Retire le modelage : la forme, le texte ou le cadre d'origine reviennent. */
  unmold?: () => void;
  /**
   * Ensemble : `fuse` = plusieurs éléments choisis (avec Maj) à réunir ; `split` = un ensemble choisi en entier, à dégrouper ;
   * null = rien à faire (un seul élément). `n` : nombre d'éléments choisis. `run` réunit ou dégroupe.
   */
  group?: { act: 'fuse' | 'split' | null; n: number; run: () => void };
  /** Passe à l'outil Modeler. */
  onMold?: () => void;
  /** Mode simplifié : les transformations attendent « Plus ». */
  simple?: boolean;
  /** Passe à l'outil Modeler en mode Relief. */
  onSculpt?: () => void;
  /** Ouvre l'assistant sur une section (toucher un emplacement vide ou rempli). */
  onWizard?: (tab: 'support' | 'coat' | 'depth' | 'edge') => void;
  /** Ouvre la palette sur un onglet (toucher la teinte). */
  /** Montre la palette sur un onglet ; `open` : l'entrée dont la boîte doit s'y ouvrir. */
  onPalette?: (tab: 'color' | 'material' | 'varnish' | 'edge', open?: string) => void;
  layer: Layer;
  doc: Doc;
  f: Format;
  patch: (p: Partial<Layer>, history?: boolean) => void;
  onClose: () => void;
  onToast: (msg: string, undoable?: boolean) => void;
  /** Élément à ouvrir d'emblée (une forme qu'on vient de poser : ses paramètres ; un texte touché deux fois : son contenu). */
  openOn?: { key: string; n: number; sec?: Section };
  /** L'objet sous ce point de l'écran (une pastille tirée d'un emplacement et lâchée sur la page ou dans la liste). */
  targetAt?: (x: number, y: number) => Layer | undefined;
  /** Retouche d'un autre objet que celui du panneau (il reçoit la pastille lâchée). */
  patchOther?: (id: string, p: Partial<Layer>) => void;
  /** Changement du document, avec une étape d'annulation (une pastille rangée dans la palette). */
  onDoc?: (fn: (d: Doc) => Doc) => void;
}) {
  const surface = l.kind === 'surface';
  const mainOn = l.kind === 'text' || l.kind === 'shape' || l.kind === 'photo';
  // l'onglet Objet en tête, sur tous les écrans : nom, œil, verrou, squelette et options de l'objet (l'animation a son propre panneau)
  const tabs: Array<[AttrTab, string]> = [
    ...(surface ? [] : [['obj', 'Objet'] as [AttrTab, string]]),
    ...(mainOn ? [['main', secLabel('image', l)] as [AttrTab, string]] : []),
    ['support', 'Support'],
    ...(surface
      ? []
      : ([
          ['edge', 'Bord'],
          ['depth', 'Volume'],
        ] as Array<[AttrTab, string]>)),
  ];
  const [tabRaw, setTabRaw] = useState<AttrTab>(() => {
    if (openOn) return tabOfSec(openOn.sec);
    try {
      const t = localStorage.getItem(TAB_KEY);
      return t === 'support' || t === 'edge' || t === 'depth' || t === 'obj' ? t : 'main';
    } catch {
      return 'main';
    }
  });
  const setTab = (t: AttrTab) => {
    setTabRaw(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* stockage indisponible */
    }
  };
  const tab = tabs.some(([t]) => t === tabRaw) ? tabRaw : tabs[0]![0];
  // le contenu du texte prend le clavier seulement quand on vient de toucher deux fois le texte (ou d'en poser un)
  // demande consommée dès que le contenu a pris le clavier, et réservée au texte qu'elle vise
  const [typeNow, setTypeNow] = useState<string | null>(openOn?.key === 'content' ? l.id : null);
  useEffect(() => {
    if (!openOn) return;
    setTabRaw(tabOfSec(openOn.sec));
    if (openOn.key === 'content') setTypeNow(l.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOn]);

  const animStep = useRef(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [adding, setAdding] = useState<Section | null>(null);
  useEffect(() => {
    setFocus(null);
    setAdding(null);
  }, [l.id, tab]);
  const [tick, bump] = useState(0);
  const reload = () => bump((n) => n + 1);
  const items = itemsOf(l, doc);

  // vignettes des choix du catalogue ouvert : l'objet avec ce choix appliqué, calculées une à une sans bloquer
  const hintOf = (id: string) => HINTS[id] ?? HINTS[id.replace(/^[bg]-/, '')] ?? ['', ''];
  const depthGroup = (id: string) => (id.startsWith('v-') || id === 'extrude' ? 'Volume' : 'Relief');
  const [, thumbDone] = useState(0);
  const cache = thumbsFor(l, [doc.guides, doc.light, doc.lamp, f, tick]);
  useEffect(() => {
    if (!adding) return;
    const todo = choicesOf(l, adding, doc).filter((c) => !c.font && !cache.urls.has(c.id));
    let stop = false;
    let timer = 0;
    const step = () => {
      if (stop) return;
      const c = todo.shift();
      if (!c) return;
      if (!cache.urls.has(c.id)) cache.urls.set(c.id, fxPreview(l, doc, f, l.fx, `add-${c.id}`, reload, c.patch));
      thumbDone((n) => n + 1);
      timer = window.setTimeout(step, busy() ? 60 : 0);
    };
    timer = window.setTimeout(step, 30);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding, cache]);
  const thumbs = cache.urls;

  /** Une rangée de pastilles (filtre d'une photo, transformations, volume) avec son catalogue. */
  const card = (sec: Section, title: string) => {
    const mine = items.filter((x) => x.sec === sec);
    // les transformations se règlent pour toute la scène (boîte Scène) : ici on ne fait plus que retirer les anciennes
    const choices = sec === 'transform' ? [] : choicesOf(l, sec, doc);
    const one = sec === 'image';
    return (
      <div key={sec} className={`cp-card ap-card ${adding === sec ? 'open' : ''}`}>
        <div className="cp-h">
          <span className="cn">{title}</span>
          <div className="cp-items">
            {mine.map((it) => (
              <span key={it.key} className={`cp-item ${focused?.key === it.key ? 'on' : ''}`}>
                <button className="cp-nm" onClick={() => setFocus(it.key)}>
                  <span className={`sw ${shapeClass(it.sec)}`} style={{ background: it.bg }} />
                  <span className="nm">{it.name}</span>
                </button>
                {it.removable && (
                  <button
                    className="x"
                    title={`Retirer ${it.name}`}
                    aria-label={`Retirer ${it.name}`}
                    onClick={() => {
                      patch(removal(l, it.key));
                      setFocus(null);
                      onToast(`${it.name} retiré`, true);
                    }}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {!mine.length && <span className="cp-empty">{SECTIONS.find((s) => s.sec === sec)!.empty}</span>}
          </div>
          {sec === 'depth' && onSculpt && (
            <button className="chip cp-sculpt" onClick={onSculpt} title="Modeler › Relief : bosser, creuser, lisser la surface au stylet">
              {l.bump ? 'Reprendre la sculpture' : 'Sculpter'}
            </button>
          )}
          {choices.length > 0 && (
            <button className="cp-add" onClick={() => setAdding(adding === sec ? null : sec)} title={`${one ? 'Changer' : 'Ajouter'} : ${title}`} aria-label={`${one ? 'Changer' : 'Ajouter'} : ${title}`}>
              <Icon name={one ? 'pen' : 'plus'} />
            </button>
          )}
        </div>
        {adding === sec && (
          <div className="cp-pick-wrap">
            {(() => {
              const groups: string[] = [];
              const fam = (id: string) => (sec === 'depth' ? depthGroup(id) : hintOf(id)[0]);
              for (const c of choices) if (!groups.includes(fam(c.id))) groups.push(fam(c.id));
              return groups.map((gname) => (
                <div key={gname || 'all'}>
                  {gname && <div className="cp-fam">{gname}</div>}
                  <div className="cp-pick">
                    {choices
                      .filter((c) => fam(c.id) === gname)
                      .map((c) => (
                        <button
                          key={c.id}
                          title={hintOf(c.id)[1] || undefined}
                          onClick={() => {
                            patch(c.patch);
                            setFocus(c.focus);
                            setAdding(null);
                          }}
                        >
                          <span className="thumb">{thumbs.get(c.id) ? <img src={thumbs.get(c.id)} alt="" /> : <span className="spin" aria-label="Chargement" />}</span>
                          <b>{c.name}</b>
                        </button>
                      ))}
                  </div>
                </div>
              ));
            })()}
          </div>
        )}
      </div>
    );
  };
  // l'élément dont les réglages s'affichent : celui touché, sinon le premier de l'onglet
  const cardSecs: Section[] = tab === 'depth' ? ['depth'] : tab === 'main' ? ['image', 'transform'] : [];
  const tabItems = items.filter((x) => cardSecs.includes(x.sec) && x.key !== 'paint' && x.key !== 'shape' && x.key !== 'content' && x.key !== 'text' && x.key !== 'warp' && x.key !== 'molded');
  const focused = tabItems.find((x) => x.key === focus) ?? tabItems[0];
  const attrsOf = (it: Item | undefined) => (it ? <Attrs layer={l} doc={doc} item={it} patch={patch} patchText={patchText} unmold={unmold} onMold={onMold} onSculpt={onSculpt} /> : null);
  const hasFx = (l.fx ?? []).some((x) => groupOf(x) === 'effet');
  // les transformations sont passées à la scène entière : un objet n'en garde que d'anciennes, à retirer
  const fxCard = hasFx ? card('transform', 'Anciennes transformations') : null;

  /** Bandeau du bas d'un objet modelé : ses attributs d'origine sont grisés jusqu'au retour. */
  const moldBar = l.molded && (
    <div className="ap-molded">
      <span>{l.kind === 'text' ? 'Texte modelé : ses lettres sont gardées de côté.' : l.kind === 'photo' ? 'Bord de la photo modelé.' : 'Forme modelée : son dessin d’origine est gardé de côté.'}</span>
      {onMold && (
        <button className="chip" onClick={onMold}>
          <Icon name="mold" /> Modeler encore
        </button>
      )}
    </div>
  );

  // --- une pastille tirée de son emplacement : lâchée sur un autre objet (page ou liste), il en reçoit une
  // copie ; lâchée sur la palette (sa bulle ou son bouton), le réglage y devient une entrée à soi ---
  const [slotGhost, setSlotGhost] = useState<{ x: number; y: number; p: SlotPayload } | null>(null);
  const slotDrag = useRef<{ p: SlotPayload; x: number; y: number; on: boolean } | null>(null);
  const slotDragged = useRef(false);
  const slotHot = useRef<HTMLElement | null>(null);
  const slotHeat = (el: HTMLElement | null) => {
    if (slotHot.current === el) return;
    slotHot.current?.classList.remove('slot-hot');
    el?.classList.add('slot-hot');
    slotHot.current = el;
  };
  // la palette : sa bulle, son bouton, ou la boîte d'une de ses entrées (ouverte par Modifier, elle recouvre la bulle sur un écran étroit)
  const paletteAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    return el?.closest<HTMLElement>('.palette-bubble, .guide-btn') ?? (document.querySelector('.palette-bubble') ? (el?.closest<HTMLElement>('.color-dialog') ?? null) : null);
  };
  const rowAt = (x: number, y: number) => {
    const row = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('aside.coupe [data-layer]') ?? null;
    return row && row.dataset.layer !== l.id ? row : null;
  };
  const slotName = (p: SlotPayload) => {
    if (p.kind === 'volume') return 'Volume';
    if (p.kind === 'edge') return edgeName(p.k, l);
    const fx = p.kind === 'material' ? l.material : p.kind === 'varnish' ? varnishOf(l) : undefined;
    return fx?.preset ?? (fx ? fxOf(fx.id)?.name : undefined) ?? '';
  };
  const slotDrop = (p: SlotPayload, x: number, y: number) => {
    if (onLibDrop?.(p, l, x, y, p.kind === 'volume' ? 'Volume' : slotName(p))) return;
    // l'image d'une photo : l'atelier la range dans la palette ou en revêt la forme visée
    if (p.kind === 'image') return void onImageDrop?.(l, x, y);
    const zone = paletteAt(x, y);
    if (zone) {
      const name = slotName(p);
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      const r = slotToPalette(doc, l, p, name, id);
      if (r.doc && onDoc) onDoc((d) => slotToPalette(d, l, p, name, id).doc ?? d);
      if (r.msg) onToast(r.msg, !!r.doc);
      // lâchée sur la boîte ouverte d'une entrée : la boîte montre aussitôt l'entrée qui porte le réglage
      return onPalette?.(r.tab, zone.matches('.color-dialog') ? r.entry : undefined);
    }
    const to = targetAt?.(x, y);
    if (!to || to.id === l.id) return;
    const r = slotOnto(l, to, p);
    if (r.patch) patchOther?.(to.id, r.patch);
    if (r.msg) onToast(r.msg, !!r.patch);
  };
  /** Sur la pastille d'un emplacement : un toucher fait `tap`, un glisser emporte son réglage. */
  const slotBind = (p: SlotPayload, tap?: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      slotDragged.current = false;
      if (e.button !== 0 || !slotFilled(l, p) || !targetAt) return;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      slotDrag.current = { p, x: e.clientX, y: e.clientY, on: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = slotDrag.current;
      if (!d) return;
      if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.on = true;
      if (!d.on) return;
      setSlotGhost({ x: e.clientX, y: e.clientY, p });
      onLibHover?.(e.clientX, e.clientY);
      if (p.kind === 'image') return onImageDrag?.(e.clientX, e.clientY);
      slotHeat(paletteAt(e.clientX, e.clientY) ?? rowAt(e.clientX, e.clientY));
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = slotDrag.current;
      slotDrag.current = null;
      setSlotGhost(null);
      slotHeat(null);
      onLibHover?.(null);
      if (d?.p.kind === 'image') onImageDrag?.(null);
      if (!d?.on) return;
      slotDragged.current = true;
      slotDrop(d.p, e.clientX, e.clientY);
    },
    onPointerCancel: () => {
      slotDrag.current = null;
      setSlotGhost(null);
      slotHeat(null);
      onLibHover?.(null);
    },
    onClick: () => {
      // le toucher qui termine un glisser n'ouvre ni l'assistant ni la palette
      if (slotDragged.current) return void (slotDragged.current = false);
      tap?.();
    },
  });
  const slotGhostDot = (() => {
    if (!slotGhost) return null;
    const { p, x, y } = slotGhost;
    const at = { left: x, top: y };
    if (p.kind === 'edge')
      return (
        <span className="drag-dot edge-dot" style={at}>
          <EdgeGlyph edge={{ [p.k]: l[p.k] }} doc={doc} size={34} />
        </span>
      );
    if (p.kind === 'tint') return <span className="drag-dot" style={{ ...at, background: swatch(doc.guides[l.guide]) }} />;
    if (p.kind === 'image') return <span className="drag-dot" style={{ ...at, background: `url("${l.src}") center / cover no-repeat #888` }} />;
    if (p.kind === 'volume') return <span className="drag-dot" style={{ ...at, background: 'radial-gradient(circle at 35% 30%,#fff,#b9b2c9 55%,#6f6880)' }} />;
    const fx = p.kind === 'material' ? l.material : varnishOf(l);
    if (!fx) return null;
    return <span className={`drag-dot matter-dot ${p.kind === 'material' ? 'shape-matter' : 'shape-varnish'}`} style={{ ...at, background: p.kind === 'material' ? matterSwatch(fx) : varnishSwatch(fx), backgroundSize: 'cover' }} />;
  })();
  const DRAG_HINT = ' ; glisse la pastille sur un autre objet pour la lui donner, ou sur la palette pour la garder';

  // sans surface : seul le chemin du bord se dessine ; le support et le volume restent, gardés de côté
  const hollow = !!l.hollow && !surface;
  const setHollow = (on: boolean) => {
    if (!on) {
      patch({ hollow: undefined });
      return onToast('Surface remise : le support et le volume sont revenus', true);
    }
    // sans bord, l'objet disparaîtrait : il prend un bord fin de sa propre teinte
    const edged = l.border && l.border.width > 0;
    patch({ hollow: true, invert: undefined, ...(edged ? {} : { border: { style: 'round' as const, ...borderDefaults('round', undefined, doc.guides), guide: l.guide, width: 0.012 } }) });
    onToast(edged ? 'Sans surface : seul le bord se dessine' : 'Sans surface : un bord fin a été ajouté, à régler dans l’onglet Bord', true);
  };
  // surface inversée (masque) : la surface couvre la page, la découpe devient une fenêtre
  const inverted = !!l.invert && !hollow && (l.kind === 'shape' || l.kind === 'text' || l.kind === 'photo');
  const setInvert = (on: boolean) => {
    patch({ invert: on || undefined, ...(on ? { hollow: undefined, ...(l.clipMask === 'hole' ? { clipMask: true as const } : {}) } : {}) });
    onToast(on ? 'Surface inversée : elle couvre la page, la découpe devient une fenêtre' : 'Surface remise dans la découpe', true);
  };
  // masque de découpe : l'objet découpe les autres pièces de son ensemble
  const mates = l.link && l.kind !== 'surface' ? doc.layers.filter((x) => x.link === l.link && x.id !== l.id).length : 0;
  const setClipMask = (on: boolean | 'hole') => {
    if (on === 'hole') {
      patch({ clipMask: 'hole', invert: undefined });
      return onToast('Percer : la découpe troue les autres pièces de l’ensemble', true);
    }
    patch({ clipMask: on || undefined });
    onToast(on ? (l.invert ? 'Masque de découpe : l’ensemble ne se voit plus que hors de la fenêtre' : 'Masque de découpe : l’ensemble ne se voit plus que dans cet objet') : 'Masque de découpe retiré', true);
  };
  /**
   * Menu de côté des onglets Forme, Texte et Image, toujours là (à droite sur tablette) : proportions libres,
   * sans surface, et l'annulation du modelage quand l'objet a été modelé.
   */
  const sidePlate = l.kind !== 'surface' && (
    <div className="ap-shape ap-hollow-opt ap-generic ap-side">
      <div className="cp-attrs ap-attrs">
        {rename && (
          <label className={`cp-row ap-name ${tab === 'obj' && objTools ? 'with-tools' : ''}`} title="Nom de l’objet : c’est lui que montre le pad Objet">
            <input
              // le nom changé ailleurs (annuler, rétablir) refait le champ ; pendant la saisie, il ne bouge pas
              key={`${l.id}-${l.name}`}
              type="text"
              defaultValue={l.name}
              aria-label="Nom de l’objet"
              placeholder="Nom de l’objet"
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => {
                const name = e.currentTarget.value.trim();
                if (name && name !== l.name) rename(name);
                else e.currentTarget.value = l.name;
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = l.name;
                  e.currentTarget.blur();
                }
              }}
            />
            {/* onglet Objet (téléphone) : l'œil et le verrou au bout de la ligne du nom */}
            {tab === 'obj' && objTools && (
              <span className="ap-name-tools" onClick={(e) => e.preventDefault()}>
                {objTools}
              </span>
            )}
          </label>
        )}
        {slot && (
          <label className="cp-row ap-slot" title="Emplacement du gabarit">
            <span>Emplacement</span>
            <select value={slot.value ?? ''} onChange={(e) => slot.set((e.target.value || null) as ZoneRole | null)} aria-label="Emplacement du gabarit">
              {slot.choices.map((c) => (
                <option key={c.role ?? 'libre'} value={c.role ?? ''} disabled={c.off}>
                  {c.label}
                  {c.taken ? ` ⇄ ${c.taken}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="cp-row" title="Proportions libres : la boîte s’étire sans garder le rapport largeur / hauteur.">
          <span>Proportions libres</span>
          <input type="checkbox" checked={!!l.free} onChange={(e) => patch({ free: e.target.checked || undefined })} />
          <output>{l.free ? 'oui' : 'non'}</output>
        </label>
        {(l.kind === 'shape' || l.kind === 'text') && (
          <label className="cp-row" title="Sans surface : l’objet ne garde que son bord et sa lueur, le long de sa découpe. Sa teinte, son vernis, sa matière et son volume sont gardés de côté.">
            <span>Sans surface</span>
            <input type="checkbox" checked={hollow} onChange={(e) => setHollow(e.target.checked)} />
            <output>{hollow ? 'oui' : 'non'}</output>
          </label>
        )}
        {(l.kind === 'shape' || l.kind === 'text' || l.kind === 'photo') && (
          <label className="cp-row" title="Surface inversée : la surface couvre toute la page sauf la découpe, qui devient une fenêtre sur ce qui est dessous (un masque). Teinte, matière, vernis, volume, bord et lueur se posent sur la plaque.">
            <span>Surface inversée</span>
            <input type="checkbox" checked={inverted} onChange={(e) => setInvert(e.target.checked)} />
            <output>{inverted ? 'oui' : 'non'}</output>
          </label>
        )}
        {group && (
          <label
            className={`cp-row ${group.act ? '' : 'off'}`}
            title={
              group.act === 'split'
                ? 'Ensemble : décocher dégroupe ses pièces, qui redeviennent des objets indépendants (⌘G)'
                : group.act === 'fuse'
                  ? `Ensemble : cocher réunit les ${group.n} éléments choisis en un ensemble solidaire (⌘G)`
                  : 'Ensemble : choisis avec Maj plusieurs éléments, puis coche ici pour les réunir (⌘G)'
            }
          >
            <span>{group.act === 'fuse' ? `Réunir (${group.n})` : 'Ensemble'}</span>
            <input type="checkbox" checked={group.act === 'split'} disabled={!group.act} onChange={group.run} />
            <output>{group.act === 'split' ? 'oui' : 'non'}</output>
          </label>
        )}
        {mates > 0 && (
          <label className="cp-row" title="Masque de découpe : les autres pièces de l’ensemble ne se voient plus que dans la découpe de cet objet (hors de sa fenêtre s’il est en surface inversée). Sa surface reste dessous, son bord et sa lueur passent par-dessus.">
            <span>Masque de découpe</span>
            <input type="checkbox" checked={!!l.clipMask} onChange={(e) => setClipMask(e.target.checked)} />
            <output>{l.clipMask ? 'oui' : 'non'}</output>
          </label>
        )}
        {mates > 0 && l.clipMask && (
          <label className="cp-row" title="Percer : la découpe de cet objet troue les autres pièces de l’ensemble, qui laissent voir ce qui est dessous (le ciel, le fond). L’objet lui-même ne se dessine plus, seuls son bord et sa lueur restent.">
            <span>Percer</span>
            <input type="checkbox" checked={l.clipMask === 'hole'} onChange={(e) => setClipMask(e.target.checked ? 'hole' : true)} />
            <output>{l.clipMask === 'hole' ? 'oui' : 'non'}</output>
          </label>
        )}
        {l.molded && unmold && (
          <button className="chip primary ap-unmold" onClick={unmold} title={l.kind === 'text' ? 'Le texte retrouve ses lettres' : l.kind === 'photo' ? 'La photo retrouve son cadre' : 'La forme retrouve son dessin d’origine'}>
            Annuler le modelage
          </button>
        )}
      </div>
    </div>
  );
  /** Bandeau du bas des onglets Support et Volume d'un objet sans surface : grisés jusqu'au retour. */
  const hollowBar = hollow && (
    <div className="ap-molded ap-hollow-bar">
      <span>Objet sans surface : {tab === 'depth' ? 'son volume est gardé' : 'sa teinte, son vernis et sa matière sont gardés'} de côté.</span>
      <button className="chip primary" onClick={() => setHollow(false)}>
        Remettre la surface
      </button>
    </div>
  );

  // un geste de potard = un pas d'annulation
  const liveAnim = (p: Partial<Layer>) => {
    const now = performance.now();
    patch(p, now - animStep.current > 700);
    animStep.current = now;
  };
  /** Forme d'un sticker (espèce, types de pièces, morphologie) : dans l'onglet Forme ; l'onglet Animation ne garde que les gestes. */
  // un sticker modelé garde sa découpe figée : sa forme ne se règle plus (comme les autres réglages de forme d'un objet modelé)
  const formAnim = l.anim && !l.cut && generatorOf(l.anim) && !generatorOf(l.anim)?.on ? l.anim : undefined;
  const animForm = formAnim && <AnimRows l={l} doc={doc} anim={formAnim} act={null} live={liveAnim} patch={patch} sections />;

  let body: React.ReactNode = null;
  if (tab === 'obj')
    body = (
      <div className="ap-obj">
        {objTools && (!rename || l.kind === 'surface') && <div className="ap-obj-tools">{objTools}</div>}
        {sidePlate}
      </div>
    );
  else if (tab === 'main' && l.kind === 'text' && l.text && patchText)
    body = (
      <>
        <TextTab key={l.id} text={l.text} locked={!!l.molded} onChange={patchText} typeNow={typeNow === l.id} onTyped={() => setTypeNow(null)} />
        {fxCard}
        {focused && attrsOf(focused)}
        {moldBar}
      </>
    );
  else if (tab === 'main' && l.kind === 'shape') {
    const it = items.find((x) => x.key === 'shape');
    body = (
      <>
        <div className="ap-shape-row">
          {it && (genOf(l) || l.shape === 'rounded') && <div className={`ap-shape ${l.molded ? 'ap-locked' : ''}`}>{<Attrs bare layer={l} doc={doc} item={{ ...it, locked: false }} patch={patch} />}</div>}
          {animForm}
        </div>
        {fxCard}
        {focused && attrsOf(focused)}
        {moldBar}
      </>
    );
  } else if (tab === 'main') {
    body = (
      <>
        <div className="ap-shape-row">
          {card('image', 'Filtre')}
        </div>
        {(l.kind === 'photo' || (l.kind === 'shape' && !(l.anim && !['views', 'rig'].includes(l.anim.kind)))) && <ViewRow l={l} patch={patch} onToast={(t) => onToast(t, true)} />}
        {fxCard}
        {focused && attrsOf(focused)}
        {moldBar}
      </>
    );
  } else if (tab === 'support') {
    const v = varnishOf(l);
    const vi = v ? (l.fx ?? []).indexOf(v) : -1;
    const g = doc.guides[l.guide];
    body = (
      <div className="ap-support">
        {l.kind === 'photo' && l.src && (
          <div className="ap-tint ap-coat-src">
            <button
              className="ap-slot"
              style={{ background: `url("${l.src}") center / cover no-repeat #888` }}
              {...slotBind({ kind: 'image' }, () => onToast('Glisse l’image sur la palette pour en faire un revêtement, ou sur une forme pour l’en revêtir'))}
              title="Revêtement : glisse l’image sur la palette pour la garder, ou sur une forme (ou l’un de ses réglages) pour la revêtir"
              aria-label="Revêtement tiré de l’image"
            />
            <span className="ap-slot-l">Revêtement</span>
            <small>glisse-la sur une forme</small>
          </div>
        )}
        {l.kind !== 'photo' && (
          <CharteField field="tint">
          <div className="ap-tint" data-drop="tint">
            <button className="ap-slot" style={{ background: swatch(g) }} {...slotBind({ kind: 'tint' }, () => onPalette?.('color'))} title="Teinte : glisse ici une couleur de la palette (toucher ouvre la palette) ; glisse la pastille sur un autre objet pour la lui donner" aria-label="Teinte" />
            <span className="ap-slot-l">Teinte</span>
            <small>{g?.name ?? '—'}</small>
          </div>
          </CharteField>
        )}
        <div className="ap-rows">
          <SlotRow
            drop="varnish"
            label="Vernis"
            shape="shape-varnish"
            name={v ? (v.preset ?? fxOf(v.id)!.name) : undefined}
            bg={v ? varnishSwatch(v) : undefined}
            slot={slotBind({ kind: 'varnish' }, () => onWizard?.('coat'))}
            onRemove={() => {
              patch({ fx: (l.fx ?? []).filter((x) => x !== v) });
              onToast('Vernis retiré', true);
            }}
            off={v?.off}
            onToggle={() => {
              patch(toggleMatter(l, 'varnish'));
              onToast(v?.off ? 'Vernis réactivé' : 'Vernis désactivé : ses réglages sont gardés', true);
            }}
            hint="Glisse ici un vernis de la palette, ou touche le triangle pour l’assistant"
            dragHint={DRAG_HINT}
          >
            {v && <Attrs bare layer={l} doc={doc} item={{ sec: 'coat', key: `fx:${vi}`, name: '', bg: '', removable: true }} patch={patch} />}
          </SlotRow>
          <SlotRow
            drop="material"
            label="Matière"
            shape="shape-matter"
            name={l.material ? (l.material.preset ?? fxOf(l.material.id)!.name) : undefined}
            bg={l.material ? matterSwatch(l.material) : undefined}
            slot={slotBind({ kind: 'material' }, () => onWizard?.('support'))}
            onRemove={() => {
              patch({ material: undefined });
              onToast('Matière retirée', true);
            }}
            off={l.material?.off}
            onToggle={() => {
              patch(toggleMatter(l, 'material'));
              onToast(l.material?.off ? 'Matière réactivée' : 'Matière désactivée : ses réglages sont gardés', true);
            }}
            hint="Glisse ici une matière de la palette, ou touche l’hexagone pour l’assistant"
            dragHint={DRAG_HINT}
          >
            {l.material && <Attrs bare layer={l} doc={doc} item={{ sec: 'support', key: 'material', name: '', bg: '', removable: true }} patch={patch} />}
          </SlotRow>
        </div>
        {!surface && (
          <div className="ap-blend" role="radiogroup" aria-label="Fusion avec ce qui est dessous">
            <span className="ap-slot-l">Fusion</span>
            <span className="seg cp-seg">
              {LAYER_BLENDS.map(([k, name, hint]) => (
                <button
                  key={name}
                  role="radio"
                  aria-checked={l.blend === k}
                  className={l.blend === k ? 'on' : ''}
                  title={hint}
                  onClick={() => {
                    if (l.blend === k) return;
                    patch({ blend: k });
                    onToast(`Fusion : ${name}`, true);
                  }}
                >
                  {name}
                </button>
              ))}
            </span>
          </div>
        )}
      </div>
    );
  } else if (tab === 'edge') {
    body = (
      <div className="ap-edges">
        {EDGE_SLOTS.map(([k, label]) => {
          const has = !!l[k];
          const what = k === 'glow' ? 'une lueur' : k === 'trim' ? 'un rognage' : 'un bord';
          return (
            <div key={k} className={`ap-ecard ${has ? '' : 'empty'} ${k === 'border' ? 'ch-field' : ''}`} data-drop={`edge-${k}`} {...(k === 'border' ? charteAttrs('border') : {})}>
              {k === 'border' && <CharteBadge field="border" />}
              <div className="ap-ecard-h">
                <button className={`ap-slot shape-edge ${has ? '' : 'empty'}`} {...slotBind({ kind: 'edge', k }, () => onWizard?.('edge'))} title={`Glisse ici ${what} de la palette (onglet Bords), ou touche le carré pour l’assistant${has ? DRAG_HINT : ''}`} aria-label={`${label} : assistant`}>
                  {has ? <EdgeGlyph edge={{ [k]: l[k] }} doc={doc} size={40} /> : <span className="ap-plus">＋</span>}
                </button>
                <span className="ap-ecard-t">
                  <span className="ap-slot-l">{label}</span>
                  <small>{has ? edgeName(k, l) : 'Vide'}</small>
                </span>
                {has && (
                  <button
                    className="ap-x"
                    onClick={() => {
                      patch(removal(l, k));
                      onToast(`${label} retiré${k === 'glow' ? 'e' : ''}${lastTrace(l, k) ? ' : la surface est revenue' : ''}`, true);
                    }}
                    title={`Retirer : ${edgeName(k, l)}`}
                    aria-label={`Retirer ${label}`}
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="ap-ecard-b">
                {has ? <Attrs bare layer={l} doc={doc} item={{ sec: 'edge', key: k, name: '', bg: '', removable: true }} patch={patch} /> : <p className="ap-hint">Dépose {what} de la palette ici, ou touche le carré.</p>}
              </div>
            </div>
          );
        })}
      </div>
    );
  } else if (tab === 'depth') {
    // comme le Bord : des encarts identiques. Biseau et extrusion toujours là (sans effet à zéro),
    // puis un seul volume supplémentaire, facultatif
    const extra = l.volume ? items.find((x) => x.key === 'volume') : l.bump ? items.find((x) => x.key === 'relief') : undefined;
    const choices = adding === 'depth' ? choicesOf(l, 'depth', doc) : [];
    const plate = (key: string, label: string, glyph: React.ReactNode, sub: string, on: boolean, content: React.ReactNode, x?: React.ReactNode, slotClick?: () => void) => (
      <div key={key} className={`ap-ecard ${on ? '' : 'empty'}`}>
        <div className="ap-ecard-h">
          <button
            className={`ap-slot shape-depth ${on ? '' : 'empty'}`}
            {...(on ? slotBind({ kind: 'volume' }, slotClick) : { onClick: slotClick })}
            disabled={!slotClick && !on}
            aria-label={label}
            title={on ? `${label} : glisse la pastille sur un autre objet pour lui donner ce volume, ou sur le ＋ pour le ranger dans la bibliothèque` : undefined}
          >
            {glyph}
          </button>
          <span className="ap-ecard-t">
            <span className="ap-slot-l">{label}</span>
            <small>{sub}</small>
          </span>
          {x}
        </div>
        <div className="ap-ecard-b">{content}</div>
      </div>
    );
    const bevelOn = (l.bevel ?? 0) > 0.001;
    const extrudeOn = (l.extrude ?? 0) > 0.001;
    body = (
      <div className="ap-edges ap-depths">
        {plate(
          'bevel',
          'Biseau',
          <DepthGlyph k="bevel" />,
          bevelOn ? `${bevelSoftName(bevelSoftOf(l))}${l.bevelAxis ? (l.bevelAxis === 'vertical' ? ' · vertical' : ' · horizontal') : ''}` : 'Sans effet',
          bevelOn,
          <Attrs bare layer={l} doc={doc} item={{ sec: 'depth', key: 'bevel', name: '', bg: '', removable: false }} patch={patch} />,
        )}
        {plate(
          'extrude',
          'Extrusion',
          <DepthGlyph k="extrude" />,
          extrudeOn ? `${Math.round((l.extrude ?? 0) * 100)}` : 'Sans effet',
          extrudeOn,
          <Attrs bare layer={l} doc={doc} item={{ sec: 'depth', key: 'extrude', name: '', bg: '', removable: false }} patch={patch} />,
        )}
        {plate(
          'extra',
          'Relief',
          extra ? <span className="ap-dglyph" style={{ background: extra.bg }} /> : <span className="ap-plus">＋</span>,
          extra ? extra.name : 'Facultatif',
          !!extra,
          adding === 'depth' ? (
            <div className="cp-pick ap-dpick">
              {choices.map((c) => (
                <button
                  key={c.id}
                  title={hintOf(c.id)[1] || undefined}
                  onClick={() => {
                    patch(c.patch);
                    setAdding(null);
                  }}
                >
                  <span className="thumb">{thumbs.get(c.id) ? <img src={thumbs.get(c.id)} alt="" /> : <span className="spin" aria-label="Chargement" />}</span>
                  <b>{c.name}</b>
                </button>
              ))}
              {onSculpt && (
                <button
                  onClick={() => {
                    if (l.volume) patch({ volume: undefined });
                    setAdding(null);
                    onSculpt();
                  }}
                >
                  <span className="thumb ap-dsculpt" />
                  <b>{l.bump ? 'Reprendre la sculpture' : 'Relief sculpté'}</b>
                </button>
              )}
            </div>
          ) : extra ? (
            <Attrs bare layer={l} doc={doc} item={extra} patch={patch} onSculpt={onSculpt} />
          ) : (
            <p className="ap-hint">Un seul au choix : draperie, froissure, craquelure ou relief sculpté. Les bombés se font avec le biseau. Touche le carré.</p>
          ),
          extra && (
            <button
              className="ap-x"
              title={`Retirer ${extra.name}`}
              aria-label={`Retirer ${extra.name}`}
              onClick={() => {
                patch({ volume: undefined, bump: undefined });
                onToast(`${extra.name} retiré`, true);
              }}
            >
              ×
            </button>
          ),
          () => setAdding(adding === 'depth' ? null : 'depth'),
        )}
      </div>
    );
  }

  return (
    <aside className="coupe with-list ap" aria-label={`Attributs de « ${l.name} »`}>
      <div className="ap-grid">
        <div className="ap-right">
          <div className="ap-tabs" role="tablist">
            {tabs.map(([t, name]) => (
              <button key={t} role="tab" aria-selected={t === tab} className={`ap-tab ${t === tab ? 'on' : ''}`} onClick={() => setTab(t)}>
                {name}
              </button>
            ))}
            <button className="ap-close" onClick={onClose} aria-label="Fermer">
              ×
            </button>
          </div>
          <div className={`ap-pane ap-${tab} ${hollow && (tab === 'support' || tab === 'depth') ? 'ap-hollow' : ''}`} role="tabpanel">
            {(tab === 'support' || tab === 'depth') && hollowBar}
            {body}
          </div>
          {/* hors du panneau, qui défile : la pastille suit le doigt par-dessus tout */}
          {slotGhostDot && createPortal(slotGhostDot, document.body)}
        </div>
      </div>
    </aside>
  );
}

/**
 * Panneau Animation, onglet racine à côté des Attributs : en tête la lecture et la durée de la vidéo, puis la frise
 * (story-board) de l'objet choisi, ses gestes posés et ses consignes de mouvement ; les réglages du geste choisi
 * s'ouvrent sous sa ligne.
 */
export function AnimPanel({
  layer: l,
  doc,
  patch,
  onToast,
  onClose,
  frise,
  head,
}: {
  /** L'objet choisi (aucun : la frise attend qu'on en touche un). */
  layer?: Layer;
  doc: Doc;
  patch: (p: Partial<Layer>, history?: boolean) => void;
  onToast: (m: string, undo?: boolean) => void;
  onClose: () => void;
  /** La frise générale : elle reçoit ici les réglages du sticker choisi. */
  frise: React.ReactElement<{ settings?: (act: Act | null) => React.ReactNode }>;
  /** Commandes de lecture, montrées seules tant qu'aucun objet n'est choisi. */
  head: React.ReactNode;
}) {
  const step = useRef(0);
  // un geste de potard = un pas d'annulation
  const live = (p: Partial<Layer>) => {
    const now = performance.now();
    patch(p, now - step.current > 700);
    step.current = now;
  };
  const mine = l && l.kind !== 'surface' ? animOf(l) : undefined;
  const target = l && l.kind !== 'surface' ? l : undefined;
  // ici seulement les réglages du geste choisi : la forme se règle dans l'onglet Forme des attributs
  // un objet habillé d'un squelette n'a pas d'onglet Forme pour ses os : son gras se règle ici, sans geste choisi
  const body = cloneElement(frise, {
    settings:
      target && mine
        ? (act: Act | null) =>
            act || mine.kind === 'rig' ? (
              <div className="cp-attrs">
                {mine.kind === 'rig' && !act && target.kind === 'photo' && <ViewRow l={target} patch={patch} onToast={(t) => onToast(t, true)} />}
                <AnimRows l={target} doc={doc} anim={mine} act={act} live={live} patch={patch} />
              </div>
            ) : null
        : undefined,
  });
  return (
    <aside className="coupe with-list ap ap-anim-root" aria-label="Animation">
      <div className="ap-grid">
        <div className="ap-right">
          <div className="ap-tabs" role="tablist">
            <button role="tab" aria-selected className="ap-tab on">
              Animation{target ? ` · ${target.name}` : ''}
            </button>
            <button className="ap-close" onClick={onClose} aria-label="Fermer">
              ×
            </button>
          </div>
          <div className="ap-pane ap-anim" role="tabpanel">
            {!target && (
              <>
                <div className="fr-head anim-head">{head}</div>
                <p className="ap-hint ap-pick">Choisis un objet sur la page, ou avec le pad Objet, pour poser ses gestes et ses mouvements sur la frise.</p>
              </>
            )}
            {body}
          </div>
        </div>
      </div>
    </aside>
  );
}

/** Un emplacement (vernis, matière, bord) : sa pastille à gauche, ses réglages à côté. */
function SlotRow({
  drop,
  label,
  shape,
  name,
  bg,
  glyph,
  slot,
  onRemove,
  off,
  onToggle,
  hint,
  dragHint = '',
  children,
}: {
  /** Gestes de la pastille : toucher (assistant) et glisser (vers un autre objet ou la palette). */
  slot: React.ButtonHTMLAttributes<HTMLButtonElement>;
  /** Suite de l'infobulle quand l'emplacement est rempli. */
  dragHint?: string;
  /** Désactivé : la plaque est grisée, ses réglages restent en place. */
  off?: boolean;
  onToggle?: () => void;
  drop: string;
  label: string;
  shape: string;
  name?: string;
  bg?: string;
  glyph?: React.ReactNode;
  onRemove: () => void;
  hint: string;
  children?: React.ReactNode;
}) {
  const empty = name === undefined;
  return (
    <div className={`ap-row ${empty ? 'empty' : ''} ${off && !empty ? 'off' : ''}`} data-drop={drop}>
      <div className="ap-slot-col">
        <button className={`ap-slot ${shape} ${empty ? 'empty' : ''}`} style={bg ? { background: bg, backgroundSize: 'cover' } : undefined} {...slot} title={empty ? hint : `${hint}${dragHint}`} aria-label={`${label} : assistant`}>
          {empty ? <span className="ap-plus">＋</span> : glyph}
        </button>
        <span className="ap-slot-l">{label}</span>
        {!empty && (
          <span className="ap-slot-n">
            <small title={name}>{name}</small>
            <button className="ap-x" onClick={onRemove} title={`Retirer : ${name}`} aria-label={`Retirer ${label}`}>
              ×
            </button>
          </span>
        )}
      </div>
      <div className="ap-params" aria-disabled={(off && !empty) || undefined}>
        {empty ? <p className="ap-hint">{hint}.</p> : children}
      </div>
      {!empty && onToggle && (
        <button
          className={`act-toggle ap-toggle ${off ? '' : 'on'}`}
          role="switch"
          aria-checked={!off}
          aria-label={`${label} : ${off ? 'réactiver' : 'désactiver'}`}
          title={off ? `Réactiver : ${name} (ses réglages sont gardés)` : `Désactiver : ${name} (l’objet se dessine sans, ses réglages sont gardés)`}
          onClick={onToggle}
        />
      )}
    </div>
  );
}

/** Onglet Texte : le contenu en grand, l'alignement, la police (dans sa boîte), la disposition et les potards. */
function TextTab({
  text: t,
  locked,
  onChange,
  typeNow,
  onTyped,
}: {
  text: TextStyle;
  locked: boolean;
  onChange: (next: Partial<TextStyle>, history: boolean) => void;
  /** Le contenu prend le clavier (double toucher sur ce texte, ou texte qu'on vient de poser). */
  typeNow: boolean;
  onTyped: () => void;
}) {
  const first = useRef(true);
  const [draft, setDraft] = useLazyText(t.content, (v) => {
    onChange({ content: v }, first.current);
    first.current = false;
  });
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!typeNow || locked) return;
    onTyped();
    setFocusTick((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeNow, locked]);
  const live = useStep(onChange);
  const [fonts, setFonts] = useState(false);
  const lines = draft.split('\n').length;
  const lead = t.leading ?? 1.1;
  const variable = fontOf(t.font).files.some((x) => x.weightMax);
  return (
    <div className={`ap-text ${locked ? 'ap-locked' : ''}`} aria-disabled={locked || undefined} onFocus={(e) => (e.target as HTMLElement).closest('.fa-edit') && (first.current = true)}>
      <FieldArea
        className="ap-area"
        value={draft}
        disabled={locked}
        focusNow={focusTick}
        placeholder="Votre texte"
        style={{ fontFamily: `${fontFamily(t.font)}, Inter, sans-serif`, fontWeight: t.weight, fontStyle: t.italic ? 'italic' : 'normal', textAlign: t.align }}
        onChange={setDraft}
      />
      <div className="ap-tools">
      <div className="ap-ctl">
        <div className="ap-ctl-row">
          <div className="seg tb-align" title={lines > 1 ? undefined : 'L’alignement agit sur un texte de plusieurs lignes'}>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className={t.align === a ? 'on' : ''} onClick={() => onChange({ align: a }, true)} title={{ left: 'À gauche', center: 'Centré', right: 'À droite' }[a]}>
                <AlignGlyph a={a} />
              </button>
            ))}
          </div>
          <CharteField field="text.font" className="ch-inline">
            <button className="ap-font" onClick={() => setFonts(true)} title="Police : choisir parmi les polices activées" style={{ fontFamily: `${fontFamily(t.font)}, Inter, sans-serif` }}>
              {fontOf(t.font).family}
            </button>
          </CharteField>
        </div>
        <div className="seg tb-warps">
          {WARPS.map((w) => (
            <button key={w.id} className={(t.warp?.kind ?? 'none') === w.id ? 'on' : ''} onClick={() => onChange({ warp: w.id === 'none' ? undefined : { kind: w.id, amount: t.warp?.amount || 0.5 } }, true)} title={w.name}>
              <WarpGlyph k={w.id} />
            </button>
          ))}
        </div>
      </div>
      <CharteField field="text.style" className="ap-knobs">
        <Range label="Graisse" display={`${weightName(t.weight)}${variable ? '' : '*'}`} value={(t.weight - 100) / 800} onChange={(v) => live('weight', { weight: 100 + Math.round(v * 80) * 10 })} />
        <div className="cp-dial" title="Inclinaison : glisser à droite ou à gauche ; dès 8° à droite le texte passe en italique">
          <TiltPad label="Inclinaison" axis="x" size={46} x={leanOf(t) / 30} display="" onChange={(x) => live('lean', withLean(Math.round(x * 30)))} />
          <span className="cp-dial-l">Inclinaison</span>
          <output>
            {leanOf(t)}°{t.italic ? ' it.' : ''}
          </output>
        </div>
        <Range label="Espace" min={-0.2} value={(t.tracking ?? 0) / 0.5} display={`${Math.round((t.tracking ?? 0) * 100)}`} onChange={(v) => live('tracking', { tracking: Math.round(v * 50) / 100 })} />
        <div className={lines > 1 ? 'cp-dial-wrap' : 'cp-dial-wrap off'} title={lines > 1 ? undefined : 'L’interligne agit sur un texte de plusieurs lignes'}>
          <Range
            label="Interligne"
            min={-1}
            value={(lead - 1) / 0.7}
            display={`${lead >= 1 ? '+' : '−'}${Math.round(Math.abs(lead - 1) * 100)}`}
            onChange={(v) => live('leading', { leading: Math.round((1 + v * 0.7) * 100) / 100 })}
          />
        </div>
        {t.warp && <Range label="Courbure" min={-1} value={t.warp.amount} display={`${Math.round(t.warp.amount * 100)}`} onChange={(v) => live('warp', { warp: { ...t.warp!, amount: Math.round(v * 50) / 50 } })} />}
      </CharteField>
      </div>
      {fonts && createPortal(<FontDialog text={t} onPick={(id) => onChange({ font: id }, true)} onClose={() => setFonts(false)} />, document.body)}
    </div>
  );
}

/** Petits dessins des encarts du volume. */
/** Orientation du biseau : bandes d'ombre verticales, horizontales, ou tout autour. */
function AxisGlyph({ axis }: { axis?: 'vertical' | 'horizontal' }) {
  const id = `ax-${axis ?? 'all'}`;
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <defs>
        {axis ? (
          <linearGradient id={id} x1="0" y1="0" x2={axis === 'vertical' ? 1 : 0} y2={axis === 'vertical' ? 0 : 1}>
            <stop offset="0" stopColor="currentColor" stopOpacity="0.75" />
            <stop offset="0.5" stopColor="currentColor" stopOpacity="0.08" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.75" />
          </linearGradient>
        ) : (
          <radialGradient id={id}>
            <stop offset="0.35" stopColor="currentColor" stopOpacity="0.08" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.75" />
          </radialGradient>
        )}
      </defs>
      <rect x="3" y="3" width="18" height="18" rx="5" fill={`url(#${id})`} stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function DepthGlyph({ k }: { k: 'bevel' | 'extrude' }) {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
      {k === 'bevel' ? (
        <>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <rect x="7.5" y="7.5" width="9" height="9" rx="1" />
          <path d="M3 3l4.5 4.5M21 3l-4.5 4.5M3 21l4.5-4.5M21 21l-4.5-4.5" />
        </>
      ) : (
        <>
          <path d="M4 9h12v11H4z" />
          <path d="M4 9l4-5h12l-4 5M16 20l4-5V4" />
        </>
      )}
    </svg>
  );
}

/** Réglages d'un sticker : le calage de son cycle, puis ses paramètres, tels que son générateur les décrit. */
/**
 * Réglages d'un sticker. Avec un geste posé (`act`) : les réglages propres à ce geste, gardés dans le geste posé,
 * et son rythme s'il tourne en boucle. Sans : les réglages de la forme, communs à toute la vidéo.
 */
/** Nom d'un réglage dans sa section, sans redire la section (« Largeur des tours » dans Tours → « Largeur »). */
function shortName(name: string, section: string): string {
  const head = section.split(' ')[0]!.toLowerCase();
  const out = name.replace(new RegExp(`\\s+(?:des |du |de la |de l’|de l'|d’|de )?${head.replace(/s$/, '')}s?$`, 'i'), '');
  return out && out !== name ? out : name;
}

function AnimRows({ l, doc, anim: base, act, live, patch, sections }: { l: Layer; doc: Doc; anim: Anim; act: Act | null; live: (p: Partial<Layer>) => void; patch: (p: Partial<Layer>, history?: boolean) => void; sections?: boolean }) {
  const gen = generatorOf(base);
  const gesture = act ? gen?.gestures(base).find((g) => g.id === act.g) : undefined;
  // les valeurs lues : celles du geste posé par-dessus celles du sticker
  const own = Object.fromEntries((gesture?.params ?? []).filter((k) => act?.[k] !== undefined).map((k) => [k, act![k]]));
  const a: Anim = act ? { ...base, ...own } : base;
  /** Écrit des réglages : dans le geste posé quand il y en a un (ceux d'un sticker d'avant s'inscrivent alors dans ses données), sinon dans le sticker. */
  const merge = (p: Partial<Anim>): Anim => (act ? { ...base, acts: (withActs(base, timingOf(doc.timing)).acts ?? []).map((x) => (x.id === act.id ? ({ ...x, ...p } as Act) : x)) } : { ...base, ...p });
  const set = (p: Partial<Anim>) => live({ anim: merge(p) });
  // la boîte garde sa largeur et prend les proportions des nouveaux réglages (plus ou moins de chiffres, autre police)
  // proportions qui changent : la boîte suit ; sans `step`, les changements rapprochés (un glissé de potard ou de bulle) font un seul pas d'annulation
  const reshape = (p: Partial<Anim>, step = true) => {
    const q = { anim: merge(p), h: Math.round((l.w / animRatio({ ...a, ...p })) * 1000) / 1000 };
    if (step) patch(q, true);
    else live(q);
  };
  /** La forme que donneraient ces réglages, en vignette. */
  const face = (p: Partial<Anim>, key?: string) => {
    // la bulle montre le sticker entier, pas seulement la pièce choisie (l'écume d'une vague, l'iris d'un œil)
    const { part: _part, ...b } = { ...a, ...p };
    // la bulle d'un type de pièce zoome sur cette pièce (la tête, le bout de l'aile…), celle d'une espèce montre tout
    return <ShapeFace d={glyphCut(b)} ratio={animRatio(b)} view={key ? gen?.focus?.(b, key) : undefined} />;
  };
  const hasFont = !!gen?.params.some((p) => p.type === 'font');
  const [, ready] = useState(0);
  useEffect(() => {
    if (hasFont) void loadFonts().then(() => ready((n) => n + 1));
  }, [hasFont]);
  if (!gen) return <p className="cp-note cp-legend">Ce sticker vient d’une version plus récente : ses réglages ne sont pas connus ici.</p>;
  const tm = timingOf(doc.timing);
  const row = (p: Param) => {
    const v = valueOf(p, a);
    const [min, max] = [p.min ?? 0, p.max ?? 1];
    const put = (x: number | string, step = false) => (p.reshape ? reshape({ [p.key]: x }, step || p.type !== 'range') : step ? patch({ anim: merge({ [p.key]: x }) }, true) : set({ [p.key]: x }));
    if (p.type === 'choice') {
      // un type de pièce : des bulles à glisser, chacune dessine la forme qu'elle donnerait
      const opts = p.options ?? [];
      return <ChoiceDial key={p.key} label={p.name} title={p.title} items={opts.map((o) => ({ name: o.name, face: face({ [p.key]: o.id }, p.key) }))} value={opts.findIndex((o) => o.id === v)} onPick={(i) => reshape({ [p.key]: opts[i]!.id }, false)} />;
    }
    if (p.type === 'int')
      return (
        <label key={p.key} className="cp-row" title={p.title}>
          <span>{p.name}</span>
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={Number(v)}
            style={{ width: 64 }}
            onChange={(e) => {
              const x = Math.round(Number(e.target.value));
              if (Number.isFinite(x)) put(Math.max(min, Math.min(max, x)));
            }}
          />
        </label>
      );
    if (p.type === 'steps') return <Range key={p.key} label={p.name} display={`${v}`.replace('.', ',')} value={(Number(v) - min) / (max - min)} onChange={(x) => put(min + Math.round((x * (max - min)) / (p.step ?? 1)) * (p.step ?? 1))} />;
    if (p.type === 'range') return <Range key={p.key} label={p.name} value={(Number(v) - min) / (max - min)} onChange={(x) => put(Math.round((min + x * (max - min)) * 100) / 100)} />;
    if (p.type === 'check')
      return (
        <label key={p.key} className="cp-row" title={p.title}>
          <span>{p.name}</span>
          <input type="checkbox" checked={v === p.on} onChange={(e) => put(e.target.checked ? p.on! : p.off!, true)} />
        </label>
      );
    if (p.type === 'letters') {
      // toutes les lettres, ou une seule : un cercle à glisser comme la teinte ; une autre lettre = un autre geste posé
      // (un glissé = un seul pas d'annulation, comme un potard)
      const chars = lettersOf(l.text ? shownOf(l.text) : '');
      const at = v === 'all' ? -1 : ([...lettersPicked(v, chars.length)][0] ?? -1);
      return <LetterDial key={p.key} label={p.name} chars={chars} value={at} onPick={(i) => put(i < 0 ? 'all' : String(i))} />;
    }
    return (
      <label key={p.key} className="cp-row" title={p.title}>
        <span>{p.name}</span>
        <select
          value={String(v)}
          onChange={(e) => {
            const font = e.target.value;
            void ensureFont(font).then(() => put(font));
          }}
        >
          {fontsFor('compositions').map((ft) => (
            <option key={ft.id} value={ft.id}>
              {ft.family}
            </option>
          ))}
        </select>
      </label>
    );
  };
  // paramètres d'un geste : ceux qu'il déclare ; paramètres de la forme : ceux qu'aucun geste ne déclare
  const inGesture = new Set(gen.gestures(base).flatMap((g) => g.params ?? []));
  const params = gen.params.filter((p) => (act ? gesture?.params?.includes(p.key) : !inGesture.has(p.key)));
  const cur = act?.cycle ?? gen.cycle;
  const note = act && !gesture?.loop ? gen.note?.(a, act.len * tm.period) : undefined;
  const presetDial =
    !act && gen.presets?.length ? (
      <ChoiceDial
        label={gen.presetName ?? 'Modèle'}
        items={gen.presets.map((ps) => ({ name: ps.name, face: face(ps.set) }))}
        value={gen.presets.indexOf(presetOf(gen, a)!)}
        current={face({})}
        onPick={(i) => reshape(gen.presets![i]!.set, false)}
        title={`${gen.presetName ?? 'Modèle'} : glisser pour passer d’un jeu de réglages à l’autre ; chaque réglage s’affine ensuite`}
      />
    ) : null;
  if (sections && !act) {
    // une plaque par section : « Général » (styles tout prêts et réglages d'ensemble), puis une par brique réglable
    // (Couronne, Cœur, Part visible…) ; les plaques se rangent côte à côte tant que la largeur le permet
    const GENERAL = 'Général';
    const groups = new Map<string, Param[]>([[GENERAL, []]]);
    for (const p of params) groups.set(p.group ?? GENERAL, [...(groups.get(p.group ?? GENERAL) ?? []), p]);
    const titled = groups.size > 1;
    return (
      <>
        {[...groups].map(([name, ps]) =>
          name === GENERAL && !ps.length && !presetDial ? null : (
            <div key={name} className={`ap-shape ap-anim-form ${titled ? 'ap-psec' : ''}`}>
              {titled && <span className="ap-psec-t">{name}</span>}
              <div className="cp-attrs ap-attrs">
                {name === GENERAL && presetDial}
                {ps.map((p) => row(titled ? { ...p, name: shortName(p.name, name) } : p))}
              </div>
            </div>
          ),
        )}
      </>
    );
  }
  return (
    <>
      {/* rythme d'un geste en boucle : ce que dure un tour, un battement, en périodes de référence */}
      {act && gesture?.loop && (
        <label className="cp-row" title={`${gen.cycleWhat} dure ce nombre de périodes de référence (réglées dans la barre d'animation)`}>
          <span>{gen.cycleName}</span>
          <select value={String(CYCLES.find((c) => Math.abs(c - cur) < 1e-6) ?? '')} onChange={(e) => patch({ anim: merge({ cycle: Number(e.target.value) }) }, true)}>
            {!CYCLES.some((c) => Math.abs(c - cur) < 1e-6) && <option value="">{cur.toFixed(2)} pér.</option>}
            {CYCLES.map((c) => (
              <option key={c} value={String(c)}>
                {cycleName(c)} période{c > 1 ? 's' : ''}
              </option>
            ))}
          </select>
          <output>{(cur * tm.period).toFixed(2)} s</output>
        </label>
      )}
      {/* jeux de réglages tout prêts (espèces) : en premier, ils posent d'un coup la forme qu'on affine ensuite */}
      {presetDial}
      {params.map(row)}
      {note && <p className="cp-note cp-legend">{note}</p>}
      {act && !gesture?.loop && !params.length && !note && <p className="cp-note cp-legend">Ce geste n’a pas de réglage : sa place et sa durée se règlent sur sa ligne.</p>}
    </>
  );
}

/** Boîte des polices : celles activées pour les compositions (Configuration globale › Polices), chacune montrée avec le texte. */
function FontDialog({ text: t, onPick, onClose }: { text: TextStyle; onPick: (id: string) => void; onClose: () => void }) {
  const [, ready] = useState(0);
  useEffect(() => {
    let stop = false;
    void loadFonts().then(() => Promise.all(fontsFor('compositions').map((x) => ensureFont(x.id))).then(() => !stop && ready((n) => n + 1)));
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      stop = true;
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const sample = (shownOf(t) || 'Aa').split('\n')[0]!.slice(0, 18);
  return (
    <div className="color-dialog font-dialog" role="dialog" aria-label="Police">
      <button className="lamp-close cd-close" onClick={onClose} aria-label="Fermer">
        ×
      </button>
      <div className="cd-head">
        <b>Police</b>
        <small className="cd-kind">{fontOf(t.font).family}</small>
      </div>
      <div className="fd-grid">
        {fontsFor('compositions').map((ft) => (
          <button
            key={ft.id}
            className={ft.id === t.font ? 'on' : ''}
            onClick={() => {
              onPick(ft.id);
              onClose();
            }}
          >
            <span className="fd-sample" style={{ fontFamily: `${fontFamily(ft.id)}, Inter, sans-serif`, fontWeight: t.weight, fontStyle: t.italic ? 'italic' : 'normal' }}>
              {sample}
            </span>
            <small>{ft.family}</small>
          </button>
        ))}
      </div>
    </div>
  );
}


/**
 * Teinte d'un réglage : une pastille de la taille d'un potard. Doigt posé, la palette se déploie en barillet autour
 * d'elle, du côté où il y a de la place ; tourner le doigt autour de la pastille défile dans l'ordre, relâcher garde
 * la teinte. Un simple toucher passe à la suivante. Une couleur de la palette déposée sur la zone du réglage
 * (la plaque, le formulaire) arrive ici par l'événement « tint-drop ».
 */
/** Taille d'une teinte ou d'une lettre sur le barillet. */
const BARREL_ITEM = 30;
export function Dots({ label, value, doc, onPick }: { label: string; value: number; doc: Doc; onPick: (i: number) => void }) {
  const n = doc.guides.length;
  const ref = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const { bind, open, held } = useBarrel(n, value, onPick, BARREL_ITEM, true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: Event) => pick.current((e as CustomEvent<number>).detail);
    el.addEventListener('tint-drop', on);
    return () => el.removeEventListener('tint-drop', on);
  }, []);
  const g = doc.guides[value];
  return (
    <div className="cp-dial cp-tint" ref={ref} data-tint title={`${label} : tenir et tourner autour pour changer de couleur, toucher pour la suivante, ou déposer une couleur de la palette`}>
      <button className={`tint-b ${held ? 'held' : ''}`} style={{ background: g ? swatch(g) : undefined }} aria-label={`${label} : ${g?.name ?? 'aucune'}`} {...bind}>
        <span className="tint-ring" aria-hidden>
          {doc.guides.map((x, i) => (
            <i key={i} className={i === value ? 'on' : ''} style={{ background: swatch(x), transform: `rotate(${(i / Math.max(1, n)) * 360}deg) translateY(calc(var(--tint-r, 19.5px) * -1))` }} />
          ))}
        </span>
      </button>
      <span className="cp-dial-l">{label}</span>
      <output>{g?.name ?? '—'}</output>
      {open && <Barrel open={open} n={n} value={value} item={BARREL_ITEM} className="br-tint" render={(i) => <i style={{ background: swatch(doc.guides[i]!) }} />} name={g?.name} />}
    </div>
  );
}

/**
 * Lettre visée par un geste : un cercle qui montre la lettre (ou « Tout »). On le tient : le texte se déploie en barillet
 * autour du cercle, la lettre choisie dans la loupe ; tourner le doigt autour défile. Toucher passe à la suivante.
 * `value` = −1 pour toutes les lettres, sinon le numéro de la lettre (sans les blancs).
 */
export function LetterDial({ label, chars, value, onPick }: { label: string; chars: string[]; value: number; onPick: (i: number) => void }) {
  const n = chars.length;
  // place sur le barillet : 0 = toutes, puis chaque lettre
  const pos = Math.max(0, Math.min(n, value + 1));
  const { bind, open, held } = useBarrel(n + 1, pos, (i) => onPick(i - 1), BARREL_ITEM);
  const items = ['Tout', ...chars];
  const shown = items[pos] ?? 'Tout';
  return (
    <div className="cp-dial cp-tint cp-letter" title={`${label} : tenir et tourner autour pour choisir la lettre (ou toutes), toucher pour la suivante ; pour une autre lettre, pose un autre geste`}>
      <button className={`tint-b ${held ? 'held' : ''}`} aria-label={`${label} : ${pos ? `lettre ${pos}, ${shown}` : 'toutes'}`} {...bind}>
        <span className={`letter-face ${pos ? '' : 'all'}`}>{shown}</span>
      </button>
      <span className="cp-dial-l">{label}</span>
      <output>{pos ? `${pos} sur ${n}` : 'toutes'}</output>
      {open && <Barrel open={open} n={n + 1} value={pos} item={BARREL_ITEM} className="br-letter" render={(i) => <i className={i ? '' : 'all'}>{items[i]}</i>} name={pos ? `Lettre ${pos} sur ${n}` : 'Toutes les lettres'} />}
    </div>
  );
}

/**
 * Réglage rotatif : un potard, et sous lui sa légende (nom et valeur) en texte simple.
 * Les potards d'un formulaire s'alignent côte à côte, en bas, après les choix.
 */
export function Range({ label, value, onChange, unit, min = 0, display }: { label: string; value: number; onChange: (v: number) => void; unit?: string; min?: number; display?: string }) {
  const span = 1 - min;
  return (
    <div className="cp-dial" title={`${label} : glisser vers le haut ou la droite pour monter${min < 0 ? ', double toucher pour revenir au neutre' : ''}`}>
      <Knob label={label} center={min === -1} value={(Math.max(min, Math.min(1, value)) - min) / span} onChange={(v) => onChange(Math.round((min + v * span) * 1000) / 1000)} />
      <span className="cp-dial-l">{label}</span>
      <output>
        {display ?? Math.round(value * 100)}
        {unit && <small> {unit}</small>}
      </output>
    </div>
  );
}

/** Une seule étape d'annulation par réglage : la première retouche l'ouvre, les suivantes (le même potard, sans pause) la complètent. */
function useStep(onChange: (next: Partial<TextStyle>, history: boolean) => void) {
  const step = useRef<{ key: string; t: number } | null>(null);
  return (key: string, next: Partial<TextStyle>) => {
    const now = performance.now();
    const fresh = !step.current || step.current.key !== key || now - step.current.t > 700;
    step.current = { key, t: now };
    onChange(next, fresh);
  };
}

/** Disposition du texte : enveloppe et courbure, espacement des lettres, interligne. */
function TextLayout({ text: t, onChange }: { text: TextStyle; onChange: (next: Partial<TextStyle>, history: boolean) => void }) {
  const live = useStep(onChange);
  const lines = shownOf(t).split('\n').length;
  const lead = t.leading ?? 1.1;
  return (
    <>
      <div className="seg tb-warps">
        {WARPS.map((w) => (
          <button key={w.id} className={(t.warp?.kind ?? 'none') === w.id ? 'on' : ''} onClick={() => onChange({ warp: w.id === 'none' ? undefined : { kind: w.id, amount: t.warp?.amount || 0.5 } }, true)} title={w.name}>
            <WarpGlyph k={w.id} />
          </button>
        ))}
      </div>
      {t.warp && <Range label="Courbure" min={-1} value={t.warp.amount} display={`${Math.round(t.warp.amount * 100)}`} onChange={(v) => live('warp', { warp: { ...t.warp!, amount: Math.round(v * 50) / 50 } })} />}
      <Range
        label="Espacement"
        min={-0.2}
        value={(t.tracking ?? 0) / 0.5}
        display={`${Math.round((t.tracking ?? 0) * 100)}`}
        onChange={(v) => live('tracking', { tracking: Math.round(v * 50) / 100 })}
      />
      {/* interligne : l'écart entre les lignes, en % du corps ; négatif, les lignes se recouvrent (pas de 0,3 à 1,7 corps) */}
      <div className={lines > 1 ? 'cp-dial-wrap' : 'cp-dial-wrap off'} title={lines > 1 ? undefined : 'L’interligne agit sur un texte de plusieurs lignes'}>
        <Range
          label="Interligne"
          min={-1}
          value={(lead - 1) / 0.7}
          display={`${lead >= 1 ? '+' : '−'}${Math.round(Math.abs(lead - 1) * 100)}`}
          onChange={(v) => live('leading', { leading: Math.round((1 + v * 0.7) * 100) / 100 })}
        />
      </div>
    </>
  );
}

/** Réglages de l'élément touché, en bas de la coupe. */
export function Attrs({
  layer: l,
  doc,
  item,
  patch,
  patchText,
  unmold,
  onMold,
  onSculpt,
  bare,
}: {
  layer: Layer;
  doc: Doc;
  item: Item;
  /** Sans titre ni cadre : les réglages seuls, posés à côté de leur emplacement. */
  bare?: boolean;
  onSculpt?: () => void;
  patch: (p: Partial<Layer>, history?: boolean) => void;
  patchText?: (next: Partial<TextStyle>, history: boolean) => void;
  unmold?: () => void;
  onMold?: () => void;
}) {
  // un geste de potard = un pas d'annulation : le premier mouvement l'enregistre, la suite le prolonge
  const stepAt = useRef(0);
  const live = (p: Partial<Layer>) => {
    const now = performance.now();
    const fresh = now - stepAt.current > 700;
    stepAt.current = now;
    patch(p, fresh);
  };
  const liveText = useStep(patchText ?? (() => {}));
  let body: React.ReactNode = null;
  const fxRows = (x: Fx, set: (x: Fx, history?: boolean) => void, amountLabel = 'Intensité') => {
    const def = fxOf(x.id)!;
    const slots = fxGuides(def, x);
    return (
      <>
        {def.slots.map((sl, i) => (
          <Dots key={i} label={sl.label} value={slots[i]!} doc={doc} onPick={(g) => set({ ...x, guides: slots.map((v, j) => (j === i ? g : v)) })} />
        ))}
        <Range label={def.amountLabel ?? amountLabel} unit={def.amountUnit} value={x.amount} onChange={(v) => set({ ...x, amount: Math.round(v * 100) / 100 }, false)} />
        {def.knobs?.map((kn) => {
          const val = fxKnobs(def, x)[kn.key]!;
          return (
            <Range
              key={kn.key}
              label={kn.label}
              value={val}
              display={kn.angle ? `${Math.round(val * 180) % 180}°` : undefined}
              onChange={(v) => set({ ...x, knobs: { ...fxKnobs(def, x), [kn.key]: kn.angle ? Math.round(v * 36) / 36 : Math.round(v * 100) / 100 } }, false)}
            />
          );
        })}
      </>
    );
  };
  if (item.key === 'border' && l.border) {
    const bd = l.border;
    body = (
      <>
        <CharteField field="border.color">
          <Dots label={bd.style === 'double' ? 'Intérieur' : 'Couleur'} value={bd.guide} doc={doc} onPick={(i) => patch({ border: { ...bd, guide: i } })} />
        </CharteField>
        {bd.style === 'double' && (
          <CharteField field="border.color2">
            <Dots label="Extérieur" value={bd.guide2 ?? 1} doc={doc} onPick={(i) => patch({ border: { ...bd, guide2: i } })} />
          </CharteField>
        )}
        <CharteField field="border.width">
          <Range label="Largeur" value={Math.sqrt((bd.width - 0.002) / 0.198)} onChange={(v) => live({ border: { ...bd, width: 0.002 + Math.round(v * v * 198) / 1000 } })} />
        </CharteField>
        {bd.style === 'double' && <Range label="Écart" value={(bd.gap ?? 0) / 3} onChange={(v) => live({ border: { ...bd, gap: Math.round(v * 300) / 100 || undefined } })} />}
      </>
    );
  } else if (item.key === 'trim' && l.trim) {
    const tr = l.trim;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    body = (
      <>
        <Range label="Flou" value={tr.blur} onChange={(v) => live({ trim: { ...tr, blur: r2(v) } })} />
        <Range label="Flottant" value={tr.float} onChange={(v) => live({ trim: { ...tr, float: r2(v) } })} />
        <Range label="Zigzag" value={tr.zigzag} onChange={(v) => live({ trim: { ...tr, zigzag: r2(v) } })} />
        {tr.zigzag > 0.01 && <Range label="Aléa" value={tr.chaos ?? 0.5} onChange={(v) => live({ trim: { ...tr, chaos: r2(v) } })} />}
      </>
    );
  } else if (item.key === 'relief') {
    body = (
      <>
        <p className="cp-note">Bosses et creux sculptés au stylet, éclairés par la lampe.</p>
        {onSculpt && (
          <button className="chip cp-sculpt" onClick={onSculpt}>
            Reprendre la sculpture
          </button>
        )}
      </>
    );
  } else if (item.key === 'extrude')
    body = (
      <>
        <Range label="Épaisseur" value={l.extrude ?? 0} onChange={(v) => live({ extrude: v < 0.01 ? undefined : Math.round(v * 100) / 100 })} />
        {l.link && <p className="cp-note">Toutes les pièces de l’objet prennent la même épaisseur.</p>}
      </>
    );
  else if (item.key === 'bevel')
    body = (
      <>
        <Range
          label="Largeur"
          value={l.bevel ?? 0}
          display={(l.bevel ?? 0) >= 0.995 ? 'tout' : undefined}
          onChange={(v) => live({ bevel: v < 0.01 ? 0 : Math.round(v * 100) / 100 })}
        />
        <Range
          label="Hauteur"
          min={-1}
          value={l.bevelHeight ?? 0}
          display={Math.abs(l.bevelHeight ?? 0) < 0.005 ? 'normale' : `×${bevelLift(l).toFixed(1).replace('.', ',')}`}
          onChange={(v) => live({ bevelHeight: Math.abs(v) < 0.02 ? undefined : Math.round(v * 100) / 100 })}
        />
        <Range label="Douceur" value={bevelSoftOf(l)} display={bevelSoftName(bevelSoftOf(l))} onChange={(v) => live({ bevelSoft: Math.round(v * 100) / 100, bevelProfile: undefined })} />
        <label className="cp-row">
          <span>Orientation</span>
          <span className="seg cp-seg">
            {(
              [
                ['vertical', 'Verticale'],
                ['horizontal', 'Horizontale'],
                [undefined, 'Les deux'],
              ] as const
            ).map(([v, name]) => (
              <button
                key={name}
                className={`ap-axis ${l.bevelAxis === v ? 'on' : ''}`}
                onClick={() => patch({ bevelAxis: v })}
                title={`${name} : ${v === 'vertical' ? 'pentes à gauche et à droite, comme une colonne' : v === 'horizontal' ? 'pentes en haut et en bas' : 'tout autour'}`}
                aria-label={name}
              >
                <AxisGlyph axis={v} />
              </button>
            ))}
          </span>
        </label>
        {(l.bevel ?? 0) > 0.8 && <p className="cp-note">Au-delà de 80, la forme se bombe en entier.</p>}
        {l.border && (
          <label className="cp-row">
            <span>Inclure le bord</span>
            <input type="checkbox" checked={!!l.bevelBorder} onChange={(e) => patch({ bevelBorder: e.target.checked || undefined })} />
            <output>{l.bevelBorder ? 'oui' : 'non'}</output>
          </label>
        )}
      </>
    );
  else if (item.key === 'glow' && l.glow) {
    const gl = l.glow;
    body = (
      <>
        <CharteField field="glow.color">
          <Dots label="Couleur" value={gl.guide} doc={doc} onPick={(i) => patch({ glow: { ...gl, guide: i } })} />
        </CharteField>
        <Range label="Distance" min={-1} value={gl.distance} onChange={(v) => live({ glow: { ...gl, distance: Math.round(v * 100) / 100 } })} />
        <Range label="Largeur" value={gl.width} onChange={(v) => live({ glow: { ...gl, width: Math.round(v * 100) / 100 } })} />
      </>
    );
  } else if (item.key === 'volume' && l.volume) {
    const v = l.volume;
    const sk = v.skin;
    body = (
      <>
        {v.kind !== 'flat' && (
        <label className="cp-row">
          <span>Forme</span>
          <span className="seg cp-seg">
            {VOLUMES.map(([k, name]) => (
              <button key={k} className={v.kind === k ? 'on' : ''} onClick={() => patch({ volume: { ...v, kind: k } })}>
                {name}
              </button>
            ))}
          </span>
        </label>
        )}
        {v.kind !== 'flat' && <Range label="Force" value={v.amount} onChange={(x) => live({ volume: { ...v, amount: Math.max(0.05, Math.round(x * 100) / 100) } })} />}
        {v.kind === 'cylinder' && (
          <Range
            label="Axe"
            value={((((v.axis ?? 0) / Math.PI) % 1) + 1) % 1}
            display={`${Math.round((((((v.axis ?? 0) * 180) / Math.PI) % 180) + 180) % 180)}°`}
            onChange={(x) => live({ volume: { ...v, axis: (Math.round(x * 36) / 36) * Math.PI } })}
          />
        )}
        <label className="cp-row">
          <span>Surface</span>
          <span className="seg cp-seg">
            {v.kind !== 'flat' && (
              <button className={!sk ? 'on' : ''} onClick={() => patch({ volume: { ...v, skin: undefined } })}>
                Lisse
              </button>
            )}
            {SKINS.map(([k, name]) => (
              <button key={k} className={sk?.kind === k ? 'on' : ''} onClick={() => patch({ volume: { ...v, skin: { depth: 0.6, density: 0.4, ...sk, kind: k } } })}>
                {name}
              </button>
            ))}
          </span>
        </label>
        {sk && (
          <>
            <Range label="Profondeur" value={sk.depth} onChange={(x) => live({ volume: { ...v, skin: { ...sk, depth: Math.max(0.05, Math.round(x * 100) / 100) } } })} />
            <Range label="Densité" value={sk.density} onChange={(x) => live({ volume: { ...v, skin: { ...sk, density: Math.round(x * 100) / 100 } } })} />
            {sk.kind === 'drape' && (
              <Range
                label="Orientation"
                value={((((sk.angle ?? 0) / Math.PI) % 1) + 1) % 1}
                display={`${Math.round((((((sk.angle ?? 0) * 180) / Math.PI) % 180) + 180) % 180)}°`}
                onChange={(x) => live({ volume: { ...v, skin: { ...sk, angle: (Math.round(x * 36) / 36) * Math.PI } } })}
              />
            )}
          </>
        )}
      </>
    );
  } else if (item.key === 'paint') {
    body = (
      <>
        <Dots label="Couleur" value={l.guide} doc={doc} onPick={(i) => patch({ guide: i })} />
        {l.kind !== 'shape' && (
          <label className="cp-row">
            <span>Proportions libres</span>
            <input type="checkbox" checked={!!l.free} onChange={(e) => patch({ free: e.target.checked || undefined })} />
            <output>{l.free ? 'oui' : 'non'}</output>
          </label>
        )}
      </>
    );
  } else if (item.key === 'molded' || item.locked) {
    const back = 'Annuler le modelage';
    body = (
      <div className="cp-molded">
        <p>
          {l.kind === 'text'
            ? 'Ce texte a été modelé : c’est maintenant une forme. Ses lettres, sa police et sa déformation sont gardées de côté.'
            : l.kind === 'photo'
              ? 'Le bord de cette photo a été modelé.'
              : 'Cette forme a été modelée : son dessin d’origine est gardé de côté.'}
        </p>
        <div className="cp-molded-act">
          {onMold && (
            <button onClick={onMold}>
              <Icon name="mold" /> Modeler encore
            </button>
          )}
          {unmold && (
            <button className="primary" onClick={unmold}>
              {back}
            </button>
          )}
        </div>
      </div>
    );
  } else if (item.key === 'content' && l.text && patchText) body = <TextContent key={l.id} text={l.text} onChange={patchText} />;
  else if (item.key === 'warp' && l.text && patchText) body = <TextLayout text={l.text} onChange={patchText} />;
  else if (item.key === 'text' && l.text && patchText) {
    const t = l.text;
    const variable = fontOf(t.font).files.some((x) => x.weightMax);
    body = (
      <>
        <Range label="Graisse" display={`${weightName(t.weight)}${variable ? '' : '*'}`} value={(t.weight - 100) / 800} onChange={(v) => liveText('weight', { weight: 100 + Math.round(v * 80) * 10 })} />
        <div className="cp-dial" title="Inclinaison : glisser à droite ou à gauche ; dès 8° à droite le texte passe en italique">
          <TiltPad label="Inclinaison" axis="x" size={46} x={leanOf(t) / 30} display="" onChange={(x) => liveText('lean', withLean(Math.round(x * 30)))} />
          <span className="cp-dial-l">Inclinaison</span>
          <output>
            {leanOf(t)}°{t.italic ? ' it.' : ''}
          </output>
        </div>
        {!variable && <p className="cp-note cp-legend">* graisse simulée : cette police n’a qu’une épaisseur</p>}
      </>
    );
  } else if (item.key === 'shape') {
    const gen = genOf(l);
    body = (
      <>
        {gen && (
          <>
            <Range label="Côtés" display={`${gen.sides}`} value={(gen.sides - 3) / 21} onChange={(v) => live({ gen: { ...gen, sides: 3 + Math.round(v * 21) } })} />
            <Range label="Creux (étoile)" value={gen.depth / 0.95} onChange={(v) => live({ gen: { ...gen, depth: Math.round(v * 95) / 100 } })} />
          </>
        )}
        {(gen || l.shape === 'rounded') && (
          <CharteField field="radius">
            <Range
              label="Arrondi"
              value={(l.radius ?? (l.shape === 'rounded' && !gen ? ROUNDED_RADIUS : 0)) / 0.5}
              display={`${Math.round((l.radius ?? (l.shape === 'rounded' && !gen ? ROUNDED_RADIUS : 0)) * 100)}`}
              onChange={(v) => live({ radius: Math.round(v * 50) / 100, ...(gen && !l.gen ? { gen } : {}) })}
            />
          </CharteField>
        )}
        {!bare && (
          <label className="cp-row">
            <span>Proportions libres</span>
            <input type="checkbox" checked={!!l.free} onChange={(e) => patch({ free: e.target.checked || undefined })} />
            <output>{l.free ? 'oui' : 'non'}</output>
          </label>
        )}
      </>
    );
  } else if (item.key === 'material' && l.material)
    body = (
      <>
        {fxRows(l.material, (x, h) => patch({ material: x }, h))}
        {fxOf(l.material.id)?.transparent && <Range label="Opacité" value={l.opacity ?? 1} onChange={(v) => live({ opacity: Math.max(0.05, Math.round(v * 100) / 100) })} />}
      </>
    );
  else if (item.key === 'look' && l.look?.style) {
    const look = l.look;
    const def = lookOf(look.style)!;
    const slots = lookGuides(def, look);
    body = (
      <>
        {def.slots.map((sl, i) => (
          <Dots key={i} label={sl.label} value={slots[i]!} doc={doc} onPick={(g) => patch({ look: { ...look, guides: slots.map((v, j) => (j === i ? g : v)) } })} />
        ))}
        <Range label="Mélange" value={look.mix} onChange={(v) => live({ look: { ...look, mix: Math.round(v * 100) / 100 } })} />
      </>
    );
  } else if (item.key.startsWith('fx:')) {
    const i = Number(item.key.slice(3));
    const x = l.fx?.[i];
    if (x) body = fxRows(x, (y, h) => patch({ fx: l.fx!.map((z, j) => (j === i ? y : z)) }, h));
  }
  // le titre de la section est déjà au-dessus (carte) : pas de rappel à droite ; la Disposition se nomme dans sa pastille
  const head =
    item.key === 'molded' || item.locked
      ? 'Modelé'
      : item.key === 'shape'
        ? 'Paramètres de la forme'
        : item.key === 'text'
          ? 'Style'
          : item.key === 'content'
            ? 'Contenu'
            : item.key === 'warp'
              ? null
              : item.name;
  if (bare) return <div className="cp-attrs ap-attrs">{body}</div>;
  return (
    <section className="cp-attrs">
      {head && (
        <div className="cp-attrs-h">
          <b>{head}</b>
        </div>
      )}
      {body}
    </section>
  );
}
