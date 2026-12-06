import { useEffect, useState } from 'react';
import { RATIO_FAMILIES, ROLE_NAMES, SINGLE_ROLES, ZONE_ROLES, arrange, guessRoles, familyOf, gabaritsFor, placedZones, roleFits, type Gabarit, type GabaritParams, type LayoutBox, type LayoutItemIn, type LayoutRef, type PageFrames, type ZoneRole, type AnchorFrame, type Format } from '@ftd/core';
import { anchorFor, layerBox, marginOf, zoneOf, type Doc, type Layer } from './model';
import { pubIndex } from './pubs';
import { hasFieldTokens } from './fields';

/*
 * Gabarits de mise en page dans l'atelier : le gabarit de la publication affichée (sur sa cible, ou sur le
 * document sans liste de publications), le rangement des objets dans ses emplacements, le tiroir du fil
 * d'Ariane et la liste « Emplacement » de l'onglet Objet.
 */

/** Gabarit de la publication affichée. */
export const layoutOf = (d: Doc): LayoutRef | undefined => (d.targets?.length ? (d.targets[pubIndex(d)]?.layout ?? (d.targets.length === 1 ? d.layout : undefined)) : d.layout);

/** Le document avec un autre gabarit (ou aucun) sur la publication affichée. */
export function withLayoutRef(d: Doc, ref: LayoutRef | undefined): Doc {
  if (!d.targets?.length) return { ...d, layout: ref };
  const i = pubIndex(d);
  return { ...d, targets: d.targets.map((t, n) => (n === i ? { ...t, layout: ref } : t)) };
}

/** Cadres de la page affichée : la zone d'intérêt et la marge du document ouvert. */
export const framesOf = (f: Format): PageFrames => ({ zone: zoneOf(f), marge: marginOf(f) });

/** Les objets que le rangement considère : tout sauf les surfaces ; un objet verrouillé ou solidaire d'autres reste libre, sauf rôle choisi. */
export function itemsOf(layers: Layer[], f: Format): LayoutItemIn[] {
  return layers
    .filter((l) => l.kind !== 'surface' && l.visible)
    .map((l) => {
      const b = layerBox(l, f);
      const role = l.locked || (l.link && l.role === undefined) ? null : l.role;
      return { id: l.id, kind: l.kind, w: b.w, h: b.h, cx: b.cx, cy: b.cy, ...(role !== undefined ? { role } : {}), ...(l.text && hasFieldTokens(l.text.content) ? { fields: true } : {}) };
    });
}

/** Pose les objets rangés à leur place (boîtes en unités du format), avec le rôle de leur emplacement. */
function placeBoxes(d: Doc, boxes: LayoutBox[], g: Gabarit, params: GabaritParams | undefined, f: Format, frame: AnchorFrame): Doc {
  const m = Math.min(f.width, f.height);
  const by = new Map(boxes.map((b) => [b.id, b]));
  const align = { ...g.params, ...params }.align;
  const layers = d.layers.map((l) => {
    const b = by.get(l.id);
    if (!b) return l;
    const a = anchorFor(frame, f, b.cx, b.cy);
    const text = l.text && align && (b.role === 'titre' || b.role === 'infos') ? { ...l.text, align } : l.text;
    return { ...l, w: b.w / m, h: b.h / m, anchor: a.anchor, dx: a.dx, dy: a.dy, grip: undefined, pins: undefined, role: b.role, ...(text ? { text } : {}) };
  });
  return { ...d, layers };
}

/** Range les objets de la page dans le gabarit : chacun prend la place et le rôle de son emplacement ; le reste ne bouge pas. */
export function applyGabarit(d: Doc, g: Gabarit, params: GabaritParams | undefined, f: Format, frame: AnchorFrame): Doc {
  const boxes = arrange(g, params, framesOf(f), f, itemsOf(d.layers, f));
  return withLayoutRef(placeBoxes(d, boxes, g, params, f, frame), { id: g.id, v: g.version, ...(params && Object.keys(params).length ? { p: params } : {}) });
}

/**
 * Objets nouvellement posés sous un gabarit : chacun va dans l'emplacement qu'il élit, s'il y est seul ;
 * un emplacement déjà occupé ne bouge pas (le nouvel objet reste où il est, libre de rejoindre une place).
 */
export function seatNew(d: Doc, ids: string[], g: Gabarit, params: GabaritParams | undefined, f: Format, frame: AnchorFrame): Doc {
  const items = itemsOf(d.layers, f);
  const roles = guessRoles(items, f);
  const zones = new Set(placedZones(g, params, framesOf(f)).map((q) => q.role));
  const fresh = new Set(ids);
  const seat = items.filter((i) => {
    if (!fresh.has(i.id)) return false;
    const r = roles.get(i.id);
    return !!r && zones.has(r) && !items.some((o) => !fresh.has(o.id) && roles.get(o.id) === r);
  });
  if (!seat.length) return d;
  const boxes = arrange(g, params, framesOf(f), f, seat.map((i) => ({ ...i, role: roles.get(i.id)! })));
  return placeBoxes(d, boxes, g, params, f, frame);
}

/** Emplacement de la page qui contient un point (unités du format) et accepte cette sorte d'objet : le plus petit d'abord. */
export function zoneAt(g: Gabarit, params: GabaritParams | undefined, f: Format, kind: string, x: number, y: number): ZoneRole | undefined {
  const hits = placedZones(g, params, framesOf(f))
    .filter((q) => roleFits(q.role, kind))
    .filter((q) => x >= q.rect.x0 * f.width && x <= q.rect.x1 * f.width && y >= q.rect.y0 * f.height && y <= q.rect.y1 * f.height)
    .sort((a, b) => (a.rect.x1 - a.rect.x0) * (a.rect.y1 - a.rect.y0) - (b.rect.x1 - b.rect.x0) * (b.rect.y1 - b.rect.y0));
  return hits[0]?.role;
}

export const ROLE_COLORS: Record<ZoneRole, string> = { titre: '#c2410c', infos: '#0e7490', image: '#6d28d9', calme: '#64748b', signature: '#a16207' };

/** Les emplacements tracés sur la page (pointillés et nom), celui visé plus marqué. */
export function drawZones(ctx: CanvasRenderingContext2D, g: Gabarit, params: GabaritParams | undefined, f: Format, px: number, hot?: ZoneRole) {
  ctx.save();
  ctx.font = `600 ${11 * px}px system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  for (const q of placedZones(g, params, framesOf(f))) {
    const [x, y, w, h] = [q.rect.x0 * f.width, q.rect.y0 * f.height, (q.rect.x1 - q.rect.x0) * f.width, (q.rect.y1 - q.rect.y0) * f.height];
    const c = ROLE_COLORS[q.role];
    ctx.globalAlpha = q.role === hot ? 0.95 : 0.6;
    if (q.role === hot) {
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.12;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 0.95;
    }
    ctx.strokeStyle = c;
    ctx.lineWidth = (q.role === hot ? 2.2 : 1.3) * px;
    ctx.setLineDash(q.role === 'calme' ? [2 * px, 4 * px] : [7 * px, 4 * px]);
    ctx.strokeRect(x + px, y + px, w - 2 * px, h - 2 * px);
    ctx.setLineDash([]);
    const label = ROLE_NAMES[q.role];
    const tw = ctx.measureText(label).width + 8 * px;
    ctx.fillStyle = c;
    ctx.fillRect(x + 3 * px, y + 3 * px, tw, 16 * px);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + 7 * px, y + 5.5 * px);
  }
  ctx.restore();
}

/** Vignette d'un gabarit : la page dans ses proportions, ses emplacements en couleur. */
export function GabaritThumb({ g, params, f, frames }: { g: Gabarit; params?: GabaritParams; f: Format; frames: PageFrames }) {
  const H = 64;
  const W = Math.max(20, Math.min(140, (H * f.width) / f.height));
  return (
    <svg className="gb-thumb" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} rx={3} fill="#fff" stroke="currentColor" strokeOpacity={0.25} />
      {placedZones(g, params, frames).map((q) => (
        <rect
          key={q.role}
          x={q.rect.x0 * W + 1.5}
          y={q.rect.y0 * H + 1.5}
          width={Math.max(1, (q.rect.x1 - q.rect.x0) * W - 3)}
          height={Math.max(1, (q.rect.y1 - q.rect.y0) * H - 3)}
          rx={1.5}
          fill={ROLE_COLORS[q.role]}
          fillOpacity={q.role === 'image' ? 0.28 : q.role === 'calme' ? 0 : 0.75}
          stroke={q.role === 'calme' ? ROLE_COLORS.calme : 'none'}
          strokeDasharray="2 2"
        />
      ))}
    </svg>
  );
}

const ALIGNS: Array<[NonNullable<GabaritParams['align']>, string, string]> = [
  ['left', '⇤', 'Textes à gauche'],
  ['center', '↔', 'Textes centrés'],
  ['right', '⇥', 'Textes à droite'],
];

export interface LayoutDrawerProps {
  all: Gabarit[];
  f: Format;
  current?: LayoutRef;
  /** Applique un gabarit avec ses réglages (le rangement s'annule comme le reste). */
  onApply: (g: Gabarit, params: GabaritParams | undefined) => void;
  /** Retire le gabarit : les objets restent où ils sont. */
  onClear: () => void;
  onClose: () => void;
}

/** Tiroir « Mise en page » du fil d'Ariane : les gabarits de la famille du format, leurs réglages. */
export function LayoutDrawer(p: LayoutDrawerProps) {
  const list = gabaritsFor(p.all, p.f);
  const cur = p.current ? p.all.find((g) => g.id === p.current!.id) : undefined;
  const [params, setParams] = useState<GabaritParams>(p.current?.p ?? {});
  const [help, setHelp] = useState(false);
  // annuler, rétablir ou changer de publication : les réglages suivent ceux rangés dans le document
  const stored = JSON.stringify(p.current?.p ?? {});
  useEffect(() => setParams(p.current?.p ?? {}), [p.current?.id, p.current?.v, stored]);
  const frames = framesOf(p.f);
  const fam = RATIO_FAMILIES.find((x) => x.id === familyOf(p.f))!;
  const eff = { ...cur?.params, ...params };
  const commit = (next: GabaritParams) => {
    setParams(next);
    if (cur) p.onApply(cur, next);
  };
  const newer = cur && p.current && cur.version > p.current.v;
  return (
    <aside className="charte-drawer gb-drawer" aria-label="Mise en page">
      <div className="ch-head">
        <b className="ch-title">
          Mise en page <small>{fam.name}</small>
        </b>
        {newer && (
          <button className="chip gb-new" onClick={() => p.onApply(cur, params)} title={`Le gabarit « ${cur.name} » a changé`}>
            Nouvelle version · ranger
          </button>
        )}
        <span className="gb-sp" />
        <button className={`chip ${help ? 'on' : ''}`} onClick={() => setHelp(!help)} aria-pressed={help} aria-label="Aide">
          ?
        </button>
        <button className="ap-close" onClick={p.onClose} aria-label="Fermer la mise en page">
          ×
        </button>
      </div>
      {help && (
        <p className="gb-help">
          Un gabarit range le titre, les infos, l’image et la signature dans leurs emplacements. Le document reste libre : déplace un objet dans un autre emplacement, ou choisis-le dans l’onglet Objet. Un objet « Libre » n’est jamais rangé. Le
          rangement s’annule comme le reste.
        </p>
      )}
      <div className="gb-list" role="listbox" aria-label="Gabarits">
        <button role="option" aria-selected={!cur} className={`gb-item ${!cur ? 'on' : ''}`} onClick={p.onClear}>
          <span className="gb-none">∅</span>
          <span>Aucun</span>
        </button>
        {list.map((g) => (
          <button key={g.id} role="option" aria-selected={cur?.id === g.id} className={`gb-item ${cur?.id === g.id ? 'on' : ''}`} onClick={() => p.onApply(g, cur?.id === g.id ? params : undefined)}>
            <GabaritThumb g={g} params={cur?.id === g.id ? params : undefined} f={p.f} frames={frames} />
            <span>{g.name}</span>
          </button>
        ))}
      </div>
      {cur && (
        <div className="gb-params">
          <label className="gb-range" title="Part du titre">
            <span>Titre</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={eff.title ?? 1}
              onChange={(e) => setParams({ ...params, title: Number(e.target.value) })}
              onPointerUp={(e) => commit({ ...params, title: Number((e.target as HTMLInputElement).value) })}
              onKeyUp={(e) => commit({ ...params, title: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <button className={`chip ${eff.mirror ? 'on' : ''}`} aria-pressed={!!eff.mirror} onClick={() => commit({ ...params, mirror: !eff.mirror })} title="Miroir">
            ⇅ Miroir
          </button>
          {cur.zones.some((q) => q.role === 'calme') && (
            <button className={`chip ${eff.calm !== false ? 'on' : ''}`} aria-pressed={eff.calm !== false} onClick={() => commit({ ...params, calm: eff.calm === false })} title="Zone calme">
              Zone calme
            </button>
          )}
          <div className="seg" role="group" aria-label="Alignement des textes">
            {ALIGNS.map(([a, icon, label]) => (
              <button key={a} className={(eff.align ?? 'center') === a ? 'on' : ''} onClick={() => commit({ ...params, align: a })} title={label} aria-label={label}>
                {icon}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

/** Ce que la liste « Emplacement » de l'onglet Objet propose pour un objet. */
export interface SlotChoice {
  role: ZoneRole | null;
  label: string;
  /** Sorte d'objet refusée par l'emplacement. */
  off?: boolean;
  /** Nom de l'objet qui occupe déjà l'emplacement (le choisir échange les deux). */
  taken?: string;
}

export function slotChoices(g: Gabarit, layer: Layer, layers: Layer[]): SlotChoice[] {
  const roles = ZONE_ROLES.filter((r) => r !== 'calme' && g.zones.some((q) => q.role === r));
  return [
    ...roles.map((r) => {
      const other = SINGLE_ROLES.includes(r) ? layers.find((x) => x.id !== layer.id && x.role === r) : undefined;
      return { role: r, label: ROLE_NAMES[r], off: !roleFits(r, layer.kind), ...(other ? { taken: other.name } : {}) };
    }),
    { role: null, label: 'Libre' },
  ];
}

/**
 * Pose un objet dans un emplacement : l'occupant d'un emplacement à objet unique prend l'ancien rôle de l'objet
 * (libre s'il n'en avait pas), puis la page est rangée.
 */
export function assignSlot(d: Doc, id: string, role: ZoneRole | null, g: Gabarit | undefined, params: GabaritParams | undefined, f: Format, frame: AnchorFrame): Doc {
  const me = d.layers.find((l) => l.id === id);
  if (!me) return d;
  const was = me.role ?? null;
  const layers = d.layers.map((l) => {
    if (l.id === id) return { ...l, role };
    if (role && SINGLE_ROLES.includes(role) && l.role === role) return { ...l, role: was && roleFits(was, l.kind) ? was : null };
    return l;
  });
  const next = { ...d, layers };
  return g && role ? applyGabarit(next, g, params, f, frame) : next;
}

/** Pastille du fil d'Ariane : trois bandes, comme un gabarit. */
export function LayoutIcon() {
  return (
    <svg className="gb-crumb-icon" width={18} height={20} viewBox="0 0 18 20" aria-hidden>
      <rect x={1} y={1} width={16} height={18} rx={2.5} fill="none" stroke="currentColor" strokeWidth={1.6} />
      <rect x={3.5} y={3.5} width={11} height={6} rx={1} fill="currentColor" opacity={0.45} />
      <rect x={3.5} y={11.5} width={11} height={2} rx={1} fill="currentColor" />
      <rect x={3.5} y={15} width={7} height={1.6} rx={0.8} fill="currentColor" opacity={0.7} />
    </svg>
  );
}
