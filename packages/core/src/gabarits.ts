/**
 * Gabarits de mise en page : des emplacements nommés par leur rôle (titre, infos, image, zone calme,
 * signature), posés en fractions d'un cadre (la zone d'intérêt, la marge ou la page entière) pour une
 * famille de formats (très haut, haut, carré, large, bandeau). Les gabarits vivent en base (table
 * `gabarits`) ; ceux d'ici sont les gabarits de départ, versés une fois dans une base vide et repris
 * par l'atelier hors ligne.
 */

export const ZONE_ROLES = ['titre', 'infos', 'image', 'calme', 'signature'] as const;
export type ZoneRole = (typeof ZONE_ROLES)[number];
export const ROLE_NAMES: Record<ZoneRole, string> = { titre: 'Titre', infos: 'Infos', image: 'Image', calme: 'Zone calme', signature: 'Signature' };

/** Cadre dans lequel un emplacement est mesuré. */
export type ZoneFrame = 'zone' | 'marge' | 'page';

export interface GabaritZone {
  role: ZoneRole;
  frame: ZoneFrame;
  /** Rectangle en fractions du cadre : coin haut gauche, largeur, hauteur. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export const RATIO_FAMILIES = [
  { id: 'tres-haut', name: 'Très haut', min: 0, max: 0.62 },
  { id: 'haut', name: 'Haut', min: 0.62, max: 0.9 },
  { id: 'carre', name: 'Carré', min: 0.9, max: 1.12 },
  { id: 'large', name: 'Large', min: 1.12, max: 2.2 },
  { id: 'bandeau', name: 'Bandeau', min: 2.2, max: 100 },
] as const;
export type RatioFamily = (typeof RATIO_FAMILIES)[number]['id'];

/** Famille d'un format, d'après son rapport largeur / hauteur. */
export function familyOf(f: { width: number; height: number }): RatioFamily {
  const r = f.width / f.height;
  return (RATIO_FAMILIES.find((x) => r >= x.min && r < x.max) ?? RATIO_FAMILIES[2]).id;
}

/** Réglages d'un gabarit, propres à la publication qui l'applique. */
export interface GabaritParams {
  /** Part du titre le long de l'axe du gabarit (0,6..1,6 ; 1 = celle dessinée). */
  title?: number;
  /** Miroir le long de l'axe (image en bas au lieu d'en haut, à droite au lieu de gauche). */
  mirror?: boolean;
  /** Zone calme gardée (vraie par défaut). */
  calm?: boolean;
  /** Alignement des textes. */
  align?: 'left' | 'center' | 'right';
}

export interface Gabarit {
  id: string;
  name: string;
  family: RatioFamily;
  /** Axe le long duquel les emplacements s'empilent : la part du titre et le miroir jouent sur lui. */
  axis: 'x' | 'y';
  zones: GabaritZone[];
  /** Réglages proposés d'office. */
  params?: GabaritParams;
  /** Monte à chaque changement : une publication sur une version d'avant se voit proposer la nouvelle. */
  version: number;
  /** Global (administrateurs du site) ou d'une marque (équipe). */
  scope?: 'global' | 'team';
  team?: string;
  updated?: string;
  by?: string;
}

/** Gabarit appliqué à une publication : lequel, en quelle version, avec quels réglages. */
export interface LayoutRef {
  id: string;
  v: number;
  p?: GabaritParams;
}

const z = (role: ZoneRole, frame: ZoneFrame, x: number, y: number, w: number, h: number): GabaritZone => ({ role, frame, x, y, w, h });

export const SEED_GABARITS: Gabarit[] = [
  {
    id: 'colonne-image-haut',
    name: 'Image en haut',
    family: 'tres-haut',
    axis: 'y',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 0.5), z('titre', 'zone', 0, 0.44, 1, 0.18), z('infos', 'zone', 0, 0.66, 1, 0.22), z('signature', 'zone', 0.3, 0.92, 0.4, 0.08)],
  },
  {
    id: 'colonne-image-fond',
    name: 'Image en fond',
    family: 'tres-haut',
    axis: 'y',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 1), z('titre', 'zone', 0, 0, 1, 0.24), z('calme', 'marge', 0, 0.3, 1, 0.36), z('infos', 'zone', 0, 0.72, 1, 0.2), z('signature', 'zone', 0.3, 0.93, 0.4, 0.07)],
  },
  {
    id: 'haut-image-haut',
    name: 'Image en haut',
    family: 'haut',
    axis: 'y',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 0.56), z('titre', 'zone', 0, 0.5, 1, 0.2), z('infos', 'zone', 0, 0.73, 1, 0.18), z('signature', 'zone', 0.35, 0.93, 0.3, 0.07)],
  },
  {
    id: 'haut-titre-tete',
    name: 'Titre en tête',
    family: 'haut',
    axis: 'y',
    version: 1,
    zones: [z('titre', 'zone', 0, 0, 1, 0.2), z('image', 'marge', 0, 0.24, 1, 0.5), z('infos', 'zone', 0, 0.78, 0.7, 0.22), z('signature', 'zone', 0.75, 0.84, 0.25, 0.16)],
  },
  {
    id: 'carre-image-fond',
    name: 'Image en fond',
    family: 'carre',
    axis: 'y',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 1), z('titre', 'zone', 0, 0, 1, 0.28), z('calme', 'marge', 0.1, 0.34, 0.8, 0.3), z('infos', 'zone', 0, 0.7, 0.75, 0.3), z('signature', 'zone', 0.8, 0.86, 0.2, 0.14)],
  },
  {
    id: 'carre-moitie',
    name: 'Moitié image',
    family: 'carre',
    axis: 'x',
    version: 1,
    zones: [z('image', 'page', 0, 0, 0.5, 1), z('titre', 'zone', 0.56, 0, 0.44, 0.4), z('infos', 'zone', 0.56, 0.45, 0.44, 0.38), z('signature', 'zone', 0.56, 0.88, 0.44, 0.12)],
  },
  {
    id: 'large-image-gauche',
    name: 'Image à gauche',
    family: 'large',
    axis: 'x',
    version: 1,
    zones: [z('image', 'page', 0, 0, 0.5, 1), z('titre', 'zone', 0.56, 0.02, 0.44, 0.42), z('infos', 'zone', 0.56, 0.5, 0.44, 0.34), z('signature', 'zone', 0.56, 0.88, 0.3, 0.12)],
  },
  {
    id: 'large-image-fond',
    name: 'Image en fond',
    family: 'large',
    axis: 'x',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 1), z('titre', 'zone', 0, 0, 0.58, 0.42), z('infos', 'zone', 0, 0.58, 0.58, 0.3), z('calme', 'marge', 0.64, 0.1, 0.36, 0.8), z('signature', 'zone', 0.8, 0.86, 0.2, 0.14)],
  },
  {
    id: 'bandeau-ligne',
    name: 'En ligne',
    family: 'bandeau',
    axis: 'x',
    version: 1,
    zones: [z('image', 'page', 0, 0, 0.34, 1), z('titre', 'zone', 0.36, 0, 0.38, 1), z('infos', 'zone', 0.78, 0, 0.22, 0.72), z('signature', 'zone', 0.78, 0.78, 0.22, 0.22)],
  },
  {
    id: 'bandeau-image-fond',
    name: 'Image en fond',
    family: 'bandeau',
    axis: 'x',
    version: 1,
    zones: [z('image', 'page', 0, 0, 1, 1), z('titre', 'zone', 0, 0, 0.56, 1), z('infos', 'zone', 0.62, 0, 0.38, 0.75), z('signature', 'zone', 0.62, 0.8, 0.38, 0.2)],
  },
];

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

function cleanParams(raw: unknown): GabaritParams | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const p: GabaritParams = {};
  if (typeof r.title === 'number') p.title = num(r.title, 0.6, 1.6, 1);
  if (typeof r.mirror === 'boolean') p.mirror = r.mirror;
  if (typeof r.calm === 'boolean') p.calm = r.calm;
  if (r.align === 'left' || r.align === 'center' || r.align === 'right') p.align = r.align;
  return Object.keys(p).length ? p : undefined;
}

/** Un gabarit reçu (éditeur, base) ramené à une forme sûre ; lève une erreur s'il n'a pas d'identifiant, de nom ou d'emplacement. */
export function cleanGabarit(raw: unknown): Gabarit {
  if (!raw || typeof raw !== 'object') throw new Error('Gabarit illisible');
  const r = raw as Record<string, unknown>;
  const id = String(r.id ?? '');
  if (!ID.test(id)) throw new Error(`Identifiant de gabarit invalide : ${id}`);
  const name = String(r.name ?? '').trim().slice(0, 60);
  if (!name) throw new Error('Nom du gabarit manquant');
  const family = RATIO_FAMILIES.some((x) => x.id === r.family) ? (r.family as RatioFamily) : 'carre';
  const zones: GabaritZone[] = [];
  for (const q of Array.isArray(r.zones) ? r.zones.slice(0, 12) : []) {
    if (!q || typeof q !== 'object') continue;
    const o = q as Record<string, unknown>;
    if (!ZONE_ROLES.includes(o.role as ZoneRole) || zones.some((x) => x.role === o.role)) continue;
    const frame: ZoneFrame = o.frame === 'page' || o.frame === 'marge' ? o.frame : 'zone';
    const x = num(o.x, 0, 1, 0);
    const y = num(o.y, 0, 1, 0);
    zones.push({ role: o.role as ZoneRole, frame, x, y, w: num(o.w, 0.02, 1 - x + 1e-6, 1 - x), h: num(o.h, 0.02, 1 - y + 1e-6, 1 - y) });
  }
  if (!zones.length) throw new Error('Gabarit sans emplacement');
  const g: Gabarit = { id, name, family, axis: r.axis === 'x' ? 'x' : 'y', zones, version: Math.max(1, Math.floor(num(r.version, 1, 1e6, 1))) };
  const params = cleanParams(r.params);
  if (params) g.params = params;
  if (r.scope === 'team' && typeof r.team === 'string') [g.scope, g.team] = ['team', r.team];
  if (typeof r.updated === 'string') g.updated = r.updated;
  if (typeof r.by === 'string') g.by = r.by;
  return g;
}

export const cleanLayoutRef = (raw: unknown): LayoutRef | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return undefined;
  const p = cleanParams(r.p);
  return { id: r.id, v: Math.max(1, Math.floor(num(r.v, 1, 1e6, 1))), ...(p ? { p } : {}) };
};

/** Rectangle sur la page, en fractions (0..1) de sa largeur et de sa hauteur. */
export interface PageRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Cadres d'une page : la zone d'intérêt et la marge, en fractions des bords (gauche, droite, haut, bas). */
export interface PageFrames {
  zone: { l: number; r: number; t: number; b: number };
  marge: { l: number; r: number; t: number; b: number };
}

/**
 * Les emplacements d'un gabarit sur une page, réglages compris : la part du titre étire le titre le long
 * de l'axe et resserre ce qui suit, le miroir retourne l'axe, la zone calme peut disparaître.
 */
export function placedZones(g: Gabarit, params: GabaritParams | undefined, frames: PageFrames): Array<GabaritZone & { rect: PageRect }> {
  const p = { ...g.params, ...params };
  const k = p.title ?? 1;
  const ax = g.axis;
  const t = g.zones.find((q) => q.role === 'titre');
  const ts = t ? (ax === 'x' ? t.x : t.y) : 0;
  const te0 = t ? ts + (ax === 'x' ? t.w : t.h) : 0;
  const te = t ? Math.min(0.95, ts + (te0 - ts) * k) : 0;
  // fonction continue de l'axe : [0, ts] fixe, [ts, te0] → [ts, te], [te0, 1] → [te, 1]
  const map = (v: number) => {
    if (!t || Math.abs(k - 1) < 1e-6 || v <= ts) return v;
    if (v <= te0) return ts + ((v - ts) * (te - ts)) / (te0 - ts || 1);
    return te + ((v - te0) * (1 - te)) / (1 - te0 || 1);
  };
  const out: Array<GabaritZone & { rect: PageRect }> = [];
  for (const q of g.zones) {
    if (q.role === 'calme' && p.calm === false) continue;
    let [a0, a1] = ax === 'x' ? [q.x, q.x + q.w] : [q.y, q.y + q.h];
    [a0, a1] = [map(a0), map(a1)];
    if (p.mirror) [a0, a1] = [1 - a1, 1 - a0];
    const [x0, x1, y0, y1] = ax === 'x' ? [a0, a1, q.y, q.y + q.h] : [q.x, q.x + q.w, a0, a1];
    const fr = q.frame === 'page' ? { l: 0, r: 0, t: 0, b: 0 } : q.frame === 'marge' ? frames.marge : frames.zone;
    const W = 1 - fr.l - fr.r;
    const H = 1 - fr.t - fr.b;
    out.push({ ...q, rect: { x0: fr.l + x0 * W, x1: fr.l + x1 * W, y0: fr.t + y0 * H, y1: fr.t + y1 * H } });
  }
  return out;
}

/** Sortes d'objets qu'un emplacement accepte. */
export const ROLE_KINDS: Record<ZoneRole, string[]> = {
  titre: ['text'],
  infos: ['text'],
  image: ['photo', 'shape', 'support'],
  calme: [],
  signature: ['text', 'photo', 'shape'],
};
export const roleFits = (role: ZoneRole, kind: string) => ROLE_KINDS[role].includes(kind);
/** Emplacements qui ne prennent qu'un objet : y en poser un second les échange. */
export const SINGLE_ROLES: ZoneRole[] = ['titre', 'image', 'signature'];

/** Ce que le rangement sait d'un objet : sa sorte, sa boîte (unités du format), son rôle choisi, s'il a des champs. */
export interface LayoutItemIn {
  id: string;
  kind: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
  /** Rôle choisi : un emplacement, null = libre (le rangement n'y touche pas), absent = à deviner. */
  role?: ZoneRole | null;
  fields?: boolean;
}

/**
 * Rôles devinés pour les objets qui n'en ont pas : le plus grand texte sans champ devient le titre,
 * les textes à champs et les autres vont aux infos, la plus grande image au fond, une petite image en signature.
 */
export function guessRoles(items: LayoutItemIn[], format: { width: number; height: number }): Map<string, ZoneRole | null> {
  const out = new Map<string, ZoneRole | null>();
  const area = format.width * format.height;
  const free = items.filter((i) => i.role === undefined);
  for (const i of items) if (i.role !== undefined) out.set(i.id, i.role);
  const taken = (r: ZoneRole) => [...out.values()].includes(r);
  const texts = free.filter((i) => i.kind === 'text').sort((a, b) => b.h - a.h);
  const title = taken('titre') ? undefined : (texts.find((i) => !i.fields) ?? texts[0]);
  for (const i of texts) out.set(i.id, i === title ? 'titre' : 'infos');
  const pics = free.filter((i) => i.kind === 'photo').sort((a, b) => b.w * b.h - a.w * a.h);
  pics.forEach((i, n) => {
    if (n === 0 && !taken('image') && (i.w * i.h) / area > 0.08) out.set(i.id, 'image');
    else if ((i.w * i.h) / area < 0.05 && !taken('signature')) out.set(i.id, 'signature');
    else out.set(i.id, null);
  });
  for (const i of free) if (!out.has(i.id)) out.set(i.id, null);
  return out;
}

/** Nouvelle boîte d'un objet rangé, en unités du format. */
export interface LayoutBox {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  role: ZoneRole;
}

/**
 * Range les objets dans les emplacements : chaque emplacement reçoit ses objets empilés dans l'ordre,
 * réduits ensemble pour tenir (les proportions de chacun gardées) ; l'image d'un emplacement pleine page
 * le couvre, les autres tiennent dedans. Un objet sans emplacement (libre, ou rôle absent du gabarit) ne bouge pas.
 */
export function arrange(g: Gabarit, params: GabaritParams | undefined, frames: PageFrames, format: { width: number; height: number }, items: LayoutItemIn[]): LayoutBox[] {
  const roles = guessRoles(items, format);
  const p = { ...g.params, ...params };
  const zones = placedZones(g, params, frames);
  const out: LayoutBox[] = [];
  const gap = 0.04;
  for (const q of zones) {
    const mine = items.filter((i) => roles.get(i.id) === q.role && roleFits(q.role, i.kind));
    if (!mine.length) continue;
    const X0 = q.rect.x0 * format.width;
    const X1 = q.rect.x1 * format.width;
    const Y0 = q.rect.y0 * format.height;
    const Y1 = q.rect.y1 * format.height;
    const RW = X1 - X0;
    const RH = Y1 - Y0;
    if (q.role === 'image' && mine.length === 1) {
      const i = mine[0]!;
      // seule une image de fond (toute la page) la couvre en débordant ; ailleurs, rien ne la rogne : elle tient dans son emplacement
      const full = q.frame === 'page' && q.x <= 0 && q.y <= 0 && q.w >= 1 && q.h >= 1;
      const s = full ? Math.max(RW / i.w, RH / i.h) : Math.min(RW / i.w, RH / i.h);
      out.push({ id: i.id, cx: (X0 + X1) / 2, cy: (Y0 + Y1) / 2, w: i.w * s, h: i.h * s, role: q.role });
      continue;
    }
    // pile verticale : même échelle pour tous, centrée dans la hauteur, alignée selon le réglage
    const sumH = mine.reduce((a, i) => a + i.h, 0);
    const maxW = Math.max(...mine.map((i) => i.w));
    const s = Math.min(RW / maxW, RH / (sumH * (1 + gap * (mine.length - 1))));
    const between = sumH * s * gap;
    let y = (Y0 + Y1) / 2 - (sumH * s + between * (mine.length - 1)) / 2;
    const align = mine.every((i) => i.kind === 'text') ? (p.align ?? 'center') : 'center';
    for (const i of mine) {
      const w = i.w * s;
      const h = i.h * s;
      const cx = align === 'left' ? X0 + w / 2 : align === 'right' ? X1 - w / 2 : (X0 + X1) / 2;
      out.push({ id: i.id, cx, cy: y + h / 2, w, h, role: q.role });
      y += h + between;
    }
  }
  return out;
}

/** Gabarits pour un format : ceux de sa famille d'abord. */
export function gabaritsFor(all: Gabarit[], format: { width: number; height: number }): Gabarit[] {
  const fam = familyOf(format);
  return all.filter((g) => g.family === fam);
}
