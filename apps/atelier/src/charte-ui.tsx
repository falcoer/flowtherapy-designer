import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CHARTE_LEVELS, dropToken, KIND_NAMES, LEVEL_NAMES, liftToken, MODE_TOKENS, putToken, tokenId, tokenValue, TOKEN_KINDS, type Charte, type CharteLevel, type CharteMode, type CharteStack, type ColorValue, type Resolved, type Token, type TokenKind, type TokenValues } from '@ftd/core';
import { canRevert, FIELD_NAMES, linkAt, uiKind, type UiField } from './charte-fields';
import { guideValue, guideWith } from './charte';
import { ColorDialog, swatch } from './color-dialog';
import type { Guide, Layer } from './model';
import { ensureFont, fontFamily, fontOf, fontsFor } from './text';

/*
 * Charte en cascade, côté écran : un seul panneau (tiroir du bas) pour les trois niveaux, une palette qui fond
 * la marque, la campagne et le document, et les champs des attributs qui reçoivent une bulle par glisser-déposer.
 * Par défaut, la charte reste discrète : on voit les bulles et on les dépose ; les réglages fins (compléter,
 * surcharger, revenir, remonter) attendent « Réglages fins ».
 */

export const LEVEL_LETTER: Record<CharteLevel, string> = { brand: 'M', campaign: 'C', doc: 'D' };
export const LEVEL_OF: Record<CharteLevel, string> = { brand: 'de la marque', campaign: 'de la campagne', doc: 'du document' };
const UPPER: Partial<Record<CharteLevel, Exclude<CharteLevel, 'doc'>>> = { doc: 'campaign', campaign: 'brand' };

/* ---------- les champs des attributs ---------- */

export type FieldAct = { type: 'link'; field: UiField; token: string } | { type: 'detach' | 'revert' | 'lift'; field: UiField; to?: Exclude<CharteLevel, 'doc'> };
export interface CharteApi {
  res: Map<string, Resolved>;
  mode: CharteMode;
  guides: Guide[];
  layer?: Layer;
  advanced: boolean;
  /** le document contribue à une campagne (on peut y remonter une valeur) */
  campaign: boolean;
  /** on peut écrire la charte de la marque (responsable de l'activité) */
  brandEdit: boolean;
  act: (a: FieldAct) => void;
}
export const CharteCtx = createContext<CharteApi | null>(null);

/** D'où vient la valeur d'un champ, en mots. */
export function originText(k: ReturnType<typeof linkAt>, r: Resolved | undefined): string {
  if (!k) return 'Valeur libre, réglée sur ce document';
  if (!r) return 'Jeton retiré de la charte : la valeur reste telle qu’elle était';
  if (k.own) return `Modifiée sur ce document (la charte dit « ${r.token.name} »)`;
  if (r.level === 'doc') return `${r.token.name} : ${r.overrides.length ? 'modifié' : 'défini'} sur ce document`;
  if (r.level === 'campaign') return `${r.token.name} : ${r.overrides.length ? 'surchargé par la campagne' : 'défini par la campagne'}`;
  return `${r.token.name} : hérité de la marque`;
}

/**
 * Un champ des attributs qui reçoit les bulles de son type : il se surligne pendant le glisser d'une bulle qui lui va,
 * porte un indicateur de lien (et son niveau), et un petit menu : d'où vient la valeur, revenir, remonter, détacher.
 */
export function CharteField({ field, children, className }: { field: UiField; children: ReactNode; className?: string }) {
  const c = useContext(CharteCtx);
  const kind = uiKind(field);
  const k = c?.layer ? linkAt(c.layer, field, c.guides) : undefined;
  const r = k ? c?.res.get(k.t) : undefined;
  return (
    <div className={`ch-field ${k ? (k.own ? 'ch-own' : 'ch-linked') : ''} ${className ?? ''}`} data-charte-field={field} data-charte-kind={kind}>
      {children}
      {c?.layer && (k || c.advanced) && <FieldBadge field={field} api={c} link={k} r={r} />}
    </div>
  );
}

/** L'indicateur seul, pour un champ dont l'élément porte lui-même ses attributs (data-charte-field, data-charte-kind). */
export function CharteBadge({ field }: { field: UiField }) {
  const c = useContext(CharteCtx);
  const k = c?.layer ? linkAt(c.layer, field, c.guides) : undefined;
  if (!c?.layer || !(k || c.advanced)) return null;
  return <FieldBadge field={field} api={c} link={k} r={k ? c.res.get(k.t) : undefined} />;
}
export const charteAttrs = (field: UiField) => ({ 'data-charte-field': field, 'data-charte-kind': uiKind(field) });

function FieldBadge({ field, api, link: k, r }: { field: UiField; api: CharteApi; link: ReturnType<typeof linkAt>; r?: Resolved }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const level = k ? (k.own ? 'doc' : (r?.level ?? k.at)) : 'doc';
  const up: Exclude<CharteLevel, 'doc'> | undefined = api.campaign && (!k || k.own || r?.level === 'doc') ? 'campaign' : api.brandEdit && (!k || k.own || r?.level !== 'brand') ? 'brand' : undefined;
  const rect = open ? btn.current?.getBoundingClientRect() : undefined;
  const run = (a: FieldAct) => {
    setOpen(false);
    api.act(a);
  };
  return (
    <>
      <button
        ref={btn}
        className={`ch-badge ch-lv-${level} ${k ? (k.own ? 'own' : 'linked') : 'free'}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        title={`${FIELD_NAMES[field]} : ${originText(k, r)}`}
        aria-label={`${FIELD_NAMES[field]} : ${originText(k, r)}`}
      >
        {k ? (k.own ? '✎' : <LinkGlyph />) : '·'}
        {k && !k.own && <i>{LEVEL_LETTER[level]}</i>}
      </button>
      {open &&
        rect &&
        createPortal(
          <div className="ch-pop" role="menu" style={{ left: Math.max(8, Math.min(window.innerWidth - 248, rect.right - 240)), bottom: Math.max(8, window.innerHeight - rect.top + 6) }} onPointerDown={(e) => e.stopPropagation()}>
            <b>{FIELD_NAMES[field]}</b>
            <p>{originText(k, r)}</p>
            {canRevert(k, r) && (
              <button role="menuitem" onClick={() => run({ type: 'revert', field })}>
                Revenir à la valeur héritée
              </button>
            )}
            {up && (
              <button role="menuitem" onClick={() => run({ type: 'lift', field, to: up })}>
                {up === 'campaign' ? 'Appliquer à toute la campagne' : 'Appliquer à toute la marque'}
              </button>
            )}
            {k && (
              <button role="menuitem" onClick={() => run({ type: 'detach', field })}>
                Détacher (valeur libre)
              </button>
            )}
            <button className="ch-pop-x" onClick={() => setOpen(false)} aria-label="Fermer">
              ×
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

const LinkGlyph = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);

/* ---------- les bulles ---------- */

const asGuide = (v: ColorValue, name = ''): Guide => guideWith({ name, type: 'color', color: v.hex }, v);

/** Le dessin d'une bulle selon son type. */
export function TokenFace({ t, mode = 'light' }: { t: Token; mode?: CharteMode }) {
  const v = tokenValue(t, mode);
  switch (t.kind) {
    case 'color':
      return <span className="ch-face" style={{ background: swatch(asGuide(v as ColorValue)) }} />;
    case 'width':
      return (
        <span className="ch-face ch-glyph">
          <i className="ch-w" style={{ height: Math.max(1, Math.min(16, (v as number) * 500)) }} />
        </span>
      );
    case 'radius':
      return (
        <span className="ch-face ch-glyph">
          <i className="ch-r" style={{ borderRadius: `${Math.round((v as number) * 2 * 100)}%` }} />
        </span>
      );
    case 'border': {
      const b = v as TokenValues['border'];
      return (
        <span className="ch-face ch-glyph">
          <i className="ch-b" style={{ borderWidth: Math.max(1, Math.min(7, b.width * 300)), borderStyle: b.style === 'double' ? 'double' : b.style === 'stamp' || b.style === 'torn' ? 'dashed' : 'solid', borderRadius: b.style === 'straight' ? 3 : '50%' }} />
        </span>
      );
    }
    case 'font':
      return (
        <span className="ch-face ch-glyph ch-aa" style={{ fontFamily: `${fontFamily(v as string)}, Inter, sans-serif` }}>
          Aa
        </span>
      );
    case 'textStyle': {
      const s = v as TokenValues['textStyle'];
      return (
        <span className="ch-face ch-glyph ch-aa" style={{ fontFamily: `${fontFamily(s.font)}, Inter, sans-serif`, fontWeight: s.weight, fontStyle: s.italic ? 'italic' : 'normal' }}>
          Ag
        </span>
      );
    }
  }
}

/** Une bulle de la palette : son dessin, son niveau (lettre et couleur), l'indicateur de surcharge ; on la tire vers un champ. */
function Bubble({ r, mode, on, slim, onTap, onDrop }: { r: Resolved; mode: CharteMode; on: boolean; slim: boolean; onTap: () => void; onDrop: (field: UiField) => void }) {
  const drag = useBubbleDrag(r.token, mode, onTap, onDrop);
  const over = r.overrides.length > 0;
  const tip = `${r.token.name} · ${KIND_NAMES[r.token.kind]} ${LEVEL_OF[r.level]}${over ? ` (surcharge ${r.overrides.map((l) => LEVEL_OF[l]).join(' et ')})` : ''}. Glisse-la sur un champ des attributs pour l’y lier`;
  return (
    <button className={`ch-bubble ${on ? 'on' : ''}`} {...drag} title={tip} aria-label={tip} aria-pressed={on}>
      <TokenFace t={r.token} mode={mode} />
      <i className={`ch-lv ch-lv-${r.level} ${over ? 'over' : ''}`}>{LEVEL_LETTER[r.level]}</i>
      {!slim && <span className="ch-name">{r.token.name}</span>}
    </button>
  );
}

/**
 * Glisser une bulle : un fantôme suit le doigt ; les champs de son type s'éclairent (les autres non) ;
 * lâchée sur l'un d'eux, il reçoit le lien. Sans mouvement, c'est un toucher.
 */
function useBubbleDrag(t: Token, _mode: CharteMode, onTap: () => void, onDrop: (field: UiField) => void) {
  return useDragOut(t.kind, onTap, (field) => field && onDrop(field));
}

/**
 * Tirer un élément d'une palette hors de sa rangée : un fantôme (le dessin `.ch-face` de l'élément) suit le doigt.
 * `kind` : les champs des attributs de ce type s'éclairent et reçoivent l'élément ; sans type, seul le point compte.
 * Au lâcher : le champ visé (s'il y en a un) et le point. Sans mouvement, c'est un toucher.
 */
export function useDragOut(kind: TokenKind | undefined, onTap: () => void, onDrop: (field: UiField | undefined, x: number, y: number) => void, onMove?: (x: number | null, y: number) => void) {
  // suivi sur la fenêtre : le glisser survit à la rangée qui se range quand les attributs s'ouvrent sous le doigt
  const st = useRef<{ x: number; y: number; ghost?: HTMLElement; hover?: HTMLElement | null; id: number; el: HTMLElement; off: () => void; pull?: number; pullEl?: HTMLElement | null } | null>(null);
  const cb = useRef({ onTap, onDrop, onMove });
  cb.current = { onTap, onDrop, onMove };
  const end = () => {
    const s = st.current;
    st.current = null;
    if (!s) return;
    s.off();
    window.clearTimeout(s.pull);
    s.pullEl?.classList.remove('ch-hover');
    if (s.ghost) cb.current.onMove?.(null, 0);
    s.ghost?.remove();
    s.hover?.classList.remove('ch-hover');
    delete document.body.dataset.charteDrag;
  };
  // démonté en plein glisser (la palette a laissé la place aux attributs) : le glisser continue
  useEffect(() => () => void (st.current && !st.current.ghost && end()), []);
  // les champs s'emboîtent (le bord entier contient son épaisseur) : le plus proche qui accepte ce type
  const fieldAt = (x: number, y: number) => {
    if (!kind) return null;
    let el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-charte-field]') ?? null;
    while (el && el.dataset.charteKind !== kind) el = el.parentElement?.closest<HTMLElement>('[data-charte-field]') ?? null;
    return el;
  };
  const move = (e: PointerEvent) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    if (!s.ghost) {
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 7) return;
      const face = s.el.querySelector('.ch-face');
      const g = document.createElement('div');
      g.className = 'ch-ghost';
      if (face) g.appendChild(face.cloneNode(true));
      document.body.appendChild(g);
      s.ghost = g;
      if (kind) document.body.dataset.charteDrag = kind;
    }
    s.ghost.style.transform = `translate(${e.clientX - 22}px, ${e.clientY - 22}px)`;
    cb.current.onMove?.(e.clientX, e.clientY);
    const h = fieldAt(e.clientX, e.clientY);
    if (h !== s.hover) {
      s.hover?.classList.remove('ch-hover');
      h?.classList.add('ch-hover');
      s.hover = h;
    }
    // tenue sur l'onglet des attributs : ils s'ouvrent, on lâche ensuite sur le champ voulu
    const pull = kind ? (document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.attr-pull:not(.open)') ?? null) : null;
    if (pull !== s.pullEl) {
      s.pullEl?.classList.remove('ch-hover');
      window.clearTimeout(s.pull);
      s.pullEl = pull;
      if (pull) {
        pull.classList.add('ch-hover');
        s.pull = window.setTimeout(() => window.dispatchEvent(new CustomEvent('ftd-open-attrs')), 450);
      }
    }
  };
  const up = (e: PointerEvent) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    const dragged = !!s.ghost;
    const h = dragged ? fieldAt(e.clientX, e.clientY) : null;
    end();
    if (!dragged) cb.current.onTap();
    else cb.current.onDrop((h?.dataset.charteField as UiField | undefined) ?? undefined, e.clientX, e.clientY);
  };
  const cancel = (e: PointerEvent) => st.current?.id === e.pointerId && end();
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      end();
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      const off = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
      };
      st.current = { x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget as HTMLElement, off };
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/* ---------- le panneau ---------- */

export interface CharteDrawerProps {
  /** les trois niveaux, la marque comprenant ce qui vient des variantes et des polices de la fiche */
  stack: CharteStack;
  /** jetons enregistrés de la marque (au-dessus de ceux tirés des variantes) */
  storedBrand?: Charte;
  names: { brand: string; campaign?: string; doc: string };
  canEdit: Record<CharteLevel, boolean>;
  used: Set<string>;
  mode: CharteMode;
  /** le panneau des attributs est ouvert : une seule rangée de bulles, au-dessus de lui */
  slim: boolean;
  advanced: boolean;
  setAdvanced: (on: boolean) => void;
  level: CharteLevel;
  setLevel: (l: CharteLevel) => void;
  onSave: (level: CharteLevel, next: Charte | undefined) => void;
  /** une bulle lâchée sur un champ des attributs */
  onDropField: (field: UiField, token: string) => void;
  /** toucher une bulle sans panneau des attributs : la poser sur l'objet choisi (sa teinte, sa police…) */
  frozen?: string;
  stale: number;
  onFreeze: (on: boolean) => void;
  onUpdate: () => void;
  onClose: () => void;
}

type Filter = 'all' | CharteLevel;
const FILTER_KEY = 'ftd-charte-filtre';

/** Valeur de départ d'un jeton ajouté. */
function seed(kind: TokenKind): TokenValues[TokenKind] {
  const font = fontsFor('compositions')[0]?.id ?? 'inter';
  switch (kind) {
    case 'color':
      return { hex: '#888888' };
    case 'width':
      return 0.01;
    case 'radius':
      return 0.12;
    case 'border':
      return { style: 'round', width: 0.01 };
    case 'font':
      return font;
    case 'textStyle':
      return { font, weight: 400, italic: false };
  }
}

/** Le panneau de la charte : même composant pour la marque, la campagne et le document. */
export function CharteDrawer(p: CharteDrawerProps) {
  const [filter, setFilterRaw] = useState<Filter>(() => {
    try {
      const f = localStorage.getItem(FILTER_KEY);
      return f === 'brand' || f === 'campaign' || f === 'doc' ? f : 'all';
    } catch {
      return 'all';
    }
  });
  const setFilter = (f: Filter) => {
    setFilterRaw(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* stockage indisponible */
    }
  };
  // ce que montre le niveau choisi : l'héritage cumulé jusqu'à lui (la marque seule, la marque et la campagne, tout)
  const upTo = CHARTE_LEVELS.slice(0, CHARTE_LEVELS.indexOf(p.level) + 1);
  const res = useMemo(() => {
    const out = new Map<string, Resolved>();
    for (const level of upTo)
      for (const token of p.stack[level]?.tokens ?? []) {
        const prev = out.get(token.id);
        if (prev && prev.token.kind !== token.kind) continue;
        out.set(token.id, { token, level, overrides: prev ? [...prev.overrides, prev.level] : [] });
      }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.stack, p.level]);
  const [pick, setPick] = useState<string | null>(null);
  const all = [...res.values()];
  const shown = all.filter((r) => filter === 'all' || r.level === filter || r.overrides.includes(filter));
  const used = all.filter((r) => p.used.has(r.token.id));
  // les polices des bulles se chargent
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    const ids = all.flatMap((r) => (r.token.kind === 'font' ? [r.token.value as string] : r.token.kind === 'textStyle' ? [(r.token.value as TokenValues['textStyle']).font] : []));
    void Promise.all(ids.map((id) => ensureFont(id))).then(() => live && bump((n) => n + 1));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all.length]);
  const sel = pick ? res.get(pick) : undefined;
  const stored = (l: CharteLevel) => (l === 'brand' ? p.storedBrand : p.stack[l]);
  const edit = p.canEdit[p.level];
  const bubble = (r: Resolved) => <Bubble key={r.token.id} r={r} mode={p.mode} on={pick === r.token.id} slim={p.slim} onTap={() => setPick(pick === r.token.id ? null : r.token.id)} onDrop={(f) => p.onDropField(f, r.token.id)} />;

  /** Pose (complète ou surcharge) un jeton au niveau du panneau. */
  const put = (t: Omit<Token, 'v'>) => p.onSave(p.level, putToken(stored(p.level), t, res.get(t.id)?.token));
  const add = (kind: TokenKind) => {
    const id = tokenId(`${KIND_NAMES[kind]}`, all.map((r) => r.token.id));
    p.onSave(p.level, putToken(stored(p.level), { id, kind, name: KIND_NAMES[kind], value: seed(kind) } as Omit<Token, 'v'>));
    setPick(id);
  };

  if (p.slim)
    return (
      <aside className="charte-drawer slim" aria-label="Charte">
        <span className="ch-title" title="Glisse une bulle sur un champ des attributs : il y sera lié">
          Charte
        </span>
        <div className="ch-row">
          {used.map(bubble)}
          {used.length > 0 && <span className="ch-sep" aria-hidden />}
          {shown.filter((r) => !p.used.has(r.token.id)).map(bubble)}
        </div>
        <button className="ap-close" onClick={p.onClose} aria-label="Fermer la charte">
          ×
        </button>
      </aside>
    );

  const levelTabs = CHARTE_LEVELS.map((l) => (
    <button key={l} className={`ch-tab ch-lv-${l} ${p.level === l ? 'on' : ''}`} disabled={l === 'campaign' && !p.names.campaign} onClick={() => setLevel(l)} title={l === 'campaign' && !p.names.campaign ? 'Ce document ne contribue à aucune campagne' : `Charte ${LEVEL_OF[l]} : ${l === 'brand' ? p.names.brand : l === 'campaign' ? p.names.campaign : p.names.doc}`}>
      <i className={`ch-lv ch-lv-${l}`}>{LEVEL_LETTER[l]}</i>
      <span>{l === 'brand' ? p.names.brand : l === 'campaign' ? (p.names.campaign ?? 'Campagne') : 'Document'}</span>
    </button>
  ));
  function setLevel(l: CharteLevel) {
    p.setLevel(l);
    setPick(null);
  }

  return (
    <aside className="charte-drawer" aria-label="Charte">
      <div className="ch-head">
        <nav className="ch-tabs" aria-label="Niveau de la charte">
          {levelTabs}
        </nav>
        <div className="ch-tools">
          <div className="seg ch-filter" role="group" aria-label="Filtrer par niveau">
            {(['all', ...upTo] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} title={f === 'all' ? 'Tous les niveaux' : `Seulement ce que définit ${LEVEL_OF[f as CharteLevel].replace(/^de la |^du /, (m) => (m === 'du ' ? 'le ' : 'la '))}`}>
                {f === 'all' ? 'Tout' : <i className={`ch-lv ch-lv-${f}`}>{LEVEL_LETTER[f as CharteLevel]}</i>}
              </button>
            ))}
          </div>
          <button className={`chip ${p.advanced ? 'on' : ''}`} onClick={() => p.setAdvanced(!p.advanced)} aria-pressed={p.advanced} title="Réglages fins : compléter, surcharger, revenir à l’hérité, remonter au niveau du dessus">
            Réglages fins
          </button>
          <button className="ap-close" onClick={p.onClose} aria-label="Fermer la charte">
            ×
          </button>
        </div>
      </div>
      {p.level === 'doc' && (p.frozen || p.advanced) && (
        <div className={`ch-freeze ${p.frozen ? 'on' : ''}`}>
          <label>
            <input type="checkbox" checked={!!p.frozen} onChange={(e) => p.onFreeze(e.target.checked)} />
            <span>{p.frozen ? `Gelé le ${new Date(p.frozen).toLocaleDateString('fr-FR')} : le document garde ses valeurs` : 'Geler le document (à la publication) : il garde ses valeurs même si la charte change'}</span>
          </label>
          {p.frozen && p.stale > 0 && (
            <span className="ch-warn" role="status">
              La charte a changé depuis : {p.stale} valeur{p.stale > 1 ? 's' : ''} diffère{p.stale > 1 ? 'nt' : ''}.
              <button className="chip" onClick={p.onUpdate}>
                Mettre à jour
              </button>
            </span>
          )}
        </div>
      )}
      <div className="ch-body">
        <div className="ch-grid-wrap">
          {used.length > 0 && (
            <section className="ch-used" aria-label="Ce que le document utilise">
              <h4>Utilisé ici</h4>
              <div className="ch-row">{used.map(bubble)}</div>
            </section>
          )}
          <section className="ch-grid" aria-label="Palette de la charte">
            {TOKEN_KINDS.map((kind) => {
              const list = shown.filter((r) => r.token.kind === kind);
              if (!list.length && !(p.advanced && edit)) return null;
              return (
                <div key={kind} className="ch-kind">
                  <h4>{KIND_NAMES[kind]}</h4>
                  <div className="ch-row wrap">
                    {list.map(bubble)}
                    {p.advanced && edit && (
                      <button className="ch-bubble ch-add" onClick={() => add(kind)} title={`Ajouter : ${KIND_NAMES[kind]} ${LEVEL_OF[p.level]}`} aria-label={`Ajouter ${KIND_NAMES[kind]}`}>
                        <span className="ch-face ch-glyph">＋</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {!all.length && <p className="ap-hint">La charte est vide : les couleurs de la marque viennent des variantes de la fiche de l’activité.</p>}
          </section>
        </div>
        {sel && <TokenDetail key={sel.token.id} r={sel} p={p} stored={stored} put={put} />}
        {!sel && !p.advanced && <p className="ap-hint ch-hint">Glisse une bulle sur un champ des attributs (teinte, police, bord…) : il la suit. Les réglages fins complètent ou surchargent la charte.</p>}
      </div>
    </aside>
  );
}

/** Le jeton choisi : d'où il vient, sa valeur (réglable en réglages fins), revenir et remonter. */
function TokenDetail({ r, p, stored, put }: { r: Resolved; p: CharteDrawerProps; stored: (l: CharteLevel) => Charte | undefined; put: (t: Omit<Token, 'v'>) => void }) {
  const t = r.token;
  const here = stored(p.level)?.tokens.find((x) => x.id === t.id);
  const edit = p.advanced && p.canEdit[p.level];
  const up = UPPER[p.level];
  const canLift = !!here && !!up && p.canEdit[up] && (up !== 'campaign' || !!p.names.campaign);
  // ce que donnerait le niveau sans sa propre valeur
  const inheritedFrom = r.level === p.level ? r.overrides[r.overrides.length - 1] : undefined;
  const fromVariant = p.level === 'brand' && !here && r.level === 'brand';
  const [dialog, setDialog] = useState<'light' | 'dark' | null>(null);
  const set = (value: TokenValues[TokenKind], dark?: ColorValue) => put({ id: t.id, kind: t.kind, name: t.name, value, ...(t.kind === 'color' && (dark ?? t.dark) ? { dark: dark ?? t.dark } : {}) } as Omit<Token, 'v'>);
  const origin = r.level === p.level ? (r.overrides.length ? `surcharge ${r.overrides.map((l) => LEVEL_OF[l]).join(' et ')}` : `défini ${LEVEL_OF[r.level]}`) : `hérité ${LEVEL_OF[r.level]}${r.overrides.length ? ` (qui surcharge ${r.overrides.map((l) => LEVEL_OF[l]).join(' et ')})` : ''}`;
  return (
    <div className="ch-detail">
      <div className="ch-detail-h">
        <TokenFace t={t} mode={p.mode} />
        <span>
          {edit ? <input className="gname-input" value={t.name} aria-label="Nom du jeton" onChange={(e) => put({ ...t, name: e.target.value } as Omit<Token, 'v'>)} /> : <b>{t.name}</b>}
          <small>
            {KIND_NAMES[t.kind]} · {origin} · v{t.v}
            {fromVariant ? ' · vient de la fiche de l’activité' : ''}
          </small>
        </span>
      </div>
      {edit && (
        <div className="ch-edit">
          <ValueEditor t={t} onChange={set} openColor={setDialog} />
        </div>
      )}
      {!p.advanced && (
        <button className="chip" onClick={() => p.setAdvanced(true)}>
          Réglages fins
        </button>
      )}
      {p.advanced && p.canEdit[p.level] && (
        <div className="ch-actions">
          {here && inheritedFrom && (
            <button className="chip" onClick={() => p.onSave(p.level, dropToken(stored(p.level), t.id))} title={`Retirer la valeur ${LEVEL_OF[p.level]} : celle ${LEVEL_OF[inheritedFrom]} revient`}>
              Revenir à l’hérité
            </button>
          )}
          {canLift && up && (
            <button
              className="chip"
              onClick={() => {
                const out = liftToken(stored(p.level), stored(up), t.id);
                if (!out) return;
                p.onSave(up, out.to);
                p.onSave(p.level, out.from?.tokens.length ? out.from : undefined);
              }}
            >
              {up === 'campaign' ? 'Appliquer à toute la campagne' : 'Appliquer à toute la marque'}
            </button>
          )}
          {here && !inheritedFrom && !fromVariant && (
            <button className="chip danger" onClick={() => p.onSave(p.level, dropToken(stored(p.level), t.id))}>
              Retirer
            </button>
          )}
          {!here && <small className="ch-note">Toute retouche ici surcharge la valeur {LEVEL_OF[r.level]}.</small>}
        </div>
      )}
      {dialog &&
        t.kind === 'color' &&
        createPortal(
          <ColorDialog
            className="ch-color-dialog"
            guide={asGuide(dialog === 'dark' ? (t.dark ?? (t.value as ColorValue)) : (t.value as ColorValue), t.name)}
            onChange={(g, commit) => {
              const v = guideValue(g);
              if (!v || !commit) return;
              if (dialog === 'dark') set(t.value, v);
              else set(v);
            }}
            onClose={() => setDialog(null)}
          />,
          document.body,
        )}
    </div>
  );
}

/** Réglage de la valeur d'un jeton, selon son type. */
function ValueEditor({ t, onChange, openColor }: { t: Token; onChange: (v: TokenValues[TokenKind], dark?: ColorValue) => void; openColor: (side: 'light' | 'dark') => void }) {
  const fonts = fontsFor('compositions');
  const fontPick = (value: string, set: (id: string) => void) => (
    <select className="ch-select" value={value} onChange={(e) => set(e.target.value)} style={{ fontFamily: `${fontFamily(value)}, Inter, sans-serif` }} aria-label="Police">
      {(fonts.some((f) => f.id === value) ? fonts : [fontOf(value), ...fonts]).map((f) => (
        <option key={f.id} value={f.id}>
          {f.family}
        </option>
      ))}
    </select>
  );
  switch (t.kind) {
    case 'color':
      return (
        <div className="ch-colors">
          <button className="ch-sw" style={{ background: swatch(asGuide(t.value)) }} onClick={() => openColor('light')} title="Modifier la couleur">
            <span>{MODE_TOKENS.includes(t.id) ? 'Clair' : 'Couleur'}</span>
          </button>
          {MODE_TOKENS.includes(t.id) && (
            <button className="ch-sw" style={{ background: swatch(asGuide(t.dark ?? t.value)) }} onClick={() => openColor('dark')} title="Valeur en mode sombre (fond et premier plan seulement)">
              <span>Sombre</span>
            </button>
          )}
        </div>
      );
    case 'width':
      return <Slider label="Épaisseur" value={Math.sqrt(Math.max(0, t.value - 0.002) / 0.198)} display={`${(t.value * 100).toFixed(1)} %`} onChange={(v) => onChange(0.002 + Math.round(v * v * 198) / 1000)} />;
    case 'radius':
      return <Slider label="Arrondi" value={t.value / 0.5} display={`${Math.round(t.value * 100)} %`} onChange={(v) => onChange(Math.round(v * 50) / 100)} />;
    case 'border':
      return (
        <>
          <select className="ch-select" value={t.value.style} onChange={(e) => onChange({ ...t.value, style: e.target.value })} aria-label="Allure du bord">
            {BORDER_STYLES.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <Slider label="Largeur" value={Math.sqrt(Math.max(0, t.value.width - 0.002) / 0.198)} display={`${(t.value.width * 100).toFixed(1)} %`} onChange={(v) => onChange({ ...t.value, width: 0.002 + Math.round(v * v * 198) / 1000 })} />
          {t.value.style === 'double' && <Slider label="Écart" value={(t.value.gap ?? 0) / 3} onChange={(v) => onChange({ ...t.value, gap: Math.round(v * 300) / 100 || undefined } as TokenValues['border'])} />}
        </>
      );
    case 'font':
      return fontPick(t.value, (id) => onChange(id));
    case 'textStyle':
      return (
        <>
          {fontPick(t.value.font, (font) => onChange({ ...t.value, font }))}
          <Slider label="Graisse" value={(t.value.weight - 100) / 800} display={`${t.value.weight}`} onChange={(v) => onChange({ ...t.value, weight: 100 + Math.round(v * 80) * 10 })} />
          <label className="ch-check">
            <input type="checkbox" checked={t.value.italic} onChange={(e) => onChange({ ...t.value, italic: e.target.checked })} /> Italique
          </label>
          <Slider label="Espace" value={((t.value.tracking ?? 0) + 0.1) / 0.6} display={`${Math.round((t.value.tracking ?? 0) * 100)}`} onChange={(v) => onChange({ ...t.value, tracking: Math.round((v * 0.6 - 0.1) * 100) / 100 })} />
          <Slider label="Interligne" value={((t.value.leading ?? 1.1) - 0.7) / 1.1} display={`${(t.value.leading ?? 1.1).toFixed(2)}`} onChange={(v) => onChange({ ...t.value, leading: Math.round((0.7 + v * 1.1) * 100) / 100 })} />
        </>
      );
  }
}

const BORDER_STYLES: Array<[string, string]> = [
  ['round', 'Arrondi'],
  ['straight', 'Droit'],
  ['torn', 'Déchiré'],
  ['stamp', 'Timbre'],
  ['burst', 'Explosion'],
  ['double', 'Double'],
];

function Slider({ label, value, display, onChange }: { label: string; value: number; display?: string; onChange: (v: number) => void }) {
  return (
    <label className="ch-slider">
      <span>{label}</span>
      <input type="range" min={0} max={1} step={0.005} value={Math.max(0, Math.min(1, value))} onChange={(e) => onChange(Number(e.target.value))} />
      {display && <output>{display}</output>}
    </label>
  );
}
