/**
 * Charte graphique en cascade : marque › campagne › document.
 *
 * Une charte est une liste de jetons typés (couleur, épaisseur, arrondi, bordure, police, style de texte).
 * Chaque niveau ne garde que ses ajouts et ses surcharges ; la valeur affichée se résout du plus proche
 * au plus lointain : document, sinon campagne, sinon marque.
 *
 * Clair/sombre n'est pas un système : seuls les deux jetons de mode (fond et premier plan) portent
 * une seconde valeur, `dark`, prise quand la publication est en mode sombre.
 */

export type TokenKind = 'color' | 'width' | 'radius' | 'border' | 'font' | 'textStyle';
export type CharteLevel = 'brand' | 'campaign' | 'doc';
/** Du plus lointain au plus proche : l'ordre de la cascade. */
export const CHARTE_LEVELS: readonly CharteLevel[] = ['brand', 'campaign', 'doc'];
export const LEVEL_NAMES: Record<CharteLevel, string> = { brand: 'Marque', campaign: 'Campagne', doc: 'Document' };
export const TOKEN_KINDS: readonly TokenKind[] = ['color', 'width', 'radius', 'border', 'font', 'textStyle'];
export const KIND_NAMES: Record<TokenKind, string> = { color: 'Couleur', width: 'Épaisseur', radius: 'Arrondi', border: 'Bordure', font: 'Police', textStyle: 'Style de texte' };

/** Couleur unie (hex) ou dégradé (arrêts, transition, style), comme une couleur de variante. */
export interface ColorValue {
  hex: string;
  stops?: string[];
  blend?: 'smooth' | 'soft' | 'hard';
  shape?: { mode: 'linear' | 'radial' | 'conic' | 'diamond'; repeat: number; mirror?: boolean; ellipse?: boolean };
}
/** Bordure : son allure, sa largeur (fraction du petit côté de la page), l'écart du double bord. La couleur reste un jeton couleur. */
export interface BorderValue {
  style: string;
  width: number;
  gap?: number;
}
/** Style de texte : la typographie seule ; les effets (néon, autocollant, tampon…) restent à part. */
export interface TextStyleValue {
  font: string;
  weight: number;
  italic: boolean;
  tracking?: number;
  leading?: number;
}
export interface TokenValues {
  color: ColorValue;
  /** Épaisseur du bord, en fraction du petit côté de la page. */
  width: number;
  /** Rayon des coins, en fraction du petit côté de la boîte de l'objet (0..0.5). */
  radius: number;
  border: BorderValue;
  /** Identifiant d'une police de la bibliothèque. */
  font: string;
  textStyle: TextStyleValue;
}

/**
 * Un jeton : identifiant stable (celui que les champs référencent), nom, valeur, version.
 * La version augmente à chaque changement de valeur à son niveau.
 */
export type Token<K extends TokenKind = TokenKind> = {
  [P in K]: { id: string; kind: P; name: string; value: TokenValues[P]; v: number; dark?: P extends 'color' ? ColorValue : never };
}[K];

export interface Charte {
  tokens: Token[];
}

/** Les deux jetons qui changent entre clair et sombre : le fond et le premier plan (le rôle « texte » des variantes). */
export const MODE_TOKENS: readonly string[] = ['fond', 'texte'];
export type CharteMode = 'light' | 'dark';

/** Un jeton résolu : sa valeur retenue, le niveau qui la donne, et les niveaux qui la définissent aussi (surchargés). */
export interface Resolved {
  token: Token;
  level: CharteLevel;
  /** Niveaux plus lointains qui définissent aussi ce jeton : la valeur affichée les surcharge. */
  overrides: CharteLevel[];
}
export type CharteStack = Partial<Record<CharteLevel, Charte | undefined>>;

/** Résout la cascade : chaque identifiant prend la valeur du niveau le plus proche qui le définit. L'ordre suit la marque, puis les ajouts. */
export function resolveCharte(stack: CharteStack): Map<string, Resolved> {
  const out = new Map<string, Resolved>();
  for (const level of CHARTE_LEVELS)
    for (const token of stack[level]?.tokens ?? []) {
      const prev = out.get(token.id);
      // un jeton ne change pas de type d'un niveau à l'autre : une surcharge d'un autre type est ignorée
      if (prev && prev.token.kind !== token.kind) continue;
      out.set(token.id, { token, level, overrides: prev ? [...prev.overrides, prev.level] : [] });
    }
  return out;
}

/** La valeur d'un jeton résolu dans un mode (le sombre ne concerne que les jetons de mode). */
export function tokenValue<K extends TokenKind>(t: Token<K>, mode: CharteMode = 'light'): TokenValues[K] {
  if (mode === 'dark' && t.kind === 'color' && MODE_TOKENS.includes(t.id) && t.dark) return t.dark as unknown as TokenValues[K];
  return t.value as TokenValues[K];
}

/** Valeur héritée d'un jeton à un niveau : celle que donneraient les niveaux plus lointains seuls. */
export function inherited(stack: CharteStack, level: CharteLevel, id: string): Resolved | undefined {
  const upTo = CHARTE_LEVELS.slice(0, CHARTE_LEVELS.indexOf(level));
  return resolveCharte(Object.fromEntries(upTo.map((l) => [l, stack[l]]))).get(id);
}

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Pose ou change un jeton à un niveau (compléter ou surcharger). La version dépasse celle du jeton
 * qu'il remplace, à ce niveau comme en dessous ; une valeur inchangée garde sa version.
 */
export function putToken(c: Charte | undefined, t: Omit<Token, 'v'> & { v?: number }, below?: Token): Charte {
  const tokens = c?.tokens ?? [];
  const prev = tokens.find((x) => x.id === t.id);
  if (prev && prev.kind === t.kind && sameValue(prev.value, t.value) && sameValue(prev.dark, t.dark) && prev.name === t.name) return c!;
  const v = Math.max(prev?.v ?? 0, below?.v ?? 0) + 1;
  const next = { ...t, v } as Token;
  return { tokens: prev ? tokens.map((x) => (x.id === t.id ? next : x)) : [...tokens, next] };
}

/** Retire le jeton de ce niveau : le champ revient à la valeur héritée. */
export function dropToken(c: Charte | undefined, id: string): Charte | undefined {
  if (!c?.tokens.some((x) => x.id === id)) return c;
  return { tokens: c.tokens.filter((x) => x.id !== id) };
}

/** Remonte un jeton au niveau du dessus (« appliquer à toute la campagne ») : il quitte le niveau d'origine. */
export function liftToken(from: Charte | undefined, to: Charte | undefined, id: string): { from: Charte | undefined; to: Charte } | null {
  const t = from?.tokens.find((x) => x.id === id);
  if (!t) return null;
  const prev = to?.tokens.find((x) => x.id === id);
  const { v: _v, ...rest } = t;
  return { from: dropToken(from, id), to: putToken(to, rest, prev && prev.v > t.v ? prev : t) };
}

/** Identifiant libre pour un nouveau jeton (un nom en minuscules, suffixé s'il est pris). */
export function tokenId(name: string, taken: Iterable<string>): string {
  const base =
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'jeton';
  const used = new Set(taken);
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/* ---------- nettoyage (serveur) ---------- */

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/i;
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined);
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function cleanColor(v: unknown): ColorValue | undefined {
  const c = v as Partial<ColorValue> | undefined;
  if (!c || typeof c !== 'object' || typeof c.hex !== 'string' || !HEX.test(c.hex)) return undefined;
  const stops = Array.isArray(c.stops) ? c.stops.filter((s): s is string => typeof s === 'string' && HEX.test(s)).slice(0, 8) : [];
  const blend = c.blend && ['smooth', 'soft', 'hard'].includes(c.blend) ? c.blend : undefined;
  const sh = c.shape;
  const shape =
    sh && typeof sh === 'object' && ['linear', 'radial', 'conic', 'diamond'].includes(sh.mode)
      ? { mode: sh.mode, repeat: num(sh.repeat, 1, 12) ?? 1, ...(sh.mirror ? { mirror: true } : {}), ...(sh.ellipse ? { ellipse: true } : {}) }
      : undefined;
  return { hex: c.hex.toLowerCase(), ...(stops.length > 1 ? { stops, ...(blend ? { blend } : {}), ...(shape ? { shape } : {}) } : {}) };
}

function cleanValue(kind: TokenKind, v: unknown): TokenValues[TokenKind] | undefined {
  switch (kind) {
    case 'color':
      return cleanColor(v);
    case 'width':
      return num(v, 0, 0.2);
    case 'radius':
      return num(v, 0, 0.5);
    case 'font':
      return str(v, 40) || undefined;
    case 'border': {
      const b = v as Partial<BorderValue> | undefined;
      const width = num(b?.width, 0, 0.2);
      if (!b || !str(b.style, 20) || width === undefined) return undefined;
      const gap = num(b.gap, 0, 3);
      return { style: str(b.style, 20), width, ...(gap ? { gap } : {}) };
    }
    case 'textStyle': {
      const s = v as Partial<TextStyleValue> | undefined;
      if (!s || !str(s.font, 40)) return undefined;
      const tracking = num(s.tracking, -0.5, 1);
      const leading = num(s.leading, 0.5, 3);
      return { font: str(s.font, 40), weight: Math.round(num(s.weight, 100, 900) ?? 400), italic: !!s.italic, ...(tracking !== undefined ? { tracking } : {}), ...(leading !== undefined ? { leading } : {}) };
    }
  }
}

/** Ce que le serveur garde d'une charte envoyée : jetons valides, identifiants uniques, au plus 200. */
export function cleanCharte(v: unknown): Charte | undefined {
  const list = (v as Partial<Charte> | undefined)?.tokens;
  if (!Array.isArray(list)) return undefined;
  const seen = new Set<string>();
  const tokens: Token[] = [];
  for (const raw of list.slice(0, 200)) {
    const t = raw as Partial<Token> | undefined;
    if (!t || typeof t !== 'object' || !TOKEN_KINDS.includes(t.kind as TokenKind) || typeof t.id !== 'string' || !ID.test(t.id) || seen.has(t.id)) continue;
    const value = cleanValue(t.kind!, t.value);
    if (value === undefined) continue;
    const dark = t.kind === 'color' && MODE_TOKENS.includes(t.id) ? cleanColor(t.dark) : undefined;
    seen.add(t.id);
    tokens.push({ id: t.id, kind: t.kind, name: str(t.name, 60) || t.id, value, v: Math.max(1, Math.round(num(t.v, 1, 1e9) ?? 1)), ...(dark ? { dark } : {}) } as Token);
  }
  return { tokens };
}
