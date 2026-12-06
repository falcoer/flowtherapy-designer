import { FRAME_TITLES, ANCHOR_FRAMES, fontAllowed, type AnchorFrame, type ElementStore, type Format, type UserPresets } from '@ftd/core';
import { createPortal } from 'react-dom';
import { Fragment, type PointerEvent as RPointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LEAN, paintStroke, previewStampInk, previewStamps, type InkLive, type Target } from './brush';
import { elementList, elementOf, extraStrokes, knobRange, paramsOf, presetOf, startParams, strokeParams, type ElementId, type Params } from './elements';
import { passKind } from './fresh';
import { presetThumb } from './element-thumb';
import { canSpill, inkRings, inWin, spillWindow, type Win } from './spill';
import { steadyPath } from './steady';
import { extentOf, rankGenerators, readGesture, type GestureRead } from '@falcoer/engine-gesture/gesture-match';
import { afterPen, fingerDrawsFor, ignoreTouch, pointerTool } from './finger';
import { allStamps, stampOf, stampSvg, type StampDef } from './stamps';
import { AnimPanel, CoupePanel, Dots } from './coupe';
import { Barrel, useBarrel } from './barrel';
import { onPadThumb, padThumb, wantPadThumbs } from './pad-thumbs';
import { Frise, scrub } from './frise';
import { meshOf, unwarp } from './warp';
import { animRatio, animTime, forPart, generatorOf, withActs, FORM_GENERATORS, SOLID_GENERATORS, GENERATORS, SHAPE_GENERATORS, glyphCut, hasAnim, newAnim, newRig, partLayer, setAnimTime, setAnimTiming, timingOf, totalOf, type Anim, type Generator } from './anim';
import { RigOverlay } from './rig-ui';
import { GuideOverlay } from './guide-ui';
import { SpinRing, ViewRing } from './views-ui';
import { assignViews, characterOf, groupCharacters, KEYS, mirroredViews, loadImage, parseName, readZip, ringViews, turnTo, viewOfName, viewsOf, VIEW_NAMES } from './views';
import { clearBackground, kitZip, silhouetteCut, silhouetteRig, splitSheet } from './charkit';
import { MaterialWizard, WandGlyph } from './material-wizard';
import { EdgeRow } from './edge-palette';
import { MatterRow } from './matter-palette';
import { pruneImported } from './guides-prune';
import { syncRefs } from './palettes';
import { LibraryShelf, RailScroll, refreshAdded, type LibItem } from './library';
import { AddDialog, ADD_TABS, heatLibrary, libraryAim, overPlus, OLD_SECTION, sectionOf, type AddTab } from './library-dialog';
import { draftOfColor, draftOfPalette, draftOfSlot, patchOfBlock, type BlockDraft } from './library-blocks';
import { PrefsPanel, type FingerMode, type Theme } from './prefs';
import { PointGrids } from './anchor-ui';
import { BrushWheel } from './wheel';
import { SHIFT_IDLE, shiftButtonOn, shiftDown, shiftHeld, shiftUp, tiltStep, wheelAction, wheelDevice, zoomFactor } from './shift';
import { ParallaxView } from './parallax';
import { kitFromSvg, nearestOf, SAME_COLOR, type Kit } from './kits';
import { KITS } from './kit-samples';
import { blankBump, bumpHeights, dab, encodeBump, heightUnder, smoothBump } from './bump';
import { currentPx, growPatch, localToPx, MOLD_UNIT, moldPatch, pristinePx, refit, unitPx, unmoldPatch } from './mold';
import { lassoed, pickStep, spreadPatch } from './pick';
import { ensureFont, fontFamily, fontUses, loadFonts, onFontReady, swashPoint, swashWidth, TEXT_PRESETS, textCut, textEm, textEpoch, type Mold, type Swash, type TextPreset, type TextStyle } from './text';
import { type SwashTool } from './textbar';
import { ColorDialog, swatch } from './color-dialog';
import { GradientOverlay } from './gradient-ui';
import { fillEpoch, fillImage, onImageFill } from './gradient';
import { isClosed, recognize } from './shapes';
import { blankDoc } from './blank';
import { NewPublicationDialog } from './pub-new';
import { addPage, copyPage, packDoc, pageDoc, pubIndex, removePage, switchPage, unpackDoc, type PubViews } from './pubs';
import { download, exportSize, fileName, pdfOf, pngOf, renderDoc, renderLayers } from './export';
import { canMp4, renderGif, renderMp4 } from './video';
import { PostizPlanActions, usePostizAccounts } from './postiz-ui';
import { listObjets, mergeGuides, newObjetId, objetLayers, packObjet, readObjet, reguide, saveObjet, unpackObjet, type ObjetEntry } from './objets';
import { ActivityMark, ActivityMenu, UserButton, UserMenu } from './activity';
import { CatalogPanel } from './catalog-ui';
import { campaignPatch, fieldSource, shownStale, withShown } from './fields';
import { FieldsCtx, type FieldsEnv } from './fields-ui';
import { createTeam, switchTeam, fetchActivity, fetchCatalog, fetchElements, fetchGabarits, fetchMyPresets, saveMyPresets, type ActivityEvent, copyAtelier, createCampaign, retitleAtelier, fetchMe, fetchProfile, listAteliers, listCampaigns, palettesOf, updateCampaign, deleteCampaign, saveProfile, voteAtelier, type Campaign, type CampaignInput, type Operation, newAtelierId, proposeAtelier, readAtelier, removeAtelier, reviewAtelier, saveAtelier, serverOnline, addOrientedToLibrary, postizSync, type PlanItem, thumbUrl, type ActivityProfile, type AtelierMeta, type Me, type Palette } from './server';
import { brandCharte, charteStack, docMode, freezeDoc, linkRoles, staleLinks, syncDoc, unfreezeDoc } from './charte';
import { detachField, dropOnField, FIELD_NAMES, hasField, liftField, revertOnField, usedTokens, type UiField } from './charte-fields';
import { FAM_KEY, FAMILIES, PaletteBar, readKey, writeKey, type Family } from './palette-bar';
import { CharteCtx, CharteDrawer, LEVEL_OF, type CharteApi, type FieldAct } from './charte-ui';
import { KIND_NAMES, resolveCharte, type Charte, type CharteLevel, type TokenKind } from '@ftd/core';
import { migrate } from './migrate';
import { channelsOf, motionOf, setCatalog, contactsOf, CONTACT_KINDS, docForTarget, operationsOf, paletteFor, paletteGuides, recolor, borderDefaults, roleIndex, ROLE_SHORT, defaultLabel, targetKey, targetLabel } from './targets';
import { Knob } from './knob';
import { FocusRing } from './focus-ring';
import { MediaIcon, PublicationsPanel, VariantBar, VariantPick } from './targets-ui';
import { CampaignDialog } from './campaigns-ui';
import { NewCompositionDialog } from './compositions-ui';
import { CompositionMenu, TopCrumbs } from './compositions-menu';
import { CaptionTools } from './caption-tools';
import { CampaignPage, CampaignPicker, CampaignsHome, StageButton, StageTrack, campaignCaption, stageOf, type SpaceTab } from './campaigns-space';
import { campaignFields, draftFromOperation, fillFields, filledCaption, planCaption, planText } from './plan';
import { MessagesDialog } from './messages-ui';
import { FeedButton, FeedDialog, overdueOf, unreadCount } from './feed-ui';
import { anchorPointOf, anchorsOf, objectGrips, ungrip, compact, setAnchorExtras, cssGradient, DEFAULT_DENSITY, shapeOf, DEFAULT_SHAPE, type GradShape, imageTones, type ImageGuide, DENSITY_STEPS, edgeLines, genPath, marginOf, pinLine, setAnchorDensity, setAnchorFrames, setGuideFrame, hasZone, zoneOf, docMargins, hasMargins, type Pin, type AnchorExtras, type Target as PubTarget, type PaletteMatter, type PaletteEdge } from './model';
import { docAtTarget } from './doc-views';
import { isSilhouette, SHAPE_FAMILIES, silhouettePieces, silhouetteRatio, silhouetteRings } from './silhouettes';
import { Icon } from './icons';
import { BRUSH_TIPS, TIP_NAMES, isComposite, tipHoverSvg, type BrushTip } from './tips';
import {
  anchorFor,
  FORMATS,
  formatOf,
  guideColor,
  layerBox,
  shapePath,
  simplify,
  uid,
  type Doc,
  type Guide,
  type Lamp,
  type SceneLook,
  type Layer,
  type Volume,
  type Pt,
  type BorderStyle,
  type GlowStyle,
  type BrushKind,
  type ShapeKind,
  type Stroke,
} from './model';
import { type Ring, contours, geomArea, insideRings, intersect, nearRings, ringsDistance, ringsOfGeom, ringsToPath, simplifyRing, splitByCut, subtract } from '@falcoer/shape-kit/cut';
import { applySceneLook, lookOn } from './scene-look';
import { applyPixelFx, DRAW_FX, FX, FX_GROUPS, fxGuides, fxOf, isMaterial, MATERIALS, newFx, type Fx, type FxGroup, type FxId } from './fx';
import { applyLook, lookGuides, lookOf, LOOKS, type LookId, type LookSettings } from './looks';
import { analyse, analysisSize, EdgeGrid, edgeMap, type EdgeMap, type EdgeMode } from './edges';
import { FanButton } from './fan';
import { anchorKind, loadMarkColors, marksOfFrame, markColor, pinKind, saveMarkColors, setMarkColors, type MarkKind } from './marks';
import { MarkLegend } from './marks-ui';
import { noteRender, RenderStats, setStatsPref, statsPref } from './render-stats';
import type { MultiPolygon } from 'polygon-clipping';
import { advance, burntAlpha, burntShare, CONSUME_SIZE, fan, guardDisc, guardMask, holdMask, ignite, makeField, paintPreview, sweep, type ConsumeField, type Press } from './consume';
import { peopleMask, peopleReady, preparePeople } from './people';
import { segmentSubject, setSubjectImage, SUBJECT_SIZE, subjectGeom } from './subject';
import {
  borderOut,
  drawLampTint,
  lampOf,
  levelOf,
  renderOrder,
  cutOf,
  holdPins,
  linkShapes,
  imageFor,
  localBounds,
  layerMatrix,
  localToPage,
  pageBounds,
  pageToLocal,
  surfaceWarp,
  restCut,
  pinsOf,
  drawChecker,
  drawLayers,
  forgetPaint,
  holdPaint,
  prunePaints,
  localRings,
  maskPath2D,
  maskRings,
  invertOf,
  invertMates,
  clippersOf,
  clipMaskOf,
  clippedOrder,
  insideClippers,
  plateCarrier,
  plateFor,
  paintTarget,
  setLitScene,
  setDraft,
  tracePath,
} from './scene';
import { ramifyHit } from './ramify';
import { LayoutDrawer, LayoutIcon, applyGabarit, assignSlot, drawZones, itemsOf, layoutOf, seatNew, slotChoices, withLayoutRef, zoneAt } from './gabarits-ui';
import { SEED_GABARITS, SINGLE_ROLES, gabaritsFor, guessRoles, ROLE_NAMES, type Gabarit, type GabaritParams, type ZoneRole } from '@ftd/core';

/** Taille d'un choix dans le barillet du pad Objet. */
const PAD_ITEM = 44;
/** Éléments qu'un tampon peut imprimer. */
const STAMPABLE: ElementId[] = ['acrylic', 'aquarelle'];
type Tool = 'cut' | 'paint' | 'mold' | 'stamp' | 'filter' | 'transform' | 'material' | 'coat' | 'edge' | 'move';
/** Les cinq sections du mode Modifier l'objet, dans l'ordre de la barre. */
type EditTool = 'filter' | 'transform' | 'material' | 'coat' | 'edge';
const EDIT_SECTIONS: Array<[EditTool, string, string]> = [
  ['filter', 'Filtres', 'filter'],
  ['transform', 'Transfo.', 'fx'],
  ['material', 'Matière', 'material'],
  ['coat', 'Revêtement', 'coat'],
  ['edge', 'Bords', 'frame'],
];
const isEdit = (t: Tool): t is EditTool => EDIT_SECTIONS.some(([k]) => k === t);
type Bubble = 'activity' | 'catalog' | 'user' | 'prefs' | 'add' | 'layers' | 'palette' | 'light' | 'format' | 'projects' | 'composition' | 'export' | 'doc-reset' | 'doc-copy' | null;
type View = { zoom: number; rot: number; px: number; py: number };

const STORE = 'ftd-atelier-doc-v2';
/** Composition dont la copie locale (entière) porte des retouches pas encore enregistrées sur le serveur. */
const PENDING = 'ftd-atelier-pending';
const setPending = (id: string | null) => {
  try {
    if (id) localStorage.setItem(PENDING, id);
    else localStorage.removeItem(PENDING);
  } catch {
    /* stockage indisponible */
  }
};
const pendingId = () => {
  try {
    return localStorage.getItem(PENDING);
  } catch {
    return null;
  }
};

const TOP = 52;
/** Rayon d'attraction des ancrages, en pixels écran. */
const MAGNET = 30;
/** Générateurs qui déclarent une signature de geste : ceux qu'un tracé reconnu peut proposer. */
/** Réglages d'une couche qui ne changent que sa place (ou rien à l'écran) : ils ne passent pas en aperçu rapide. */
const MOVE_KEYS = new Set(['dx', 'dy', 'anchor', 'pins', 'name', 'visible', 'locked', 'strokes']);
const GESTURE_GENS = [...GENERATORS, ...Object.values(SHAPE_GENERATORS)].filter((g) => g.gesture && g.fromGesture);

/**
 * Bords tenus d'un objet : la ligne de page ou de marge à laquelle il se tient
 * est rappelée en fin trait sur toute la page, et le bord de l'objet qui la
 * touche est souligné en gros, dans la couleur de cette ligne.
 */
function drawHeldEdges(ctx: CanvasRenderingContext2D, l: Layer, pins: NonNullable<Layer['pins']>, f: Format, px: number) {
  const bb = pageBounds(l, f);
  const lines = edgeLines(f);
  ctx.save();
  ctx.lineCap = 'round';
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    const p = pins[side];
    if (!p) continue;
    const c = markColor(pinKind(p, !!lines.margin, !!lines.zone));
    const at = pinLine(f, side, p);
    const v = side === 'left' || side === 'right';
    const seg = (a: number, b: number) => {
      ctx.beginPath();
      if (v) {
        ctx.moveTo(at, a);
        ctx.lineTo(at, b);
      } else {
        ctx.moveTo(a, at);
        ctx.lineTo(b, at);
      }
      ctx.stroke();
    };
    // la ligne tenue, d'un bout à l'autre de la page
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5 * px;
    seg(0, v ? f.height : f.width);
    // le bord de l'objet qui s'y tient
    ctx.globalAlpha = 1;
    const [a, b] = v ? [bb.y0, bb.y1] : [bb.x0, bb.x1];
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 8 * px;
    seg(a, b);
    ctx.strokeStyle = c;
    ctx.lineWidth = 5 * px;
    seg(a, b);
  }
  ctx.restore();
}
/** Rayon d'aimantation des ciseaux sur les contours détectés, en pixels écran. */
const EDGE_RADIUS = 14;
export const BORDER_TYPES: Array<[BorderStyle | null, string, string]> = [
  [null, 'Aucun', 'pas de bord'],
  ['round', 'Arrondi', 'suit la découpe'],
  ['straight', 'Droit', 'à facettes'],
  ['torn', 'Déchiré', 'papier arraché'],
  ['stamp', 'Timbre', 'bord dentelé perforé'],
  ['burst', 'Explosion', 'pointes irrégulières'],
  ['double', 'Double', 'deux couleurs'],
];
/** Pinceaux qui acceptent une forme de brosse. */
const tipOn = (k: BrushKind) => k === 'aquarelle' || k === 'acrylic' || k === 'roller';
/** Pinceaux qui suivent l'inclinaison (la ramure et la brûlure poussent d'elles-mêmes). */
const leanOn = (k: BrushKind) => k !== 'branch' && k !== 'burn';
/** Les trois façons de modeler une forme. */
const MOLD_MODES = [
  { key: 'mold', label: 'Modeler', hint: 'de l’intérieur on tire le contour, de l’extérieur on le repousse', icon: <Icon name="mold" /> },
  {
    key: 'orn',
    label: 'Plume',
    hint: 'un trait fin, plein et délié, ajouté au contour',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20c1-5 3-9 8-13l5 5c-4 5-8 7-13 8z" />
        <path d="M4 20l6-6" />
        <circle cx="11.5" cy="12.5" r="1.3" />
      </svg>
    ),
  },
  {
    key: 'relief',
    label: 'Relief',
    hint: 'sculpter la surface, bosses et creux éclairés par la lampe',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 18h20" />
        <path d="M3 18c3 0 4-8 9-8s6 8 9 8" />
        <path d="M9 12.5c1-1 2-1.4 3-1.4" opacity="0.6" />
      </svg>
    ),
  },
];
type TipKind = 'round' | 'flat' | 'triangle';
/** Pointe du mode de modelage en cours, et son angle à l'écran : chaque mode garde la sienne (Plume : plate, bec à 45°). */
const moldTip = (s: SwashTool): { tip: TipKind; rot: number } =>
  s.mode === 'orn' ? { tip: s.ornTip ?? 'flat', rot: s.ornRot ?? -Math.PI / 4 } : s.mode === 'relief' ? { tip: s.reliefTip ?? 'round', rot: s.reliefRot ?? 0 } : { tip: s.tip ?? 'round', rot: s.rot ?? 0 };
const withMoldTip = (s: SwashTool, t: { tip?: TipKind; rot?: number }): SwashTool => {
  const [tk, rk] = s.mode === 'orn' ? (['ornTip', 'ornRot'] as const) : s.mode === 'relief' ? (['reliefTip', 'reliefRot'] as const) : (['tip', 'rot'] as const);
  return { ...s, ...(t.tip ? { [tk]: t.tip } : {}), ...(t.rot !== undefined ? { [rk]: t.rot } : {}) };
};
/** Relief : bosser, creuser, niveler. */
const SCULPT_MODES = [
  {
    key: 'raise',
    label: 'Bosser',
    hint: 'la pointe soulève la surface',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 16c4 0 5-7 9-7s5 7 9 7" />
        <path d="M12 20v-6m-2.5 2.5L12 14l2.5 2.5" />
      </svg>
    ),
  },
  {
    key: 'dig',
    label: 'Creuser',
    hint: 'la pointe enfonce la surface',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9c4 0 5 7 9 7s5-7 9-7" />
        <path d="M12 4v6m-2.5-2.5L12 10l2.5-2.5" />
      </svg>
    ),
  },
  {
    key: 'level',
    label: 'Niveler',
    hint: 'aplanit bosses et creux à la hauteur où le geste commence',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 13h4c1 0 1.5-3 3-3h4c1.5 0 2 6 3.5 6S19 13 21 13" strokeDasharray="2 2" opacity="0.6" />
        <path d="M3 13h18" />
        <path d="M12 4v5m-2.5-2.5L12 9l2.5-2.5M12 20v-3.5" />
      </svg>
    ),
  },
] as const;
export const GLOW_TYPES: Array<[GlowStyle | null, string, string]> = [
  [null, 'Aucune', 'pas de lueur'],
  ['neon', 'Néon', 'tube lumineux'],
  ['laser', 'Laser', 'faisceaux droits, impact'],
  ['electric', 'Électricité', 'éclairs et branches'],
  ['particles', 'Particules', 'poussière lumineuse'],
  ['smoke', 'Fumée', 'volutes douces'],
  ['halo', 'Halo lumineux', 'lueur large et diffuse'],
  ['aura', 'Énergie', 'aura de flammes'],
  ['fire', 'Flammes', 'langues de feu qui montent'],
  ['bolt', 'Foudre', 'arcs brisés le long du bord'],
  ['frost', 'Givre', 'cristaux qui poussent du bord'],
  ['sparks', 'Étincelles', 'gerbes qui partent du bord'],
  ['dust', 'Poussière', 'grains qui s’en échappent'],
  ['glitter', 'Paillettes', 'éclats qui brillent autour'],
  ['drops', 'Gouttes', 'embruns sur le bord'],
  ['veins', 'Ramures', 'veines qui partent du bord'],
  ['fur', 'Poils', 'fourrure le long du bord'],
];
export { swatch };
const EDGE_MODES: Array<[EdgeMode, string, string]> = [
  ['contrast', 'Contraste', 'bords de lumière'],
  ['color', 'Couleur', 'bords de teinte'],
  ['both', 'Les deux', 'lumière et teinte'],
];

const LINK_FX_MS = 900;

function load(): Doc {
  try {
    const s = localStorage.getItem(STORE);
    if (s) return migrate(JSON.parse(s) as Doc);
  } catch {
    /* stockage indisponible */
  }
  return blankDoc();
}


export function App() {
  const [doc, setDoc] = useState<Doc>(load);
  const docRef = useRef(doc);
  docRef.current = doc;
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const [, force] = useState(0);
  const redraw = useCallback(() => force((n) => n + 1), []);
  /*
   * Aperçu rapide (scene.setDraft) : un objet réglé ou tourné doigt posé (potard, anneau, poignée) se dessine simplement,
   * sans ombre ni détails ; le rendu complet revient au lâcher, ou après un instant sans changement même doigt posé.
   */
  const pointersDown = useRef(0);
  const draftIds = useRef<Set<string>>(new Set());
  const draftTimer = useRef(0);
  const settleDraft = useCallback(() => {
    clearTimeout(draftTimer.current);
    if (!draftIds.current.size) return;
    draftIds.current = new Set();
    setDraft([]);
    redraw();
  }, [redraw]);
  useEffect(() => {
    const down = () => void pointersDown.current++;
    const up = () => {
      pointersDown.current = Math.max(0, pointersDown.current - 1);
      if (!pointersDown.current) settleDraft();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [settleDraft]);
  // une image de revêtement prête : la page la montre à la place de sa teinte moyenne
  useEffect(
    () =>
      onImageFill(() => {
        redraw();
        // la teinte moyenne d'un revêtement, connue une fois son image chargée, est gardée avec lui (hors historique)
        setDoc((d) => (d.guides.some((g) => g.type === 'image' && !g.tone && imageTones.has(g.src)) ? { ...d, guides: d.guides.map((g) => (g.type === 'image' && !g.tone && imageTones.has(g.src) ? { ...g, tone: imageTones.get(g.src) } : g)) } : d));
      }),
    [redraw],
  );
  // la peinture en cache des couches retirées est lâchée (mémoire des canevas, limitée sur iPad)
  const layerIds = doc.layers.map((l) => l.id).join(' ');
  useEffect(() => prunePaints(layerIds.split(' ')), [layerIds]);
  // polices : la liste d'abord, puis les fichiers des polices utilisées par les textes
  useEffect(() => onFontReady(redraw), [redraw]);
  const usedFonts = doc.layers
    .map((l) => l.text?.font ?? l.anim?.font)
    .filter(Boolean)
    .join(',');
  useEffect(() => {
    void loadFonts().then(() =>
      usedFonts
        .split(',')
        .filter(Boolean)
        .forEach((id) => void ensureFont(id)),
    );
  }, [usedFonts]);

  /** Modifie le document en gardant l'historique (annuler / rétablir). */
  /** Une modification de l'utilisateur a eu lieu : les couleurs importées devenues inutiles pourront partir. */
  const pruneDue = useRef(false);
  const update = useCallback((fn: (d: Doc) => Doc) => {
    pruneDue.current = true;
    past.current.push(JSON.stringify(packDoc(docRef.current), compact));
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    setDoc((d) => fn(structuredClone(d)));
  }, []);
  /** Réglage en direct d'une couleur : la peinture posée attend la fin du geste pour se refaire. */
  const liveT = useRef(0);
  const livePaint = (live: boolean) => {
    clearTimeout(liveT.current);
    holdPaint(true);
    // pendant le geste : on attend qu'il se calme ; au choix fini, la boîte répond d'abord, la page suit
    liveT.current = window.setTimeout(
      () => {
        holdPaint(false);
        setDoc((d) => ({ ...d }));
      },
      live ? 350 : 40,
    );
  };
  const undo = useCallback(() => {
    const s = past.current.pop();
    if (!s) return;
    future.current.push(JSON.stringify(packDoc(docRef.current), compact));
    forgetPaint();
    setDoc(unpackDoc(JSON.parse(s)));
    setToast('Annulé');
  }, []);
  const redo = useCallback(() => {
    const s = future.current.pop();
    if (!s) return;
    past.current.push(JSON.stringify(packDoc(docRef.current), compact));
    forgetPaint();
    setDoc(unpackDoc(JSON.parse(s)));
    setToast('Rétabli');
  }, []);

  // copie locale : elle ne sert de référence au rechargement que si elle a pu être écrite en entier
  const localOk = useRef(true);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(packDoc(doc), compact));
      localOk.current = true;
    } catch {
      /* photo trop lourde pour le stockage local : on garde en mémoire */
      localOk.current = false;
    }
  }, [doc]);
  /** Document montré au démarrage (copie locale) : tant qu'on n'y a pas touché, le serveur peut le remplacer. */
  const startDoc = useRef(doc);

  // --- compositions du groupe, enregistrées sur le serveur ---
  const [online, setOnline] = useState<boolean | null>(null);
  const [project, setProjectState] = useState<{ id: string; title: string } | null>(() => {
    try {
      return JSON.parse(localStorage.getItem('ftd-atelier-project') ?? 'null');
    } catch {
      return null;
    }
  });
  const setProject = (p: { id: string; title: string } | null) => {
    setProjectState(p);
    try {
      localStorage.setItem('ftd-atelier-project', JSON.stringify(p));
    } catch {
      /* préférence non retenue */
    }
  };
  const [saving, setSaving] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [projects, setProjects] = useState<AtelierMeta[]>([]);
  useEffect(() => {
    void serverOnline().then(setOnline);
  }, []);
  // qui est connecté, et son rôle dans l'équipe active (proposer, valider)
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (online) fetchMe().then(setMe, () => setMe(null));
  }, [online]);
  // catalogue du site : formats et types de diffusion (ceux d'origine hors ligne)
  const [, setCatalogTick] = useState(0);
  useEffect(() => {
    if (online)
      fetchCatalog().then(
        (c) => (setCatalog(c), setCatalogTick((n) => n + 1)),
        () => {},
      );
  }, [online]);
  // gabarits de mise en page : en base (ceux de départ hors ligne)
  const [gabarits, setGabarits] = useState<Gabarit[]>(SEED_GABARITS);
  useEffect(() => {
    if (online) fetchGabarits().then((g) => g.length && setGabarits(g), () => {});
  }, [online]);
  // fiches des éléments : celles d'origine, plus les copies des gérants (Configuration globale › Éléments)
  const [elStore, setElStore] = useState<ElementStore | null>(null);
  useEffect(() => {
    if (online) fetchElements().then(setElStore, () => {});
  }, [online]);
  const elements = useMemo(() => elementList(elStore), [elStore]);
  // Mes réglages : les jeux de paramètres que chacun garde pour ses éléments
  const [myPresets, setMyPresets] = useState<UserPresets>({});
  useEffect(() => {
    if (online) fetchMyPresets().then(setMyPresets, () => {});
  }, [online, me?.email]);
  const putMyPresets = (next: UserPresets) => {
    setMyPresets(next);
    saveMyPresets(next).then(
      (r) => setMyPresets(r.presets),
      (e: Error) => setToast(`Mes réglages ne sont pas enregistrés : ${e.message}`),
    );
  };
  // fiche de l'activité : canaux, palettes (pour partir d'un canal)
  const [activity, setActivity] = useState<ActivityProfile | null>(null);
  const loadActivity = () => {
    if (me?.team) fetchProfile(me.team.id).then(setActivity, () => setActivity(null));
    else setActivity(null);
  };
  useEffect(loadActivity, [me?.team?.id]);
  // campagnes de l'activité, et celle que l'on suit (retenue par activité dans ce navigateur)
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  // charte en cascade (marque › campagne › document) : les trois niveaux du document affiché, résolus
  const charteLevels = useMemo(() => charteStack(doc, activity, campaigns), [activity, campaigns, doc.campaign, doc.charte]);
  const charteRes = useMemo(() => resolveCharte(charteLevels), [charteLevels]);
  const charteMode = docMode(doc, activity);
  // les champs liés suivent leurs jetons (une retouche sur le document est marquée et ne suit plus), sauf document gelé ;
  // un document sans lien (tous ceux d'avant la charte) revient tel quel
  useEffect(() => {
    setDoc((d) => syncDoc(d, charteRes, { mode: charteMode }));
  }, [charteRes, charteMode, doc]);
  const campaignKey = `ftd-campagne-${me?.team?.id ?? ''}`;
  const [campaign, setCampaignRaw] = useState('');
  // les cinq dernières campagnes ouvertes, proposées sous la campagne du fil d'Ariane
  const recentKey = `ftd-campagnes-recentes-${me?.team?.id ?? ''}`;
  const readRecent = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  const [recentCampaigns, setRecentCampaigns] = useState<string[]>([]);
  useEffect(() => setRecentCampaigns(readRecent()), [recentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const setCampaign = (id: string) => {
    setCampaignRaw(id);
    try {
      localStorage.setItem(campaignKey, id);
    } catch {
      /* stockage indisponible */
    }
    if (!id) return;
    const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 5);
    setRecentCampaigns(next);
    try {
      localStorage.setItem(recentKey, JSON.stringify(next));
    } catch {
      /* stockage indisponible : la liste vaut pour cette visite */
    }
  };
  const loadCampaigns = () => {
    if (online && me?.team) listCampaigns().then(setCampaigns, () => setCampaigns([]));
  };
  useEffect(() => {
    loadCampaigns();
    try {
      setCampaignRaw(localStorage.getItem(campaignKey) ?? '');
    } catch {
      setCampaignRaw('');
    }
  }, [online, me?.team?.id]);
  // fil de l'activité : relu chaque minute ; la dernière visite est retenue par activité dans ce navigateur
  const [feed, setFeed] = useState<ActivityEvent[] | null>(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const feedKey = `ftd-fil-${me?.team?.id ?? ''}`;
  const readSeen = () => {
    try {
      return localStorage.getItem(feedKey) ?? '';
    } catch {
      return '';
    }
  };
  const [feedSeen, setFeedSeen] = useState('');
  useEffect(() => {
    setFeedSeen(readSeen());
    if (!online || !me?.team) return setFeed(null);
    const load = () => void fetchActivity().then(setFeed, () => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, me?.team?.id]);
  const openFeed = () => {
    setFeedOpen(true);
    void fetchActivity().then(setFeed, () => {});
    try {
      localStorage.setItem(feedKey, new Date().toISOString());
    } catch {
      /* stockage indisponible */
    }
  };
  const closeFeed = () => {
    setFeedOpen(false);
    setFeedSeen(readSeen());
  };
  const refreshProjects = () => void listAteliers().then(setProjects, () => {});
  // la liste des compositions sert dès l'ouverture : pastille d'état, retour vers la campagne
  useEffect(() => {
    if (online) refreshProjects();
  }, [online, me?.team?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Petite image de la composition pour la liste. */
  const makeThumb = (d: Doc) => {
    const ff = formatOf(d.formatId);
    const k = 360 / Math.max(ff.width, ff.height);
    const c = document.createElement('canvas');
    c.width = Math.round(ff.width * k);
    c.height = Math.round(ff.height * k);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawLayers(ctx, d, ff, { scale: k, onImage: () => {} });
    drawLampTint(ctx, d, ff);
    applySceneLook(c, d, ff);
    return c.toDataURL('image/png');
  };
  /** Une vignette par publication : le document tel qu'il s'affiche sur chacune (format, marges, couleurs).
   *  Une à une, en rendant la main entre deux : l'atelier reste fluide pendant l'enregistrement. */
  const makeThumbs = async (d: Doc) => {
    if (!d.targets?.length) return undefined;
    const out: string[] = [];
    for (let i = 0; i < d.targets.length; i++) {
      await new Promise((ok) => setTimeout(ok, 0));
      // les ancrages se résolvent avec les marges de cette publication
      const x = pageDoc(d, i, views);
      setAnchorFrames(x);
      try {
        out.push(makeThumb(x));
      } finally {
        setAnchorFrames(docRef.current);
      }
    }
    return out;
  };
  const saveNow = async (p = project, d = docRef.current) => {
    if (!p || !online) return;
    setSaving('saving');
    try {
      const thumb = makeThumb(d);
      const thumbs = await makeThumbs(d);
      const meta = await saveAtelier(p.id, p.title, packDoc(d), thumb, thumbs);
      // le menu de la composition montre aussitôt ce qui vient d'être enregistré, sans rien redemander au serveur
      setSavedThumbs({ id: p.id, urls: thumbs ?? [thumb] });
      setProjects((l) => l.map((x) => (x.id === meta.id ? { ...x, ...meta } : x)));
      setSaving(docRef.current === d ? 'saved' : 'dirty');
      if (docRef.current === d) setPending(null);
      return true;
    } catch (err) {
      setSaving('error');
      setToast(`Enregistrement impossible : ${(err as Error).message}`);
      return false;
    }
  };
  // enregistrement automatique, quelques secondes après la dernière retouche
  const firstDoc = useRef(true);
  // ce qui a déjà été vu : l'arrivée de la réponse du serveur (en ligne) n'est pas une retouche
  const seen = useRef({ doc, title: project?.title });
  const unsaved = useRef(false);
  useEffect(() => {
    // au chargement, ou juste après avoir ouvert une composition : rien de neuf à enregistrer
    if (firstDoc.current) {
      firstDoc.current = false;
      seen.current = { doc, title: project?.title };
      unsaved.current = false;
      return;
    }
    if (seen.current.doc !== doc || seen.current.title !== project?.title) {
      seen.current = { doc, title: project?.title };
      unsaved.current = true;
    }
    if (!online || !project || !unsaved.current) return;
    setSaving('dirty');
    // la copie locale tient les retouches : au rechargement, elle passera avant celle du serveur
    setPending(localOk.current ? project.id : null);
    const t = setTimeout(() => {
      unsaved.current = false;
      void saveNow();
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, online, project?.id, project?.title]);
  const openProject = async (m: AtelierMeta) => {
    try {
      const r = await readAtelier(m.id);
      forgetPaint();
      past.current = [];
      future.current = [];
      firstDoc.current = true;
      setSavedThumbs(null);
      setDoc(migrate(r.doc));
      setPending(null);
      setSelected(null);
      setProject({ id: m.id, title: r.title });
      setSaving('saved');
      setBubble(null);
      // une composition ouverte (depuis la campagne, un modèle, une copie, le fil) se montre aussitôt
      setSpace(null);
      setToast(`« ${r.title} » ouverte`);
      return true;
    } catch (err) {
      setToast(`Ouverture impossible : ${(err as Error).message}`);
      return false;
    }
  };
  // lien reçu par e-mail : ?equipe=…&composition=… ouvre la composition (le serveur a déjà choisi l'équipe)
  useEffect(() => {
    if (!online) return;
    const url = new URL(location.href);
    const id = url.searchParams.get('composition');
    if (url.searchParams.has('equipe') || id) {
      url.searchParams.delete('equipe');
      url.searchParams.delete('composition');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    if (id) void openProject({ id, title: '', updated: '' });
    else if (project) void resync(project);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  /**
   * Au rechargement, la composition ouverte est relue sur le serveur : la copie locale peut être
   * ancienne (trop lourde pour le stockage du navigateur, ou retouchée depuis un autre appareil),
   * et la montrer ferait enregistrer cette vieille version par-dessus la bonne à la première retouche.
   * Seule exception : des retouches pas encore enregistrées, dont la copie locale est entière.
   */
  const resync = async (p: { id: string; title: string }) => {
    if (pendingId() === p.id) return void saveNow(p, docRef.current);
    try {
      const r = await readAtelier(p.id);
      // déjà retouchée (ou une autre composition ouverte) pendant la lecture : on ne remplace rien
      if (docRef.current !== startDoc.current) return;
      forgetPaint();
      past.current = [];
      future.current = [];
      firstDoc.current = true;
      setDoc(migrate(r.doc));
      setProject({ id: p.id, title: r.title || p.title });
      setSaving('saved');
    } catch {
      /* composition introuvable (supprimée, autre équipe) : la copie locale reste affichée */
    }
  };
  /** Propose la composition aux responsables, ou (responsable) la valide / demande une retouche. */
  const sendReview = async (action: 'propose' | 'approve' | 'changes') => {
    if (!project) return;
    try {
      await saveNow();
      if (action === 'propose') {
        const r = await proposeAtelier(project.id);
        setToast(r.mailed ? `Proposée : ${r.notified > 1 ? `${r.notified} responsables prévenus` : 'responsable prévenu'} par e-mail` : 'Proposée aux responsables');
      } else {
        const r = await reviewAtelier(project.id, action === 'approve');
        setToast(`${action === 'approve' ? 'Validée' : 'Retouche demandée'}${r.mailed ? ' : auteur prévenu par e-mail' : ''}`);
      }
      refreshProjects();
    } catch (err) {
      setToast(`Impossible : ${(err as Error).message}`);
    }
  };
  const newProject = async (title: string, fromCurrent: boolean, op?: Operation) => {
    const p = { id: newAtelierId(title), title };
    const base = fromCurrent ? docRef.current : op ? operationDoc(op) : { ...blankDoc(), formatId: docRef.current.formatId, frame: docRef.current.frame, guides: docRef.current.guides };
    // un nouveau document contribue à la campagne suivie
    const d = campaign && !base.campaign ? { ...base, campaign } : base;
    if (fromCurrent && d !== base) setDoc(d);
    if (!fromCurrent) {
      forgetPaint();
      past.current = [];
      future.current = [];
      setDoc(d);
      setSelected(null);
    }
    setProject(p);
    setSpace(null);
    await saveNow(p, d);
    refreshProjects();
  };
  /** Page vierge pour une occasion : ses cibles, la première affichée avec son format, sa marge et sa variante. */
  const operationDoc = (op: Operation): Doc => {
    const t = op.targets[0]!;
    const pal = paletteFor(t, activity);
    const base: Doc = { ...blankDoc(), frame: docRef.current.frame, guides: pal ? paletteGuides(pal) : docRef.current.guides };
    const d: Doc = { ...docForTarget(base, t, activity), formatId: t.format, targets: op.targets.map((x) => ({ ...x })), target: 0, operation: op.id };
    // couleurs de la variante liées à la charte : l'affiche suit la marque (et la campagne) sans rien ouvrir
    const camp = campaign && !d.campaign ? { ...d, campaign } : d;
    return { ...d, guides: linkRoles(d.guides, resolveCharte(charteStack(camp, activity, campaigns)), docMode(d, activity)) };
  };
  /** Affiche une cible : format (les objets gardent leurs accroches), marge du média, couleurs de la variante. */
  /** Ce que deviennent les objets d'une publication à l'autre (format, marges, variante ; recalage d'une copie). */
  const views: PubViews = {
    look: (d, i) => ({ ...docForTarget(d, d.targets![i]!, activity), formatId: d.targets![i]!.format, target: i }),
    at: (d, i) => docAtTarget(d, i, activity),
  };
  /** Affiche une publication : chacune a ses propres objets, celle qu'on quitte range les siens. */
  const showTarget = (i: number) => {
    if (i !== pubIndex(docRef.current)) setSelected(null);
    setDoc((d) => switchPage(d, i, views));
  };
  /** Édite la publication affichée (réseau, format, résolution, variante, marges) : le document suit, la publication garde ses réglages. */
  const applyPublication = (t: PubTarget) => {
    // les couleurs ne changent que si la variante change : une marge ou une résolution garde les couleurs retouchées
    const samePalette = paletteFor(currentPub, activity)?.id === paletteFor(t, activity)?.id;
    setDoc((d) => {
      const next = { ...docForTarget(d, t, activity), ...(samePalette ? { guides: d.guides } : {}) };
      setAnchorFrames(d);
      const links = linkShapes(d, formatOf(d.formatId));
      setAnchorFrames(next);
      const held = d.formatId === t.format ? holdPins(next, formatOf(t.format), links) : holdPins({ ...next, formatId: t.format }, formatOf(t.format), links);
      const cur = d.targets?.length ? (d.target ?? 0) : 0;
      // le gabarit de la publication reste le sien (réglages, variante ou format changés)
      const lay = t.layout ?? layoutOf(d);
      const t2 = lay ? { ...t, layout: lay } : { ...t };
      const targets = d.targets?.length ? d.targets.map((x, j) => (j === cur ? t2 : x)) : [t2];
      const out = { ...held, targets, target: cur };
      // nouveau format sous un gabarit : les objets reprennent leur place (même gabarit si la famille ne change pas, sinon le premier de la nouvelle)
      if (!lay || d.formatId === t.format) return out;
      const nf = formatOf(t.format);
      const fam = gabaritsFor(gabarits, nf);
      const g = fam.find((x) => x.id === lay.id) ?? fam[0];
      return g ? applyGabarit(out, g, g.id === lay.id ? lay.p : undefined, nf, reperes.frame) : withLayoutRef(out, undefined);
    });
  };
  /** Titre de la publication affichée (vide : réseau · format). */
  const renamePublication = (name: string) =>
    setDoc((d) => {
      const cur = d.targets?.length ? (d.target ?? 0) : 0;
      const base = d.targets?.length ? d.targets : [{ ...currentPub }];
      const targets = base.map((x, j) => {
        if (j !== cur) return x;
        const { name: _old, ...rest } = x;
        return name ? { ...rest, name } : rest;
      });
      return { ...d, targets, target: cur };
    });
  /** Nouvelle publication de la composition, avec ses propres objets : copie recalée d'une voisine, d'un modèle, ou page vierge. */
  const addPublication = async (t: PubTarget, from: { pub: number } | { template: AtelierMeta } | 'blank') => {
    let page: { layers: Layer[]; scene?: Doc['scene'] };
    try {
      if (from === 'blank') page = { layers: blankDoc().layers };
      else {
        // la source vue sur sa publication, puis recalée sur le nouveau format
        let src: Doc;
        let st: PubTarget;
        if ('pub' in from) {
          const d = docRef.current;
          src = pageDoc(d, from.pub, views);
          st = d.targets?.[from.pub] ?? currentPub;
        } else {
          const r = await readAtelier(from.template.id);
          const md = migrate(r.doc);
          const ts = md.targets?.length ? md.targets : [{ format: md.formatId }];
          // la publication du modèle la plus proche : même réseau et format, sinon même format, sinon la première
          const j = Math.max(0, ts.findIndex((x) => x.format === t.format && (x.channel ?? '') === (t.channel ?? '')), ts.findIndex((x) => x.format === t.format));
          src = md.targets?.length ? pageDoc(md, j, views) : md;
          st = ts[j]!;
        }
        const x = docAtTarget({ ...src, targets: [st, t], target: 0, pubs: undefined }, 1, activity);
        page = { layers: x.layers, scene: x.scene };
      }
    } catch (err) {
      return setToast(`Impossible : ${(err as Error).message}`);
    } finally {
      setAnchorFrames(docRef.current);
    }
    setSelected(null);
    update((d) => addPage(d, currentPub, t, copyPage(page.layers, page.scene), views));
    setNewPub(false);
    setBubble(null);
    setToast(`${targetLabel(t, activity)} ajoutée : elle a ses propres objets`);
  };
  const removePublication = (i: number) => {
    if (i === pubIndex(docRef.current)) setSelected(null);
    update((d) => removePage(d, i, views));
  };
  const channels = channelsOf(activity);
  const allOperations = operationsOf(activity);
  const followed = campaigns.find((c) => c.id === campaign);
  // l'occasion de la campagne suivie vient en premier
  const operations = followed?.operation ? [...allOperations.filter((o) => o.id === followed.operation), ...allOperations.filter((o) => o.id !== followed.operation)] : allOperations;
  // la campagne fixe l'occasion : une nouvelle composition reprend les rendus de son plan, à défaut ceux de l'occasion
  const campaignOp = ((): Operation | undefined => {
    if (!followed) return undefined;
    const op = allOperations.find((o) => o.id === followed.operation);
    const seen = new Set<string>();
    const fromPlan = (followed.plan ?? [])
      .map((it) => ({ channel: it.channel, format: it.format, palette: it.palette }))
      .filter((t) => !seen.has(targetKey(t)) && !!seen.add(targetKey(t)));
    const targets = fromPlan.length ? fromPlan : (op?.targets ?? []);
    return targets.length ? { id: op?.id ?? followed.id, name: followed.name, targets } : undefined;
  })();
  // dans une campagne : ses compositions, les plus votées d'abord
  const canEditTeam = !!me?.team && me.team.role !== 'viewer';
  const [campaignDialog, setCampaignDialog] = useState(false);
  // espace des campagnes, en plein écran sous la barre : la liste, ou une campagne et ses onglets
  const [space, setSpace] = useState<'campaigns' | 'campaign' | null>(null);
  const [spaceTab, setSpaceTab] = useState<SpaceTab>('comps');
  const [picking, setPicking] = useState(false);
  /** la fiche de l'activité ouverte depuis le sous-menu de l'activité : dépliée d'emblée */
  const [activityFiche, setActivityFiche] = useState(false);
  const captionArea = useRef<HTMLTextAreaElement>(null);
  const [newDialog, setNewDialog] = useState(false);
  const [msgDialog, setMsgDialog] = useState(false);
  const [newPub, setNewPub] = useState(false);
  // la composition ouverte : sa fiche, sa campagne et son étape (pastille de la barre, dialogue de l'état et des messages)
  const curMeta = project ? projects.find((x) => x.id === project.id) : undefined;
  const curCampaign = curMeta?.campaign ? campaigns.find((c) => c.id === curMeta.campaign) : undefined;
  const curStage = stageOf(curMeta, curCampaign);
  const followedTemplates = (followed?.templates ?? []).map((id) => projects.find((m) => m.id === id)).filter((m): m is AtelierMeta => !!m);
  const campaignCounts = projects.reduce<Record<string, number>>((o, m) => (m.campaign ? { ...o, [m.campaign]: (o[m.campaign] ?? 0) + 1 } : o), {});
  /** Nouvelle composition copiée d'une autre (modèle, ou import), rangée dans la campagne suivie, puis ouverte. */
  const fromComposition = async (m: AtelierMeta, title: string) => {
    try {
      const meta = await copyAtelier(m.id, newAtelierId(title), title, campaign || undefined);
      refreshProjects();
      await openProject(meta);
      setToast(`« ${title} » créée`);
    } catch (err) {
      setToast(`Copie impossible : ${(err as Error).message}`);
    }
  };
  /** Copie d'une composition dans sa campagne, sans l'ouvrir : « Affiche lama (copie) ». */
  const duplicateComposition = async (m: AtelierMeta) => {
    const title = `${m.title} (copie)`;
    try {
      await copyAtelier(m.id, newAtelierId(title), title, m.campaign);
      refreshProjects();
      setToast(`« ${title} » créée`);
    } catch (err) {
      setToast(`Copie impossible : ${(err as Error).message}`);
    }
  };
  /** Double toucher dans le menu de la campagne : la composition s'ouvre sur sa première publication, avec son menu. */
  const openComposition = async (m: AtelierMeta, target = 0) => {
    if (m.id !== project?.id && !(await openProject(m))) return;
    showTarget(target);
    setSpace(null);
    setBubble(null);
  };
  /** Ouvre l'espace des campagnes : une campagne (suivie dès lors), ou la liste. */
  const openSpace = (id?: string) => {
    setBubble(null);
    if (online) refreshProjects();
    if (id === undefined) return setSpace('campaigns');
    // une autre campagne s'ouvre sur ses compositions, sous la frise de son plan
    if (id !== campaign) setSpaceTab('comps');
    setCampaign(id);
    setSpace('campaign');
  };
  /** Le plan d'une campagne : la frise en tête de sa page (depuis le choix de campagne, les notifications). */
  const openPlan = (id: string) => openSpace(id);
  const voteFor = (m: AtelierMeta) =>
    void voteAtelier(m.id, !m.voted).then(
      (r) => setProjects((l) => l.map((x) => (x.id === m.id ? { ...x, votes: r.votes, voted: r.voted } : x))),
      (e: Error) => setToast(`Vote impossible : ${e.message}`),
    );
  const templateFor = (m: AtelierMeta, on: boolean) => {
    if (!followed) return;
    const templates = on ? [...(followed.templates ?? []), m.id] : (followed.templates ?? []).filter((t) => t !== m.id);
    void updateCampaign(followed.id, { templates }).then(
      (x) => setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y))),
      (e: Error) => setToast(`Impossible : ${e.message}`),
    );
  };
  const palettes = palettesOf(activity);
  const activeTarget = doc.targets?.[doc.target ?? 0];
  /** Réglages de la publication affichée ; marges et format viennent toujours du document. */
  // sans liste de publications, la composition en a quand même une : celle qu'on voit (son format, ses marges)
  const compPubs = (): PubTarget[] => (doc.targets?.length ? doc.targets : [currentPub]);
  const currentPub: PubTarget = {
    ...(activeTarget?.channel ? { channel: activeTarget.channel } : {}),
    format: doc.formatId,
    ...(activeTarget?.palette ? { palette: activeTarget.palette } : {}),
    margins: docMargins(doc),
    ...(doc.zone ? { zone: doc.zone } : {}),
    ...(activeTarget?.width && activeTarget.format === doc.formatId ? { width: activeTarget.width } : {}),
    ...(activeTarget?.name ? { name: activeTarget.name } : {}),
    // le gabarit suit la publication quand on change sa variante ou son format (celui du document devient celui de la première)
    ...((activeTarget?.layout ?? doc.layout) ? { layout: activeTarget?.layout ?? doc.layout } : {}),
  };

  // --- export ---
  const [exportFormats, setExportFormats] = useState<string[]>([]);
  const [exportKind, setExportKind] = useState<'png' | 'pdf' | 'mp4' | 'gif'>('png');
  const [exporting, setExporting] = useState(false);
  const [exportTargets, setExportTargets] = useState<number[]>([]);
  // --- publier : le plan de la campagne du document, les mentions de l'activité ---
  const pubCampaign = campaigns.find((c) => c.id === doc.campaign);
  // champs de publipostage des textes : valeurs de la campagne de la composition (exemple hors campagne)
  const fieldSrc = useMemo(() => fieldSource(pubCampaign, activity?.name), [pubCampaign, activity?.name]);
  const fieldsEnv = useMemo<FieldsEnv>(
    () => ({
      src: fieldSrc,
      campaign: pubCampaign?.id,
      setValue: async (key, value) => {
        if (!pubCampaign) return;
        const patch = campaignPatch(key, value, pubCampaign);
        if (!patch) return setToast('Valeur non reconnue');
        try {
          const x = await updateCampaign(pubCampaign.id, patch);
          setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y)));
          setToast(`Enregistré dans la campagne « ${x.name} » : toutes ses publications le reçoivent`);
        } catch {
          setToast('La campagne n’a pas pu être enregistrée');
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fieldSrc, pubCampaign],
  );
  const pubTargets = (doc.targets ?? []).filter((_, i) => exportTargets.includes(i));
  const pubPlan = (pubCampaign?.plan ?? []).filter((it) => pubTargets.some((t) => (t.channel ?? '') === (it.channel ?? '') && t.format === it.format));
  const pubChannels = channels.filter((c) => pubTargets.some((t) => t.channel === c.id));
  // les coordonnées de l'activité ; celles d'un média visé passent en tête
  const pubMentions = contactsOf(activity)
    .map((c) => ({ name: c.label || CONTACT_KINDS[c.kind], text: c.value, channel: !!c.channel && pubChannels.some((x) => x.id === c.channel) }))
    .sort((a, b) => Number(b.channel) - Number(a.channel));
  const markPublished = async (id: string) => {
    if (!pubCampaign || !project) return;
    try {
      const plan = (pubCampaign.plan ?? []).map((it) => (it.id === id ? { ...it, published: new Date().toISOString(), composition: it.composition ?? project.id } : it));
      const x = await updateCampaign(pubCampaign.id, { plan });
      setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y)));
      setToast('Marquée publiée dans le plan');
    } catch (err) {
      setToast(`Impossible : ${(err as Error).message}`);
    }
  };

  const runExport = async () => {
    const d0 = docRef.current;
    // avec des cibles : chacune dans son format et sa variante ; sinon les formats cochés
    const jobs = d0.targets?.length
      ? exportTargets
          .filter((i) => !!d0.targets![i])
          .map((i) => ({ i, t: d0.targets![i]! }))
          .map(({ i, t }) => ({ ff: formatOf(t.format), d: pageDoc(d0, i, views), width: t.width, name: [project?.title ?? 'composition', t.channel].filter(Boolean).join(' ') }))
      : FORMATS.filter((x) => (exportFormats.length ? exportFormats : [d0.formatId]).includes(x.id)).map((ff) => ({ ff, d: d0, width: undefined as number | undefined, name: project?.title ?? 'composition' }));
    const moving = exportKind === 'mp4' || exportKind === 'gif';
    // vidéo : seulement les publications dont le média prévoit une durée (sans cibles : la durée de la page)
    const pageSeconds = totalOf(timingOf(d0.timing));
    const timed = jobs.map((j, n) => ({ ...j, seconds: d0.targets?.length ? motionOf(d0.targets[exportTargets.filter((i) => !!d0.targets![i])[n]!]?.channel) : pageSeconds }));
    const list = moving && exportKind === 'mp4' ? timed.filter((j) => j.seconds > 0 && FORMATS.find((x) => x.id === j.ff.id)?.unit !== 'mm') : timed;
    if (moving && !list.length) {
      setToast('Aucune des publications choisies n’accepte la vidéo : règle la durée prévue du média dans la Configuration globale');
      return;
    }
    setExporting(true);
    try {
      for (const { ff, d, width, name, seconds } of list) {
        setToast(`Export ${ff.title}…`);
        if (moving) {
          const job = { doc: d, f: ff, width, seconds: exportKind === 'gif' ? pageSeconds : seconds, fps: exportKind === 'gif' ? 15 : 30, maxSide: exportKind === 'gif' ? 512 : 1920, onProgress: (x: number) => setToast(`Export ${ff.title} : ${Math.round(x * 100)} %`) };
          const blob = exportKind === 'gif' ? await renderGif(job) : await renderMp4(job);
          await download(blob, fileName(name, ff, exportKind));
          continue;
        }
        const c = await renderDoc(d, ff, 8000, width);
        const blob = exportKind === 'pdf' ? await pdfOf(c, ff) : await pngOf(c);
        await download(blob, fileName(name, ff, exportKind));
      }
      if (moving && list.length < jobs.length) setToast(`${list.length} vidéo${list.length > 1 ? 's' : ''} exportée${list.length > 1 ? 's' : ''} ; ${jobs.length - list.length} publication${jobs.length - list.length > 1 ? 's' : ''} sans vidéo prévue laissée${jobs.length - list.length > 1 ? 's' : ''} de côté`);
      else
        setToast(list.length > 1 ? `${list.length} fichiers exportés` : 'Fichier exporté');
    } catch (err) {
      setToast(`Export impossible : ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const [tool, setToolState] = useState<Tool>('move');
  /** Maj : le bouton de la barre (tenu, ou verrouillé d'un double appui), ou la touche du clavier. */
  const [shiftBtn, setShiftBtn] = useState(SHIFT_IDLE);
  /** « ? » à côté de Maj : les barres n'ont pas de texte, les légendes s'affichent quelques secondes à la demande. */
  const [legends, setLegends] = useState<Array<{ text: string; shift?: string; x: number; y: number; drop?: number; side: 'left' | 'right' | 'below' | 'below-l' | 'below-r' | 'stair' | 'stair-r' }> | null>(null);
  const legendsOn = legends !== null;
  useEffect(() => {
    if (!legendsOn) return;
    const read = () => {
      const all = [...document.querySelectorAll<HTMLElement>('.atelier .side .btn[title], .atelier .corner-btn[title]')]
        .filter((b) => b.offsetParent !== null && !b.classList.contains('help-btn'))
        .map((b) => [b, b.getBoundingClientRect()] as const);
      const obstacles = [...all, ...[...document.querySelectorAll<HTMLElement>('.atelier .side-params > *')].map((o) => [o, o.getBoundingClientRect()] as const)];
      // la légende va du côté de la page ; un autre bouton de ce côté (deux colonnes, bande) : elle passe dessous
      const tags = all
        .map(([b, r]) => {
          const text = (b.getAttribute('title') ?? '').split(/\s+[:(]|,|\s+—/)[0]!.trim();
          const left = r.left + r.width / 2 > window.innerWidth / 2;
          const cy = r.top + r.height / 2;
          const blocked = obstacles.some(([o, q]) => o !== b && q.width > 0 && Math.abs(q.top + q.height / 2 - cy) < r.height / 2 && (left ? q.right <= r.left && q.right > r.left - 160 : q.left >= r.right && q.left < r.right + 160));
          const W = window.innerWidth;
          // dessous : centrée, ou calée sur le bouton près d'un bord de l'écran
          if (blocked) return r.left < 90 ? { text, x: r.left, y: r.bottom + 2, side: 'below-l' as const } : r.right > W - 90 ? { text, x: r.right, y: r.bottom + 2, side: 'below-r' as const } : { text, x: r.left + r.width / 2, y: r.bottom + 2, side: 'below' as const };
          return { text, x: left ? r.left - 6 : r.right + 6, y: cy, side: left ? ('left' as const) : ('right' as const) };
        })
        .filter((t) => t.text);
      // barre du haut : boutons serrés, légendes en escalier sous la barre, chacune reliée à son bouton ;
      // un bouton qui change avec Maj le dit (data-shift)
      const top = [...document.querySelectorAll<HTMLElement>('.atelier .bar-center .btn[title]')].filter((b) => b.offsetParent !== null);
      const stairs = top.map((b, i) => {
        const r = b.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const drop = 8 + i * 38;
        const text = (b.getAttribute('aria-label') || (b.getAttribute('title') ?? '').split(/\s+[:(]|,|\s+—/)[0]!).trim();
        return { text, shift: b.dataset.shift, x: cx, y: r.bottom + drop, drop, side: cx > window.innerWidth / 2 ? ('stair-r' as const) : ('stair' as const) };
      });
      setLegends([...tags, ...stairs.filter((t) => t.text)]);
    };
    read();
    const every = window.setInterval(read, 400);
    const end = window.setTimeout(() => setLegends(null), 6000);
    return () => {
      window.clearInterval(every);
      window.clearTimeout(end);
    };
  }, [legendsOn]);
  const shiftLatch = shiftButtonOn(shiftBtn);
  const [shiftKey, setShiftKey] = useState(false);
  const shift = shiftHeld(shiftLatch, shiftKey);
  // lu au lâcher d'un glisser commencé avant que Maj change (dépôt d'une couleur)
  const shiftNow = useRef(shift);
  shiftNow.current = shift;
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Shift' && setShiftKey(e.type === 'keydown');
    const off = () => setShiftKey(false);
    window.addEventListener('keydown', on);
    window.addEventListener('keyup', on);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', on);
      window.removeEventListener('keyup', on);
      window.removeEventListener('blur', off);
    };
  }, []);
  // Modifier rouvre la dernière section utilisée
  const lastEdit = useRef<EditTool>('transform');
  // horloge des formes animées : tourne tant qu'une forme animée est sur la page et que la lecture n'est pas en pause
  const [animT, setAnimT] = useState(0);
  // le mode animation s'ouvre par le bouton du coin : à l'ouverture, rien ne tourne ni ne se déroule
  const [animMode, setAnimMode] = useState(false);
  const [animPlay, setAnimPlay] = useState(false);
  /** Vue « os seuls » : les formes qui ont des os ne montrent que leur squelette, la chair cachée. */
  const [bonesOn, setBonesOn] = useState(false);
  /** Tracé repris : la forme d'avant le glissé (et ses pièces), d'où chaque pas se recalcule. */
  const guideStart = useRef<{ anim: Anim; layers: Layer[] } | null>(null);
  /** Barre d'animation déployée depuis le bouton du coin (elle se replie en pause, après le délai de la brosse). */
  const [animBarOut, setAnimBarOut] = useState(false);
  const [animPoke, setAnimPoke] = useState(0);
  /** Le panneau Animation est ouvert : ses commandes en tête remplacent la barre flottante. */
  const [friseShown, setFriseShown] = useState(false);
  /** Onglet racine Animation ouvert (à côté des Attributs et de la Palette : un seul des trois à la fois). */
  const [animPanel, setAnimPanel] = useState(false);
  const totalRef = useRef(4);
  const timing = timingOf(doc.timing);
  const total = totalOf(timing);
  setAnimTiming(timing);
  // l'horloge boucle sur la durée de la page : période × nombre de périodes
  setAnimTime(animT % total);
  const animated = hasAnim(doc.layers);
  totalRef.current = total;
  useEffect(() => {
    if (!animated || !animMode || !animPlay) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      acc += (now - last) / 1000;
      last = now;
      // une trentaine d'images par seconde suffisent, et ménagent la tablette
      if (acc >= 1 / 30) {
        const dt = acc;
        acc = 0;
        setAnimT((t) => (t + dt) % totalRef.current);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animated, animMode, animPlay]);
  /** Forme que le geste vient de poser : un rappel discret invite à l'affiner par ses réglages (ou son squelette). */
  const [justRead, setJustRead] = useState<string | null>(null);
  const [coupeOpen, setCoupeOpen] = useState<{ key: string; n: number; sec?: 'edge' | 'coat' | 'image' | 'transform' | 'support' } | undefined>();
  /** Hauteur du bandeau des attributs, quand il est ouvert : la roue du pinceau se pose au-dessus. */
  const [bandH, setBandH] = useState(0);
  /** Onglet des attributs tenu : départ du doigt, et le geste déjà joué (ouvert ou rangé). */
  const pullDrag = useRef<{ y: number; done: boolean; moved?: boolean } | null>(null);
  /** Le menu principal entre par ce sur quoi on agit : Éléments garde le dernier de Peindre / Tampon. */
  const lastDeposit = useRef<'paint' | 'stamp'>('paint');
  const setTool = (t: Tool) => {
    if (isEdit(t)) lastEdit.current = t;
    if (t === 'paint' || t === 'stamp') lastDeposit.current = t;
    setToolState(t);
  };
  /** Ranger l'outil en cours : plus aucun outil actif, le stylet déplace et choisit les objets. */
  const leaveTool = () => {
    window.clearTimeout(bgLeave.current);
    setTool('move');
  };
  /** Toucher un outil déjà actif le range. */
  const pickTool = (t: Tool) => (tool === t || (isEdit(t) && isEdit(tool)) ? leaveTool() : setTool(t));
  /** Toucher le fond autour de la page (sans glisser) : l'outil se range, sauf si un second toucher en fait un double toucher. */
  const bgTap = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const bgLeave = useRef(0);
  const [bubble, setBubble] = useState<Bubble>(null);
  /** Statistiques de rendu (administrateurs) : le panneau reste ouvert d'une visite à l'autre. */
  const [statsOn, setStatsOn] = useState(statsPref);
  // Publier : les comptes reliés par l'activité, et l'état des programmations relu chez Postiz à l'ouverture
  const pubPz = usePostizAccounts(bubble === 'export' && !!online && !!me?.team);
  // la frise du plan, en tête de la page de la campagne, programme aussi : mêmes comptes, même relecture de Postiz
  const planOpen = space === 'campaign';
  const spacePz = usePostizAccounts(planOpen && !!online && !!me?.team);
  useEffect(() => {
    if ((bubble !== 'export' && !planOpen) || !online || !me?.team) return;
    let live = true;
    postizSync().then(
      (r) => live && r.changed > 0 && r.campaigns && setCampaigns(r.campaigns),
      () => {},
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bubble, planOpen, online, me?.team?.id]);
  /** L'image d'un élément du plan : le rendu de la composition pour ce réseau et ce format, en JPEG. */
  const renderPlanItem = async (it: PlanItem): Promise<Blob | null> => {
    const d0 = docRef.current;
    const i = d0.targets?.findIndex((x) => (x.channel ?? '') === (it.channel ?? '') && x.format === it.format) ?? -1;
    const t = d0.targets?.[i];
    if (!t) return null;
    const c = await renderDoc(pageDoc(d0, i, views), formatOf(t.format), 4096, t.width);
    return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Rendu impossible'))), 'image/jpeg', 0.92));
  };
  /**
   * Depuis le plan en pleine page : la ligne rendue d'après sa composition (l'ouverte telle qu'elle est,
   * une autre relue au serveur), et son texte (celui de la composition, sinon celui de la campagne).
   */
  const renderPlanFor = async (m: AtelierMeta, row: PlanItem, at?: string): Promise<{ image: Blob | null; caption: string }> => {
    // le texte déposé sur l'étape, sinon celui de la composition, sinon le texte principal de la campagne ; ses champs
    // ({date}, {quand}…) sont remplis pour le jour de l'envoi
    const c = campaigns.find((x) => x.id === m.campaign);
    const it = at ? { ...row, date: at } : row;
    const who = activity?.name;
    if (m.id === project?.id) return { image: await renderPlanItem(it), caption: planCaption(c, it, docRef.current.caption, who) };
    const d = migrate((await readAtelier(m.id)).doc);
    const ts = d.targets?.length ? d.targets : [{ format: d.formatId }];
    const i = ts.findIndex((x) => (x.channel ?? '') === (it.channel ?? '') && x.format === it.format);
    if (i < 0) return { image: null, caption: planCaption(c, it, d.caption, who) };
    const x = d.targets?.length ? pageDoc(d, i, views) : d;
    setAnchorFrames(x);
    try {
      const cv = await renderDoc(x, formatOf(ts[i]!.format), 4096, ts[i]!.width);
      const image = await new Promise<Blob>((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error('Rendu impossible'))), 'image/jpeg', 0.92));
      return { image, caption: planCaption(c, it, d.caption, who) };
    } finally {
      setAnchorFrames(docRef.current);
    }
  };
  // historique du menu de la campagne : demandé au serveur pour cette campagne seulement, à l'ouverture du menu
  const [campaignFeed, setCampaignFeed] = useState<ActivityEvent[] | null>(null);
  // menu de la composition : ses publications rendues d'après le document ouvert, retouches comprises
  // Menu de la composition : les vignettes enregistrées avec elle (serveur, ou celles du dernier enregistrement
  // de cette séance), affichées aussitôt ; l'enregistrement automatique les refait quelques secondes après
  // une retouche. Seule une page jamais enregistrée fait ses cartes ici, une à une, hors du geste.
  const [savedThumbs, setSavedThumbs] = useState<{ id: string; urls: string[] } | null>(null);
  const stored = !!project && projects.some((x) => x.id === project.id);
  const [livePreviews, setLivePreviews] = useState<string[] | undefined>(undefined);
  useEffect(() => {
    if (bubble !== 'composition' || stored) return void setLivePreviews(undefined);
    const n = doc.targets?.length || 1;
    let stop = false;
    const made: string[] = [];
    const step = (i: number) => {
      if (stop || i >= n) return;
      let x = doc;
      if (doc.targets?.length) {
        x = pageDoc(doc, i, views);
        setAnchorFrames(x);
      }
      try {
        made[i] = makeThumb(x);
      } finally {
        setAnchorFrames(docRef.current);
      }
      const u = made[i];
      // les cartes déjà faites restent jusqu'à leur remplaçante
      setLivePreviews((l) => {
        const next = (l ?? []).slice(0, n);
        next[i] = u;
        return next;
      });
      t = window.setTimeout(() => step(i + 1), 16);
    };
    // juste après une retouche, on attend que le geste se calme
    let t = window.setTimeout(() => step(0), 400);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [bubble, doc, activity, stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const previews = stored ? (savedThumbs?.id === project?.id ? savedThumbs?.urls : undefined) : livePreviews;
  // menu de la composition : l'historique de sa campagne à elle
  useEffect(() => {
    if (bubble) {
        setPicking(false);
    }
  }, [bubble]);
  const menuOpen = bubble === 'projects' || bubble === 'composition' || space === 'campaign';
  const campaignScope = bubble === 'composition' && !space && project ? (projects.find((x) => x.id === project.id)?.campaign ?? '') : (followed?.id ?? '');
  useEffect(() => {
    if (!menuOpen || !online || !me?.team) return;
    let live = true;
    setCampaignFeed(null);
    fetchActivity(campaignScope).then(
      (l) => live && setCampaignFeed(l),
      () => live && setCampaignFeed([]),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuOpen, campaignScope, online, me?.team?.id]);
  // astuces (textes d'aide, sous-titres des menus, bandeau d'état) : masquables pour gagner de la place
  const [tips, setTipsState] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-tips') !== 'off';
    } catch {
      return true;
    }
  });
  /** Gaucher : les outils passent à gauche et leurs réglages à droite (l'inverse du droitier). */
  /** Délai avant que la roue du pinceau s'écarte (null : jamais). */
  const [wheelHide, setWheelHideState] = useState<number | null>(() => {
    try {
      const v = localStorage.getItem('ftd-atelier-wheel-hide');
      return v === null ? 15000 : v === 'never' ? null : Number(v) || 15000;
    } catch {
      return 15000;
    }
  });
  const setWheelHide = (v: number | null) => {
    setWheelHideState(v);
    try {
      localStorage.setItem('ftd-atelier-wheel-hide', v === null ? 'never' : String(v));
    } catch {
      /* stockage indisponible */
    }
  };
  // en pause, la barre d'animation se replie dans son bouton après le même délai que la roue de la brosse
  useEffect(() => {
    if (!animMode || animPlay || !animBarOut || friseShown || wheelHide === null) return;
    // arrêtée un moment, la barre se replie dans le bouton de lecture : le mode animation se referme (os compris)
    const t = window.setTimeout(() => {
      setAnimBarOut(false);
      setAnimMode(false);
      setBonesOn(false);
    }, wheelHide);
    return () => window.clearTimeout(t);
  }, [animMode, animPlay, animBarOut, friseShown, wheelHide, animPoke]);
  const [lefty, setLeftyState] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-hand') === 'left';
    } catch {
      return false;
    }
  });
  const setLefty = (v: boolean) => {
    setLeftyState(v);
    try {
      localStorage.setItem('ftd-atelier-hand', v ? 'left' : 'right');
    } catch {
      /* stockage indisponible */
    }
  };
  /** Thème : suit le système, ou clair ou sombre au choix. */
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      return (localStorage.getItem('ftd-atelier-theme') as Theme) || 'auto';
    } catch {
      return 'auto';
    }
  });
  const setTheme = (t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem('ftd-atelier-theme', t);
    } catch {
      /* stockage indisponible */
    }
  };
  useEffect(() => {
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);
  // mode simplifié (par défaut) : les réglages rares (Transformations, Rognage, Lueur) restent derrière « Plus »
  const [simple, setSimpleState] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-simple') !== 'off';
    } catch {
      return true;
    }
  });
  const setSimple = (v: boolean) => {
    setSimpleState(v);
    try {
      localStorage.setItem('ftd-atelier-simple', v ? 'on' : 'off');
    } catch {
      /* stockage indisponible */
    }
  };
  const setTips = (v: boolean) => {
    setTipsState(v);
    try {
      localStorage.setItem('ftd-atelier-tips', v ? 'on' : 'off');
    } catch {
      /* stockage indisponible */
    }
  };
  const [selected, setSelectedRaw] = useState<string | null>('arche');
  /**
   * Sélection de plusieurs éléments. null : l'élément choisi avec tout son ensemble (ses pièces solidaires),
   * le choix par défaut ; sinon la liste exacte des éléments choisis (bâtie avec Maj), l'élément choisi compris.
   */
  const [picks, setPicks] = useState<string[] | null>(null);
  /** Choisit un élément : son ensemble entier vient avec lui (avec Maj, voir pickWith). */
  const setSelected = useCallback((id: string | null) => {
    setSelectedRaw(id);
    setPicks(null);
  }, []);
  /** Choisit exactement ces éléments ; `main` est celui dont les attributs s'affichent. */
  const choose = (ids: string[], main: string | null) => {
    setSelectedRaw(main);
    setPicks(main ? ids : null);
  };
  /** Les éléments choisis, l'élément principal en premier. */
  const pickedOf = (d: Doc, id: string | null = selected, list: string[] | null = picks): Layer[] => {
    const me = d.layers.find((l) => l.id === id);
    if (!me) return [];
    if (!list) return [me, ...matesOf(d, me)];
    return [me, ...d.layers.filter((l) => l.id !== me.id && list.includes(l.id))];
  };
  // Scène › AF sélection : l'objet sélectionné devient l'objet net (sans pas d'annulation : c'est la sélection qui bouge)
  const afFollow = !!doc.scene?.camera?.follow;
  useEffect(() => {
    if (!afFollow || !selected) return;
    setDoc((d) => {
      const cam = d.scene?.camera;
      const l = d.layers.find((x) => x.id === selected);
      if (!cam?.follow || !l || l.kind === 'surface' || !l.visible || cam.focus === l.id) return d;
      return { ...d, scene: { ...d.scene, camera: { ...cam, focus: l.id, at: undefined } } };
    });
  }, [afFollow, selected]);
  // le bandeau des attributs ouvert : la roue du pinceau et le menu de gauche se posent au-dessus
  useEffect(() => {
    if (!isEdit(tool) && !(animPanel && !space)) return setBandH(0);
    let ro: ResizeObserver | null = null;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector('aside.coupe.with-list');
      setBandH(el ? Math.round(el.getBoundingClientRect().height) : 0);
      if (!el) return;
      ro = new ResizeObserver(() => setBandH(Math.round(el.getBoundingClientRect().height)));
      ro.observe(el);
    });
    return () => {
      cancelAnimationFrame(id);
      ro?.disconnect();
    };
  }, [tool, selected, animPanel, space]);
  // les attributs ouverts ferment le panneau Animation (un seul panneau du bas à la fois)
  useEffect(() => {
    if (isEdit(tool)) setAnimPanel(false);
  }, [tool]);
  const [guide, setGuide] = useState(2);
  // une couleur importée que plus rien n'utilise quitte la palette (la couleur du pinceau reste) ;
  // seulement après une modification (pas au chargement, qui compterait comme une retouche non enregistrée)
  // et pas pendant qu'une boîte de couleur est ouverte (elle désigne sa couleur par son numéro)
  const [palEditing, setPalEditing] = useState(false);
  useEffect(() => {
    if (!pruneDue.current || palEditing) return;
    pruneDue.current = false;
    const r = pruneImported(doc, [guide]);
    if (!r) return;
    setDoc(r.doc);
    setGuide(r.map(guide));
  }, [doc, guide, palEditing]);
  /** Barre de texte ouverte sur le clavier (ou l'écriture au stylet). */
  /** Outil Prolonger de la barre de texte. */
  const [swash, setSwash] = useState<SwashTool>({ on: false, mode: 'mold', r: 0.3, end: 'point', w: null });
  const [size, setSize] = useState(0.05);
  const [opacity, setOpacity] = useState(0.85);
  /** Outil Tampons : motif, taille, opacité et dilution de l'encre. */
  const [stampId, setStampId] = useState('etoile');
  const [stampSize, setStampSize] = useState(0.08);
  const [dilution, setDilution] = useState(0.15);
  /** Tampon : essuyé (une empreinte qui s'étire) ou semé (copies éparpillées le long du geste). */
  const [stampSow, setStampSow] = useState(false);
  const [sowDensity, setSowDensity] = useState(0.5);
  const [sowSpread, setSowSpread] = useState(0.4);
  const [sowPersp, setSowPersp] = useState(0.3);
  /** Semis : le cadran Inclinaison de la roue règle la force de la perspective (le sens varie d'une copie à l'autre). */
  const [sowPad, setSowPad] = useState<[number, number]>([0.21, -0.21]);
  const [stampFilled, setStampFilled] = useState(false);
  /** Déborder : tampons, poils et ramures sortent de la forme et repoussent sa découpe. */
  const [spill, setSpill] = useState(false);
  /** Rotation du tampon (radians), fixée au curseur : Safari ne transmet pas la rotation du crayon. */
  const [stampRot, setStampRot] = useState(0);
  /** Inclinaison réglée à la main (sans stylet) : le tampon se met en perspective dans cette direction. */
  const [stampTilt, setStampTilt] = useState<[number, number]>([0, 0]);
  /** Réglage global : l'inclinaison du stylet met les empreintes en perspective. */
  const [penTilt, setPenTiltState] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-tilt') !== 'off';
    } catch {
      return true;
    }
  });
  /** Réglage global : la rotation du crayon sur lui-même tourne les tampons. */
  const [penRoll, setPenRollState] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-roll') !== 'off';
    } catch {
      return true;
    }
  });
  const setPenRoll = (v: boolean) => {
    setPenRollState(v);
    try {
      localStorage.setItem('ftd-atelier-roll', v ? 'on' : 'off');
    } catch {
      /* stockage indisponible */
    }
  };
  /** Réglage global : pause (ms) de la pointe à la fin d'un trait pour le faire reconnaître (vague…) ; 0 = jamais. */
  const [gesturePause, setGesturePauseState] = useState(() => {
    try {
      const v = Number(localStorage.getItem('ftd-atelier-pause') ?? '700');
      return Number.isFinite(v) ? v : 700;
    } catch {
      return 700;
    }
  });
  const setGesturePause = (v: number) => {
    setGesturePauseState(v);
    try {
      localStorage.setItem('ftd-atelier-pause', String(v));
    } catch {
      /* stockage indisponible */
    }
  };
  const setPenTilt = (v: boolean) => {
    setPenTiltState(v);
    try {
      localStorage.setItem('ftd-atelier-tilt', v ? 'on' : 'off');
    } catch {
      /* stockage indisponible */
    }
  };
  /**
   * Le doigt : « auto » le laisse dessiner tant qu'aucun stylet n'a touché cet appareil
   * (téléphone, tablette sans crayon) et le rend au déplacement dès qu'un stylet se montre.
   * « draw » et « move » le fixent ; un stylet qui revient rend « draw » à l'automatique.
   */
  const [fingerMode, setFingerModeState] = useState<FingerMode>(() => {
    try {
      const v = localStorage.getItem('ftd-atelier-finger');
      return v === 'draw' || v === 'move' ? v : 'auto';
    } catch {
      return 'auto';
    }
  });
  const setFingerMode = (v: FingerMode) => {
    setFingerModeState(v);
    try {
      localStorage.setItem('ftd-atelier-finger', v);
    } catch {
      /* stockage indisponible */
    }
  };
  /** Un stylet a déjà touché ou survolé l'écran de cet appareil (mémorisé). */
  const [penSeen, setPenSeen] = useState(() => {
    try {
      return localStorage.getItem('ftd-atelier-pen') === 'seen';
    } catch {
      return false;
    }
  });
  /** Souris ou pavé tactile branché : ils tiennent l'outil, le doigt peut rester au déplacement. */
  const [finePointer] = useState(() => typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches);
  /** Écran tactile : le bouton du doigt n'a de sens que là. */
  const [touchScreen] = useState(() => (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || (typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches));
  const fingerDraws = fingerDrawsFor(fingerMode, penSeen, finePointer);
  // le premier stylet vu (survol ou contact, n'importe où) : il prend l'outil, le doigt reprend le déplacement
  const fingerRef = useRef({ fingerMode, fingerDraws });
  fingerRef.current = { fingerMode, fingerDraws };
  useEffect(() => {
    const onPen = (e: PointerEvent) => {
      if (e.pointerType !== 'pen') return;
      const { fingerMode: m, fingerDraws: drew } = fingerRef.current;
      if (!penSeen) {
        setPenSeen(true);
        try {
          localStorage.setItem('ftd-atelier-pen', 'seen');
        } catch {
          /* stockage indisponible */
        }
      }
      const next = afterPen(m, drew);
      if (next.mode !== m) setFingerMode(next.mode);
      if (next.toast) setToast('Stylet détecté : il dessine, le doigt reprend le déplacement');
    };
    window.addEventListener('pointerdown', onPen, true);
    window.addEventListener('pointermove', onPen, true);
    return () => {
      window.removeEventListener('pointerdown', onPen, true);
      window.removeEventListener('pointermove', onPen, true);
    };
  }, [penSeen]);
  /**
   * Passe fraîche (aquarelle sur papier mouillé, acrylique, bombe) : couche, numéro, dernier trait, et
   * contexte (élément et outil). Ses traits travaillent ensemble jusqu'à ce que le contexte se termine
   * (autre couche, autre élément ou outil, sortie de l'outil) ou qu'on touche « Sécher » ; jamais au temps.
   */
  const wetPass = useRef<{ layer: string; id: number; at: number; ctx: string } | null>(null);
  /** Passe fraîche (1) ou sèche (0), pour le bouton Sécher de la roue. */
  const [wetness, setWetness] = useState(0);
  /** La passe fraîche d'un nouveau trait sur cette couche : on la rejoint tant que le contexte dure. */
  const washFor = (layerId: string, ctx: string) => {
    const w = wetPass.current;
    const now = Date.now();
    setWetness(1);
    if (w && w.layer === layerId && w.ctx === ctx) {
      w.at = now;
      return w.id;
    }
    wetPass.current = { layer: layerId, id: now, at: now, ctx };
    return now;
  };
  const dryPass = () => {
    wetPass.current = null;
    setWetness(0);
  };
  /** Survol du stylet (ou de la souris) : un repère montre où la pointe touchera. */
  const hoverRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ zoom: 1, rot: 0, px: 0, py: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [rendu, setRendu] = useState(false);
  /** Aperçu de la scène (objectif, transformation, mise au point) : éteint, l'édition reste nette et rapide ; l'export l'applique toujours. */
  const [preview, setPreview] = useState(false);
  const sceneShown = preview || rendu || bubble === 'light';
  /** Vue 3D : les couches en plaques, à leur hauteur. */
  const [view3d, setView3d] = useState<false | { start?: [number, number] }>(false);
  const [magnet, setMagnet] = useState(true);
  /** Ciseaux : le morceau se détache. Scalpel : il reste en place, lié à son objet. */
  const [blade, setBlade] = useState<'scissors' | 'scalpel'>('scissors');
  /** Compteur des pas de Consumer : fait suivre les boutons Annuler/Rétablir (l'historique vit dans une ref). */
  const [, setConsumeSteps] = useState(0);
  /** Couper › Consumer : la flamme retire le fond par pressions ; Protéger trace ce qu'il faut garder. */
  const [consumeOn, setConsumeOn] = useState(false);
  const [consumeGuard, setConsumeGuard] = useState(false);
  /** Vitesse de la flamme (×) et poids des bords et des contrastes (0..1). */
  const [consumeSpeed, setConsumeSpeed] = useState(1);
  const [consumeEdges, setConsumeEdges] = useState(0.6);
  /** Pointe de Consumer (réglée sur la roue, comme le pinceau) : taille (part du côté de l'image), forme, rotation ; et lissage du bord à la validation. */
  const [consumeSize, setConsumeSize] = useState(0.012);
  const [consumeTip, setConsumeTip] = useState<'round' | 'flat' | 'triangle'>('round');
  const [consumeRot, setConsumeRot] = useState(0);
  const [consumeSmooth, setConsumeSmooth] = useState(0.15);
  const consume = useRef<{
    layer: string;
    key: string;
    F: ConsumeField;
    /** Aperçu (taille de la grille) et son tampon de pixels. */
    img: HTMLCanvasElement;
    data: ImageData;
    /** Pression en cours : foyer, horloge, point de la page, appui et vitesse. */
    press: { p: Press; last: number; start: number; at: Pt; force: number; rate: number } | null;
    /** Trait de protection en cours. */
    trace?: { start: Pt; guard: boolean };
    history: { burnt: Uint8Array; guard: Uint8Array }[];
    /** Pas annulés, à rétablir (vidé au geste suivant). */
    future: { burnt: Uint8Array; guard: Uint8Array }[];
    /** Pas à rétablir d'avant le geste en cours : rendus si le geste est abandonné (second doigt). */
    futureKept?: { burnt: Uint8Array; guard: Uint8Array }[];
    /** Pas du document annulés après ceux de Consumer : Rétablir les refait d'abord. */
    docSteps?: number;
    t0: number;
    raf: number;
    cool?: number;
    recog?: 'busy';
    /** Personnes détectées d'office : en cours, ou nombre de pixels de la grille qu'elles couvrent. */
    people?: 'busy' | number;
    /** Change à chaque annulation ou reprise : une reconnaissance lancée avant ne s'applique plus. */
    gen: number;
  } | null>(null);
  /** Détection des contours de l'image sélectionnée : critère et seuil (0..1). */
  const [edgeMode, setEdgeMode] = useState<EdgeMode>('both');
  const [edgeThreshold, setEdgeThreshold] = useState(0.35);
  const [edgeSmooth, setEdgeSmooth] = useState(0.4);
  const [modePick, setModePick] = useState(false);
  /** Bulle ouverte de l'outil Bords. */
  const [epop, setEpop] = useState<string | null>(null);
  /** Élément peint, ses réglages (gardés élément par élément) et l'outil qui le tire quand il en a plusieurs. */
  const [element, setElement] = useState<string>('aquarelle');
  const [elParams, setElParams] = useState(startParams);
  const [elTool, setElTool] = useState<Partial<Record<string, string>>>({});
  const elDef = elementOf(element, elements);
  const elP = paramsOf(elParams, elDef);
  const elToolDef = elDef.tools?.find((t) => t.key === elTool[elDef.id]) ?? elDef.tools?.[0];
  /** Icône du bouton Décorer : l'outil (pinceau, rouleau, tampon) + une goutte vide (aquarelle) ou pleine (acrylique) ; autres éléments : leur propre icône. */
  const decorDrop = elDef.base === 'acrylic' ? 'drop-solid' : elDef.base === 'aquarelle' ? 'drop' : null;
  const decorTool = tool === 'stamp' ? 'stamp' : elToolDef?.key === 'roller' ? 'brush-roller' : 'brush';
  const decorFace = decorDrop ? `${decorTool}+${decorDrop}` : tool === 'stamp' ? 'stamp' : elDef.icon;
  /** Moteur qui calcule le trait : celui de l'élément, ou de l'outil choisi. */
  const brushKind: BrushKind = elToolDef?.brush ?? elDef.brush;
  /** Passe fraîche de l'élément en cours (aquarelle, acrylique, bombe), et son contexte : changer d'élément ou d'outil la sèche. */
  const wetKind = elDef.pass === false ? null : passKind({ brush: brushKind, matter: elDef.matter });
  const wetCtx = `${elDef.id}|${elToolDef?.key ?? ''}`;
  /** Outils de dépôt de l'élément : ses pinceaux, plus le tampon pour les peintures qui s'impriment. */
  const depositTools: Array<{ key: string; icon: string; label: string; hint?: string }> = [
    ...(elDef.tools?.map((t) => ({ key: t.key, icon: t.icon, label: t.label, hint: t.hint })) ?? [{ key: 'brush', icon: 'brush', label: 'Pinceau' }]),
    ...(STAMPABLE.includes(elDef.base) ? [{ key: 'stamp', icon: 'stamp', label: 'Tampon', hint: 'Imprimer ou semer un motif' }] : []),
  ];
  /** Barre latérale : réglages sur deux colonnes quand une seule ne tient pas dans la hauteur. */
  const sideRef = useRef<HTMLElement>(null);
  const paramsRef = useRef<HTMLDivElement>(null);
  const [sideTwo, setSideTwo] = useState(false);
  const [sideOdd, setSideOdd] = useState(0);
  useLayoutEffect(() => {
    const fit = () => {
      const side = sideRef.current;
      const pr = paramsRef.current;
      if (!side || !pr) return;
      const items = [...pr.children].filter((c) => getComputedStyle(c).position !== 'absolute') as HTMLElement[];
      // hauteur sur une seule colonne, curseurs à leur taille naturelle (indépendante du mode courant)
      const vs = Math.max(64, Math.min(100, (window.innerHeight - 640) / 2));
      const one = items.reduce((h, c) => h + (c.classList.contains('vslider') ? vs : c.offsetHeight), 0) + 8 * Math.max(0, items.length - 1);
      // le reste de la barre, actions comptées sur une colonne (sinon passer sur deux colonnes la raccourcit et l'on oscille)
      const acts = side.querySelector('.side-actions') as HTMLElement | null;
      const actKids = acts ? ([...acts.children] as HTMLElement[]) : [];
      const actsOne = actKids.reduce((h, c) => h + c.offsetHeight, 0) + 8 * Math.max(0, actKids.length - 1);
      const rest = side.offsetHeight - pr.offsetHeight - (acts?.offsetHeight ?? 0) + actsOne;
      // place libre entre la barre d'outils et le bas de l'écran
      // place libre sous le haut de la barre des réglages
      const room = window.innerHeight - side.getBoundingClientRect().top - 12;
      const two = items.length > 2 && one + rest > room;
      if (two !== sideTwo) setSideTwo(two);
      // nombre impair : la case vide va en haut, la grille se remplit depuis le bas
      if (items.length % 2 !== sideOdd) setSideOdd(items.length % 2);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  /** Forme de la brosse et son angle (radians), auquel s'ajoute la rotation du crayon. */
  const [brushTip, setBrushTip] = useState<BrushTip>('round');
  const [brushRot, setBrushRot] = useState(0);
  /** Inclinaison réglée à la main sur la roue du pinceau : la touche s'allonge dans cette direction, comme un crayon couché. */
  const [brushTilt, setBrushTilt] = useState<[number, number]>([0, 0]);
  const growTimer = useRef(0);
  /** Couleur glissée depuis la palette (position écran). */
  const [dragGuide, setDragGuide] = useState<{ i: number; x: number; y: number } | null>(null);
  /** Objets en surbrillance pendant le glisser d'une couleur (ceux qu'elle colorera). */
  const colorAim = useRef<{ i: number; ids: string[] } | null>(null);
  /** Assistant de l'outil multicouche (baguette magique). */
  const [wizard, setWizard] = useState(false);
  /** Onglet de l'assistant demandé depuis un emplacement des attributs. */
  const [wizardTab, setWizardTab] = useState<{ t?: 'support' | 'coat' | 'depth' | 'edge'; n: number }>({ n: 0 });
  /** Onglet de la palette demandé depuis les attributs (toucher la teinte). */
  // `open` : l'entrée dont la boîte doit s'ouvrir dans cet onglet (une pastille des attributs lâchée sur une boîte)
  const [palTabReq, setPalTabReq] = useState<{ t: PalTab; n: number; open?: string } | undefined>();
  const palOpenReq = palTabReq?.open ? { id: palTabReq.open, n: palTabReq.n } : undefined;
  const palOpened = () => setPalTabReq((r) => (r?.open ? { t: r.t, n: r.n } : r));
  /** La couleur de la barre d'outils tenue : départ du doigt, glisser commencé. */
  const guideDrag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  // le doigt qui glisse depuis la couleur ne fait ni défiler ni rebondir la page (et n'avale pas le toucher suivant)
  const guideBtn = useCallback((el: HTMLButtonElement | null) => {
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);
  /** Bulle ouverte de l'outil Transformer : style, guide du style, effets, guide d'effet. */
  const [tpop, setTpop] = useState<string | null>(null);
  const [fxFocus, setFxFocus] = useState<number | null>(null);
  useEffect(() => {
    setFxFocus(null);
    setTpop(null);
  }, [selected]);
  const trashRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const [trashHot, setTrashHot] = useState(false);
  const dupRef = useRef<HTMLButtonElement>(null);
  const [dupHot, setDupHot] = useState(false);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [toast, setToastRaw] = useState<string | null>(null);
  // dialogue du ＋ : onglet ouvert (gardé d'une ouverture à l'autre), sections rechargées après un dépôt, et
  // ouverture « en passant » pendant un glisser venu de la palette (sa bulle reste montée, le glisser continue)
  const [addTab, setAddTabRaw] = useState<AddTab>(() => {
    try {
      const t = localStorage.getItem('ftd-atelier-addtab') as AddTab | null;
      return t && ADD_TABS.some(([k]) => k === t) ? t : 'biblio';
    } catch {
      return 'biblio';
    }
  });
  const setAddTab = (v: AddTab) => {
    setAddTabRaw(v);
    try {
      localStorage.setItem('ftd-atelier-addtab', v);
    } catch {
      /* stockage indisponible */
    }
  };
  const [libReload, setLibReload] = useState(0);
  const [libPeek, setLibPeek] = useState(false);
  const [libDrag, setLibDrag] = useState(false);
  // un retrait peut se rétablir depuis le message (même effet que Annuler)
  const [toastUndo, setToastUndo] = useState(false);
  /** Un nouveau message ne garde pas le bouton Rétablir du précédent. */
  const setToast = (m: string | null) => {
    setToastRaw(m);
    setToastUndo(false);
  };
  /** Verrou : la tentative de modifier un objet verrouillé secoue la page et fait clignoter le cadenas. */
  const [lockHit, setLockHit] = useState(0);
  const [lockFx, setLockFx] = useState(false);
  useEffect(() => {
    if (!lockHit) return;
    // l'effet repart de zéro à chaque nouvel essai
    setLockFx(false);
    const a = requestAnimationFrame(() => setLockFx(true));
    const b = window.setTimeout(() => setLockFx(false), 650);
    return () => {
      cancelAnimationFrame(a);
      window.clearTimeout(b);
    };
  }, [lockHit]);
  const denyLock = () => {
    setLockHit((n) => n + 1);
    try {
      navigator.vibrate?.(30);
    } catch {
      /* pas de vibration */
    }
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => {
        setToast(null);
        setToastUndo(false);
      },
      toastUndo ? 4000 : 1800,
    );
    return () => clearTimeout(t);
  }, [toast]);

  const f = formatOf(doc.formatId);
  // les calculs d'ancrage suivent la densité du document ouvert
  /** Repères (type et densité) : un réglage global des Préférences, les mêmes pour tous les documents. */
  const [reperes, setReperesRaw] = useState<{ frame: AnchorFrame; density: number }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('ftd-atelier-reperes') ?? 'null') as { frame?: AnchorFrame; density?: number } | null;
      return { frame: v?.frame && v.frame !== 'grid' ? v.frame : 'repartition', density: v?.density ?? DEFAULT_DENSITY };
    } catch {
      return { frame: 'repartition', density: DEFAULT_DENSITY };
    }
  });
  const setReperes = (v: { frame: AnchorFrame; density: number }) => {
    setReperesRaw(v);
    try {
      localStorage.setItem('ftd-atelier-reperes', JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  };
  setAnchorDensity(reperes.density);
  setGuideFrame(reperes.frame);
  setAnchorFrames(doc);
  /** Points d'accroche par défaut (Préférences) : pour les compositions qui n'ont pas les leurs. */
  const [defaultPoints, setDefaultPointsRaw] = useState<AnchorExtras>(() => {
    try {
      return JSON.parse(localStorage.getItem('ftd-atelier-points') ?? 'null') ?? {};
    } catch {
      return {};
    }
  });
  const setDefaultPoints = (v: AnchorExtras) => {
    setDefaultPointsRaw(v);
    try {
      localStorage.setItem('ftd-atelier-points', JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  };
  // points d'accroche : un réglage global, dans les Préférences (ceux qu'une ancienne composition gardait sont ignorés)
  setAnchorExtras(defaultPoints);
  /** Couleurs caractéristiques des repères (marges, points) : préférence de l'atelier, par-dessus les couleurs d'origine. */
  const [markColors, setMarkColorsRaw] = useState(loadMarkColors);
  setMarkColors(markColors);
  const changeMarkColors = (c: Partial<Record<MarkKind, string>>) => {
    setMarkColorsRaw(c);
    saveMarkColors(c);
  };
  /** Repères toujours visibles : préférence de l'atelier, gardée d'une séance à l'autre. */
  const [guidesOn, setGuidesOnRaw] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ftd-atelier-guides') ?? 'null') ?? { on: false, color: '#7a5cff' };
    } catch {
      return { on: false, color: '#7a5cff' };
    }
  });
  const setGuidesOn = (v: { on: boolean; color: string }) => {
    setGuidesOnRaw(v);
    try {
      localStorage.setItem('ftd-atelier-guides', JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  // transformation page → écran (pixels CSS)
  // sous la barre, les onglets des publications (et sur téléphone la pastille annuler/rétablir) : la page se place dessous
  const top = rendu ? 0 : TOP;
  // mise en page : le tiroir des gabarits du fil d'Ariane (à la place de la charte) ; ouvert, la page entière tient au-dessus de lui
  const [layoutOpen, setLayoutOpen] = useState(false);
  /** Hauteur du tiroir de la charte (ou de la mise en page), pour poser l'onglet des attributs au-dessus. */
  const [charteH, setCharteH] = useState(0);
  const below = layoutOpen ? charteH : 0;
  const fit = Math.min((vp.w - (rendu ? 24 : vp.w < 560 ? 84 : 150)) / f.width, (vp.h - top - below - 24) / f.height);
  const viewMatrix = (v: View) =>
    new DOMMatrix()
      .translate(vp.w / 2 + v.px, top + (vp.h - top - below) / 2 + v.py)
      .rotate((v.rot * 180) / Math.PI)
      .scale(fit * v.zoom)
      .translate(-f.width / 2, -f.height / 2);
  const matrix = useMemo(() => viewMatrix(view), [vp, view, fit, f, top, below]);
  /**
   * Pendant le geste à deux doigts, l'image déjà peinte est seulement déplacée (transformation CSS,
   * faite par la carte graphique) ; la page n'est repeinte qu'au lâcher, à la nouvelle vue.
   */
  const previewView = (next: View | null) => {
    const c = canvasRef.current;
    if (!c) return;
    if (!next) {
      c.style.transform = '';
      return;
    }
    const t = viewMatrix(next).multiply(matrix.inverse());
    c.style.transformOrigin = '0 0';
    c.style.transform = `matrix(${t.a},${t.b},${t.c},${t.d},${t.e},${t.f})`;
  };
  const toPage = (cx: number, cy: number) => {
    // vue montrée : celle de l'aperçu de molette s'il y en a un, pas encore repeinte
    const shown = wheelView.current ?? flushedView.current;
    const p = (shown ? viewMatrix(shown) : matrix).inverse().transformPoint(new DOMPoint(cx, cy));
    return { x: p.x, y: p.y };
  };
  const scale = fit * view.zoom;
  /** Place réellement visible à l'écran : entre la barre du haut, les barres posées à gauche et à droite (outils, réglages, hauteur) et l'éditeur d'objet en bas. */
  const freeArea = () => {
    let [left, right] = [12, vp.w - 12];
    for (const el of document.querySelectorAll('.side')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.left + r.width / 2 < vp.w / 2) left = Math.max(left, r.right + 12);
      else right = Math.min(right, r.left - 12);
    }
    const bottom = (document.querySelector('aside.coupe')?.getBoundingClientRect().top ?? vp.h) - 12;
    return { left, top: top + 12, w: Math.max(80, right - left), h: Math.max(80, bottom - top - 12) };
  };
  /** Vue qui place la boîte b (coordonnées de la page, tournée de rot) au centre de la place libre, remplie à la part fill. */
  const frameView = (b: { cx: number; cy: number; w: number; h: number }, rot: number, a: number, fill: number): View => {
    const area = freeArea();
    const ew = Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a));
    const eh = Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a));
    const zoom = Math.max(0.3, Math.min(6, (Math.min(area.w / ew, area.h / eh) * fill) / fit));
    const k = fit * zoom;
    const [dx, dy] = [(b.cx - f.width / 2) * k, (b.cy - f.height / 2) * k];
    const [c, sn] = [Math.cos(rot), Math.sin(rot)];
    const [rx, ry] = [dx * c - dy * sn, dx * sn + dy * c];
    return { zoom, rot, px: area.left + area.w / 2 - vp.w / 2 - rx, py: area.top + area.h / 2 - (top + (vp.h - top) / 2) - ry };
  };
  /** Recadre la vue sur un objet : il remplit la place libre entre les barres et l'éditeur d'objet. */
  const zoomOn = (l: Layer) => {
    const b = layerBox(l, f);
    fitted.current = false;
    setView((v) => frameView(b, v.rot, (l.rot ?? 0) + v.rot, 0.8));
  };
  /** Vue « page entière » : la page tient dans la place réellement visible (éditeur d'objet ouvert compris). */
  const pageView = () => frameView({ cx: f.width / 2, cy: f.height / 2, w: f.width, h: f.height }, 0, 0, 1);
  const fitPage = () => {
    fitted.current = true;
    setView(pageView());
  };
  /** Bord gauche des bulles posées à gauche (format, composition, aide au positionnement) : juste après les barres de gauche (réglages, hauteur, outils), pour ne jamais passer dessous. */
  const [bubbleLeft, setBubbleLeft] = useState(0);
  useLayoutEffect(() => {
    if (bubble !== 'format' && bubble !== 'projects' && bubble !== 'composition') return;
    let x = 0;
    for (const el of document.querySelectorAll('.side')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.left + r.width / 2 < vp.w / 2) x = Math.max(x, Math.round(r.right));
    }
    if (x !== bubbleLeft) setBubbleLeft(x);
  });
  /** La vue montre la page entière : elle se réajuste quand la place visible change (éditeur d'objet ouvert ou fermé, barres, fenêtre). */
  const fitted = useRef(true);
  useLayoutEffect(() => {
    if (!fitted.current) return;
    const refit = () => {
      if (!fitted.current) return;
      const pv = pageView();
      setView((v) => (Math.abs(v.zoom - pv.zoom) < 1e-3 && Math.abs(v.px - pv.px) < 0.5 && Math.abs(v.py - pv.py) < 0.5 && !v.rot ? v : pv));
    };
    refit();
    // l'éditeur d'objet s'ouvre en glissant et change de hauteur selon la section choisie
    let ro: ResizeObserver | null = null;
    const id = requestAnimationFrame(() => {
      refit();
      const el = document.querySelector('aside.coupe');
      if (!el) return;
      ro = new ResizeObserver(refit);
      ro.observe(el);
    });
    return () => {
      cancelAnimationFrame(id);
      ro?.disconnect();
    };
  }, [vp.w, vp.h, tool, selected, rendu, f.width, f.height, lefty]);

  const lastTap = useRef<{ t: number; id?: string; x: number; y: number } | null>(null);
  const dotAt = useRef(0);
  // --- état des gestes en cours ---
  /** Rendu de la scène déjà calculé pour ce document (la vue peut bouger sans le refaire). */
  const lookCache = useRef<{ doc: Doc; c: HTMLCanvasElement; s: number; t: number } | null>(null);
  /**
   * Page déjà peinte, en pixels d'écran, gardée pendant un tracé de geste (forme au doigt, lasso) : rien ne change sur la
   * page tant que le doigt trace, seul le fil du tracé avance ; on recolle l'image au lieu de repeindre tous les objets
   * (une voiture, des ombres floues…) à chaque point. Une image qui finit de charger la périme.
   */
  const pageCache = useRef<{ key: unknown[]; c: HTMLCanvasElement } | null>(null);
  const pageEpoch = useRef(0);
  const onPageImage = useCallback(() => {
    pageEpoch.current++;
    redraw();
  }, [redraw]);
  /** L'aperçu est-il demandé en ce moment (bouton, boîte Scène, plein écran) : un calcul en attente s'annule sinon. */
  const lookWanted = useRef(false);
  const lookTimer = useRef<number | undefined>(undefined);
  /** Calcule l'aperçu de la scène pour ce document, un peu après le dernier changement (un seul calcul par arrêt). */
  const scheduleLook = (doc: Doc, ff: Format, s: number) => {
    clearTimeout(lookTimer.current);
    lookTimer.current = window.setTimeout(() => {
      // un doigt ou le stylet est encore posé : on attend qu'il se lève (le calcul figerait le geste)
      if ((live.current.kind && live.current.kind !== 'view') || pointers.current.size) return scheduleLook(doc, ff, s);
      const d = docRef.current;
      if (!lookWanted.current || d !== doc || !sceneOn(d)) return;
      const W = Math.max(2, Math.round(ff.width * s));
      const H = Math.max(2, Math.round(ff.height * s));
      const old = lookCache.current?.c;
      const full = document.createElement('canvas');
      full.width = W;
      full.height = H;
      // sans transformation en pixels, l'objectif passe par la carte graphique : le tampon peut y rester aussi
      const bx = full.getContext('2d', { willReadFrequently: !!lookOn(d)?.fx })!;
      bx.setTransform(W / ff.width, 0, 0, H / ff.height, 0, 0);
      drawLayers(bx, d, ff, {
        scale: s,
        onImage: () => {
          lookCache.current = null;
          redraw();
        },
        posed: true,
      });
      drawLampTint(bx, d, ff);
      applySceneLook(full, d, ff);
      if (old) old.width = 0;
      lookCache.current = { doc: d, c: full, s, t: textEpoch() };
      redraw();
    }, 220);
  };
  const live = useRef<{
    kind: 'paint' | 'cut' | 'consume' | 'move' | 'resize' | 'rotate' | 'pivot' | 'view' | 'swash' | 'mold' | 'bump' | 'sketch' | null;
    /** Relief en cours de sculpture : hauteurs de travail et dernière touche (pixels de la carte). */
    bump?: { w: number; h: number; H: Float32Array; at: [number, number]; level?: number };
    /** Outil Modeler : découpe de départ et découpe d'origine, en pixels de travail. */
    base?: Ring[];
    pristine?: Ring[];
    /** Modeler : instant du départ du geste (forme qui se plie). */
    t0?: number;
    /** Prolongement de lettre en cours de tracé. */
    sw?: Swash;
    /** Modelage du contour en cours. */
    mold?: Mold;
    /** Coin opposé (coordonnées de la couche) tenu fixe pendant un agrandissement. */
    opp?: { u: number; v: number };
    /** Rotation en cours : dernier point du doigt (lignes de repère). */
    now?: Pt;
    /** Agrandissement centré (objet posé sur son point d'ancrage). */
    centered?: boolean;
    /** Agrandissement depuis le centre (Maj) : le point qui reste fixe. */
    fixed?: Pt;
    pins?: Layer['pins'];
    layer?: string;
    stroke?: Stroke;
    wet?: HTMLCanvasElement;
    /** Encre qui déborde : fenêtre du canevas humide dans la boîte de la couche, et sa cible de peinture. */
    win?: Win;
    wtg?: Target;
    drawn?: number;
    /** Semis de tampons en cours : la silhouette des empreintes déjà posées. */
    ink?: InkLive;
    /** Ramures : repeinture du trait entier attendue à la prochaine image (une par image, pas une par mouvement du stylet). */
    branchFrame?: number;
    lasso?: Pt[];
    /** Ciseaux partis de l'extérieur de la forme choisie : un chemin qui la sépare en morceaux. */
    path?: boolean;
    start?: { x: number; y: number };
    orig?: Layer;
    /** Objets solidaires de la couche tenue, dans leur état de départ. */
    mates?: Layer[];
    last?: { x: number; y: number; t: number; p: number };
    /** Point d'ancrage aimanté pendant un déplacement, avec sa sorte (sa couleur). */
    /** Accroche en cours : l'ancrage visé, et le point de l'objet qui s'y pose (décalage depuis le centre). */
    snap?: { x: number; y: number; kind: MarkKind; anchor: Layer['anchor']; grip?: Layer['grip']; ox: number; oy: number } | null;
    /** Contours aimantés (unités du format) et indices des points aimantés. */
    grid?: EdgeGrid | null;
    snapped?: number[];
    /** Mode ligne : le tracé est figé jusqu'à cet indice, une ligne droite part de là jusqu'à la pointe. */
    lineAt?: number;
    /** Forme reconnue (rond, carré…) : le contour est figé jusqu'au lâcher. */
    shaped?: boolean;
    /** Tracé de geste (sans outil, glissé sur le fond) : ses points dans la page, et le tracé lu quand la pointe s'est arrêtée au bout. */
    page?: Pt[];
    gest?: GestureRead;
    /** Tracé de geste commencé avec Maj : en lasso, il ajoute au choix au lieu de le remplacer. */
    lassoAdd?: boolean;
    /** Ce que le tracé a touché en partant (la surface de fond, ou rien) : choisi au lever si ce n'était ni forme ni lasso. */
    bg?: string | null;
    /** Tracé parti sur un objet verrouillé : un simple toucher le choisit au lever, comme un toucher ordinaire (Maj compris). */
    lockTap?: { id: string; shift: boolean };
  }>({ kind: null });
  /** Ramures : le trait entier repeint sur le canevas du geste (dans sa fenêtre quand l'encre déborde). */
  const repaintBranch = (L: typeof live.current, tg: Target) => {
    if (!L.wet || !L.stroke) return;
    const wx = L.wet.getContext('2d')!;
    wx.clearRect(0, 0, L.wet.width, L.wet.height);
    paintStroke(wx, L.win ? inWin(L.stroke, L.win) : L.stroke, docRef.current.guides, tg);
  };
  // pointe immobile 2 s pendant une découpe : passage en ligne droite (puis un nouveau coin à chaque arrêt)
  const cutStill = useRef<{ timer: number; x: number; y: number } | null>(null);
  const armCutStill = (x: number, y: number) => {
    if (cutStill.current) clearTimeout(cutStill.current.timer);
    cutStill.current = {
      x,
      y,
      timer: window.setTimeout(() => {
        const L = live.current;
        if (L.kind !== 'cut' || !L.lasso?.length || L.shaped) return;
        // découpe intérieure refermée : on reconnaît la forme dessinée
        if (!L.path && L.lineAt === undefined && isClosed(L.lasso)) {
          const r = recognize(L.lasso);
          navigator.vibrate?.(10);
          if (r) {
            L.lasso = r.pts;
            L.snapped = [];
            L.shaped = true;
            setToast(`${r.name} : levez la pointe pour découper`);
          } else {
            setToast('Forme non reconnue : continuez à main levée');
            armCutStill(x, y);
          }
          redraw();
          return;
        }
        const first = L.lineAt === undefined;
        if (first) {
          // tout le tracé devient une droite, du point de départ à la pointe
          const end = L.lasso[L.lasso.length - 1]!;
          L.lasso = [L.lasso[0]!, end];
          L.snapped = (L.snapped ?? []).filter((i) => i === 0);
          L.lineAt = 1;
        } else L.lineAt = L.lasso.length;
        navigator.vibrate?.(10);
        setToast(first ? 'Droite depuis le départ : levez la pointe pour couper' : 'Coin posé : nouvelle ligne');
        redraw();
        armCutStill(x, y);
      }, 2000),
    };
  };
  const stopCutStill = () => {
    if (cutStill.current) clearTimeout(cutStill.current.timer);
    cutStill.current = null;
  };
  // Sans outil, la trajectoire appuyée sur le fond est soumise à la reconnaissance de forme : un arrêt de la pointe lance la
  // recherche, et sans relâcher, on glisse de côté pour choisir dans le menu défilant des formes compatibles (aperçu posé en direct).
  // Relâcher garde le choix ; relevée sans arrêt, le tracé s'efface : rien n'est peint, pas de confusion avec un trait de pinceau.
  const sketch = useRef<Pt[] | null>(null);
  const paintStill = useRef<{ timer: number; x: number; y: number } | null>(null);
  const stopPaintStill = () => {
    if (paintStill.current) clearTimeout(paintStill.current.timer);
    paintStill.current = null;
  };
  /** Menu des formes proposées pour un tracé reconnu : ce qui est posé à sa place, et où la pointe s'est arrêtée (abscisse écran). */
  const [gestMenu, setGestMenuState] = useState<{ read: GestureRead; kinds: string[]; placed: string[]; picked: string | null; x0: number } | null>(null);
  const gestMenuRef = useRef(gestMenu);
  const setGestMenu = (M: typeof gestMenu) => {
    gestMenuRef.current = M;
    setGestMenuState(M);
  };
  /** Lasso : choisit les éléments dont le centre est dans le tracé (Maj : les ajoute au choix en cours). */
  const lassoPick = (pts: Pt[], add: boolean): boolean => {
    const items = doc.layers
      .filter((l) => l.visible && l.kind !== 'surface')
      .map((l) => {
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const R of maskRings(l, f)) for (const q of R) [x0, y0, x1, y1] = [Math.min(x0, q.x), Math.min(y0, q.y), Math.max(x1, q.x), Math.max(y1, q.y)];
        if (!Number.isFinite(x0)) {
          const b = layerBox(l, f);
          return { id: l.id, x: b.cx, y: b.cy };
        }
        return { id: l.id, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      });
    const hit = lassoed(pts, items);
    if (!hit.length) return false;
    // chaque élément vient avec son ensemble, comme au toucher
    const ids = new Set<string>(add ? pickedOf(doc).map((l) => l.id) : []);
    for (const id of hit) {
      const l = doc.layers.find((x) => x.id === id)!;
      ids.add(id);
      for (const m of matesOf(doc, l)) ids.add(m.id);
    }
    const main = add && selected && ids.has(selected) ? selected : hit[hit.length - 1]!;
    choose([...ids], main);
    setToast(ids.size > 1 ? `${ids.size} éléments choisis : leurs réglages s'appliquent à chacun` : 'Élément choisi');
    setToastUndo(false);
    redraw();
    return true;
  };
  const closeGestMenu = () => {
    stopGestEdge();
    gestShift.current = 0;
    setGestMenu(null);
    sketch.current = null;
    redraw();
  };
  const armPaintStill = (x: number, y: number) => {
    stopPaintStill();
    if (gesturePause <= 0) return;
    paintStill.current = {
      x,
      y,
      timer: window.setTimeout(() => {
        const L = live.current;
        if (L.kind !== 'sketch' || !L.page || L.page.length < 6) return;
        const g = readGesture(L.page);
        const kinds = rankGenerators(GESTURE_GENS, g).map((c) => c.gen.kind);
        if (!kinds.length) {
          setToast('Tracé non reconnu');
          setToastUndo(false);
          return;
        }
        L.gest = g;
        navigator.vibrate?.(10);
        // la plus pertinente est posée tout de suite ; glisser de côté sans relâcher en choisit une autre
        gestShift.current = 0;
        stopGestEdge();
        pickGesture(kinds[0]!, { read: g, kinds, placed: [], picked: null, x0: x });
      }, gesturePause),
    };
  };
  /** Pas (pixels d'écran) d'une case du menu à l'autre quand on glisse sans relâcher. */
  const GEST_STEP = 56;
  /** Pas le plus court : en deçà, le doigt tremble d'une forme à l'autre. */
  const GEST_STEP_MIN = 18;
  /** Bande du bord de l'écran où le doigt arrêté fait défiler le menu (pixels). */
  const GEST_EDGE = 32;
  /** Cases gagnées en gardant le doigt au bord de l'écran (le menu continue de défiler). */
  const gestShift = useRef(0);
  const gestEdge = useRef<{ timer: number; dir: number; x: number } | null>(null);
  const stopGestEdge = () => {
    if (gestEdge.current) clearInterval(gestEdge.current.timer);
    gestEdge.current = null;
  };
  /** Case du menu sous le doigt : glisser de côté sans relâcher, le pas resserré quand la place manque ; au bord de l'écran, le menu continue de défiler. */
  const gestIndex = (x: number) => {
    const M = gestMenuRef.current!;
    const room = window.innerWidth - 12 - M.x0;
    const step = M.kinds.length > 1 ? Math.max(GEST_STEP_MIN, Math.min(GEST_STEP, room / (M.kinds.length - 1 + 0.5))) : GEST_STEP;
    const raw = 1 + Math.round((x - M.x0) / step);
    // le décalage gagné au bord est rogné aux extrémités : revenir en arrière répond tout de suite
    gestShift.current = Math.max(-raw, Math.min(M.kinds.length - raw, gestShift.current));
    return Math.max(0, Math.min(M.kinds.length, raw + gestShift.current));
  };
  const gestSlide = (x: number) => {
    const M = gestMenuRef.current;
    if (!M) return;
    const i = gestIndex(x);
    pickGesture(i ? M.kinds[i - 1]! : null);
    const dir = x > window.innerWidth - GEST_EDGE ? 1 : x < GEST_EDGE ? -1 : 0;
    if (!dir) return stopGestEdge();
    if (gestEdge.current?.dir === dir) {
      gestEdge.current.x = x;
      return;
    }
    stopGestEdge();
    const E = { dir, x, timer: 0 };
    E.timer = window.setInterval(() => {
      const M2 = gestMenuRef.current;
      if (!M2) return stopGestEdge();
      gestShift.current += E.dir;
      const j = gestIndex(E.x);
      navigator.vibrate?.(5);
      pickGesture(j ? M2.kinds[j - 1]! : null);
    }, 320);
    gestEdge.current = E;
  };
  /** Pose la forme choisie à la place du tracé (ou rien : `kind` nul). Chaque choix s'annule. */
  const pickGesture = (kind: string | null, M0?: NonNullable<typeof gestMenu>) => {
    const M = M0 ?? gestMenuRef.current;
    if (!M || (M0 === undefined && M.picked === kind)) return;
    const gen = kind ? GESTURE_GENS.find((g) => g.kind === kind) : undefined;
    let parts: Layer[] = [];
    if (gen?.fromGesture && gen.gesture) {
      const ext = extentOf(gen.gesture, M.read, edgeLines(f), MAGNET / scale);
      const { set, box: raw } = gen.fromGesture(newAnim(gen), M.read, ext);
      // la forme ne dépasse jamais le bord de la page
      const bx0 = Math.max(0, raw.x);
      const by0 = Math.max(0, raw.y);
      const box = { x: bx0, y: by0, w: Math.max(1e-3, Math.min(f.width, raw.x + raw.w) - bx0), h: Math.max(1e-3, Math.min(f.height, raw.y + raw.h) - by0) };
      const anim = withActs(newAnim(gen, set), timing);
      const m = Math.min(f.width, f.height);
      const a = anchorFor(reperes.frame, f, box.x + box.w / 2, box.y + box.h / 2);
      // les bouts accrochés aux marges sont tenus : ils suivent la marge au changement de format ; un bout libre garde sa place relative
      const pins = Object.keys(ext.pins).length ? ext.pins : undefined;
      const layer: Layer = { id: uid(), name: gen.name, kind: 'shape', anchor: a.anchor, dx: a.dx, dy: a.dy, w: box.w / m, h: box.h / m, guide, anim, height: 0.04, visible: true, strokes: [], ...(pins ? { pins } : {}) };
      const group = uid();
      const n = doc.guides.length || 1;
      parts = gen.parts?.length
        ? gen.parts.map((pt, i) => ({ ...layer, id: i ? uid() : layer.id, name: `${gen.name} · ${pt.name}`, anim: { ...anim, part: pt.id, set: group }, guide: (guide + (pt.tint ?? 0)) % n, link: group, ...partLayer(pt), ...(i ? { pins: undefined } : {}) }))
        : [layer];
    }
    const gone = new Set(M.placed);
    // un seul pas d'annulation pour tout le choix : la première pose l'inscrit, les changements suivants le complètent
    const apply = (d: Doc) => ({ ...d, layers: [...d.layers.filter((l) => !gone.has(l.id)), ...parts] });
    if (M0) update(apply);
    else setDoc(apply);
    setGestMenu({ ...M, placed: parts.map((x) => x.id), picked: kind });
    // le tracé reste visible tant que rien n'est posé à sa place
    sketch.current = kind ? null : M.read.pts;
    setSelected(parts[0]?.id ?? null);
    redraw();
  };
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const gesture = useRef<{ view: View; c: { x: number; y: number }; d: number; a: number; next?: View; c3?: { x: number; y: number } } | null>(null);
  const tap = useRef<{ n: number; t0: number; moved: boolean } | null>(null);
  const lampDrag = useRef<number | null>(null);
  /** Souris : molette enfoncée, on fait glisser la feuille. */
  const midPan = useRef<{ id: number; x: number; y: number; px: number; py: number } | null>(null);
  // doigt gardé posé sur un objet : il se solidarise avec celui du dessous
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const stopHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  // assemblage réussi : bond, liseré et teinte passagère sur les objets liés
  const linkFx = useRef<{ ids: string[]; t0: number } | null>(null);
  const flashLink = (ids: string[]) => {
    linkFx.current = { ids, t0: performance.now() };
    const tick = () => {
      redraw();
      if (linkFx.current && performance.now() - linkFx.current.t0 < LINK_FX_MS) requestAnimationFrame(tick);
      else {
        linkFx.current = null;
        redraw();
      }
    };
    requestAnimationFrame(tick);
  };
  const matesOf = (d: Doc, l: Layer) => (l.link ? d.layers.filter((x) => x.link === l.link && x.id !== l.id) : []);
  /** Les éléments choisis (l'élément principal en premier) et leurs identifiants. */
  const picked = pickedOf(doc);
  const pickedIds = new Set(picked.map((l) => l.id));

  // --- dessin ---
  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    // repeinte pendant un geste de vue : l'aperçu reste aligné sur la vue en cours
    flushedView.current = null;
    const pending = gesture.current?.next ?? wheelView.current;
    previewView(pending ?? null);
    // durée d'une image : le dessin, puis la peinture du canevas, faite à l'image suivante (elle la retarde)
    const t0 = performance.now();
    let js = 0;
    queueMicrotask(() => (js = performance.now() - t0));
    requestAnimationFrame((t1) =>
      requestAnimationFrame((t2) => {
        const paint = Math.max(0, t2 - t1 - 17);
        drawCost.current = 0.6 * drawCost.current + 0.4 * (js + paint);
        noteRender(js, paint);
      }),
    );
    c.width = Math.round(vp.w * dpr);
    c.height = Math.round(vp.h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const m0 = new DOMMatrix().scale(dpr).multiply(matrix);
    ctx.setTransform(m0);
    // ombre de la page
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 24 * dpr;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, f.width, f.height);
    ctx.restore();
    drawChecker(ctx, f);
    const L = live.current;
    const wet = L.kind === 'paint' && L.wet && L.layer ? { id: L.layer, canvas: L.wet, win: L.win } : undefined;
    const burning = L.kind === 'paint' && L.stroke?.brush === 'burn' && L.layer ? { id: L.layer, stroke: L.stroke } : undefined;
    // pendant la lecture d'une animation, la page se redessine à chaque image, sans l'aperçu de la scène
    const bonesView = animated && animMode && bonesOn;
    const look = sceneShown && sceneOn(doc) && !(animated && animMode && animPlay) && !bonesView;
    const busy = !!L.kind && L.kind !== 'view';
    const hit = lookCache.current;
    const lookS = Math.min(scale * dpr, 2400 / Math.max(f.width, f.height));
    lookWanted.current = look;
    // la page ouverte : sa lampe reste celle que lisent les découpes faites hors du dessin (incision, contours…)
    setLitScene(doc, f);
    if (look && !busy && hit?.doc === doc && hit.s === lookS && hit.t === textEpoch())
      ctx.drawImage(hit.c, 0, 0, f.width, f.height);
    else if (look && !busy && hit && hit.doc.layers === doc.layers && hit.doc.guides === doc.guides && hit.doc.formatId === doc.formatId) {
      // seule la scène ou la vue a changé : l'aperçu précédent reste en place pendant que le nouveau se calcule
      ctx.drawImage(hit.c, 0, 0, f.width, f.height);
      scheduleLook(doc, f, lookS);
    } else {
      // édition : la page nette, sans objectif, transformation ni flou de mise au point ;
      // l'aperçu (s'il est allumé) se calcule une fois le geste fini
      const focus = !rendu && (tool === 'paint' || tool === 'stamp' || tool === 'mold') ? (selected ?? undefined) : undefined;
      const keep = L.kind === 'sketch' && !wet && !burning && !(animated && animMode && animPlay);
      const key = [doc, f, c.width, c.height, m0.a, m0.b, m0.c, m0.d, m0.e, m0.f, view.rot, focus, bonesView, textEpoch(), fillEpoch(), pageEpoch.current];
      const P = pageCache.current;
      if (keep && P && P.key.length === key.length && P.key.every((x, i) => x === key[i])) {
        // l'image gardée contient déjà l'ombre de la page et le damier : elle remplace le canevas (sinon l'ombre se double)
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.drawImage(P.c, 0, 0);
        ctx.setTransform(m0);
      } else {
        drawLayers(ctx, sceneless(doc), f, { scale: scale * dpr, rot: view.rot, onImage: onPageImage, progressive: true, wet, burning, posed: true, bones: bonesView, focus });
        drawLampTint(ctx, doc, f);
        if (keep) {
          const k = P?.c.width === c.width && P.c.height === c.height ? P.c : document.createElement('canvas');
          k.width = c.width;
          k.height = c.height;
          const kx = k.getContext('2d')!;
          kx.drawImage(c, 0, 0);
          pageCache.current = { key, c: k };
        } else pageCache.current = null;
      }
      if (look && !busy) scheduleLook(doc, f, lookS);
      else if (!look) {
        lookCache.current = null;
        clearTimeout(lookTimer.current);
      }
    }
    if (rendu) return;
    const px = 1 / scale;
    // lampe : visible et déplaçable sur la feuille tant que son panneau est ouvert
    if (bubble === 'light') {
      const lp = lampOf(doc);
      const X = lp.x * f.width;
      const Y = lp.y * f.height;
      ctx.save();
      ctx.setLineDash([4 * px, 5 * px]);
      ctx.strokeStyle = 'rgba(227,168,60,0.8)';
      ctx.lineWidth = 1.5 * px;
      ctx.beginPath();
      ctx.moveTo(X, Y);
      ctx.lineTo(f.width / 2, f.height / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const R = (10 + lp.z * 8) * px;
      ctx.shadowColor = lp.color;
      ctx.shadowBlur = 18 * dpr;
      ctx.fillStyle = lp.color;
      ctx.strokeStyle = '#e3a83c';
      ctx.lineWidth = 2.5 * px;
      ctx.beginPath();
      ctx.arc(X, Y, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(X + Math.cos(a) * (R + 4 * px), Y + Math.sin(a) * (R + 4 * px));
        ctx.lineTo(X + Math.cos(a) * (R + 10 * px), Y + Math.sin(a) * (R + 10 * px));
        ctx.stroke();
      }
      ctx.restore();
    }
    // sélection : découpe en pointillés ; verrouillé, l'objet ne montre ni cadre ni poignées (on dessine par-dessus)
    const sel = doc.layers.find((l) => l.id === selected);
    if (sel && sel.kind !== 'surface' && L.kind !== 'cut' && !sel.locked) {
      ctx.save();
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.strokeStyle = '#7a5cff';
      ctx.stroke(maskPath2D(sel, f));
      // les autres éléments choisis (pièces de l'ensemble, éléments ajoutés avec Maj) : pointillés plus fins ;
      // une pièce de l'ensemble laissée hors du choix (Maj) : pointillés pâles
      ctx.lineWidth = 1.2 * px;
      ctx.setLineDash([3 * px, 4 * px]);
      for (const m of picked.slice(1)) if (m.visible && m.kind !== 'surface') ctx.stroke(maskPath2D(m, f));
      ctx.strokeStyle = 'rgba(122,92,255,0.35)';
      ctx.lineWidth = 1 * px;
      ctx.setLineDash([2 * px, 5 * px]);
      for (const m of matesOf(doc, sel)) if (m.visible && !pickedIds.has(m.id)) ctx.stroke(maskPath2D(m, f));
      ctx.restore();
      if ((tool === 'move' || isEdit(tool)) && L.kind !== 'move') {
        // pendant un geste, le cadre suit les éléments emportés ; sinon il entoure le choix
        const h = handlesOf(sel, L.kind === 'resize' || L.kind === 'rotate' || L.kind === 'pivot' ? doc.layers.filter((x) => L.mates?.some((m) => m.id === x.id)) : frameMates(sel));
        if (h.k.u0 < -1e-6 || h.k.v0 < -1e-6 || h.k.u1 > 1 + 1e-6 || h.k.v1 > 1 + 1e-6) {
          // cadre de l'ensemble : un rectangle en pointillés autour de tout le choix
          const c = [localToPage(sel, f, h.k.u0, h.k.v0), localToPage(sel, f, h.k.u1, h.k.v0), localToPage(sel, f, h.k.u1, h.k.v1), localToPage(sel, f, h.k.u0, h.k.v1)];
          ctx.save();
          ctx.strokeStyle = 'rgba(122,92,255,0.6)';
          ctx.lineWidth = 1 * px;
          ctx.setLineDash([4 * px, 4 * px]);
          ctx.beginPath();
          c.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
        const r = sel.rot ?? 0;
        const ex = { x: Math.cos(r), y: Math.sin(r) };
        const ey = { x: -Math.sin(r), y: Math.cos(r) };
        // ligne de rotation : du centre de rotation à la poignée
        ctx.save();
        ctx.strokeStyle = 'rgba(122,92,255,0.7)';
        ctx.lineWidth = 1.4 * px;
        ctx.setLineDash([4 * px, 4 * px]);
        ctx.beginPath();
        ctx.moveTo(h.pivot.x, h.pivot.y);
        ctx.lineTo(h.rot.x, h.rot.y);
        ctx.stroke();
        ctx.restore();
        // pendant la rotation : la direction de départ, la direction courante et l'arc parcouru
        if (L.kind === 'rotate' && L.start && L.now) {
          const P = h.pivot;
          const R = Math.hypot(h.rot.x - P.x, h.rot.y - P.y);
          const a0 = Math.atan2(L.start.y - P.y, L.start.x - P.x);
          const a1 = Math.atan2(L.now.y - P.y, L.now.x - P.x);
          ctx.save();
          ctx.lineWidth = 1.4 * px;
          ctx.strokeStyle = 'rgba(122,92,255,0.45)';
          ctx.beginPath();
          ctx.moveTo(P.x, P.y);
          ctx.lineTo(P.x + Math.cos(a0) * R, P.y + Math.sin(a0) * R);
          ctx.stroke();
          // horizontale et verticale de la page, pour se repérer
          ctx.setLineDash([2 * px, 5 * px]);
          ctx.beginPath();
          ctx.moveTo(P.x - R, P.y);
          ctx.lineTo(P.x + R, P.y);
          ctx.moveTo(P.x, P.y - R);
          ctx.lineTo(P.x, P.y + R);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = '#7a5cff';
          ctx.lineWidth = 2 * px;
          ctx.beginPath();
          ctx.moveTo(P.x, P.y);
          ctx.lineTo(P.x + Math.cos(a1) * R, P.y + Math.sin(a1) * R);
          ctx.stroke();
          let d = a1 - a0;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          ctx.fillStyle = 'rgba(122,92,255,0.14)';
          ctx.beginPath();
          ctx.moveTo(P.x, P.y);
          ctx.arc(P.x, P.y, R * 0.45, a0, a0 + d, d < 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        // coins : triangles calés dans l'angle, les côtés le long des bords
        ctx.strokeStyle = '#7a5cff';
        ctx.lineWidth = 2 * px;
        ctx.fillStyle = '#fff';
        ctx.lineJoin = 'round';
        const g = 3 * px;
        const len = 18 * px;
        for (const c of h.corners) {
          const A = { x: c.q.x + (ex.x * c.sx + ey.x * c.sy) * g, y: c.q.y + (ex.y * c.sx + ey.y * c.sy) * g };
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          ctx.lineTo(A.x - ex.x * c.sx * len, A.y - ex.y * c.sx * len);
          ctx.lineTo(A.x - ey.x * c.sy * len, A.y - ey.y * c.sy * len);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // centre de rotation : mire
        ctx.save();
        ctx.lineWidth = 1.6 * px;
        ctx.strokeStyle = '#7a5cff';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(h.pivot.x, h.pivot.y, 7 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(h.pivot.x - 11 * px, h.pivot.y);
        ctx.lineTo(h.pivot.x + 11 * px, h.pivot.y);
        ctx.moveTo(h.pivot.x, h.pivot.y - 11 * px);
        ctx.lineTo(h.pivot.x, h.pivot.y + 11 * px);
        ctx.stroke();
        ctx.restore();
        // poignée de rotation : pastille pleine avec une flèche courbe
        ctx.fillStyle = '#7a5cff';
        ctx.beginPath();
        ctx.arc(h.rot.x, h.rot.y, 10 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6 * px;
        ctx.beginPath();
        ctx.arc(h.rot.x, h.rot.y, 5 * px, -Math.PI * 0.9, Math.PI * 0.4);
        ctx.stroke();
      }
    }
    // couleur en train d'être glissée : les objets qui la prendront au lâcher, en surbrillance
    if (colorAim.current) {
      const ids = new Set(colorAim.current.ids);
      const hue = guideColor(doc.guides[colorAim.current.i], 0.5);
      ctx.save();
      for (const m of doc.layers.filter((x) => ids.has(x.id) && x.visible)) {
        const path = maskPath2D(m, f);
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = hue;
        ctx.fill(path, 'evenodd');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4 * px;
        ctx.stroke(path);
        ctx.strokeStyle = '#7a5cff';
        ctx.lineWidth = 2 * px;
        ctx.stroke(path);
      }
      ctx.restore();
    }
    // assemblage : l'ensemble bondit, s'entoure d'un liseré et se teinte un instant
    if (linkFx.current) {
      const t = Math.min(1, (performance.now() - linkFx.current.t0) / LINK_FX_MS);
      const ids = new Set(linkFx.current.ids);
      const group = doc.layers.filter((x) => ids.has(x.id) && x.visible);
      if (group.length) {
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (const m of group) {
          const bb = pageBounds(m, f);
          x0 = Math.min(x0, bb.x0);
          y0 = Math.min(y0, bb.y0);
          x1 = Math.max(x1, bb.x1);
          y1 = Math.max(y1, bb.y1);
        }
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        // bond amorti : gonfle puis revient avec un petit rebond
        const k = 1 + 0.07 * Math.sin(t * Math.PI * 2.5) * (1 - t);
        const fade = 1 - t;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(k, k);
        ctx.translate(-cx, -cy);
        for (const m of group) {
          const path = maskPath2D(m, f);
          ctx.fillStyle = `rgba(122,92,255,${0.28 * fade})`;
          ctx.fill(path, 'evenodd');
          ctx.strokeStyle = `rgba(122,92,255,${0.9 * fade})`;
          ctx.lineWidth = (2 + 4 * fade) * px;
          ctx.stroke(path);
        }
        // cadre commun : les objets ne font plus qu'un
        const pad = 10 * px;
        ctx.setLineDash([8 * px, 5 * px]);
        ctx.lineDashOffset = -t * 60 * px;
        ctx.lineWidth = 2 * px;
        ctx.strokeStyle = `rgba(122,92,255,${fade})`;
        ctx.beginPath();
        ctx.roundRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad, 12 * px);
        ctx.stroke();
        ctx.restore();
      }
    }
    // contours détectés dans l'image sélectionnée : pointillés en couleur complémentaire
    // masqués pendant un déplacement ou un geste de vue : seulement pour découper
    if (tool === 'cut' && magnet && !consumeOn && sel && (L.kind === null || L.kind === 'cut')) {
      const m = edgesFor(sel);
      if (m) {
        const b = layerBox(sel, f);
        // tracés à part, puis gardés seulement là où la couche est visible :
        // dans sa découpe, dans la page, et pas sous les couches posées dessus
        const o = overlayRef.current ?? (overlayRef.current = document.createElement('canvas'));
        o.width = c.width;
        o.height = c.height;
        const ox = o.getContext('2d')!;
        ox.setTransform(m0);
        ox.strokeStyle = '#ffffff';
        ox.lineWidth = 1.6 * px;
        ox.setLineDash([4 * px, 4 * px]);
        const lines = new Path2D();
        for (const ch of m.chains) {
          for (let i = 0; i < ch.length; i += 2) {
            const q = localToPage(sel, f, ch[i]!, ch[i + 1]!);
            if (i) lines.lineTo(q.x, q.y);
            else lines.moveTo(q.x, q.y);
          }
        }
        ox.stroke(lines);
        ox.globalCompositeOperation = 'destination-in';
        ox.fill(maskPath2D(sel, f), 'evenodd');
        ox.fillRect(0, 0, f.width, f.height);
        ox.globalCompositeOperation = 'destination-out';
        for (const l of coveringLayers(sel)) ox.fill(maskPath2D(l, f), 'evenodd');
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'difference';
        ctx.globalAlpha = 0.85;
        ctx.drawImage(o, 0, 0);
        ctx.restore();
      }
    }
    // Consumer : ce qui a brûlé en damier, les braises au front, le protégé en vert ; la durée de la pression autour de la pointe
    const CS = consume.current;
    if (tool === 'cut' && consumeOn && CS && sel && CS.layer === sel.id) {
      ctx.save();
      ctx.clip(maskPath2D(sel, f), 'evenodd');
      const M = layerMatrix(sel, f);
      ctx.transform(M.a, M.b, M.c, M.d, M.e, M.f);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(CS.img, 0, 0, 1, 1);
      ctx.restore();
      const P = CS.press;
      if (P) {
        const held = consumeNow() - P.start;
        const R = 30 * px;
        // l'empreinte de la pointe, en vraie grandeur
        const cl = doc.layers.find((x) => x.id === CS.layer);
        if (cl) {
          const bb = layerBox(cl, f);
          const rr = consumeSize * Math.max(bb.w, bb.h);
          // tracée sur la page : l'angle réglé (écran) moins la rotation de la vue
          const [co, si] = [Math.cos(consumeRot - view.rot), Math.sin(consumeRot - view.rot)];
          const pt = (u: number, v: number) => [P.at.x + (u * co - v * si) * rr, P.at.y + (u * si + v * co) * rr] as const;
          ctx.save();
          ctx.lineWidth = 1.5 * px;
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath();
          if (consumeTip === 'round') ctx.arc(P.at.x, P.at.y, rr, 0, Math.PI * 2);
          else {
            const poly: Array<[number, number]> = consumeTip === 'flat' ? [[-1, -0.22], [1, -0.22], [1, 0.22], [-1, 0.22]] : [[0, -1], [0.866, 0.5], [-0.866, 0.5]];
            poly.forEach(([u, v], i) => (i ? ctx.lineTo(...pt(u, v)) : ctx.moveTo(...pt(u, v))));
            ctx.closePath();
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 5 * px;
        ctx.strokeStyle = 'rgba(29,27,34,0.35)';
        ctx.beginPath();
        ctx.arc(P.at.x, P.at.y, R, 0, Math.PI * 2);
        ctx.stroke();
        // un tour par seconde ; un point par seconde pleine
        ctx.strokeStyle = '#ff8a1f';
        ctx.beginPath();
        ctx.arc(P.at.x, P.at.y, R, -Math.PI / 2, -Math.PI / 2 + (held % 1) * Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ff8a1f';
        for (let i = 0; i < Math.min(12, Math.floor(held)); i++) {
          const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(P.at.x + Math.cos(a) * (R + 9 * px), P.at.y + Math.sin(a) * (R + 9 * px), 2.6 * px, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.font = `600 ${12 * px}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3 * px;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        const label = `${held.toFixed(1).replace('.', ',')} s`;
        ctx.strokeText(label, P.at.x, P.at.y - R - 20 * px);
        ctx.fillStyle = '#1d1b22';
        ctx.fillText(label, P.at.x, P.at.y - R - 20 * px);
        ctx.restore();
      }
    }
    // tracé de geste (sans outil) : un fil léger, qui ne laisse rien sur la page
    if (sketch.current && sketch.current.length > 1) {
      ctx.save();
      ctx.lineWidth = 2.5 * px;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([8 * px, 6 * px]);
      ctx.strokeStyle = L.gest || gestMenuRef.current ? 'rgba(122,92,255,0.95)' : 'rgba(29,27,34,0.55)';
      ctx.beginPath();
      sketch.current.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.stroke();
      ctx.restore();
    }
    // ancrages pendant un déplacement, et tant que le réglage d'ancrage est ouvert :
    // chaque point et chaque ligne a sa couleur caractéristique (marks.ts)
    // emplacements du gabarit : tiroir de la mise en page ouvert, ou un objet déplacé (celui visé ressort)
    if (layoutG && (layoutOpen || L.kind === 'move')) {
      const mv = L.kind === 'move' ? doc.layers.find((x) => x.id === L.layer) : undefined;
      const mb = mv && layerBox(mv, f);
      drawZones(ctx, layoutG, layoutRef?.p, f, px, mv && mb ? zoneAt(layoutG, layoutRef?.p, f, mv.kind, mb.cx, mb.cy) : undefined);
    }
    if (L.kind === 'move' || L.kind === 'resize' || bubble === 'format' || guidesOn.on) {
      ctx.save();
      ctx.globalAlpha = 0.7;
      // la marge des repères : un cadre pointillé, dedans ou autour de la page
      if (hasMargins(docMargins(doc))) {
        const { l, r, t, b } = marginOf(f);
        ctx.strokeStyle = markColor('margin');
        ctx.lineWidth = 1.2 * px;
        ctx.setLineDash([6 * px, 5 * px]);
        ctx.strokeRect(l * f.width, t * f.height, f.width * (1 - l - r), f.height * (1 - t - b));
        ctx.setLineDash([]);
      }
      // la zone d'intérêt : un second cadre, dans la marge
      if (hasZone()) {
        const { l, r, t, b } = zoneOf(f);
        ctx.strokeStyle = markColor('zone');
        ctx.lineWidth = 1.2 * px;
        ctx.setLineDash([2 * px, 4 * px]);
        ctx.strokeRect(l * f.width, t * f.height, f.width * (1 - l - r), f.height * (1 - t - b));
        ctx.setLineDash([]);
      }
      ctx.lineWidth = 1 * px;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      for (const a of anchorsOf(reperes.frame, f)) {
        ctx.fillStyle = markColor(anchorKind(reperes.frame, a.id));
        ctx.beginPath();
        ctx.arc(a.x * f.width, a.y * f.height, 3.5 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      // l'objet déplacé (ou choisi) : ses bords tenus prennent la couleur de leur ligne, son contour celle de son point
      const held = L.kind === 'move' || L.kind === 'resize' ? doc.layers.find((x) => x.id === L.layer) : sel && sel.kind !== 'surface' ? sel : undefined;
      // pendant un agrandissement, les bords qui touchent une ligne de page, de marge ou de zone d'intérêt sont montrés en direct
      const heldPins = held && L.kind === 'resize' ? pinsOf(held, f, 1.5 / scale) : held?.pins;
      if (held && heldPins) drawHeldEdges(ctx, held, heldPins, f, px);
      // agrandissement depuis le centre (Maj) : le point fixe
      if (L.kind === 'resize' && L.fixed) {
        const { x, y } = L.fixed;
        const r = 7 * px;
        ctx.save();
        ctx.lineCap = 'round';
        for (const [w, col] of [
          [4, 'rgba(255,255,255,0.9)'],
          [1.8, 'rgba(20,16,30,0.85)'],
        ] as const) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w * px;
          ctx.beginPath();
          ctx.moveTo(x - r, y);
          ctx.lineTo(x + r, y);
          ctx.moveTo(x, y - r);
          ctx.lineTo(x, y + r);
          ctx.stroke();
        }
        ctx.restore();
      }
      // pendant un déplacement : les points de l'objet qui peuvent s'accrocher (centre, sommets, milieux des côtés)
      if (held && L.kind === 'move') {
        const bb = pageBounds(held, f);
        ctx.save();
        ctx.lineWidth = 1.5 * px;
        for (const g of objectGrips(defaultPoints)) {
          const x = (bb.x0 + bb.x1) / 2 + g.x * (bb.x1 - bb.x0);
          const y = (bb.y0 + bb.y1) / 2 + g.y * (bb.y1 - bb.y0);
          const r = 3.2 * px;
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.strokeStyle = 'rgba(20,16,30,0.6)';
          ctx.beginPath();
          ctx.rect(x - r, y - r, 2 * r, 2 * r);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (held && L.kind === 'move' && L.snap) {
        const c = markColor(L.snap.kind);
        const path = maskPath2D(held, f);
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 5 * px;
        ctx.stroke(path);
        ctx.strokeStyle = c;
        ctx.lineWidth = 2.5 * px;
        ctx.stroke(path);
        for (const [w, col] of [
          [5, 'rgba(255,255,255,0.85)'],
          [2.5, c],
        ] as const) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w * px;
          ctx.beginPath();
          ctx.arc(L.snap.x, L.snap.y, 11 * px, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(L.snap.x, L.snap.y, 4 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // tracé des ciseaux
    if (L.kind === 'cut' && L.lasso && L.lasso.length > 1) {
      ctx.save();
      ctx.lineWidth = 2 * px;
      ctx.setLineDash([7 * px, 5 * px]);
      ctx.strokeStyle = '#1d1b22';
      ctx.fillStyle = 'rgba(122,92,255,0.12)';
      if (L.path) {
        ctx.beginPath();
        L.lasso.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.stroke();
      } else {
        tracePath(ctx, L.lasso);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      if (L.lineAt !== undefined && L.lasso[L.lineAt - 1]) {
        // départ fixe de la ligne droite
        const q = L.lasso[L.lineAt - 1]!;
        ctx.save();
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#7a5cff';
        ctx.lineWidth = 2 * px;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 6 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const z = L.lasso[L.lasso.length - 1]!;
        ctx.fillStyle = '#7a5cff';
        ctx.beginPath();
        ctx.arc(z.x, z.y, 4 * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (L.snapped?.length) {
        ctx.fillStyle = '#7a5cff';
        for (const i of L.snapped) {
          const q = L.lasso[i];
          if (!q) continue;
          ctx.beginPath();
          ctx.arc(q.x, q.y, 2.2 * px, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });

  // --- helpers de couches ---
  const layerAt = (x: number, y: number) => {
    // les pièces découpées par un masque se dessinent au-dessus de lui : le toucher suit le même ordre
    const ord = clippedOrder(doc.layers);
    for (let i = ord.length - 1; i >= 0; i--) {
      const l = ord[i]!;
      if (!l.visible || l.front) continue;
      const rings = maskRings(l, f);
      // surface inversée : la plaque se touche, la fenêtre laisse passer jusqu'aux objets du dessous
      if (invertOf(l)) {
        // un ensemble inversé n'a qu'une plaque : aucune de ses fenêtres ne la touche
        const holes = invertMates(l, doc.layers).filter((m) => m.visible);
        if (x >= 0 && y >= 0 && x <= f.width && y <= f.height && !holes.some((m) => insideRings(m === l ? rings : maskRings(m, f), x, y))) return l;
        continue;
      }
      // pièce découpée par un masque de son ensemble : hors de la découpe du masque, le doigt passe au travers
      const clippers = clippersOf(l, doc.layers);
      if (clippers.length && !insideClippers(clippers, f, x, y, (m) => maskRings(m, f))) continue;
      // le bord ajouté (contour d'un titre…) fait partie de l'objet : le toucher le choisit
      const out = l.kind === 'surface' ? 0 : borderOut(l, f);
      // un masque qui perce se prend par ses lettres, même vides : c'est là qu'on le voit
      if (insideRings(rings, x, y) || (out > 0 && nearRings(rings, x, y, out))) return l;
    }
    return null;
  };
  /** Repère où se peint une couche : la plaque pour le cache d'une surface inversée, la couche elle-même sinon. */
  const paintGeo = (l: Layer) => (invertOf(l) ? plateFor(l, doc.layers, f, doc.guides) : l);
  /** Pièce inversée d'un ensemble dont le contour passe au plus près de (x, y) : celle que l'on modèle. */
  const nearestMate = (l: Layer, x: number, y: number) => {
    let best = l;
    let bd = Infinity;
    for (const m of invertMates(l, doc.layers)) {
      if (!m.visible) continue;
      const d = ringsDistance(maskRings(m, f), x, y);
      if (d < bd) [best, bd] = [m, d];
    }
    return best;
  };
  const toLocal = (l: Layer, x: number, y: number) => pageToLocal(l, f, x, y);
  /** Point de la surface sous le doigt : sur une forme qui se plie (aile qui bat), là où il est posé sur la forme au repos. */
  const toSurface = (l: Layer, x: number, y: number) => {
    const q = pageToLocal(l, f, x, y);
    const w = surfaceWarp(l);
    return w ? unwarp(meshOf(w), q.x, q.y) : q;
  };
  /**
   * Nouvelle découpe d'une forme qui se plie (oiseau qui bat des ailes), tracée sur la forme de l'instant : elle est
   * ramenée sur la forme au repos et la forme garde son animation. Sans effet sur les autres formes.
   */
  const carve = (l: Layer, patch: Partial<Layer>, t?: number): Partial<Layer> => {
    if (!patch.cut || !l.anim || l.text || !generatorOf(l.anim)?.warp || generatorOf(l.anim)?.on || (l.cut && !l.anim.carved)) return patch;
    const next = { ...l, ...patch };
    const cut = restCut(next, patch.cut, t);
    // modelée : la boîte s'ajuste à la forme au repos (qui peut dépasser celle de l'instant)
    return { ...patch, cut, anim: { ...l.anim, carved: 1 }, ...(next.molded ? refit({ ...next, cut }, f, cut) : {}) };
  };
  /** Copie des éléments choisis (l'ensemble entier par défaut), décalée, posée juste au-dessus. */
  const duplicate = (id: string | null = selected, src: Doc = doc) => {
    const me = src.layers.find((x) => x.id === id);
    if (!me || me.kind === 'surface') return;
    const group = pickedOf(src, id).filter((x) => x.kind !== 'surface');
    // chaque ensemble copié garde ses liens entre ses pièces copiées, sous un nouveau nom de groupe
    const links = new Map<string, string>();
    for (const g of group) if (g.link && group.filter((x) => x.link === g.link).length > 1 && !links.has(g.link)) links.set(g.link, uid());
    const ids = new Map(group.map((g) => [g.id, uid()]));
    // la copie d'un sticker en pièces est un autre sticker : ses pièces se règlent entre elles, pas avec l'original
    const sets = new Map<string, string>();
    const reset = (a: Layer['anim']) => (a && typeof a.set === 'string' ? { anim: { ...a, set: sets.get(a.set) ?? (sets.set(a.set, uid()), sets.get(a.set)!) } } : {});
    const copies = group.map((g) => ({ ...structuredClone(g), id: ids.get(g.id)!, name: `${g.name} (copie)`, dx: g.dx + 0.03, dy: g.dy + 0.03, pins: undefined, role: undefined, link: g.link ? links.get(g.link) : undefined, ...reset(g.anim) }));
    update((d) => {
      const at = Math.max(...group.map((g) => d.layers.findIndex((x) => x.id === g.id)));
      const layers = [...d.layers];
      layers.splice(at + 1, 0, ...copies);
      return { ...d, layers };
    });
    // la copie est choisie comme l'était l'original
    if (picks) choose([...ids.values()], ids.get(me.id)!);
    else setSelected(ids.get(me.id)!);
    setToast(group.length > 1 && (!me.link || group.some((g) => g.link !== me.link)) ? `${group.length} éléments dupliqués` : `« ${me.name} » dupliqué`);
  };
  /** Une couleur lâchée en (x, y) : l'objet visé sur la page ou dans le volet des attributs la prend comme fond. */
  /** L'objet sous un point de l'écran : sur la page, ou la ligne visée du volet des attributs (sinon l'objet ouvert). */
  const layerAtScreen = (x: number, y: number): Layer | undefined => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return undefined;
    if (el.closest('aside.coupe')) {
      const row = el.closest('[data-layer]') as HTMLElement | null;
      return doc.layers.find((x) => x.id === (row?.dataset.layer ?? selected));
    }
    if (el.tagName === 'CANVAS') {
      const q = toPage(x, y);
      return layerAt(q.x, q.y) ?? undefined;
    }
    return undefined;
  };
  /** Ce qu'une couleur lâchée en (x, y) colorerait : l'ensemble de la pièce visée, ou la pièce seule avec Maj ; null sur un réglage des attributs. */
  const colorTargets = (x: number, y: number): string[] | null => {
    const under = document.elementFromPoint(x, y) as HTMLElement | null;
    if (under?.closest('.ap-ecard, .cp-attrs, [data-tint-zone], [data-tint], aside.coupe [data-drop^="edge-"]')) return null;
    const l = layerAtScreen(x, y);
    if (!l || l.kind === 'photo') return null;
    const group = colorGroup(l);
    return group.length > 1 ? group.map((m) => m.id) : [l.id];
  };
  /**
   * Ce qu'une couleur déposée sur `l` colore : les éléments choisis si `l` en fait partie, sinon tout son
   * ensemble ; avec Maj, la pièce seule.
   */
  const colorGroup = (l: Layer) => {
    if (shiftNow.current) return [];
    const ok = (x: Layer) => (x.kind !== 'photo' || invertOf(x)) && x.kind !== 'surface';
    // choix bâti avec Maj (même une seule pièce) : seuls les éléments choisis
    if (pickedIds.has(l.id) && (picks || picked.length > 1)) return picked.filter(ok);
    return l.link ? doc.layers.filter((x) => x.link === l.link && ok(x)) : [];
  };
  /**
   * `fresh` : revêtement d'image tout juste ajouté à la palette (le document ne le montre pas encore).
   * Une surface qui passe d'une couleur à une image, ou l'inverse, oublie son repère : l'image arrive droite, à l'échelle 1.
   */
  const dropGuide = (i: number, x: number, y: number, fresh?: Guide) => {
    setDragGuide(null);
    const gi = fresh ?? doc.guides[i];
    const nm = gi?.name;
    const isImg = (k: number) => doc.guides[k]?.type === 'image';
    const onto = (l: Layer): Partial<Layer> => ({ guide: i, ...(isImg(l.guide) !== (gi?.type === 'image') ? { grad: undefined, plateGrad: undefined } : {}) });
    // déposée sur la zone d'un réglage qui prend une teinte (plaque de bord, formulaire, boîte) : cette teinte-là ;
    // s'il y en a plusieurs, celle sous le doigt, sinon la première
    const under = document.elementFromPoint(x, y) as HTMLElement | null;
    const zone = under?.closest<HTMLElement>('.ap-ecard, .cp-attrs, [data-tint-zone]');
    const tint = under?.closest<HTMLElement>('[data-tint]') ?? zone?.querySelector<HTMLElement>('[data-tint]');
    if (tint) {
      tint.dispatchEvent(new CustomEvent('tint-drop', { detail: i }));
      tint.classList.add('dropped');
      setTimeout(() => tint.classList.remove('dropped'), 500);
      return setToast(`${tint.querySelector('.cp-dial-l')?.textContent ?? 'Teinte'} : « ${nm} »`);
    }
    const l = layerAtScreen(x, y);
    if (!l) return;
    // déposée sur un emplacement de bord des attributs : la couleur de ce bord ou de cette lueur
    const slot = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('aside.coupe [data-drop^="edge-"]')?.dataset.drop;
    if (slot === 'edge-border' || slot === 'edge-glow') {
      const k = slot === 'edge-border' ? 'border' : 'glow';
      if (!l[k]) return setToast(`Pose d’abord ${k === 'border' ? 'un bord' : 'une lueur'} : sa couleur se dépose ensuite ici`);
      patchLayer(l.id, { [k]: { ...l[k]!, guide: i } } as Partial<Layer>);
      return setToast(`${k === 'border' ? 'Le bord' : 'La lueur'} de « ${l.name} » ${gi?.type === 'image' ? 'prend le revêtement' : 'prend la couleur'} « ${nm} »`);
    }
    // une image en surface inversée : la couleur va à son cache
    if (l.kind === 'photo' && !invertOf(l)) return setToast('Une photo n’a pas de couleur de fond : peins-la ou donne-lui un style');
    // un ensemble (pièces solidaires) se colore en entier ; avec Maj, seule la pièce sous le doigt
    const group = colorGroup(l);
    if (group.length > 1) {
      const ids = new Set(group.map((x) => x.id));
      update((d) => ({ ...d, layers: d.layers.map((x) => (ids.has(x.id) ? { ...x, ...onto(x) } : x)) }));
      if (!pickedIds.has(l.id)) setSelected(l.id);
      flashLink([...ids]);
      if (!l.link || group.some((x) => x.link !== l.link)) return setToast(`Les ${ids.size} éléments choisis ${gi?.type === 'image' ? 'prennent le revêtement' : 'prennent la couleur'} « ${nm} »`);
      return setToast(`L’ensemble (${ids.size} pièces) ${gi?.type === 'image' ? 'prend le revêtement' : 'prend la couleur'} « ${nm} » : avec Maj, seule la pièce visée`);
    }
    patchLayer(l.id, onto(l));
    setSelected(l.id);
    setToast(`« ${l.name} » ${gi?.type === 'image' ? 'prend le revêtement' : 'prend la couleur'} « ${nm} »`);
  };
  /**
   * Une image lâchée en (x, y) devient-elle un revêtement ? Sur la palette (sa bulle, son bouton, la boîte d'une
   * couleur) : elle y est rangée. Sur le volet des attributs, une plaque qui prend une teinte, ou une forme ou un
   * texte de la page : elle les revêt. Ailleurs (le fond, une photo), elle se pose comme image : null.
   * `fromPage` : l'image vient de la page (un objet déplacé) ; sur la page même, elle ne fait que se déplacer.
   */
  const imageAim = (x: number, y: number, fromPage = false): 'palette' | 'coat' | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return null;
    if (el.closest('.palette-bubble, .guide-btn') || (document.querySelector('.palette-bubble') && el.closest('.color-dialog'))) return 'palette';
    if (el.closest('aside.coupe, [data-tint-zone], [data-tint]')) return 'coat';
    if (fromPage || el.tagName !== 'CANVAS') return null;
    const l = layerAtScreen(x, y);
    return l && (l.kind === 'shape' || l.kind === 'text') ? 'coat' : null;
  };
  /** Le revêtement d'une image : celui que la palette a déjà pour cette image, ou un nouveau (à ranger). */
  const imageGuide = (img: CoatSource): { i: number; g: ImageGuide; known: boolean } => {
    const at = doc.guides.findIndex((g) => g.type === 'image' && g.src === img.src);
    if (at >= 0) return { i: at, g: doc.guides[at] as ImageGuide, known: true };
    fillImage(img.src);
    const tone = imageTones.get(img.src);
    const g: ImageGuide = { name: img.name, type: 'image', src: img.src, ...(img.thumb ? { thumb: img.thumb } : {}), ...(tone ? { tone } : {}), ...(img.ar ? { ar: img.ar } : {}) };
    return { i: doc.guides.length, g, known: false };
  };
  /** Une image (bibliothèque ou page) lâchée en (x, y) : rangée dans la palette ou posée en revêtement ; false = rien de tel ici. */
  const dropImage = (img: CoatSource, x: number, y: number, fromPage = false): boolean => {
    const aim = imageAim(x, y, fromPage);
    if (!aim) return false;
    const { i, g, known } = imageGuide(img);
    if (aim === 'palette') {
      if (known) setToast(`« ${g.name} » est déjà dans la palette, parmi les revêtements`);
      else {
        update((d) => ({ ...d, guides: [...d.guides, g] }));
        setToast(`« ${g.name} » rangé dans la palette : glisse-le sur une forme, il remplace sa couleur`);
        setToastUndo(true);
      }
      setPalTabReq((r) => ({ t: 'color', n: (r?.n ?? 0) + 1 }));
      setBubble('palette');
      return true;
    }
    // le revêtement rejoint la palette sans pas d'historique à lui : annuler le dépôt le retire aussi
    if (!known) setDoc((d) => ({ ...d, guides: [...d.guides, g] }));
    dropGuide(i, x, y, g);
    return true;
  };
  /** Pendant le glisser d'une image : la cible d'un dépôt en revêtement s'éclaire. */
  const imageHot = useRef<HTMLElement | null>(null);
  const heatImage = (x: number | null, y = 0, fromPage = false) => {
    let el: HTMLElement | null = null;
    if (x !== null) {
      const aim = imageAim(x, y, fromPage);
      const under = document.elementFromPoint(x, y) as HTMLElement | null;
      if (aim === 'palette') el = under?.closest<HTMLElement>('.palette-bubble, .guide-btn, .color-dialog') ?? null;
      else if (aim === 'coat') el = under?.closest<HTMLElement>('[data-tint], aside.coupe [data-drop], aside.coupe .ap-slot, aside.coupe [data-layer], [data-tint-zone]') ?? null;
    }
    if (imageHot.current === el) return;
    imageHot.current?.classList.remove('img-hot');
    el?.classList.add('img-hot');
    imageHot.current = el;
  };
  // pendant le glisser d'une couleur : la surbrillance suit le doigt et Maj
  useEffect(() => {
    const ids = dragGuide ? colorTargets(dragGuide.x, dragGuide.y) : null;
    const next = ids && dragGuide ? { i: dragGuide.i, ids } : null;
    const prev = colorAim.current;
    if (JSON.stringify(prev) === JSON.stringify(next)) return;
    colorAim.current = next;
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragGuide, shift]);
  /** Un toucher sur un élément déjà choisi attend le lâcher : resté sur place, c'était un simple toucher. */
  const pressTap = useRef<{ id: number; x: number; y: number; t: number; then: () => void } | null>(null);
  const pressLater = useRef(0);
  /**
   * Ce qu'un toucher sur l'élément `l` fait du choix ; renvoie les éléments choisis aussitôt (ceux qu'un glisser emporte).
   * Sans Maj : l'élément avec tout son ensemble (pièces solidaires). Avec Maj : la pièce seule, puis chaque
   * toucher ajoute un élément au choix ou l'en retire.
   */
  /** Avec Maj, un glisser n'emporte les autres éléments que dans un choix de plusieurs éléments bâti avec Maj. */
  const shiftCarries = (id: string) => !!picks && picked.length > 1 && pickedIds.has(id);
  const pickOnPress = (l: Layer, withShift: boolean, e: { pointerId: number; clientX: number; clientY: number }): Layer[] => {
    const current = pickedOf(doc).map((x) => x.id);
    pressTap.current = null;
    // un masque de découpe se prend seul : on le replace sur l'ensemble qu'il découpe (Maj garde le geste habituel)
    if (!withShift && clipMaskOf(l)) {
      choose([l.id], l.id);
      return [l];
    }
    const step = pickStep({ main: selected, picks }, current, l.id, withShift);
    // Maj hors d'un choix de plusieurs éléments : un glisser garde le geste d'avant (la pièce part seule,
    // sans aimant, le choix ne change pas) ; seul un simple toucher change le choix
    if (withShift && !shiftCarries(l.id)) {
      const end = step.tap ?? step.now;
      pressTap.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        then: () => {
          if (end.picks) choose(end.picks, end.main);
          else setSelected(end.main);
          if (step.say === 'many') setToast(`${end.picks!.length} éléments choisis : les réglages s’appliquent à chacun`);
          if (step.say === 'piece') setToast(`Maj : seule la pièce « ${l.name} » est choisie`);
        },
      };
      return [l];
    }
    if (step.now.picks) choose(step.now.picks, step.now.main);
    else setSelected(step.now.main);
    const tap = step.tap;
    if (tap) pressTap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), then: () => (tap.picks ? choose(tap.picks, tap.main) : setSelected(tap.main)) };
    if (step.say === 'many') setToast(`${step.now.picks!.length} éléments choisis : les réglages s’appliquent à chacun`);
    if (step.say === 'piece') setToast(`Maj : seule la pièce « ${l.name} » est choisie`);
    return pickedOf(doc, step.now.main, step.now.picks);
  };
  /** Un simple toucher (ligne de la liste) : le choix tel qu'il est au lâcher. */
  const pickTap = (l: Layer, withShift: boolean) => {
    const step = pickStep({ main: selected, picks }, pickedOf(doc).map((x) => x.id), l.id, withShift);
    const end = step.tap ?? step.now;
    if (end.picks) choose(end.picks, end.main);
    else setSelected(end.main);
    if (step.say === 'many' && !step.tap) setToast(`${end.picks!.length} éléments choisis : les réglages s’appliquent à chacun`);
  };
  /**
   * Met à la corbeille les éléments choisis (l'ensemble entier par défaut, les seuls éléments choisis avec Maj).
   * Le fond n'est jamais supprimé. Annulable.
   */
  const removeSelection = (ids: string[] = picked.map((l) => l.id)) => {
    const gonePicked = doc.layers.filter((x) => ids.includes(x.id) && x.kind !== 'surface');
    if (!gonePicked.length) return;
    if (gonePicked.some((x) => x.locked)) return denyLock();
    const gone = new Set(gonePicked.map((l) => l.id));
    update((d) => ({ ...d, layers: d.layers.filter((x) => !gone.has(x.id) || x.kind === 'surface') }));
    if (selected && gone.has(selected)) setSelected(null);
    const first = doc.layers.find((x) => x.id === selected && gone.has(x.id)) ?? gonePicked[0]!;
    const group = first.link ? doc.layers.filter((x) => x.link === first.link) : [first];
    setToast(gone.size === 1 ? `« ${first.name} » à la corbeille` : group.length === gone.size && group.every((x) => gone.has(x.id)) ? `« ${first.name} » et ses objets solidaires à la corbeille` : `${gone.size} éléments à la corbeille`);
  };
  /** Maj + corbeille : toutes les publications repartent d'une page vierge (formats, marges, palette et campagne gardés). Annulable. */
  const resetDocument = () => {
    update((d) => {
      const n = d.targets?.length ?? 0;
      return { ...d, layers: blankDoc().layers, scene: undefined, pubs: n > 1 ? d.targets!.map((_, i) => (i === pubIndex(d) ? null : copyPage(blankDoc().layers))) : d.pubs };
    });
    // la palette reste entière : les couleurs importées ne partent pas avec les objets effacés
    pruneDue.current = false;
    forgetPaint();
    setSelected(null);
    setBubble(null);
    setToast('Document réinitialisé (Annuler le rétablit)');
  };
  /** Maj + dupliquer : la composition entière (toutes ses publications) copiée dans sa campagne, après l'enregistrement en cours. */
  const copyDocument = async () => {
    setBubble(null);
    if (!project || !online) return setToast('Copie impossible hors ligne');
    // sans l'enregistrement, la copie partirait de l'ancienne version (le message d'erreur reste affiché)
    if ((await saveNow()) === false) return;
    const m = projects.find((x) => x.id === project.id) ?? { id: project.id, title: project.title, updated: '', campaign: doc.campaign };
    await duplicateComposition({ ...m, title: project.title });
  };
  // Maj enclenchée (hors glisser d'un objet) : Dupliquer et Corbeille agissent sur tout le document
  const docKeys = shift && live.current.kind !== 'move';
  /*
   * iPad : un doigt tient Maj, un autre touche un bouton. Safari n'envoie pas de « click » tant que
   * plusieurs doigts sont posés ; le bouton agit donc au relâcher de son doigt, avec Maj telle qu'elle
   * était à l'appui (le doigt sur Maj peut se lever le premier). Le « click » qui suit est ignoré.
   */
  const shiftTapDone = useRef(0);
  const docKeysNow = useRef(docKeys);
  docKeysNow.current = docKeys;
  const shiftTap = (_key: string, act: (alt: boolean) => void) => ({
    onPointerDown: (e: RPointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch') return;
      const btn = e.currentTarget;
      const id = e.pointerId;
      const alt = docKeysNow.current;
      // dernière position connue du doigt (le relâcher n'en porte pas toujours)
      let at = { x: e.clientX, y: e.clientY };
      // la place du bouton à l'appui : Maj relâchée, la barre peut se réarranger (œil, verrou)
      const r = btn.getBoundingClientRect();
      const move = (m: PointerEvent) => {
        if (m.pointerId === id) at = { x: m.clientX, y: m.clientY };
      };
      // écouté sur la fenêtre : relâché Maj d'abord, le bouton peut s'être désactivé entre-temps
      const up = (u: PointerEvent) => {
        if (u.pointerId !== id) return;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        if (u.clientX || u.clientY) at = { x: u.clientX, y: u.clientY };
        // le doigt a glissé hors du bouton : rien
        if (u.type !== 'pointerup' || at.x < r.left - 8 || at.x > r.right + 8 || at.y < r.top - 8 || at.y > r.bottom + 8) return;
        shiftTapDone.current = performance.now();
        // après les autres réponses au relâcher (celles qui referment les bulles)
        window.setTimeout(() => act(alt), 0);
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
    },
    onClick: () => {
      if (performance.now() - shiftTapDone.current < 700) return;
      act(docKeysNow.current);
    },
  });
  /** Les objets que Maj + œil / Maj + verrou touchent : tous, sauf la surface de fond. */
  const allObjects = (d: Doc) => d.layers.filter((l) => l.kind !== 'surface' || l.front);
  /** Maj + œil : tout cacher (si un objet se voit encore), sinon tout montrer. */
  const toggleAllVisible = () => {
    const objs = allObjects(doc);
    if (!objs.length) return;
    const show = objs.every((l) => !l.visible);
    const ids = new Set(objs.map((l) => l.id));
    update((d) => ({ ...d, layers: d.layers.map((l) => (ids.has(l.id) ? { ...l, visible: show } : l)) }));
    setToast(show ? 'Tous les objets sont visibles' : 'Tous les objets sont cachés (Maj + œil les montre)');
  };
  /** Maj + verrou : tout verrouiller (si un objet est encore libre), sinon tout libérer. */
  const toggleAllLocked = () => {
    const objs = allObjects(doc);
    if (!objs.length) return;
    const lock = objs.some((l) => !l.locked);
    const ids = new Set(objs.map((l) => l.id));
    update((d) => ({ ...d, layers: d.layers.map((l) => (ids.has(l.id) ? { ...l, locked: lock } : l)) }));
    setToast(lock ? 'Tous les objets sont verrouillés' : 'Tous les objets sont déverrouillés');
  };
  const removeRef = useRef(removeSelection);
  removeRef.current = removeSelection;
  /**
   * Poignées : un triangle à chacun des quatre coins du rectangle serré de la découpe, la rotation
   * au-dessus du bord haut. Le centre de rotation est par défaut le point d'ancrage (ramené dans le cadre).
   * Avec les autres éléments choisis (`others`, l'ensemble) : le cadre entoure tout le choix, dans le repère de `l`,
   * et le centre de rotation par défaut est le milieu de ce cadre.
   */
  const handlesOf = (l: Layer, others: Layer[] = []) => {
    const k = { ...localBounds(l) };
    const group = others.filter((m) => m.id !== l.id && m.visible && m.kind !== 'surface');
    for (const m of group)
      for (const ring of maskRings(m, f))
        for (const p of ring) {
          const q = pageToLocal(l, f, p.x, p.y);
          k.u0 = Math.min(k.u0, q.x);
          k.v0 = Math.min(k.v0, q.y);
          k.u1 = Math.max(k.u1, q.x);
          k.v1 = Math.max(k.v1, q.y);
        }
    const tl = localToPage(l, f, k.u0, k.v0);
    const br = localToPage(l, f, k.u1, k.v1);
    const tr = localToPage(l, f, k.u1, k.v0);
    const bl = localToPage(l, f, k.u0, k.v1);
    const top = localToPage(l, f, (k.u0 + k.u1) / 2, k.v0);
    const r = l.rot ?? 0;
    const off = 34 / scale;
    let pv = l.pivot;
    if (!pv && group.length) pv = { u: (k.u0 + k.u1) / 2, v: (k.v0 + k.v1) / 2 };
    if (!pv) {
      const A = anchorPointOf(l, f);
      const q = pageToLocal(l, f, A.x, A.y);
      pv = { u: Math.max(k.u0, Math.min(k.u1, q.x)), v: Math.max(k.v0, Math.min(k.v1, q.y)) };
    }
    // illustration orientée : les coins s'écartent de l'anneau posé à ses pieds (il déborde la boîte entière de 5 % de
    // chaque côté, plus sa poignée de 15 px), pour que l'un ne se prenne pas pour l'autre
    const ring = ringViews(l).length >= 2;
    const o0 = localToPage(l, f, 0, 0);
    const o1 = localToPage(l, f, 1, 0);
    const W = Math.hypot(o1.x - o0.x, o1.y - o0.y);
    const ox = ring ? Math.max(0, 1.05 - k.u1, k.u0 + 0.05) * W + 44 / scale : 0;
    const oy = ring ? 16 / scale : 0;
    const [ex, ey] = [{ x: Math.cos(r), y: Math.sin(r) }, { x: -Math.sin(r), y: Math.cos(r) }];
    const out = (q: Pt, sx: number, sy: number) => ({ x: q.x + (ex.x * sx * ox + ey.x * sy * oy), y: q.y + (ex.y * sx * ox + ey.y * sy * oy) });
    const corners = [
      { q: out(tl, -1, -1), sx: -1, sy: -1, opp: { u: k.u1, v: k.v1 } },
      { q: out(tr, 1, -1), sx: 1, sy: -1, opp: { u: k.u0, v: k.v1 } },
      { q: out(br, 1, 1), sx: 1, sy: 1, opp: { u: k.u0, v: k.v0 } },
      { q: out(bl, -1, 1), sx: -1, sy: 1, opp: { u: k.u1, v: k.v0 } },
    ];
    return { k, tl, br, top, pv, corners, pivot: localToPage(l, f, pv.u, pv.v), rot: { x: top.x + Math.sin(r) * off, y: top.y - Math.cos(r) * off } };
  };
  /** Les éléments que le cadre des poignées entoure avec l'élément principal : l'ensemble choisi, sauf avec Maj (pièce seule). */
  const frameMates = (s: Layer, eventShift = false) => (shiftHeld(shiftLatch, shiftKey, eventShift) && !shiftCarries(s.id) ? [] : pickedOf(doc).slice(1));
  /** L'objet est posé sur son point d'ancrage par son centre : il s'agrandit en restant centré. */
  const centeredOnAnchor = (l: Layer) => !l.pivot && Math.abs(l.dx) < 1e-4 && Math.abs(l.dy) < 1e-4;

  /** Déplace, tourne et agrandit les objets solidaires comme la couche tenue : c' = O + R(dr)·k·(c − O). */
  const carryMates = (mates: Layer[] | undefined, O: Pt, k: number, dr: number, tx: number, ty: number) => {
    if (!mates?.length) return new Map<string, Layer>();
    const out = new Map<string, Layer>();
    for (const m of mates) {
      const b = layerBox(m, f);
      const vx = (b.cx - O.x) * k;
      const vy = (b.cy - O.y) * k;
      const cx = O.x + vx * Math.cos(dr) - vy * Math.sin(dr) + tx;
      const cy = O.y + vx * Math.sin(dr) + vy * Math.cos(dr) + ty;
      const a = anchorFor(reperes.frame, f, cx, cy);
      out.set(m.id, { ...m, w: m.w * k, h: m.h * k, rot: dr ? Math.atan2(Math.sin((m.rot ?? 0) + dr), Math.cos((m.rot ?? 0) + dr)) : m.rot, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined, pins: undefined });
    }
    return out;
  };
  /** Doigt gardé posé : l'objet descend au niveau de celui du dessous et s'y lie ; déjà lié, il se détache. */
  const solidarize = (id: string, p: Pt) => {
    const d = docRef.current;
    const me = d.layers.find((x) => x.id === id);
    if (!me) return;
    live.current = { kind: null };
    pressTap.current = null;
    setTrashHot(false);
    setDupHot(false);
    const ord = renderOrder(d.layers);
    const below = ord
      .slice(
        0,
        ord.findIndex((x) => x.id === id),
      )
      .reverse();
    const b = layerBox(me, f);
    const ok = (x: Layer) => x.visible && x.kind !== 'surface' && x.id !== me.id && (!me.link || x.link !== me.link);
    const target = below.find((x) => ok(x) && insideRings(maskRings(x, f), p.x, p.y)) ?? below.find((x) => ok(x) && insideRings(maskRings(x, f), b.cx, b.cy));
    navigator.vibrate?.(12);
    if (!target) {
      if (me.link) {
        const left = d.layers.filter((x) => x.link === me.link && x.id !== me.id);
        setDoc((dd) => ({ ...dd, layers: dd.layers.map((x) => (x.id === me.id || (left.length < 2 && x.link === me.link) ? { ...x, link: undefined } : x)) }));
        setToast(`« ${me.name} » détaché`);
        setToastUndo(true);
      } else setToast('Posez-le sur un autre objet et gardez le doigt pour les solidariser');
      redraw();
      return;
    }
    const group = target.link ?? me.link ?? uid();
    const joining = new Set([me.id, ...(me.link ? d.layers.filter((x) => x.link === me.link).map((x) => x.id) : [])]);
    // descente animée jusqu'au niveau de l'objet du dessous
    const from = new Map(d.layers.filter((x) => joining.has(x.id)).map((x) => [x.id, { h: x.height, i: x.inner ?? 0 }]));
    const to = { h: target.height, i: target.inner ?? 0 };
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 320);
      const e = 1 - (1 - t) ** 3;
      setDoc((dd) => ({
        ...dd,
        layers: dd.layers.map((x) => {
          if (x.id === target.id && !x.link) return { ...x, link: group };
          const o = from.get(x.id);
          if (!o) return x;
          const inner = o.i + (to.i - o.i) * e;
          return { ...x, link: group, height: o.h + (to.h - o.h) * e, inner: inner || undefined };
        }),
      }));
      if (t < 1) requestAnimationFrame(step);
      else flashLink([target.id, ...joining, ...d.layers.filter((x) => x.link && x.link === target.link).map((x) => x.id)]);
    };
    requestAnimationFrame(step);
    setToast(`« ${me.name} » solidaire de « ${target.name} »`);
    setToastUndo(true);
  };

  // --- pointeurs ---
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    hideHover();
    // un nouveau toucher : le choix laissé en attente par le toucher d'avant ne change plus
    window.clearTimeout(pressLater.current);
    // aperçu de molette en cours : la vue montrée est appliquée avant de toucher la page
    const flushed = flushWheel();
    (e.target as Element).setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse' && e.button === 1) {
      e.preventDefault();
      const v0 = flushed ?? view;
      midPan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, px: v0.px, py: v0.py };
      return;
    }
    // stylet posé : la paume et les doigts qui frôlent l'écran sont ignorés
    if (ignoreTouch(e.pointerType, pointers.current.values())) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    // un nouveau toucher : le rangement d'outil en attente attend de voir si c'est un double toucher
    window.clearTimeout(bgLeave.current);
    bgTap.current = null;
    // le panneau lumière reste ouvert : on règle la lampe en regardant la page
    if (bubble === 'light' && pointers.current.size === 1) {
      const q = toPage(e.clientX, e.clientY);
      const lp = lampOf(doc);
      if (Math.hypot(q.x - lp.x * f.width, q.y - lp.y * f.height) * scale < 30) {
        lampDrag.current = e.pointerId;
        return;
      }
    }
    setBubble((b) => (b === 'light' ? b : null));
    setModePick(false);
    setEpop(null);
    const touches = [...pointers.current.values()].filter((p) => p.type === 'touch');
    if (e.pointerType === 'touch' && touches.length >= 2) {
      // plusieurs doigts : on annule le geste à un doigt et on manipule la vue
      stopHold();
      stopCutStill();
      // le premier doigt a pu commencer un geste (déplacer, ou dessiner quand le doigt tient l'outil) :
      // il est retiré sans trace, l'objet revient tel qu'il était
      const L0 = live.current;
      if (swashFrame.current) cancelAnimationFrame(swashFrame.current);
      swashFrame.current = 0;
      cancelAnimationFrame(growTimer.current);
      if (L0.orig && L0.kind && ['move', 'resize', 'rotate', 'pivot', 'mold', 'swash', 'bump'].includes(L0.kind)) {
        const back = new Map([L0.orig, ...(L0.mates ?? [])].map((x) => [x.id, x]));
        setDoc((d) => ({ ...d, layers: d.layers.map((l) => back.get(l.id) ?? l) }));
        past.current.pop();
      }
      // tracé de geste en cours : il s'efface, et la forme posée en aperçu est retirée (avec son pas d'annulation)
      if (L0.kind === 'sketch') {
        stopPaintStill();
        const M = gestMenuRef.current;
        if (M?.placed.length) {
          const gone = new Set(M.placed);
          setDoc((d) => ({ ...d, layers: d.layers.filter((l) => !gone.has(l.id)) }));
          past.current.pop();
        }
        closeGestMenu();
      }
      if (L0.kind === 'consume') consumeAbort();
      live.current = { kind: 'view' };
      if (L0.kind === 'paint' || L0.kind === 'cut') redraw();
      const [a, b] = touches;
      gesture.current = {
        view: gesture.current?.next ?? view,
        c: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 },
        d: Math.hypot(b!.x - a!.x, b!.y - a!.y),
        a: Math.atan2(b!.y - a!.y, b!.x - a!.x),
      };
      tap.current = { n: touches.length, t0: tap.current?.t0 ?? performance.now(), moved: false };
      return;
    }
    if (e.pointerType === 'touch') tap.current = { n: 1, t0: performance.now(), moved: false };
    if (rendu) return;

    const p = toPage(e.clientX, e.clientY);
    // le doigt déplace, le stylet (ou la souris) utilise l'outil ; sans stylet, le doigt prend l'outil
    // le volet des attributs dispose aussi l'objet (poignées, glisser)
    const t: Tool = pointerTool(e.pointerType, fingerDraws, tool, isEdit(tool));
    const sel = doc.layers.find((l) => l.id === selected);
    // posé sur le fond, hors de la page et de tout objet, un outil actif : un simple toucher le rangera
    const offBg = tool !== 'move' && pointers.current.size === 1 && (p.x < 0 || p.y < 0 || p.x > f.width || p.y > f.height) && !layerAt(p.x, p.y);
    if (offBg) bgTap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };

    // Modeler : le contour de l'objet choisi (ou touché) suit la pointe
    if (t === 'mold' && !offBg) {
      const hit = layerAt(p.x, p.y);
      // parti près de l'objet choisi (dedans, sur son bord ou à portée de l'outil), le geste le modèle ;
      // parti sur un autre objet, loin du choisi, c'est cet autre objet qu'on modèle
      const reach = swash.r * MOLD_UNIT * Math.min(f.width, f.height) + (sel ? borderOut(sel, f) : 0);
      const nearSel = !!sel && sel.kind !== 'surface' && (invertOf(sel) ? invertMates(sel, doc.layers) : [sel]).some((m) => insideRings(maskRings(m, f), p.x, p.y) || nearRings(maskRings(m, f), p.x, p.y, reach));
      const other = hit && hit.kind !== 'surface' && hit.id !== sel?.id ? hit : null;
      // un objet posé au-dessus du choisi, touché, passe devant (une image de fond choisie par mégarde
      // ne garde pas les gestes suivants)
      const ord = renderOrder(doc.layers);
      const above = !!other && !!sel && ord.indexOf(other) > ord.indexOf(sel);
      const target0 = other && (above || !nearSel) ? other : sel && sel.kind !== 'surface' ? sel : null;
      if (!target0) return setToast('Choisis d’abord un objet à modeler');
      if (target0.locked) return denyLock();
      // ensemble inversé : un seul cache, plusieurs fenêtres ; le geste modèle la pièce dont le bord est le plus proche
      const target = invertOf(target0) ? nearestMate(target0, p.x, p.y) : target0;
      if (target.id !== selected) setSelected(target.id);
      const loc = toLocal(target, p.x, p.y);
      // Relief : on sculpte la surface (bosses, creux), le contour ne bouge pas
      if (swash.mode === 'relief') {
        const bb = layerBox(target, f);
        const cur = target.bump ? { w: target.bump.w, h: target.bump.h, H: bumpHeights(target.bump).slice() } : blankBump(bb.w, bb.h);
        update((d) => d);
        const sl = toSurface(target, p.x, p.y);
        const at: [number, number] = [sl.x * cur.w, sl.y * cur.h];
        // Niveler garde la hauteur trouvée sous la pointe au départ du geste
        const level = swash.sculpt === 'level' ? heightUnder(cur.H, cur.w, cur.h, at[0], at[1], reliefRadius(target, cur.w), reliefTip(target)) : undefined;
        live.current = { kind: 'bump', layer: target.id, orig: target, bump: { ...cur, at, level }, last: { x: e.clientX, y: e.clientY, t: performance.now(), p: pressure(e, null) } };
        sculpt(at, pressure(e, null));
        return;
      }
      const [x, y] = localToPx(target, loc.x, loc.y);
      const pr = pressure(e, null);
      const U = unitPx(target);
      update((d) => d);
      live.current = {
        kind: 'mold',
        layer: target.id,
        orig: target,
        // une forme qui se plie (aile qui bat) : le geste se reporte sur la forme au repos telle qu'elle était à son départ
        t0: animTime(),
        base: currentPx(target),
        pristine: pristinePx(target),
        mold:
          swash.mode === 'orn'
            ? { pts: [], r: 0, orn: { pts: [[x, y, pr]], w: (swash.w ?? (target.text ? swashWidth(target.text.weight) * 0.8 : 0.08)) * U, end: 'fine', ...ornNib(target) } }
            : { pts: [[x, y]], r: swash.r * U, k: swash.k ?? 1, ...(swash.tip && swash.tip !== 'round' ? { tip: swash.tip, rot: (swash.rot ?? 0) - view.rot - (target.rot ?? 0) } : {}) },
        last: { x: e.clientX, y: e.clientY, t: performance.now(), p: pr },
      };
      return;
    }

    // Prolonger : le trait part d'une lettre et devient une partie du texte
    if (swash.on && !offBg && (tool === 'move' || isEdit(tool)) && sel?.kind === 'text' && sel.text) {
      if (sel.locked) return denyLock();
      const loc = toLocal(sel, p.x, p.y);
      const pr = pressure(e, null);
      update((d) => d);
      live.current = {
        kind: 'swash',
        layer: sel.id,
        // copie légère : le texte garde ses modelages tels quels, déjà calculés
        orig: { ...sel },
        ...(swash.mode === 'orn'
          ? {
              mold: {
                pts: [],
                r: 0,
                orn: {
                  pts: [[...swashPoint(sel.text, loc.x, loc.y), pr] as [number, number, number]],
                  w: swash.w ?? swashWidth(sel.text.weight) * 0.8,
                  end: 'fine',
                  ...ornNib(sel),
                },
              },
            }
          : swash.mode === 'mold'
            ? { mold: { pts: [swashPoint(sel.text, loc.x, loc.y)], r: swash.r, k: swash.k ?? 1, ...(swash.tip && swash.tip !== 'round' ? { tip: swash.tip, rot: (swash.rot ?? 0) - view.rot - (sel.rot ?? 0) } : {}) } }
            : { sw: { pts: [[...swashPoint(sel.text, loc.x, loc.y), pr] as [number, number, number]], w: swash.w ?? swashWidth(sel.text.weight), end: swash.end } }),
        last: { x: e.clientX, y: e.clientY, t: performance.now(), p: pr },
      };
      return;
    }

    // double toucher (ou double clic) sur un objet : l'éditeur d'objet s'ouvre sur lui
    {
      const now = performance.now();
      const hit = layerAt(p.x, p.y);
      const lt = lastTap.current;
      if (hit && hit.kind !== 'surface' && lt && lt.id === hit.id && now - lt.t < 350 && Math.hypot(p.x - lt.x, p.y - lt.y) * scale < 24) {
        lastTap.current = null;
        live.current = { kind: null };
        // le premier toucher a pu poser un point de peinture : on le retire
        if (now - dotAt.current < 400) undo();
        // déjà choisi parmi d'autres : le choix reste entier, ses réglages s'appliqueront à chacun
        if (pickedIds.has(hit.id)) setSelectedRaw(hit.id);
        else setSelected(hit.id);
        setTool(lastEdit.current);
        // la vue se recadre sur l'objet, dans la place laissée libre par l'éditeur
        requestAnimationFrame(() => requestAnimationFrame(() => zoomOn(hit)));
        const key = hit.molded ? 'molded' : hit.kind === 'text' ? 'content' : hit.kind === 'shape' ? 'shape' : 'look';
        setCoupeOpen((o) => ({ key, sec: 'image', n: (o?.n ?? 0) + 1 }));
        redraw();
        return;
      }
      // double toucher hors des objets (fond, autour de la page) : la vue revient sur la page entière
      if ((!hit || hit.kind === 'surface') && lt && lt.id === hit?.id && now - lt.t < 350 && Math.hypot(p.x - lt.x, p.y - lt.y) * scale < 24 && !fitted.current) {
        lastTap.current = null;
        live.current = { kind: null };
        if (now - dotAt.current < 400) undo();
        // double toucher : la vue se recadre, l'outil reste en main
        bgTap.current = null;
        fitPage();
        return;
      }
      lastTap.current = { t: now, id: hit?.id, x: p.x, y: p.y };
    }
    // hors de la page, la peinture, le tampon et le modelage n'ont rien à toucher ; le ciseau peut partir de là
    if (offBg && t !== 'cut' && t !== 'move') return;

    if (t === 'move') {
      // poignée de taille de la couche sélectionnée (verrouillée : pas de poignées)
      if (sel && sel.kind !== 'surface' && !sel.locked) {
        const fm = frameMates(sel, e.shiftKey);
        const h = handlesOf(sel, fm);
        const near = (q: Pt) => Math.hypot(p.x - q.x, p.y - q.y) * scale < 22;
        if (Math.hypot(p.x - h.pivot.x, p.y - h.pivot.y) * scale < 14) {
          update((d) => d);
          live.current = { kind: 'pivot', layer: sel.id, start: p, orig: structuredClone(sel), mates: structuredClone(fm) };
          return;
        }
        if (near(h.rot)) {
          update((d) => d);
          live.current = { kind: 'rotate', layer: sel.id, start: p, orig: structuredClone(sel), mates: structuredClone(fm) };
          return;
        }
        for (const c of h.corners)
          if (near(c.q)) {
            update((d) => d);
            live.current = { kind: 'resize', layer: sel.id, start: p, orig: structuredClone(sel), opp: c.opp, centered: !fm.length && centeredOnAnchor(sel), mates: structuredClone(fm) };
            return;
          }
      }
      const l = layerAt(p.x, p.y);
      const withShift = shiftHeld(shiftLatch, shiftKey, e.shiftKey);
      // un objet verrouillé laisse passer le geste comme le fond : on trace par-dessus (forme au geste, lasso) ;
      // un simple toucher le choisit au lever, pour pouvoir le déverrouiller
      if (!l || l.kind === 'surface' || l.locked) {
        // glisser sur le fond : un tracé de geste, lu si la pointe s'arrête au bout ; s'il fait le tour d'éléments
        // et se lève sans arrêt, c'est un lasso qui les choisit (avec Maj, il les ajoute au choix)
        // sans outil choisi, ou attributs déployés (forme reconnue et lasso aussi) : un doigt qui déplace pendant
        // qu'un outil est actif ne trace pas de geste
        // le choix ne change qu'au lever (lasso, ou fond touché) : le vider dès le toucher fermerait le volet des
        // attributs et recadrerait la page pendant le tracé
        if (tool === 'move' || isEdit(tool)) {
          closeGestMenu();
          sketch.current = [p];
          live.current = { kind: 'sketch', page: sketch.current, lassoAdd: withShift, bg: l?.id ?? null, ...(l?.locked ? { lockTap: { id: l.id, shift: withShift } } : {}) };
          if (gesturePause > 0 && !withShift) armPaintStill(e.clientX, e.clientY);
        } else if (!withShift) setSelected(l?.id ?? null);
        // avec Maj, toucher le fond garde le choix en cours
        return;
      }
      // le choix : toucher prend l'ensemble, Maj prend la pièce seule et ajoute ou retire des éléments
      const now = pickOnPress(l, withShift, e);
      // verrouillé : il se choisit, mais ne se déplace pas
      if (l.locked || now.some((x) => x.locked)) return denyLock();
      update((d) => d);
      // les autres éléments choisis suivent l'élément tenu
      live.current = { kind: 'move', layer: l.id, start: p, orig: structuredClone(l), snap: null, mates: structuredClone(now.filter((x) => x.id !== l.id)) };
      stopHold();
      if (!withShift) hold.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => ((hold.current = null), solidarize(l.id, p)), 600) };
      return;
    }
    if (isEdit(t)) {
      // Transformer : toucher une photo la sélectionne (avec Maj : l'ajoute au choix ou l'en retire)
      const l = layerAt(p.x, p.y);
      const withShift = shiftHeld(shiftLatch, shiftKey, e.shiftKey);
      if (l && l.kind !== 'surface') pickOnPress(l, withShift, e);
      else if (!withShift) setSelected(l?.id ?? null);
      return;
    }
    if (t === 'cut' && consumeOn) {
      consumeDown(p, e);
      return;
    }
    if (t === 'cut') {
      // lignes magnétiques : contours des couches visibles et bords du format
      const grid = magnet && sel ? edgeGrid(sel) : null;
      const s0 = snapEdge(grid, p);
      // parti de l'extérieur de la forme choisie : on trace un chemin, pas une surface
      const path = !!sel && sel.kind !== 'surface' && !insideRings(maskRings(sel, f), p.x, p.y);
      live.current = { kind: 'cut', lasso: [s0.p], grid, snapped: s0.hit ? [0] : [], path };
      armCutStill(e.clientX, e.clientY);
      redraw();
      return;
    }
    // peinture : dans la couche sélectionnée, sinon celle sous le stylet
    const under = layerAt(p.x, p.y);
    // Déborder : parti du fond tout près, le trait reste à l'objet choisi
    const spills = spill && (t === 'stamp' || (elDef.spill !== false && (brushKind === 'hair' || brushKind === 'branch' || brushKind === 'glitter')));
    const target1 = sel && !invertOf(sel) && insideRings(maskRings(sel, f), p.x, p.y) ? sel : spills && sel && sel.kind !== 'surface' && !invertOf(sel) && (!under || under.kind === 'surface') ? sel : under;
    if (!target1) return;
    // le premier plan ne reçoit que des éléments qui flottent : un revêtement a besoin d'un support (forme, image, fond)
    if (target1.front && needsSupport) return;
    if (target1.locked) return denyLock();
    // cache d'une surface inversée : la peinture va sur la plaque, portée par la première pièce de l'ensemble
    const target = invertOf(target1) ? plateCarrier(target1, doc.layers) : target1;
    if (target.id !== selected && target1.id !== selected) setSelected(target.id);
    const geo = paintGeo(target);
    // une forme qui se plie (aile qui bat) garde son encre dans sa découpe : l'aperçu débordant ne suit pas le maillage
    const sw = spills && target.kind !== 'surface' && !invertOf(target) && !surfaceWarp(target) ? spillWindow(target, f, scale * dpr) : null;
    const tg = sw?.t ?? paintTarget(geo, f, scale * dpr);
    const wet = document.createElement('canvas');
    wet.width = tg.pw;
    wet.height = tg.ph;
    const wetOf = (s: Stroke) => (sw ? inWin(s, sw.win) : s);
    const pr = pressure(e, null);
    const q = toSurface(geo, p.x, p.y);
    live.current = {
      kind: 'paint',
      layer: target.id,
      wet,
      ...(sw ? { win: sw.win, wtg: sw.t } : {}),
      drawn: 0,
      last: { x: e.clientX, y: e.clientY, t: performance.now(), p: pr },
      stroke:
        t === 'stamp'
          ? {
              brush: 'stamp',
              stamp: stampId,
              dilution,
              wipe: true,
              ...(stampSow ? { sow: { density: sowDensity, spread: sowSpread, persp: sowPersp } } : {}),
              ...(stampFilled ? { filled: true } : {}),
              guide,
              size: stampSize,
              opacity: 0.95,
              seed: Math.floor(Math.random() * 1e9),
              pts: [{ ...q, p: pr, ...stampAngle(e, geo) }],
            }
          : {
              brush: brushKind,
              guide,
              size,
              opacity,
              seed: Math.floor(Math.random() * 1e9),
              ...(tipOn(brushKind) ? { tip: brushTip } : {}),
              ...strokeParams(elDef, elP),
              ...(wetKind ? { wash: washFor(target.id, wetCtx) } : {}),
              pts: [{ ...q, p: pr, ...(tipOn(brushKind) ? { r: tipAngle(e, geo) } : {}), ...(leanOn(brushKind) ? brushLean(e, geo) : {}) }],
            },
    };
    // ramification : partie tout près d'un éclair, d'un givre ou d'une ramure déjà posés sur la couche, la
    // nouvelle branche s'y raccorde (elle prolonge la structure) ; avec Maj, elle reste indépendante
    const st0 = live.current.stroke!;
    if (t !== 'stamp' && st0.brush === 'branch' && !shiftHeld(shiftLatch, shiftKey, e.shiftKey) && target.strokes.length) {
      const ht = paintTarget(geo, f, scale * dpr);
      const hit = ramifyHit(target.strokes, st0, ht, q.x * ht.pw, q.y * ht.ph, Math.max(st0.size * ht.pxPerMin * 0.6, 22 * dpr));
      if (hit) {
        st0.pts[0] = { ...st0.pts[0]!, x: hit.x / ht.pw, y: hit.y / ht.ph };
        st0.join = { w: hit.w, f: hit.f, g: hit.g };
      }
    }
    // ramures, particules : tant que la pointe reste posée, les ramifications poussent, les grains voyagent
    if (t !== 'stamp' && (brushKind === 'branch' || brushKind === 'burn' || (brushKind === 'glitter' && elDef.matter !== 'hair'))) {
      const L0 = live.current;
      const t0 = performance.now();
      const tick = () => {
        if (live.current !== L0 || !L0.stroke) return;
        L0.stroke.grow = Math.min(1, (brushKind === 'burn' ? 0.15 : 0.12) + (performance.now() - t0) / (brushKind === 'burn' ? 2200 : 1400));
        const wx = wet.getContext('2d')!;
        wx.clearRect(0, 0, wet.width, wet.height);
        paintStroke(wx, wetOf(L0.stroke), doc.guides, tg);
        redraw();
        if (L0.stroke.grow < 1) growTimer.current = requestAnimationFrame(tick);
      };
      cancelAnimationFrame(growTimer.current);
      growTimer.current = requestAnimationFrame(tick);
    }
    // le tampon s'imprime dès le contact
    if (t === 'stamp') {
      paintStroke(wet.getContext('2d')!, wetOf(live.current.stroke!), doc.guides, tg);
      redraw();
    }
  };

  /**
   * Orientation du stylet à l'écran (radians) : la rotation du crayon sur lui-même quand le
   * stylet la donne (Pencil Pro), sinon la direction où il penche. Tenu en main droite,
   * penché vers le bas à droite, le tampon est droit ; tourner le crayon autour de la pointe le tourne.
   */
  type PenLike = { pointerType: string; buttons?: number; twist?: number; tiltX?: number; tiltY?: number };
  /** Angle du tampon à l'écran : celui du curseur, plus la rotation du crayon si un navigateur la donne un jour. */
  // la rotation du crayon n'arrive qu'au contact : le survol reprend la dernière connue
  const lastTwist = useRef(0);
  const twistSeen = useRef(false);
  const stampScreenAngle = (e: PenLike) => {
    return stampRot + penTwist(e);
  };
  const penTwist = (e: PenLike) => {
    if (e.pointerType !== 'pen' || !penRoll) return 0;
    // au contact, la valeur reçue fait foi (0 compris) dès que le crayon a montré qu'il la donne
    if (e.twist) twistSeen.current = true;
    if (e.buttons && twistSeen.current) lastTwist.current = ((e.twist ?? 0) * Math.PI) / 180;
    return lastTwist.current;
  };
  /** Angle de la brosse dans le repère de la couche : le curseur, plus la rotation du crayon. */
  const tipAngle = (e: PenLike, l: Layer) => brushRot + penTwist(e) - view.rot - (l.rot ?? 0);
  /** Pinceau penché (stylet couché, ou inclinaison de la roue) : la touche s'allonge dans le sens où il penche. */
  const brushLean = (e: PenLike, l: Layer): { k?: number; d?: number } => {
    const tx = e.tiltX ?? 0;
    const ty = e.tiltY ?? 0;
    const tilt = Math.hypot(tx, ty);
    if (e.pointerType === 'pen' && penTilt && tilt > 25) return { k: Math.min(0.9, ((tilt - 25) / 45) * 0.9), d: Math.atan2(ty, tx) - view.rot - (l.rot ?? 0) };
    const m = Math.hypot(brushTilt[0], brushTilt[1]);
    if (m > 0.02) return { k: Math.min(0.9, m * 0.9), d: Math.atan2(brushTilt[1], brushTilt[0]) - view.rot - (l.rot ?? 0) };
    return {};
  };
  /** Rotation et inclinaison du tampon, dans le repère de la couche. */
  const stampAngle = (e: PenLike, l: Layer) => {
    const out: { r?: number; k?: number; d?: number } = { r: stampScreenAngle(e) - view.rot - (l.rot ?? 0) };
    const tx = e.tiltX ?? 0;
    const ty = e.tiltY ?? 0;
    const tilt = Math.hypot(tx, ty);
    // penché au-delà de 25°, le tampon se met en perspective dans le sens où il penche
    if (e.pointerType === 'pen' && penTilt && tilt > 25) {
      out.k = Math.min(0.9, ((tilt - 25) / 45) * 0.9);
      out.d = Math.atan2(ty, tx) - view.rot - (l.rot ?? 0);
    } else if (Math.hypot(stampTilt[0], stampTilt[1]) > 0.02) {
      out.k = Math.min(0.9, Math.hypot(stampTilt[0], stampTilt[1]) * 0.9);
      out.d = Math.atan2(stampTilt[1], stampTilt[0]) - view.rot - (l.rot ?? 0);
    }
    return out;
  };

  /** Repère de survol : un rond de la taille du pinceau, ou l'empreinte du tampon. */
  /** Sélecteur de pointe de la roue : ronde, plate, triangle. */
  /** Le pinceau a toutes les pointes (croix, râteaux, épis) ; Modeler, Plume et Relief : ronde, plate, triangle. */
  const tipPick = <T extends BrushTip>(cur: T, set: (t: T) => void, all: readonly T[] = ['round', 'flat', 'triangle'] as T[]) => ({
    face: <Icon name={`tip-${cur}`} />,
    title: `Pointe : ${TIP_NAMES[cur].toLowerCase()}`,
    next: () => set(all[(all.indexOf(cur) + 1) % all.length]!),
    options: all.map((t) => ({ key: t, icon: <Icon name={`tip-${t}`} />, label: TIP_NAMES[t], on: cur === t })),
    onOption: (k: string) => set(k as T),
  });
  /** Aperçu d'un tampon tel qu'il s'imprime : couleur ou dégradé du guide, rempli si l'option est prise. */
  const stampLook = (def: StampDef) => {
    const g = doc.guides[guide];
    return stampSvg(def, guideColor(g, 0.5), { filled: stampFilled, ...(g?.type === 'gradient' ? { stops: Array.from({ length: 9 }, (_, q) => guideColor(g, q / 8)) } : {}) });
  };
  /** Empreinte en vraie grandeur au centre de l'écran, pendant le réglage de la taille sur la roue. */
  const [sizing, setSizing] = useState<'on' | 'after' | null>(null);
  /** Où survole le stylet (s'il survole la page) : l'empreinte réglée sur la roue s'y montre plutôt qu'au centre. */
  const penHover = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (sizing !== 'after') return;
    const t = setTimeout(() => setSizing(null), 900);
    return () => clearTimeout(t);
  }, [sizing]);
  useEffect(() => {
    const el = hoverRef.current;
    if (!el) return;
    if (!sizing) {
      if (!penHover.current) el.style.display = 'none';
      return;
    }
    const at = penHover.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const m = Math.min(f.width, f.height) * scale;
    const D = Math.max(
      6,
      tool === 'mold' ? (swash.mode === 'orn' ? (swash.w ?? (sel?.text ? swashWidth(sel.text.weight) * 0.8 : 0.08)) : swash.r * 2) * MOLD_UNIT * m : tool === 'stamp' ? stampSize * 2 * m : size * 2 * m,
    );
    const tip = tool === 'paint' && tipOn(brushKind) ? brushTip : tool === 'mold' ? moldTip(swash).tip : 'round';
    const H = tip === 'flat' ? Math.max(3, D * 0.3) : D;
    const ang = tool === 'stamp' ? stampRot : tool === 'mold' ? moldTip(swash).rot : tip !== 'round' ? brushRot : 0;
    tipLook(el, tip);
    el.style.display = 'block';
    el.style.width = `${D}px`;
    el.style.height = `${H}px`;
    // tampon incliné : l'empreinte s'écrase vers la direction choisie, comme sur la roue
    const k = tool === 'stamp' && !stampSow ? Math.min(1, Math.hypot(stampTilt[0], stampTilt[1])) : 0;
    const dir = Math.atan2(stampTilt[1], stampTilt[0]);
    // pinceau penché : la touche s'allonge dans le sens choisi
    const kb = tool === 'paint' && leanOn(brushKind) ? Math.min(0.9, Math.hypot(brushTilt[0], brushTilt[1]) * 0.9) : 0;
    const db = Math.atan2(brushTilt[1], brushTilt[0]);
    const persp = k > 0.02 ? ` rotate(${dir}rad) scaleX(${1 - k * 0.35}) rotate(${-dir}rad)` : kb > 0.02 ? ` rotate(${db}rad) scaleX(${1 + kb * LEAN}) rotate(${-db}rad)` : '';
    el.style.transform = `translate(${at.x - D / 2}px, ${at.y - H / 2}px)${persp} rotate(${ang}rad)`;
  });
  /** Repère de survol : forme de la pointe ; une pointe composée se dessine en image (dents, lames). */
  const tipLook = (el: HTMLDivElement, tip: BrushTip) => {
    el.dataset.tip = isComposite(tip) ? 'parts' : tip;
    if (tool === 'stamp') return;
    el.style.backgroundImage = isComposite(tip) ? `url("data:image/svg+xml,${encodeURIComponent(tipHoverSvg(tip))}")` : '';
  };
  const showHover = (e: RPointerEvent) => {
    const el = hoverRef.current;
    if (!el) return;
    const sel = doc.layers.find((l) => l.id === selected);
    const shaping = swash.on && (tool === 'move' || isEdit(tool)) && sel?.kind === 'text' && !!sel.text;
    const molding = tool === 'mold';
    const painting = tool === 'paint' || tool === 'stamp' || shaping || molding;
    if (!painting || rendu || (e.pointerType !== 'pen' && e.pointerType !== 'mouse')) return hideHover();
    penHover.current = e.pointerType === 'pen' ? { x: e.clientX, y: e.clientY } : null;
    const m = Math.min(f.width, f.height) * scale;
    // Modeler : le rond couvre la zone qui bouge ; Plume : l'épaisseur du trait
    const em = shaping ? (layerBox(sel!, f).w * scale) / Math.max(1e-6, textEm(sel!.text!)) : 0;
    const mu = MOLD_UNIT * m;
    const d = molding
      ? (swash.mode === 'orn' ? (swash.w ?? (sel?.text ? swashWidth(sel.text.weight) * 0.8 : 0.08)) : swash.r * 2) * mu
      : shaping
        ? swash.mode === 'orn'
          ? (swash.w ?? swashWidth(sel!.text!.weight) * 0.8) * em
          : swash.r * 2 * em
        : tool === 'stamp'
          ? stampSize * 2 * m
          : size * 2 * m;
    el.style.display = 'block';
    const D = Math.max(6, d);
    // brosse plate ou triangle : la silhouette de la touche, tournée comme elle peindra
    const tip = molding ? moldTip(swash).tip : shaping && swash.mode === 'orn' ? moldTip(swash).tip : !shaping && tool === 'paint' && tipOn(brushKind) ? brushTip : 'round';
    tipLook(el, tip);
    el.style.width = `${D}px`;
    el.style.height = `${tip === 'flat' ? Math.max(3, D * 0.3) : D}px`;
    const ang = tool === 'stamp' ? stampScreenAngle(e) : (molding || shaping) && tip !== 'round' ? moldTip(swash).rot : tip !== 'round' ? brushRot + penTwist(e) : view.rot;
    // pinceau penché à la main : le repère s'allonge comme la touche
    const kb = tool === 'paint' && !shaping && leanOn(brushKind) ? Math.min(0.9, Math.hypot(brushTilt[0], brushTilt[1]) * 0.9) : 0;
    const db = Math.atan2(brushTilt[1], brushTilt[0]);
    const lean = kb > 0.02 ? ` rotate(${db}rad) scaleX(${1 + kb * LEAN}) rotate(${-db}rad)` : '';
    el.style.transform = `translate(${e.clientX - D / 2}px, ${e.clientY - (tip === 'flat' ? Math.max(3, D * 0.3) : D) / 2}px)${lean} rotate(${ang}rad)`;
  };
  const hideHover = () => {
    penHover.current = null;
    if (hoverRef.current) hoverRef.current.style.display = 'none';
  };

  const pressure = (e: React.PointerEvent, last: { x: number; y: number; t: number; p: number } | null) => {
    if (e.pointerType === 'pen' && e.pressure > 0) {
      // un crayon couché élargit la touche
      const tilt = Math.min(90, Math.hypot(e.tiltX || 0, e.tiltY || 0));
      return Math.min(1, e.pressure * (1 + (tilt / 90) * 0.6));
    }
    // souris : la vitesse remplace la pression (lent = appuyé)
    if (!last) return 0.7;
    const dt = Math.max(1, performance.now() - last.t);
    const v = Math.hypot(e.clientX - last.x, e.clientY - last.y) / dt;
    const target = Math.max(0.25, Math.min(1, 1.1 - v * 0.45));
    return last.p + (target - last.p) * 0.3;
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const mp = midPan.current;
    if (mp && mp.id === e.pointerId) {
      fitted.current = false;
      setView((v) => ({ ...v, px: mp.px + e.clientX - mp.x, py: mp.py + e.clientY - mp.y }));
      return;
    }
    const pt = pointers.current.get(e.pointerId);
    // pointe au-dessus de l'écran, sans contact : on montre seulement où elle touchera
    if (!pt) return showHover(e);
    // le toucher sur le fond devient un glissé : ce n'est plus un toucher pour ranger l'outil
    const bt = bgTap.current;
    if (bt && bt.id === e.pointerId && Math.hypot(e.clientX - bt.x, e.clientY - bt.y) > 10) bgTap.current = null;
    if (lampDrag.current === e.pointerId) {
      const q = toPage(e.clientX, e.clientY);
      const lp = lampOf(doc);
      const cl = (v: number) => Math.max(-0.75, Math.min(1.75, v));
      setDoc((d) => ({ ...d, lamp: { ...lp, x: cl(q.x / f.width), y: cl(q.y / f.height) } }));
      return;
    }
    const moved = Math.hypot(e.clientX - pt.x, e.clientY - pt.y);
    pt.x = e.clientX;
    pt.y = e.clientY;
    const L = live.current;
    if (L.kind === 'view' && gesture.current) {
      const touches = [...pointers.current.values()].filter((p) => p.type === 'touch');
      if (touches.length < 2) return;
      const [a, b] = touches;
      const g = gesture.current;
      // trois doigts qui glissent ensemble (deux avec Maj) : la page s'incline en Vue 3D
      if (touches.length >= 3 || shift) {
        const c3 = { x: touches.reduce((s, t) => s + t.x, 0) / touches.length, y: touches.reduce((s, t) => s + t.y, 0) / touches.length };
        g.c3 ??= c3;
        const [dx, dy] = [c3.x - g.c3.x, c3.y - g.c3.y];
        if (Math.hypot(dx, dy) > 30) {
          previewView(null);
          live.current = { kind: null };
          gesture.current = null;
          tap.current = null;
          pointers.current.clear();
          setView3d({ start: [Math.max(-40, Math.min(40, dx * 0.3)), Math.max(-40, Math.min(40, -dy * 0.3))] });
        }
        return;
      }
      const c = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
      const d = Math.hypot(b!.x - a!.x, b!.y - a!.y);
      const ang = Math.atan2(b!.y - a!.y, b!.x - a!.x);
      if (tap.current && (Math.abs(d - g.d) > 12 || Math.hypot(c.x - g.c.x, c.y - g.c.y) > 12)) tap.current.moved = true;
      let rot = g.view.rot + (ang - g.a);
      // la rotation s'aimante sur l'horizontale
      if (Math.abs(rot) < 0.08) rot = 0;
      g.next = { zoom: Math.max(0.3, Math.min(6, (g.view.zoom * d) / g.d)), rot, px: g.view.px + c.x - g.c.x, py: g.view.py + c.y - g.c.y };
      previewView(g.next);
      return;
    }
    if (tap.current && moved > 6) tap.current.moved = true;
    if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 8) stopHold();
    const p = toPage(e.clientX, e.clientY);
    if (L.kind === 'bump' && L.bump && L.orig) {
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      for (const ev of events) {
        if (ev.pointerType === 'pen' && ev.buttons === 0) continue;
        const q = toPage(ev.clientX, ev.clientY);
        const pr = pressure(ev as unknown as React.PointerEvent, L.last!);
        L.last = { x: ev.clientX, y: ev.clientY, t: performance.now(), p: pr };
        const loc = toSurface(L.orig, q.x, q.y);
        sculpt([loc.x * L.bump.w, loc.y * L.bump.h], pr);
      }
      return;
    }
    if (L.kind === 'mold' && L.mold && L.orig) {
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      const U = unitPx(L.orig);
      for (const ev of events) {
        if (ev.pointerType === 'pen' && ev.buttons === 0) continue;
        const q = toPage(ev.clientX, ev.clientY);
        const pr = pressure(ev as unknown as React.PointerEvent, L.last!);
        L.last = { x: ev.clientX, y: ev.clientY, t: performance.now(), p: pr };
        const loc = toLocal(L.orig, q.x, q.y);
        const [x, y] = localToPx(L.orig, loc.x, loc.y);
        const orn = L.mold.orn;
        const line = orn?.pts ?? L.mold.pts;
        const prev = line[line.length - 1]!;
        if (Math.hypot(x - prev[0], y - prev[1]) < U * (orn ? 0.02 : 0.012)) continue;
        if (orn) orn.pts.push([x, y, pr]);
        else L.mold.pts.push([x, y]);
      }
      if (!swashFrame.current) swashFrame.current = requestAnimationFrame(() => ((swashFrame.current = 0), applyMold(false)));
      return;
    }
    if (L.kind === 'swash' && (L.sw || L.mold) && L.orig?.text) {
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      for (const ev of events) {
        if (ev.pointerType === 'pen' && ev.buttons === 0) continue;
        const q = toPage(ev.clientX, ev.clientY);
        const pr = pressure(ev as unknown as React.PointerEvent, L.last!);
        L.last = { x: ev.clientX, y: ev.clientY, t: performance.now(), p: pr };
        const loc = toLocal(L.orig, q.x, q.y);
        const [x, y] = swashPoint(L.orig.text, loc.x, loc.y);
        const orn = L.mold?.orn;
        const line = L.sw?.pts ?? orn?.pts ?? L.mold!.pts;
        const prev = line[line.length - 1]!;
        if (Math.hypot(x - prev[0], y - prev[1]) < (L.mold && !orn ? 0.012 : 0.02)) continue;
        if (L.sw) L.sw.pts.push([x, y, pr]);
        else if (orn) orn.pts.push([x, y, pr]);
        else L.mold!.pts.push([x, y]);
      }
      if (!swashFrame.current) swashFrame.current = requestAnimationFrame(() => ((swashFrame.current = 0), applySwash(false)));
      return;
    }
    if (L.kind === 'paint' && L.stroke && L.layer) {
      const l = paintGeo(doc.layers.find((x) => x.id === L.layer)!);
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      const stamping = L.stroke.brush === 'stamp';
      const branching = L.stroke.brush === 'branch';
      // ramures et particules se repeignent en entier à chaque image
      const whole = branching || L.stroke.brush === 'glitter';
      const had = L.stroke.pts.length;
      for (const ev of events) {
        // le stylet n'écrit qu'au contact
        if (ev.pointerType === 'pen' && ev.buttons === 0) continue;
        const q = toPage(ev.clientX, ev.clientY);
        const pr = pressure(ev as unknown as React.PointerEvent, L.last!);
        L.last = { x: ev.clientX, y: ev.clientY, t: performance.now(), p: pr };
        const loc = toSurface(l, q.x, q.y);
        const prev = L.stroke.pts[L.stroke.pts.length - 1]!;
        const dist = Math.hypot((loc.x - prev.x) * l.w, (loc.y - prev.y) * l.h);
        // un tampon traîné imprime une suite d'empreintes, espacées de leur taille
        // essuyé : le geste est suivi finement, l'encre s'étire derrière l'empreinte
        if (stamping ? dist < L.stroke.size * (L.stroke.sow ? 0.12 : L.stroke.wipe ? 0.05 : 2.2) : dist * Math.min(f.width, f.height) * scale < 1.5) continue;
        L.stroke.pts.push({
          ...loc,
          p: pr,
          ...(stamping && !L.stroke.wipe ? stampAngle(ev, l) : L.stroke.tip ? { r: tipAngle(ev, l) } : {}),
          ...(!stamping && !branching && L.stroke.brush !== 'burn' ? brushLean(ev, l) : {}),
        });
      }
      // rien de nouveau sous la pointe : on ne repeint pas
      if (L.stroke.pts.length !== had) {
        const tg = L.wtg ?? paintTarget(l, f, scale * dpr);
        const ws = L.win ? inWin(L.stroke, L.win) : L.stroke;
        if (stamping) L.ink = previewStampInk(L.wet!.getContext('2d')!, ws, doc.guides, tg, L.ink);
        else if (whole) {
          // au plus une fois par image
          L.branchFrame ||= requestAnimationFrame(() => {
            L.branchFrame = 0;
            if (live.current !== L) return;
            repaintBranch(L, tg);
            redraw();
          });
        } else L.drawn = previewStamps(L.wet!.getContext('2d')!, ws, doc.guides, tg, L.drawn ?? 0);
        redraw();
      }
    } else if (L.kind === 'sketch' && L.gest) {
      // menu ouvert, pointe toujours posée : glisser de côté passe d'une forme à l'autre (« Aucune » à gauche de la première)
      gestSlide(e.clientX);
    } else if (L.kind === 'sketch' && L.page) {
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      for (const ev of events) {
        if (ev.pointerType === 'pen' && ev.buttons === 0) continue;
        L.page.push(toPage(ev.clientX, ev.clientY));
        // la pointe repart : le tracé n'est plus reconnu tant qu'elle ne s'arrête pas de nouveau
        if (paintStill.current && Math.hypot(ev.clientX - paintStill.current.x, ev.clientY - paintStill.current.y) > 4) {
          L.gest = undefined;
          armPaintStill(ev.clientX, ev.clientY);
        }
      }
      redraw();
    } else if (L.kind === 'consume') {
      consumeMove(toPage(e.clientX, e.clientY), e);
    } else if (L.kind === 'cut' && L.shaped) {
      // forme reconnue : elle reste telle quelle jusqu'au lâcher
    } else if (L.kind === 'cut' && L.lasso && L.lineAt !== undefined) {
      // mode ligne : la pointe déplace l'extrémité, le départ reste fixe
      const s1 = snapEdge(L.grid ?? null, p);
      L.lasso.length = L.lineAt;
      L.snapped = (L.snapped ?? []).filter((i) => i < L.lineAt!);
      if (s1.hit) L.snapped.push(L.lasso.length);
      L.lasso.push(s1.p);
      if (cutStill.current && Math.hypot(e.clientX - cutStill.current.x, e.clientY - cutStill.current.y) > 4) armCutStill(e.clientX, e.clientY);
      redraw();
    } else if (L.kind === 'cut' && L.lasso) {
      if (cutStill.current && Math.hypot(e.clientX - cutStill.current.x, e.clientY - cutStill.current.y) > 4) armCutStill(e.clientX, e.clientY);
      const events = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
      for (const ev of events) {
        const s1 = snapEdge(L.grid ?? null, toPage(ev.clientX, ev.clientY));
        if (s1.hit) L.snapped!.push(L.lasso.length);
        L.lasso.push(s1.p);
      }
      redraw();
    } else if (L.kind === 'move' && L.orig && L.start) {
      const over = (el: HTMLElement | null) => {
        const r = el?.getBoundingClientRect();
        return !!r && e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 14 && e.clientY < r.bottom + 14;
      };
      const hot = over(trashRef.current);
      if (hot !== trashHot) setTrashHot(hot);
      const dhot = !hot && over(dupRef.current);
      if (dhot !== dupHot) setDupHot(dhot);
      // une image de la page portée sur la palette ou sur le volet des attributs : elle y deviendra un revêtement
      if (L.orig.kind === 'photo' && L.orig.src) heatImage(e.clientX, e.clientY, true);
      // portée sur le ＋ ou dans le dialogue : elle se rangera dans la bibliothèque
      libHover(e.clientX, e.clientY);
      const o = L.orig;
      const b = layerBox(o, f);
      let cx = b.cx + p.x - L.start.x;
      let cy = b.cy + p.y - L.start.y;
      // aimant : le centre, et les sommets et milieux de côtés cochés, sont attirés par l'ancrage le plus proche
      const bb = pageBounds(o, f);
      const m0 = Math.min(f.width, f.height);
      L.snap = null;
      // Maj : ni ancrage ni bord, l'objet suit le doigt
      const free = shiftHeld(shiftLatch, shiftKey, e.shiftKey);
      let bestD = free ? 0 : MAGNET / scale;
      for (const g of free ? [] : objectGrips(defaultPoints)) {
        // le point de l'objet, d'après sa découpe, relatif au centre de sa boîte
        const ox = g.x || g.y ? (bb.x0 + bb.x1) / 2 + g.x * (bb.x1 - bb.x0) - b.cx : 0;
        const oy = g.x || g.y ? (bb.y0 + bb.y1) / 2 + g.y * (bb.y1 - bb.y0) - b.cy : 0;
        const near = anchorFor(reperes.frame, f, cx + ox, cy + oy);
        const ax = near.at.x * f.width;
        const ay = near.at.y * f.height;
        // à distance égale, le centre l'emporte
        const d = Math.hypot(ax - cx - ox, ay - cy - oy) * (g.x || g.y ? 1.15 : 1);
        if (d < bestD) {
          bestD = d;
          const grip = g.x || g.y ? { x: ox / (o.w * m0), y: oy / (o.h * m0) } : undefined;
          L.snap = { x: ax, y: ay, kind: anchorKind(reperes.frame, near.at.id), anchor: near.anchor, grip, ox, oy };
        }
      }
      if (L.snap) [cx, cy] = [L.snap.x - L.snap.ox, L.snap.y - L.snap.oy];
      // bords de la découpe aimantés sur les bords de la page
      const tol = free ? 0 : MAGNET / scale;
      const ex = { l: bb.x0 - b.cx, r: bb.x1 - b.cx, t: bb.y0 - b.cy, b: bb.y1 - b.cy };
      const pins: NonNullable<Layer['pins']> = {};
      // bords de page, puis lignes de marge : le plus proche l'emporte
      const lines = edgeLines(f);
      const near1 = (side: 'left' | 'right' | 'top' | 'bottom', v: number) => {
        let best: { d: number; pin: Pin; at: number } | null = null;
        // sans marge, la ligne de marge se confond avec le bord : on s'y attache, pour suivre la marge si elle change ensuite
        for (const [pin, at] of [
          [lines.margin ? true : 'margin', lines.page[side]],
          ...(lines.margin ? [['margin', lines.margin[side]]] : []),
          ...(lines.zone ? [['zone', lines.zone[side]]] : []),
        ] as Array<[Pin, number]>) {
          const d = Math.abs(v - at);
          if (d < tol && (!best || d < best.d)) best = { d, pin, at };
        }
        return best;
      };
      const pl = near1('left', cx + ex.l);
      const pr = near1('right', cx + ex.r);
      if (pl && (!pr || pl.d <= pr.d)) [cx, pins.left] = [pl.at - ex.l, pl.pin];
      else if (pr) [cx, pins.right] = [pr.at - ex.r, pr.pin];
      const pr2 = near1('right', cx + ex.r);
      if (pr2 && pr2.d < 1e-6) pins.right = pr2.pin;
      const pt = near1('top', cy + ex.t);
      const pb = near1('bottom', cy + ex.b);
      if (pt && (!pb || pt.d <= pb.d)) [cy, pins.top] = [pt.at - ex.t, pt.pin];
      else if (pb) [cy, pins.bottom] = [pb.at - ex.b, pb.pin];
      const pb2 = near1('bottom', cy + ex.b);
      if (pb2 && pb2.d < 1e-6) pins.bottom = pb2.pin;
      const edge = pins.left || pins.right || pins.top || pins.bottom;
      if (edge) L.snap = null;
      L.pins = edge ? pins : undefined;
      const a = anchorFor(reperes.frame, f, cx, cy);
      const carried = carryMates(L.mates, { x: 0, y: 0 }, 1, 0, cx - b.cx, cy - b.cy);
      const sn = L.snap;
      setDoc((d) => ({
        ...d,
        layers: d.layers.map((x) =>
          x.id === o.id ? (sn ? { ...x, anchor: sn.anchor, dx: 0, dy: 0, grip: sn.grip, pins: L.pins } : { ...x, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined, pins: L.pins }) : (carried.get(x.id) ?? x),
        ),
      }));
    } else if (L.kind === 'resize' && L.orig && L.start && L.opp) {
      // agrandir depuis un coin : le coin opposé reste en place
      const o = L.orig;
      const b = layerBox(o, f);
      // Maj : il grandit autour du centre de sa découpe, sans se déplacer
      const fromCentre = shiftHeld(shiftLatch, shiftKey, e.shiftKey);
      // le cadre des poignées : la découpe, ou tout l'ensemble emporté
      const lb = handlesOf(o, L.mates).k;
      // posé par son centre sur son ancrage : il grandit autour de ce centre, sinon le coin opposé reste en place
      const O = fromCentre ? localToPage(o, f, (lb.u0 + lb.u1) / 2, (lb.v0 + lb.v1) / 2) : L.centered ? anchorPointOf(o, f) : localToPage(o, f, L.opp.u, L.opp.v);
      L.fixed = fromCentre ? O : undefined;
      let k = Math.max(0.05, Math.hypot(p.x - O.x, p.y - O.y) / Math.max(1e-9, Math.hypot(L.start.x - O.x, L.start.y - O.y)));
      // aimant : un bord de la découpe (de l'ensemble) qui approche un bord de page s'y pose
      const bb = pageBounds(o, f);
      for (const m of L.mates ?? []) {
        if (!m.visible || m.kind === 'surface') continue;
        const mb = pageBounds(m, f);
        bb.x0 = Math.min(bb.x0, mb.x0);
        bb.y0 = Math.min(bb.y0, mb.y0);
        bb.x1 = Math.max(bb.x1, mb.x1);
        bb.y1 = Math.max(bb.y1, mb.y1);
      }
      let best: number | null = null;
      const lines = edgeLines(f);
      const targets: Array<readonly [number, number, number]> = [
        [bb.x0, O.x, 0],
        [bb.x1, O.x, f.width],
        [bb.y0, O.y, 0],
        [bb.y1, O.y, f.height],
      ];
      // la marge et la zone d'intérêt aimantent aussi
      for (const z of [lines.margin, lines.zone]) if (z) targets.push([bb.x0, O.x, z.left], [bb.x1, O.x, z.right], [bb.y0, O.y, z.top], [bb.y1, O.y, z.bottom]);
      for (const [edge, o0, page] of targets) {
        if (Math.abs(edge - o0) < 1e-9) continue;
        const kk = (page - o0) / (edge - o0);
        const now = o0 + (edge - o0) * k;
        if (kk > 0.05 && Math.abs(now - page) * scale < MAGNET && (best === null || Math.abs(kk - k) < Math.abs(best - k))) best = kk;
      }
      if (best !== null) k = best;
      // proportions libres : pour l'objet seul (un ensemble garde ses proportions)
      if (o.free && !L.mates?.length) {
        // proportions libres : largeur et hauteur suivent le doigt séparément, dans le repère de l'objet
        const r = o.rot ?? 0;
        const [c, sn] = [Math.cos(r), Math.sin(r)];
        const loc = (x: number, y: number) => ({ x: (x - O.x) * c + (y - O.y) * sn, y: -(x - O.x) * sn + (y - O.y) * c });
        const d0 = loc(L.start.x, L.start.y);
        const d1 = loc(p.x, p.y);
        const kx = Math.max(0.05, Math.abs(d0.x) > 1e-6 ? d1.x / d0.x : 1);
        const ky = Math.max(0.05, Math.abs(d0.y) > 1e-6 ? d1.y / d0.y : 1);
        const v = loc(b.cx, b.cy);
        const vx = v.x * kx;
        const vy = v.y * ky;
        const cx = O.x + vx * c - vy * sn;
        const cy = O.y + vx * sn + vy * c;
        const a = anchorFor(reperes.frame, f, cx, cy);
        setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? { ...x, w: o.w * kx, h: o.h * ky, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined } : x)) }));
        return;
      }
      const cx = O.x + (b.cx - O.x) * k;
      const cy = O.y + (b.cy - O.y) * k;
      const a = anchorFor(reperes.frame, f, cx, cy);
      const carried = carryMates(L.mates, O, k, 0, 0, 0);
      // accroché par un sommet ou un côté : ce point reste sur son ancrage, seule la taille change
      const keep = !fromCentre && L.centered && o.grip;
      setDoc((d) => ({
        ...d,
        layers: d.layers.map((x) => (x.id === o.id ? (keep ? { ...x, w: o.w * k, h: o.h * k, anchor: o.anchor, dx: o.dx, dy: o.dy, grip: o.grip } : { ...x, w: o.w * k, h: o.h * k, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined }) : (carried.get(x.id) ?? x))),
      }));
    } else if (L.kind === 'pivot' && L.orig) {
      // le centre de rotation reste dans le cadre des poignées
      const o = L.orig;
      const k = handlesOf(o, L.mates).k;
      const q = pageToLocal(o, f, p.x, p.y);
      const pivot = { u: Math.max(k.u0, Math.min(k.u1, q.x)), v: Math.max(k.v0, Math.min(k.v1, q.y)) };
      // près du point d'ancrage (milieu de l'ensemble), le centre de rotation y revient et le suit ensuite
      const home = handlesOf({ ...o, pivot: undefined }, L.mates).pivot;
      const back = Math.hypot(p.x - home.x, p.y - home.y) * scale < 16;
      if (back !== !!L.centered) setToast(back ? 'Centre de rotation : point d’ancrage' : 'Centre de rotation libre');
      L.centered = back;
      setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? { ...x, pivot: back ? undefined : pivot } : x)) }));
    } else if (L.kind === 'rotate' && L.orig && L.start) {
      L.now = p;
      const o = L.orig;
      const b = layerBox(o, f);
      const P = handlesOf(o, L.mates).pivot;
      let r = (o.rot ?? 0) + Math.atan2(p.y - P.y, p.x - P.x) - Math.atan2(L.start.y - P.y, L.start.x - P.x);
      // aimant tous les 15°
      const step = Math.PI / 12;
      const q = Math.round(r / step) * step;
      if (!shiftHeld(shiftLatch, shiftKey, e.shiftKey) && Math.abs(r - q) < (3 * Math.PI) / 180) r = q;
      r = Math.atan2(Math.sin(r), Math.cos(r));
      setToast(`${Math.round((r * 180) / Math.PI)}°`);
      // le centre de la boîte tourne autour du centre de rotation, qui reste fixe
      const dr = r - (o.rot ?? 0);
      const vx = b.cx - P.x;
      const vy = b.cy - P.y;
      const cx = P.x + vx * Math.cos(dr) - vy * Math.sin(dr);
      const cy = P.y + vx * Math.sin(dr) + vy * Math.cos(dr);
      const a = anchorFor(reperes.frame, f, cx, cy);
      const carried = carryMates(L.mates, P, 1, dr, 0, 0);
      setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? { ...x, rot: r, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined } : (carried.get(x.id) ?? x))) }));
    }
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (midPan.current?.id === e.pointerId) {
      midPan.current = null;
      return;
    }
    pointers.current.delete(e.pointerId);
    stopHold();
    if (lampDrag.current === e.pointerId) {
      lampDrag.current = null;
      return;
    }
    const remaining = pointers.current.size;
    const L = live.current;
    // un simple toucher sur un élément déjà choisi : il quitte le choix (Maj) ou le choix revient à son ensemble
    const pt = pressTap.current;
    pressTap.current = null;
    if (pt && pt.id === e.pointerId && e.type !== 'pointercancel' && L.kind !== 'view' && performance.now() - pt.t < 500 && Math.hypot(e.clientX - pt.x, e.clientY - pt.y) < 10) {
      // attendu un instant : un second toucher (double toucher, l'éditeur s'ouvre) garde le choix entier
      window.clearTimeout(pressLater.current);
      pressLater.current = window.setTimeout(pt.then, 330);
    }
    // simple toucher sur le fond : l'outil se range (un instant plus tard, pour laisser place au double toucher)
    const bt = bgTap.current;
    if (bt && bt.id === e.pointerId) {
      bgTap.current = null;
      if (e.type !== 'pointercancel' && remaining === 0 && L.kind !== 'view' && performance.now() - bt.t < 500) {
        if (L.kind === 'cut') {
          stopCutStill();
          live.current = { kind: null };
          redraw();
        }
        tap.current = null;
        window.clearTimeout(bgLeave.current);
        bgLeave.current = window.setTimeout(() => setTool('move'), 320);
        return;
      }
    }
    if (L.kind === 'view') {
      if (remaining === 0) {
        const t = tap.current;
        // tape à deux doigts : annuler ; à trois : rétablir
        if (t && !t.moved && performance.now() - t.t0 < 350) {
          if (t.n === 2) steps.current.undo();
          if (t.n >= 3) steps.current.redo();
        }
        tap.current = null;
        live.current = { kind: null };
        const next = gesture.current?.next;
        gesture.current = null;
        // la vue est appliquée : la page est repeinte nette et la transformation provisoire retirée
        if (next) {
          fitted.current = false;
          setView(next);
        }
      }
      return;
    }
    if (remaining > 0) return;
    tap.current = null;
    if (L.kind === 'bump' && L.bump && L.layer) {
      if (swashFrame.current) cancelAnimationFrame(swashFrame.current);
      swashFrame.current = 0;
      const { w, h, H } = L.bump;
      const id = L.layer;
      live.current = { kind: null };
      setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === id ? { ...x, bump: encodeBump(w, h, H) } : x)) }));
      return;
    }
    if (L.kind === 'mold') {
      if (swashFrame.current) cancelAnimationFrame(swashFrame.current);
      swashFrame.current = 0;
      applyMold(true);
      live.current = { kind: null };
      return;
    }
    if (L.kind === 'swash') {
      if (swashFrame.current) cancelAnimationFrame(swashFrame.current);
      swashFrame.current = 0;
      applySwash(true);
      live.current = { kind: null };
      return;
    }
    if (L.kind === 'paint' && L.stroke && L.layer) {
      const s = L.stroke;
      const id = L.layer;
      live.current = { kind: null };
      if (s.pts.length === 1 && s.brush !== 'stamp') s.pts.push({ ...s.pts[0]!, x: s.pts[0]!.x + 0.001 });
      // le papier reste mouillé à partir du dernier trait posé
      if (s.wash !== undefined && wetPass.current?.id === s.wash) wetPass.current.at = Date.now();
      dotAt.current = s.pts.length <= 3 ? performance.now() : 0;
      // Déborder : l'encre sortie de la découpe la repousse, comme un modelage
      const l0 = doc.layers.find((x) => x.id === id);
      if (L.branchFrame) {
        // la dernière repeinture des ramures n'a pas eu lieu : l'aperçu doit situer toute l'encre
        cancelAnimationFrame(L.branchFrame);
        L.branchFrame = 0;
        if (L.win && L.wtg) repaintBranch(L, L.wtg);
      }
      const onPlate = !!l0 && invertOf(l0);
      const grown = !onPlate && L.win && L.wet && l0 && canSpill(s) ? growPatch({ ...l0, strokes: [...l0.strokes, s] }, f, inkRings(l0, f, s, doc.guides, scale * dpr, L.wet, L.win)) : {};
      // le canevas du geste (jusqu'à 2048 px quand l'encre déborde) n'est plus montré : sa mémoire est rendue
      if (L.wet) L.wet.width = L.wet.height = 0;
      // second moteur de la fiche : le même geste pose aussi son trait (étincelles d'un feu…)
      const extra = s.brush === 'stamp' ? [] : extraStrokes(elDef, s, elP);
      update((d) => ({ ...d, layers: d.layers.map((l) => (l.id !== id ? l : onPlate ? { ...l, platePaint: [...(l.platePaint ?? []), s, ...extra] } : { ...l, strokes: [...l.strokes, s, ...extra], ...grown })) }));
      return;
    }
    if (L.kind === 'consume') {
      consumeUp();
      return;
    }
    if (L.kind === 'sketch') {
      live.current = { kind: null };
      stopPaintStill();
      // relâcher garde le choix ; sans arrêt reconnu, le tracé s'efface, ou choisit ce qu'il entoure
      const placed = gestMenuRef.current?.placed[0];
      const shaped = !!placed;
      closeGestMenu();
      if (placed) {
        // forme reconnue et gardée : ses réglages s'ouvrent, pour l'ajuster avant son aspect ou un modelage
        setTool(lastEdit.current);
        setCoupeOpen((o) => ({ key: 'shape', n: (o?.n ?? 0) + 1 }));
        setJustRead(placed);
      }
      // ni forme ni lasso : le fond a été touché, il devient le choix (avec Maj, le choix reste)
      // un vrai tracé (qui n'a rien donné) ne choisit pas l'objet verrouillé : seul un toucher presque immobile le fait
      const still = !!L.page && L.page.every((q) => Math.hypot(q.x - L.page![0]!.x, q.y - L.page![0]!.y) * scale < 12);
      const lockHit = still && L.lockTap && doc.layers.find((x) => x.id === L.lockTap!.id);
      if (!shaped && !(L.page && lassoPick(L.page, !!L.lassoAdd))) {
        // parti sur un objet verrouillé : le choix suit les règles d'un toucher (ensemble, Maj : pièce seule, ajout ou retrait)
        if (lockHit) pickTap(lockHit, L.lockTap!.shift);
        else if (!L.lassoAdd) setSelected(L.bg ?? null);
      }
      return;
    }
    if (L.kind === 'cut' && L.lasso) {
      live.current = { kind: null };
      stopCutStill();
      // en mode ligne, les segments droits gardent leurs extrémités exactes
      // Lissage au-delà de la moitié : le tracé aimanté ne suit plus les petits écarts des contours détectés
      const steady = magnet && !L.shaped && L.lineAt === undefined && edgeSmooth > 0.5 ? steadyPath(L.lasso, (30 + (edgeSmooth - 0.5) * 2 * 60) / scale, 2.5 / scale, !L.path) : L.lasso;
      const pts = L.shaped ? L.lasso : L.lineAt !== undefined ? [...simplify(L.lasso.slice(0, Math.max(1, L.lineAt)), 1.2 / scale), L.lasso[L.lasso.length - 1]!] : simplify(steady, 1.2 / scale);
      if (L.path) finishPath(pts);
      else finishCut(pts);
      return;
    }
    if (L.kind === 'move' && L.layer) {
      const l = doc.layers.find((x) => x.id === L.layer);
      heatImage(null);
      heatLibrary(null);
      const o0 = L.orig;
      const lib = l && o0 && !trashHot && !dupHot && e.type !== 'pointercancel' ? libAt(e.clientX, e.clientY) : null;
      if (lib && o0) {
        // lâchée dans la bibliothèque (ou sur le ＋) : l'objet revient à sa place et s'y range, avec ses compagnons
        const back = new Map<string, Layer>([[o0.id, o0], ...(L.mates ?? []).map((x) => [x.id, x] as [string, Layer])]);
        setDoc((d) => ({ ...d, layers: d.layers.map((x) => back.get(x.id) ?? x) }));
        live.current = { kind: null };
        void storeBlocks(objetDrafts([o0, ...(L.mates ?? [])]), lib.section);
        redraw();
        return;
      }
      if (l && o0?.kind === 'photo' && o0.src && !trashHot && !dupHot && e.type !== 'pointercancel' && imageAim(e.clientX, e.clientY, true)) {
        // image de la page lâchée sur la palette ou les attributs : elle revient à sa place et devient un revêtement
        const back = new Map<string, Layer>([[o0.id, o0], ...(L.mates ?? []).map((x) => [x.id, x] as [string, Layer])]);
        setDoc((d) => ({ ...d, layers: d.layers.map((x) => back.get(x.id) ?? x) }));
        live.current = { kind: null };
        const [ex, ey] = [e.clientX, e.clientY];
        void coatOfPhoto(o0).then((img) => dropImage(img, ex, ey, true));
        redraw();
        return;
      }
      if (l && trashHot) {
        // glissé sur la corbeille : suppression (annulable)
        const o = L.orig!;
        const gone = new Set([o.id, ...(L.mates ?? []).map((x) => x.id)]);
        setDoc((d) => ({ ...d, layers: d.layers.filter((x) => !gone.has(x.id)) }));
        setSelected(null);
        setTrashHot(false);
        setToast(gone.size > 1 ? `« ${o.name} » et ses objets solidaires à la corbeille` : `« ${o.name} » à la corbeille`);
      } else if (l && dupHot) {
        // glissé sur Dupliquer : l'objet revient à sa place et sa copie est posée à côté
        const back = new Map<string, Layer>([[L.orig!.id, L.orig!], ...(L.mates ?? []).map((x) => [x.id, x] as [string, Layer])]);
        const src = { ...doc, layers: doc.layers.map((x) => back.get(x.id) ?? x) };
        setDoc(src);
        setDupHot(false);
        duplicate(l.id, src);
      } else if (l) {
        const pins = l.pins
          ? Object.entries(l.pins)
              .filter(([, v]) => v)
              .map(([k, v]) => ({ left: 'gauche', right: 'droite', top: 'haut', bottom: 'bas' })[k] + (v === 'margin' ? ' (marge)' : v === 'zone' ? ' (zone d’intérêt)' : ''))
          : [];
        // gabarit : l'objet lâché dans un emplacement en prend le rôle ; sorti de tous, il devient libre
        const lb = layerBox(l, f);
        const zr = layoutG ? (zoneAt(layoutG, layoutRef?.p, f, l.kind, lb.cx, lb.cy) ?? null) : undefined;
        const busy = !!zr && SINGLE_ROLES.includes(zr) && doc.layers.some((x) => x.id !== l.id && x.role === zr);
        if (zr !== undefined && !busy && zr !== (l.role ?? null)) {
          setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, role: zr } : x)) }));
          setToast(zr ? `Emplacement : ${ROLE_NAMES[zr]}` : 'Hors des emplacements : libre');
        } else setToast(pins.length ? `Tenu au bord ${pins.join(', ')}` : L.snap ? `Ancré sur ${l.anchor.point}` : `Près de ${l.anchor.point}`);
      }
    }
    if ((L.kind === 'resize' || L.kind === 'rotate') && L.layer) {
      // après agrandissement ou rotation : bords de page touchés
      const ids = new Set([L.layer, ...(L.mates ?? []).map((x) => x.id)]);
      setDoc((d) => ({ ...d, layers: d.layers.map((x) => (ids.has(x.id) ? { ...x, pins: pinsOf(x, f, 1.5 / scale) } : x)) }));
    }
    live.current = { kind: null };
    redraw();
  };

  // --- contours de l'image sélectionnée ---
  const analysisCache = useRef<{ key: string; a: ReturnType<typeof analyse> } | null>(null);
  const mapCache = useRef<{ key: string; m: EdgeMap } | null>(null);
  /** Contours détectés dans l'image d'une couche (photo, matière et peinture), mis en cache. */
  const edgesFor = (l: Layer): EdgeMap | null => {
    const b = layerBox(l, f);
    const key = JSON.stringify([l.id, l.cut, l.shape, l.text, textEpoch(), l.src?.length, l.strokes.length, l.guide, doc.guides, l.w, l.h, f.id, l.anchor, l.dx, l.dy]);
    if (analysisCache.current?.key !== key) {
      if (l.kind === 'photo' && l.src && !imageFor(l.src, redraw)) return null;
      const { w, h } = analysisSize(b.w, b.h);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.setTransform(w / b.w, 0, 0, h / b.h, (-(b.cx - b.w / 2) * w) / b.w, (-(b.cy - b.h / 2) * h) / b.h);
      // la couche seule, à plat : sans ombre ni liseré
      drawLayers(ctx, { ...doc, layers: [{ ...l, height: 0, bevel: 0, border: undefined, hollow: undefined, invert: undefined, rot: 0, visible: true }] }, f, { scale: scale * dpr, onImage: redraw });
      analysisCache.current = { key, a: analyse(c) };
      mapCache.current = null;
    }
    const mk = `${key}|${edgeMode}|${edgeThreshold}|${edgeSmooth}`;
    if (mapCache.current?.key !== mk) mapCache.current = { key: mk, m: edgeMap(analysisCache.current.a, edgeMode, edgeThreshold, edgeSmooth) };
    return mapCache.current.m;
  };
  // les personnes des photos de la page sont cherchées en tâche de fond, une fois par image (masque rangé pour plus tard)
  const photoSrcs = [...new Set(doc.layers.flatMap((x) => (x.kind === 'photo' && x.src ? [x.src] : [])))].join('\n');
  useEffect(() => {
    if (photoSrcs) preparePeople(photoSrcs.split('\n'));
  }, [photoSrcs]);
  // --- Couper › Consumer : le fond part en fumée, les bords et l'objet tiennent ---
  /** Grille d'une couche pour la flamme : la couche à plat, dans sa découpe (le reste n'existe pas). */
  const consumeKey = (l: Layer) => {
    const b = layerBox(l, f);
    return `${l.id}|${l.src ?? ''}|${l.cut ?? ''}|${l.strokes.length}|${Math.round(b.w)}x${Math.round(b.h)}`;
  };
  const consumeSession = (l: Layer): NonNullable<typeof consume.current> | null => {
    const key = consumeKey(l);
    const C0 = consume.current;
    if (C0 && C0.key === key) return C0;
    if (l.kind === 'photo' && l.src && !imageFor(l.src, redraw)) return null;
    const b = layerBox(l, f);
    const k = CONSUME_SIZE / Math.max(b.w, b.h);
    const w = Math.max(8, Math.round(b.w * k));
    const h = Math.max(8, Math.round(b.h * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.setTransform(w / b.w, 0, 0, h / b.h, (-(b.cx - b.w / 2) * w) / b.w, (-(b.cy - b.h / 2) * h) / b.h);
    // à pleine opacité : une matière transparente ne doit pas vider la grille (alpha bas = hors découpe)
    drawLayers(ctx, { ...doc, layers: [{ ...l, height: 0, bevel: 0, border: undefined, hollow: undefined, invert: undefined, rot: 0, visible: true, opacity: 1 }] }, f, { scale: k, onImage: redraw });
    const F = makeField(ctx.getImageData(0, 0, w, h).data, w, h);
    const img = document.createElement('canvas');
    img.width = w;
    img.height = h;
    const C: NonNullable<typeof consume.current> = { layer: l.id, key, F, img, data: new ImageData(w, h), press: null, history: [], future: [], t0: performance.now() / 1000, raf: 0, gen: 0 };
    consume.current = C;
    // les personnes de la photo résistent d'office : masque préparé à l'entrée de l'image dans la page, sinon calculé ici
    const im = l.kind === 'photo' && l.src ? imageFor(l.src, redraw) : null;
    if (l.src && im) {
      const kk = Math.max(b.w / im.naturalWidth, b.h / im.naturalHeight);
      const [sx, sy] = [b.w / (im.naturalWidth * kk), b.h / (im.naturalHeight * kk)];
      C.people = 'busy';
      void peopleMask(l.src).then((m) => {
        if (consume.current !== C) return;
        C.people = m ? holdMask(C.F, m, sx, sy) : 0;
        consumePaint();
        redraw();
      });
    }
    return C;
  };
  /** Horloge de la session (secondes). */
  const consumeNow = () => performance.now() / 1000 - (consume.current?.t0 ?? 0);
  /** Rayon du foyer (pixels de la grille). */
  const consumeRadius = (F: ConsumeField) => Math.max(1.5, Math.max(F.w, F.h) * consumeSize);
  /** Pointe dans le repère de la couche : l'angle réglé vaut pour l'écran, comme celui du pinceau (vue et couche tournées en moins). */
  const consumeTipOf = (l: Layer) => ({ shape: consumeTip, rot: consumeRot - view.rot - (l.rot ?? 0) });
  /** Cendre traversable autour du doigt : au moins 3 rayons de pointe, et environ un doigt à l'écran (36 px). */
  const consumeReach = (F: ConsumeField, l: Layer) => Math.max(consumeRadius(F) * 3, (36 * F.w) / Math.max(1, layerBox(l, f).w * scale));
  const consumePaint = () => {
    const C = consume.current;
    if (!C) return;
    paintPreview(C.F, C.data, consumeNow());
    C.img.getContext('2d')!.putImageData(C.data, 0, 0);
  };
  /** Boucle d'une pression : le budget croît avec le temps (et l'appui) ; après le lever, les braises refroidissent. */
  const consumeLoop = () => {
    const C = consume.current;
    if (!C) return;
    const now = consumeNow();
    const P = C.press;
    if (P) {
      const dt = Math.min(0.1, now - P.last);
      P.last = now;
      advance(C.F, P.p, P.rate * dt * (0.4 + 1.2 * P.force), now);
    }
    consumePaint();
    redraw();
    if (P || now - (C.cool ?? 0) < 0.8) C.raf = requestAnimationFrame(consumeLoop);
    else C.raf = 0;
  };
  /** Point de la page → pixel de la grille de la couche. */
  const consumeAt = (l: Layer, F: ConsumeField, p: Pt) => {
    const q = toLocal(l, p.x, p.y);
    return { x: q.x * F.w, y: q.y * F.h };
  };
  const consumeDown = (p: Pt, e: React.PointerEvent) => {
    const sel = doc.layers.find((x) => x.id === selected);
    const hit = sel && sel.kind !== 'surface' && insideRings(maskRings(sel, f), p.x, p.y) ? sel : layerAt(p.x, p.y);
    if (!hit || hit.kind === 'surface') return;
    if (hit.locked) return denyLock();
    if (invertOf(hit)) return void setToast('Une surface inversée ne se consume pas : décoche « Surface inversée » le temps de la découper');
    if (hit.id !== selected) setSelected(hit.id);
    const C = consumeSession(hit);
    if (!C) return;
    const q = consumeAt(hit, C.F, p);
    // chaque geste peut s'annuler : on garde l'état d'avant
    C.history.push({ burnt: C.F.burnt.slice(), guard: C.F.guard.slice() });
    if (C.history.length > 60) C.history.shift();
    C.futureKept = C.future;
    C.future = [];
    C.docSteps = 0;
    setConsumeSteps((n) => n + 1);
    const force = e.pointerType === 'pen' ? Math.max(0.1, e.pressure) : 0.5;
    live.current = { kind: 'consume', lasso: [p] };
    if (consumeGuard) {
      C.trace = { start: p, guard: true };
      guardDisc(C.F, q.x, q.y, consumeRadius(C.F) * 1.4, true, consumeTipOf(hit));
      consumePaint();
      redraw();
      return;
    }
    const now = consumeNow();
    C.press = { p: ignite(C.F, q.x, q.y, consumeRadius(C.F), { edges: consumeEdges, reach: consumeReach(C.F, hit), tip: consumeTipOf(hit) }), last: now, start: now, at: p, force, rate: Math.max(C.F.w, C.F.h) * 0.14 * consumeSpeed };
    cancelAnimationFrame(C.raf);
    C.raf = requestAnimationFrame(consumeLoop);
  };
  const consumeMove = (p: Pt, e: React.PointerEvent) => {
    const C = consume.current;
    const l = C && doc.layers.find((x) => x.id === C.layer);
    if (!C || !l) return;
    const L = live.current;
    const last = L.lasso?.[L.lasso.length - 1];
    L.lasso?.push(p);
    const q = consumeAt(l, C.F, p);
    const r = consumeRadius(C.F);
    if (C.trace?.guard) {
      // trait de protection : des disques serrés le long du geste
      const a = last ? consumeAt(l, C.F, last) : q;
      const n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y) / (r * 0.5)));
      for (let i = 1; i <= n; i++) guardDisc(C.F, a.x + ((q.x - a.x) * i) / n, a.y + ((q.y - a.y) * i) / n, r * 1.4, true, consumeTipOf(l));
      consumePaint();
      redraw();
      return;
    }
    if (C.press) {
      C.press.at = p;
      if (e.pointerType === 'pen') C.press.force = Math.max(0.1, e.pressure);
      // la pointe glisse : le foyer la suit
      fan(C.F, C.press.p, q.x, q.y, r);
    }
  };
  const consumeUp = () => {
    const C = consume.current;
    const pts = live.current.lasso;
    live.current = { kind: null };
    if (!C) return;
    const trace = C.trace;
    C.trace = undefined;
    if (C.press) {
      C.press = null;
      C.cool = consumeNow();
      // les miettes coupées du reste partent avec ce qui a brûlé
      sweep(C.F, C.cool);
      if (!C.raf) C.raf = requestAnimationFrame(consumeLoop);
      return;
    }
    // un simple toucher en mode Protéger : l'objet touché est reconnu et protégé en entier
    const l = doc.layers.find((x) => x.id === C.layer);
    if (trace?.guard && l && (pts ?? []).every((q) => Math.hypot(q.x - trace.start.x, q.y - trace.start.y) * scale < 8)) consumeRecognize(l, trace.start);
    redraw();
  };
  /** Reconnaître l'objet touché (le modèle du Sujet, chargé à la demande) et le protéger. */
  const consumeRecognize = (l: Layer, p: Pt) => {
    const C = consume.current;
    if (!C || (l.kind === 'photo' && l.src && !imageFor(l.src, redraw))) return;
    const b = layerBox(l, f);
    const k = SUBJECT_SIZE / Math.max(b.w, b.h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.w * k));
    c.height = Math.max(1, Math.round(b.h * k));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(k, 0, 0, k, -(b.cx - b.w / 2) * k, -(b.cy - b.h / 2) * k);
    drawLayers(ctx, { ...doc, layers: [{ ...l, height: 0, bevel: 0, border: undefined, hollow: undefined, invert: undefined, rot: 0, visible: true, ...(l.kind === 'photo' ? { cut: undefined, molded: undefined } : {}) }] }, f, { scale: k, onImage: redraw });
    const q = toLocal(l, p.x, p.y);
    C.recog = 'busy';
    const gen = C.gen;
    redraw();
    setSubjectImage(c)
      .then(() => segmentSubject([{ mode: 'add', pts: [q] }]))
      .then((m) => {
        if (consume.current !== C) return;
        C.recog = undefined;
        // annulé ou repris pendant la reconnaissance : le résultat n'a plus de sens
        if (C.gen !== gen) return redraw();
        const n = m ? guardMask(C.F, m) : 0;
        setToast(n ? 'Objet reconnu : il est protégé de la flamme' : 'Aucun objet reconnu ici : trace la protection à la main');
        consumePaint();
        redraw();
      })
      .catch((err) => {
        if (consume.current !== C) return;
        C.recog = undefined;
        setToast(`Reconnaissance impossible : ${err instanceof Error ? err.message : err}`);
        redraw();
      });
  };
  /** Revenir avant le dernier geste (pression ou protection) ; il peut être rétabli. */
  const consumeUndo = () => {
    const C = consume.current;
    const h = C?.history.pop();
    if (!C || !h) return;
    C.gen++;
    C.future.push({ burnt: C.F.burnt.slice(), guard: C.F.guard.slice() });
    C.F.burnt.set(h.burnt);
    C.F.guard.set(h.guard);
    setConsumeSteps((n) => n + 1);
    consumePaint();
    redraw();
  };
  /** Rétablir le dernier geste annulé. */
  const consumeRedo = () => {
    const C = consume.current;
    const h = C?.future.pop();
    if (!C || !h) return;
    C.gen++;
    C.history.push({ burnt: C.F.burnt.slice(), guard: C.F.guard.slice() });
    C.F.burnt.set(h.burnt);
    C.F.guard.set(h.guard);
    setConsumeSteps((n) => n + 1);
    consumePaint();
    redraw();
  };
  /** Un second doigt arrive pendant une pression : elle est abandonnée, comme si elle n'avait pas eu lieu. */
  const consumeAbort = () => {
    const C = consume.current;
    live.current = { kind: null };
    if (!C) return;
    const h = C.history.pop();
    if (C.futureKept) C.future = C.futureKept;
    C.futureKept = undefined;
    C.press = null;
    C.trace = undefined;
    if (h) {
      C.gen++;
      C.F.burnt.set(h.burnt);
      C.F.guard.set(h.guard);
    }
    setConsumeSteps((n) => n + 1);
    consumePaint();
    redraw();
  };
  /**
   * Annuler / Rétablir (boutons du haut, deux ou trois doigts, clavier) : tant que Consumer est ouvert
   * sur une image, chaque pression et chaque trait de protection est un pas ; au-delà, l'historique
   * du document reprend (une découpe validée, par exemple).
   */
  const consumeLive = () => (tool === 'cut' && consumeOn ? consume.current : null);
  const stepUndo = () => {
    const C = consumeLive();
    if (C?.history.length) return consumeUndo();
    // au-delà des pressions : le document ; Rétablir refera ces pas avant ceux de Consumer
    if (C && past.current.length) C.docSteps = (C.docSteps ?? 0) + 1;
    undo();
  };
  const stepRedo = () => {
    const C = consumeLive();
    if (C?.docSteps && future.current.length) {
      C.docSteps--;
      return redo();
    }
    if (C?.future.length) return consumeRedo();
    redo();
  };
  const steps = useRef({ undo: stepUndo, redo: stepRedo });
  steps.current = { undo: stepUndo, redo: stepRedo };
  /** Tout reprendre : rien n'est consumé ni protégé. */
  const consumeReset = () => {
    const C = consume.current;
    if (!C) return;
    C.history.push({ burnt: C.F.burnt.slice(), guard: C.F.guard.slice() });
    C.future = [];
    C.gen++;
    setConsumeSteps((n) => n + 1);
    C.F.burnt.fill(0);
    C.F.guard.fill(0);
    consumePaint();
    redraw();
  };
  /** Ce qui est consumé quitte la couche (Annuler, en haut, le rend). */
  const consumeApply = () => {
    const C = consume.current;
    const l = C && doc.layers.find((x) => x.id === C.layer);
    if (!C || !l) return;
    const { F } = C;
    const rings = contours(burntAlpha(F, consumeSmooth), F.w, F.h, 128).map((r) => r.map((q) => ({ x: q.x / F.w, y: q.y / F.h })));
    if (!rings.length) return void setToast('Rien n’est consumé : appuie sur ce qu’il faut retirer');
    const shape = localRings(l);
    const gone = intersect(shape, rings);
    const b = layerBox(l, f);
    // les miettes laissées par la flamme (îlots de quelques pixels) partent avec le reste
    const crumb = 16 / (F.w * F.h);
    const rest = subtract(shape, ringsOfGeom(gone)).filter((poly) => geomArea([poly]) >= crumb);
    if (!rest.length || geomArea(rest) * b.w * b.h * scale * scale < 30) return void setToast(`Tout « ${l.name} » serait consumé : protège ce qu’il faut garder`);
    const eps = 0.6 / (scale * Math.max(b.w, b.h));
    const cut = ringsToPath(ringsOfGeom(rest), eps);
    update((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, ...carve(l, { cut }) } : x)) }));
    cancelAnimationFrame(C.raf);
    consume.current = null;
    setToast(`« ${l.name} » détourée : ce qui a brûlé est retiré (Annuler le rend)`);
  };
  /** Bandeau d'état de l'outil Consumer. */
  const consumeStatus = (l: Layer | undefined) => {
    if (!l || l.kind === 'surface') return 'Touche une image : elle sera détourée en consumant ce qui l’entoure';
    const C = consume.current;
    if (C?.recog) return 'Reconnaissance de l’objet… (la première fois, le modèle de 30 Mo se télécharge)';
    if (C?.people === 'busy' && C.layer === l.id) return 'Recherche des personnes de l’image… (la première fois, le modèle de 16 Mo se télécharge)';
    if (consumeGuard) return 'Protéger : trace sur ce qu’il faut garder, ou touche un objet pour qu’il soit reconnu et protégé';
    if (!C || C.layer !== l.id) return `Appuie sur ce qu’il faut retirer de « ${l.name} » : plus tu tiens, plus la flamme avance ; les bords et ce qui contraste résistent`;
    const who = typeof C.people === 'number' && C.people > 0 ? ' ; les personnes trouvées (voile vert) résistent' : '';
    return `${Math.round(burntShare(C.F) * 100)} % consumé : appuie encore par petites pressions, puis valide (✓)${who}`;
  };

  /** Couches visibles posées au-dessus d'une couche (elles la cachent). */
  const coveringLayers = (l: Layer) => {
    const ord = renderOrder(doc.layers);
    return ord.slice(ord.findIndex((x) => x.id === l.id) + 1).filter((x) => x.visible);
  };

  /** Grille de recherche des contours, en unités du format. */
  const edgeGrid = (l: Layer): EdgeGrid | null => {
    const pts = edgesFor(l)?.pts ?? [];
    const n = pts.length / 2;
    const xs = new Float32Array(n);
    const ys = new Float32Array(n);
    // les contours cachés par les couches du dessus n'aimantent pas
    const covers = coveringLayers(l).map((x) => maskRings(x, f));
    let k = 0;
    for (let i = 0; i < n; i++) {
      const { x, y } = localToPage(l, f, pts[i * 2]!, pts[i * 2 + 1]!);
      if (x < 0 || y < 0 || x > f.width || y > f.height || covers.some((r) => insideRings(r, x, y))) continue;
      xs[k] = x;
      ys[k++] = y;
    }
    // la silhouette des personnes détectées aimante aussi, tous les ~2 px d'écran
    const extra: number[] = [];
    const g = autoSubject(l);
    if (g) {
      const step = 2 / scale;
      for (const ring of ringsOfGeom(g))
        for (let i = 0; i < ring.length; i++) {
          const a = localToPage(l, f, ring[i]!.x, ring[i]!.y);
          const c = localToPage(l, f, ring[(i + 1) % ring.length]!.x, ring[(i + 1) % ring.length]!.y);
          const n2 = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) / step));
          for (let j = 0; j < n2; j++) {
            const x = a.x + ((c.x - a.x) * j) / n2;
            const y = a.y + ((c.y - a.y) * j) / n2;
            if (x < 0 || y < 0 || x > f.width || y > f.height || covers.some((r) => insideRings(r, x, y))) continue;
            extra.push(x, y);
          }
        }
    }
    if (!k && !extra.length) return null;
    const X = new Float32Array(k + extra.length / 2);
    const Y = new Float32Array(k + extra.length / 2);
    X.set(xs.subarray(0, k));
    Y.set(ys.subarray(0, k));
    for (let i = 0; i < extra.length / 2; i++) {
      X[k + i] = extra[i * 2]!;
      Y[k + i] = extra[i * 2 + 1]!;
    }
    return new EdgeGrid(X, Y, EDGE_RADIUS / scale);
  };

  /**
   * Aide continue : la silhouette des personnes d'une photo (masque préparé dès l'entrée de l'image,
   * sans geste ni bouton), en coordonnées de la couche et gardée dans sa découpe. null tant que le
   * masque n'est pas prêt, ou s'il n'y a personne.
   */
  const autoSubjects = useRef(new Map<string, { sig: string; geom: MultiPolygon }>());
  const autoSubject = (l: Layer): MultiPolygon | null => {
    if (l.kind !== 'photo' || !l.src) return null;
    const m = peopleReady(l.src);
    const im = imageFor(l.src, redraw);
    if (!m || !im) {
      if (m === undefined) void peopleMask(l.src).then(() => redraw());
      return null;
    }
    const b = layerBox(l, f);
    const sig = `${l.src}|${l.cut ?? ''}|${l.molded ? 1 : 0}|${b.w.toFixed(1)}|${b.h.toFixed(1)}`;
    const hit = autoSubjects.current.get(l.id);
    if (hit?.sig === sig) return hit.geom.length ? hit.geom : null;
    // la photo est posée « couvrante », centrée : le masque déborde de la couche de part et d'autre
    const kk = Math.max(b.w / im.naturalWidth, b.h / im.naturalHeight);
    const [sx, sy] = [b.w / (im.naturalWidth * kk), b.h / (im.naturalHeight * kk)];
    const crop = { u0: 0.5 - 0.5 / sx, u1: 0.5 + 0.5 / sx, v0: 0.5 - 0.5 / sy, v1: 0.5 + 0.5 / sy };
    const geom = subjectGeom(m, localRings(l), crop);
    autoSubjects.current.set(l.id, { sig, geom });
    return geom.length ? geom : null;
  };
  /**
   * Ciseaux et scalpel, aimant allumé : si le tracé entoure à peu près une ou plusieurs personnes
   * détectées (couvertes aux 3/5 et tracé pas beaucoup plus grand qu'elles, ou couvertes aux 85 %),
   * la découpe prend leur contour. Sinon, ou aimant coupé, le tracé est gardé tel quel.
   */
  const snapToSubject = (l: Layer, lasso: Pt[], piece: MultiPolygon): MultiPolygon | null => {
    const g = magnet ? autoSubject(l) : null;
    if (!g) return null;
    const cover = g.map((poly) => {
      const a = geomArea([poly]);
      return a > 0 ? geomArea(intersect(ringsOfGeom([poly]), [lasso])) / a : 0;
    });
    const area = Math.max(1e-9, geomArea(piece));
    // entourée à peu près (aux 3/5, tracé pas trop large), ou entièrement (aux 85 %, même de loin)
    const loose = g.filter((_, i) => cover[i]! >= 0.6);
    const r1 = geomArea(loose) / area;
    if (loose.length && r1 >= 0.45 && r1 <= 1.8) return loose;
    const whole = g.filter((_, i) => cover[i]! >= 0.85);
    return whole.length && geomArea(whole) / area >= 0.08 ? whole : null;
  };

  /** Aimante un point sur le contour détecté le plus proche, s'il est assez près. */
  const snapEdge = (grid: EdgeGrid | null, p: Pt) => {
    const q = grid?.nearest(p.x, p.y, EDGE_RADIUS / scale);
    return q ? { p: q, hit: true } : { p, hit: false };
  };

  /**
   * Fin d'un tracé de ciseaux. Comme avec de vrais ciseaux, la couche touchée
   * donne deux couches : le morceau (découpe ∩ tracé), posé au-dessus et un peu
   * soulevé, et le complément (découpe − tracé) qui reste en place. Le morceau
   * ne peut jamais déborder de la forme initiale. Tracé dans le vide : un
   * nouveau papier découpé.
   */
  /**
   * Découpe en chemin : le trait traverse la forme choisie et la sépare en
   * autant de morceaux qu'il en délimite. Le trait est épaissi d'une fraction
   * de pixel, retiré de la forme, et chaque partie restante devient un élément.
   */
  const finishPath = (line: Pt[]) => {
    const sel = doc.layers.find((l) => l.id === selected);
    if (!sel || sel.kind === 'surface' || line.length < 2) return redraw();
    // un masque se coupe en deux fenêtres qui se couvriraient l'une l'autre
    if (invertOf(sel)) {
      setToast('Une surface inversée ne se découpe pas : décoche « Surface inversée » le temps de la couper');
      return redraw();
    }
    // on prolonge un peu les extrémités pour bien sortir de la forme
    const ext = (a: Pt, b: Pt) => {
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const k = 3 / scale / d;
      return { x: a.x + (a.x - b.x) * k, y: a.y + (a.y - b.y) * k };
    };
    const pts = [ext(line[0]!, line[1]!), ...line, ext(line[line.length - 1]!, line[line.length - 2]!)];
    const hw = 0.35 / scale;
    const quads = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 1e-9) continue;
      const nx = (-(b.y - a.y) / d) * hw;
      const ny = ((b.x - a.x) / d) * hw;
      // chaque segment déborde un peu sur le suivant : pas de trou aux jointures
      const ux = ((b.x - a.x) / d) * hw;
      const uy = ((b.y - a.y) / d) * hw;
      quads.push(
        [
          { x: a.x - ux + nx, y: a.y - uy + ny },
          { x: b.x + ux + nx, y: b.y + uy + ny },
          { x: b.x + ux - nx, y: b.y + uy - ny },
          { x: a.x - ux - nx, y: a.y - uy - ny },
        ].map((q) => toLocal(sel, q.x, q.y)),
      );
    }
    const b = layerBox(sel, f);
    const parts = splitByCut(localRings(sel), quads)
      .map((rings) => ({ rings, area: geomArea([rings.map((r) => r.map((q) => [q.x, q.y] as [number, number]))]) }))
      .filter((x) => x.area * b.w * b.h * scale * scale > 30)
      .sort((x, y) => y.area - x.area);
    if (parts.length < 2) {
      setToast(`Le chemin doit traverser « ${sel.name} » de part en part`);
      return redraw();
    }
    const eps = 0.6 / (scale * Math.max(b.w, b.h));
    const cuts = parts.map((x) => ringsToPath(x.rings, eps));
    // scalpel : les morceaux restent un seul ensemble (solidaires), comme une incision ; ciseaux : ils se séparent
    const link = blade === 'scalpel' ? (sel.link ?? uid()) : undefined;
    const extra: Layer[] = cuts.slice(1).map((c, i) => ({ ...structuredClone(sel), id: uid(), name: `${sel.name} · morceau ${i + 2}`, ...carve(sel, { cut: c }), ...(link ? { link } : {}) }));
    update((d) => {
      const layers = d.layers.map((x) => (x.id === sel.id ? { ...x, ...carve(sel, { cut: cuts[0] }), ...(link ? { link } : {}) } : x));
      layers.splice(layers.findIndex((x) => x.id === sel.id) + 1, 0, ...extra);
      return { ...d, layers };
    });
    // l'ensemble entier reste choisi
    setSelected(sel.id);
    setToast(link ? `« ${sel.name} » incisée en ${parts.length} morceaux solidaires : un toucher les choisit tous, Maj un seul` : `« ${sel.name} » séparée en ${parts.length} morceaux : glisse-les pour les placer`);
  };

  /**
   * Sépare une couche en deux : le morceau (géométrie en coordonnées de la couche), posé
   * au-dessus, et le reste qui garde la place. Ciseaux : le morceau est un peu décalé ;
   * scalpel : il reste en place, lié à son objet.
   */
  const detach = (l: Layer, piece: MultiPolygon, rest: MultiPolygon, label = 'morceau', how: 'scissors' | 'scalpel' = blade) => {
    if (invertOf(l)) return void setToast('Une surface inversée ne se découpe pas : décoche « Surface inversée » le temps de la couper');
    const b = layerBox(l, f);
    const eps = 0.6 / (scale * Math.max(b.w, b.h));
    const pieceCut = ringsToPath(ringsOfGeom(piece), eps);
    const restPath = ringsToPath(ringsOfGeom(rest), eps);
    const m = Math.min(f.width, f.height);
    const scalpel = how === 'scalpel';
    const group = scalpel ? (l.link ?? uid()) : undefined;
    const morceau: Layer = {
      ...structuredClone(l),
      id: uid(),
      name: `${l.name} · ${label}`,
      ...carve(l, { cut: pieceCut }),
      height: l.height,
      // ciseaux : légèrement décalé, comme un morceau qu'on vient de détacher ; scalpel : en place, lié
      dx: scalpel ? l.dx : l.dx + (0.012 * m) / f.width,
      dy: scalpel ? l.dy : l.dy + (0.012 * m) / f.height,
      ...(scalpel ? { link: group } : {}),
    };
    update((d) => {
      const layers = d.layers.map((x) => (x.id === l.id ? { ...x, ...carve(l, { cut: restPath }), ...(scalpel ? { link: group } : {}) } : x));
      layers.splice(layers.findIndex((x) => x.id === l.id) + 1, 0, morceau);
      return { ...d, layers };
    });
    setSelected(morceau.id);
    setToast(scalpel ? `« ${l.name} » incisée : le morceau reste en place, lié à son objet` : `« ${l.name} » découpée : le morceau est posé dessus`);
  };

  const finishCut = (raw: Pt[]) => {
    const lasso = simplifyRing(raw, 0.8 / scale);
    if (lasso.length < 4) return redraw();
    const xs = lasso.map((p) => p.x);
    const ys = lasso.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if ((x1 - x0) * scale < 12 || (y1 - y0) * scale < 12) return redraw();
    const lassoArea = (x1 - x0) * (y1 - y0);
    const sel = doc.layers.find((l) => l.id === selected);
    // la couche choisie d'abord, puis de haut en bas
    const order = [sel, ...[...renderOrder(doc.layers)].reverse()].filter((l, i, a): l is Layer => !!l && l.visible && l.kind !== 'surface' && a.indexOf(l) === i);
    for (const l of order) {
      const b = layerBox(l, f);
      const local = lasso.map((p) => toLocal(l, p.x, p.y));
      const shape = localRings(l);
      const piece = intersect(shape, [local]);
      const pa = geomArea(piece) * b.w * b.h;
      // une couche à peine effleurée n'est découpée que si elle est choisie
      if (pa < lassoArea * 1e-4 || (l !== sel && pa < lassoArea * 0.03)) continue;
      // aide continue : un tracé qui entoure à peu près une personne détectée colle à son contour
      const snapped = snapToSubject(l, local, piece);
      if (snapped) {
        const rest = subtract(shape, ringsOfGeom(snapped));
        if (geomArea(rest) * b.w * b.h >= lassoArea * 1e-4) {
          if (l.id !== selected) setSelected(l.id);
          detach(l, snapped, rest, 'sujet');
          setToast('Découpe collée à la silhouette détectée. Pour garder ton tracé : Annuler, en haut, puis coupe l’aimant');
          return;
        }
      }
      const rest = subtract(shape, [local]);
      if (geomArea(rest) * b.w * b.h < lassoArea * 1e-4) {
        setToast(`Le tracé englobe toute « ${l.name} »`);
        return redraw();
      }
      detach(l, piece, rest);
      return;
    }
    const m = Math.min(f.width, f.height);
    const w = x1 - x0;
    const h = y1 - y0;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const a = anchorFor(reperes.frame, f, cx, cy);
    const n = doc.layers.filter((l) => l.name.startsWith('Papier découpé')).length + 1;
    const local = lasso.map((p) => ({ x: (p.x - x0) / w, y: (p.y - y0) / h }));
    const layer: Layer = {
      id: uid(),
      name: `Papier découpé ${n}`,
      kind: 'support',
      anchor: a.anchor,
      dx: a.dx,
      dy: a.dy,
      w: w / m,
      h: h / m,
      cut: ringsToPath(ringsOfGeom(intersect([local], [local])), 0.6 / (scale * Math.max(w, h))),
      guide: 0,
      height: 0,
      visible: true,
      strokes: [],
    };
    update((d) => ({ ...d, layers: [...d.layers, layer] }));
    setSelected(layer.id);
    setToast('Papier découpé : peins-le au stylet');
  };

  // --- ajout de couches ---
  /** Léger bombé posé d'office sur une forme, par le biseau : il se règle ou s'annule dans Volume. */
  const defaultBevel = (sh: string): Partial<Layer> => {
    const dome = ['circle', 'oval', 'drop', 'blob', 'moon', 'semicircle', 'arch'];
    const cone = ['star', 'diamond', 'leaf'];
    return dome.includes(sh) ? { bevel: 0.6, bevelSoft: 0.8 } : cone.includes(sh) ? { bevel: 0.4, bevelSoft: 0 } : { bevel: 0.35, bevelSoft: 0.65 };
  };
  /** Objet en pièces : une couche par pièce, toutes dans la même boîte, solidaires. */
  const addKit = (kit: Kit) => {
    const a = anchorFor(reperes.frame, f, f.width / 2, f.height / 2);
    const k = 0.62;
    const [w, h] = kit.ratio >= 1 ? [k, k / kit.ratio] : [k * kit.ratio, k];
    const group = uid();
    // couleurs du dessin : celles que la palette a déjà (ou presque) sont reprises, les autres s'y ajoutent
    const guides = [...doc.guides];
    const colors = guides.map((g) => (g.type === 'color' ? g.color : guideColor(g, 0.5)));
    let added = 0;
    const guideFor = (hex: string, name: string) => {
      const n = nearestOf(hex, colors);
      if (n.d <= SAME_COLOR) return n.i;
      guides.push({ name, type: 'color', color: hex, from: kit.name });
      colors.push(hex);
      added++;
      return guides.length - 1;
    };
    const layers: Layer[] = kit.parts.map((p) => ({
      id: uid(),
      name: `${kit.name} · ${p.name}`,
      kind: 'shape',
      anchor: a.anchor,
      dx: a.dx,
      dy: a.dy,
      w,
      h,
      guide: guideFor(p.color, p.name),
      cut: p.d,
      height: Math.round((0.12 + p.lift) * 1000) / 1000,
      ...(p.volume ? { volume: p.volume } : {}),
      link: group,
      visible: true,
      strokes: [],
    }));
    update((d) => ({ ...d, guides, layers: [...d.layers, ...layers] }));
    setSelected(layers[0]!.id);
    setBubble(null);
    setToast(
      `« ${kit.name} » posé en ${layers.length} pièces solidaires${added ? `, ${added} couleur${added > 1 ? 's' : ''} ajoutée${added > 1 ? 's' : ''} à la palette` : ''} : touche une pièce pour sa couleur, son matériau, son volume`,
    );
    setToastUndo(added > 0);
  };
  const importKit = async (file: File) => {
    try {
      addKit(kitFromSvg(await file.text(), file.name.replace(/\.svg$/i, '')));
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Ce dessin SVG n’a pas pu être lu');
    }
  };

  const addLayer = (kind: 'shape' | 'photo', opts: { shape?: ShapeKind; src?: string; name: string; ratio?: number; size?: number; at?: Pt; cut?: string; ref?: string; extra?: Partial<Layer>; with?: Array<Partial<Layer>> }) => {
    const a = anchorFor(reperes.frame, f, opts.at?.x ?? f.width / 2, opts.at?.y ?? f.height / 2);
    let w = 0.4;
    let h = 0.4;
    if (opts.shape === 'arch') h = 0.5;
    if (opts.shape === 'rounded') [w, h] = [0.5, 0.34];
    if (opts.shape === 'triangle') h = 0.36;
    if (opts.shape && isSilhouette(opts.shape)) {
      const r = silhouetteRatio(opts.shape);
      [w, h] = r >= 1 ? [0.45, 0.45 / r] : [0.45 * r, 0.45];
    }
    const k = opts.size ?? 0.7;
    if (kind === 'photo') [w, h] = opts.ratio ? (opts.ratio >= 1 ? [k, k / opts.ratio] : [k * 0.86 * opts.ratio, k * 0.86]) : [k, k * 0.72];
    const layer: Layer = {
      id: uid(),
      name: opts.name,
      kind,
      shape: opts.shape,
      anchor: a.anchor,
      dx: 0,
      dy: 0,
      w,
      h,
      guide: kind === 'shape' ? guide : 0,
      src: opts.src,
      cut: opts.cut,
      ref: opts.ref,
      height: 0,
      ...(kind === 'shape' && opts.shape ? defaultBevel(opts.shape) : {}),
      visible: true,
      strokes: [],
      ...opts.extra,
    };
    // forme en plusieurs morceaux : une couche par pièce, dans la même boîte, solidaires (chacune sa teinte, son bord)
    const pieces = kind === 'shape' && opts.shape && isSilhouette(opts.shape) && !opts.cut ? silhouettePieces(opts.shape) : [];
    if (pieces.length > 1) {
      const group = uid();
      const parts: Layer[] = pieces.map((rings, i) => ({ ...layer, id: i ? uid() : layer.id, name: `${opts.name} · pièce ${i + 1}`, cut: ringsToPath(rings, 0.0008, 30), link: group }));
      update((d) => ({ ...d, layers: [...d.layers, ...parts] }));
      setSelected(layer.id);
      setBubble(null);
      setTool(lastEdit.current);
      setCoupeOpen((o) => ({ key: 'shape', n: (o?.n ?? 0) + 1 }));
      setToast(`« ${opts.name} » posé en ${parts.length} pièces solidaires : touche une pièce pour sa teinte, son bord, sa lueur`);
      setToastUndo(false);
      return;
    }
    // objets posés avec lui (éléments détachés d'un personnage) : même place, même hauteur, leur propre largeur
    const more = (opts.with ?? []).map((x): Layer => {
      const r = x.views?.find((v) => v.view === x.view)?.ratio;
      return { ...layer, ...x, id: uid(), w: r ? layer.h * r : layer.w };
    });
    update((d) => seatLayers({ ...d, layers: [...d.layers, layer, ...more] }, [layer.id]));
    setSelected(layer.id);
    setBubble(null);
    if (kind === 'shape') {
      // une forme posée : ses paramètres s'ouvrent tout de suite
      setTool(lastEdit.current);
      setCoupeOpen((o) => ({ key: 'shape', n: (o?.n ?? 0) + 1 }));
      setToast(`Règle la forme de « ${opts.name} » ici ; glisse-la sur la page pour la placer`);
      setToastUndo(false);
    } else {
      setTool(lastEdit.current);
      setCoupeOpen((o) => ({ key: 'look', sec: 'image', n: (o?.n ?? 0) + 1 }));
    }
  };
  /** Pose une forme animée (compte à rebours, oiseau, hélice) : la lecture démarre, ses réglages s'ouvrent. */
  const addAnim = async (gen: Generator) => {
    // ses gestes de départ sont posés sur la frise : ils s'y déplacent, s'y répètent ou s'en retirent
    const anim = withActs(newAnim(gen), timing);
    if (typeof anim.font === 'string') {
      await loadFonts();
      await ensureFont(anim.font);
    }
    const r = animRatio(anim);
    const k = gen.size ?? 0.55;
    const [w, h] = r >= 1 ? [k, k / r] : [k * r, k];
    const a = anchorFor(reperes.frame, f, f.width / 2, f.height / 2);
    const layer: Layer = { id: uid(), name: gen.name, kind: 'shape', anchor: a.anchor, dx: 0, dy: 0, w, h, guide, anim, height: 0.04, visible: true, strokes: [] };
    // sticker en pièces : une couche par pièce, dans la même boîte, solidaires ; chacune part sur une teinte de la palette
    const group = uid();
    const n = doc.guides.length || 1;
    const parts: Layer[] = gen.parts?.length
      ? gen.parts.map((p, i) => ({ ...layer, id: i ? uid() : layer.id, name: `${gen.name} · ${p.name}`, anim: { ...anim, part: p.id, set: group }, guide: (guide + (p.tint ?? 0)) % n, link: group, ...partLayer(p) }))
      : [layer];
    update((d) => ({ ...d, layers: [...d.layers, ...parts] }));
    setSelected(layer.id);
    setBubble(null);
    // une forme sans geste posé au départ (buste d'alpaga) reste une forme : le mode animation ne s'ouvre pas
    const still = !anim.acts?.length;
    if (!still) {
      setAnimPlay(true);
      // ajouter une forme animée ouvre le mode animation (à l'ouverture d'une composition, il reste fermé)
      setAnimMode(true);
      setAnimBarOut(true);
    }
    setTool(lastEdit.current);
    setCoupeOpen((o) => ({ key: 'shape', n: (o?.n ?? 0) + 1 }));
    setToast(
      still
        ? `« ${gen.name} » : ses réglages sont dans l'onglet Forme ; « Surface inversée » en fait un masque, ses gestes se posent dans l'onglet Animation`
        : `« ${gen.name} » s'anime : ses gestes et ses mouvements se posent dans l'onglet Animation ; teinte, bord et lueur s'appliquent comme sur une forme`,
    );
    setToastUndo(false);
  };
  /** Pose un texte dans le style choisi, prêt à être réécrit. */
  const addText = async (p: TextPreset) => {
    await loadFonts();
    await ensureFont(p.style.font);
    const t: TextStyle = { content: p.sample, ...p.style };
    const c = textCut(t);
    // corps de départ : une ligne haute d'un dixième du petit côté
    const h = p.size ?? 0.1;
    const n = doc.guides.length || 1;
    // couleurs de la variante quand le document les a : texte pour les lettres, bordure de texte pour le contour,
    // couleur principale pour la lueur du néon (sa couleur tient à l'effet, les lettres gardent la couleur choisie)
    const text = p.extra === 'neon' ? guide : (roleIndex(doc.guides, 'texte') ?? guide);
    const outline = roleIndex(doc.guides, 'bordure') ?? (guide + 1) % n;
    const accent = roleIndex(doc.guides, 'principale') ?? (guide + 1) % n;
    const layer: Layer = {
      id: uid(),
      name: `Texte ${p.name.toLowerCase()}`,
      kind: 'text',
      text: t,
      anchor: anchorFor(reperes.frame, f, f.width / 2, f.height / 2).anchor,
      dx: 0,
      dy: 0,
      w: h * c.ratio,
      h,
      guide: text,
      height: p.extra === 'shadow' ? 0.25 : p.extra === 'sticker' ? 0.12 : 0,
      ...(p.extra === 'neon' ? { glow: { style: 'neon' as const, guide: accent, distance: 0, width: 0.2 } } : {}),
      ...(p.extra === 'sticker' ? { border: { style: 'round' as const, guide: outline, width: 0.025 } } : {}),
      ...(p.extra === 'stamp' ? { border: { style: 'stamp' as const, guide: outline, width: 0.012 } } : {}),
      visible: true,
      strokes: [],
    };
    // trop large pour la page : on réduit
    const m = Math.min(f.width, f.height);
    const maxW = (f.width / m) * 0.86;
    if (layer.w > maxW) [layer.w, layer.h] = [maxW, (maxW / layer.w) * layer.h];
    update((d) => seatLayers({ ...d, layers: [...d.layers, layer] }, [layer.id]));
    setSelected(layer.id);
    // l'éditeur d'objet s'ouvre sur le contenu du texte
    setTool(lastEdit.current);
    setCoupeOpen((o) => ({ key: 'content', sec: 'image', n: (o?.n ?? 0) + 1 }));
    setBubble(null);
  };
  /** Change la typographie d'un texte en gardant son corps : la boîte suit les lettres. */
  const patchText = (l: Layer, next: Partial<TextStyle>, history: boolean) => {
    if (!l.text) return;
    // texte modelé : c'est une forme, ses lettres reviennent seulement avec « Revenir au texte »
    if (l.molded) return setToast('Ce texte est modelé : « Annuler le modelage » pour le modifier');
    // les autres textes choisis prennent la même typographie (chacun garde ses mots et ses modelages)
    const { content: _c, swashes: _s, molds: _m, ...style } = next;
    const others = l.id === picked[0]?.id && Object.keys(style).length ? picked.slice(1).filter((o) => o.text && !o.molded) : [];
    patchMany([[l.id, textPatch(l, next)], ...others.map((o) => [o.id, textPatch(o, style)] as [string, Partial<Layer>])], history);
  };
  const textPatch = (l: Layer, next: Partial<TextStyle>): Partial<Layer> => {
    const t = withShown({ ...l.text!, ...next }, fieldSrc);
    // enveloppe et prolongements : les lettres restent où elles sont, la boîte s'adapte autour
    if ('warp' in next || 'swashes' in next || 'molds' in next) return placeText(l, t);
    const [a, b] = [textCut(l.text!), textCut(t)];
    const k = l.h / (a.bh || 1);
    return resizeHeld(l, Math.max(0.01, b.bw * k), Math.max(0.01, b.bh * k), { text: t, cut: undefined });
  };
  /** Nouvelle boîte d'un texte dont les lettres ne bougent pas sur la page (seule l'encre autour change). */
  const placeText = (l0: Layer, t: TextStyle): Partial<Layer> => {
    const l = ungrip(l0, f);
    const [a, b] = [textCut(l.text!), textCut(t)];
    const m = Math.min(f.width, f.height);
    const k = l.h / (a.bh || 1);
    const ux = (b.ox + b.bw / 2 - (a.ox + a.bw / 2)) * k * m;
    const uy = (b.oy + b.bh / 2 - (a.oy + a.bh / 2)) * k * m;
    const r = l.rot ?? 0;
    const [c, sn] = [Math.cos(r), Math.sin(r)];
    return { text: t, cut: undefined, grip: undefined, w: Math.max(0.01, b.bw * k), h: Math.max(0.01, b.bh * k), dx: l.dx + (ux * c - uy * sn) / f.width, dy: l.dy + (ux * sn + uy * c) / f.height };
  };
  // les champs des textes suivent la campagne (sa date, son lieu…) ; un document gelé garde ses valeurs
  useEffect(() => {
    if (doc.frozen) return;
    const stale = doc.layers.filter((l) => l.text && !l.molded && !l.locked && shownStale(l.text, fieldSrc));
    if (stale.length) patchMany(stale.map((l) => [l.id, textPatch(l, {})] as [string, Partial<Layer>]), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldSrc, doc.layers, doc.frozen]);
  const swashFrame = useRef(0);
  // Prolonger se range quand on change de texte ou d'outil
  useEffect(() => setSwash((s) => (s.on ? { ...s, on: false } : s)), [selected, tool]);
  // fin du contexte : quitter la peinture, changer d'élément ou d'outil, choisir un autre objet sèche la passe fraîche
  useEffect(() => {
    const w = wetPass.current;
    if (!w) return;
    if (tool !== 'paint' || w.ctx !== wetCtx || (selected && selected !== w.layer)) dryPass();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, wetCtx, selected]);
  useEffect(() => {
    if (swash.on) {
      setToast(
        swash.mode === 'mold'
          ? 'De l’intérieur, tire le trait ; de l’extérieur, repousse-le'
          : swash.mode === 'orn'
            ? 'Dessine une boucle ou une ligne : elle se lisse et s’ajoute au titre'
            : 'Dessine depuis une lettre pour la prolonger',
      );
      setToastUndo(false);
    }
  }, [swash.on, swash.mode]);
  /** Pose le modelage en cours sur la découpe (en direct pendant le geste). */
  /** Relief : rayon de la pointe en pixels de la carte, le même que le repère qui suit le stylet (swash.r unités de modelage). */
  const reliefRadius = (l: Layer, mapW: number) => (swash.r * MOLD_UNIT * Math.min(f.width, f.height) * mapW) / layerBox(l, f).w;
  /** Relief : forme de la pointe, tournée dans le repère de la carte (celui de l'objet). */
  const reliefTip = (l: Layer) => {
    const { tip, rot } = moldTip(swash);
    return tip === 'round' ? {} : { tip, rot: rot - view.rot - (l.rot ?? 0) };
  };
  /** Plume : la pointe choisie et son angle dans le repère de l'objet (ronde : un trait égal). */
  const ornNib = (l: Layer) => {
    const { tip, rot } = moldTip(swash);
    return tip === 'round' ? {} : { tip, nib: rot - view.rot - (l.rot ?? 0) };
  };
  /** Relief : touches de sculpteur le long du geste, de la dernière touche jusqu'à `to` (pixels de la carte). */
  const sculpt = (to: [number, number], pr: number) => {
    const L = live.current;
    if (L.kind !== 'bump' || !L.bump || !L.orig) return;
    const B = L.bump;
    const rad = reliefRadius(L.orig, B.w);
    const t = reliefTip(L.orig);
    const force = (swash.k ?? 1) * (0.4 + 0.8 * pr);
    // Niveler : chaque touche fait une part du chemin vers la hauteur gardée
    const k = B.level !== undefined ? 0.2 * force : (swash.sculpt === 'dig' ? -1 : 1) * 0.06 * force;
    const [x0, y0] = B.at;
    const n = Math.max(1, Math.ceil(Math.hypot(to[0] - x0, to[1] - y0) / Math.max(1, rad * 0.25)));
    for (let i = 1; i <= n; i++) dab(B.H, B.w, B.h, x0 + ((to[0] - x0) * i) / n, y0 + ((to[1] - y0) * i) / n, rad, k, t, B.level);
    B.at = to;
    if (!swashFrame.current)
      swashFrame.current = requestAnimationFrame(() => {
        swashFrame.current = 0;
        const LL = live.current;
        if (LL.kind !== 'bump' || !LL.bump || !LL.layer) return;
        const enc = encodeBump(LL.bump.w, LL.bump.h, LL.bump.H);
        const id = LL.layer;
        setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === id ? { ...x, bump: enc } : x)) }));
      });
  };
  const smoothRelief = (l: Layer) => {
    if (!l.bump) return;
    patchLayer(l.id, { bump: encodeBump(l.bump.w, l.bump.h, smoothBump(bumpHeights(l.bump), l.bump.w, l.bump.h)) }, true);
  };
  const applyMold = (final: boolean) => {
    const L = live.current;
    if (L.kind !== 'mold' || !L.orig || !L.mold || !L.base || !L.pristine) return;
    const o = L.orig;
    const n = (L.mold.orn ?? L.mold).pts.length;
    if (final && n < 2) {
      past.current.pop();
      return void setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? o : x)) }));
    }
    const m = { ...L.mold, pts: [...L.mold.pts], ...(L.mold.orn ? { orn: { ...L.mold.orn, pts: [...L.mold.orn.pts] } } : {}), live: !final };
    const patch = carve(o, moldPatch(o, f, L.base, L.pristine, m), L.t0);
    setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? { ...o, ...patch } : x)) }));
  };
  /** Lisser : seules les parties modelées s'adoucissent, le reste garde son dessin d'origine. */
  const smoothMold = (l: Layer) => {
    if (!l.molded) return;
    patchLayer(l.id, carve(l, moldPatch(l, f, currentPx(l), pristinePx(l), { pts: [], r: 0, smooth: 0.035 * unitPx(l) })), true);
  };
  const toggleSpill = () => {
    setSpill(!spill);
    setToast(spill ? 'L’encre reste dans la forme' : 'Déborder : l’encre sort de la forme et repousse son contour (« Annuler le modelage » dans l’onglet Forme pour l’annuler)');
    setToastUndo(false);
  };
  const unmold = (l: Layer) => {
    if (!l.molded) return;
    patchLayer(l.id, unmoldPatch(l, f), true);
    setToast(l.kind === 'text' ? 'Le texte retrouve ses lettres et tous ses attributs' : l.kind === 'photo' ? 'La photo retrouve son cadre' : 'La forme retrouve son dessin d’origine');
  };
  /** Pose le prolongement en cours sur le texte (en direct pendant le tracé). */
  const applySwash = (final: boolean) => {
    const L = live.current;
    if (L.kind !== 'swash' || !L.orig?.text) return;
    const o = L.orig;
    const n = (L.sw ?? L.mold?.orn ?? L.mold)?.pts.length ?? 0;
    if (final && n < 2) {
      // simple toucher : rien n'est tracé
      past.current.pop();
      return void setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? o : x)) }));
    }
    const patch = placeText(
      o,
      L.sw
        ? { ...o.text!, swashes: [...(o.text!.swashes ?? []), { ...L.sw, pts: [...L.sw.pts] }] }
        : { ...o.text!, molds: [...(o.text!.molds ?? []), { pts: [...L.mold!.pts], r: L.mold!.r, ...(L.mold!.orn ? { orn: { ...L.mold!.orn, pts: [...L.mold!.orn.pts] } } : {}), ...(final ? {} : { live: true }) }] },
    );
    setDoc((d) => ({ ...d, layers: d.layers.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) }));
  };
  /**
   * Nouvelle taille d'une couche qui respecte son ancrage et ses marges : le point d'ancrage garde
   * sa place relative dans la boîte (ancré à gauche, le texte s'allonge vers la droite), puis les
   * bords tenus sur une marge ou un bord de page y restent, quitte à réduire l'ensemble.
   */
  const resizeHeld = (l0: Layer, w: number, h: number, extra: Partial<Layer>, depth = 0): Partial<Layer> => {
    // accroché par un sommet : le point d'ancrage devient un décalage, il garde sa place relative dans la boîte
    const l = ungrip(l0, f);
    const m = Math.min(f.width, f.height);
    const b = layerBox(l, f);
    const ax = b.cx - l.dx * f.width;
    const ay = b.cy - l.dy * f.height;
    const rot = l.rot ?? 0;
    const [c, sn] = [Math.cos(rot), Math.sin(rot)];
    // décalage centre - ancre dans le repère de la couche
    const ox = (b.cx - ax) * c + (b.cy - ay) * sn;
    const oy = -(b.cx - ax) * sn + (b.cy - ay) * c;
    const keep = (o: number, half: number, half2: number) => (Math.abs(o) <= half ? (o * half2) / (half || 1) : o - Math.sign(o) * (half - half2));
    const nx = keep(ox, b.w / 2, (w * m) / 2);
    const ny = keep(oy, b.h / 2, (h * m) / 2);
    const cx = ax + nx * c - ny * sn;
    const cy = ay + nx * sn + ny * c;
    const n: Layer = { ...l, ...extra, w, h, dx: (cx - ax) / f.width, dy: (cy - ay) / f.height };
    let held = n.pins ? holdPins({ ...doc, layers: [n] }, f).layers[0]! : n;
    // ce qui tenait dans la marge (ou la page) y reste : réduit s'il le faut, puis ramené dedans
    const e = edgeLines(f);
    const z = e.margin ?? e.page;
    const tol = 0.5 / scale;
    const inside = (bb: { x0: number; x1: number; y0: number; y1: number }) => bb.x0 >= z.left - tol && bb.x1 <= z.right + tol && bb.y0 >= z.top - tol && bb.y1 <= z.bottom + tol;
    if (!depth && inside(pageBounds(l, f)) && !inside(pageBounds(held, f))) {
      let bb = pageBounds(held, f);
      const k = Math.min(1, (z.right - z.left) / (bb.x1 - bb.x0), (z.bottom - z.top) / (bb.y1 - bb.y0));
      if (k < 1) held = { ...held, ...resizeHeld(l, w * k * 0.999, h * k * 0.999, extra, 1) };
      bb = pageBounds(held, f);
      const sx = bb.x0 < z.left ? z.left - bb.x0 : bb.x1 > z.right ? z.right - bb.x1 : 0;
      const sy = bb.y0 < z.top ? z.top - bb.y0 : bb.y1 > z.bottom ? z.bottom - bb.y1 : 0;
      held = { ...held, dx: held.dx + sx / f.width, dy: held.dy + sy / f.height };
    }
    return { ...extra, grip: undefined, w: held.w, h: held.h, dx: held.dx, dy: held.dy };
  };
  /** Pose un élément de la bibliothèque : centré, ou là où il a été lâché sur la page. */
  const insertItem = async (it: LibItem, client?: { x: number; y: number }) => {
    let src = it.src;
    if (it.tint) {
      // décor à la craie : ses traits prennent la couleur choisie dans la palette
      try {
        const svg = await (await fetch(it.src)).text();
        const c = guideColor(doc.guides[guide]);
        src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/stroke:\s*(black|#000000|#000)\b/gi, `stroke:${c}`).replace(/stroke="(black|#000000|#000)"/gi, `stroke="${c}"`));
      } catch {
        /* on garde le décor tel quel */
      }
    }
    const size = it.shelf === 'logos' ? 0.5 : it.tags.includes('paysage') ? 1 : it.shelf === 'illustrations' ? 0.55 : 0.7;
    const cut = it.rings?.length
      ? ringsToPath(
          it.rings.map((r) => r.map(([x, y]) => ({ x, y }))),
          0.003,
        )
      : undefined;
    const at = client ? toPage(client.x, client.y) : undefined;
    if (it.views?.length) {
      // illustration orientée : toutes ses vues, montrée dans celle choisie sur l'anneau de la vignette
      const { ratio, ...extra } = characterOf(await Promise.all(it.views.map(async (v) => ({ view: v.view, src: v.src, ratio: v.w / v.h, ...(await silhouetteRig(v.src, v.view, v.w / v.h)) }))));
      extra.views = [...extra.views!, ...(await mirroredViews(viewsOf({ ...extra, w: ratio, h: 1 } as Layer)))].map((v) => (v.view === extra.view ? { ...v, src: '' } : v));
      // tourné vers la vue choisie, sens compris (une vue de gauche regarde à gauche)
      const turn: Partial<Layer> = it.view && it.view !== extra.view ? await turnTo({ ...extra, w: ratio, h: 1 } as Layer, it.view) : {};
      const shown = { ...extra, ...turn } as typeof extra & Partial<Layer>;
      addLayer('photo', { src: shown.src, name: it.title, ratio: turn.w ?? ratio, size, at, extra: { views: shown.views, view: shown.view, anim: shown.anim, cut: shown.cut, ...(turn.facing ? { facing: turn.facing } : {}) }, ref: `image/${it.id}` });
      setToast(`« ${it.title} » posé${client ? '' : ' au centre'} : tourne-le avec l’anneau à ses pieds`);
      return;
    }
    addLayer('photo', { src, name: it.title, ratio: it.w / it.h, size, at, cut, ref: `image/${it.id}` });
    setToast(`« ${it.title} » posé${client ? '' : ' au centre'}`);
  };
  // photo importée : remise droite (orientation de l'appareil), réduite à 2400 px, cadre au format de la photo
  const importPhoto = async (file: File) => {
    const name = file.name.replace(/\.[^.]+$/, '') || 'Photo';
    setToast(`Import de « ${name} »…`);
    try {
      addLayer('photo', { ...(await loadImage(file)), name });
      setToast(`« ${name} » importée`);
    } catch {
      // format que le navigateur ne sait pas lire en image (HEIC sur ordinateur, par exemple)
      setToast('Cette photo ne peut pas être lue ici : essaie en JPEG ou PNG');
    }
  };
  /**
   * Bouton « Importer une illustration » : une image seule se pose telle quelle ; un .zip, plusieurs images, une planche
   * ou un nom qui suit la convention (personnage__vue) donnent une illustration orientée.
   */
  const importIllustrations = (list: File[]) => {
    const one = list.length === 1 ? list[0]! : null;
    const p = one && parseName(one.name);
    if (one && !/\.zip$/i.test(one.name) && !one.type.includes('zip') && p && !p.sheet && !(p.view && p.who)) return void importPhoto(one);
    void importCharacter(list);
  };
  /** Personnage en plusieurs angles : une archive .zip ou plusieurs images, une par vue (face, trois-quarts, profil, dos). */
  const importCharacter = async (list: File[]) => {
    setToast('Import du personnage…');
    try {
      const files: Array<{ name: string; path?: string; blob: Blob }> = [];
      for (const f of list) {
        if (/\.zip$/i.test(f.name) || f.type.includes('zip')) files.push(...(await readZip(f)));
        else files.push({ name: f.name, blob: f });
      }
      // la convention de nommage (personnage__vue[-sens][__élément]) range les fichiers par personnage
      const groups = [...groupCharacters(files)];
      const names: string[] = [];
      const saved: Array<Promise<boolean>> = [];
      for (const [gi, [who, c]] of groups.entries()) {
        const views = new Map(c.views);
        // une planche de rotation (nommée, ou une seule image large) : découpée en face, trois-quarts, profil, dos
        const sheets = [...c.sheets];
        if (!views.size && !sheets.length && c.loose.length === 1) {
          const bmp = await createImageBitmap(c.loose[0]!.blob);
          if (bmp.width > bmp.height * 1.3) sheets.push(c.loose.pop()!);
          bmp.close();
        }
        for (const sh of sheets) for (const p of (await splitSheet(sh.blob)) ?? []) if (!views.has(viewOfName(p.name)!)) views.set(viewOfName(p.name)!, { name: p.name, blob: p.blob });
        for (const p of assignViews(c.loose.filter((x) => ![...views.values()].includes(x)))) if (!views.has(p.view)) views.set(p.view, p.file);
        if (!views.size) continue;
        // vues générées sur fond blanc : le fond s'efface (pour la page comme pour la bibliothèque), le cadrage reste
        for (const [k, f] of views) views.set(k, { ...f, blob: await clearBackground(f.blob) });
        // 1600 px par vue : plusieurs grandes images restent légères sur iPad
        const imgs: Array<{ view: string; src: string; ratio: number; cut?: string; j?: string }> = [];
        for (const k of KEYS) {
          const f = views.get(k);
          if (f) {
            const im = await loadImage(f.blob, 1600);
            // silhouette et squelette calé dessus : le personnage bouge par pièces, ses bras suivent leurs os
            imgs.push({ view: k, ...im, ...(await silhouetteRig(im.src, k, im.ratio)) });
          }
        }
        const { ratio, ...extra } = characterOf(imgs);
        // vues tournées vers la gauche qui manquent : celles de droite en miroir
        extra.views = [...extra.views!, ...(await mirroredViews(viewsOf({ ...extra, w: ratio, h: 1 } as Layer)))].map((v) => (v.view === extra.view ? { ...v, src: '' } : v));
        // éléments détachés (micro, chapeau) : un objet par élément, attaché au personnage, avec ses propres vues
        const link = c.parts.size ? uid() : undefined;
        const more: Array<Partial<Layer>> = [];
        for (const [part, pv] of c.parts) {
          const pimgs: Array<{ view: string; src: string; ratio: number; cut?: string }> = [];
          for (const k of KEYS) {
            const f = pv.get(k);
            if (f) {
              const im = await loadImage(await clearBackground(f.blob), 1600);
              pimgs.push({ view: k, ...im, cut: await silhouetteCut(im.src) });
            }
          }
          if (!pimgs.length) continue;
          const shown = pimgs.find((x) => x.view === extra.view) ?? pimgs[0]!;
          let pviews = pimgs.map((x) => ({ view: x.view, src: x.view === shown.view ? '' : x.src, ratio: x.ratio, ...(x.cut ? { cut: x.cut } : {}) }));
          pviews = [...pviews, ...(await mirroredViews(viewsOf({ views: pviews, view: shown.view, src: shown.src, cut: shown.cut, w: shown.ratio, h: 1 } as Layer)))];
          more.push({ name: `${who || 'Personnage'} · ${part}`, src: shown.src, cut: shown.cut, views: pviews, view: shown.view, anim: undefined, link });
        }
        const name = who || (list.length === 1 ? list[0]!.name.replace(/\.[^.]+$/, '') : 'Personnage');
        // plusieurs personnages : côte à côte
        const at = groups.length > 1 ? { x: (f.width * (gi + 1)) / (groups.length + 1), y: f.height / 2 } : undefined;
        const lid = uid();
        addLayer('photo', { src: extra.src, name, ratio, at, extra: { ...extra, link, id: lid }, with: more });
        // versée aussi dans la bibliothèque du groupe : elle apparaît dans la mosaïque, avec son anneau ; l'objet posé
        // s'en souvient, pour qu'une vue rangée autrement le soit aussi dans la bibliothèque
        if (online && imgs.length > 1)
          saved.push(
            addOrientedToLibrary(
              name,
              [...views].map(([view, f]) => ({ view, blob: f.blob, name: /\.[a-z0-9]+$/i.test(f.name) ? f.name.split('/').pop()! : `${view}.png` })),
            ).then(
              (id) => {
                if (id) patchLayer(lid, { ref: `image/${id}` }, false);
                return true;
              },
              () => false,
            ),
          );
        names.push(`« ${name} » (${imgs.map((v) => VIEW_NAMES[v.view]).join(', ')}${more.length ? ` + ${more.length} élément${more.length > 1 ? 's' : ''}` : ''})`);
      }
      if (!names.length) return void setToast('Aucune image trouvée : des PNG nommés personnage__face, personnage__profil… (voir le kit)');
      const kept = (await Promise.all(saved)).filter(Boolean).length;
      if (kept) refreshAdded();
      setToast(`${names.join(', ')}${kept ? ', ajouté à la bibliothèque' : ''}. Tourne-le avec l’anneau à ses pieds`);
    } catch {
      setToast('Ce personnage ne peut pas être lu ici : un .zip d’images PNG ou JPEG, ou les images une à une');
    }
  };

  const patchLayer = (id: string, patch: Partial<Layer>, history = true) => patchMany([[id, patch]], history);
  /** Plusieurs objets modifiés d'un coup : un seul pas d'annulation. */
  const patchMany = (list0: Array<[string, Partial<Layer>]>, history = true) => {
    // un objet verrouillé ne change plus (sauf le verrou, la visibilité et le nom)
    const free = list0.filter(([id, p]) => !doc.layers.find((l) => l.id === id)?.locked || Object.keys(p).every((k) => k === 'locked' || k === 'visible' || k === 'name'));
    if (free.length < list0.length) denyLock();
    const list = free;
    if (!list.length) return;
    // doigt posé et réglage de l'apparence (pas un simple déplacement) : aperçu rapide jusqu'au lâcher ou à la pause
    if (pointersDown.current) {
      const ids = new Set<string>();
      for (const [id, p] of list) {
        if (!Object.keys(p).some((k) => !MOVE_KEYS.has(k))) continue;
        const me = doc.layers.find((l) => l.id === id);
        ids.add(id);
        // les pièces d'un même sticker suivent ses réglages : elles passent en aperçu ensemble
        if (me?.anim?.set !== undefined) for (const l of doc.layers) if (l.anim?.set === me.anim.set) ids.add(l.id);
      }
      if (ids.size) {
        for (const id of ids) draftIds.current.add(id);
        setDraft(draftIds.current);
        clearTimeout(draftTimer.current);
        draftTimer.current = window.setTimeout(settleDraft, 450);
      }
    }
    const fn = (d0: Doc) => list.reduce((d, [id, patch]) => patchFn(id, patch)(d), d0);
    if (history) update(fn);
    else setDoc(fn);
  };
  /**
   * Un réglage changé sur l'élément principal s'applique à chaque élément choisi : seul ce qui a changé
   * passe aux autres (une largeur de bord changée garde la couleur de leur bord). La place, la taille,
   * la découpe, le contenu d'un texte, la forme et l'animation restent ceux de chacun.
   */
  const patchPicked = (p: Partial<Layer>, history = true) => {
    const main = picked[0];
    if (!main) return;
    patchMany([[main.id, p], ...picked.slice(1).map((o) => [o.id, spreadPatch(main, o, p)] as [string, Partial<Layer>]).filter(([, q]) => Object.keys(q).length)], history);
  };
  const patchFn = (id: string, patch: Partial<Layer>) => {
    // l'extrusion épaissit l'objet entier : toutes ses pièces solidaires la partagent
    const fn = (d: Doc) => {
      const me = d.layers.find((l) => l.id === id);
      const group = 'extrude' in patch && me?.link ? me.link : null;
      // sticker en pièces (œil : blanc, iris, pupille) : réglages, plages des gestes et mouvements sont ceux du sticker entier
      // les pièces d'un même sticker se reconnaissent à `anim.set` : deux yeux rendus solidaires gardent chacun leurs réglages (miroir)
      const kin = ('anim' in patch || 'motion' in patch) && me?.anim?.set !== undefined ? me : null;
      const next = {
        ...d,
        layers: d.layers.map((l) => {
          if (l.id === id) return { ...l, ...patch };
          let out = group && l.link === group ? { ...l, extrude: patch.extrude } : l;
          if (kin && l.anim && l.anim.set === kin.anim!.set && l.anim.kind === kin.anim!.kind) {
            out = { ...out, ...('anim' in patch && patch.anim ? { anim: forPart(patch.anim, l.anim) } : {}), ...('motion' in patch ? { motion: patch.motion } : {}) };
            // un réglage qui change les proportions (nombre de vagues, hauteur) : toutes les pièces gardent la même boîte
            if ('anim' in patch && patch.h !== undefined) out = { ...out, h: patch.h };
            if ('anim' in patch && patch.w !== undefined) out = { ...out, w: patch.w };
          }
          return out;
        }),
      };
      // matière ou vernis liés à la palette : l'entrée et les autres objets liés suivent
      return 'material' in patch || 'fx' in patch ? syncRefs(next, id) : next;
    };
    return fn;
  };

  /**
   * Hauteur d'un objet. Dans un objet en pièces, la pièce la plus basse porte les autres :
   * la monter monte tout le groupe, chaque pièce gardant son écart ; une autre pièce bouge seule.
   */
  const setLevel = (l: Layer, v: number) =>
    setDoc((d) => {
      const mates = l.link ? d.layers.filter((x) => x.link === l.link && x.kind !== 'surface') : [];
      const base = mates.reduce<Layer | null>((m, x) => (!m || levelOf(x) < levelOf(m) - 1e-6 ? x : m), null);
      if (!base || base.id !== l.id) return { ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, ...heightPatch(v) } : x)) };
      const dv = v - levelOf(base);
      const ids = new Set(mates.map((x) => x.id));
      return { ...d, layers: d.layers.map((x) => (ids.has(x.id) ? { ...x, ...heightPatch(Math.round((levelOf(x) + dv) * 1000) / 1000) } : x)) };
    });

  /** Hauteur de l'élément principal ; les autres éléments choisis (avec Maj) montent ou descendent d'autant, et eux seuls. */
  const setPickedLevel = (l: Layer, v: number) => {
    // l'ensemble choisi en entier : la pièce la plus basse porte les autres ; un choix bâti avec Maj ne bouge que lui-même
    if (!picks) return setLevel(l, v);
    const dv = v - levelOf(l);
    const ids = new Set(picked.filter((x) => x.kind !== 'surface').map((x) => x.id));
    setDoc((d) => ({ ...d, layers: d.layers.map((x) => (ids.has(x.id) ? { ...x, ...heightPatch(x.id === l.id ? v : Math.round((levelOf(x) + dv) * 1000) / 1000) } : x)) }));
  };

  /**
   * Levée de doute sur l'ordre : à hauteur égale, l'ordre des couches départage (renderOrder). Les objets choisis
   * (l'ensemble) et ceux qui, à la même hauteur qu'une de leurs pièces, les recouvrent : `front` quand le choix est
   * déjà devant eux tous.
   */
  const orderTie = (l: Layer) => {
    const mine = picked.length && picked.some((x) => x.id === l.id) ? picked.filter((x) => x.kind !== 'surface') : [l];
    const ids = new Set(mine.map((x) => x.id));
    const idx = (x: Layer) => doc.layers.indexOf(x);
    const boxes = mine.filter((x) => x.visible).map((x) => ({ lv: levelOf(x), b: pageBounds(x, f), i: idx(x) }));
    // les paires qui se disputent vraiment l'ordre : une pièce du choix et un autre objet, même hauteur, qui se recouvrent
    const pairs: Array<[number, number]> = [];
    const others = doc.layers.filter((x) => {
      if (ids.has(x.id) || !x.visible || x.kind === 'surface') return false;
      const lv = levelOf(x);
      const b = pageBounds(x, f);
      const hit = boxes.filter((m) => Math.abs(m.lv - lv) < 1e-3 && m.b.x0 < b.x1 && b.x0 < m.b.x1 && m.b.y0 < b.y1 && b.y0 < m.b.y1);
      for (const m of hit) pairs.push([m.i, idx(x)]);
      return hit.length > 0;
    });
    if (!others.length) return null;
    const front = pairs.every(([a, b]) => a > b);
    const names = others.length === 1 ? `« ${others[0]!.name} »` : `${others.length} objets`;
    return { ids, others: new Set(others.map((x) => x.id)), front, names };
  };
  /** Met le choix au premier plan : devant les objets de même hauteur qu'il recouvre. */
  const orderSwap = (l: Layer) => {
    const t = orderTie(l);
    if (!t) return;
    update((d) => {
      const moving = d.layers.filter((x) => t.ids.has(x.id));
      const rest = d.layers.filter((x) => !t.ids.has(x.id));
      const tied = rest.map((x, i) => (t.others.has(x.id) ? i : -1)).filter((i) => i >= 0);
      const at = Math.max(...tied) + 1;
      return { ...d, layers: [...rest.slice(0, at), ...moving, ...rest.slice(at)] };
    });
    setToast(`Au premier plan, devant ${t.names}`);
  };

  /**
   * Molette, trackpad : quand repeindre la page prend du temps (ordinateur sans carte graphique, page
   * chargée), la vue suit d'abord par la transformation CSS de l'image déjà peinte, comme au pincement,
   * et la page n'est repeinte qu'une fois le geste arrêté ; sinon elle est repeinte à chaque pas.
   */
  const wheelView = useRef<View | null>(null);
  /** Vue d'aperçu appliquée au toucher, en attendant que la page soit repeinte avec elle. */
  const flushedView = useRef<View | null>(null);
  const wheelTimer = useRef(0);
  const flushWheel = () => {
    const v = wheelView.current;
    if (!v) return null;
    clearTimeout(wheelTimer.current);
    wheelView.current = null;
    flushedView.current = v;
    setView(v);
    return v;
  };
  const drawCost = useRef(0);
  const viewStep = (step: (v: View) => View) => {
    fitted.current = false;
    if (drawCost.current < 30 && !wheelView.current) {
      setView(step);
      return;
    }
    const next = step(wheelView.current ?? viewRef.current);
    wheelView.current = next;
    previewView(next);
    clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => {
      const v = wheelView.current;
      wheelView.current = null;
      if (v) setView(v);
    }, 180);
  };
  // les écouteurs natifs (posés une fois) passent par là : l'aperçu part toujours de la vue peinte
  const viewStepRef = useRef(viewStep);
  viewStepRef.current = viewStep;
  // molette et trackpad (ordinateur) : écouteur natif, pour empêcher le zoom de la page entière
  const wheelDev = useRef<{ mouse: boolean; t: number } | null>(null);
  const onWheel = useRef<(e: WheelEvent) => void>(() => {});
  onWheel.current = (e) => {
    e.preventDefault();
    if (pinchAt.current) return;
    wheelDev.current = wheelDevice(wheelDev.current, e as WheelEvent & { wheelDeltaY?: number }, performance.now());
    const act = wheelAction(e, shift, wheelDev.current.mouse);
    if (act === 'tilt') {
      // Maj + deux doigts (ou Maj + molette) : la page s'incline en Vue 3D
      const [x, y] = tiltStep(e);
      if (Math.hypot(x, y) > 0.3) setView3d({ start: [Math.max(-40, Math.min(40, x)), Math.max(-40, Math.min(40, y))] });
      return;
    }
    if (act === 'rotate') viewStep((v) => ({ ...v, rot: v.rot + e.deltaY * 0.002 }));
    else if (act === 'pan') viewStep((v) => ({ ...v, px: v.px - e.deltaX, py: v.py - e.deltaY }));
    else viewStep((v) => ({ ...v, zoom: Math.max(0.3, Math.min(6, v.zoom * zoomFactor(e))) }));
  };
  /** Pincement du trackpad dans Safari (évènements « gesture ») : le zoom de départ. */
  const pinchAt = useRef<number | null>(null);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const wheel = (e: WheelEvent) => onWheel.current(e);
    // Safari sur Mac : pincer le trackpad envoie gesturestart/change/end ; sur iPad, les doigts passent par les pointeurs
    const touching = () => [...pointers.current.values()].some((p) => p.type === 'touch');
    const gs = (e: Event) => {
      e.preventDefault();
      if (!touching()) pinchAt.current = viewRef.current.zoom;
    };
    const gc = (e: Event) => {
      e.preventDefault();
      const z0 = pinchAt.current;
      const k = (e as Event & { scale?: number }).scale;
      if (z0 === null || !k) return;
      viewStepRef.current((v) => ({ ...v, zoom: Math.max(0.3, Math.min(6, z0 * k)) }));
    };
    const ge = (e: Event) => {
      e.preventDefault();
      pinchAt.current = null;
    };
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('gesturestart', gs);
    cv.addEventListener('gesturechange', gc);
    cv.addEventListener('gestureend', ge);
    return () => {
      cv.removeEventListener('wheel', wheel);
      cv.removeEventListener('gesturestart', gs);
      cv.removeEventListener('gesturechange', gc);
      cv.removeEventListener('gestureend', ge);
    };
  }, []);

  // raccourcis clavier (ordinateur)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) steps.current.redo();
        else steps.current.undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        groupRef.current();
      } else if (e.key === 'b') setTool('paint');
      else if (e.key === 's') setTool('stamp');
      else if (e.key === 'c') setTool('cut');
      else if (e.key === 't') setTool(lastEdit.current);
      else if (e.key === 'e') setTool('edge');
      else if (e.key === 'm') setTool('material');
      else if (e.key === 'g') setTool('mold');
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        removeRef.current();
      } else if (e.key === 'Escape') {
        setBubble(null);
        setRendu(false);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [undo, redo]);

  const sel = doc.layers.find((l) => l.id === selected) ?? null;

  // --- charte : panneau (tiroir du bas, même composant aux trois niveaux) et champs des attributs liés ---
  const [charteOpen, setCharteOpen] = useState(false);
  /** la palette de la barre d'outils : charte, couleurs du document et blocs de la bibliothèque dans une rangée */
  const [palBar, setPalBar] = useState(false);
  // la charte ou la palette ouvertes (fil d'Ariane compris) ferment aussi le panneau Animation
  useEffect(() => {
    if (charteOpen || palBar || layoutOpen) setAnimPanel(false);
    if (charteOpen || palBar) setLayoutOpen(false);
  }, [charteOpen, palBar, layoutOpen]);
  // les onglets du bas s'excluent : ouvrir les attributs ou l'animation range la mise en page
  useEffect(() => {
    if (isEdit(tool) || animPanel) setLayoutOpen(false);
  }, [isEdit(tool), animPanel]);
  const [palBlocks, setPalBlocks] = useState<ObjetEntry[]>([]);
  const [palFam, setPalFamRaw] = useState<'all' | Family>(() => readKey(FAM_KEY, ['all', ...FAMILIES], 'all'));
  const setPalFam = (f: 'all' | Family) => (setPalFamRaw(f), writeKey(FAM_KEY, f));
  const [charteLevel, setCharteLevel] = useState<CharteLevel>('doc');
  const [charteFine, setCharteFine] = useState(!simple);
  useEffect(() => setCharteFine(!simple), [simple]);
  const docCampaign = doc.campaign ? campaigns.find((c) => c.id === doc.campaign) : undefined;
  const charteUsed = useMemo(() => usedTokens(doc), [doc]);
  const charteStale = useMemo(() => (doc.frozen ? staleLinks(doc, charteRes, charteMode).length : 0), [doc, charteRes, charteMode]);
  const brandEdit = !!online && me?.team?.role === 'owner';
  /** Enregistre la charte d'un niveau : le document (pas d'annulation à part), la campagne ou la fiche de l'activité. */
  const saveCharte = (level: CharteLevel, next: Charte | undefined) => {
    const c = next?.tokens.length ? next : undefined;
    if (level === 'doc') return update((d) => ({ ...d, charte: c }));
    if (level === 'campaign') {
      if (!docCampaign) return;
      const id = docCampaign.id;
      setCampaigns((cs) => cs.map((x) => (x.id === id ? { ...x, charte: c } : x)));
      return void updateCampaign(id, { charte: c ?? { tokens: [] } }).then(
        (x) => setCampaigns((cs) => cs.map((y) => (y.id === x.id ? x : y))),
        (e) => setToast(`Charte de la campagne non enregistrée : ${(e as Error).message}`),
      );
    }
    if (!activity || !me?.team) return;
    const branding = { ...activity.branding, charte: c };
    const next2 = { ...activity, branding };
    setActivity(next2);
    const { id: _i, logos: _l, ...rest } = next2;
    void saveProfile(me.team.id, rest).then(
      (r) => setActivity(r.profile),
      (e) => setToast(`Charte de la marque non enregistrée : ${(e as Error).message}`),
    );
  };
  /** Ce qu'on fait d'un champ des attributs : y lier une bulle, le détacher, revenir à l'hérité, remonter sa valeur. */
  const charteAct = (a: FieldAct) => {
    if (!sel) return;
    const ids = new Set(picked.map((l) => l.id));
    const name = FIELD_NAMES[a.field];
    if (a.type === 'link') {
      const r = charteRes.get(a.token);
      if (!r) return;
      update((d) => dropOnField(d, ids, a.field, r, charteMode));
      return setToast(`${name} lié${a.field === 'tint' || a.field.endsWith('color') || a.field.endsWith('color2') ? 'e' : ''} à « ${r.token.name} » : la charte le fera suivre`);
    }
    if (a.type === 'detach') {
      update((d) => detachField(d, ids, a.field));
      return setToast(`${name} détaché : valeur libre`);
    }
    if (a.type === 'revert') {
      update((d) => revertOnField(d, ids, a.field, sel));
      return setToast(`${name} : retour à la valeur héritée`);
    }
    const to = a.to ?? (docCampaign ? 'campaign' : 'brand');
    const target = to === 'campaign' ? docCampaign?.charte : activity?.branding?.charte;
    const out = liftField(doc, sel, ids, a.field, to, target, charteRes, charteMode);
    if (!out) return;
    update(() => out.doc);
    saveCharte(to, out.charte);
    setToast(`${name} appliqué${a.field === 'tint' ? 'e' : ''} à toute la ${to === 'campaign' ? 'campagne' : 'marque'}`);
  };
  // --- gabarit de la publication affichée : rangement, emplacements ---
  const layoutRef = layoutOf(doc);
  const layoutG = layoutRef ? gabarits.find((g) => g.id === layoutRef.id) : undefined;
  const applyLayout = (g: Gabarit, params: GabaritParams | undefined) => {
    update((d) => applyGabarit(d, g, params, f, reperes.frame));
    setToast(`${doc.frozen ? 'Document gelé, rangé quand même' : 'Rangé'} dans « ${g.name} » (annulable)`);
  };
  const clearLayout = () => {
    update((d) => withLayoutRef(d, undefined));
    setToast('Sans gabarit : les objets restent où ils sont');
  };
  /** Objets posés sous un gabarit : chacun prend tout de suite l'emplacement libre qu'il élit. */
  const seatLayers = (d: Doc, ids: string[]) => (layoutG ? seatNew(d, ids, layoutG, layoutRef?.p, f, reperes.frame) : d);
  const setSlot = (id: string, role: ZoneRole | null) => {
    update((d) => assignSlot(d, id, role, layoutG, layoutRef?.p, f, reperes.frame));
    setToast(role ? `Emplacement : ${ROLE_NAMES[role]}` : 'Libre : le gabarit ne le range plus');
  };
  const charteApi: CharteApi = { res: charteRes, mode: charteMode, guides: doc.guides, layer: sel ?? undefined, advanced: charteFine, campaign: !!docCampaign, brandEdit, act: charteAct };
  useEffect(() => {
    if ((!charteOpen && !palBar && !layoutOpen) || isEdit(tool)) return setCharteH(0);
    let ro: ResizeObserver | null = null;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector('aside.charte-drawer, aside.pal-bar');
      setCharteH(el ? Math.round(el.getBoundingClientRect().height) : 0);
      if (!el) return;
      ro = new ResizeObserver(() => setCharteH(Math.round(el.getBoundingClientRect().height)));
      ro.observe(el);
    });
    return () => {
      cancelAnimationFrame(id);
      ro?.disconnect();
    };
  }, [charteOpen, palBar, layoutOpen, tool, charteLevel]);
  // tiroir du bas à onglets : la palette (par famille) ou les attributs, jamais les deux empilés
  const palShown = palBar && !isEdit(tool);
  const editOn = isEdit(tool);
  useEffect(() => {
    if (!editOn) return;
    setPalBar(false);
    setCharteOpen(false);
    setLayoutOpen(false);
  }, [editOn]);
  // les blocs de la bibliothèque qui se donnent à un objet (pas les objets à poser)
  useEffect(() => {
    if (!palShown && !editOn) return;
    let live = true;
    void listObjets().then(
      (all) => live && setPalBlocks(all.filter((e) => e.block && e.block !== 'objet')),
      () => undefined,
    );
    return () => void (live = false);
  }, [palShown || editOn, libReload]);
  // une bulle de la palette tenue sur l'onglet des attributs : ils s'ouvrent sous le doigt
  useEffect(() => {
    const open = () => setTool(lastEdit.current);
    window.addEventListener('ftd-open-attrs', open);
    return () => window.removeEventListener('ftd-open-attrs', open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const usedGuides = useMemo(() => {
    const out = new Set<number>();
    for (const l of doc.layers) {
      if (l.kind !== 'photo') out.add(l.guide);
      if (l.border) {
        out.add(l.border.guide);
        if (l.border.guide2 !== undefined) out.add(l.border.guide2);
      }
      if (l.glow) out.add(l.glow.guide);
    }
    return out;
  }, [doc.layers]);
  /** Le champ d'un objet qu'un jeton touché ou posé sur la page vient lier, selon son type. */
  const TOKEN_FIELD: Record<TokenKind, UiField> = { color: 'tint', width: 'border.width', border: 'border', radius: 'radius', font: 'text.font', textStyle: 'text.style' };
  /** Un jeton de la palette : touché, il va à la sélection ; lâché sur un champ, à ce champ ; sur la page, à l'objet visé. */
  const paletteToken = (id: string, at?: { field?: UiField; x: number; y: number }) => {
    const r = charteRes.get(id);
    if (!r) return;
    if (at?.field) return charteAct({ type: 'link', field: at.field, token: id });
    let targets: Layer[] = picked;
    let hit: Layer | undefined;
    if (at) {
      hit = layerAtScreen(at.x, at.y);
      if (!hit) return;
      const group = colorGroup(hit);
      targets = group.length > 1 ? group : [hit];
    }
    if (!targets.length) return setToast(`Choisis d’abord un objet, ou glisse « ${r.token.name} » sur un objet de la page`);
    const f = TOKEN_FIELD[r.token.kind];
    const ids = new Set(targets.filter((l) => l.kind !== 'surface' && hasField(l, f, doc.guides)).map((l) => l.id));
    if (!ids.size) return setToast(`« ${r.token.name} » (${KIND_NAMES[r.token.kind].toLowerCase()}) ne va pas à ${targets.length > 1 ? 'ces objets' : `« ${targets[0]!.name} »`}`);
    update((d) => dropOnField(d, ids, f, r, charteMode));
    if (hit && !pickedIds.has(hit.id)) setSelected(hit.id);
    setToast(`${ids.size > 1 ? `${ids.size} objets` : `« ${targets.find((l) => ids.has(l.id))!.name} »`} : ${FIELD_NAMES[f].toLowerCase()} suit « ${r.token.name} » ${LEVEL_OF[r.level]}`);
    setToastUndo(true);
  };
  /** Une couleur libre du document : touchée, elle devient la couleur courante et va à la sélection ; lâchée, comme depuis la palette d'en haut. */
  const paletteGuide = (i: number, at?: { x: number; y: number }) => {
    if (at) return dropGuide(i, at.x, at.y);
    setGuide(i);
    const ids = new Set(picked.filter((l) => l.kind !== 'photo' && l.kind !== 'surface').map((l) => l.id));
    if (!ids.size) return setToast(`« ${doc.guides[i]?.name ?? 'Couleur'} » : c’est la couleur courante`);
    update((d) => ({ ...d, layers: d.layers.map((l) => (ids.has(l.id) ? { ...l, guide: i } : l)) }));
    setToast(`${ids.size > 1 ? `${ids.size} objets prennent` : 'L’objet prend'} la couleur « ${doc.guides[i]?.name ?? ''} »`);
    setToastUndo(true);
  };

  // pad Objet : la pile des couches, du premier plan au fond, pour changer l'objet visé sans quitter l'outil.
  // Par défaut un cran par ensemble (ses pièces solidaires viennent ensemble, placé à sa pièce la plus haute) ;
  // avec Maj, le détail : un cran par élément, qui se choisit seul.
  const stack = useMemo<PadEntry[]>(() => {
    // les objets cachés y restent (pâlis) : c'est par là qu'on les retrouve pour les montrer à nouveau
    const ord = renderOrder(doc.layers);
    const front = ord.find((l) => l.front) ?? null;
    const top = ord.filter((l) => !l.front).reverse();
    const out: PadEntry[] = [{ key: 'front', main: front, layers: front ? [front] : [], name: 'Premier plan' }];
    const seen = new Set<string>();
    for (const l of top) {
      const mates = l.link ? top.filter((x) => x.link === l.link) : [];
      if (shift || mates.length < 2) {
        out.push({ key: l.id, main: l, layers: [l], name: l.visible ? l.name : `${l.name} · caché`, piece: mates.length > 1 });
        continue;
      }
      if (seen.has(l.link!)) continue;
      seen.add(l.link!);
      // la pièce la plus basse porte l'ensemble : elle lui donne son nom (comme dans la liste des objets)
      out.push({ key: `g-${l.link}`, main: l, layers: [...mates].reverse(), name: `${mates[mates.length - 1]!.name} · Ensemble${mates.every((x) => !x.visible) ? ' caché' : ''}` });
    }
    return out;
  }, [doc.layers, shift]);
  const padAt = stack.findIndex((e) => (e.main ? (e.layers.length > 1 ? e.layers.some((l) => l.id === selected) : e.main.id === selected) : false));
  // vignettes fidèles, rendues quand la page est au repos (ensembles et éléments, pour que Maj les trouve prêtes)
  useEffect(() => {
    const ord = renderOrder(doc.layers).filter((l) => l.visible && !l.front);
    const groups = new Map<string, Layer[]>();
    for (const l of ord) if (l.link) groups.set(l.link, [...(groups.get(l.link) ?? []), l]);
    const want = ord.map((l) => ({ key: l.id, layers: [l] }));
    for (const [k, ls] of groups) if (ls.length > 1) want.push({ key: `g-${k}`, layers: ls });
    wantPadThumbs(want, doc, f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.layers, doc.guides, doc.scene, doc.lamp, doc.light, f]);
  /** Un revêtement et le feu (qui brûle la couche) ont besoin d'un vrai support : le premier plan, transparent, ne les reçoit pas. */
  const needsSupport = elDef.family === 'Revêtements' || elDef.brush === 'burn';
  const ensureFront = () => {
    const have = doc.layers.find((l) => l.front);
    if (have) return have.id;
    const id = uid();
    update((d) => ({
      ...d,
      layers: [...d.layers, { id, name: 'Premier plan', kind: 'surface', front: true, anchor: { frame: 'repartition', point: 'h1/2 v1/2' }, dx: 0, dy: 0, w: 1, h: 1, guide: 0, height: 0, visible: true, strokes: [] }],
    }));
    return id;
  };
  const pad = useBarrel(
    stack.length,
    padAt,
    (i) => {
      const e = stack[i];
      if (!e?.main) return setSelected(ensureFront());
      // un élément d'ensemble choisi en détail (Maj) : lui seul
      if (e.piece) choose([e.main.id], e.main.id);
      else setSelected(e.main.id);
    },
    PAD_ITEM,
    false,
    180,
  );
  // un élément qui flotte, sans objet visé : il se pose au premier plan
  const floating = tool === 'paint' && !needsSupport;
  useEffect(() => {
    if (floating && !sel) setSelected(ensureFront());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floating, elDef.id]);
  const textShelf = (bubble === 'add' || libPeek) && addTab === 'texte';
  useEffect(() => {
    if (textShelf) void loadFonts().then(() => TEXT_PRESETS.forEach((p) => void ensureFont(p.style.font)));
  }, [textShelf]);
  const g = doc.guides[guide];
  // les filtres ne concernent que les photos : sur une forme, on passe aux transformations
  useEffect(() => {
    if (tool === 'filter' && sel && sel.kind !== 'photo') setToolState('transform');
  }, [tool, sel?.kind]);

  /** Image finale du format, à 1600 px sur le petit côté. */
  const makeSnapshot = () => {
    const k = 1600 / Math.min(f.width, f.height);
    const c = document.createElement('canvas');
    c.width = Math.round(f.width * k);
    c.height = Math.round(f.height * k);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    forgetPaint();
    drawLayers(ctx, doc, f, { scale: k, onImage: () => {}, posed: true });
    drawLampTint(ctx, doc, f);
    forgetPaint();
    applySceneLook(c, doc, f);
    setSnapshot(c.toDataURL('image/png'));
  };

  /**
   * Réunit les éléments choisis en un seul ensemble (pièces solidaires). Les pièces d'un ensemble qui ne sont pas
   * choisies gardent leur ancien ensemble ; une pièce restée seule n'est plus liée.
   */
  const fusePicked = (on: Layer) => {
    const ids = picked.filter((x) => x.kind !== 'surface').map((x) => x.id);
    if (!ids.includes(on.id) || ids.length < 2) return setToast('Choisis d’abord avec Maj les éléments à réunir, puis garde le doigt sur l’un d’eux');
    const link = on.link && doc.layers.filter((x) => x.link === on.link).every((x) => ids.includes(x.id)) ? on.link : uid();
    update((d) => {
      let layers = d.layers.map((x) => (ids.includes(x.id) ? { ...x, link } : x));
      const left = new Map<string, number>();
      for (const x of layers) if (x.link) left.set(x.link, (left.get(x.link) ?? 0) + 1);
      layers = layers.map((x) => (x.link && left.get(x.link) === 1 ? { ...x, link: undefined } : x));
      return { ...d, layers };
    });
    setSelected(on.id);
    flashLink(ids);
    setToast(`${ids.length} éléments réunis en un ensemble`);
    setToastUndo(true);
  };
  /** Dégroupe un ensemble : ses pièces redeviennent des objets indépendants, qui restent à leur place. */
  const ungroup = (link: string) => {
    const n = doc.layers.filter((x) => x.link === link).length;
    update((d) => ({ ...d, layers: d.layers.map((x) => (x.link === link ? { ...x, link: undefined } : x)) }));
    setSelected(selected);
    setToast(`Ensemble dégroupé : ${n} objets indépendants`);
    setToastUndo(true);
  };
  /**
   * Le bouton du haut (et ⌘G / Ctrl+G) : plusieurs éléments choisis avec Maj → les réunir en un ensemble ;
   * un ensemble choisi en entier → le dégrouper. Rien à faire : null.
   */
  const groupAction = (): 'fuse' | 'split' | null => {
    const solid = picked.filter((x) => x.kind !== 'surface');
    const s = doc.layers.find((l) => l.id === selected);
    if (solid.length < 2 || !s || s.kind === 'surface') return null;
    if (s.link && solid.every((x) => x.link === s.link) && doc.layers.filter((x) => x.link === s.link).length === solid.length) return 'split';
    return 'fuse';
  };
  const toggleGroup = () => {
    const act = groupAction();
    const s = doc.layers.find((l) => l.id === selected);
    if (!act || !s) return setToast('Choisis avec Maj les éléments à réunir, puis touche ce bouton');
    if (act === 'split') ungroup(s.link!);
    else fusePicked(s);
  };
  const groupRef = useRef(toggleGroup);
  groupRef.current = toggleGroup;
  /** Repose un objet préparé, tel qu'il a été rangé. */
  const insertObjet = async (e: ObjetEntry, client?: { x: number; y: number }) => {
    try {
      const o = await readObjet(e);
      const at = client ? toPage(client.x, client.y) : { x: f.width / 2, y: f.height / 2 };
      const r = unpackObjet(o, doc, f, at.x, at.y, e.title);
      update((d) => ({ ...d, guides: r.guides, layers: [...d.layers, ...r.layers] }));
      setSelected(r.layers[0]?.id ?? null);
      setBubble(null);
      setToast(`« ${e.title} » posé${r.layers.length > 1 ? ` en ${r.layers.length} pièces` : ''}, prêt à retoucher`);
    } catch (err) {
      setToast(`Objet illisible : ${(err as Error).message}`);
    }
    setToastUndo(false);
  };

  /* ---------- dialogue du ＋ : la bibliothèque en sections de blocs ---------- */

  /** Un bloc par ensemble (pièces solidaires) parmi les couches portées. */
  const objetDrafts = (ls: Layer[]): BlockDraft[] => {
    const seen = new Set<string>();
    const out: BlockDraft[] = [];
    for (const l of ls) {
      if (l.kind === 'surface' || seen.has(l.id)) continue;
      const g = objetLayers(l, doc).filter((x) => x.kind !== 'surface');
      g.forEach((x) => seen.add(x.id));
      if (!g.length) continue;
      out.push({ title: g.length > 1 ? (g[0]!.name.split(' · ')[0] ?? g[0]!.name) : g[0]!.name, doc: { ...packObjet(g, doc, f), block: 'objet' }, sample: g });
    }
    return out;
  };
  /** Nom d'une nouvelle section : celui du bloc s'il est seul, sinon « Nouvelle section », sans doublon. */
  const freshSection = async (drafts: BlockDraft[]) => {
    const have = new Set((await listObjets()).map(sectionOf));
    const base = drafts.length === 1 ? drafts[0]!.title : 'Nouvelle section';
    let name = base;
    for (let n = 2; have.has(name) || name === OLD_SECTION; n++) name = `${base} ${n}`;
    return name;
  };
  /** Range des blocs dans la bibliothèque : dans `section`, ou dans une nouvelle section si elle est vide. */
  const storeBlocks = async (drafts: BlockDraft[], section: string) => {
    heatLibrary(null);
    if (!drafts.length) return;
    setToast('Rangement dans la bibliothèque…');
    setToastUndo(false);
    try {
      const sec = section || (await freshSection(drafts));
      let where: 'serveur' | 'navigateur' = 'serveur';
      for (const d of drafts) {
        const thumb = d.thumb ?? (d.sample ? (await renderLayers(d.sample, doc, f, 320)).toDataURL('image/png') : '');
        where = await saveObjet(d.title, { ...d.doc, section: sec }, thumb, newObjetId(d.title));
      }
      setLibReload((n) => n + 1);
      if (addTab !== 'biblio') setAddTab('biblio');
      setBubble('add');
      setLibPeek(false);
      setToast(`${drafts.length > 1 ? `${drafts.length} blocs rangés` : `« ${drafts[0]!.title} » rangé`} dans « ${sec} »${where === 'navigateur' ? ' (dans ce navigateur, le serveur ne répond pas)' : ''}`);
    } catch (err) {
      setToast(`Rangement impossible : ${(err as Error).message}`);
    }
  };
  /** Où un glisser lâché en (x, y) range dans la bibliothèque : une section du dialogue, ou le ＋ (nouvelle section). */
  const libAt = (x: number, y: number) => libraryAim(x, y) ?? (overPlus(x, y) ? { section: '' } : null);
  /**
   * Pendant un glisser qui peut finir dans la bibliothèque : la cible s'éclaire, et le ＋ survolé ouvre le
   * dialogue sur la bibliothèque. `peek` : sans fermer la bulle d'où vient le glisser (la palette).
   */
  const libHover = (x: number | null, y = 0, peek = false) => {
    heatLibrary(x, y);
    if (x === null || !overPlus(x, y)) return;
    if (addTab !== 'biblio') setAddTab('biblio');
    if (peek) setLibPeek(true);
    else if (bubble !== 'add') setBubble('add');
  };
  /** Pose un bloc : un objet au centre ou au point lâché ; un réglage sur l'objet visé (ou choisi), une palette dans celle du document. */
  const insertBlock = async (e: ObjetEntry, client?: { x: number; y: number }) => {
    const kind = e.block ?? 'objet';
    if (kind === 'objet') return insertObjet(e, client);
    setToastUndo(false);
    try {
      const o = await readObjet(e);
      if (kind === 'palette') {
        update((d) => ({ ...d, guides: mergeGuides(d.guides, o.guides).guides }));
        setToast(`« ${e.title} » versée dans la palette du document`);
        return;
      }
      const m = mergeGuides(doc.guides, o.guides, kind === 'color' ? undefined : e.title);
      const target = client ? layerAtScreen(client.x, client.y) : (sel ?? undefined);
      if (kind === 'color') {
        const gi = m.idx[0] ?? 0;
        if (!target || target.kind === 'photo') {
          update((d) => ({ ...d, guides: m.guides }));
          setGuide(gi);
          setToast(`« ${e.title} » ajoutée à la palette${client ? '' : ' : c’est la couleur courante'}`);
          return;
        }
        update((d) => ({ ...d, guides: m.guides, layers: d.layers.map((x) => (x.id === target.id ? { ...x, guide: gi } : x)) }));
        setToast(`« ${target.name} » prend la couleur « ${e.title} »`);
        setToastUndo(true);
        return;
      }
      if (!target) return setToast('Choisis d’abord un objet, ou glisse le bloc sur un objet de la page');
      const attrs = reguide(o.layers[0]!, m.idx);
      const r = patchOfBlock(kind, attrs, target, o.edge);
      if (!r.patch) return setToast(r.msg || 'Rien à donner à cet objet');
      update((d) => ({ ...d, guides: m.guides, layers: d.layers.map((x) => (x.id === target.id ? { ...x, ...r.patch } : x)) }));
      setToast(r.msg);
      setToastUndo(true);
    } catch (err) {
      setToast(`Bloc illisible : ${(err as Error).message}`);
    }
  };
  /** Une vignette Photo ou Modèle lâchée ailleurs que sur le fond : palette ou revêtement. */
  const shelfDrop = (it: LibItem, x: number, y: number) => {
    const ok = dropImage({ src: it.src, thumb: it.thumb, name: it.title.replace(/^(Craie|Presse) : /, ''), ar: it.w / it.h }, x, y);
    if (ok && imageAim(x, y) !== 'palette') setBubble(null);
    return ok;
  };
  /** Importer un fichier : SVG en pièces, images et personnages comme avant ; les vidéos viendront. */
  const importFiles = (files: File[]) => {
    const svg = files.filter((x) => /\.svg$/i.test(x.name) || x.type === 'image/svg+xml');
    const vids = files.filter((x) => x.type.startsWith('video/'));
    const rest = files.filter((x) => !svg.includes(x) && !vids.includes(x));
    setBubble(null);
    svg.forEach((x) => void importKit(x));
    if (rest.length) importIllustrations(rest);
    if (vids.length) setToast('Les vidéos ne se posent pas encore dans la scène : elles arrivent bientôt');
  };
  /** Importer un lien : le serveur va chercher le fichier (ou l'image d'aperçu de la page). */
  const importLink = async (url: string) => {
    setToast('Import du lien…');
    setToastUndo(false);
    let blob: Blob | null = null;
    let name = 'lien';
    try {
      const r = await fetch(`/api/link?url=${encodeURIComponent(url)}`, { credentials: 'same-origin' });
      if (!r.ok) {
        const msg = ((await r.json().catch(() => ({}))) as { error?: string }).error;
        // sans serveur (aperçu, démo) : le navigateur essaie lui-même
        if (msg || r.status !== 404) throw new Error(msg ?? `${r.status}`);
        const d = await fetch(url);
        if (!d.ok) throw new Error(`${d.status}`);
        blob = await d.blob();
        name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'lien');
      } else {
        blob = await r.blob();
        name = decodeURIComponent(r.headers.get('x-file-name') ?? 'lien');
      }
    } catch (err) {
      setToast(`Lien impossible à importer : ${(err as Error).message}`);
      return;
    }
    if (!/\.[a-z0-9]{2,4}$/i.test(name)) name += blob.type === 'image/png' ? '.png' : blob.type === 'image/svg+xml' ? '.svg' : blob.type.includes('zip') ? '.zip' : '.jpg';
    importFiles([new File([blob], name, { type: blob.type })]);
  };

  /**
   * Hauteur des onglets racine (Palette, Attributs, Animation) : posés sur le panneau ouvert, ou au bas de l'écran.
   * Posés sur un panneau, aucun ne garde la marge de la barre d'accueil de l'iPhone : ils restent alignés.
   */
  const pullAt = (isEdit(tool) || animPanel ? bandH : 0) + charteH;
  /** Commandes de lecture : dans la barre d'animation, ou en tête du panneau Animation (la barre s'efface alors). */
  /** Lecture / pause : dans le bouton du coin (qui dépasse toujours de la barre) et en tête du panneau Animation. */
  const animPlayBtn = (
      <button onClick={() => {
        setAnimMode(true);
        setAnimPlay((p) => !p);
      }} title={animPlay ? 'Mettre les animations en pause' : 'Lire les animations'} aria-label={animPlay ? 'Pause' : 'Lecture'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d={animPlay ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z'} fill="currentColor" />
        </svg>
      </button>
  );
  const animTransport = (
    <>
      <button
        onClick={() => {
          // l'aperçu de la scène gardé en pause montre l'image d'avant : il est refait au nouvel instant
          lookCache.current = null;
          setAnimT(0);
        }}
        title="Revenir au début" aria-label="Revenir au début">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M6 5h2.5v14H6zM19 5v14L9 12z" fill="currentColor" />
        </svg>
      </button>
      <output title="Temps dans la vidéo, et la période en cours">
        {(animT % total).toFixed(1)} / {total.toFixed(1)} s<span className="anim-per"> · {Math.min(timing.count, Math.floor((animT % total) / timing.period) + 1)}/{timing.count}</span>
      </output>
      <label title="Nombre de périodes de la vidéo : chaque objet cale ses cycles sur une fraction ou un multiple de la période (onglet Animation)">
        Périodes
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          value={timing.count}
          onChange={(e) => {
            // borné avant de servir de diviseur : la durée de la vidéo reste la même, la période se resserre ou s'allonge
            const v = Math.min(120, Math.round(Number(e.target.value)));
            if (Number.isFinite(v) && v >= 1) update((d) => ({ ...d, timing: timingOf({ count: v, period: total / v }) }));
          }}
        />
      </label>
      <label title={`Durée de la vidéo, en secondes : la période vaut ${timing.period.toFixed(2)} s`}>
        Durée
        <input
          type="number"
          inputMode="decimal"
          min={0.5}
          max={600}
          step={0.5}
          value={Math.round(total * 100) / 100}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) update((d) => ({ ...d, timing: timingOf({ count: timing.count, period: v / timing.count }) }));
          }}
        />
        s
      </label>
    </>
  );
  /*
   * Squelette de l'objet choisi, à reprendre après la pose : les articulations d'un squelette posé dans une photo, ou le
   * tracé d'une forme née d'un geste (chemin d'une flèche, contour d'une tache, sommets d'une montagne). En Animation,
   * le même bouton montre les os seuls, la chair cachée.
   */
  const selGen = sel?.anim && sel.anim.kind !== 'rig' ? generatorOf(sel.anim) : undefined;
  const selGuide = selGen?.guide && !sel?.molded && selGen.guide.points(sel!.anim!).length ? selGen.guide : undefined;
  // allumé, le bouton reste là pour l'éteindre, même sur un objet sans squelette (la vue des os touche toute la page)
  // verrouillé : pas de squelette à reprendre (le bouton reste seulement pour éteindre la vue des os)
  const skel = bonesOn || (!!sel?.anim && !sel.locked && (sel.anim.kind === 'rig' || !!selGuide || (!!selGen?.skeleton && animated && animMode)));
  // le rappel ne vaut que pour la forme qui vient d'être reconnue, tant qu'elle reste choisie et ses réglages ouverts
  useEffect(() => {
    if (justRead && (sel?.id !== justRead || !isEdit(tool))) setJustRead(null);
  }, [justRead, sel?.id, tool]);
  const boneBtn = (
    <button
      className={`btn bone-btn ${bonesOn ? 'on' : ''}`}
      onClick={() => setBonesOn((b) => !b)}
      title={bonesOn ? 'Ranger le squelette' : animated && animMode ? 'Squelette : les os seuls, et leurs points à glisser' : 'Squelette : glisse ses points pour reprendre la forme (prolonger une flèche, déplacer un sommet)'}
      aria-label="Squelette"
      aria-pressed={bonesOn}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8.2 6.4a2.2 2.2 0 1 0-3 1.8 2.2 2.2 0 1 0 1.8 3l6.8 6.8a2.2 2.2 0 1 0 3 1.8 2.2 2.2 0 1 0-1.8-3L8.2 9.6" />
      </svg>
    </button>
  );
  /** Écran étroit, attributs ouverts : œil, verrou et squelette passent dans l'onglet Objet du panneau. */
  const objInPanel = isEdit(tool) && !!sel && sel.kind !== 'surface' && vp.w <= 540;
  /** Montrer ou cacher l'objet choisi : dans la barre d'édition du haut, à côté du squelette. */
  const allHidden = allObjects(doc).every((l) => !l.visible);
  const allLocked = allObjects(doc).every((l) => l.locked);
  const eyeBtn = (sel || docKeys) && (
    <button
      className={`btn eye-btn ${docKeys ? 'doc-alt' : sel && !sel.visible ? 'on' : ''}`}
      aria-pressed={docKeys ? allHidden : !sel!.visible}
      {...shiftTap('eye', (alt) => (alt ? toggleAllVisible() : sel && patchPicked({ visible: !sel.visible })))}
      title={docKeys ? (allHidden ? 'Maj + œil : tout montrer' : 'Maj + œil : tout cacher') : sel!.visible ? `Cacher « ${sel!.name} »` : `Montrer « ${sel!.name} » (caché)`}
      data-shift={allHidden ? 'tout montrer' : 'tout cacher'}
      aria-label={docKeys ? (allHidden ? 'Tout montrer' : 'Tout cacher') : sel!.visible ? 'Cacher' : 'Montrer'}
    >
      <Icon name={docKeys ? (allHidden ? 'eye-all' : 'eyeclosed-all') : sel!.visible ? 'eye' : 'eyeclosed'} />
    </button>
  );
  /** Verrouiller ou libérer l'objet choisi : à côté de l'œil. Un essai de modification le fait clignoter. */
  const lockBtn = (sel || docKeys) && (
    <button
      className={`btn lock-btn ${docKeys ? 'doc-alt' : sel?.locked ? 'on' : ''} ${lockFx ? 'hit' : ''}`}
      aria-pressed={docKeys ? allLocked : !!sel!.locked}
      {...shiftTap('lock', (alt) => (alt ? toggleAllLocked() : sel && patchPicked({ locked: !sel.locked })))}
      title={docKeys ? (allLocked ? 'Maj + verrou : tout déverrouiller' : 'Maj + verrou : tout verrouiller') : sel!.locked ? `Déverrouiller « ${sel!.name} »` : `Verrouiller « ${sel!.name} » : plus de modification`}
      data-shift={allLocked ? 'tout déverrouiller' : 'tout verrouiller'}
      aria-label={docKeys ? (allLocked ? 'Tout déverrouiller' : 'Tout verrouiller') : sel!.locked ? 'Déverrouiller' : 'Verrouiller'}
    >
      <Icon name={docKeys ? (allLocked ? 'unlock-all' : 'lock-all') : sel!.locked ? 'lock' : 'unlock'} />
    </button>
  );
  const startGuide = () => {
    if (!sel?.anim) return;
    const set = sel.anim.set;
    const kin = set === undefined ? [sel] : doc.layers.filter((l) => l.id === sel.id || (l.anim && l.anim.set === set && l.anim.kind === sel.anim!.kind));
    guideStart.current = { anim: sel.anim, layers: kin };
  };
  const editGuide = (pts: { x: number; y: number }[], pin: number | null, commit: boolean) => {
    const st = guideStart.current;
    const gd = st && generatorOf(st.anim)?.guide;
    if (!st || !gd) return;
    const a0 = st.anim;
    const a1: Anim = { ...a0, ...gd.set(a0, pts) };
    const [u0, u1] = [gd.units(a0), gd.units(a1)];
    // le point qui ne bouge pas : le pied d'une montagne, sinon le point du tracé que la poignée n'emmène pas
    const before = gd.anchor ? gd.anchor(a0) : pin !== null ? gd.points(a0)[pin] : undefined;
    const after = gd.anchor ? gd.anchor(a1) : pin !== null ? gd.points(a1)[pin] : undefined;
    const list = st.layers.map((l0): [string, Partial<Layer>] => {
      const l1 = { ...l0, w: l0.w * (u1.w / u0.w), h: l0.h * (u1.h / u0.h) };
      // même échelle : la boîte grandit avec la forme, puis glisse pour que le point fixe reste où il était sur la page
      const P = before ? localToPage(l0, f, before.x, before.y) : localToPage(l0, f, 0.5, 0.5);
      const Q = after ? localToPage(l1, f, after.x, after.y) : localToPage(l1, f, 0.5, 0.5);
      return [l0.id, { anim: forPart(a1, l0.anim!), w: l1.w, h: l1.h, dx: l0.dx + (P.x - Q.x) / f.width, dy: l0.dy + (P.y - Q.y) / f.height }];
    });
    patchMany(list, commit);
  };
  return (
    <FieldsCtx.Provider value={fieldsEnv}>
    <div className={`atelier ${space ? 'in-space' : ''} ${rendu ? 'rendu' : ''} ${tips ? '' : 'no-tips'} ${lefty ? 'hand-left' : 'hand-right'}`} style={bubbleLeft ? ({ '--bubble-left': `${bubbleLeft + 8}px` } as React.CSSProperties) : undefined}>
      <canvas
        ref={canvasRef}
        className={`stage ${lockFx ? 'shake' : ''}`}
        style={{ width: vp.w, height: vp.h }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={hideHover}
        onContextMenu={(e) => e.preventDefault()}
        // molette enfoncée : pas de défilement automatique du navigateur
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      />
      <div
        ref={hoverRef}
        className={`pen-hover ${tool === 'stamp' ? 'stamp' : ''}`}
        style={tool === 'stamp' ? { backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(stampLook(stampOf(stampId)))}")` } : undefined}
      />

      {!rendu &&
        sel?.anim?.kind === 'rig' &&
        !sel.locked &&
        bonesOn &&
        !(animMode && animPlay) &&
        (() => {
          // squelette posé dans l'objet : ses articulations se calent sur l'image, au repos
          const b = layerBox(sel, f);
          const map = {
            ar: b.w / Math.max(1e-6, b.h),
            toScreen: (u: number, v: number) => {
              const p = localToPage(sel, f, u, v);
              const q = matrix.transformPoint(new DOMPoint(p.x, p.y));
              return { x: q.x, y: q.y };
            },
            fromScreen: (x: number, y: number) => {
              const p = toPage(x, y);
              return pageToLocal(sel, f, p.x, p.y);
            },
          };
          return <RigOverlay anim={sel.anim!} map={map} frame={sel.molded?.frame} onChange={(a, commit) => patchLayer(sel.id, { anim: a }, commit)} />;
        })()}
      {!rendu &&
        sel?.anim &&
        selGuide &&
        !sel.locked &&
        bonesOn &&
        !(animMode && animPlay) &&
        (() => {
          // tracé de la forme : ses poignées se glissent, la forme se refait autour
          const b = layerBox(sel, f);
          const map = {
            ar: b.w / Math.max(1e-6, b.h),
            toScreen: (u: number, v: number) => {
              const p = localToPage(sel, f, u, v);
              const q = matrix.transformPoint(new DOMPoint(p.x, p.y));
              return { x: q.x, y: q.y };
            },
            fromScreen: (x: number, y: number) => {
              const p = toPage(x, y);
              return pageToLocal(sel, f, p.x, p.y);
            },
          };
          return <GuideOverlay anim={sel.anim} guide={selGuide} map={map} onStart={startGuide} onEdit={editGuide} />;
        })()}
      {!rendu &&
        sel &&
        !!sel.views?.length &&
        !sel.locked &&
        !(sel.anim?.kind === 'rig' && bonesOn) &&
        (() => {
          // illustration orientée : l'anneau en perspective à ses pieds, pour la tourner vers une autre vue
          const map = {
            ar: 1,
            toScreen: (u: number, v: number) => {
              const p = localToPage(sel, f, u, v);
              const q = matrix.transformPoint(new DOMPoint(p.x, p.y));
              return { x: q.x, y: q.y };
            },
            fromScreen: (x: number, y: number) => {
              const p = toPage(x, y);
              return pageToLocal(sel, f, p.x, p.y);
            },
          };
          return <ViewRing l={sel} map={map} onChange={(p, commit) => patchLayer(sel.id, p, commit)} />;
        })()}
      {!rendu &&
        sel?.anim &&
        !sel.locked &&
        generatorOf(sel.anim)?.spin &&
        (() => {
          // objet vu sous un angle choisi (voiture) : l'anneau à ses pieds règle l'angle autour, au degré près
          const key = generatorOf(sel.anim!)!.spin!;
          const spec = generatorOf(sel.anim!)!.params.find((p) => p.key === key);
          const deg = typeof sel.anim![key] === 'number' ? (sel.anim![key] as number) : Number(spec?.def ?? 0);
          const map = {
            ar: 1,
            toScreen: (u: number, v: number) => {
              const p = localToPage(sel, f, u, v);
              const q = matrix.transformPoint(new DOMPoint(p.x, p.y));
              return { x: q.x, y: q.y };
            },
            fromScreen: (x: number, y: number) => {
              const p = toPage(x, y);
              return pageToLocal(sel, f, p.x, p.y);
            },
          };
          return <SpinRing deg={deg} map={map} onChange={(d, commit) => patchLayer(sel.id, { anim: { ...sel.anim!, [key]: d } }, commit)} />;
        })()}
      {!rendu &&
        sel &&
        sel.kind !== 'surface' &&
        !sel.locked &&
        (tool === 'move' || isEdit(tool)) &&
        (() => {
          // à côté du cadre de l'objet : sa hauteur, et l'ordre quand des objets à la même hauteur se recouvrent
          const h = handlesOf(sel, frameMates(sel));
          const pts = [...h.corners.map((c) => c.q), h.rot].map((p) => matrix.transformPoint(new DOMPoint(p.x, p.y)));
          const x0 = Math.min(...pts.map((p) => p.x));
          const x1 = Math.max(...pts.map((p) => p.x));
          const y0 = Math.min(...pts.map((p) => p.y));
          const y1 = Math.max(...pts.map((p) => p.y));
          const tie = orderTie(sel);
          const len = Math.max(110, Math.min(220, (y1 - y0) * 0.7));
          const W = 30;
          const room = window.innerWidth - 76; // la barre des outils à droite
          // à droite du cadre, sinon à gauche ; toujours dans l'écran
          const right = x1 + 16 + W + 8 < room;
          const left = right ? x1 + 16 : Math.max(8, x0 - 16 - W);
          // la barre reste en place quand le bouton d'ordre apparaît ou disparaît (pendant un glissé) : il se pose dessous
          const top = Math.max(8, Math.min(window.innerHeight - len - 52, (y0 + y1) / 2 - len / 2));
          return (
            <div className="grad-overlay sel-level">
              <div className="sl-col" style={{ left, top, width: W }}>
                <LevelRail
                  len={len}
                  value={0.5 + levelOf(sel) / 2}
                  onStart={() => update((d) => d)}
                  onChange={(v) => setPickedLevel(sel, Math.abs(v - 0.5) < 0.03 ? 0 : Math.round((v * 2 - 1) * 100) / 100)}
                />
                {tie && !tie.front && (
                  <button className="sl-order" onClick={() => orderSwap(sel)} aria-label="Mettre au premier plan" title={`Mettre au premier plan : passe devant ${tie.names}, à la même hauteur`}>
                    <Icon name="order" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      {!rendu &&
        tool === 'move' &&
        sel &&
        !sel.locked &&
        (sel.kind !== 'photo' || invertOf(sel)) &&
        (() => {
          // une surface en dégradé montre son repère : centre et axe à glisser, propres à l'objet
          // surface inversée : le repère se pose sur le cache (toute la page), porté par la première pièce de l'ensemble
          const inv = invertOf(sel);
          const owner = inv ? plateCarrier(sel, doc.layers) : sel;
          const frame = inv ? plateFor(owner, doc.layers, f, doc.guides) : sel;
          const g = doc.guides[owner.guide];
          if (g?.type !== 'gradient' && g?.type !== 'image') return null;
          // un revêtement tiré d'une image : le repère en règle le centre, l'orientation et l'échelle
          const shape = g.type === 'image' ? { ...DEFAULT_SHAPE, ...(frame.grad ?? {}) } : (shapeOf(g, frame.grad) ?? DEFAULT_SHAPE);
          const b = layerBox(frame, f);
          const map = {
            ar: b.w / Math.max(1e-6, b.h),
            toScreen: (u: number, v: number) => {
              const p = localToPage(frame, f, u, v);
              const q = matrix.transformPoint(new DOMPoint(p.x, p.y));
              return { x: q.x, y: q.y };
            },
            fromScreen: (x: number, y: number) => {
              const p = toPage(x, y);
              return pageToLocal(frame, f, p.x, p.y);
            },
          };
          const set = (s: GradShape, commit: boolean) => {
            const place = { cx: s.cx, cy: s.cy, angle: s.angle, spread: s.spread };
            patchLayer(owner.id, inv ? { plateGrad: place } : { grad: place }, commit);
          };
          if (g.type === 'image') return <GradientOverlay shape={shape} map={map} color={guideColor(g)} onChange={set} tile={fillImage(g.src)?.ar ?? g.ar ?? 1} />;
          return <GradientOverlay shape={shape} map={map} color={g.stops[g.stops.length - 1]!} onChange={set} />;
        })()}
      {!rendu && (
        <>
          <header
            className={`bar ${space ? 'in-space' : ''}`}
            onClick={(e) => {
              // toucher la barre en dehors de ses boutons : l'outil en cours se range
              if (!(e.target as HTMLElement).closest('button, input, select, textarea, a')) leaveTool();
            }}
          >
            <div className="bar-center" hidden={!!space}>
              {!lefty && !objInPanel && eyeBtn}
              {!lefty && !objInPanel && lockBtn}
              {skel && !lefty && !objInPanel && boneBtn}
              {(touchScreen || fingerMode !== 'auto') && (
                <button
                  className={`btn finger-btn ${fingerDraws ? 'on' : ''}`}
                  onClick={() => {
                    const next = !fingerDraws;
                    setFingerMode(next === (!penSeen && !finePointer) ? 'auto' : next ? 'draw' : 'move');
                    setToast(next ? 'Le doigt tient l’outil ; deux doigts déplacent la vue' : 'Le doigt déplace les objets ; le stylet tient l’outil');
                  }}
                  aria-pressed={fingerDraws}
                  title={fingerDraws ? 'Le doigt dessine (pas de stylet) : toucher pour qu’il déplace' : 'Le doigt déplace : toucher pour qu’il dessine comme le stylet'}
                >
                  <Icon name={fingerDraws ? 'finger-draw' : 'finger'} />
                </button>
              )}
              <button className="btn" onClick={stepUndo} disabled={!past.current.length && !consumeLive()?.history.length} title="Annuler (deux doigts)">
                <Icon name="undo" />
              </button>
              <button className="btn" onClick={stepRedo} disabled={!future.current.length && !consumeLive()?.future.length} title="Rétablir (trois doigts)">
                <Icon name="redo" />
              </button>
              <button
                ref={dupRef}
                className={`btn dup-drop ${dupHot ? 'hot' : ''} ${live.current.kind === 'move' ? 'armed' : ''} ${docKeys ? 'doc-alt' : ''} ${bubble === 'doc-copy' ? 'on' : ''}`}
                {...shiftTap('dup', (alt) => (alt ? setBubble(bubble === 'doc-copy' ? null : 'doc-copy') : duplicate()))}
                data-shift="copier la composition dans la campagne"
                disabled={docKeys ? !project || !online : (!sel || sel.kind === 'surface') && live.current.kind !== 'move'}
                title={docKeys ? 'Maj + Dupliquer : copier toute la composition dans sa campagne' : "Dupliquer : touche pour l'élément choisi, ou glisse un élément dessus (avec Maj : toute la composition)"}
                aria-label={docKeys ? 'Copier la composition' : 'Dupliquer'}
              >
                <Icon name={docKeys ? 'doc-copy' : 'duplicate'} />
              </button>
              <button
                ref={trashRef}
                className={`btn trash ${trashHot ? 'hot' : ''} ${live.current.kind === 'move' ? 'armed' : ''} ${docKeys ? 'doc-alt' : ''} ${bubble === 'doc-reset' ? 'on' : ''}`}
                {...shiftTap('trash', (alt) => (alt ? setBubble(bubble === 'doc-reset' ? null : 'doc-reset') : removeSelection()))}
                data-shift="réinitialiser tout le document"
                disabled={docKeys ? false : (!sel || sel.kind === 'surface') && live.current.kind !== 'move'}
                title={docKeys ? 'Maj + Corbeille : réinitialiser tout le document' : sel && sel.kind !== 'surface' ? `Corbeille : touche pour supprimer « ${sel.name} », ou glisse un élément dessus (avec Maj : tout le document)` : 'Corbeille : choisis un élément, ou glisse-le dessus (avec Maj : tout le document)'}
                aria-label={docKeys ? 'Réinitialiser le document' : 'Corbeille'}
              >
                <Icon name={docKeys ? 'doc-reset' : 'trash'} />
              </button>
              {skel && lefty && !objInPanel && boneBtn}
              {lefty && !objInPanel && lockBtn}
              {lefty && !objInPanel && eyeBtn}
            </div>
            <div className="bar-left">
              {/* fil d'Ariane : l'activité › la campagne (ses récentes, toutes) › la composition ouverte */}
              <TopCrumbs
                team={me?.team}
                campaign={space ? followed : project ? (campaigns.find((c) => c.id === (projects.find((x) => x.id === project.id)?.campaign ?? doc.campaign)) ?? followed) : followed}
                occasion={allOperations.find((o) => o.id === doc.operation)}
                showCampaign={!!(online && me?.team)}
                title={project?.title}
                thumb={project ? thumbUrl(projects.find((x) => x.id === project.id) ?? { id: project.id, title: project.title, updated: '' }, doc.targets?.length ? pubIndex(doc) : undefined) : undefined}
                kind={doc.targets && doc.targets.length > 1 ? `${targetLabel(currentPub, activity)} · ${pubIndex(doc) + 1}/${doc.targets.length}` : doc.targets?.length ? targetLabel(currentPub, activity) : f.title}
                saving={online && project ? saving : undefined}
                open={bubble === 'activity' || picking ? 'activity' : space ? 'campaign' : bubble === 'composition' ? 'content' : null}
                here={bubble === 'activity' ? 'activity' : space ? 'campaign' : 'content'}
                onActivity={() => {
                  // avec une équipe : sous-menu des cinq dernières campagnes (et la fiche de l'activité en bas)
                  if (online && me?.team) {
                    if (bubble) setBubble(null);
                    return setPicking(!picking);
                  }
                  if (bubble !== 'activity' && online) fetchMe().then(setMe, () => {});
                  setActivityFiche(false);
                  setBubble(bubble === 'activity' ? null : 'activity');
                }}
                onCampaign={() => {
                  setPicking(false);
                  // la campagne sélectionnée s'édite en pleine page (sans campagne : l'écran de toutes les campagnes)
                  const cur = space ? campaign : (projects.find((x) => x.id === project?.id)?.campaign ?? campaign);
                  openSpace(cur && campaigns.some((c) => c.id === cur) ? cur : undefined);
                }}
                layout={
                  space
                    ? undefined
                    : {
                        open: layoutOpen,
                        name: layoutG?.name,
                        alert: layoutG && layoutRef && layoutG.version > layoutRef.v ? `nouvelle version de « ${layoutG.name} »` : undefined,
                        toggle: () => {
                          setPicking(false);
                          setPalBar(false);
                          setCharteOpen(false);
                          setAnimPanel(false);
                          // depuis les attributs : on les ferme pour montrer la page et ses emplacements
                          if (isEdit(tool)) return (setTool('move'), setLayoutOpen(true));
                          setLayoutOpen((o) => !o);
                        },
                      }
                }
                charte={
                  space
                    ? undefined
                    : {
                        open: charteOpen,
                        alert: doc.frozen && charteStale ? `document gelé, la charte a changé (${charteStale})` : undefined,
                        toggle: () => {
                          setPicking(false);
                          setPalBar(false);
                          setCharteOpen((o) => !o);
                        },
                      }
                }
                onContent={() => {
                  setPicking(false);
                  // depuis l'espace des campagnes : retour à la composition
                  if (space) return setSpace(null);
                  if (bubble === 'composition') return setBubble(null);
                  if (online) refreshProjects();
                  setBubble('composition');
                }}
              />
            </div>
            <div className="bar-right">
              {!space && (
                <>
              <button className={`btn ${bubble === 'light' ? 'on' : ''}`} onClick={() => setBubble(bubble === 'light' ? null : 'light')} title="Scène : lumière, objectif, transformation" aria-label="Scène">
                <SceneGlyph color={lampOf(doc).color} on={sceneOn(doc)} />
              </button>
              {online && me?.team && (
                <StageButton
                  meta={curMeta}
                  campaign={curCampaign}
                  owner={me.team.role === 'owner'}
                  count={curMeta?.messages ?? 0}
                  on={msgDialog}
                  onClick={() => {
                    if (!project) return setToast('Enregistre la page pour la proposer et en parler');
                    setBubble(null);
                    setMsgDialog(true);
                  }}
                />
              )}
              <button
                className={`btn ${bubble === 'export' ? 'on' : ''}`}
                onClick={() => {
                  if (bubble !== 'export') {
                    setExportFormats([doc.formatId]);
                    setExportTargets((doc.targets ?? []).map((_, i) => i));
                  }
                  setBubble(bubble === 'export' ? null : 'export');
                }}
                title="Publier : télécharger les rendus, texte d’accompagnement, plan de la campagne"
              >
                <Icon name="export" />
              </button>
                </>
              )}
              <span className="sep" />
              {online && me?.team && (
                <FeedButton
                  count={feed ? unreadCount(feed, feedSeen, (me.email ?? 'groupe').toLowerCase(), overdueOf(campaigns).length) : 0}
                  on={feedOpen}
                  onClick={openFeed}
                />
              )}
              <UserButton
                me={me}
                on={bubble === 'user' || bubble === 'prefs'}
                onClick={() => {
                  if (bubble !== 'user' && online) fetchMe().then(setMe, () => {});
                  setBubble(bubble === 'user' ? null : 'user');
                }}
              />
            </div>
          </header>
          {picking && online && me?.team && (
            <CampaignPicker
              team={me.team}
              teams={me.teams ?? []}
              admin={!!me.admin}
              onTeam={(id) => void switchTeam(id).then(() => location.reload(), (e: Error) => setToast(`Changement d’activité impossible : ${e.message}`))}
              onCreateTeam={(name) =>
                void createTeam(name)
                  .then((r) => switchTeam(r.team.id))
                  .then(
                    () => location.reload(),
                    (e: Error) => setToast(`Création de l’activité impossible : ${e.message}`),
                  )
              }
              campaigns={campaigns}
              recent={recentCampaigns}
              current={space === 'campaign' ? campaign : (projects.find((x) => x.id === project?.id)?.campaign ?? campaign)}
              operations={allOperations}
              onOpen={(id) => {
                setPicking(false);
                openSpace(id);
              }}
              onAll={() => {
                setPicking(false);
                openSpace();
              }}
              onActivity={() => {
                setPicking(false);
                if (online) fetchMe().then(setMe, () => {});
                setActivityFiche(true);
                setBubble('activity');
              }}
              onClose={() => setPicking(false)}
            />
          )}
          {space && (
            <div className="sp-space" onPointerDown={(e) => e.stopPropagation()}>
              {space === 'campaigns' ? (
                <CampaignsHome
                  campaigns={campaigns}
                  operations={allOperations}
                  projects={projects}
                  canEdit={canEditTeam}
                  onOpen={(id) => openSpace(id)}
                  create={async (c) => {
                    const plan = draftFromOperation(allOperations.find((o) => o.id === c.operation), c.date, activity);
                    const x = await createCampaign(plan.plan.length ? { ...c, plan: plan.plan, ...(plan.texts.length ? { texts: plan.texts } : {}) } : c);
                    setCampaigns((l) => [x, ...l]);
                    return x;
                  }}
                />
              ) : (
                <CampaignPage
                  campaign={followed}
                  campaigns={campaigns}
                  operations={allOperations}
                  projects={projects}
                  activity={activity}
                  current={project ?? undefined}
                  currentTargets={compPubs()}
                  events={online && me?.team ? campaignFeed : null}
                  me={me?.email ?? 'groupe'}
                  canEdit={!me?.team || canEditTeam}
                  isAdmin={!!me?.admin || me?.team?.role === 'owner'}
                  canVote={!!me?.team}
                  tab={spaceTab}
                  onTab={setSpaceTab}
                  onPlan={(plan, texts) => {
                    if (!followed) return;
                    // la retouche se voit aussitôt, le serveur suit
                    const id = followed.id;
                    const x = { plan, ...(texts ? { texts } : {}) };
                    setCampaigns((l) => l.map((y) => (y.id === id ? { ...y, ...x } : y)));
                    updateCampaign(id, x).then(
                      (x) => setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y))),
                      (e: Error) => {
                        setToast(`Plan non enregistré : ${e.message}`);
                        void listCampaigns().then(setCampaigns, () => {});
                      },
                    );
                  }}
                  publishing={
                    online && me?.team
                      ? {
                          accounts: spacePz.data,
                          err: spacePz.err,
                          owner: me.team.role === 'owner',
                          render: renderPlanFor,
                          onCampaign: (x) => setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y))),
                          toast: setToast,
                        }
                      : undefined
                  }
                  onSave={async (c) => {
                    if (!followed) return;
                    const x = await updateCampaign(followed.id, c);
                    setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y)));
                    setToast('Campagne enregistrée');
                  }}
                  onClose={(closed) =>
                    void (followed &&
                      updateCampaign(followed.id, { closed }).then(
                        (x) => setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y))),
                        (e: Error) => setToast(`Impossible : ${e.message}`),
                      ))
                  }
                  onDeleteCampaign={
                    online && me?.team?.role === 'owner'
                      ? () => {
                          if (!followed) return;
                          const id = followed.id;
                          void deleteCampaign(id).then(
                            (detached) => {
                              const gone = new Set(detached);
                              setCampaigns((l) => l.filter((y) => y.id !== id));
                              setProjects((l) => l.map((x) => (gone.has(x.id) || x.campaign === id ? (({ campaign: _c, ...r }) => r)(x) : x)));
                              // la composition ouverte quitte aussi la campagne, sinon le prochain enregistrement l'y remettrait
                              setDoc((d) => (d.campaign === id ? (({ campaign: _c, ...r }) => r)(d) : d));
                              // de même dans l'historique : annuler ne doit pas la ramener dans la campagne
                              const strip = (x: string) => {
                                if (!x.includes(id)) return x;
                                const o = JSON.parse(x) as { campaign?: string };
                                if (o.campaign !== id) return x;
                                delete o.campaign;
                                return JSON.stringify(o, compact);
                              };
                              past.current = past.current.map(strip);
                              future.current = future.current.map(strip);
                              setCampaign('');
                              setSpace('campaigns');
                              setToast(`Campagne « ${followed.name} » supprimée${detached.length ? ` : ${detached.length} composition${detached.length > 1 ? 's passent' : ' passe'} hors campagne` : ''}`);
                            },
                            (e: Error) => setToast(`Suppression impossible : ${e.message}`),
                          );
                        }
                      : undefined
                  }
                  onNew={() => setNewDialog(true)}
                  onOpen={(m, t) => void openComposition(m, t)}
                  onVote={voteFor}
                  onTemplate={templateFor}
                  onRename={async (m, title) => {
                    if (m.id === project?.id) return setProject({ ...project, title });
                    try {
                      const meta = await retitleAtelier(m.id, title);
                      setProjects((l) => l.map((x) => (x.id === m.id ? { ...x, title: meta.title, updated: meta.updated } : x)));
                    } catch (e) {
                      setToast(`Renommage impossible : ${(e as Error).message}`);
                    }
                  }}
                  onDuplicate={(m) => void duplicateComposition(m)}
                  onDelete={(m) =>
                    void removeAtelier(m.id).then(
                      () => {
                        if (project?.id === m.id) setProject(null);
                        refreshProjects();
                        setToast(`« ${m.title} » supprimée`);
                      },
                      (e: Error) => setToast(`Suppression impossible : ${e.message}`),
                    )
                  }
                />
              )}
            </div>
          )}
          {/* Maj : gros bouton en tête de la colonne de gauche (de droite pour un gaucher) */}
          <button
            className={`corner-btn shift-big ${shift ? 'on' : ''} ${shiftBtn.latched ? 'latched' : ''}`}
            onPointerDown={(e) => {
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              const next = shiftDown(shiftBtn, performance.now());
              setShiftBtn(next);
              if (next.latched && !shiftBtn.latched) setToast('Maj verrouillée : un appui la relâche');
              else if (shiftBtn.latched && !next.latched) setToast('Maj relâchée');
            }}
            onPointerUp={() => setShiftBtn((st) => shiftUp(st, performance.now()))}
            onPointerCancel={() => setShiftBtn((st) => shiftUp(st, performance.now()))}
            onContextMenu={(e) => e.preventDefault()}
            aria-pressed={shift}
            title="Maj (comme la touche du clavier), tenue du doigt ; double appui pour la verrouiller, un appui pour la relâcher. Sans aimant, une pièce bouge sans se détacher de son ensemble"
          >
            <Icon name="shift" />
          </button>

          {legends && (
            <div className="legend-layer" aria-hidden="true">
              {legends.map((t, i) => (
                <span key={i} className={`legend-tag ${t.side}`} style={{ left: t.x, top: t.y, ['--drop' as string]: `${t.drop ?? 0}px` }}>
                  {t.text}
                  {t.shift && <em>Maj : {t.shift}</em>}
                </span>
              ))}
            </div>
          )}
          {/* ? : même disque que Maj, juste dessous, dans la même enveloppe ; légendes des barres quelques secondes */}
          {!space && (
            <button className={`corner-btn help-btn ${legendsOn ? 'on' : ''}`} onClick={() => setLegends(legendsOn ? null : [])} aria-pressed={legendsOn} aria-label="Légendes des outils" title="Légendes : montre le nom de chaque outil quelques secondes">
              <span>?</span>
            </button>
          )}
          {!space && <span className="pair-neck l" aria-hidden="true" />}
          {/* Support (couleur) : gros disque en tête de la barre de droite, le ＋ juste dessous, comme Maj et « ? » à gauche */}
          {!space && (
        <button
          ref={guideBtn}
          className={`corner-btn guide-btn guide-big ${bubble === 'palette' ? 'on' : ''}`}
          onClick={() => {
            // un glisser vient de poser la couleur : pas d'ouverture de la palette
            if (guideDrag.current?.on) return void (guideDrag.current = null);
            setBubble(bubble === 'palette' ? null : 'palette');
          }}
          aria-label="Support : palette"
          title={`Support (palette) : touche pour l’ouvrir, glisse « ${g?.name ?? 'la couleur'} » sur un objet pour la lui donner`}
          onPointerDown={(e) => {
            if (e.button !== 0 || !g) return;
            // suivi sur la fenêtre plutôt que par capture : une capture posée sur ce bouton faisait perdre le toucher suivant sur iPad
            const id = e.pointerId;
            const d = { x: e.clientX, y: e.clientY, on: false };
            guideDrag.current = d;
            const move = (ev: PointerEvent) => {
              if (ev.pointerId !== id) return;
              if (!d.on && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 8) d.on = true;
              if (d.on) setDragGuide({ i: guide, x: ev.clientX, y: ev.clientY });
            };
            const end = (ev: PointerEvent) => {
              if (ev.pointerId !== id) return;
              window.removeEventListener('pointermove', move);
              window.removeEventListener('pointerup', end);
              window.removeEventListener('pointercancel', end);
              if (!d.on || ev.type === 'pointercancel') {
                setDragGuide(null);
                if (guideDrag.current === d) guideDrag.current = null;
                return;
              }
              dropGuide(guide, ev.clientX, ev.clientY);
              // le clic qui suit éventuellement est absorbé ; sans clic, l'état est oublié peu après
              window.setTimeout(() => guideDrag.current === d && (guideDrag.current = null), 300);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
          }}
        >
          <span className="dot" style={{ background: swatch(g) }} />
        </button>
          )}
          {/* ＋ : gros bouton en tête de la barre d'outils, comme Maj en face */}
          <button
            className={`corner-btn plus-big ${bubble === 'add' ? 'on' : ''}`}
            onClick={() => {
              // ajouter : les autres outils se rangent, le bas de l'écran se libère
              if (bubble !== 'add') setTool('move');
              setBubble(bubble === 'add' ? null : 'add');
            }}
            title="Ajouter une couche"
            aria-label="Ajouter"
          >
            <Icon name="plus" />
          </button>
          <span className="pair-neck r" aria-hidden="true" />
          <aside className="side tools-bar">
            {/* trois actions : un toucher choisit le sous-outil, son icône prend la place de celle du bouton, la teinte montre la sélection */}
            <FanButton
              dir={lefty ? 'right' : 'left'}
              className={`tb-fam ${tool === 'cut' ? 'on' : ''}`}
              active={tool === 'cut'}
              onActivate={() => setTool('cut')}
              face={<Icon name={consumeOn ? 'consume' : blade} />}
              title={`Couper (C) : ${consumeOn ? 'Consumer' : blade === 'scalpel' ? 'Scalpel' : 'Ciseaux'}`}
              toolsLabel="Outil"
              items={[
                { key: 'scissors', icon: <Icon name="scissors" />, label: 'Ciseaux', hint: 'Trace un contour : le morceau se détache', group: 'Couper', on: !consumeOn && blade === 'scissors' },
                { key: 'scalpel', icon: <Icon name="scalpel" />, label: 'Scalpel', hint: 'Trace un contour : le morceau reste en place, lié à son objet', group: 'Couper', on: !consumeOn && blade === 'scalpel' },
                { key: 'consume', icon: <Icon name="consume" />, label: 'Consumer', hint: 'Appuie sur le fond : il se consume, les bords et l’objet résistent', group: 'Couper', on: consumeOn },
              ]}
              onPick={(k) => {
                setTool('cut');
                if (k === 'consume') {
                  setConsumeOn(true);
                  return;
                }
                setConsumeOn(false);
                setBlade(k as 'scissors' | 'scalpel');
              }}
            />
            <FanButton
              dir={lefty ? 'right' : 'left'}
              className={`tb-fam ${tool === 'mold' ? 'on' : ''}`}
              active={tool === 'mold'}
              onActivate={() => setTool('mold')}
              face={MOLD_MODES.find((m) => m.key === (swash.mode ?? 'mold'))!.icon}
              title={`Modeler (G) : ${MOLD_MODES.find((m) => m.key === (swash.mode ?? 'mold'))!.label}`}
              toolsLabel="Outil"
              items={MOLD_MODES.map((m) => ({ ...m, group: 'Modeler', label: m.key === 'mold' ? 'Contour' : m.label, on: (swash.mode ?? 'mold') === m.key }))}
              onPick={(k) => {
                setTool('mold');
                setSwash({ ...swash, mode: k as 'mold' | 'orn' | 'relief' });
              }}
            />
            <FanButton
              dir={lefty ? 'right' : 'left'}
              className={`tb-fam ${tool === 'paint' || tool === 'stamp' ? 'on' : ''}`}
              active={tool === 'paint' || tool === 'stamp'}
              onActivate={() => setTool(lastDeposit.current)}
              toolsLabel="Outil"
              face={<Icon name={decorFace} />}
              title={`Décorer (B, S) : ${elDef.name}, ${tool === 'stamp' ? 'Tampon' : (elToolDef?.label ?? 'Pinceau')}`}
              items={[
                ...elements.filter((d) => d.id === elDef.id || !elStore?.hidden.includes(d.id)).map((d) => ({ key: `el:${d.id}`, icon: <Icon name={d.icon} />, label: d.name, hint: d.hint, group: d.family, ask: (d.tools?.length ?? 1) + (STAMPABLE.includes(d.base) ? 1 : 0) > 1, on: elDef.id === d.id })),
                ...(depositTools.length > 1 ? depositTools.map((t) => ({ key: `tool:${t.key}`, icon: <Icon name={decorDrop ? `${t.key === 'stamp' ? 'stamp' : t.key === 'roller' ? 'brush-roller' : 'brush'}+${decorDrop}` : t.icon} />, label: t.label, hint: t.hint, group: 'Outil', row: true, on: t.key === 'stamp' ? tool === 'stamp' : tool === 'paint' && (elToolDef?.key ?? 'brush') === t.key })) : []),
              ]}
              onPick={(k) => {
                if (k.startsWith('tool:')) {
                  const t = k.slice(5);
                  if (t === 'stamp') return setTool('stamp');
                  if (elDef.tools) setElTool((all) => ({ ...all, [elDef.id]: t }));
                  return setTool('paint');
                }
                const id = k.slice(3);
                setElement(id);
                if (tool === 'stamp' && !STAMPABLE.includes(elementOf(id, elements).base)) setTool('paint');
                else if (tool !== 'paint' && tool !== 'stamp') setTool(lastDeposit.current);
              }}
            />
          </aside>


          {/* onglet Palette, au même niveau que celui des attributs : la charte, le document et la bibliothèque ; l'un ou l'autre ouvert */}
          {!space && (
            <button
              className={`pal-pull ${palShown ? 'open' : ''} ${pullAt ? 'up' : ''}`}
              style={{ bottom: pullAt }}
              onClick={() => {
                setCharteOpen(false);
                setAnimPanel(false);
                if (palShown) return setPalBar(false);
                if (isEdit(tool)) leaveTool();
                setPalBar(true);
              }}
              aria-expanded={palShown}
              aria-label="Palette"
              title="Palette : couleurs, bords, polices de la charte (marque, campagne, document) et blocs de la bibliothèque. Touche une bulle pour la poser sur la sélection, ou glisse-la sur un objet"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z" />
                <circle cx="7.5" cy="11" r="1.3" fill="currentColor" />
                <circle cx="10.5" cy="7" r="1.3" fill="currentColor" />
                <circle cx="15" cy="7.5" r="1.3" fill="currentColor" />
              </svg>
            </button>
          )}
          {/* onglet du milieu du bas : tirer vers le haut montre les attributs avancés, rabattre les range (toucher aussi) */}
          {!space && (
            <button
              className={`attr-pull ${isEdit(tool) ? 'open' : ''} ${pullAt ? 'up' : ''}`}
              style={{ bottom: pullAt }}
              onPointerDown={(e) => {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                pullDrag.current = { y: e.clientY, done: false };
              }}
              onPointerMove={(e) => {
                const d = pullDrag.current;
                if (!d || d.done) return;
                const dy = e.clientY - d.y;
                if (Math.abs(dy) > 8) d.moved = true;
                if (dy < -18 && !isEdit(tool)) {
                  d.done = true;
                  setTool(lastEdit.current);
                } else if (dy > 18 && isEdit(tool)) {
                  d.done = true;
                  leaveTool();
                }
              }}
              onPointerUp={() => {
                const d = pullDrag.current;
                pullDrag.current = null;
                if (d && !d.done && !d.moved) (isEdit(tool) ? leaveTool() : setTool(lastEdit.current));
              }}
              onPointerCancel={() => (pullDrag.current = null)}
              aria-expanded={isEdit(tool)}
              aria-label="Attributs"
              title={isEdit(tool) ? 'Ranger les attributs : rabattre ou toucher' : 'Attributs (T) : tirer vers le haut ou toucher pour régler le support, les bords, le vernis et le volume'}
            >
              <span className="attr-grip" aria-hidden="true" />
              <span className="attr-grip" aria-hidden="true" />
              <span className="attr-grip" aria-hidden="true" />
            </button>
          )}
          {/* onglet racine Animation, après celui des attributs : la lecture, la frise (story-board) et les réglages des gestes */}
          {!space && (
            <button
              className={`anim-pull ${animPanel ? 'open' : ''} ${pullAt ? 'up' : ''}`}
              style={{ bottom: pullAt }}
              onClick={() => {
                if (animPanel) return setAnimPanel(false);
                if (isEdit(tool)) leaveTool();
                setPalBar(false);
                setCharteOpen(false);
                setLayoutOpen(false);
                setAnimPanel(true);
              }}
              aria-expanded={animPanel}
              aria-label="Animation"
              title={animPanel ? 'Ranger l’animation' : 'Animation : lecture, frise (story-board) des gestes et des mouvements de l’objet choisi, et leurs réglages'}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="M3 9h18M3 15h18M7.5 5v4M12 5v4M16.5 5v4M7.5 15v4M12 15v4M16.5 15v4" />
              </svg>
            </button>
          )}
          {/* onglet racine Mise en page, après l'animation : le gabarit de la publication, ses réglages et ses emplacements */}
          {!space && (
            <button
              className={`lay-pull ${layoutOpen ? 'open' : ''} ${pullAt ? 'up' : ''}`}
              style={{ bottom: pullAt }}
              onClick={() => {
                if (layoutOpen) return setLayoutOpen(false);
                if (isEdit(tool)) setTool('move');
                setPalBar(false);
                setCharteOpen(false);
                setPicking(false);
                setAnimPanel(false);
                setLayoutOpen(true);
              }}
              aria-expanded={layoutOpen}
              aria-label="Mise en page"
              title={layoutOpen ? 'Ranger la mise en page' : layoutG ? `Mise en page : ${layoutG.name}` : 'Mise en page'}
            >
              <LayoutIcon />
            </button>
          )}
          {/* charte : tiroir du bas ; avec les attributs ouverts, une rangée de bulles posée au-dessus d'eux (on glisse de l'une aux autres) */}
          {!space && layoutOpen && !charteOpen && !palBar && !isEdit(tool) && (
            <div className="charte-dock" style={{ bottom: 0 }}>
              <LayoutDrawer all={gabarits} f={f} current={layoutRef} onApply={applyLayout} onClear={clearLayout} onClose={() => setLayoutOpen(false)} />
            </div>
          )}
          {!space && (charteOpen || palBar) && !isEdit(tool) && (
            <div className="charte-dock" style={{ bottom: isEdit(tool) ? bandH : 0 }}>
              {palShown ? (
                <PaletteBar
                  res={charteRes}
                  mode={charteMode}
                  used={charteUsed}
                  guides={doc.guides}
                  usedGuides={usedGuides}
                  activeGuide={guide}
                  blocks={palBlocks}
                  hasCampaign={!!docCampaign}
                  onToken={paletteToken}
                  onGuide={paletteGuide}
                  onBlock={(e, at) => void insertBlock(e, at)}
                  fam={palFam}
                  setFam={setPalFam}
                  onCharte={() => {
                    setPalBar(false);
                    setCharteOpen(true);
                  }}
                  onClose={() => {
                    setPalBar(false);
                    setCharteOpen(false);
                  }}
                />
              ) : (
                <CharteDrawer
                  stack={charteLevels}
                  storedBrand={activity?.branding?.charte}
                  names={{ brand: me?.team?.name ?? activity?.name ?? 'Marque', campaign: docCampaign?.name, doc: project?.title ?? 'Document' }}
                  canEdit={{ brand: brandEdit, campaign: !!online && canEditTeam && !!docCampaign, doc: true }}
                  used={charteUsed}
                  mode={charteMode}
                  slim={false}
                  advanced={charteFine}
                  setAdvanced={setCharteFine}
                  level={docCampaign || charteLevel !== 'campaign' ? charteLevel : 'doc'}
                  setLevel={setCharteLevel}
                  onSave={saveCharte}
                  onDropField={(field: UiField, token: string) => charteAct({ type: 'link', field, token })}
                  frozen={doc.frozen}
                  stale={charteStale}
                  onFreeze={(on) => update((d) => (on ? freezeDoc(d) : unfreezeDoc(d)))}
                  onUpdate={() => {
                    update((d) => syncDoc(d, charteRes, { mode: charteMode, force: true }));
                    setToast('Document mis à jour avec la charte (il reste gelé)');
                  }}
                  onClose={() => setCharteOpen(false)}
                />
              )}
            </div>
          )}
          {/* forme que le geste vient de reconnaître : rappel posé au-dessus du panneau, sans rien décaler dedans */}
          {!space && isEdit(tool) && sel && justRead === sel.id && (
            <div className="recog-tip" role="status" style={{ bottom: bandH + 40 }}>
              <p>Forme reconnue : si elle n'est pas tout à fait juste, affine-la par ses réglages avant de t'occuper de son aspect ou de la modeler.</p>
              {selGuide && (
                <button className={`chip ${bonesOn ? 'on' : ''}`} onClick={() => setBonesOn((b) => !b)} aria-pressed={bonesOn} title="Glisse les points du squelette pour reprendre le tracé (prolonger, déplacer un sommet)">
                  {bonesOn ? 'Ranger le squelette' : 'Squelette'}
                </button>
              )}
              <button className="recog-tip-x" onClick={() => setJustRead(null)} aria-label="Masquer le rappel" title="Masquer le rappel">
                ×
              </button>
            </div>
          )}
          {isEdit(tool) && !sel && (
            <aside className="coupe with-list ap ap-none" aria-label="Attributs">
              <div className="ap-grid">
                <div className="ap-right">
                  <div className="ap-tabs">
                    <button className="ap-close" onClick={() => setTool('move')} aria-label="Fermer">
                      ×
                    </button>
                  </div>
                  <p className="ap-hint ap-pick">Choisis un objet sur la page, ou avec le pad Objet en bas à droite (les objets cachés y sont aussi), pour régler son texte, sa forme ou son image, son support, ses bords et son volume.</p>
                </div>
              </div>
            </aside>
          )}
          {wizard && isEdit(tool) && sel && (
            <MaterialWizard
              key={`${sel.id}-${wizardTab.n}`}
              start={wizardTab.t}
              layer={sel}
              doc={doc}
              f={f}
              patch={(p, h) => patchPicked(p, h)}
              onDoc={(fn) => update(fn)}
              onClose={() => setWizard(false)}
              onToast={(m, u) => {
                setToast(m);
                setToastUndo(!!u);
              }}
            />
          )}
          {/* onglet racine Animation : la lecture, la frise (story-board) de l'objet choisi et les réglages de ses gestes */}
          {!space && animPanel && (
            <AnimPanel
              layer={sel ?? undefined}
              doc={doc}
              patch={(p, h) => sel && patchLayer(sel.id, p, h)}
              onToast={(m, u) => {
                setToast(m);
                setToastUndo(!!u);
              }}
              onClose={() => setAnimPanel(false)}
              head={
                <>
                  {animPlayBtn}
                  {animTransport}
                </>
              }
              frise={
                <Frise
                  layers={doc.layers}
                  selected={sel?.id ?? null}
                  timing={timing}
                  t={animT % total}
                  onSeek={(t) => {
                    lookCache.current = null;
                    setAnimT(t);
                  }}
                  onSelect={setSelected}
                  head={
                    <div className="anim-head">
                      {animPlayBtn}
                      {animTransport}
                    </div>
                  }
                  onShown={setFriseShown}
                  onMotion={(id, motion, h) => {
                    lookCache.current = null;
                    patchLayer(id, { motion: motion.length ? motion : undefined }, h);
                  }}
                  onAnim={(id, anim, h) => {
                    lookCache.current = null;
                    patchLayer(id, { anim }, h);
                  }}
                  onRig={(id, on) => {
                    lookCache.current = null;
                    const l = doc.layers.find((x) => x.id === id);
                    if (!l) return;
                    if (!on) return patchLayer(id, { anim: undefined }, true);
                    // les articulations se gardent dans la boîte d'origine (celle d'avant un modelage)
                    const fr = l.molded?.frame ?? [0, 0, 1, 1];
                    const ratio = l.w / (fr[2] - fr[0] || 1) / (l.h / (fr[3] - fr[1] || 1));
                    patchLayer(id, { anim: newRig(ratio), cut: l.cut ?? cutOf(l) }, true);
                    setAnimMode(true);
                    setBonesOn(true);
                    setToast('Squelette posé : glisse ses articulations sur l’image, puis ＋ Animation pour le faire saluer, marcher, sauter ou danser');
                  }}
                />
              }
            />
          )}
          {isEdit(tool) && sel && (
            <CharteCtx.Provider value={charteApi}>
            <CoupePanel
              rename={(name) => patchLayer(sel.id, { name })}
              slot={
                layoutG && sel.kind !== 'surface'
                  ? { choices: slotChoices(layoutG, sel, doc.layers), value: sel.role !== undefined ? sel.role : (guessRoles(itemsOf(doc.layers, f), f).get(sel.id) ?? null), set: (r) => setSlot(sel.id, r) }
                  : undefined
              }
              objTools={
                <>
                  {eyeBtn}
                  {lockBtn}
                  {skel && boneBtn}
                </>
              }
              patchText={(next, h) => patchText(sel, next, h)}
              unmold={() => unmold(sel)}
              group={{ act: groupAction(), n: picked.filter((x) => x.kind !== 'surface').length, run: toggleGroup }}
              onMold={() => setTool('mold')}
              simple={simple}
              onSculpt={() => {
                setSwash((w) => ({ ...w, mode: 'relief' }));
                setTool('mold');
              }}
              layer={sel}
              doc={doc}
              f={f}
              patch={(p, h) => patchPicked(p, h)}
              targetAt={layerAtScreen}
              patchOther={(id, p) => patchLayer(id, p)}
              onDoc={update}
              onClose={() => setTool('move')}
              onWizard={(t) => {
                setWizardTab((w) => ({ t, n: w.n + 1 }));
                setWizard(true);
              }}
              onPalette={(t, open) => {
                setPalTabReq((r) => ({ t, n: (r?.n ?? 0) + 1, open }));
                setBubble('palette');
              }}
              onLibHover={(x, y) => libHover(x, y)}
              onLibDrop={(p, from, x, y, name) => {
                const aim = libAt(x, y);
                if (!aim) return false;
                const drafts = p.kind === 'image' ? objetDrafts([from]) : [draftOfSlot(p, from, doc, f, name)].filter((d): d is BlockDraft => !!d);
                void storeBlocks(drafts, aim.section);
                return true;
              }}
              onImageDrag={(x, y) => heatImage(x, y)}
              onImageDrop={(from, x, y) => {
                if (!imageAim(x, y)) return setToast('Glisse l’image sur la palette, ou sur une forme ou un texte de la page');
                void coatOfPhoto(from).then((img) => dropImage(img, x, y));
              }}
              openOn={coupeOpen}
              onToast={(m, u) => {
                setToast(m);
                setToastUndo(!!u);
              }}
            />
            </CharteCtx.Provider>
          )}

          <aside
            ref={sideRef}
            className={`side ${tool === 'edge' && sel && sel.kind !== 'surface' ? ['', '', '', 'dense', 'denser', 'densest'][1 + (sel.border ? 1 : 0) + (sel.glow ? 2 : 0)] : tool === 'filter' && sel ? ['', '', 'dense', 'denser'][(sel.look?.style ? 1 : 0) + (sel.look?.draw ? 1 : 0)] : ''}`}
          >
            <div ref={paramsRef} className={`side-params ${sideTwo ? 'two' : ''} ${sideOdd ? 'odd' : ''}`}>
              {tool === 'paint' && (
                <>
                  {(elDef.presets.length > 0 || elDef.knobs.length > 0) &&
                    (() => {
                      // jeux de la fiche, puis Mes réglages (gardés sur le compte) ; le dernier bouton garde ou retire
                      const mine = myPresets[elDef.id] ?? [];
                      const iSheet = presetOf(elDef, elP);
                      const iMine = presetOf({ ...elDef, presets: mine.map((m) => ({ name: m.name, values: m.values as Params })) }, elP);
                      const thumbOf = (values: Params) => presetThumb(elDef, values, doc.guides[guide]);
                      const face = (values: Params) => {
                        const t = thumbOf(values);
                        return t ? <img className="preset-thumb" src={t} alt="" /> : <Icon name={elDef.icon} />;
                      };
                      const groups = mine.length > 0 || online;
                      return (
                        <FanButton
                          dir={lefty ? 'left' : 'right'}
                          face={<Icon name="presets" />}
                          title={`Jeu de paramètres : ${elDef.presets[iSheet]?.name ?? mine[iMine]?.name ?? 'réglages personnels'}`}
                          items={[
                            ...elDef.presets.map((ps, i) => ({ key: `p${i}`, icon: face(ps.values), label: ps.name, on: iSheet === i, ...(groups ? { group: 'De l’élément' } : {}) })),
                            ...mine.map((ps, i) => ({ key: `m${i}`, icon: face(ps.values as Params), label: ps.name, on: iSheet < 0 && iMine === i, group: 'Mes réglages' })),
                            ...(online
                              ? iMine >= 0
                                ? [{ key: 'del', icon: <Icon name="trash" />, label: 'Retirer', hint: `« ${mine[iMine]!.name} » quitte Mes réglages`, group: 'Mes réglages' }]
                                : iSheet < 0
                                  ? [{ key: 'add', icon: <Icon name="plus" />, label: 'Garder ces réglages', hint: 'dans Mes réglages', group: 'Mes réglages' }]
                                  : []
                              : []),
                          ]}
                          onPick={(k) => {
                            if (k === 'add') {
                              const name = window.prompt('Nom de ce réglage', `Mon ${elDef.name.toLowerCase()} ${mine.length + 1}`)?.trim();
                              if (!name) return;
                              const values = Object.fromEntries(Object.entries(elP).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
                              putMyPresets({ ...myPresets, [elDef.id]: [...mine, { name, values }] });
                              setToast(`« ${name} » rejoint Mes réglages`);
                              return;
                            }
                            if (k === 'del') {
                              const gone = mine[iMine]!;
                              putMyPresets({ ...myPresets, [elDef.id]: mine.filter((_, j) => j !== iMine) });
                              setToast(`« ${gone.name} » retiré de Mes réglages`);
                              return;
                            }
                            const values = k[0] === 'm' ? (mine[Number(k.slice(1))]?.values as Params) : elDef.presets[Number(k.slice(1))]?.values;
                            if (values) setElParams((all) => ({ ...all, [elDef.id]: { ...paramsOf(all, elDef), ...values } }));
                          }}
                        />
                      );
                    })()}
                  <button
                    className="btn small"
                    disabled={!sel?.strokes.length && !sel?.platePaint?.length}
                    onClick={() => {
                      if (!sel?.strokes.length && !sel?.platePaint?.length) return;
                      update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === sel.id ? { ...l, strokes: [], platePaint: undefined } : l)) }));
                      setToast(`Peinture de « ${sel.name} » effacée`);
                      setToastUndo(true);
                    }}
                    title={sel ? `Effacer toute la peinture de « ${sel.name} » (annulable)` : 'Effacer la peinture'}
                  >
                    <Icon name="paint-reset" />
                  </button>
                  {elDef.spill !== false && (brushKind === 'hair' || brushKind === 'branch' || brushKind === 'glitter') && (
                    <button className={`btn small ${spill ? 'on' : ''}`} onClick={toggleSpill} title={spill ? 'Déborder : l’encre sort de la forme et repousse son contour, comme le modelage (« Annuler le modelage » le rend). Toucher pour rester dans la forme' : 'Dans la forme : l’encre reste dans la découpe. Toucher pour la laisser déborder et repousser le contour'}>
                      <Icon name="spill" />
                    </button>
                  )}
                  {elDef.knobs
                    .filter((k) => k.main || !simple)
                    .map((k) => {
                      const v = elP[k.key] ?? 0;
                      const set = (n: number) => setElParams((all) => ({ ...all, [elDef.id]: { ...paramsOf(all, elDef), [k.key]: n } }));
                      // le potard parcourt les bornes de la fiche (une copie peut les resserrer)
                      const [lo, hi] = knobRange(k);
                      const at = (n: number) => lo + n * (hi - lo);
                      if (k.toggle)
                        return (
                          <button key={k.key} className={`btn small ${v > 0.5 ? 'on' : ''}`} onClick={() => set(v > 0.5 ? 0 : 1)} title={v > 0.5 ? k.toggle.on : k.toggle.off}>
                            <Icon name={k.toggle.icon} />
                          </button>
                        );
                      return k.center ? (
                        <Knob key={k.key} label={k.label} glyph={k.glyph} center value={(v - lo) / (hi - lo)} onChange={(n) => set(Math.round(at(n) * 50) / 50)} />
                      ) : (
                        <Knob
                          key={k.key}
                          label={k.zone ? `${k.label} · ${k.zone(v)}` : k.label}
                          glyph={k.glyph}
                          fmt={k.fmt ? (n) => k.fmt!(at(n)) : lo !== 0 || hi !== 1 ? (n) => `${Math.round(at(n) * 100)} %` : undefined}
                          value={(v - lo) / (hi - lo)}
                          onChange={(n) => set(Math.max(k.min ?? lo, Math.round(at(n) * 100) / 100))}
                        />
                      );
                    })}
                </>
              )}
              {tool === 'mold' && (
                <>
                  {swash.mode === 'relief' ? (
                    <>
                      <button
                        className="btn small"
                        disabled={!sel?.bump}
                        onClick={() => {
                          if (!sel?.bump) return;
                          patchLayer(sel.id, { bump: undefined }, true);
                          setToast('Le relief est effacé, la surface redevient lisse');
                        }}
                        title="Revenir à une surface lisse : efface tout le relief"
                      >
                        <Icon name="paint-reset" />
                      </button>
                      <FanButton
                        dir={lefty ? 'left' : 'right'}
                        face={SCULPT_MODES.find((m) => m.key === (swash.sculpt ?? 'raise'))!.icon}
                        title={`Relief : ${SCULPT_MODES.find((m) => m.key === (swash.sculpt ?? 'raise'))!.label} (toucher pour changer)`}
                        items={SCULPT_MODES.map((m) => ({ ...m, on: (swash.sculpt ?? 'raise') === m.key }))}
                        onPick={(k) => setSwash({ ...swash, sculpt: k as 'raise' | 'dig' | 'level' })}
                      />
                      <button className="btn small" disabled={!sel?.bump} onClick={() => sel && smoothRelief(sel)} title="Lisser le relief (à répéter pour lisser plus)">
                        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 16c2-1 2.5-3 4-3s2 2.5 3.5 2.5S12 12 13.5 12 15 14 16.5 14" strokeDasharray="2 2" />
                          <path d="M3 9c4-3 10-3 18 0" />
                        </svg>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="btn small"
                        disabled={!sel?.molded}
                        onClick={() => sel && unmold(sel)}
                        title={sel?.kind === 'text' ? 'Annuler le modelage : rend les lettres et tous leurs attributs' : 'Annuler le modelage : la forme retrouve son dessin d’origine'}
                      >
                        <Icon name="paint-reset" />
                      </button>
                      <button className="btn small" disabled={!sel?.molded} onClick={() => sel && smoothMold(sel)} title="Lisser : seules les parties modelées s’adoucissent (à répéter pour lisser plus)">
                        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 16c2-1 2.5-3 4-3s2 2.5 3.5 2.5S12 12 13.5 12 15 14 16.5 14" strokeDasharray="2 2" />
                          <path d="M3 9c4-3 10-3 18 0" />
                        </svg>
                      </button>
                    </>
                  )}
                </>
              )}
              {tool === 'stamp' && (
                <>
                  <FanButton
                    dir={lefty ? 'left' : 'right'}
                    face={<Icon name={stampSow ? 'stamp-sow' : 'stamp-wipe'} />}
                    title={`Mode du tampon : ${stampSow ? 'semis' : 'normal'} (toucher pour changer)`}
                    items={[
                      { key: 'normal', icon: <Icon name="stamp-wipe" />, label: 'Normal', hint: 'Une empreinte au toucher, l’encre s’étire quand on glisse', on: !stampSow },
                      { key: 'sow', icon: <Icon name="stamp-sow" />, label: 'Semis', hint: 'Des copies du motif s’éparpillent le long du geste', on: stampSow },
                    ]}
                    onPick={(k) => setStampSow(k === 'sow')}
                  />
                  <button className={`btn small ${stampFilled ? 'on' : ''}`} onClick={() => setStampFilled(!stampFilled)} title="Motif rempli : ses formes prennent le dégradé du guide">
                    <Icon name="stamp-fill" />
                  </button>
                  <button className={`btn small ${spill ? 'on' : ''}`} onClick={toggleSpill} title={spill ? 'Déborder : l’encre sort de la forme et repousse son contour, comme le modelage (« Annuler le modelage » le rend). Toucher pour rester dans la forme' : 'Dans la forme : l’encre reste dans la découpe. Toucher pour la laisser déborder et repousser le contour'}>
                      <Icon name="spill" />
                    </button>
                  {stampSow && (
                    <>
                      <Knob label="Densité" value={sowDensity} onChange={(v) => setSowDensity(Math.round(v * 100) / 100)} />
                      <Knob label="Écart" value={sowSpread} onChange={(v) => setSowSpread(Math.round(v * 100) / 100)} />
                    </>
                  )}
                </>
              )}
              {tool === 'cut' && consumeOn && (
                <>
                  <button className={`btn small ${consumeGuard ? '' : 'on'}`} onClick={() => setConsumeGuard(false)} title="Consumer : appuie sur ce qu'il faut retirer, plus longtemps pour aller plus loin">
                    <Icon name="consume" />
                  </button>
                  <button className={`btn small ${consumeGuard ? 'on' : ''}`} onClick={() => setConsumeGuard(true)} title="Protéger : trace sur ce qu'il faut garder, ou touche un objet pour qu'il soit reconnu (modèle de 30 Mo chargé au premier usage)">
                    <Icon name="guard" />
                  </button>
                  <button className="btn small" disabled={!consume.current?.history.length} onClick={consumeUndo} title="Revenir avant la dernière pression">
                    <Icon name="undo" />
                  </button>
                  <button className="btn small" disabled={!consume.current} onClick={consumeReset} title="Tout reprendre : rien n'est consumé ni protégé">
                    <Icon name="paint-reset" />
                  </button>
                  <Knob label="Vitesse" value={(consumeSpeed - 0.25) / 1.75} onChange={(v) => setConsumeSpeed(Math.round((0.25 + v * 1.75) * 20) / 20)} />
                  <Knob label="Résistance" value={consumeEdges} onChange={(v) => setConsumeEdges(Math.round(v * 20) / 20)} />
                  <Knob label="Lissage" value={consumeSmooth} onChange={(v) => setConsumeSmooth(Math.round(v * 20) / 20)} />
                  <button className="btn small on" disabled={!consume.current} onClick={consumeApply} title="Valider : ce qui a brûlé quitte l'image (Annuler, en haut, le rend)">
                    <Icon name="apply" />
                  </button>
                </>
              )}
              {tool === 'cut' && !consumeOn && (
                <>
                  <button className={`btn small ${magnet ? 'on' : ''}`} onClick={() => setMagnet(!magnet)} title="Lignes magnétiques : les ciseaux suivent les contours détectés, et le contour des personnes">
                    <Icon name="magnet" />
                  </button>
                  {magnet && (
                    <>
                      <button className={`btn small mode-btn ${modePick ? 'on' : ''}`} onClick={() => setModePick(!modePick)} title={`Mode de détection : ${EDGE_MODES.find((x) => x[0] === edgeMode)![1]}`}>
                        <Icon name={`edge-${edgeMode}`} />
                      </button>
                      {modePick && (
                        <div className="mode-pop">
                          <div className="b-title">Détection</div>
                          {EDGE_MODES.map(([m, t, hint]) => (
                            <button
                              key={m}
                              className={`row ${edgeMode === m ? 'on' : ''}`}
                              onClick={() => {
                                setEdgeMode(m);
                                setModePick(false);
                              }}
                            >
                              <Icon name={`edge-${m}`} />
                              <span>{t}</span>
                              <small>{hint}</small>
                            </button>
                          ))}
                        </div>
                      )}
                      <Knob label="Seuil" value={(edgeThreshold - 0.05) / 0.9} onChange={(v) => setEdgeThreshold(Math.round((0.05 + v * 0.9) * 50) / 50)} />
                      <Knob label="Lissage" value={edgeSmooth} onChange={(v) => setEdgeSmooth(Math.round(v * 20) / 20)} />
                    </>
                  )}
                </>
              )}
            </div>
          </aside>
          {(tool === 'paint' || tool === 'stamp' || tool === 'mold' || (tool === 'cut' && consumeOn)) && (
            <div className="wheel-dock" style={bandH ? { bottom: bandH + 12 } : undefined}>
              {/* une seule roue d'un outil à l'autre (même clé) : elle glisse d'un réglage à l'autre au lieu de se redessiner */}
              {[
                tool === 'paint' && (
                  <BrushWheel
                    key="wheel"
                    side={lefty ? 'right' : 'left'}
                    tips={legendsOn}
                    hideAfter={wheelHide}
                    size={(size - 0.01) / 0.14}
                    sizeText={`${Math.round(size * 100)}`}
                    onSize={(v) => setSize(0.01 + v * 0.14)}
                    intensity={opacity}
                    onIntensity={(v) => setOpacity(Math.max(0.05, v))}
                    onSizing={(on) => setSizing(on ? 'on' : 'after')}
                    {...(tipOn(brushKind) ? { tip: brushTip, ...(brushTip !== 'round' && brushTip !== 'ears' ? { rotation: brushRot, onRotation: setBrushRot } : {}) } : {})}
                    {...(leanOn(brushKind) ? { tilt: brushTilt, onTilt: (x: number, y: number) => setBrushTilt([x, y]) } : {})}
                    pick={tipOn(brushKind) ? tipPick(brushTip, setBrushTip, BRUSH_TIPS) : { face: <Icon name="tip-round" />, title: 'Pointe ronde (seule possible pour ce pinceau)' }}
                    {...(elDef.base === 'fire'
                      ? {
                          dry: {
                            face: <Icon name="snuffer" />,
                            wet: sel?.strokes.some((x) => x.flame !== undefined && !x.out) ? 1 : 0,
                            press: true,
                            title: sel?.strokes.some((x) => x.flame !== undefined && !x.out)
                              ? `Éteindre : le feu brûle encore sur « ${sel.name} ». Toucher pour l’éteindre, il ne restera que le brûlé`
                              : 'Aucun feu ne brûle sur cet objet',
                            onDry: () => {
                              if (!sel) return;
                              update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === sel.id ? { ...l, strokes: l.strokes.map((x) => ((x.flame !== undefined || x.over) && !x.out ? { ...x, out: true } : x)) } : l)) }));
                              setToast('Feu éteint : il ne reste que le brûlé, un nouveau feu n’y reprend pas');
                              setToastUndo(true);
                            },
                          },
                        }
                      : wetKind
                      ? {
                          dry: {
                            face: <Icon name="propeller" />,
                            wet: wetness,
                            title:
                              wetness > 0
                                ? `Sécher : ${wetKind === 'aquarelle' ? 'le papier est encore mouillé, les traits s’y mêlent' : wetKind === 'acrylic' ? 'la pâte est fraîche, les traits la tirent et s’y mélangent' : wetKind === 'water' ? 'l’eau est encore là, les gouttes des traits se rejoignent' : 'la peinture est fraîche, chargée elle coule'}. Toucher pour figer la passe`
                                : 'Sec : le prochain trait commence une nouvelle passe fraîche',
                            onDry: () => {
                              dryPass();
                              setToast('Passe séchée : les traits suivants se posent par-dessus');
                            },
                          },
                        }
                      : {})}
                  />
                ),
                tool === 'cut' && consumeOn && (
                  <BrushWheel
                    key="wheel"
                    side={lefty ? 'right' : 'left'}
                    tips={legendsOn}
                    hideAfter={wheelHide}
                    size={(consumeSize - 0.003) / 0.097}
                    sizeText={`${Math.round(consumeSize * 1000) / 10}`}
                    onSize={(v) => setConsumeSize(Math.round((0.003 + v * 0.097) * 1000) / 1000)}
                    intensity={(consumeSpeed - 0.25) / 1.75}
                    onIntensity={(v) => setConsumeSpeed(Math.round((0.25 + v * 1.75) * 20) / 20)}
                    tip={consumeTip}
                    pick={tipPick(consumeTip, setConsumeTip)}
                    {...(consumeTip !== 'round' ? { rotation: consumeRot, onRotation: setConsumeRot } : {})}
                  />
                ),
                tool === 'stamp' && (
                  <BrushWheel
                    key="wheel"
                    side={lefty ? 'right' : 'left'}
                    tips={legendsOn}
                    hideAfter={wheelHide}
                    size={(stampSize - 0.02) / 0.28}
                    sizeText={`${Math.round(stampSize * 100)}`}
                    onSize={(v) => setStampSize(0.02 + v * 0.28)}
                    intensity={1 - dilution}
                    onIntensity={(v) => setDilution(Math.round((1 - v) * 100) / 100)}
                    rotation={stampRot}
                    onRotation={setStampRot}
                    onSizing={(on) => setSizing(on ? 'on' : 'after')}
                    {...(stampSow
                      ? {
                          tilt: sowPad,
                          onTilt: (x: number, y: number) => {
                            setSowPad([x, y]);
                            setSowPersp(Math.min(1, Math.round(Math.hypot(x, y) * 100) / 100));
                          },
                        }
                      : { tilt: stampTilt, onTilt: (x: number, y: number) => setStampTilt([x, y]) })}
                    pick={{
                      face: <span className="bw-stamp-face" dangerouslySetInnerHTML={{ __html: stampSvg(stampOf(stampId), 'currentColor', { filled: stampFilled }) }} />,
                      title: `Tampon : ${stampOf(stampId).name}`,
                      // les tampons défilent dans l'éventail, comme les autres choix de la roue
                      options: allStamps().map((x) => ({
                        key: x.id,
                        group: x.group,
                        icon: <span className="fan-stamp" dangerouslySetInnerHTML={{ __html: stampLook(x) }} />,
                        label: x.name,
                        on: stampId === x.id,
                      })),
                      onOption: setStampId,
                    }}
                    stamp={`data:image/svg+xml,${encodeURIComponent(stampLook(stampOf(stampId)))}`}
                  />
                ),
                tool === 'mold' &&
                  (swash.mode === 'orn' ? (
                    <BrushWheel
                      key="wheel"
                      side={lefty ? 'right' : 'left'}
                      tips={legendsOn}
                      hideAfter={wheelHide}
                      size={((swash.w ?? (sel?.text ? swashWidth(sel.text.weight) * 0.8 : 0.08)) - 0.01) / 0.29}
                      sizeText={`${Math.round((swash.w ?? (sel?.text ? swashWidth(sel.text.weight) * 0.8 : 0.08)) * 100)}`}
                      onSize={(v) => setSwash({ ...swash, w: 0.01 + v * 0.29 })}
                      tip={moldTip(swash).tip}
                      pick={tipPick(moldTip(swash).tip, (tip) => setSwash(withMoldTip(swash, { tip })))}
                      {...(moldTip(swash).tip !== 'round' ? { rotation: moldTip(swash).rot, onRotation: (rot: number) => setSwash(withMoldTip(swash, { rot })) } : {})}
                      onSizing={(on) => setSizing(on ? 'on' : 'after')}
                    />
                  ) : (
                    <BrushWheel
                      key="wheel"
                      side={lefty ? 'right' : 'left'}
                      tips={legendsOn}
                      hideAfter={wheelHide}
                      size={(swash.r - 0.06) / 0.94}
                      sizeText={`${Math.round(swash.r * 100)}`}
                      onSize={(v) => setSwash({ ...swash, r: 0.06 + v * 0.94 })}
                      onSizing={(on) => setSizing(on ? 'on' : 'after')}
                      intensity={swash.k ?? 1}
                      onIntensity={(v) => setSwash({ ...swash, k: Math.max(0.05, v) })}
                      tip={moldTip(swash).tip}
                      pick={tipPick(moldTip(swash).tip, (tip) => setSwash(withMoldTip(swash, { tip })))}
                      {...(moldTip(swash).tip !== 'round' ? { rotation: moldTip(swash).rot, onRotation: (rot: number) => setSwash(withMoldTip(swash, { rot })) } : {})}
                    />
                  )),
              ]}
            </div>
          )}

          {campaignDialog && me?.team && (
            <CampaignDialog
              campaigns={campaigns}
              current={campaign}
              counts={campaignCounts}
              operations={operations}
              canEdit={canEditTeam}
              onClose={() => setCampaignDialog(false)}
              onPick={(id) => {
                setCampaign(id);
                setCampaignDialog(false);
              }}
              onSheet={(id) => {
                setCampaignDialog(false);
                openPlan(id);
              }}
              create={async (c: CampaignInput) => {
                // le plan de publication part de l'occasion et de la date
                const plan = draftFromOperation(allOperations.find((o) => o.id === c.operation), c.date, activity);
                const x = await createCampaign(plan.plan.length ? { ...c, plan: plan.plan, ...(plan.texts.length ? { texts: plan.texts } : {}) } : c);
                setCampaigns((l) => [x, ...l]);
                setCampaign(x.id);
              }}
              update={async (id, c) => {
                const x = await updateCampaign(id, c);
                setCampaigns((l) => l.map((y) => (y.id === id ? x : y)));
              }}
            />
          )}
          {feedOpen && me?.team && (
            <FeedDialog
              events={online && me?.team ? campaignFeed : null}
              seen={feedSeen}
              me={(me.email ?? 'groupe').toLowerCase()}
              campaigns={campaigns}
              activity={activity}
              onClose={closeFeed}
              onCampaign={(id) => {
                closeFeed();
                openPlan(id);
              }}
              onEvent={(e) => {
                closeFeed();
                if (e.type === 'campaign' && e.campaign) return openPlan(e.campaign);
                const m = projects.find((x) => x.id === e.atelier);
                if (!m) return;
                void openProject(m).then(() => {
                  if (e.type !== 'composition' && e.type !== 'vote') setMsgDialog(true);
                });
              }}
            />
          )}
          {newDialog && (
            <NewCompositionDialog
              campaign={followed}
              campaignOp={campaignOp}
              operations={allOperations}
              templates={followedTemplates}
              others={projects.filter((m) => m.campaign !== campaign)}
              campaigns={campaigns}
              targetsLabel={(op) => op.targets.map((t) => targetLabel(t, activity)).join(', ')}
              onClose={() => setNewDialog(false)}
              onBlank={() => {
                setNewDialog(false);
                setBubble(null);
                void newProject('Sans titre', false);
              }}
              onOperation={(op) => {
                setNewDialog(false);
                setBubble(null);
                void newProject(op.name, false, op);
              }}
              onCopy={(m) => {
                setNewDialog(false);
                const mine = followedTemplates.includes(m) ? `${m.title} · ${(me?.name ?? me?.email ?? '').split(' ')[0]}` : m.title;
                void fromComposition(m, mine);
              }}
            />
          )}
          {newPub && (
            <NewPublicationDialog
              targets={doc.targets?.length ? doc.targets : [currentPub]}
              previews={previews}
              meta={curMeta}
              active={pubIndex(doc)}
              campaign={curCampaign ?? followed}
              templates={followedTemplates}
              activity={activity}
              onAdd={(t, from) => void addPublication(t, from)}
              onClose={() => setNewPub(false)}
            />
          )}
          {msgDialog && project && me?.team && (
            <MessagesDialog
              atelier={project.id}
              title={project.title}
              me={(me.email ?? 'groupe').toLowerCase()}
              owner={me.team.role === 'owner'}
              targets={doc.targets ?? []}
              active={doc.target ?? 0}
              activity={activity}
              review={curMeta?.review}
              canPropose={me.team.role !== 'viewer' && (curStage === 'draft' || curStage === 'changes')}
              canReview={me.team.role === 'owner' && curStage === 'proposed'}
              status={<StageTrack meta={curMeta} campaign={curCampaign} />}
              publish={
                curStage === 'approved' || curStage === 'scheduled' || curStage === 'published'
                  ? {
                      label: curStage === 'approved' ? 'Programmer les publications' : 'Voir la publication',
                      primary: curStage === 'approved',
                      onClick: () => {
                        setMsgDialog(false);
                        setExportFormats([doc.formatId]);
                        setExportTargets((doc.targets ?? []).map((_, i) => i));
                        setBubble('export');
                      },
                    }
                  : undefined
              }
              onStep={sendReview}
              onShowTarget={showTarget}
              onCount={(n) => setProjects((l) => l.map((x) => (x.id === project.id ? { ...x, messages: n } : x)))}
              onClose={() => setMsgDialog(false)}
            />
          )}
          {bubble === 'composition' && online && (
            <CompositionMenu
              meta={project ? projects.find((x) => x.id === project.id) : undefined}
              current={project ?? undefined}
              targets={compPubs()}
              previews={previews}
              active={doc.target ?? 0}
              campaign={followed}
              campaigns={me?.team ? campaigns : []}
              projects={projects}
              activity={activity}
              events={me?.team ? campaignFeed : null}
              me={me?.email ?? 'groupe'}
              canEdit={!me?.team || canEditTeam}
              isAdmin={!!me?.admin || me?.team?.role === 'owner'}
              canVote={!!me?.team}
              onTitle={(t) => project && setProject({ ...project, title: t })}
              onShow={showTarget}
              onAdd={() => setNewPub(true)}
              onSettings={() => setBubble('format')}
              onRemove={removePublication}
              onCampaign={() => openSpace(projects.find((x) => x.id === project?.id)?.campaign ?? campaign)}
              onSaveNew={() => void newProject('Sans titre', true)}
              onVote={voteFor}
              onTemplate={templateFor}
            />
          )}
          {(bubble === 'projects' || (bubble === 'composition' && !online)) && (online ? null : (
            <div className="bubble projects-bubble">
              <p className="fx-hint">{online === null ? 'Connexion au serveur…' : 'Hors ligne : la page reste dans ce navigateur. Sur designer.flowtherapymusic.com, elle s’enregistre pour tout le groupe.'}</p>
            </div>
          ))}

          {bubble === 'export' && (
            <div className="bubble export-bubble">
              <div className="b-title">Publier</div>
              <div className="b-sub">{doc.targets?.length ? 'Rendus' : 'Formats'}</div>
              {doc.targets?.map((t, i) => {
                const on = exportTargets.includes(i);
                const x = formatOf(t.format);
                const sz = exportSize(x, t.width);
                return (
                  <button key={i} className={`row ${on ? 'on' : ''}`} onClick={() => setExportTargets(on ? exportTargets.filter((y) => y !== i) : [...exportTargets, i])}>
                    <MediaIcon ch={channels.find((c) => c.id === t.channel)} />
                    <span>{targetLabel(t, activity)}</span>
                    <small className="tg-pal">
                      {sz.w} × {sz.h} px
                      {exportKind === 'mp4' ? (motionOf(t.channel) && x.unit !== 'mm' ? ` · vidéo ${motionOf(t.channel)} s` : ' · pas de vidéo') : ''} <VariantBar pal={paletteFor(t, activity)} />
                    </small>
                  </button>
                );
              })}
              {!doc.targets?.length && FORMATS.map((x) => {
                const on = exportFormats.includes(x.id);
                const sz = exportSize(x);
                return (
                  <button key={x.id} className={`row ${on ? 'on' : ''}`} onClick={() => setExportFormats(on ? exportFormats.filter((y) => y !== x.id) : [...exportFormats, x.id])}>
                    <FormatGlyph w={x.width} h={x.height} big />
                    <span>{x.title}</span>
                    <small>
                      {sz.w} × {sz.h} px{x.id === doc.formatId ? ' · en cours' : ''}
                    </small>
                  </button>
                );
              })}
              <div className="pub-caption">
                <div className="b-sub">Texte d’accompagnement</div>
                {pubCampaign && filledCaption(pubCampaign, activity?.name) && doc.caption !== filledCaption(pubCampaign, activity?.name) && (
                  <button className="ab-link pub-from-campaign" onClick={() => setDoc((d) => ({ ...d, caption: filledCaption(pubCampaign, activity?.name) }))} title="Le texte, le lien et les mots-dièse rédigés dans la campagne, champs remplis">
                    {doc.caption ? 'Remplacer par le texte de la campagne' : 'Partir du texte de la campagne'}
                  </button>
                )}
                <CaptionTools area={captionArea} value={doc.caption ?? ''} onChange={(v) => setDoc((d) => ({ ...d, caption: v || undefined }))} />
                <textarea
                  ref={captionArea}
                  className="pf-input"
                  rows={4}
                  value={doc.caption ?? ''}
                  placeholder="Ce qui accompagne le post : l’annonce, la date, le lien de billetterie…"
                  onChange={(e) => setDoc((d) => ({ ...d, caption: e.target.value || undefined }))}
                />
                {pubMentions.length > 0 && (
                  <div className="pub-mentions">
                    {pubMentions.map((m) => (
                      <button key={`${m.name}/${m.text}`} className={`pub-mention ${m.channel ? 'on' : ''}`} title={m.text} onClick={() => setDoc((d) => ({ ...d, caption: `${(d.caption ?? '').trimEnd()}${d.caption ? '\n' : ''}${m.text}` }))}>
                        + {m.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="pub-cap-acts">
                  <small>{(doc.caption ?? '').length} caractères</small>
                  <button className="ab-link" disabled={!doc.caption} onClick={() => void navigator.clipboard?.writeText(doc.caption ?? '').then(() => setToast('Texte copié'), () => setToast('Copie impossible'))}>
                    Copier le texte
                  </button>
                </div>
              </div>
              <div className="pub-dl">
                <div className="seg">
                  {(animated ? (['png', 'pdf', 'mp4', 'gif'] as const) : (['png', 'pdf'] as const)).map((k) => (
                    <button
                      key={k}
                      className={exportKind === k ? 'on' : ''}
                      disabled={k === 'mp4' && !canMp4()}
                      title={k === 'mp4' ? 'Vidéo à la durée prévue pour chaque média (Configuration globale), la page animée en boucle' : k === 'gif' ? 'Sticker animé à fond transparent : une boucle de la page, 512 px' : undefined}
                      onClick={() => setExportKind(k)}
                    >
                      {k.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button className="btn-primary" disabled={exporting || (doc.targets?.length ? !exportTargets.length : !exportFormats.length)} onClick={() => void runExport()}>
                  {exporting ? 'Téléchargement…' : 'Télécharger'}
                </button>
              </div>
              {pubPlan.length > 0 && (
                <div className="pub-plan">
                  <div className="b-sub">Dans le plan de « {pubCampaign!.name} »</div>
                  {pubPlan.map((it) => (
                    <div key={it.id} className="pub-plan-row">
                      <span>
                        {targetLabel(it, activity)}
                        {it.label ? ` · ${it.label}` : ''}
                        {it.date ? ` · ${new Date(`${it.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : ''}
                        {planText(pubCampaign, it)?.text.trim() ? (
                          <small className="fx-hint" title="Texte déposé sur cette étape dans le plan de la campagne : il part à la place du texte ci-dessus">
                            {' '}
                            · texte « {planText(pubCampaign, it)!.name} »
                          </small>
                        ) : null}
                      </span>
                      {pubPz.data?.enabled && !it.published && !it.postiz && it.composition && it.composition !== project?.id ? (
                        <small className="fx-hint pz-note" title="Ouvre la composition prévue pour la programmer">
                          prévue pour une autre composition
                        </small>
                      ) : pubPz.data?.enabled && pubPz.data.providers[it.channel ?? ''] && (it.postiz || pubPz.data.accounts.some((a) => a.channel === it.channel)) ? (
                        <PostizPlanActions
                          campaign={pubCampaign!.id}
                          item={it}
                          accounts={pubPz.data.accounts.filter((a) => a.channel === it.channel && !a.disabled)}
                          owner={me?.team?.role === 'owner'}
                          caption={(at) => (planText(pubCampaign, it)?.text.trim() ? planCaption(pubCampaign, { ...it, date: at }, undefined, activity?.name) : fillFields(doc.caption ?? '', campaignFields(pubCampaign!, activity?.name, at)))}
                          composition={project?.id}
                          render={() => renderPlanItem(it)}
                          onCampaign={(x) => setCampaigns((l) => l.map((y) => (y.id === x.id ? x : y)))}
                          toast={setToast}
                        />
                      ) : it.published ? (
                        <small className="pub-done">publiée</small>
                      ) : (
                        canEditTeam && (
                          <button className="ab-link" onClick={() => void markPublished(it.id)}>
                            Marquer publiée
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
              {pubPz.err && <p className="pf-note err">Publication programmée indisponible : {pubPz.err}</p>}
              {!pubPz.data && !pubPz.err && online && me?.team && <p className="fx-hint pz-note">Comptes de diffusion : lecture…</p>}
              {pubPz.data && !pubPz.data.enabled && me?.admin && <p className="fx-hint pz-note">Postiz n’est pas configuré (Configuration globale › Publication).</p>}
              {pubPz.data?.enabled && !pubPlan.length && (
                <p className="fx-hint pz-note">
                  {pubCampaign
                    ? 'Pour programmer cette publication, ajoute-la au plan de la campagne (le réseau et le format cochés ci-dessus).'
                    : 'Pour programmer une publication, range la composition dans une campagne et ajoute-la à son plan.'}
                </p>
              )}
              {pubPz.data?.enabled && pubPlan.length > 0 && !pubPz.data.accounts.length && <p className="fx-hint pz-note">Relie d’abord un compte du réseau dans la fiche de l’activité › Médias.</p>}
            </div>
          )}

          {bubble === 'activity' && (
            <ActivityMenu
              me={me}
              online={online}
              fiche={activityFiche}
              onSaved={() => {
                void fetchMe().then(setMe, () => {});
                loadActivity();
              }}
            />
          )}
          {(bubble === 'doc-reset' || bubble === 'doc-copy') && (
            <div className="bubble doc-ask" role="dialog">
              {bubble === 'doc-reset' ? (
                <>
                  <p>
                    Réinitialiser tout le document ? {doc.targets && doc.targets.length > 1 ? `Les ${doc.targets.length} publications repartent` : 'La page repart'} d’une page vierge ; formats, marges et palette restent. « Annuler » le rétablit.
                  </p>
                  <button className="row danger" {...shiftTap('reset', () => resetDocument())}>
                    <Icon name="doc-reset" /> Réinitialiser le document
                  </button>
                </>
              ) : (
                <>
                  <p>Copier toute la composition{project ? ` « ${project.title} »` : ''}, avec ses publications, dans sa campagne ?</p>
                  <button className="row primary" {...shiftTap('copy', () => void copyDocument())}>
                    <Icon name="doc-copy" /> Créer la copie
                  </button>
                </>
              )}
            </div>
          )}
          {bubble === 'user' && (
            <UserMenu
              me={me}
              onPrefs={() => setBubble('prefs')}
              onCatalog={() => setBubble('catalog')}
              stats={statsOn}
              onStats={() => {
                setStatsOn(!statsOn);
                setStatsPref(!statsOn);
                setBubble(null);
              }}
            />
          )}
          {statsOn && me?.admin && (
            <RenderStats
              onClose={() => {
                setStatsOn(false);
                setStatsPref(false);
              }}
            />
          )}
          {bubble === 'catalog' && me?.admin && online && <CatalogPanel onClose={() => setBubble(null)} onSaved={(c) => (setCatalog(c), setCatalogTick((n) => n + 1))} onElements={setElStore} guide={doc.guides[guide]} />}
          {bubble === 'prefs' && (
            <PrefsPanel
              online={online}
              tips={tips}
              setTips={setTips}
              simple={simple}
              setSimple={setSimple}
              penRoll={penRoll}
              setPenRoll={setPenRoll}
              penTilt={penTilt}
              setPenTilt={setPenTilt}
              gesturePause={gesturePause}
              setGesturePause={setGesturePause}
              fingerMode={fingerMode}
              setFingerMode={setFingerMode}
              fingerAuto={!penSeen && !finePointer}
              penSeen={penSeen}
              theme={theme}
              setTheme={setTheme}
              lefty={lefty}
              setLefty={setLefty}
              wheelHide={wheelHide}
              setWheelHide={setWheelHide}
              guides={guidesOn}
              setGuides={setGuidesOn}
              markColors={markColors}
              setMarkColors={changeMarkColors}
              points={defaultPoints}
              setPoints={setDefaultPoints}
              reperes={reperes}
              setReperes={setReperes}
              onClose={() => setBubble(null)}
            />
          )}
          {bubble === 'format' && (
            <div className="bubble format-bubble pubs-bubble">
              <div className="b-title pub-title">
                {/* même pictogramme que le bouton de la barre : le format, le réseau en pastille */}
                <span className="pub-ico">
                  <FormatGlyph w={f.width} h={f.height} big />
                  {currentPub.channel && (
                    <span className="pubs-media">
                      <MediaIcon ch={channels.find((c) => c.id === currentPub.channel)} size={14} />
                    </span>
                  )}
                </span>
                {/* le titre de la publication se change sur place */}
                <input
                  className="pub-name"
                  value={currentPub.name ?? ''}
                  placeholder={defaultLabel(currentPub, activity)}
                  onChange={(e) => renamePublication(e.target.value)}
                  aria-label="Titre de la publication"
                  title="Titre de la publication : toucher pour le changer"
                />
                <button
                  className="btn small pub-eye"
                  onClick={(e) => {
                    const input = (e.currentTarget.parentElement as HTMLElement).querySelector<HTMLInputElement>('.pub-name');
                    input?.focus();
                    input?.select();
                  }}
                  title="Renommer la publication"
                  aria-label="Renommer la publication"
                >
                  <Icon name="pen" />
                </button>
                {/* repères affichés en permanence, ou seulement en déplaçant */}
                <button
                  className={`btn small pub-eye ${guidesOn.on ? 'on' : ''}`}
                  onClick={() => setGuidesOn({ ...guidesOn, on: !guidesOn.on })}
                  aria-pressed={guidesOn.on}
                  title={guidesOn.on ? 'Repères affichés en permanence : toucher pour ne les voir qu’en déplaçant' : 'Repères visibles seulement en déplaçant : toucher pour les afficher en permanence'}
                >
                  <Icon name={guidesOn.on ? 'eye' : 'eyeoff'} />
                </button>
              </div>
              <PublicationsPanel
                current={currentPub}
                activity={activity}
                onApply={applyPublication}
                layout={{
                  all: gabarits,
                  current: layoutG?.id,
                  onPick: (id) => {
                    const g = gabarits.find((x) => x.id === id);
                    if (g) applyLayout(g, undefined);
                    else clearLayout();
                  },
                }}
                guides={
                  <div className="pub-guides">
                    <button className="ab-link" onClick={() => setBubble('prefs')} title="Repères (½ ⅓, φ, ✕), densité et points d'accroche : un réglage global, le même pour tous les documents, dans les Préférences">
                      Repères et points d’accroche : Préférences
                    </button>
                  </div>
                }
              />
              <button
                className="row danger"
                onClick={() => {
                  update(() => ({ ...blankDoc(), formatId: doc.formatId, frame: reperes.frame, guides: doc.guides }));
                  forgetPaint();
                  setSelected(null);
                }}
              >
                Repartir d'une page vierge
              </button>
            </div>
          )}

          {(bubble === 'add' || libPeek) && (
            <AddDialog
              tab={addTab}
              onTab={setAddTab}
              reload={libReload}
              dragging={libDrag}
              band={isEdit(tool) && sel ? bandH : 0}
              peek={libPeek && bubble !== 'add'}
              onImportFiles={(files) => importFiles(files)}
              onImportLink={importLink}
              onInsert={(e, at) => void insertBlock(e, at)}
              onDragState={setLibDrag}
              onToast={(m) => {
                setToast(m);
                setToastUndo(false);
              }}
              texte={<RailScroll className="forms-scroll">
                  <div className="text-presets">
                    {TEXT_PRESETS.filter((p) => fontAllowed(fontUses(), p.style.font, 'compositions')).map((p) => (
                      <button key={p.name} className="text-preset" onClick={() => void addText(p)} title={`Poser un texte « ${p.name} »`}>
                        <span
                          className={`tp-sample tp-${p.extra ?? 'plain'}`}
                          style={{ fontFamily: `${fontFamily(p.style.font)}, Inter, sans-serif`, fontWeight: p.style.weight, fontStyle: p.style.italic ? 'italic' : 'normal', letterSpacing: `${p.style.tracking ?? 0}em` }}
                        >
                          {p.sample}
                        </span>
                        <span className="tp-name">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </RailScroll>}
              photo={
                <LibraryShelf
                  shelf="photos"
                  onDragState={setLibDrag}
                  onInsert={(it, at) => {
                    setLibDrag(false);
                    setBubble(null);
                    void insertItem(it, at);
                  }}
                  onDragAt={(x, y) => heatImage(x, y)}
                  onDropAt={shelfDrop}
                />
              }
              modele={
                <>
                  <div className="add-grid lib-import">
                    <button
                      className="file"
                      title="Gabarits des 4 vues, planche de rotation et prompt, pour générer un personnage avec GPT"
                      onClick={() => {
                        void kitZip().then((b) => {
                          const a = document.createElement('a');
                          a.href = URL.createObjectURL(b);
                          a.download = 'kit-personnage.zip';
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                          setToast('Kit téléchargé : commence par prompts/00-lisez-moi.txt, puis importe le résultat ici');
                        });
                      }}
                    >
                      <Icon name="import" />
                      Kit pour générer un personnage
                    </button>
                  </div>
                  <LibraryShelf
                    shelf="illustrations"
                    onDragState={setLibDrag}
                    onInsert={(it, at) => {
                      setLibDrag(false);
                      setBubble(null);
                      void insertItem(it, at);
                    }}
                    onDragAt={(x, y) => heatImage(x, y)}
                    onDropAt={shelfDrop}
                  />
                </>
              }
              extra={[
                {
                  title: 'Logos',
                  body: (
                    <LibraryShelf
                      shelf="logos"
                      onDragState={setLibDrag}
                      onInsert={(it, at) => {
                        setLibDrag(false);
                        setBubble(null);
                        void insertItem(it, at);
                      }}
                      onDragAt={(x, y) => heatImage(x, y)}
                      onDropAt={shelfDrop}
                    />
                  ),
                },
                {
                  title: 'Formes',
                  body: (<RailScroll className="forms-scroll">
                  {SHAPE_FAMILIES.map(([fam, list]) => (
                    <div key={fam} className="forms-fam">
                      <div className="b-title">{fam}</div>
                      <div className="add-grid forms-grid">
                        {list.map(([sh, name]) => (
                          <button
                            key={sh}
                            onClick={() =>
                              SHAPE_GENERATORS[sh]
                                ? void addAnim(SHAPE_GENERATORS[sh])
                                : KITS[sh]
                                  ? addKit(kitFromSvg(KITS[sh].svg, name))
                                  : addLayer('shape', sh === 'polystar' ? { shape: 'star', name: 'Étoile' } : { shape: sh as ShapeKind, name })
                            }
                            title={
                              sh === 'polystar'
                                ? 'Polygone ou étoile : côtés et creux se règlent ensuite'
                                : SHAPE_GENERATORS[sh]
                                  ? `${name} : ${SHAPE_GENERATORS[sh].hint ?? 'se règle ensuite'}`
                                  : KITS[sh]
                                    ? `${name} : en pièces à colorer séparément`
                                    : name
                            }
                          >
                            {sh === 'polystar' ? <PolyStarGlyph /> : SHAPE_GENERATORS[sh] && !isSilhouette(sh) ? <AnimGlyph gen={SHAPE_GENERATORS[sh]} /> : <ShapeGlyph shape={sh as ShapeKind} />}
                            {name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="forms-fam">
                    <div className="b-title">Générées</div>
                    <div className="add-grid forms-grid">
                      {FORM_GENERATORS.map((g) => (
                        <button key={g.kind} onClick={() => void addAnim(g)} title={`${g.name} : ${g.hint ?? 'se règle ensuite'}`}>
                          <AnimGlyph gen={g} />
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="forms-fam">
                    <div className="b-title">Sous tout angle</div>
                    <div className="add-grid forms-grid">
                      {SOLID_GENERATORS.map((g) => (
                        <button key={g.kind} onClick={() => void addAnim(g)} title={`${g.name} : ${g.hint ?? 'se règle ensuite'}`}>
                          <AnimGlyph gen={g} />
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="forms-fam">
                    <div className="b-title">Animées</div>
                    <div className="add-grid forms-grid">
                      {GENERATORS.map((g) => (
                        <button key={g.kind} onClick={() => void addAnim(g)} title={`${g.name} : une forme qui bouge avec le temps, pour un sticker animé`}>
                          <AnimGlyph gen={g} />
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="forms-fam">
                    <div className="b-title">Vos dessins</div>
                    <div className="add-grid forms-grid kits-grid">
                      <label className="file" title="Un dessin SVG : chaque groupe devient une pièce nommée (data-volume, data-lift facultatifs)">
                        <Icon name="import" />
                        Importer un SVG
                        <input
                          type="file"
                          accept="image/svg+xml,.svg"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) void importKit(file);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="add-grid">
                    {!doc.layers.some((l) => l.kind === 'surface' && !l.front) && (
                      <button
                        onClick={() =>
                          update((d) => ({
                            ...d,
                            layers: [
                              { id: uid(), name: 'Surface de fond', kind: 'surface', anchor: { frame: 'repartition', point: 'h1/2 v1/2' }, dx: 0, dy: 0, w: 1, h: 1, guide: 0, height: 0, visible: true, strokes: [] },
                              ...d.layers,
                            ],
                          }))
                        }
                      >
                        <Icon name="layers" />
                        Surface de fond
                      </button>
                    )}
                  </div>
                </RailScroll>),
                },
              ]}
            />
          )}

          {bubble === 'palette' && (
            <PaletteBubble
              doc={doc}
              active={guide}
              declared={paletteFor(activeTarget, activity)}
              variant={palettesOf(activity).length > 0 ? <VariantPick current={currentPub} activity={activity} onApply={applyPublication} /> : undefined}
              onPick={setGuide}
              onEditing={setPalEditing}
              onGuides={(guides, commit = true) => {
                livePaint(!commit);
                (commit ? update : setDoc)((d) => ({ ...d, guides }));
              }}
              onDrag={(i, x, y) => {
                setDragGuide(i === null ? null : { i, x, y });
                if (i === null) {
                  heatLibrary(null);
                  setLibPeek(false);
                } else libHover(x, y, true);
              }}
              onDrop={(i, x, y) => {
                const aim = libAt(x, y);
                if (aim) {
                  setDragGuide(null);
                  const d = draftOfColor(i, doc, f);
                  if (d) void storeBlocks([d], aim.section);
                  return;
                }
                heatLibrary(null);
                setLibPeek(false);
                dropGuide(i, x, y);
              }}
              onDragAll={(x, y, end) => {
                if (!end) return libHover(x, y, true);
                const aim = x === null ? null : libAt(x, y);
                heatLibrary(null);
                if (!aim) return setLibPeek(false);
                const d = draftOfPalette(doc);
                if (d) void storeBlocks([d], aim.section);
              }}
              tabReq={palTabReq}
              wizardOn={wizard && isEdit(tool)}
              onWizard={
                sel
                  ? () => {
                      if (wizard && isEdit(tool)) return setWizard(false);
                      if (!isEdit(tool)) setTool(lastEdit.current);
                      setWizard(true);
                    }
                  : undefined
              }
              onLoadSet={(k, entries) => {
                const key = k === 'material' ? 'materials' : k === 'varnish' ? 'varnishes' : 'edges';
                const have = new Set(((doc[key] ?? []) as Array<{ name: string }>).map((e) => e.name));
                const added = entries.filter((e) => !have.has(e.name)).map((e) => ({ ...e, id: uid() }));
                if (!added.length) return setToast('Ces entrées sont déjà dans la palette du document');
                update((d) => ({ ...d, [key]: [...((d[key] ?? []) as unknown[]), ...added] }));
                setToast(`${added.length} ${added.length > 1 ? 'entrées ajoutées' : 'entrée ajoutée'} à la palette du document`);
              }}
              matter={(k, edit) =>
                k === 'edge' ? (
                  <EdgeRow
                    key={k}
                    edit={edit}
                    doc={doc}
                    sel={sel ?? undefined}
                    onDoc={(fn) => update(fn)}
                    onDocLive={(fn) => setDoc(fn)}
                    onToast={(m, u) => {
                      setToast(m);
                      setToastUndo(!!u);
                    }}
                    targetAt={layerAtScreen}
                    openReq={palOpenReq}
                    onOpened={palOpened}
                  />
                ) : (
                <MatterRow
                  key={k}
                  kind={k}
                  edit={edit}
                  doc={doc}
                  sel={sel ?? undefined}
                  onDoc={(fn) => update(fn)}
                  onDocLive={(fn) => setDoc(fn)}
                  onToast={(m, u) => {
                    setToast(m);
                    setToastUndo(!!u);
                  }}
                  targetAt={layerAtScreen}
                  openReq={palOpenReq}
                  onOpened={palOpened}
                />
                )
              }
            />
          )}

          {dragGuide && <span className="drag-dot" style={{ left: dragGuide.x, top: dragGuide.y, background: swatch(doc.guides[dragGuide.i]) }} />}

          {bubble === 'light' && <LampPanel doc={doc} f={f} preview={preview} onPreview={setPreview} onFull={() => { setBubble(null); setRendu(true); }} selected={sel?.id} onSelect={setSelected} onChange={(lamp) => setDoc((d) => ({ ...d, lamp }))} onScene={(scene) => setDoc((d) => ({ ...d, scene }))} onClose={() => setBubble(null)} />}

          {(tool === 'paint' || tool === 'stamp') && sel?.front && needsSupport && <div className="status">Le premier plan reçoit les éléments qui flottent : choisis Particules, Vivant, Étincelles ou Lumière</div>}
          {tool === 'edge' && (!sel || sel.kind === 'surface') && <div className="status">Sélectionne une photo ou une forme pour régler ses bords</div>}
          {tool === 'material' && !sel && <div className="status">Sélectionne une photo ou une forme pour choisir sa matière</div>}
          {(tool === 'transform' || tool === 'coat' || tool === 'filter') && !sel && <div className="status">Sélectionne une photo ou une forme pour la modifier</div>}
          {!sel && tool === 'cut' && magnet && !consumeOn && <div className="status">Sélectionne une image : ses contours guideront les ciseaux</div>}
          {!sel && tool === 'cut' && consumeOn && <div className="status">{consumeStatus(undefined)}</div>}
          {sel && !((tool === 'paint' || tool === 'stamp') && sel.front && needsSupport) && (
            <div className="status">
              {tool === 'paint' && !(sel.front && needsSupport) && `Peinture dans « ${sel.name} »`}
              {tool === 'stamp' && `Tampon « ${stampOf(stampId).name} » dans « ${sel.name} » : touche pour imprimer, ${stampSow ? 'glisse pour semer' : 'glisse pour essuyer'}`}
              {tool === 'cut' && consumeOn && consumeStatus(sel)}
              {tool === 'cut' &&
                !consumeOn &&
                `Trace un contour : le morceau ${blade === 'scalpel' ? 'reste en place, lié à la couche touchée' : 'se détache de la couche touchée'}${magnet ? `, aimanté sur les contours de « ${sel.name} »` : ''} ; autour d'une personne, il colle à sa silhouette`}
              {tool === 'filter' &&
                `« ${sel.name} » · ${sel.kind === 'photo' ? [lookOf(sel.look?.style)?.name ?? 'photo originale', fxOf(sel.look?.draw?.id)?.name].filter(Boolean).join(' + ') : 'les filtres sont réservés aux photos'}`}
              {(tool === 'transform' || tool === 'coat') &&
                `« ${sel.name} » · ${
                  (sel.fx ?? [])
                    .filter((x) => fxOf(x.id)?.group === (tool === 'coat' ? 'lumiere' : 'effet'))
                    .map((x) => fxOf(x.id)?.name)
                    .join(' + ') || (tool === 'coat' ? 'sans revêtement' : 'aucune transformation')
                }`}
              {tool === 'edge' &&
                sel.kind !== 'surface' &&
                `« ${sel.name} » · ${[sel.border && BORDER_TYPES.find((x) => x[0] === sel.border!.style)?.[1], sel.glow && GLOW_TYPES.find((x) => x[0] === sel.glow!.style)?.[1]].filter(Boolean).join(' + ') || 'sans bord'}`}
              {tool === 'material' && `« ${sel.name} » · ${fxOf(sel.material?.id)?.name ?? 'sans matière'}`}
              {tool === 'move' && `« ${sel.name} » · ${sel.kind === 'surface' ? 'suit le format' : sel.anchor.point}`}
            </div>
          )}
        </>
      )}

      {rendu && (
        <div className="rendu-bar">
          <button className="chip" onClick={makeSnapshot}>
            <Icon name="photo" /> Image finale
          </button>
          <button className="chip" onClick={() => setView3d({})} title="Voir les couches en relief, à leur hauteur">
            Vue 3D
          </button>
          <button className="chip" onClick={() => setRendu(false)}>
            Retour à l'atelier
          </button>
        </div>
      )}
      {view3d && <ParallaxView doc={doc} f={f} start={view3d.start} shift={shift} onClose={() => setView3d(false)} selected={selected} onSelect={setSelected} onLevel={setLevel} />}
      {snapshot && (
        <div className="snapshot" onClick={() => setSnapshot(null)}>
          <img src={snapshot} alt="Rendu final" />
          <p>Appui long sur l'image pour l'enregistrer · toucher pour fermer</p>
        </div>
      )}
      {/* pad Objet : toucher passe à l'objet suivant de la pile (premier plan, formes, fond), tourner le doigt le choisit */}
      {!rendu && !view3d && (
        <>
          <button
            className="corner-btn pad-objet"
            style={{ bottom: bandH + 14 + (animated && !friseShown ? 76 : 0) }}
            title={`Objet visé : ${sel ? sel.name : 'aucun'} (toucher : le suivant, tourner : choisir)`}
            aria-label="Choisir l'objet visé"
            {...pad.bind}
          >
            {padAt >= 0 ? <PadThumb e={stack[padAt]!} doc={doc} /> : sel ? <LayerThumb layer={sel} doc={doc} /> : <Icon name="layers" />}
          </button>
          {pad.open && <Barrel open={pad.open} n={stack.length} value={padAt} item={PAD_ITEM} className={`br-pad ${shift ? 'detail' : ''}`} render={(i) => <PadThumb e={stack[i]!} doc={doc} />} name={(i) => stack[i]?.name ?? 'Premier plan'} />}
        </>
      )}
      {/* l'onglet Animation des attributs a sa propre lecture : le bouton du coin s'efface */}
      {animated && !rendu && !friseShown && (
        <button
          className={`corner-btn anim-corner ${animMode ? 'on' : ''} ${animMode && animBarOut && !friseShown ? 'open' : ''} ${tool === 'paint' || tool === 'stamp' || tool === 'mold' ? 'over-wheel' : ''}`}
          style={{ bottom: bandH + 14 }}
          onClick={() => {
            // replié : la lecture démarre et la barre se déploie ; déployé : lecture / pause
            if (!animMode || !animBarOut) {
              setAnimMode(true);
              setAnimBarOut(true);
              setAnimPlay(true);
            } else setAnimPlay((p) => !p);
            setAnimPoke((n) => n + 1);
          }}
          title={animPlay && animMode ? 'Mettre les animations en pause' : 'Lire les animations'}
          aria-label={animPlay && animMode ? 'Pause' : 'Lecture'}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d={animPlay && animMode ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z'} fill="currentColor" />
          </svg>
        </button>
      )}
      {animated && !rendu && animMode && animBarOut && !friseShown && (
        <div
          className={`anim-bar ${bandH ? 'with-band' : ''} ${tool === 'paint' || tool === 'stamp' || tool === 'mold' ? 'over-wheel' : ''}`}
          style={{ bottom: bandH + 36 }}
          onPointerDown={() => setAnimPoke((n) => n + 1)}
        >
          {animTransport}
          {/* le déroulé : la position dans la vidéo, un repère au début de chaque période ; toucher pour s'y placer */}
          <div
            className="anim-track"
            onPointerDown={(e) =>
              scrub(e, total, (t) => {
                lookCache.current = null;
                setAnimT(t);
              })
            }
            title="Déroulé de la vidéo : toucher ou glisser pour s'y placer"
          >
            <span className="anim-fill" style={{ width: `${((animT % total) / total) * 100}%` }} />
            <span className="anim-knob" style={{ left: `${((animT % total) / total) * 100}%` }} />
            {Array.from({ length: timing.count }, (_, i) => (
              <span key={i} className="anim-tick" style={{ left: `${(i / timing.count) * 100}%` }} />
            ))}
          </div>
        </div>
      )}
      {gestMenu && (
        <div className="gest-menu" role="listbox" aria-label="Formes compatibles avec le tracé : glisser de côté sans relâcher pour choisir">
          <div className="gest-name">{gestMenu.picked ? (GESTURE_GENS.find((x) => x.kind === gestMenu.picked)?.name ?? '') : 'Aucune forme'}</div>
          <div className="gest-list">
            {[null, ...gestMenu.kinds].map((k) => {
              const gen = k ? GESTURE_GENS.find((x) => x.kind === k) : undefined;
              const name = gen?.name ?? 'Aucune';
              return (
                <button
                  key={k ?? '-'}
                  role="option"
                  aria-selected={gestMenu.picked === k}
                  aria-label={name}
                  title={name}
                  className={gestMenu.picked === k ? 'on' : ''}
                  ref={(el) => {
                    if (el && gestMenu.picked === k) el.scrollIntoView({ block: 'nearest', inline: 'center' });
                  }}
                  onClick={() => pickGesture(k)}
                >
                  {gen ? (
                    <AnimGlyph gen={gen} />
                  ) : (
                    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
                      <path d="M6.5 17.5 17.5 6.5" stroke="currentColor" strokeWidth="1.6" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {toast && (
        <div className={`toast ${toastUndo ? 'with-undo' : ''}`}>
          {toast}
          {toastUndo && (
            <button
              onClick={() => {
                setToastUndo(false);
                undo();
              }}
            >
              Rétablir
            </button>
          )}
        </div>
      )}
    </div>
    </FieldsCtx.Provider>
  );
}

/** Curseur vertical du bord gauche, à la façon de Procreate. */
/**
 * Cadran de rotation : on tourne le doigt autour du centre ; l'angle s'aimante tous les 15°,
 * un double toucher le remet à 0°.
 */
function Dial({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const set = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) + Math.PI / 2;
    if (a > Math.PI) a -= 2 * Math.PI;
    const deg = (a * 180) / Math.PI;
    const snap = Math.round(deg / 15) * 15;
    onChange(Math.abs(deg - snap) < 4 ? ((snap === -180 ? 180 : snap) * Math.PI) / 180 : a);
  };
  const deg = Math.round((value * 180) / Math.PI);
  return (
    <div
      ref={ref}
      className="rot-dial"
      title={`${label} : ${deg}° (double toucher : 0°)`}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        const now = performance.now();
        if (now - last.current < 320) {
          onChange(0);
          last.current = 0;
          return;
        }
        last.current = now;
        set(e);
      }}
      onPointerMove={(e) => e.buttons && set(e)}
    >
      <div className="rot-dial-hand" style={{ transform: `rotate(${value}rad)` }} />
      <span className="rot-dial-val">{deg}°</span>
    </div>
  );
}

/** Hauteur à côté du cadre de l'objet : un trait fin entre deux bornes, un repère au niveau 0, un curseur rond. */
function LevelRail({ len, value, onChange, onStart }: { len: number; value: number; onChange: (v: number) => void; onStart: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const set = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    // les bornes sont à 8 px des bouts : le curseur s'y arrête
    let v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 8) / (r.height - 16)));
    if (Math.abs(v - 0.5) < 0.035) v = 0.5;
    onChange(v);
  };
  const lv = Math.round((value * 2 - 1) * 100) / 100;
  return (
    <div
      ref={ref}
      className={`level-rail ${on ? 'on' : ''}`}
      style={{ height: len }}
      role="slider"
      aria-label="Hauteur"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={lv}
      title="Hauteur : au-dessus de 0 l'objet se soulève, en dessous il se creuse"
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        setOn(true);
        onStart();
        set(e);
      }}
      onPointerMove={(e) => e.buttons && set(e)}
      onPointerUp={() => setOn(false)}
      onPointerCancel={() => setOn(false)}
    >
      <i className="lr-line" />
      <svg className="lr-cap lr-top" viewBox="0 0 16 10" aria-hidden><path d="M8 1.5 14.5 8.5h-13z" /></svg>
      <svg className="lr-cap lr-bottom" viewBox="0 0 16 10" aria-hidden><path d="M8 8.5 14.5 1.5h-13z" /></svg>
      <i className="lr-zero" />
      <i className="lr-span" style={{ top: `calc(8px + ${(1 - Math.max(value, 0.5)) * 100}% * (${len} - 16) / ${len})`, height: `calc(${Math.abs(value - 0.5) * 100}% * (${len} - 16) / ${len})` }} />
      <i className="lr-knob" style={{ top: `calc(8px + ${(1 - value) * 100}% * (${len} - 16) / ${len})` }}>
        {on && <b className="lr-val">{lv > 0 ? `+${lv}` : lv}</b>}
      </i>
    </div>
  );
}

function VSlider({ label, value, onChange, center, onActive }: { label: string; value: number; onChange: (v: number) => void; center?: boolean; onActive?: (on: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const set = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    // curseur à deux sens : le neutre aimante le doigt
    if (center && Math.abs(v - 0.5) < 0.035) v = 0.5;
    onChange(v);
  };
  return (
    <div
      ref={ref}
      className={`vslider ${center ? 'center' : ''}`}
      title={label}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        onActive?.(true);
        set(e);
      }}
      onPointerMove={(e) => e.buttons && set(e)}
      onPointerUp={() => onActive?.(false)}
      onPointerCancel={() => onActive?.(false)}
    >
      {center ? (
        <>
          <div className="vs-fill" style={{ bottom: `${Math.min(value, 0.5) * 100}%`, height: `${Math.abs(value - 0.5) * 100}%` }} />
          <div className="vs-zero" />
        </>
      ) : (
        <div className="vs-fill" style={{ height: `${value * 100}%` }} />
      )}
      <div className="vs-thumb" style={{ bottom: `calc(${value * 100}% - 9px)` }} />
      <span className="vs-label">{label}</span>
    </div>
  );
}

export { Knob };

function FormatGlyph({ w, h, big }: { w: number; h: number; big?: boolean }) {
  const s = big ? 26 : 16;
  const k = s / Math.max(w, h);
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} aria-hidden>
      <rect x={(s - w * k) / 2 + 0.75} y={(s - h * k) / 2 + 0.75} width={w * k - 1.5} height={h * k - 1.5} rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** Vignette d'un sticker : sa découpe figée à l'instant que son générateur choisit, ou son texte. */
function AnimGlyph({ gen }: { gen: Generator }) {
  if (gen.glyphText)
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="44 20" />
        <text x="12" y="16.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">{gen.glyphText}</text>
      </svg>
    );
  const a = newAnim(gen);
  const r = animRatio(a);
  const [w, h] = r >= 1 ? [22, 22 / r] : [22 * r, 22];
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <path d={glyphCut(a)} transform={`translate(${(24 - w) / 2} ${(24 - h) / 2}) scale(${w} ${h})`} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Le générateur : un hexagone et l'étoile qu'il devient. */
function PolyStarGlyph() {
  const pt = (n: number, depth: number, r: number) =>
    'M' +
    genPath({ sides: n, depth })
      .map((p) => `${(12 + (p.x - 0.5) * 2 * r).toFixed(2)} ${(12 + (p.y - 0.5) * 2 * r).toFixed(2)}`)
      .join('L') +
    'Z';
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <path d={pt(6, 0, 10)} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d={pt(5, 0.55, 7)} fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function ShapeGlyph({ shape }: { shape: ShapeKind }) {
  // dans un carré de 20 : la silhouette garde ses proportions
  const r = isSilhouette(shape) ? silhouetteRatio(shape) : 1;
  const [w, h] = r >= 1 ? [20, 20 / r] : [20 * r, 20];
  const rings = isSilhouette(shape) ? silhouetteRings(shape) : [shapePath(shape)];
  const d = rings.map((ring) => 'M' + ring.map((p) => `${(2 + (20 - w) / 2 + p.x * w).toFixed(2)} ${(2 + (20 - h) / 2 + p.y * h).toFixed(2)}`).join('L') + 'Z').join('');
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <path d={d} fillRule="evenodd" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** Vignette de couche : sa découpe remplie de sa matière. */
/** Un cran du pad Objet : un objet, ou un ensemble entier (sans Maj). `piece` : un élément d'ensemble montré seul. */
type PadEntry = { key: string; main: Layer | null; layers: Layer[]; name: string; piece?: boolean };

/** Vignette d'un cran du pad : le rendu fidèle quand il est prêt (calculé en temps masqué), sinon le schéma de la découpe. */
function PadThumb({ e, doc }: { e: PadEntry; doc: Doc }) {
  // seule la vignette se redessine quand son rendu arrive (pas tout l'atelier)
  const [, setTick] = useState(0);
  useEffect(() => onPadThumb(e.key, () => setTick((t) => t + 1)), [e.key]);
  const ready = e.main && !e.main.front ? padThumb(e.key) : null;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !ready) return;
    c.width = ready.width;
    c.height = ready.height;
    c.getContext('2d')!.drawImage(ready, 0, 0);
  }, [ready]);
  if (!e.main) return <Icon name="layers" />;
  // caché : son schéma pâli (le rendu fidèle ne le dessine pas)
  if (e.layers.every((l) => !l.visible)) return <span className="pad-hidden"><LayerThumb layer={e.main} doc={doc} /></span>;
  if (ready) return <canvas ref={ref} className="thumb real" />;
  if (e.layers.length < 2) return <LayerThumb layer={e.main} doc={doc} />;
  // ensemble pas encore rendu : ses pièces en schéma, l'une sur l'autre
  return (
    <span className="thumb-set">
      {e.layers.slice(-3).map((l) => (
        <LayerThumb key={l.id} layer={l} doc={doc} />
      ))}
    </span>
  );
}

function LayerThumb({ layer, doc }: { layer: Layer; doc: Doc }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const S = 44;
    c.width = c.height = S * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const k = 36 / Math.max(layer.w, layer.h);
    const w = layer.kind === 'surface' ? 36 : layer.w * k;
    const h = layer.kind === 'surface' ? 36 : layer.h * k;
    const x0 = (S - w) / 2;
    const y0 = (S - h) / 2;
    const path = new Path2D();
    path.addPath(new Path2D(cutOf(layer)), new DOMMatrix([w, 0, 0, h, x0, y0]));
    if (layer.front) {
      // premier plan : transparent, un cadre en pointillés
      ctx.strokeStyle = 'rgba(120,110,150,0.8)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke(path);
      return;
    }
    if (layer.hollow && layer.kind !== 'surface') {
      // sans surface : le seul trait de son bord
      ctx.strokeStyle = guideColor(doc.guides[layer.border?.guide ?? layer.guide], 0.5);
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.stroke(path);
      return;
    }
    ctx.fillStyle = layer.kind === 'photo' ? '#8a7fa8' : guideColor(doc.guides[layer.guide], 0.5);
    ctx.fill(path, 'evenodd');
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.75;
    ctx.stroke(path);
    if (layer.strokes.length) {
      ctx.save();
      ctx.clip(path, 'evenodd');
      for (const s of layer.strokes) {
        ctx.strokeStyle = guideColor(doc.guides[s.guide], 0.5);
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 3;
        ctx.beginPath();
        s.pts.forEach((p, i) => (i ? ctx.lineTo(x0 + p.x * w, y0 + p.y * h) : ctx.moveTo(x0 + p.x * w, y0 + p.y * h)));
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [layer, doc.guides]);
  return <canvas ref={ref} className="thumb" />;
}

/** Couleur de lampe en #rrggbb (les teintes de la palette peuvent venir en rgb()). */
function lampHex(c: string): string {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const m = c.match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3) return '#ffffff';
  return '#' + m.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, '0')).join('');
}


/**
 * Lampe au-dessus de la feuille, en petit panneau en haut à gauche : la page reste visible.
 * On la déplace sur la carte (ou directement sur la feuille), on choisit sa couleur et sa hauteur.
 */
type SceneTab = 'light' | 'lens' | 'fx';
const SCENE_TAB = 'ftd-atelier-scene-tab';
const SCENE_FX = FX.filter((x) => x.group === 'effet' && x.pixel);
const NO_LENS = { warp: 0, vignette: 0, fringe: 0 };

/** Petit dessin du bouton : le soleil, et un appareil photo dans le coin (lumière + rendu de la scène). */
function SceneGlyph({ color, on }: { color: string; on: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="4" style={{ fill: color }} />
      <path d="M10 1.8v1.6M10 16.6v1.2M3.6 3.6l1.1 1.1M15.3 4.7l1.1-1.1M1.8 10h1.6M3.6 16.4l1.1-1.1M16.6 10h.8" />
      <g strokeWidth="1.5" className={on ? 'scene-cam on' : 'scene-cam'}>
        <rect x="13.2" y="15.4" width="9.6" height="7" rx="1.6" style={{ fill: 'var(--chrome-solid)' }} />
        <path d="M15.6 15.4l.9-1.4h2.8l.9 1.4" />
        <circle cx="18" cy="18.9" r="1.7" />
      </g>
    </svg>
  );
}

/** La scène vue par l'appareil : lumière, objectif, transformation de tout le rendu. */
function LampPanel({
  doc,
  f,
  selected,
  onSelect,
  onChange,
  onScene,
  onClose,
  preview,
  onPreview,
  onFull,
}: {
  /** le rendu final en plein écran, sans les outils */
  onFull: () => void;
  doc: Doc;
  f: Format;
  /** aperçu gardé après la fermeture : objectif, transformation et mise au point sur la page (éteint, l'édition reste rapide) */
  preview: boolean;
  onPreview: (on: boolean) => void;
  /** Objet sélectionné sur la page : la mise au point peut s'y faire d'un geste. */
  selected?: string;
  onSelect: (id: string | null) => void;
  onChange: (l: Lamp) => void;
  onScene: (s: SceneLook | undefined) => void;
  onClose: () => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [tab, setTabS] = useState<SceneTab>(() => {
    try {
      const t = localStorage.getItem(SCENE_TAB);
      return t === 'lens' || t === 'fx' ? t : 'light';
    } catch {
      return 'light';
    }
  });
  const setTab = (t: SceneTab) => {
    setTabS(t);
    try {
      localStorage.setItem(SCENE_TAB, t);
    } catch {
      /* rien */
    }
  };
  const sc = doc.scene ?? {};
  const lens = sc.lens ?? NO_LENS;
  const tidy = (x: SceneLook): SceneLook | undefined => {
    const l = x.lens && (x.lens.warp || x.lens.vignette || x.lens.fringe) ? x.lens : undefined;
    const c = x.camera && (x.camera.aperture > 0 || x.camera.focus || x.camera.at || x.camera.follow) ? x.camera : undefined;
    return x.fx || l || c ? { ...(x.fx ? { fx: x.fx } : {}), ...(l ? { lens: l } : {}), ...(c ? { camera: c } : {}) } : undefined;
  };
  const cam = sc.camera ?? { aperture: 0 };
  const setCam = (p: Partial<typeof cam>) => onScene(tidy({ ...sc, camera: { ...cam, ...p } }));
  const setLens = (p: Partial<typeof lens>) => onScene(tidy({ ...sc, lens: { ...lens, ...p } }));
  const setFx = (fx: Fx | undefined) => onScene(tidy({ ...sc, fx }));
  const r2 = (v: number) => Math.round(v * 100) / 100;
  // Réinitialiser : l'onglet ouvert revient à zéro (lumière par défaut, objectif neutre, sans transformation)
  const resetable = tab === 'light' ? !!doc.lamp : tab === 'lens' ? !!(sc.lens || sc.camera) : !!sc.fx;
  const reset = () => {
    if (tab === 'light') onChange(lampOf({ ...doc, lamp: undefined }));
    else if (tab === 'lens') onScene(tidy({ ...sc, lens: undefined, camera: undefined }));
    else onScene(tidy({ ...sc, fx: undefined }));
  };
  const tabs: Array<[SceneTab, string, boolean]> = [
    ['light', 'Lumière', !!doc.lamp],
    ['lens', 'Objectif', !!sc.lens],
    ['fx', 'Transformation', !!sc.fx],
  ];
  const head = (
    <>
      <div className="lamp-head">
        <span className="b-title">Scène</span>
        <button
          className={`chip scene-preview ${preview ? 'on' : ''}`}
          onClick={() => onPreview(!preview)}
          aria-pressed={preview}
          title={preview ? 'Aperçu allumé : objectif, transformation et mise au point restent sur la page après la fermeture (touche pour revenir à l’édition rapide)' : 'Aperçu éteint : la scène se voit ici, l’édition reste rapide une fois fermé ; l’export l’applique toujours'}
        >
          <Icon name={preview ? 'eye' : 'eyeoff'} /> Aperçu
        </button>
        <button className="chip scene-full" onClick={onFull} title="Aperçu plein écran : le rendu final, sans les outils" aria-label="Aperçu plein écran">
          <Icon name="fit" />
        </button>
        <button className="chip scene-reset-h" disabled={!resetable} onClick={reset} title={`Réinitialiser ${tab === 'light' ? 'la lumière' : tab === 'lens' ? "l'objectif" : 'la transformation'}`}>
          Réinitialiser
        </button>
      </div>
      <div className="scene-tabs" role="tablist">
        {tabs.map(([k, label, set]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`scene-tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {label}
            {set && <i className="scene-dot" />}
          </button>
        ))}
      </div>
    </>
  );
  if (tab === 'lens')
    return (
      <div className="lamp-panel scene-panel" data-tint-zone>
        {head}
        <div className="scene-sub">Mise au point</div>
        <FocusRing doc={doc} cam={cam} selected={selected} onCam={setCam} onSelect={onSelect} thumb={(l) => <LayerThumb layer={l} doc={doc} />} />
        <div className="scene-sub">Optique</div>
        <div className="scene-knobs scene-knobs-3">
          <div className="cp-dial">
            <Knob label="Distorsion" center value={(lens.warp + 1) / 2} onChange={(v) => setLens({ warp: r2(v * 2 - 1) })} />
            <span className="cp-dial-l">Distorsion</span>
            <output>{Math.abs(lens.warp) < 0.005 ? '0' : lens.warp > 0 ? `barillet ${Math.round(lens.warp * 100)}` : `coussinet ${Math.round(-lens.warp * 100)}`}</output>
          </div>
          <div className="cp-dial">
            <Knob label="Vignettage" value={lens.vignette} onChange={(v) => setLens({ vignette: r2(v) })} />
            <span className="cp-dial-l">Vignettage</span>
            <output>{Math.round(lens.vignette * 100)}</output>
          </div>
          <div className="cp-dial">
            <Knob label="Franges" value={lens.fringe} onChange={(v) => setLens({ fringe: r2(v) })} />
            <span className="cp-dial-l">Franges</span>
            <output>{Math.round(lens.fringe * 100)}</output>
          </div>
        </div>
      </div>
    );
  if (tab === 'fx') {
    const def = sc.fx ? fxOf(sc.fx.id) : undefined;
    return (
      <div className="lamp-panel scene-panel" data-tint-zone>
        {head}
        <div className="scene-fx">
          <button className={`scene-fx-b ${sc.fx ? '' : 'on'}`} onClick={() => setFx(undefined)}>
            <SceneThumb doc={doc} f={f} />
            <span>Aucune</span>
          </button>
          {SCENE_FX.map((d) => (
            <button key={d.id} className={`scene-fx-b ${sc.fx?.id === d.id ? 'on' : ''}`} onClick={() => setFx(sc.fx?.id === d.id ? undefined : newFx(d.id))}>
              <SceneThumb doc={doc} f={f} fx={d.id} />
              <span>{d.name}</span>
            </button>
          ))}
        </div>
        {sc.fx && def && (
          <div className="scene-knobs">
            {def.slots.map((sl, i) => (
              <Dots key={i} label={sl.label} value={Math.min(sc.fx!.guides[i] ?? sl.def, Math.max(0, doc.guides.length - 1))} doc={doc} onPick={(g) => setFx({ ...sc.fx!, guides: def.slots.map((x, j) => (j === i ? g : (sc.fx!.guides[j] ?? x.def))) })} />
            ))}
            <div className="cp-dial">
              <Knob label={def.amountLabel ?? 'Intensité'} value={sc.fx.amount} onChange={(v) => setFx({ ...sc.fx!, amount: r2(v) })} />
              <span className="cp-dial-l">{def.amountLabel ?? 'Intensité'}</span>
              <output>{Math.round(sc.fx.amount * 100)}</output>
            </div>
          </div>
        )}
        <p className="hint">Toute la scène est redessinée, après la lumière : les objets gardent leurs réglages.</p>
      </div>
    );
  }
  const lp = lampOf(doc);
  // la carte montre la page et une marge de 0,75 page tout autour
  const M = 0.75;
  const ar = f.width / f.height;
  const W = 200;
  const H = Math.round(Math.min(150, Math.max(110, W / ar)));
  const pw = Math.min(W / (1 + 2 * M), (H / (1 + 2 * M)) * ar);
  const ph = pw / ar;
  const ox = (W - pw) / 2;
  const oy = (H - ph) / 2;
  const set = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const cl = (v: number) => Math.max(-M, Math.min(1 + M, v));
    onChange({ ...lp, x: Math.round(cl((x - ox) / pw) * 100) / 100, y: Math.round(cl((y - oy) / ph) * 100) / 100 });
  };
  const sx = ox + lp.x * pw;
  const sy = oy + lp.y * ph;
  // ombre d'une carte posée au centre, pour lire l'effet
  const cx = ox + pw / 2;
  const cy = oy + ph / 2;
  const dl = Math.hypot(sx - cx, sy - cy) || 1;
  const k = Math.min(3, dl / pw / (0.15 + lp.z * 1.6));
  const shx = (-(sx - cx) / dl) * 6 * k;
  const shy = (-(sy - cy) / dl) * 6 * k;
  return (
    <div className="lamp-panel scene-panel" data-tint-zone>
      {head}
      <div className="lamp-stage">
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${H}`}
          className="lamp-map"
          style={{ aspectRatio: `${W} / ${H}` }}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture(e.pointerId);
            set(e);
          }}
          onPointerMove={(e) => e.buttons && set(e)}
        >
          <rect x={ox} y={oy} width={pw} height={ph} rx="2" className="lamp-page" />
          <rect x={cx - pw * 0.18 + shx} y={cy - pw * 0.18 + shy} width={pw * 0.36} height={pw * 0.36} rx="3" className="dial-shadow" />
          <rect x={cx - pw * 0.18} y={cy - pw * 0.18} width={pw * 0.36} height={pw * 0.36} rx="3" className="dial-card" />
          <line x1={cx} y1={cy} x2={sx} y2={sy} className="dial-ray" />
          <circle cx={sx} cy={sy} r={7 + lp.z * 6} className="dial-sun" style={{ fill: lp.color }} />
        </svg>
        <div className="lamp-side">
          <VSlider label="Hauteur" value={lp.z} onChange={(v) => onChange({ ...lp, z: Math.round(v * 100) / 100 })} />
          <Dots
            label="Couleur"
            value={lp.guide !== undefined && lp.guide < doc.guides.length ? lp.guide : -1}
            doc={doc}
            onPick={(i) => onChange({ ...lp, guide: i, color: lampHex(guideColor(doc.guides[i], 0.5)) })}
          />
        </div>
      </div>
      <p className="hint">Glisse le soleil sur la carte, ou directement sur la feuille. Plus la lampe est basse, plus les ombres s'allongent. La couleur vient de la palette : sans couleur, la lumière est blanche.</p>
    </div>
  );
}

/** Le document sans flou de mise au point : ce que l'atelier montre pendant l'édition (l'aperçu et l'export gardent l'appareil). */
const bareDocs = new WeakMap<Doc, Doc>();
/** La scène a-t-elle quelque chose à montrer en aperçu : objectif, transformation ou flou de mise au point. */
const sceneOn = (doc: Doc) => !!lookOn(doc) || (doc.scene?.camera?.aperture ?? 0) >= 0.01;
function sceneless(doc: Doc): Doc {
  if (!doc.scene?.camera) return doc;
  let d = bareDocs.get(doc);
  if (!d) bareDocs.set(doc, (d = { ...doc, scene: { ...doc.scene, camera: undefined } }));
  return d;
}

/** Vignette de la page entière, passée par une transformation (une seule image de base par document). */
const sceneBase = new WeakMap<Doc, HTMLCanvasElement>();
function SceneThumb({ doc, f, fx }: { doc: Doc; f: Format; fx?: FxId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const id = window.setTimeout(() => {
      let base = sceneBase.get(doc);
      if (!base) {
        const k = 96 / Math.max(f.width, f.height);
        base = document.createElement('canvas');
        base.width = Math.max(2, Math.round(f.width * k));
        base.height = Math.max(2, Math.round(f.height * k));
        const bx = base.getContext('2d')!;
        bx.setTransform(k, 0, 0, k, 0, 0);
        drawLayers(bx, doc, f, { scale: k, onImage: () => {} });
        drawLampTint(bx, doc, f);
        sceneBase.set(doc, base);
      }
      c.width = base.width;
      c.height = base.height;
      const cx = c.getContext('2d', { willReadFrequently: true })!;
      cx.drawImage(base, 0, 0);
      if (fx) applySceneLook(c, { ...doc, scene: { fx: newFx(fx) } }, f);
    }, 30);
    return () => clearTimeout(id);
  }, [doc, f, fx]);
  return <canvas ref={ref} className="scene-thumb" style={{ aspectRatio: `${f.width} / ${f.height}` }} />;
}

const SAVED = 'ftd-atelier-palettes';
/** Titre des jeux enregistrés de chaque onglet de la palette, et nom d'un jeu. */
const SET_TITLES = { color: 'Mes palettes', material: 'Mes jeux de matières', varnish: 'Mes jeux de vernis', edge: 'Mes jeux de bords' } as const;
const SET_NAMES = { material: 'Matières', varnish: 'Vernis', edge: 'Bords' } as const;
const setEntries = (d: Doc, k: 'material' | 'varnish' | 'edge'): Array<PaletteMatter | PaletteEdge> => (k === 'material' ? d.materials : k === 'varnish' ? d.varnishes : d.edges) ?? [];
const PAL_TAB = 'ftd-atelier-palette-tab';
type PalTab = 'color' | 'material' | 'varnish' | 'edge';
/** Toute la palette en un seul dégradé, comme les variantes : chaque guide au milieu de sa part, les dégradés étalés dans la leur. */
function railGradient(guides: Guide[]): string {
  const n = guides.length;
  if (!n) return 'transparent';
  const stops = guides.flatMap((x, i) => {
    const cs = x.type === 'gradient' ? x.stops : [guideColor(x)];
    return cs.map((c, k) => `${c} ${(((i + (cs.length === 1 ? 0.5 : 0.15 + (0.7 * k) / (cs.length - 1))) / n) * 100).toFixed(1)}%`);
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
/** Une image qui peut devenir un revêtement : son adresse, sa vignette, son nom, ses proportions. */
type CoatSource = { src: string; thumb?: string; name: string; ar?: number };
/**
 * Une image de la page en revêtement. Une photo importée (gardée dans le document) y est copiée réduite,
 * 1600 px au plus : le document ne porte pas deux fois la grande image. Une image de la bibliothèque garde son adresse.
 */
async function coatOfPhoto(l: Layer): Promise<CoatSource> {
  const src = l.src!;
  const name = l.name;
  const im = new Image();
  im.src = src;
  try {
    await im.decode();
  } catch {
    return { src, name };
  }
  const ar = im.naturalWidth / Math.max(1, im.naturalHeight);
  if (!src.startsWith('data:image/') || src.startsWith('data:image/svg') || src.length < 600_000) return { src, name, ar };
  const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(im.naturalWidth * k)), height: Math.max(1, Math.round(im.naturalHeight * k)) });
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  const t = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(128 * Math.min(1, ar))), height: Math.max(1, Math.round(128 / Math.max(1, ar))) });
  t.getContext('2d')!.drawImage(im, 0, 0, t.width, t.height);
  const jpeg = src.startsWith('data:image/jpeg');
  return { src: jpeg ? c.toDataURL('image/jpeg', 0.88) : c.toDataURL('image/png'), thumb: jpeg ? t.toDataURL('image/jpeg', 0.8) : t.toDataURL('image/png'), name, ar };
}
function PaletteBubble({
  doc,
  active,
  onPick,
  onGuides,
  onDrag,
  onDrop,
  onDragAll,
  declared,
  variant,
  matter,
  onEditing,
  tabReq,
  onLoadSet,
  onWizard,
  wizardOn,
}: {
  /** Ouvrir ou fermer l'assistant d'apparence de l'objet choisi (absent sans objet choisi). */
  onWizard?: () => void;
  wizardOn?: boolean;
  /** Charger un jeu enregistré de matières, de vernis ou de bords : ses entrées rejoignent celles du document. */
  onLoadSet?: (kind: 'material' | 'varnish' | 'edge', entries: Array<PaletteMatter | PaletteEdge>) => void;
  /** Onglet demandé de l'extérieur (toucher la teinte dans les attributs). */
  tabReq?: { t: PalTab; n: number; open?: string };
  /** Une boîte de couleur est ouverte (ou vient de se fermer). */
  onEditing?: (on: boolean) => void;
  doc: Doc;
  active: number;
  /** Palette des matières ou des vernis (onglet choisi), en mode Modifier ou non. */
  matter?: (kind: 'material' | 'varnish' | 'edge', edit: boolean) => import('react').ReactNode;
  /** Variante de couleurs que déclare la cible affichée. */
  declared?: Palette;
  /** Choix de la variante de la publication affichée. */
  variant?: import('react').ReactNode;
  onPick: (i: number) => void;
  onGuides: (g: Guide[], commit?: boolean) => void;
  onDrag: (i: number | null, x: number, y: number) => void;
  onDrop: (i: number, x: number, y: number) => void;
  /** La palette entière tirée par son titre : vers la bibliothèque (`end` au lâcher, x null si annulé). */
  onDragAll?: (x: number | null, y: number, end?: boolean) => void;
}) {
  const all0 = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const [allGhost, setAllGhost] = useState<{ x: number; y: number } | null>(null);
  // glisser une couleur jusqu'à un objet : elle devient sa couleur de fond ; jusqu'à « Mes couleurs » (en mode Modifier) : elle y est reprise
  const drag = useRef<{ i: number; x: number; y: number; on: boolean } | null>(null);
  const [over, setOver] = useState(false);
  const g = doc.guides[active];
  // une seule palette à la fois : couleurs, matières ou vernis
  const [tab, setTabState] = useState<PalTab>(() => {
    try {
      const t = localStorage.getItem(PAL_TAB);
      return tabReq ? tabReq.t : t === 'material' || t === 'varnish' || t === 'edge' ? t : 'color';
    } catch {
      return 'color';
    }
  });
  const setTab = (t: PalTab) => {
    setTabState(t);
    try {
      localStorage.setItem(PAL_TAB, t);
    } catch {
      /* stockage indisponible */
    }
  };
  useEffect(() => {
    if (tabReq) setTab(tabReq.t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabReq]);
  // les éléments de la palette ne se modifient (＋, boîtes, reprise, corbeille) que bouton Modifier actif
  const [edit, setEdit] = useState(false);
  const [saved, setSaved] = useState<Array<{ name: string; guides: Guide[] }>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SAVED) ?? '[]');
    } catch {
      return [];
    }
  });
  // les jeux enregistrés des autres onglets : matières, vernis, bords (dans ce navigateur, comme les palettes)
  type SavedSet = { name: string; entries: Array<PaletteMatter | PaletteEdge> };
  const [sets, setSets] = useState<Record<'material' | 'varnish' | 'edge', SavedSet[]>>(() => {
    const read = (k: string) => {
      try {
        return JSON.parse(localStorage.getItem(`${SAVED}-${k}`) ?? '[]') as SavedSet[];
      } catch {
        return [];
      }
    };
    return { material: read('material'), varnish: read('varnish'), edge: read('edge') };
  });
  const storeSets = (k: 'material' | 'varnish' | 'edge', list: SavedSet[]) => {
    setSets((x) => ({ ...x, [k]: list }));
    try {
      localStorage.setItem(`${SAVED}-${k}`, JSON.stringify(list));
    } catch {
      /* stockage indisponible */
    }
  };
  const [renaming, setRenaming] = useState<number | null>(null);
  const [lib, setLib] = useState(false);
  useEffect(() => setRenaming(null), [tab, lib]);
  // la couleur en cours de modification, dans sa propre boîte de dialogue
  const [editing, setEditing] = useState<number | null>(null);
  useEffect(() => {
    if (!edit) setEditing(null);
  }, [edit]);
  // la boîte d'une matière, d'un vernis ou d'un bord est demandée : celle de la couleur lui laisse la place
  useEffect(() => {
    if (tabReq?.open) setEditing(null);
  }, [tabReq]);
  useEffect(() => {
    onEditing?.(editing !== null);
  }, [editing, onEditing]);
  useEffect(() => () => onEditing?.(false), [onEditing]);
  const store = (list: typeof saved) => {
    setSaved(list);
    try {
      localStorage.setItem(SAVED, JSON.stringify(list));
    } catch {
      /* stockage indisponible */
    }
  };
  // trois origines : la variante (fixe, vient de la fiche de l'activité), mes couleurs, les couleurs venues avec un import
  const fixed = (x: Guide) => !!x.role;
  const all = doc.guides.map((x, i) => ({ x, i }));
  const variantOnes = all.filter(({ x }) => fixed(x));
  const mine = all.filter(({ x }) => !fixed(x) && !x.from && x.type !== 'image');
  // les revêtements tirés d'une image (bibliothèque ou page), à part
  const coats = all.filter(({ x }) => !fixed(x) && !x.from && x.type === 'image');
  // les couleurs venues avec les imports (kits, objets de la bibliothèque) : toutes ensemble
  const imported = all.filter(({ x }) => !fixed(x) && x.from);
  const sources = [...new Set(imported.map(({ x }) => x.from!))];
  /** Reprend une couleur dans « Mes couleurs » : une copie libre pour la variante, l'import perd son origine. */
  const adopt = (i: number) => {
    const x = doc.guides[i];
    if (!x) return;
    if (fixed(x)) {
      const { role: _r, ...rest } = x;
      onGuides([...doc.guides, { ...rest, name: `${x.name} (perso)` } as Guide]);
      onPick(doc.guides.length);
    } else if (x.from) {
      const { from: _f, ...rest } = x;
      onGuides(doc.guides.map((y, k) => (k === i ? (rest as Guide) : y)));
    }
  };
  const chip = ({ x, i }: { x: Guide; i: number }) => (
    <div
      key={i}
      role="button"
      tabIndex={0}
      className={`guide ${i === active ? 'on' : ''}`}
      onClick={() => {
        onPick(i);
        if (edit && !fixed(x)) setEditing(i);
      }}
      title={
        fixed(x)
          ? `${x.name} : couleur de la variante. Glisse-la sur un objet${edit ? ', ou dans « Mes couleurs » pour en faire une copie modifiable' : ''}`
          : x.from
            ? `${x.name} : venue avec « ${x.from} », elle quitte la palette quand plus rien ne l’utilise. Glisse-la sur un objet${edit ? ', ou dans « Mes couleurs » pour la garder' : ''}`
            : `${x.name} : ${edit ? 'touche pour la modifier, ' : ''}glisse-la sur un objet pour lui donner cette couleur`
      }
      onPointerDown={(e) => {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { i, x: e.clientX, y: e.clientY, on: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.on = true;
        if (!d.on) return;
        const intoMine = edit && !!(document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.pal-sec.mine');
        setOver(intoMine && (fixed(x) || !!x.from));
        onDrag(intoMine ? null : d.i, e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        setOver(false);
        if (!d?.on) return;
        e.preventDefault();
        if (edit && (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.pal-sec.mine')) {
          onDrag(null, 0, 0);
          adopt(d.i);
        } else onDrop(d.i, e.clientX, e.clientY);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setOver(false);
        onDrag(null, 0, 0);
      }}
    >
      <span className="sw" style={{ background: swatch(x) }} />
    </div>
  );
  const colors = tab === 'color';
  return (
    <div className={`bubble palette-bubble ${edit ? 'editing' : ''}`}>
      <div className="pal-head">
        <div
          className={`b-title ${onDragAll ? 'pal-grab' : ''}`}
          title={onDragAll ? 'Glisse le titre sur le ＋ (ou dans la bibliothèque) pour y ranger toute la palette' : undefined}
          onPointerDown={(e) => {
            if (!onDragAll || e.button !== 0) return;
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            all0.current = { x: e.clientX, y: e.clientY, on: false };
          }}
          onPointerMove={(e) => {
            const d = all0.current;
            if (!d) return;
            if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.on = true;
            if (!d.on) return;
            setAllGhost({ x: e.clientX, y: e.clientY });
            onDragAll?.(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            const d = all0.current;
            all0.current = null;
            setAllGhost(null);
            if (d?.on) onDragAll?.(e.clientX, e.clientY, true);
          }}
          onPointerCancel={() => {
            all0.current = null;
            setAllGhost(null);
            onDragAll?.(null, 0, true);
          }}
        >
          Palette
        </div>
        {allGhost && (
          <span
            className="drag-dot pal-ghost"
            style={{ left: allGhost.x, top: allGhost.y, background: `linear-gradient(90deg, ${doc.guides.filter((g) => g.type !== 'image').slice(0, 8).map((g, k, a) => `${guideColor(g)} ${(k / a.length) * 100}% ${((k + 1) / a.length) * 100}%`).join(', ')})` }}
          />
        )}
        <button
          className={`pal-wand ${wizardOn ? 'on' : ''}`}
          aria-pressed={!!wizardOn}
          disabled={!onWizard}
          onClick={onWizard}
          title={onWizard ? 'Assistant : matière, vernis, volume et bords de l’objet choisis sur des aperçus, avec tous leurs réglages' : 'Assistant : choisis d’abord un objet'}
          aria-label="Assistant"
        >
          <WandGlyph />
        </button>
        <button
          className={`pal-edit ${edit ? 'on' : ''}`}
          aria-pressed={edit}
          onClick={() => setEdit(!edit)}
          title={edit ? 'Fin des modifications : toucher une pastille la pose sur l’objet' : 'Modifier la palette : toucher une pastille ouvre sa boîte, ＋ en ajoute, la corbeille en retire'}
        >
          <Icon name="pen" /> {edit ? 'Terminé' : 'Modifier'}
        </button>
        <button
          className={`pal-lib-btn ${lib ? 'on' : ''}`}
          aria-pressed={lib}
          onClick={() => setLib(!lib)}
          title={`${SET_TITLES[tab]} : enregistrer ${colors ? 'la palette' : 'le jeu'} du document, ou en recharger un`}
          aria-label={SET_TITLES[tab]}
        >
          <Icon name="palettes" />
        </button>
      </div>
      <div className="pal-tabs" role="tablist">
        {(
          [
            ['color', 'Couleurs'],
            ['material', 'Matières'],
            ['varnish', 'Vernis'],
            ['edge', 'Bords'],
          ] as Array<[PalTab, string]>
        ).map(([t, name]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`pal-tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            <span className={`pal-tab-dot ${t === 'color' ? '' : t === 'material' ? 'shape-matter' : t === 'edge' ? 'shape-edge' : 'shape-varnish'}`} />
            {name}
          </button>
        ))}
      </div>
      {edit && <p className="pal-hint">{colors ? 'Touche une couleur pour la modifier, ＋ pour en ajouter.' : 'Touche une pastille pour la modifier, ＋ pour en ajouter, glisse-la sur la corbeille pour la retirer.'}</p>}
      {!colors && lib && (
        <div className="pal-lib">
          <div className="pal-lib-head">
            <span className="b-title">{SET_TITLES[tab]}</span>
            <button
              className="pal-lib-save"
              disabled={!setEntries(doc, tab).length}
              onClick={() => storeSets(tab, [...sets[tab], { name: `${SET_NAMES[tab]} ${sets[tab].length + 1}`, entries: structuredClone(setEntries(doc, tab)) }])}
              title={setEntries(doc, tab).length ? `Enregistrer les ${SET_NAMES[tab].toLowerCase()} du document` : `Le document n'a pas encore de ${SET_NAMES[tab].toLowerCase()} à enregistrer`}
            >
              ＋ Enregistrer
            </button>
          </div>
          {sets[tab].length === 0 && <p className="fx-hint">Aucun jeu enregistré.</p>}
          {sets[tab].map((p, i) => (
            <div key={i} className="saved">
              <button className="saved-load saved-set" title={`Ajouter au document : ${p.entries.map((e) => e.name).join(', ')}`} onClick={() => onLoadSet?.(tab, structuredClone(p.entries))}>
                {p.entries.length} <small>{p.entries.length > 1 ? 'entrées' : 'entrée'}</small>
              </button>
              {renaming === i ? (
                <input
                  className="saved-name"
                  autoFocus
                  defaultValue={p.name}
                  aria-label="Nom du jeu"
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name) storeSets(tab, sets[tab].map((x, j) => (j === i ? { ...x, name } : x)));
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenaming(null);
                    e.stopPropagation();
                  }}
                />
              ) : (
                <span className="saved-label" onDoubleClick={() => setRenaming(i)} title={p.entries.map((e) => e.name).join(', ')}>
                  {p.name}
                </span>
              )}
              <button className="saved-pen" onClick={() => setRenaming(i)} title="Renommer" aria-label="Renommer">
                <Icon name="pen" />
              </button>
              <button className="saved-x" onClick={() => storeSets(tab, sets[tab].filter((_, j) => j !== i))} aria-label="Supprimer">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {colors && lib && (
        <div className="pal-lib">
          <div className="pal-lib-head">
            <span className="b-title">Mes palettes</span>
            <button className="pal-lib-save" onClick={() => store([...saved, { name: `Palette ${saved.length + 1}`, guides: doc.guides }])} title="Enregistrer la palette du document">
              ＋ Enregistrer
            </button>
          </div>
          {saved.length === 0 && <p className="fx-hint">Aucune palette enregistrée.</p>}
          {saved.map((p, i) => (
            <div key={i} className="saved">
              <button
                className="saved-load"
                title="Charger cette palette"
                onClick={() => {
                  // les traits gardent leur numéro de guide : on complète si la palette est plus courte
                  const guides = [...p.guides];
                  while (guides.length < doc.guides.length) guides.push(doc.guides[guides.length]!);
                  onGuides(guides);
                }}
              >
                <span className="strip" style={{ background: railGradient(p.guides) }} />
              </button>
              {renaming === i ? (
                <input
                  className="saved-name"
                  autoFocus
                  defaultValue={p.name}
                  aria-label="Nom de la palette"
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name) store(saved.map((x, j) => (j === i ? { ...x, name } : x)));
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenaming(null);
                    e.stopPropagation();
                  }}
                />
              ) : (
                <span className="saved-label" onDoubleClick={() => setRenaming(i)}>
                  {p.name}
                </span>
              )}
              <button className="saved-pen" onClick={() => setRenaming(i)} title="Renommer" aria-label="Renommer">
                <Icon name="pen" />
              </button>
              <button className="saved-x" onClick={() => store(saved.filter((_, j) => j !== i))} aria-label="Supprimer">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {colors && (variantOnes.length > 0 || variant) && (
        <section className="pal-sec fixed">
          <span className="pal-sec-label">
            Variante
            {!variant && declared && <small>{declared.name}</small>}
          </span>
          <div className="pal-variant">
            {variant}
            {variantOnes.length > 0 && <div className="guides">{variantOnes.map(chip)}</div>}
          </div>
        </section>
      )}
      {colors && (mine.length > 0 || edit) && (
        <section className={`pal-sec mine ${over ? 'over' : ''}`}>
          <span className="pal-sec-label">Mes couleurs</span>
          <div className="guides">
            {mine.map(chip)}
            {edit && (
              <button
                className="guide add"
                onClick={() => {
                  onGuides([...doc.guides, { name: `Couleur ${mine.length + 1}`, type: 'color', color: g?.type === 'color' ? g.color : '#6c8cd5' }]);
                  onPick(doc.guides.length);
                  setEditing(doc.guides.length);
                }}
                title="Ajouter une couleur ; glisse ici une couleur de la variante ou d'un import pour la reprendre"
              >
                <span className="sw plus">＋</span>
              </button>
            )}
          </div>
        </section>
      )}
      {colors && (coats.length > 0 || edit) && (
        <section className="pal-sec coats" title="Revêtements tirés d’une image : ils se posent comme une couleur ; le repère de l’objet en règle l’échelle et l’orientation">
          <span className="pal-sec-label">Revêtements</span>
          <div className="guides">
            {coats.map(chip)}
            {!coats.length && <span className="pal-empty">Glisse ici une image de la bibliothèque ou de la page</span>}
          </div>
        </section>
      )}
      {colors && imported.length > 0 && (
        <section className="pal-sec imported" title={`Venues avec ${sources.map((x) => `« ${x} »`).join(', ')} : elles quittent la palette quand plus rien ne les utilise`}>
          <span className="pal-sec-label">
            Importées{sources.length === 1 && <small>{sources[0]}</small>}
          </span>
          <div className="guides">{imported.map(chip)}</div>
        </section>
      )}
      {colors && !variantOnes.length && !variant && !mine.length && !coats.length && !imported.length && !edit && <p className="pal-hint">Aucune couleur : touche Modifier pour en ajouter.</p>}
      {!colors && matter?.(tab, edit)}
      {editing !== null &&
        doc.guides[editing] &&
        !fixed(doc.guides[editing]!) &&
        createPortal(
          <ColorDialog
          guide={doc.guides[editing]!}
          onClose={() => setEditing(null)}
          onChange={(next, commit) => onGuides(doc.guides.map((x, k) => (k === editing ? next : x)), commit)}
          onRemove={
            // une couleur encore utilisée par un objet ne se retire pas : son numéro est partagé
            doc.layers.some((l) => l.guide === editing) || editing !== doc.guides.length - 1
              ? undefined
              : () => {
                  onGuides(doc.guides.slice(0, -1));
                  onPick(Math.max(0, editing - 1));
                  setEditing(null);
                }
          }
          />,
          document.body,
        )}
    </div>
  );
}

/** Options de l'outil Transformer : style, guides de la palette, mélange. */
function LookControls({
  layer,
  guides,
  pick,
  setPick,
  guidePick,
  setGuidePick,
  onChange,
}: {
  layer: Layer;
  guides: Guide[];
  pick: boolean;
  setPick: (v: boolean) => void;
  guidePick: number | null;
  setGuidePick: (v: number | null) => void;
  onChange: (look: LookSettings | undefined, history?: boolean) => void;
}) {
  const look = layer.look;
  const def = lookOf(look?.style);
  const [, bump] = useState(0);
  const im = layer.src ? imageFor(layer.src, () => bump((n) => n + 1)) : null;
  // aperçus : chaque style appliqué à une vignette de la photo
  const thumbs = useMemo(() => {
    if (!pick || !im) return null;
    const key = (layer.src?.length ?? 0) + (layer.src?.slice(-40) ?? '');
    const base = document.createElement('canvas');
    const k = 84 / Math.max(im.naturalWidth, im.naturalHeight);
    base.width = Math.max(1, Math.round(im.naturalWidth * k));
    base.height = Math.max(1, Math.round(im.naturalHeight * k));
    base.getContext('2d')!.drawImage(im, 0, 0, base.width, base.height);
    const out: Record<string, string> = { none: base.toDataURL('image/jpeg', 0.8) };
    for (const d of LOOKS) {
      const gs = lookGuides(d, look?.style === d.id ? look : undefined).map((i) => guides[i]);
      out[d.id] = applyLook(base, `thumb${key}`, d, gs, 84).toDataURL('image/jpeg', 0.8);
    }
    // filtres dessin : posés sur la photo avec son style actuel
    const styled = def
      ? applyLook(
          base,
          `thumb${key}`,
          def,
          lookGuides(def, look).map((i) => guides[i]),
          84,
        )
      : base;
    out['draw-none'] = styled.toDataURL('image/jpeg', 0.8);
    for (const id of DRAW_FX) {
      const c = document.createElement('canvas');
      c.width = base.width;
      c.height = base.height;
      const cx = c.getContext('2d', { willReadFrequently: true })!;
      cx.drawImage(styled, 0, 0, c.width, c.height);
      const img = cx.getImageData(0, 0, c.width, c.height);
      applyPixelFx(img, [look?.draw?.id === id ? look.draw : newFx(id)], guides, 110, 0, -1);
      cx.putImageData(img, 0, 0);
      out[`draw-${id}`] = c.toDataURL('image/jpeg', 0.8);
    }
    return out;
  }, [pick, im, layer.src, guides, look]);
  const tidy = (v: LookSettings) => (v.style || v.draw ? v : undefined);
  const choose = (id: LookId | null) => {
    if (!id) onChange(tidy({ ...(look ?? { guides: [], mix: 1 }), style: undefined, guides: [] }));
    else {
      const d = lookOf(id)!;
      // les guides déjà choisis sont gardés quand le nouveau style en demande autant
      const keep = look && lookOf(look.style)?.slots.length === d.slots.length ? look.guides : d.slots.map((x) => x.def);
      onChange({ ...look, style: id, guides: keep, mix: look?.mix ?? 1 });
    }
    setPick(false);
  };
  const chooseDraw = (id: FxId | null) => {
    onChange(tidy({ ...(look ?? { guides: [], mix: 1 }), draw: id ? (look?.draw?.id === id ? look.draw : newFx(id)) : undefined }));
    setPick(false);
  };
  const draw = look?.draw;
  const drawDef = fxOf(draw?.id);
  const drawSlots = drawDef && draw ? fxGuides(drawDef, draw) : [];
  const slots = def ? lookGuides(def, look) : [];
  return (
    <>
      <button className={`btn small look-btn ${pick ? 'on' : ''}`} onClick={() => setPick(!pick)} title={`Style photo et dessin : ${[def?.name, fxOf(look?.draw?.id)?.name].filter(Boolean).join(' + ') || 'aucun'}`}>
        <Icon name="filter" />
      </button>
      {pick && (
        <div className="mode-pop look-pop">
          <div className="b-title">Style photographique</div>
          <div className="look-grid">
            {[{ id: null as LookId | null, name: 'Original' }, ...LOOKS.map((d) => ({ id: d.id as LookId | null, name: d.name }))].map((x) => (
              <button key={x.id ?? 'none'} className={`look-item ${(look?.style ?? null) === x.id ? 'on' : ''}`} onClick={() => choose(x.id)}>
                <span className="look-thumb">{thumbs && <img src={thumbs[x.id ?? 'none']} alt="" />}</span>
                <span className="look-name">{x.name}</span>
              </button>
            ))}
          </div>
          <div className="fx-group">Dessin</div>
          <div className="look-grid">
            {[{ id: null as FxId | null, name: 'Sans dessin' }, ...DRAW_FX.map((id) => ({ id: id as FxId | null, name: fxOf(id)!.name }))].map((x) => (
              <button key={x.id ?? 'none'} className={`look-item ${(draw?.id ?? null) === x.id ? 'on' : ''}`} onClick={() => chooseDraw(x.id)}>
                <span className="look-thumb">{thumbs && <img src={thumbs[`draw-${x.id ?? 'none'}`]} alt="" />}</span>
                <span className="look-name">{x.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {def &&
        look &&
        def.slots.map((sl, i) => (
          <button key={i} className={`btn small guide-btn ${guidePick === i ? 'on' : ''}`} onClick={() => setGuidePick(guidePick === i ? null : i)} title={`${sl.label} : ${guides[slots[i]!]?.name ?? ''}`}>
            <span className="dot" style={{ background: swatch(guides[slots[i]!]) }} />
          </button>
        ))}
      {def && look && guidePick !== null && def.slots[guidePick] && (
        <div className="mode-pop">
          <div className="b-title">{def.slots[guidePick]!.label}</div>
          <div className="border-guides">
            {guides.map((x, i) => (
              <button
                key={i}
                className={`sw ${slots[guidePick] === i ? 'on' : ''}`}
                title={x.name}
                style={{ background: swatch(x) }}
                onClick={() => {
                  const g = slots.slice();
                  g[guidePick] = i;
                  onChange({ ...look, guides: g });
                  setGuidePick(null);
                }}
              />
            ))}
          </div>
        </div>
      )}
      {look && def && <Knob label="Mélange" value={look.mix} onChange={(v) => onChange({ ...look, mix: Math.round(v * 100) / 100 }, false)} />}
      {look && draw && drawDef && (
        <>
          {drawDef.slots.map((sl, i) => (
            <button
              key={`d${i}`}
              className={`btn small guide-btn ${guidePick === 10 + i ? 'on' : ''}`}
              onClick={() => setGuidePick(guidePick === 10 + i ? null : 10 + i)}
              title={`${drawDef.name} · ${sl.label} : ${guides[drawSlots[i]!]?.name ?? ''}`}
            >
              <span className="dot" style={{ background: swatch(guides[drawSlots[i]!]) }} />
            </button>
          ))}
          {guidePick !== null && guidePick >= 10 && drawDef.slots[guidePick - 10] && (
            <div className="mode-pop">
              <div className="b-title">
                {drawDef.name} · {drawDef.slots[guidePick - 10]!.label}
              </div>
              <div className="border-guides">
                {guides.map((x, i) => (
                  <button
                    key={i}
                    className={`sw ${drawSlots[guidePick - 10] === i ? 'on' : ''}`}
                    title={x.name}
                    style={{ background: swatch(x) }}
                    onClick={() => {
                      const g = drawSlots.slice();
                      g[guidePick - 10] = i;
                      onChange({ ...look, draw: { ...draw, guides: g } });
                      setGuidePick(null);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          <Knob label="Dessin" value={draw.amount} onChange={(v) => onChange({ ...look, draw: { ...draw, amount: Math.round(v * 100) / 100 } }, false)} />
        </>
      )}
    </>
  );
}

/** Aperçu d'une couche seule, avec une liste d'effets, cadrée sur sa découpe. */
export function fxPreview(l: Layer, doc: Doc, f: Format, fx: Fx[] | undefined, key: string, onImage: () => void, patch: Partial<Layer> = {}): string {
  const W = 168;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const bb = pageBounds(l, f);
  const bw = Math.max(1e-6, bb.x1 - bb.x0);
  const bh = Math.max(1e-6, bb.y1 - bb.y0);
  const s = Math.min(W / (bw * 1.25), H / (bh * 1.25));
  ctx.setTransform(s, 0, 0, s, W / 2 - ((bb.x0 + bb.x1) / 2) * s, H / 2 - ((bb.y0 + bb.y1) / 2) * s);
  drawLayers(ctx, { ...doc, layers: [{ ...l, id: `pv-${l.id}-${key}`, fx, height: 0, inner: 0, opacity: 1, visible: true, ...patch }] }, f, { scale: s, onImage });
  return c.toDataURL('image/png');
}

/** Hauteur à deux sens : au-dessus de 0 la couche se soulève, en dessous elle se creuse (ombre intérieure). */
function heightPatch(v: number): Partial<Layer> {
  return v >= 0 ? { height: v, inner: undefined } : { height: 0, inner: -v };
}

/** Outil Matière : une matière par couche, choisie sur des aperçus. */
function MaterialControls({
  layer,
  doc,
  f,
  pick,
  setPick,
  onChange,
  redraw,
}: {
  layer: Layer;
  doc: Doc;
  f: Format;
  pick: boolean;
  setPick: (v: boolean) => void;
  onChange: (m: Fx | undefined, history?: boolean) => void;
  redraw: () => void;
}) {
  const cur = layer.material;
  const def = fxOf(cur?.id);
  const [tick, bump] = useState(0);
  const thumbs = useMemo(() => {
    if (!pick) return null;
    const out: Record<string, string> = {};
    const reload = () => bump((n) => n + 1);
    out.none = fxPreview(layer, doc, f, layer.fx, 'mat-none', reload, { material: undefined });
    for (const d of MATERIALS()) out[d.id] = fxPreview(layer, doc, f, layer.fx, `mat-${d.id}`, reload, { material: cur?.id === d.id ? cur : newFx(d.id) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, layer, doc.guides, doc.light, doc.lamp, f, tick]);
  const tiles = [{ id: null as FxId | null, name: 'Aucune' }, ...MATERIALS().map((d) => ({ id: d.id as FxId | null, name: d.name }))];
  return (
    <>
      <button className={`btn small fx-btn ${pick ? 'on' : ''}`} onClick={() => setPick(!pick)} title={`Matière : ${def?.name ?? 'aucune'}`}>
        <Icon name="material" />
      </button>
      {pick && (
        <div className="mode-pop look-pop">
          <div className="b-title">Matière</div>
          <p className="fx-hint">La matière de la forme ou de l'image : une seule à la fois, la peinture se pose dessus.</p>
          <div className="look-grid">
            {tiles.map((x) => (
              <button
                key={x.id ?? 'none'}
                className={`look-item ${(cur?.id ?? null) === x.id ? 'on' : ''}`}
                onClick={() => {
                  onChange(x.id ? (cur?.id === x.id ? cur : newFx(x.id)) : undefined);
                  redraw();
                }}
              >
                <span className="look-thumb">{thumbs?.[x.id ?? 'none'] && <img src={thumbs[x.id ?? 'none']} alt="" />}</span>
                <span className="look-name">{x.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {cur && <Knob label="Intensité" value={cur.amount} onChange={(v) => onChange({ ...cur, amount: Math.round(v * 100) / 100 }, false)} />}
    </>
  );
}

/** Effets cumulables de l'outil Transformer, pour toutes les couches. */
function FxControls({
  layer,
  doc,
  f,
  pick,
  setPick,
  guidePick,
  setGuidePick,
  focus,
  setFocus,
  onChange,
  redraw,
  groups,
  title,
  icon,
}: {
  layer: Layer;
  doc: Doc;
  f: Format;
  pick: boolean;
  setPick: (v: boolean) => void;
  guidePick: number | null;
  setGuidePick: (v: number | null) => void;
  focus: number | null;
  setFocus: (v: number | null) => void;
  onChange: (fx: Fx[], history?: boolean) => void;
  redraw: () => void;
  /** Familles d'effets montrées par cette section (Transformations, Revêtement). */
  groups: FxGroup[];
  title: string;
  icon: string;
}) {
  const list = layer.fx ?? [];
  const inGroup = (x: Fx) => groups.includes(fxOf(x.id)?.group as FxGroup);
  const mine = list.filter(inGroup);
  const lastMine = list.reduce((k, x, i) => (inGroup(x) ? i : k), -1);
  const curIdx = focus !== null && list[focus] && inGroup(list[focus]!) ? focus : lastMine;
  const cur = curIdx >= 0 ? list[curIdx] : undefined;
  const def = fxOf(cur?.id);
  const [tick, bump] = useState(0);
  // aperçus : l'effet ajouté à ceux déjà posés (ou seul s'il y est déjà)
  const thumbs = useMemo(() => {
    if (!pick) return null;
    const out: Partial<Record<FxId, string>> = {};
    const reload = () => bump((n) => n + 1);
    for (const d of FX.filter((x) => groups.includes(x.group))) {
      const on = list.some((x) => x.id === d.id);
      out[d.id] = fxPreview(layer, doc, f, on ? list : [...list, newFx(d.id)], d.id, reload);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, layer, doc.guides, doc.light, doc.lamp, f, tick]);
  const tap = (id: FxId) => {
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) {
      onChange([...list, newFx(id)]);
      setFocus(list.length);
    } else setFocus(i);
    redraw();
  };
  const slots = def && cur ? fxGuides(def, cur) : [];
  const patchCur = (p: Partial<Fx>, history = true) =>
    onChange(
      list.map((x, j) => (j === curIdx ? { ...x, ...p } : x)),
      history,
    );
  return (
    <>
      <button className={`btn small fx-btn ${pick ? 'on' : ''}`} onClick={() => setPick(!pick)} title={`${title}${mine.length ? ` : ${mine.map((x) => fxOf(x.id)?.name).join(', ')}` : ''}`}>
        <Icon name={icon} />
        {mine.length > 0 && <span className="fx-count">{mine.length}</span>}
      </button>
      {pick && (
        <div className="mode-pop look-pop">
          <div className="fx-head">
            <div className="b-title">{title}</div>
            {mine.length > 0 && (
              <button
                className="fx-clear"
                onClick={() => {
                  onChange(list.filter((x) => !inGroup(x)));
                  setFocus(null);
                }}
              >
                Tout enlever
              </button>
            )}
          </div>
          <p className="fx-hint">Touche pour ajouter, puis pour choisir celui à régler. La croix retire un effet. Les effets se cumulent.</p>
          {FX_GROUPS.filter(([g]) => groups.includes(g)).map(([g, gt]) => (
            <div key={g}>
              {groups.length > 1 && <div className="fx-group">{gt}</div>}
              <div className="look-grid">
                {FX.filter((d) => d.group === g).map((d) => {
                  const i = list.findIndex((x) => x.id === d.id);
                  return (
                    <button key={d.id} className={`look-item ${i >= 0 ? 'active' : ''} ${i >= 0 && i === curIdx ? 'on' : ''}`} onClick={() => tap(d.id)}>
                      <span className="look-thumb">
                        {thumbs?.[d.id] && <img src={thumbs[d.id]} alt="" />}
                        {i >= 0 && (
                          <span
                            className="fx-check"
                            role="button"
                            title="Retirer cet effet"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChange(list.filter((_, j) => j !== i));
                              setFocus(null);
                            }}
                          >
                            ×
                          </span>
                        )}
                      </span>
                      <span className="look-name">{d.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {def &&
        cur &&
        def.slots.map((sl, i) => (
          <button
            key={`${cur.id}${i}`}
            className={`btn small guide-btn ${guidePick === i ? 'on' : ''}`}
            onClick={() => setGuidePick(guidePick === i ? null : i)}
            title={`${def.name} · ${sl.label} : ${doc.guides[slots[i]!]?.name ?? ''}`}
          >
            <span className="dot" style={{ background: swatch(doc.guides[slots[i]!]) }} />
          </button>
        ))}
      {def && cur && guidePick !== null && def.slots[guidePick] && (
        <div className="mode-pop">
          <div className="b-title">
            {def.name} · {def.slots[guidePick]!.label}
          </div>
          <div className="border-guides">
            {doc.guides.map((x, i) => (
              <button
                key={i}
                className={`sw ${slots[guidePick] === i ? 'on' : ''}`}
                title={x.name}
                style={{ background: swatch(x) }}
                onClick={() => {
                  const g = slots.slice();
                  g[guidePick] = i;
                  patchCur({ guides: g });
                  setGuidePick(null);
                }}
              />
            ))}
          </div>
        </div>
      )}
      {def && cur && <Knob label="Intensité" value={cur.amount} onChange={(v) => patchCur({ amount: Math.round(v * 100) / 100 }, false)} />}
    </>
  );
}

/** Pastille de couleur avec sa bulle de guides. */
function GuidePick({ title, value, guides, open, setOpen, onPick }: { title: string; value: number; guides: Guide[]; open: boolean; setOpen: (v: boolean) => void; onPick: (i: number) => void }) {
  return (
    <>
      <button className={`btn small guide-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} title={`${title} : ${guides[value]?.name ?? ''}`}>
        <span className="dot" style={{ background: swatch(guides[value]) }} />
      </button>
      {open && (
        <div className="mode-pop">
          <div className="b-title">{title}</div>
          <div className="border-guides">
            {guides.map((x, i) => (
              <button
                key={i}
                className={`sw ${value === i ? 'on' : ''}`}
                title={x.name}
                style={{ background: swatch(x) }}
                onClick={() => {
                  onPick(i);
                  setOpen(false);
                }}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Outil Bords : type de bord et couleurs, biseau, ombre intérieure, lueur. */
function EdgeControls({ layer: l, guides, pop, setPop, patch }: { layer: Layer; guides: Guide[]; pop: string | null; setPop: (v: string | null) => void; patch: (p: Partial<Layer>, history?: boolean) => void }) {
  const toggle = (k: string) => (v: boolean) => setPop(v ? k : null);
  const bd = l.border;
  const gl = l.glow;
  return (
    <>
      <button className={`btn small ${pop === 'type' ? 'on' : ''}`} onClick={() => setPop(pop === 'type' ? null : 'type')} title={`Bord : ${BORDER_TYPES.find((x) => x[0] === (bd?.style ?? null))![1]}`}>
        <Icon name={`border-${bd?.style ?? 'none'}`} />
      </button>
      {pop === 'type' && (
        <div className="mode-pop">
          <div className="b-title">Bord</div>
          {BORDER_TYPES.map(([st, t, hint]) => (
            <button
              key={t}
              className={`row ${(bd?.style ?? null) === st ? 'on' : ''}`}
              onClick={() => {
                patch({ border: st ? { style: st, ...borderDefaults(st, bd, guides), width: bd?.width ?? 0.012 } : undefined });
                setPop(null);
              }}
            >
              <Icon name={`border-${st ?? 'none'}`} />
              <span>{t}</span>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      )}
      {bd && (
        <>
          <GuidePick
            title={bd.style === 'double' ? 'Bord intérieur' : 'Couleur du bord'}
            value={bd.guide}
            guides={guides}
            open={pop === 'c1'}
            setOpen={toggle('c1')}
            onPick={(i) => patch({ border: { ...bd, guide: i } })}
          />
          {bd.style === 'double' && <GuidePick title="Bord extérieur" value={bd.guide2 ?? 1} guides={guides} open={pop === 'c2'} setOpen={toggle('c2')} onPick={(i) => patch({ border: { ...bd, guide2: i } })} />}
          <Knob label="Bord" value={Math.sqrt((bd.width - 0.002) / 0.198)} onChange={(v) => patch({ border: { ...bd, width: 0.002 + Math.round(v * v * 198) / 1000 } }, false)} />
          {bd.style === 'double' && <Knob label="Écart" value={(bd.gap ?? 0) / 3} onChange={(v) => patch({ border: { ...bd, gap: Math.round(v * 300) / 100 || undefined } }, false)} />}
        </>
      )}
      <Knob label="Biseau" value={l.bevel ?? 0} onChange={(v) => patch({ bevel: Math.round(v * 100) / 100 }, false)} />
      <span className="side-sep" />
      <button className={`btn small ${pop === 'glow' ? 'on' : ''}`} onClick={() => setPop(pop === 'glow' ? null : 'glow')} title={`Lueur : ${GLOW_TYPES.find((x) => x[0] === (gl?.style ?? null))![1]}`}>
        <Icon name={`glow-${gl?.style ?? 'none'}`} />
      </button>
      {pop === 'glow' && (
        <div className="mode-pop">
          <div className="b-title">Lueur</div>
          {GLOW_TYPES.map(([st, t, hint]) => (
            <button
              key={t}
              className={`row ${(gl?.style ?? null) === st ? 'on' : ''}`}
              onClick={() => {
                patch({ glow: st ? { style: st, guide: gl?.guide ?? 3, distance: gl?.distance ?? 0.1, width: gl?.width ?? 0.4 } : undefined });
                setPop(null);
              }}
            >
              <Icon name={`glow-${st ?? 'none'}`} />
              <span>{t}</span>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      )}
      {gl && (
        <>
          <GuidePick title="Couleur de la lueur" value={gl.guide} guides={guides} open={pop === 'gc'} setOpen={toggle('gc')} onPick={(i) => patch({ glow: { ...gl, guide: i } })} />
          <Knob label="Distance" center value={(gl.distance + 1) / 2} onChange={(v) => patch({ glow: { ...gl, distance: Math.round((v * 2 - 1) * 100) / 100 } }, false)} />
          <Knob label="Largeur" value={gl.width} onChange={(v) => patch({ glow: { ...gl, width: Math.round(v * 100) / 100 } }, false)} />
        </>
      )}
    </>
  );
}

