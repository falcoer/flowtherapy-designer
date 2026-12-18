import { useEffect, useMemo, useState } from 'react';
import { KIND_NAMES, tokenValue, type ColorValue, type CharteLevel, type CharteMode, type Resolved, type TokenKind, type TokenValues } from '@ftd/core';
import { LEVEL_LETTER, LEVEL_OF, TokenFace, useDragOut } from './charte-ui';
import type { UiField } from './charte-fields';
import { swatch } from './color-dialog';
import { guideColor } from './model';
import type { Guide } from './model';
import type { BlockKind, ObjetEntry } from './objets';
import { ensureFont } from './text';

/*
 * La palette de la barre d'outils : une seule rangée qui réunit ce qu'on peut poser sur un objet, d'où que ça vienne :
 * la charte (marque, campagne, document : des liens, qui suivent la charte), les couleurs libres du document
 * et les blocs de la bibliothèque (couleurs, palettes, matières, vernis, bords, volumes : des copies).
 * Toucher pose sur la sélection ; glisser pose sur l'objet visé, ou sur un champ des attributs pour la charte.
 * La palette d'en haut reste celle qu'on modifie ; le tiroir de la charte (fil d'Ariane) celui où l'on règle les niveaux.
 */

export type Source = 'lib' | CharteLevel;
export type Family = 'color' | 'material' | 'varnish' | 'edge' | 'shape' | 'text';
export const SOURCES: Source[] = ['brand', 'campaign', 'doc', 'lib'];
export const SOURCE_LETTER: Record<Source, string> = { ...LEVEL_LETTER, lib: 'B' };
const SOURCE_NAME: Record<Source, string> = { brand: 'Marque', campaign: 'Campagne', doc: 'Document', lib: 'Bibliothèque' };
export const FAMILY_NAMES: Record<Family, string> = { color: 'Couleurs', material: 'Matières', varnish: 'Vernis', edge: 'Bords', shape: 'Formes', text: 'Texte' };
export const FAMILIES: Family[] = ['color', 'material', 'varnish', 'edge', 'shape', 'text'];

export const tokenFamily = (k: TokenKind): Family => (k === 'color' ? 'color' : k === 'radius' ? 'shape' : k === 'font' || k === 'textStyle' ? 'text' : 'edge');
export const blockFamily = (b: BlockKind | undefined): Family | null => (b === 'color' || b === 'palette' ? 'color' : b === 'material' ? 'material' : b === 'varnish' ? 'varnish' : b === 'edge' ? 'edge' : b === 'volume' ? 'shape' : null);

/** Un élément de la rangée : un jeton de la charte, une couleur libre du document, un bloc de la bibliothèque. */
export type BarItem =
  | { type: 'token'; key: string; source: CharteLevel; family: Family; used: boolean; r: Resolved }
  | { type: 'guide'; key: string; source: 'doc'; family: 'color'; used: boolean; i: number; g: Guide }
  | { type: 'block'; key: string; source: 'lib'; family: Family; used: false; e: ObjetEntry };

/**
 * Les éléments de la rangée, dans l'ordre : ce que le document utilise d'abord, puis la charte de la marque à la
 * page (chaque jeton à son niveau effectif), les couleurs libres du document, enfin la bibliothèque.
 * Les couleurs du document liées à un jeton ne reviennent pas : leur bulle de charte les représente.
 */
export function barItems(res: Map<string, Resolved>, used: Set<string>, guides: Guide[], blocks: ObjetEntry[], usedGuides: Set<number>): BarItem[] {
  const order = (f: Family) => FAMILIES.indexOf(f);
  const tokens: BarItem[] = [...res.values()].map((r) => ({ type: 'token', key: `t:${r.token.id}`, source: r.level, family: tokenFamily(r.token.kind), used: used.has(r.token.id), r }));
  const free: BarItem[] = guides.flatMap((g, i) => (g.type === 'image' || g.token ? [] : [{ type: 'guide' as const, key: `g:${i}`, source: 'doc' as const, family: 'color' as const, used: usedGuides.has(i), i, g }]));
  const lib: BarItem[] = blocks.flatMap((e) => {
    const family = blockFamily(e.block);
    return family ? [{ type: 'block' as const, key: `b:${e.id}`, source: 'lib' as const, family, used: false as const, e }] : [];
  });
  const lv = (s: Source) => SOURCES.indexOf(s);
  const byFamily = (a: BarItem, b: BarItem) => order(a.family) - order(b.family) || lv(a.source) - lv(b.source);
  const all = [...tokens, ...free].sort(byFamily);
  return [...all.filter((x) => x.used), ...all.filter((x) => !x.used), ...lib.sort(byFamily)];
}

export interface PaletteBarProps {
  res: Map<string, Resolved>;
  mode: CharteMode;
  used: Set<string>;
  guides: Guide[];
  /** couleurs du document qu'un objet utilise */
  usedGuides: Set<number>;
  activeGuide: number;
  blocks: ObjetEntry[];
  /** le document contribue à une campagne */
  hasCampaign: boolean;
  /** jeton touché (pose sur la sélection) ou lâché (sur un champ des attributs, ou en un point de la page) */
  onToken: (id: string, at?: { field?: UiField; x: number; y: number }) => void;
  onGuide: (i: number, at?: { x: number; y: number }) => void;
  onBlock: (e: ObjetEntry, at?: { x: number; y: number }) => void;
  /** pendant le glisser d'une bulle ou d'une couleur : où vise le doigt (x null au lâcher), et sa teinte d'aperçu */
  onAim?: (hue: string | null, x: number, y: number, kind?: TokenKind) => void;
  /** ouvrir le tiroir de la charte (réglages par niveau) */
  onCharte: () => void;
  onClose: () => void;
  /** famille montrée (onglet du tiroir du bas, partagé avec les attributs) */
  fam: 'all' | Family;
  setFam: (f: 'all' | Family) => void;
}

const SRC_KEY = 'ftd-palbar-source';
export const FAM_KEY = 'ftd-palbar-famille';
export const readKey = <T extends string>(k: string, ok: readonly string[], def: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v && ok.includes(v) ? (v as T) : def;
  } catch {
    return def;
  }
};
export const writeKey = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* stockage indisponible */
  }
};

/** La teinte d'aperçu de la cible pendant un glisser : la couleur elle-même, sinon celle de l'accent. */
function aimHue(x: BarItem, mode: CharteMode): string {
  if (x.type === 'guide') return guideColor(x.g, 0.5);
  if (x.type === 'token' && x.r.token.kind === 'color') return (tokenValue(x.r.token, mode) as ColorValue).hex;
  return '#7a5cff';
}

/** La palette de la barre d'outils : filtres par provenance (B, M, C, D) et par famille, une rangée d'éléments. */
export function PaletteBar(p: PaletteBarProps) {
  const [src, setSrcRaw] = useState<'all' | Source>(() => readKey(SRC_KEY, ['all', ...SOURCES], 'all'));
  const setSrc = (s: 'all' | Source) => (setSrcRaw(s), writeKey(SRC_KEY, s));
  const { fam, setFam } = p;
  const items = useMemo(() => barItems(p.res, p.used, p.guides, p.blocks, p.usedGuides), [p.res, p.used, p.guides, p.blocks, p.usedGuides]);
  const families = FAMILIES.filter((f) => items.some((x) => x.family === f && (src === 'all' || x.source === src)));
  const sources = SOURCES.filter((s) => s !== 'campaign' || p.hasCampaign || items.some((x) => x.source === 'campaign'));
  const shown = items.filter((x) => (src === 'all' || x.source === src) && (fam === 'all' || x.family === fam));
  const firstFree = shown.findIndex((x) => !x.used);
  const firstLib = shown.findIndex((x) => x.type === 'block');
  // les polices des bulles se chargent
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    const ids = [...p.res.values()].flatMap((r) => (r.token.kind === 'font' ? [r.token.value as string] : r.token.kind === 'textStyle' ? [(r.token.value as TokenValues['textStyle']).font] : []));
    void Promise.all(ids.map((id) => ensureFont(id))).then(() => live && bump((n) => n + 1));
    return () => void (live = false);
  }, [p.res]);
  return (
    <aside className="pal-bar" aria-label="Palette : marque, campagne, document, bibliothèque">
      <div className="pb-head">
        <div className="seg pb-src" role="group" aria-label="Provenance">
          <button className={src === 'all' ? 'on' : ''} onClick={() => setSrc('all')} title="Tout : la charte, le document et la bibliothèque">
            Tout
          </button>
          {sources.map((s) => (
            <button key={s} className={src === s ? 'on' : ''} onClick={() => setSrc(src === s ? 'all' : s)} title={`${SOURCE_NAME[s]} seulement`} aria-label={SOURCE_NAME[s]}>
              <i className={`ch-lv ch-lv-${s}`}>{SOURCE_LETTER[s]}</i>
            </button>
          ))}
        </div>
        <div className="pb-fams" role="group" aria-label="Famille">
          {(['all', ...families] as Array<'all' | Family>).map((f) => (
            <button key={f} className={`pb-fam ${fam === f ? 'on' : ''}`} onClick={() => setFam(fam === f && f !== 'all' ? 'all' : f)}>
              {f === 'all' ? 'Tout' : FAMILY_NAMES[f]}
            </button>
          ))}
        </div>
        <button className="chip pb-charte" onClick={p.onCharte} title="Régler la charte : marque, campagne, document">
          <span className="ch-crumb-icon" aria-hidden>
            <i className="ch-lv-brand" />
            <i className="ch-lv-campaign" />
            <i className="ch-lv-doc" />
          </span>
          Charte
        </button>
        <button className="ap-close" onClick={p.onClose} aria-label="Fermer la palette">
          ×
        </button>
      </div>
      <div className="ch-row pb-row">
        {shown.map((x, n) => (
          <span key={x.key} className="pb-cell">
            {n > 0 && (n === firstFree || n === firstLib) && <span className="ch-sep" aria-hidden />}
            <Item x={x} p={p} />
          </span>
        ))}
        {!shown.length && <p className="ap-hint pb-empty">{src === 'lib' ? 'Range des couleurs, matières, vernis ou bords dans la bibliothèque (glisse-les sur le ＋) : ils apparaîtront ici.' : 'Rien ici pour ce filtre.'}</p>}
      </div>
    </aside>
  );
}

function Item({ x, p }: { x: BarItem; p: PaletteBarProps }) {
  const kind: TokenKind | undefined = x.type === 'token' ? x.r.token.kind : x.type === 'guide' ? 'color' : undefined;
  const drag = useDragOut(
    kind,
    () => (x.type === 'token' ? p.onToken(x.r.token.id) : x.type === 'guide' ? p.onGuide(x.i) : p.onBlock(x.e)),
    (field, cx, cy) => {
      // lâché dans la rangée elle-même : rien
      if ((document.elementFromPoint(cx, cy) as HTMLElement | null)?.closest('.pal-bar')) return;
      if (x.type === 'token') p.onToken(x.r.token.id, { field, x: cx, y: cy });
      else if (x.type === 'guide') p.onGuide(x.i, { x: cx, y: cy });
      else p.onBlock(x.e, { x: cx, y: cy });
    },
    // la cible s'éclaire sur la page comme pour la palette d'en haut (ensemble, ou pièce seule avec Maj)
    x.type === 'block' ? undefined : (mx, my) => p.onAim?.(mx === null ? null : aimHue(x, p.mode), mx ?? 0, my, kind),
  );
  if (x.type === 'token') {
    const r = x.r;
    const over = r.overrides.length > 0;
    const tip = `${r.token.name} · ${KIND_NAMES[r.token.kind]} ${LEVEL_OF[r.level]}${over ? ` (surcharge ${r.overrides.map((l) => LEVEL_OF[l]).join(' et ')})` : ''}. Touche pour la poser sur la sélection, glisse-la sur un objet ou un champ des attributs : il la suivra`;
    return (
      <button className={`ch-bubble ${x.used ? 'used' : ''}`} {...drag} title={tip} aria-label={tip}>
        <TokenFace t={r.token} mode={p.mode} />
        <i className={`ch-lv ch-lv-${r.level} ${over ? 'over' : ''}`}>{LEVEL_LETTER[r.level]}</i>
        <span className="ch-name">{r.token.name}</span>
      </button>
    );
  }
  if (x.type === 'guide') {
    const tip = `${x.g.name} : couleur libre du document (une copie, ne suit pas la charte). Touche pour la poser sur la sélection, glisse-la sur un objet`;
    return (
      <button className={`ch-bubble pb-free ${x.i === p.activeGuide ? 'on' : ''} ${x.used ? 'used' : ''}`} {...drag} title={tip} aria-label={tip}>
        <span className="ch-face" style={{ background: swatch(x.g) }} />
        <i className="ch-lv ch-lv-doc pb-free-mark">D</i>
        <span className="ch-name">{x.g.name}</span>
      </button>
    );
  }
  const tip = `${x.e.title} : ${FAMILY_NAMES[x.family].toLowerCase()} de la bibliothèque${x.e.section ? ` (« ${x.e.section} »)` : ''}. Touche pour la donner à la sélection, glisse-la sur un objet (une copie)`;
  return (
    <button className="ch-bubble pb-lib" {...drag} title={tip} aria-label={tip}>
      <span className="ch-face pb-thumb">{x.e.thumb ? <img src={x.e.thumb} alt="" draggable={false} /> : null}</span>
      <i className="ch-lv ch-lv-lib">B</i>
      <span className="ch-name">{x.e.title}</span>
    </button>
  );
}

