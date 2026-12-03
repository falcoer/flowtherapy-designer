import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanCharte, dropToken, inherited, liftToken, putToken, resolveCharte, tokenValue, type Charte, type Token } from '@ftd/core';
import { SITE_VARIANTS } from '../src/brand-presets';
import { brandCharte, charteStack, docCharte, docMode, fieldOrigin, freezeDoc, linkField, linkGuide, linkRoles, staleLinks, syncDoc, unfreezeDoc, unlinkField, unlinkGuide } from '../src/charte';
import { canRevert, detachField, dropOnField, liftField, linkAt, revertOnField, usedTokens } from '../src/charte-fields';
import { migrate } from '../src/migrate';
import { genPath, roundCorners, roundedRect, shapePath, type Doc, type Layer } from '../src/model';
import type { ActivityProfile, Campaign } from '../src/server';
import { paletteGuides, recolor } from '../src/targets';

const profile: ActivityProfile = { id: 'ft', name: 'Flow Therapy', branding: { palettes: SITE_VARIANTS, fonts: { title: 'shrikhand', body: 'inter' } } };
const campaign = (charte?: Charte): Campaign => ({ id: 'concert', name: 'Concert', created: '2026-12-01', ...(charte ? { charte } : {}) });
const tok = (t: Omit<Token, 'v'> & { v?: number }) => ({ v: 1, ...t }) as Token;
const layer = (id: string, extra: Partial<Layer> = {}) => ({ id, name: id, kind: 'shape', anchor: { frame: 'page', point: 'c' }, dx: 0, dy: 0, w: 0.4, h: 0.4, guide: 0, height: 0, bevel: 0, visible: true, strokes: [], ...extra }) as unknown as Layer;
const doc = (layers: Layer[], extra: Partial<Doc> = {}): Doc => ({ formatId: 'a4', frame: 'page', guides: paletteGuides(SITE_VARIANTS[0]!), light: 0, layers, ...extra }) as unknown as Doc;

describe('charte : cascade marque › campagne › document', () => {
  const brand: Charte = { tokens: [tok({ id: 'trait', kind: 'width', name: 'Trait', value: 0.01 }), tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.1 })] };
  const camp: Charte = { tokens: [tok({ id: 'trait', kind: 'width', name: 'Trait', value: 0.02, v: 3 })] };
  const own: Charte = { tokens: [tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.3 }), tok({ id: 'ajout', kind: 'font', name: 'Titre', value: 'anton' })] };

  it('le document l’emporte, sinon la campagne, sinon la marque ; chaque niveau ne garde que ses surcharges', () => {
    const r = resolveCharte({ brand, campaign: camp, doc: own });
    expect(r.get('trait')).toMatchObject({ level: 'campaign', overrides: ['brand'], token: { value: 0.02 } });
    expect(r.get('coins')).toMatchObject({ level: 'doc', overrides: ['brand'], token: { value: 0.3 } });
    expect(r.get('ajout')).toMatchObject({ level: 'doc', overrides: [] });
    expect(inherited({ brand, campaign: camp, doc: own }, 'doc', 'coins')!.token.value).toBe(0.1);
  });

  it('une surcharge d’un autre type est ignorée', () => {
    const r = resolveCharte({ brand, doc: { tokens: [tok({ id: 'trait', kind: 'font', name: 'x', value: 'inter' })] } });
    expect(r.get('trait')!.level).toBe('brand');
  });

  it('la version monte à chaque changement, au-dessus de celle surchargée ; revenir et remonter', () => {
    let c = putToken(undefined, { id: 'trait', kind: 'width', name: 'Trait', value: 0.03 }, camp.tokens[0]);
    expect(c.tokens[0]!.v).toBe(4);
    expect(putToken(c, { id: 'trait', kind: 'width', name: 'Trait', value: 0.03 })).toBe(c);
    c = putToken(c, { id: 'trait', kind: 'width', name: 'Trait', value: 0.04 });
    expect(c.tokens[0]!.v).toBe(5);
    expect(dropToken(c, 'trait')!.tokens).toEqual([]);
    const up = liftToken(c, camp, 'trait')!;
    expect(up.from!.tokens).toEqual([]);
    expect(up.to.tokens[0]).toMatchObject({ value: 0.04, v: 6 });
  });

  it('clair/sombre : seuls le fond et le premier plan changent', () => {
    const b = resolveCharte({ brand: brandCharte(profile) });
    expect(tokenValue(b.get('fond')!.token, 'light')).toEqual({ hex: '#fbf8f2' });
    expect(tokenValue(b.get('fond')!.token, 'dark')).toEqual({ hex: '#07101d' });
    expect(tokenValue(b.get('texte')!.token, 'dark')).toEqual({ hex: '#fffaf1' });
    expect(b.get('texte')!.token.name).toBe('Premier plan');
    // la bordure garde la valeur de la variante de base, même en sombre
    expect(tokenValue(b.get('bordure')!.token, 'dark')).toEqual({ hex: '#ffffff' });
    expect(b.get('police-titres')!.token).toMatchObject({ kind: 'font', value: 'shrikhand' });
  });

  it('le serveur ne garde que des jetons valides', () => {
    const c = cleanCharte({ tokens: [{ id: 'a', kind: 'width', name: 'A', value: 9, v: 2 }, { id: 'a', kind: 'width', value: 0.1 }, { id: 'b', kind: 'bidule', value: 1 }, { id: 'principale', kind: 'color', value: { hex: '#ABCDEF' }, dark: { hex: '#000000' } }, { id: 'fond', kind: 'color', value: { hex: '#ffffff' }, dark: { hex: '#000000' } }] })!;
    expect(c.tokens).toEqual([
      { id: 'a', kind: 'width', name: 'A', value: 0.2, v: 2 },
      { id: 'principale', kind: 'color', name: 'principale', value: { hex: '#abcdef' }, v: 1 },
      { id: 'fond', kind: 'color', name: 'fond', value: { hex: '#ffffff' }, v: 1, dark: { hex: '#000000' } },
    ]);
  });
});

describe('charte : champs liés, instantanés, gel', () => {
  const camps = [campaign({ tokens: [tok({ id: 'bord', kind: 'border', name: 'Bord', value: { style: 'round', width: 0.01 } }), tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.2 })] })];

  it('un champ n’accepte que son type, reçoit la valeur et le lien ; détaché, il garde sa valeur', () => {
    const d = doc([layer('a', { shape: 'rounded' })], { campaign: 'concert' });
    const r = docCharte(d, profile, camps);
    expect(linkField(d.layers[0]!, 'radius', r.get('bord')!, 'light', d.guides)).toBeNull();
    const l = linkField(d.layers[0]!, 'radius', r.get('coins')!, 'light', d.guides)!;
    expect(l.radius).toBe(0.2);
    expect(l.tokens).toEqual({ radius: { t: 'coins', at: 'campaign', v: 1 } });
    expect(fieldOrigin(l, 'radius', r)!.level).toBe('campaign');
    const free = unlinkField(l, 'radius');
    expect(free.radius).toBe(0.2);
    expect(free.tokens).toBeUndefined();
  });

  it('le bord lié prend la bordure de la charte pour couleur', () => {
    const d = doc([layer('a')], { campaign: 'concert' });
    const r = docCharte(d, profile, camps);
    const l = linkField(d.layers[0]!, 'border', r.get('bord')!, 'light', d.guides)!;
    expect(l.border).toMatchObject({ style: 'round', width: 0.01, guide: d.guides.findIndex((g) => g.role === 'bordure') });
  });

  it('suivre : un jeton changé met à jour le champ ; un document gelé garde ses instantanés et signale l’écart', () => {
    let d = doc([layer('a', { shape: 'rounded' })], { campaign: 'concert' });
    const r1 = docCharte(d, profile, camps);
    d = { ...d, layers: [linkField(d.layers[0]!, 'radius', r1.get('coins')!, 'light', d.guides)!] };
    const g = linkGuide(d.guides, 2, r1.get('principale')!, 'light')!;
    d = { ...d, guides: g };
    expect(syncDoc(d, r1)).toBe(d);
    // la campagne change ses coins, la marque sa couleur principale (variante modifiée dans la fiche)
    const camps2 = [campaign({ tokens: [tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.4, v: 2 })] })];
    const prof2: ActivityProfile = { ...profile, branding: { ...profile.branding, palettes: [{ ...SITE_VARIANTS[0]!, colors: SITE_VARIANTS[0]!.colors.map((c) => (c.role === 'principale' ? { hex: '#ff0000', role: 'principale' as const } : c)) }] } };
    const r2 = docCharte(d, prof2, camps2);
    const frozen = freezeDoc(d, '2026-12-03T10:00:00Z');
    expect(syncDoc(frozen, r2)).toBe(frozen);
    const stale = staleLinks(frozen, r2);
    expect(stale.map((s) => s.field ?? `guide ${s.guide}`).sort()).toEqual(['guide 2', 'radius']);
    const follow = syncDoc(unfreezeDoc(frozen), r2);
    expect(follow.layers[0]!.radius).toBe(0.4);
    expect(follow.layers[0]!.tokens!.radius).toEqual({ t: 'coins', at: 'campaign', v: 2 });
    expect(follow.guides[2]).toMatchObject({ type: 'color', color: '#ff0000', name: 'Couleur principale', token: { t: 'principale', at: 'brand' } });
    // mise à jour demandée sur le document gelé : il reste gelé
    const asked = syncDoc(frozen, r2, { force: true });
    expect(asked.frozen).toBe('2026-12-03T10:00:00Z');
    expect(staleLinks(asked, r2)).toEqual([]);
    expect(unlinkGuide(follow.guides, 2)[2]).not.toHaveProperty('token');
  });

  it('les objets des autres publications suivent aussi ; le premier plan passe au sombre avec la publication', () => {
    let d = doc([layer('a')], { targets: [{ format: 'a4' }, { format: 'carre', mode: 'dark' }], target: 0, pubs: [null, { layers: [layer('b', { shape: 'rounded', tokens: { radius: { t: 'coins', at: 'campaign', v: 0 } } })] }], campaign: 'concert' });
    const r = docCharte(d, profile, camps);
    const ti = d.guides.findIndex((g) => g.role === 'texte');
    d = { ...d, guides: linkGuide(d.guides, ti, r.get('texte')!, 'light')! };
    const next = syncDoc(d, r);
    expect(next.pubs![1]!.layers[0]!.radius).toBe(0.2);
    expect(syncDoc({ ...next, target: 1 }, r).guides[ti]).toMatchObject({ color: '#fffaf1' });
  });
});

describe('migration : les anciens documents s’ouvrent à l’identique', () => {
  const old = () => JSON.parse(readFileSync(new URL('./golden/affiche-psyche.json', import.meta.url), 'utf8')) as Doc;

  it('l’affiche psyché (sans charte) : migrée puis passée par la charte, rien ne change', () => {
    const d = migrate(old());
    const before = JSON.stringify(d);
    const stack = charteStack(d, profile, [campaign({ tokens: [tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.4 })] })]);
    const r = resolveCharte(stack);
    expect(syncDoc(d, r)).toBe(d);
    expect(staleLinks(d, r)).toEqual([]);
    expect(JSON.stringify(d)).toBe(before);
  });

  it('un ancien document à variantes (rôles, bords, rectangle arrondi, polygone, publications) reste tel quel', () => {
    const d0 = doc([layer('fond', { kind: 'surface' } as Partial<Layer>), layer('r', { shape: 'rounded', border: { style: 'double', guide: 2, guide2: 1, width: 0.02 } }), layer('p', { gen: { sides: 6, depth: 0 } })], {
      targets: [{ channel: 'instagram', format: 'carre', palette: 'site-sombre' }, { format: 'a4' }],
      target: 0,
      pubs: [null, { layers: [layer('q', { shape: 'rounded' })] }],
      campaign: 'concert',
    });
    const raw = JSON.stringify(d0);
    const d = migrate(JSON.parse(raw) as Doc);
    expect(JSON.stringify(d)).toBe(raw);
    for (const mode of ['light', 'dark'] as const) expect(syncDoc(d, docCharte(d, profile, [campaign()]), { mode })).toBe(d);
  });

  it('formes : sans rayon réglé, le rectangle arrondi et le polygone gardent leur contour', () => {
    expect(roundedRect()).toEqual(shapePath('rounded'));
    const hex = genPath({ sides: 6, depth: 0 });
    expect(roundCorners(hex, 0)).toBe(hex);
    const soft = roundCorners(hex, 0.1);
    expect(soft.length).toBeGreaterThan(hex.length);
    for (const p of soft) expect(Math.hypot(p.x - 0.5, p.y - 0.5)).toBeLessThanOrEqual(0.5 + 1e-9);
  });
});

describe('charte : champs des attributs (étape 2)', () => {
  const camps = [campaign({ tokens: [tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.2 }), tok({ id: 'or', kind: 'color', name: 'Or', value: { hex: '#ffc425' } })] })];
  const ids = new Set(['a']);
  const base = () => doc([layer('a', { shape: 'rounded', border: { style: 'round', guide: 0, width: 0.02 } })], { campaign: 'concert' });

  it('une bulle couleur lâchée sur la teinte lie l’objet à une couleur du document liée au jeton', () => {
    const d = base();
    const r = docCharte(d, profile, camps);
    expect(dropOnField(d, ids, 'radius', r.get('or')!, 'light')).toBe(d);
    const x = dropOnField(d, ids, 'tint', r.get('or')!, 'light');
    const g = x.guides[x.layers[0]!.guide]!;
    expect(g).toMatchObject({ type: 'color', color: '#ffc425', name: 'Or', token: { t: 'or', at: 'campaign' } });
    expect(usedTokens(x)).toEqual(new Set(['or']));
    // une couleur de variante (rôle) est reprise plutôt qu'ajoutée
    const y = dropOnField(d, ids, 'border.color', r.get('bordure')!, 'light');
    expect(y.guides).toHaveLength(d.guides.length);
    expect(linkAt(y.layers[0]!, 'border.color', y.guides)).toMatchObject({ t: 'bordure', at: 'brand' });
    // détacher : une copie libre, les autres objets restent liés
    const z = detachField(x, ids, 'tint');
    expect(linkAt(z.layers[0]!, 'tint', z.guides)).toBeUndefined();
    expect(z.guides[x.layers[0]!.guide]!).toHaveProperty('token');
  });

  it('une retouche sur un champ lié est marquée, ne suit plus, et peut revenir à l’hérité', () => {
    const d0 = base();
    const r = docCharte(d0, profile, camps);
    let d = dropOnField(d0, ids, 'radius', r.get('coins')!, 'light');
    d = { ...d, layers: d.layers.map((l) => ({ ...l, radius: 0.05 })) };
    d = syncDoc(d, r);
    expect(d.layers[0]!.radius).toBe(0.05);
    expect(d.layers[0]!.tokens!.radius!.own).toBe(true);
    expect(canRevert(d.layers[0]!.tokens!.radius, r.get('coins'))).toBe(true);
    // la charte change : la retouche tient
    const r2 = docCharte(d, profile, [campaign({ tokens: [tok({ id: 'coins', kind: 'radius', name: 'Coins', value: 0.4, v: 2 })] })]);
    expect(syncDoc(d, r2).layers[0]!.radius).toBe(0.05);
    expect(staleLinks(d, r2)).toEqual([]);
    // revenir : la valeur de la charte revient au prochain suivi
    const back = syncDoc(revertOnField(d, ids, 'radius', d.layers[0]!), r2);
    expect(back.layers[0]!.radius).toBe(0.4);
    expect(back.layers[0]!.tokens!.radius).toEqual({ t: 'coins', at: 'campaign', v: 2 });
  });

  it('appliquer à toute la campagne : la retouche ou la valeur libre devient un jeton de la campagne', () => {
    const d0 = base();
    const r = docCharte(d0, profile, camps);
    let d = dropOnField(d0, ids, 'radius', r.get('coins')!, 'light');
    d = syncDoc({ ...d, layers: d.layers.map((l) => ({ ...l, radius: 0.1 })) }, r);
    const out = liftField(d, d.layers[0]!, ids, 'radius', 'campaign', camps[0]!.charte, r, 'light')!;
    expect(out.charte.tokens.find((t) => t.id === 'coins')).toMatchObject({ value: 0.1, v: 2 });
    expect(out.doc.layers[0]!.tokens!.radius).toEqual({ t: 'coins', at: 'campaign', v: 2 });
    const r2 = docCharte(out.doc, profile, [campaign(out.charte)]);
    expect(syncDoc(out.doc, r2)).toBe(out.doc);
    // valeur libre : un nouveau jeton, et le champ y est lié
    const free = liftField(d0, d0.layers[0]!, ids, 'border.width', 'campaign', camps[0]!.charte, r, 'light')!;
    const t = free.charte.tokens.at(-1)!;
    expect(t).toMatchObject({ kind: 'width', value: 0.02, v: 1 });
    expect(free.doc.layers[0]!.tokens!['border.width']).toMatchObject({ t: t.id, at: 'campaign' });
    // un jeton du document remonte tel quel
    const own = { ...d0, charte: { tokens: [tok({ id: 'trait', kind: 'width', name: 'Trait', value: 0.01 })] } };
    const ro = docCharte(own, profile, camps);
    const linked = dropOnField(own, ids, 'border.width', ro.get('trait')!, 'light');
    const up = liftField(linked, linked.layers[0]!, ids, 'border.width', 'campaign', camps[0]!.charte, ro, 'light')!;
    expect(up.doc.charte).toBeUndefined();
    expect(up.charte.tokens.find((x) => x.id === 'trait')).toMatchObject({ value: 0.01 });
  });

  it('nouveau document : les couleurs de variante se lient à la charte ; la variante ne les remplace plus', () => {
    const d = base();
    const r = docCharte(d, profile, camps);
    const guides = linkRoles(d.guides, r);
    expect(guides.filter((g) => g.type !== 'image' && g.token).map((g) => g.role)).toEqual(['fond', 'texte', 'bordure', 'principale', 'sujet1', 'sujet2', 'sujet3']);
    expect(recolor(guides, SITE_VARIANTS[1])).toEqual(guides);
    expect(docMode({ targets: [{ format: 'a4', palette: 'site-sombre' }], target: 0 }, profile)).toBe('dark');
    expect(docMode({ targets: [{ format: 'a4' }], target: 0 }, profile)).toBe('light');
  });
});
