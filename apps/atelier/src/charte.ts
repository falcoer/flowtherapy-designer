import { inherited, MODE_TOKENS, resolveCharte, sameValue, tokenValue, type Charte, type CharteLevel, type CharteMode, type CharteStack, type ColorValue, type Resolved, type Token, type TokenKind, type TokenValues } from '@ftd/core';
import type { CharteField, CharteLink, Doc, Guide, Layer } from './model';
import { palettesOf, type ActivityProfile, type Campaign, type ColorRole, type Palette } from './server';
import { borderDefaults, paletteFor, ROLE_NAMES } from './targets';

/**
 * Charte de l'atelier : la marque (fiche de l'activité), la campagne et le document, résolus en cascade
 * (@ftd/core charte.ts). Un champ d'objet garde toujours sa valeur, qui sert d'instantané : le rendu ne lit qu'elle.
 * Un champ lié porte en plus son lien (Layer.tokens) ; une couleur liée, le sien (Guide.token).
 * Suivre la charte = réécrire les valeurs liées quand le jeton change ; un document gelé ne suit plus.
 */

/** Le type de jeton qu'accepte chaque champ. */
export const FIELD_KIND: Record<CharteField, TokenKind> = {
  border: 'border',
  'border.width': 'width',
  radius: 'radius',
  'text.font': 'font',
  'text.style': 'textStyle',
};
export const FIELDS = Object.keys(FIELD_KIND) as CharteField[];
/** Un champ n'accepte que les jetons de son type. */
export const accepts = (f: CharteField, kind: TokenKind) => FIELD_KIND[f] === kind;

/* ---------- marque ---------- */

const DARK = /sombre|dark|nuit/i;
/** La variante sombre de la fiche (autre que la première), d'où viennent les valeurs sombres du fond et du premier plan. */
const darkVariant = (pals: Palette[]) => pals.slice(1).find((p) => DARK.test(`${p.id} ${p.name}`));
const colorOf = (c: { hex: string; stops?: string[]; blend?: ColorValue['blend']; shape?: ColorValue['shape'] }): ColorValue =>
  c.stops && c.stops.length > 1 ? { hex: c.stops[0]!, stops: [...c.stops], ...(c.blend ? { blend: c.blend } : {}), ...(c.shape ? { shape: c.shape } : {}) } : { hex: c.hex };
export const FONT_TOKENS = [
  ['title', 'police-titres', 'Police des titres'],
  ['body', 'police-texte', 'Police du texte'],
  ['accent', 'police-accent', 'Police d’accent'],
] as const;

/**
 * Charte de la marque : les couleurs de la première variante (une par rôle, l'identifiant est le rôle), les valeurs sombres
 * du fond et du premier plan prises dans la variante sombre, les polices par usage ; puis les jetons enregistrés
 * dans la fiche (branding.charte), qui complètent ou remplacent ceux-là.
 */
/**
 * Version d'un jeton tiré de la fiche : il n'est pas enregistré comme jeton, sa version suit donc son contenu
 * (une variante retouchée dans la fiche donne une autre version, et les documents liés la suivent).
 */
function contentVersion(x: unknown): number {
  let h = 2166136261;
  for (const ch of JSON.stringify(x)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return 1 + (h % 999983);
}

export function brandCharte(p?: ActivityProfile | null): Charte {
  const pals = palettesOf(p);
  const base = pals[0];
  const dark = darkVariant(pals);
  const tokens: Token[] = [];
  const seen = new Set<string>();
  for (const c of base?.colors ?? []) {
    const role = (c.role === 'accent' ? 'principale' : c.role) as ColorRole | undefined;
    if (!role || seen.has(role)) continue;
    seen.add(role);
    const d = role === 'fond' || role === 'texte' ? dark?.colors.find((x) => x.role === role) : undefined;
    const value = colorOf(c);
    const dk = d ? colorOf(d) : undefined;
    tokens.push({ id: role, kind: 'color', name: role === 'texte' ? 'Premier plan' : c.name || ROLE_NAMES[role], value, v: contentVersion([value, dk]), ...(dk ? { dark: dk } : {}) });
  }
  const fonts = p?.branding?.fonts ?? {};
  for (const [use, id, name] of FONT_TOKENS) if (fonts[use]) tokens.push({ id, kind: 'font', name, value: fonts[use]!, v: contentVersion(fonts[use]) });
  let out: Charte = { tokens };
  for (const t of p?.branding?.charte?.tokens ?? []) {
    const i = out.tokens.findIndex((x) => x.id === t.id);
    out = { tokens: i < 0 ? [...out.tokens, t] : out.tokens.map((x, j) => (j === i ? t : x)) };
  }
  return out;
}

/** Les trois niveaux d'un document : sa marque, sa campagne, lui-même. */
export function charteStack(d: Pick<Doc, 'charte' | 'campaign'>, p?: ActivityProfile | null, campaigns?: Campaign[]): CharteStack {
  const c = d.campaign ? campaigns?.find((x) => x.id === d.campaign) : undefined;
  return { brand: brandCharte(p), campaign: c?.charte, doc: d.charte };
}
export const docCharte = (d: Pick<Doc, 'charte' | 'campaign'>, p?: ActivityProfile | null, campaigns?: Campaign[]) => resolveCharte(charteStack(d, p, campaigns));
/**
 * Mode de la publication affichée : le sien s'il est choisi, sinon sombre quand sa variante est la variante sombre de la fiche.
 * Clair par défaut.
 */
export function docMode(d: Pick<Doc, 'targets' | 'target'>, p?: ActivityProfile | null): CharteMode {
  const t = d.targets?.[d.target ?? 0];
  if (t?.mode) return t.mode;
  if (!t || !p) return 'light';
  const pal = paletteFor(t, p);
  const pals = palettesOf(p);
  return pal && pal !== pals[0] && pal === darkVariant(pals) ? 'dark' : 'light';
}

/* ---------- champs ---------- */

/** Valeur actuelle d'un champ (l'instantané), dans la forme du jeton qu'il accepte ; undefined si l'objet ne l'a pas. */
export function fieldValue(l: Layer, f: CharteField): TokenValues[TokenKind] | undefined {
  switch (f) {
    case 'border':
      return l.border ? { style: l.border.style, width: l.border.width, ...(l.border.gap ? { gap: l.border.gap } : {}) } : undefined;
    case 'border.width':
      return l.border?.width;
    case 'radius':
      return l.shape === 'rounded' || l.gen ? l.radius : undefined;
    case 'text.font':
      return l.text?.font;
    case 'text.style': {
      const t = l.text;
      if (!t) return undefined;
      return { font: t.font, weight: t.weight, italic: t.italic, ...(t.tracking !== undefined ? { tracking: t.tracking } : {}), ...(t.leading !== undefined ? { leading: t.leading } : {}) };
    }
  }
}

/** L'objet avec la valeur d'un jeton posée dans le champ (les couleurs du bord restent ou prennent celles de la charte). */
export function withField(l: Layer, f: CharteField, value: TokenValues[TokenKind], guides: Guide[]): Layer {
  switch (f) {
    case 'border': {
      const b = value as TokenValues['border'];
      const cols = borderDefaults(b.style, l.border, guides);
      const { gap: _g, ...prev } = l.border ?? { guide: cols.guide, guide2: cols.guide2 };
      return { ...l, border: { ...prev, guide: prev.guide ?? cols.guide, ...(b.style === 'double' ? { guide2: prev.guide2 ?? cols.guide2 } : {}), style: b.style as NonNullable<Layer['border']>['style'], width: b.width, ...(b.gap ? { gap: b.gap } : {}) } };
    }
    case 'border.width':
      return l.border ? { ...l, border: { ...l.border, width: value as number } } : l;
    case 'radius':
      return { ...l, radius: value as number };
    case 'text.font':
      return l.text ? { ...l, text: { ...l.text, font: value as string } } : l;
    case 'text.style': {
      if (!l.text) return l;
      const s = value as TokenValues['textStyle'];
      const { tracking: _t, leading: _l, ...rest } = l.text;
      return { ...l, text: { ...rest, font: s.font, weight: s.weight, italic: s.italic, ...(s.tracking !== undefined ? { tracking: s.tracking } : {}), ...(s.leading !== undefined ? { leading: s.leading } : {}) } };
    }
  }
}

/** Le lien vers un jeton résolu, avec le mode quand la valeur prise est la sombre. */
export const linkOf = (r: Resolved, mode: CharteMode = 'light'): CharteLink => ({ t: r.token.id, at: r.level, v: r.token.v, ...(mode === 'dark' && r.token.kind === 'color' && MODE_TOKENS.includes(r.token.id) && r.token.dark ? { m: 'dark' as const } : {}) });
/** Le lien correspond-il toujours au jeton (même niveau, même version, même mode) ? */
const sameStamp = (k: CharteLink, r: Resolved, mode: CharteMode) => {
  const l = linkOf(r, mode);
  return k.t === l.t && k.at === l.at && k.v === l.v && k.m === l.m;
};
const withoutOwn = (k: CharteLink): CharteLink => {
  const { own: _o, ...rest } = k;
  return rest;
};

/** Lie un champ à un jeton : il en reçoit la valeur (instantané) et le lien. Refusé (null) si le type ne correspond pas. */
export function linkField(l: Layer, f: CharteField, r: Resolved, mode: CharteMode, guides: Guide[]): Layer | null {
  if (!accepts(f, r.token.kind)) return null;
  const next = withField(l, f, tokenValue(r.token, mode), guides);
  return { ...next, tokens: { ...l.tokens, [f]: linkOf(r, mode) } };
}

/** Détache un champ : il garde sa valeur, redevenue libre. */
export function unlinkField(l: Layer, f: CharteField): Layer {
  if (!l.tokens?.[f]) return l;
  const { [f]: _x, ...rest } = l.tokens;
  const { tokens: _t, ...base } = l;
  return Object.keys(rest).length ? { ...base, tokens: rest } : base;
}

/* ---------- couleurs ---------- */

/** La valeur d'une couleur du document (une image n'est pas une couleur de charte). */
export function guideValue(g: Guide): ColorValue | undefined {
  if (g.type === 'color') return { hex: g.color };
  if (g.type === 'gradient') return colorOf({ hex: g.stops[0] ?? '#888888', stops: g.stops, blend: g.blend, shape: g.shape });
  return undefined;
}
/** La couleur du document qui prend une valeur de charte : son nom, son rôle et son origine restent. */
export function guideWith(g: Guide, v: ColorValue, link?: CharteLink, name?: string): Guide {
  const keep = { name: name ?? g.name, ...(g.role ? { role: g.role } : {}), ...(g.from ? { from: g.from } : {}), ...(link ? { token: link } : {}) };
  if (v.stops && v.stops.length > 1) return { type: 'gradient', stops: [...v.stops], ...(v.blend ? { blend: v.blend } : {}), ...(v.shape ? { shape: v.shape } : {}), ...keep };
  return { type: 'color', color: v.hex, ...keep };
}
/** Lie une couleur du document (et tous les objets qui l'utilisent) à un jeton couleur. */
export function linkGuide(guides: Guide[], i: number, r: Resolved, mode: CharteMode): Guide[] | null {
  const g = guides[i];
  if (!g || r.token.kind !== 'color') return null;
  return guides.map((x, j) => (j === i ? guideWith(x, tokenValue(r.token, mode) as ColorValue, linkOf(r, mode), r.token.name) : x));
}
export function unlinkGuide(guides: Guide[], i: number): Guide[] {
  return guides.map((g, j) => {
    if (j !== i || g.type === 'image' || !g.token) return g;
    const { token: _t, ...rest } = g;
    return rest as Guide;
  });
}

/* ---------- suivre, geler ---------- */

/** Un lien dont le jeton a changé depuis l'instantané. */
export interface StaleLink {
  /** objet (absent : une couleur du document) */
  layer?: string;
  /** publication non affichée qui tient l'objet */
  pub?: number;
  field?: CharteField;
  guide?: number;
  token: string;
  level: CharteLevel;
  from: unknown;
  to: unknown;
}

const allLayers = (d: Doc): Array<{ l: Layer; pub?: number }> => [...d.layers.map((l) => ({ l })), ...(d.pubs ?? []).flatMap((p, i) => (p ? p.layers.map((l) => ({ l, pub: i })) : []))];

/** Les liens qui ne correspondent plus à la charte (valeur différente, retouches du document exceptées). Un jeton disparu garde son instantané, sans alerte. */
export function staleLinks(d: Doc, res: Map<string, Resolved>, mode: CharteMode = docMode(d)): StaleLink[] {
  const out: StaleLink[] = [];
  d.guides.forEach((g, i) => {
    const k = g.type !== 'image' ? g.token : undefined;
    const r = k && !k.own ? res.get(k.t) : undefined;
    if (!r || r.token.kind !== 'color') return;
    const to = tokenValue(r.token, mode);
    const from = guideValue(g);
    if (!sameValue(from, to)) out.push({ guide: i, token: r.token.id, level: r.level, from, to });
  });
  for (const { l, pub } of allLayers(d))
    for (const f of FIELDS) {
      const k = l.tokens?.[f];
      const r = k && !k.own ? res.get(k.t) : undefined;
      if (!r || !accepts(f, r.token.kind)) continue;
      const to = tokenValue(r.token, mode);
      const from = fieldValue(l, f);
      if (!sameValue(from, to)) out.push({ layer: l.id, ...(pub !== undefined ? { pub } : {}), field: f, token: r.token.id, level: r.level, from, to });
    }
  return out;
}

/**
 * Une valeur liée qui ne correspond plus à son jeton : si le jeton n'a pas bougé depuis l'instantané (même niveau,
 * version et mode), c'est le document qui l'a retouchée (`own`) ; sinon c'est la charte qui a changé, et la valeur suit.
 */
type Verdict = 'same' | 'own' | 'follow';
function verdict(k: CharteLink, r: Resolved, mode: CharteMode, value: unknown, force: boolean): Verdict {
  const to = tokenValue(r.token, mode);
  if (k.own && !force) return 'same';
  if (sameValue(value, to)) return sameStamp(k, r, mode) && !k.own ? 'same' : 'follow';
  if (sameStamp(k, r, mode) && !force) return 'own';
  return 'follow';
}

/**
 * Suit la charte : chaque valeur liée prend celle du jeton résolu, chaque lien sa version ; une valeur retouchée sur le
 * document est marquée comme telle et ne suit plus. Un document gelé ne bouge pas, sauf mise à jour demandée (`force`,
 * qui reprend aussi les retouches). Sans changement, le même document revient (rien à enregistrer).
 */
export function syncDoc(d: Doc, res: Map<string, Resolved>, opts: { mode?: CharteMode; force?: boolean } = {}): Doc {
  if (d.frozen && !opts.force) return d;
  const force = !!opts.force;
  const mode = opts.mode ?? docMode(d);
  let changed = false;
  const guides = d.guides.map((g) => {
    const k = g.type !== 'image' ? g.token : undefined;
    const r = k ? res.get(k.t) : undefined;
    if (!k || !r || r.token.kind !== 'color') return g;
    const v = verdict(k, r, mode, guideValue(g), force);
    if (v === 'same') return g;
    changed = true;
    if (v === 'own') return { ...g, token: { ...k, own: true } } as Guide;
    return guideWith(g, tokenValue(r.token, mode) as ColorValue, linkOf(r, mode), r.token.name);
  });
  const follow = (l: Layer): Layer => {
    if (!l.tokens) return l;
    let x = l;
    for (const f of FIELDS) {
      const k = l.tokens[f];
      const r = k ? res.get(k.t) : undefined;
      if (!k || !r || !accepts(f, r.token.kind)) continue;
      const v = verdict(k, r, mode, fieldValue(x, f), force);
      if (v === 'same') continue;
      if (v === 'own') x = { ...x, tokens: { ...x.tokens, [f]: { ...k, own: true } } };
      else x = { ...withField(x, f, tokenValue(r.token, mode), guides), tokens: { ...x.tokens, [f]: linkOf(r, mode) } };
    }
    if (x !== l) changed = true;
    return x;
  };
  const layers = d.layers.map(follow);
  const pubs = d.pubs?.map((p) => (p ? { ...p, layers: p.layers.map(follow) } : p));
  if (!changed) return d;
  return { ...d, guides, layers, ...(pubs ? { pubs } : {}) };
}

/** Revenir à la valeur héritée : la retouche du document est oubliée (la prochaine synchronisation reprend le jeton). */
export function revertField(l: Layer, f: CharteField): Layer {
  const k = l.tokens?.[f];
  return k?.own ? { ...l, tokens: { ...l.tokens, [f]: { ...withoutOwn(k), v: -1 } } } : l;
}
export function revertGuide(guides: Guide[], i: number): Guide[] {
  return guides.map((g, j) => (j === i && g.type !== 'image' && g.token?.own ? ({ ...g, token: { ...withoutOwn(g.token), v: -1 } } as Guide) : g));
}

/** Gèle le document (à la publication) : il ne suit plus la charte. */
export const freezeDoc = (d: Doc, at = new Date().toISOString()): Doc => (d.frozen ? d : { ...d, frozen: at });
export function unfreezeDoc(d: Doc): Doc {
  if (!d.frozen) return d;
  const { frozen: _f, ...rest } = d;
  return rest;
}

/** D'où vient la valeur d'un champ lié : le niveau qui la donne, et s'il en surcharge un autre. Undefined : valeur libre. */
export function fieldOrigin(l: Layer, f: CharteField, res: Map<string, Resolved>): Resolved | undefined {
  const k = l.tokens?.[f];
  return k ? res.get(k.t) : undefined;
}
export { inherited };

/**
 * Lie les couleurs de variante d'un nouveau document (celles qui ont un rôle) aux jetons du même nom : l'affiche
 * prend et suit la charte sans qu'on ouvre le panneau. Une couleur déjà liée ou sans jeton reste telle quelle.
 */
export function linkRoles(guides: Guide[], res: Map<string, Resolved>, mode: CharteMode = 'light'): Guide[] {
  return guides.map((g) => {
    if (g.type === 'image' || g.token || !g.role) return g;
    const r = res.get(g.role === 'accent' ? 'principale' : g.role);
    if (!r || r.token.kind !== 'color') return g;
    return guideWith(g, tokenValue(r.token, mode) as ColorValue, linkOf(r, mode), r.token.name);
  });
}
