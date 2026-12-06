/**
 * Champs de publipostage dans les textes de la page : {date}, {lieu}, {telephone}…
 *
 * Le texte garde ses champs ({date:court:AA}) ; la page montre leur valeur, tirée de la campagne de la
 * composition (ou d'un exemple hors campagne). Un champ porte sa forme (« ven. 12 févr. », « 12/02 »…)
 * et sa casse. Une ligne dont tous les champs sont vides disparaît ; un champ vide ailleurs se montre
 * « Lieu ? » pour qu'on le voie.
 */
import type { Campaign, CampaignInput } from './server';

/** Ce que les champs savent lire : la campagne et l'activité. */
export interface FieldSource {
  name?: string;
  /** AAAA-MM-JJ */
  date?: string;
  /** HH:MM */
  time?: string;
  place?: string;
  kind?: string;
  contact?: { name?: string; phone?: string; email?: string };
  link?: string;
  activity?: string;
  /** Jour de référence pour « dans 9 jours » (AAAA-MM-JJ) ; aujourd'hui à défaut. */
  at?: string;
  /** Valeurs d'exemple (composition hors campagne). */
  example?: boolean;
}

export const fieldSource = (c: Campaign | undefined, activity?: string): FieldSource =>
  c ? { name: c.name, date: c.date, time: c.time, place: c.place, kind: c.kind, contact: c.contact, link: c.link, activity } : { ...EXAMPLE_SOURCE, activity: activity || EXAMPLE_SOURCE.activity };

/** Hors campagne : des valeurs d'exemple, remplacées dès que la composition rejoint une campagne. */
export const EXAMPLE_SOURCE: FieldSource = {
  name: 'Nom de la campagne',
  date: '2027-02-12',
  time: '20:30',
  place: 'Lieu de l’évènement',
  kind: 'concert',
  contact: { name: 'Nom du contact', phone: '0600000000', email: 'contact@exemple.fr' },
  link: 'billetterie.exemple.fr',
  activity: 'Nom de l’activité',
  at: '2027-02-03',
  example: true,
};

export type FieldCase = 'AA' | 'aa' | 'Aa';
export const CASES: FieldCase[] = ['Aa', 'AA', 'aa'];

export interface FieldDef {
  key: string;
  /** Nom du champ (pastille, liste). */
  label: string;
  /** Nom court pour le bouton d'ajout. */
  short?: string;
  /** Formes proposées ; la première ('') est la forme par défaut. */
  forms: string[];
  /** Champ que l'on peut saisir sur place quand il manque (clé de la campagne). */
  edit?: 'name' | 'date' | 'time' | 'place' | 'contact.name' | 'contact.phone' | 'contact.email' | 'link';
}

export const FIELD_DEFS: FieldDef[] = [
  { key: 'date', label: 'Date', forms: ['', 'court', 'num', 'jour', 'mois', 'semaine', 'quand', 'jours'], edit: 'date' },
  { key: 'heure', label: 'Heure', forms: ['', 'hm'], edit: 'time' },
  { key: 'lieu', label: 'Lieu', forms: [''], edit: 'place' },
  { key: 'contact', label: 'Contact', forms: [''], edit: 'contact.name' },
  { key: 'telephone', label: 'Téléphone', short: 'Tél.', forms: ['', 'intl'], edit: 'contact.phone' },
  { key: 'billetterie', label: 'Billetterie', forms: [''], edit: 'link' },
  { key: 'campagne', label: 'Campagne', forms: [''], edit: 'name' },
  { key: 'email', label: 'E-mail', forms: [''], edit: 'contact.email' },
  { key: 'activite', label: 'Activité', forms: [''] },
  { key: 'type', label: 'Type', forms: [''] },
];
/** Les champs des boutons d'ajout (les autres sont derrière « … »). */
export const MAIN_FIELDS = ['date', 'heure', 'lieu', 'contact', 'telephone', 'billetterie'];

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\s_-]+/g, '');
// anciens noms (textes de campagne) et noms naturels
const ALIASES: Record<string, [string, string?]> = {
  jour: ['date', 'semaine'],
  quand: ['date', 'quand'],
  jours: ['date', 'jours'],
  tel: ['telephone'],
  telephone: ['telephone'],
  portable: ['telephone'],
  mail: ['email'],
  email: ['email'],
  courriel: ['email'],
  lien: ['billetterie'],
  billets: ['billetterie'],
  nom: ['campagne'],
  evenement: ['campagne'],
  activite: ['activite'],
  groupe: ['activite'],
  adresse: ['lieu'],
  salle: ['lieu'],
};
export const fieldDef = (key: string) => FIELD_DEFS.find((d) => d.key === key);

export interface FieldToken {
  key: string;
  form: string;
  case?: FieldCase;
}
/** Lit l'intérieur d'un champ (« date:court:AA ») ; null si ce n'est pas un champ connu. */
export function parseToken(inner: string): FieldToken | null {
  const [k0, ...rest] = inner.split(':');
  const k = norm(k0 ?? '');
  const alias = ALIASES[k];
  const def = fieldDef(alias?.[0] ?? k);
  if (!def) return null;
  let form = alias?.[1] ?? '';
  let cs: FieldCase | undefined;
  for (const r of rest.map((x) => x.trim())) {
    if (r === 'AA' || r === 'aa' || r === 'Aa') cs = r;
    else if (def.forms.includes(norm(r))) form = norm(r);
  }
  return { key: def.key, form, ...(cs ? { case: cs } : {}) };
}
export const tokenText = (t: FieldToken) => `{${[t.key, t.form || (t.case ? '' : undefined), t.case].filter((x) => x !== undefined).join(':')}}`;

/** Un champ écrit dans le texte : {date}, {date:court}, {date:court:AA}. */
export const FIELD_RE = /\{([^{}\n]{1,40})\}/g;
/** Ce qu'on tape et qui devient un champ : {date} ou [date]. */
const TYPED_RE = /[{[]([^{}[\]\n]{1,40})[}\]]/g;

export const hasFieldTokens = (text: string) => [...text.matchAll(FIELD_RE)].some((m) => parseToken(m[1]!));

/** [date] ou {date} tapés deviennent des champs écrits {date} ; le reste ne bouge pas. */
export const normalizeTyped = (text: string) => text.replace(TYPED_RE, (all, inner: string) => (parseToken(inner) ? tokenText(parseToken(inner)!) : all));

const UTC = { timeZone: 'UTC' } as const;
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, ...UTC });
const D_LONG = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const D_SHORT = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const D_NUM = fmt({ day: '2-digit', month: '2-digit' });
const D_MONTH = fmt({ month: 'long' });
const D_WEEK = fmt({ weekday: 'long' });
const first = (s: string) => s.replace(/(^|\s)1(\s)/, '$11er$2');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function phone(raw: string, intl: boolean): string {
  const d = raw.replace(/[^\d+]/g, '');
  const fr = /^(?:\+33|0033)(\d{9})$/.exec(d)?.[1] ?? /^0(\d{9})$/.exec(d)?.[1];
  if (!fr) return raw.trim();
  const pairs = fr.slice(1).match(/\d\d/g)!.join(' ');
  return intl ? `+33 ${fr[0]} ${pairs}` : `0${fr[0]} ${pairs}`;
}
const caseOf = (s: string, c?: FieldCase) => (c === 'AA' ? s.toLocaleUpperCase('fr-FR') : c === 'aa' ? s.toLocaleLowerCase('fr-FR') : c === 'Aa' ? s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1) : s);

/** La valeur d'un champ pour cette source ('' quand la source ne la connaît pas). */
export function fieldValue(t: FieldToken, src: FieldSource): string {
  let v = '';
  const d = src.date && /^\d{4}-\d{2}-\d{2}$/.test(src.date) ? new Date(`${src.date}T00:00:00Z`) : null;
  switch (t.key) {
    case 'date': {
      if (!d) break;
      const from = /^\d{4}-\d{2}-\d{2}/.test(src.at ?? '') ? src.at!.slice(0, 10) : todayIso();
      const left = Math.round((d.getTime() - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
      v =
        t.form === 'court'
          ? first(D_SHORT.format(d))
          : t.form === 'num'
            ? D_NUM.format(d)
            : t.form === 'jour'
              ? String(d.getUTCDate())
              : t.form === 'mois'
                ? D_MONTH.format(d)
                : t.form === 'semaine'
                  ? D_WEEK.format(d)
                  : t.form === 'quand'
                    ? left > 1
                      ? `dans ${left} jours`
                      : left === 1
                        ? 'demain'
                        : left === 0
                          ? 'aujourd’hui'
                          : left === -1
                            ? 'hier'
                            : `il y a ${-left} jours`
                    : t.form === 'jours'
                      ? left < 0
                        ? ''
                        : String(left)
                      : first(D_LONG.format(d));
      break;
    }
    case 'heure': {
      const hm = /^(\d{1,2}):(\d{2})$/.exec(src.time ?? '');
      v = !hm ? (src.time ?? '') : t.form === 'hm' ? `${hm[1]!.padStart(2, '0')}:${hm[2]}` : `${Number(hm[1])}h${hm[2] === '00' ? '' : hm[2]}`;
      break;
    }
    case 'lieu':
      v = src.place ?? '';
      break;
    case 'contact':
      v = src.contact?.name ?? '';
      break;
    case 'telephone':
      v = src.contact?.phone ? phone(src.contact.phone, t.form === 'intl') : '';
      break;
    case 'email':
      v = src.contact?.email ?? '';
      break;
    case 'billetterie':
      v = (src.link ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
      break;
    case 'campagne':
      v = src.name ?? '';
      break;
    case 'activite':
      v = src.activity ?? '';
      break;
    case 'type':
      v = src.kind ?? '';
      break;
  }
  return caseOf(v.trim(), t.case);
}

/** Ce qu'un champ vide montre sur la page. */
export const missingText = (t: FieldToken) => `${fieldDef(t.key)?.label ?? t.key} ?`;

/**
 * Le texte tel que la page le montre : champs remplis, lignes dont tous les champs sont vides retirées,
 * champ vide ailleurs montré « Lieu ? ».
 */
export function resolveText(text: string, src: FieldSource): string {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const toks = [...line.matchAll(FIELD_RE)].map((m) => parseToken(m[1]!)).filter((t): t is FieldToken => !!t);
    if (toks.length && toks.every((t) => !fieldValue(t, src))) continue;
    out.push(
      line.replace(FIELD_RE, (all, inner: string) => {
        const t = parseToken(inner);
        return t ? fieldValue(t, src) || missingText(t) : all;
      }),
    );
  }
  return out.join('\n');
}

/** Les champs du texte qui n'ont pas de valeur (pour les signaler). */
export const missingIn = (text: string, src: FieldSource): FieldToken[] =>
  [...text.matchAll(FIELD_RE)].map((m) => parseToken(m[1]!)).filter((t): t is FieldToken => !!t && !fieldValue(t, src));

/** Le changement de campagne qui donne cette valeur au champ (saisie sur place d'un champ manquant). */
export function campaignPatch(key: string, value: string, c: Pick<Campaign, 'contact'>): CampaignInput | null {
  const e = fieldDef(key)?.edit;
  const v = value.trim();
  if (!e) return null;
  if (e.startsWith('contact.')) return { contact: { ...(c.contact ?? {}), [e.slice(8)]: v } };
  if (e === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  if (e === 'time' && !/^\d{1,2}:\d{2}$/.test(v)) return null;
  return { [e]: v } as CampaignInput;
}

/** Le style d'un texte avec ce que la page en montre : ses champs remplis (rien à garder sans champ). */
export function withShown<T extends { content: string; shown?: string }>(t: T, src: FieldSource): T {
  if (hasFieldTokens(t.content)) return { ...t, shown: resolveText(t.content, src) };
  if (t.shown === undefined) return t;
  const { shown: _s, ...rest } = t;
  return rest as T;
}
/** Le texte doit-il être remis à jour (champs dont la valeur a changé, ou champs retirés) ? */
export const shownStale = (t: { content: string; shown?: string }, src: FieldSource) =>
  hasFieldTokens(t.content) ? resolveText(t.content, src) !== t.shown : t.shown !== undefined;
