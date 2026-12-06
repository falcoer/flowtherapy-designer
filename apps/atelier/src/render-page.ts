import { resolveCharte } from '@ftd/core';
import { charteStack, docMode, staleLinks, syncDoc } from './charte';
import { docAtTarget } from './doc-views';
import { exportSize, renderDoc } from './export';
import { migrate } from './migrate';
import { formatOf, guideColor, hasZone, marginOf, setAnchorFrames, zoneOf, type Doc, type Layer } from './model';
import { pageDoc, pubIndex, type PubViews } from './pubs';
import { pageBounds } from './scene';
import { fetchCatalog, fetchMe, fetchProfile, listCampaigns, type ActivityProfile } from './server';
import { docForTarget, setCatalog } from './targets';
import { ensureFont, loadFonts, shownOf } from './text';
import { EXAMPLE_SOURCE, fieldDef, fieldSource, missingIn, resolveText, type FieldSource } from './fields';

/*
 * Page « rendu seul » (/?rendu=1) : ouverte par le serveur dans un Chromium sans tête, avec les droits
 * de la personne pour qui Claude travaille (MCP). Elle relit une composition, la rend comme l'export
 * de l'atelier, et décrit ses objets en coordonnées de page. Rien n'est enregistré.
 */

interface Job {
  /** composition (ateliers) ou objet de la bibliothèque (objets) */
  id: string;
  kind?: 'ateliers' | 'objets';
  /** publication (index dans doc.targets) ; absente : celle affichée */
  pub?: number;
  /** plus grand côté de l'image, en pixels */
  maxSide?: number;
  /** contrôles calculés (marges, taille et contraste des textes) */
  checks?: boolean;
}

let activity: ActivityProfile | null = null;
let booted: Promise<void> | null = null;
// valeurs des champs des textes : la campagne de la composition lue (exemple hors campagne)
let fieldSrc: FieldSource = EXAMPLE_SOURCE;

function boot(): Promise<void> {
  booted ??= (async () => {
    const [catalog, me] = await Promise.all([fetchCatalog().catch(() => null), fetchMe().catch(() => null)]);
    if (catalog) setCatalog(catalog);
    if (me?.team) activity = await fetchProfile(me.team.id).catch(() => null);
    await loadFonts();
  })();
  return booted;
}

// comme l'atelier : une publication qui a ses objets est montrée telle quelle (format, marges, variante), sans recalage
const views: PubViews = {
  look: (d, i) => ({ ...docForTarget(d, d.targets![i]!, activity), formatId: d.targets![i]!.format, target: i }),
  at: (d, i) => docAtTarget(d, i, activity),
};

async function readDoc(job: Job): Promise<{ title: string; updated?: string; doc: Doc }> {
  const r = await fetch(`/api/${job.kind ?? 'ateliers'}/${encodeURIComponent(job.id)}`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(r.status === 404 ? 'Composition introuvable' : `Lecture impossible (${r.status})`);
  const m = (await r.json()) as { title: string; updated?: string; doc: Doc };
  return { ...m, doc: migrate(m.doc) };
}

/** La composition telle que l'atelier l'ouvre : ses champs liés suivent la charte actuelle (sauf document gelé). */
async function openDoc(job: Job) {
  const m = await readDoc(job);
  const campaigns = await listCampaigns().catch(() => []);
  const res = resolveCharte(charteStack(m.doc, activity, campaigns));
  fieldSrc = fieldSource(campaigns.find((c) => c.id === m.doc.campaign), activity?.name);
  return { ...m, doc: syncDoc(m.doc, res, { mode: docMode(m.doc, activity) }) };
}

/** Les polices de tous les textes, toutes publications comprises. */
async function fontsOf(d: Doc) {
  const layers = [...d.layers, ...(d.pubs ?? []).flatMap((p) => p?.layers ?? [])];
  const ids = new Set(layers.map((l) => l.text?.font).filter((x): x is string => !!x));
  await Promise.all([...ids].map((id) => ensureFont(id).catch(() => {})));
}

/** Le document tel que la publication i s'affiche, et son format. */
function pubOf(d: Doc, pub?: number) {
  const n = d.targets?.length ?? 0;
  const i = n ? Math.max(0, Math.min(n - 1, pub ?? pubIndex(d))) : 0;
  const t = n ? d.targets![i]! : { format: d.formatId };
  const x = n ? pageDoc(d, i, views) : d;
  setAnchorFrames(x);
  return { i, t, x, f: formatOf(t.format) };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Luminance relative (WCAG) d'une couleur hex ou rgb. */
function luminance(rgb: [number, number, number]) {
  const c = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function hexRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})/i.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1]!, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const toHex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Les objets de la publication, en fractions de la page (0..1 depuis le coin haut gauche). */
function describe(x: Doc, f: ReturnType<typeof formatOf>) {
  return x.layers.map((l, index) => {
    const b = pageBounds(l, f);
    const box: Box = { x0: r3(b.x0 / f.width), y0: r3(b.y0 / f.height), x1: r3(b.x1 / f.width), y1: r3(b.y1 / f.height) };
    const g = x.guides[l.guide];
    return {
      id: l.id,
      index,
      name: l.name,
      kind: l.kind,
      ...(l.shape ? { shape: l.shape } : {}),
      ...(l.text ? { text: shownOf(l.text), ...(l.text.shown !== undefined && l.text.shown !== l.text.content ? { fields: l.text.content } : {}), font: l.text.font, weight: l.text.weight, italic: l.text.italic || undefined, align: l.text.align } : {}),
      ...(l.src ? { image: l.src.startsWith('data:') ? 'importée' : l.src } : {}),
      visible: l.visible,
      ...(l.front ? { front: true } : {}),
      box,
      anchor: l.anchor.point,
      height: l.height,
      ...(l.opacity !== undefined && l.opacity < 1 ? { opacity: r3(l.opacity) } : {}),
      ...(l.rot ? { rotation: Math.round(l.rot) } : {}),
      color: { guide: l.guide, name: g?.name, hex: guideColor(g) },
      ...(l.border ? { border: { style: l.border.style, width: r3(l.border.width), hex: guideColor(x.guides[l.border.guide]) } } : {}),
      ...(l.glow ? { glow: { style: l.glow.style, hex: guideColor(x.guides[l.glow.guide]) } } : {}),
      ...(l.tokens && Object.keys(l.tokens).length ? { charte: l.tokens } : {}),
      ...(l.link ? { group: l.link } : {}),
      ...(l.locked ? { locked: true } : {}),
      // emplacement du gabarit : titre, infos, image, signature ; null = libre
      ...(l.role !== undefined ? { slot: l.role ?? 'libre' } : {}),
    };
  });
}

type Described = ReturnType<typeof describe>[number];
interface Check {
  level: 'warn' | 'info';
  layer?: string;
  message: string;
}

const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const inter = (a: Box, b: Box): Box => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Contrôles de mise en page : bords, marge, zone d'intérêt, taille, chevauchements et contraste des textes. */
async function checksOf(x: Doc, f: ReturnType<typeof formatOf>, width: number | undefined, items: Described[]): Promise<Check[]> {
  const out: Check[] = [];
  const m = marginOf(f);
  const inner: Box = { x0: m.l, y0: m.t, x1: 1 - m.r, y1: 1 - m.b };
  const z = zoneOf(f);
  const zone: Box = { x0: z.l, y0: z.t, x1: 1 - z.r, y1: 1 - z.b };
  const page: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
  const shown = items.filter((l) => l.visible && l.kind !== 'surface');
  const texts = shown.filter((l) => l.kind === 'text');
  const px = exportSize(f, width);
  const short = Math.min(f.width, f.height);
  for (const l of shown) {
    const a = area(l.box);
    if (a <= 0) continue;
    const onPage = area(inter(l.box, page)) / a;
    if (onPage < 0.02) out.push({ level: 'info', layer: l.id, message: `« ${l.name} » est hors de la page` });
    else if (l.kind === 'text' && onPage < 0.98) out.push({ level: 'warn', layer: l.id, message: `Le texte « ${l.name} » est coupé par le bord de la page (${pct(1 - onPage)} dehors)` });
    if (l.kind !== 'text' || onPage < 0.98) continue;
    // la marge d'abord ; la zone d'intérêt seulement pour un texte qui tient dans la marge
    if (area(inter(l.box, inner)) / a < 0.98) out.push({ level: 'warn', layer: l.id, message: `Le texte « ${l.name} » déborde de la marge` });
    else if (hasZone() && area(inter(l.box, zone)) / a < 0.9) out.push({ level: 'info', layer: l.id, message: `Le texte « ${l.name} » sort de la zone d'intérêt (l'interface du réseau peut le couvrir)` });
  }
  // champs de publipostage : valeur absente de la campagne, ou valeurs montrées plus anciennes que la campagne
  for (const l of texts) {
    const raw = (l as { fields?: string }).fields;
    if (!raw) continue;
    const missing = [...new Set(missingIn(raw, fieldSrc).map((t) => fieldDef(t.key)?.label ?? t.key))];
    if (missing.length) out.push({ level: 'warn', layer: l.id, message: `Le texte « ${l.name} » a des champs sans valeur dans la campagne : ${missing.join(', ')}` });
    else if (resolveText(raw, fieldSrc) !== l.text) out.push({ level: 'info', layer: l.id, message: `Le texte « ${l.name} » montre d'anciennes valeurs de la campagne : rouvrir la composition dans l'atelier les met à jour` });
  }
  for (const l of texts) {
    const lines = Math.max(1, (l.text ?? '').split('\n').length);
    const lineFrac = ((l.box.y1 - l.box.y0) * f.height) / lines / short;
    const linePx = (((l.box.y1 - l.box.y0) * px.h) / lines) | 0;
    if (lineFrac < 0.025) out.push({ level: lineFrac < 0.018 ? 'warn' : 'info', layer: l.id, message: `Le texte « ${l.name} » est petit : environ ${linePx} px par ligne à l'export (${(lineFrac * 100).toFixed(1)} % du petit côté)` });
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]!;
      const b = texts[j]!;
      const o = area(inter(a.box, b.box)) / Math.max(1e-6, Math.min(area(a.box), area(b.box)));
      if (o > 0.1) out.push({ level: 'warn', layer: b.id, message: `Les textes « ${a.name} » et « ${b.name} » se chevauchent (${pct(o)} du plus petit)` });
    }
  // contraste : la page rendue sans ses textes, lue sous chacun d'eux, contre la couleur du texte
  if (texts.length) {
    const bare = { ...x, layers: x.layers.map((l) => (l.kind === 'text' ? ({ ...l, visible: false } as Layer) : l)) };
    const c = await renderDoc(bare, f, 600, width);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    for (const l of texts) {
      const text = hexRgb(l.color.hex);
      const b = inter(l.box, page);
      const w = Math.max(1, Math.round((b.x1 - b.x0) * c.width));
      const h = Math.max(1, Math.round((b.y1 - b.y0) * c.height));
      if (!text || area(b) <= 0) continue;
      const data = ctx.getImageData(Math.round(b.x0 * c.width), Math.round(b.y0 * c.height), w, h).data;
      let sum: [number, number, number] = [0, 0, 0];
      let n = 0;
      let worst = Infinity;
      const lt = luminance(text);
      for (let k = 0; k < data.length; k += 16) {
        if (data[k + 3]! < 8) continue;
        const px3: [number, number, number] = [data[k]!, data[k + 1]!, data[k + 2]!];
        sum = [sum[0] + px3[0], sum[1] + px3[1], sum[2] + px3[2]];
        n++;
        worst = Math.min(worst, ratio(lt, luminance(px3)));
      }
      if (!n) continue;
      const mean: [number, number, number] = [sum[0] / n, sum[1] / n, sum[2] / n];
      const cr = ratio(lt, luminance(mean));
      const outlined = l.border || l.glow ? ' (un contour ou une lueur l’aide peut-être)' : '';
      if (cr < 3) out.push({ level: 'warn', layer: l.id, message: `Contraste faible pour « ${l.name} » : ${cr.toFixed(1)}:1 entre ${l.color.hex} et le fond moyen ${toHex(mean)}${outlined}` });
      else if (worst < 2) out.push({ level: 'info', layer: l.id, message: `« ${l.name} » passe par endroits sur un fond proche de sa couleur (pire ${worst.toFixed(1)}:1, moyenne ${cr.toFixed(1)}:1)${outlined}` });
    }
  }
  return out;
}

/** Rend une publication en PNG (data URI). */
async function render(job: Job) {
  await boot();
  const { title, updated, doc } = await openDoc(job);
  await fontsOf(doc);
  const { i, t, x, f } = pubOf(doc, job.pub);
  const c = await renderDoc(x, f, Math.max(64, Math.min(4096, job.maxSide ?? 1600)), t.width);
  return { title, updated, pub: i, format: f.id, width: c.width, height: c.height, png: c.toDataURL('image/png') };
}

/** Décrit une composition : ses publications, et pour l'une d'elles ses objets et ses contrôles. */
async function inspect(job: Job) {
  await boot();
  const { title, updated, doc } = await openDoc(job);
  await fontsOf(doc);
  const { i, t, x, f } = pubOf(doc, job.pub);
  const items = describe(x, f);
  const m = marginOf(f);
  const z = zoneOf(f);
  const px = exportSize(f, t.width);
  return {
    title,
    updated,
    campaign: doc.campaign,
    operation: doc.operation,
    caption: doc.caption,
    frozen: doc.frozen,
    publications: (doc.targets?.length ? doc.targets : [{ format: doc.formatId }]).map((p, k) => ({ index: k, ...p, format: p.format, shown: k === i })),
    pub: i,
    format: { id: f.id, title: f.title, width: f.width, height: f.height, unit: f.unit, pixels: px },
    margins: { left: r3(m.l), right: r3(m.r), top: r3(m.t), bottom: r3(m.b) },
    ...(hasZone() ? { zone: { left: r3(z.l), right: r3(z.r), top: r3(z.t), bottom: r3(z.b) } } : {}),
    light: x.light,
    palette: x.guides.map((g, k) => ({ index: k, name: g.name, type: g.type, hex: guideColor(g), ...('role' in g && g.role ? { role: g.role } : {}), ...('token' in g && g.token ? { token: g.token } : {}) })),
    ...(doc.charte?.tokens.length ? { charte: doc.charte } : {}),
    layers: items,
    ...(job.checks ? { checks: await checksOf(x, f, t.width, items) } : {}),
  };
}

/** La charte résolue d'un niveau : la marque seule, une campagne, ou une composition (avec ses liens périmés). */
async function charte(job: { campaign?: string; id?: string }) {
  await boot();
  const campaigns = await listCampaigns().catch(() => []);
  const doc = job.id ? (await readDoc({ id: job.id })).doc : null;
  const d = doc ?? { campaign: job.campaign };
  if (job.campaign && !doc && !campaigns.some((c) => c.id === job.campaign)) throw new Error('Campagne introuvable');
  const res = resolveCharte(charteStack(d, activity, campaigns));
  const level = doc ? 'doc' : job.campaign ? 'campaign' : 'brand';
  return {
    level,
    ...(doc ? { campaign: doc.campaign, mode: docMode(doc, activity), frozen: doc.frozen } : job.campaign ? { campaign: job.campaign } : {}),
    tokens: [...res.values()].map((r) => ({ id: r.token.id, kind: r.token.kind, name: r.token.name, value: r.token.value, ...('dark' in r.token && r.token.dark ? { dark: r.token.dark } : {}), version: r.token.v, from: r.level, ...(r.overrides.length ? { overrides: r.overrides } : {}) })),
    ...(doc ? { stale: staleLinks(doc, res) } : {}),
  };
}

export function installRenderPage() {
  const w = window as unknown as Record<string, unknown>;
  w.ftdRender = render;
  w.ftdInspect = inspect;
  w.ftdCharte = charte;
  document.body.dataset.rendu = 'pret';
}
