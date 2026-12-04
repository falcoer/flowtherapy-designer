import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, type AppOptions } from '../src/app.js';
import { SESSION_COOKIE, sessionValue } from '../src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoLibrary = path.join(here, 'fixtures/library');
const SECRET = 'x'.repeat(40);

const apps: Array<{ close: () => Promise<unknown> }> = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

async function setup(extra: Partial<AppOptions> = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ftd-'));
  await cp(repoLibrary, root, { recursive: true });
  const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'ftd-cache-'));
  const ateliersRoot = path.join(await mkdtemp(path.join(os.tmpdir(), 'ftd-ateliers-')), 'ateliers');
  const app = await buildApp({ libraryRoot: root, cacheRoot, ateliersRoot, webFonts: false, ...extra });
  apps.push(app);
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url };
}

async function client(url: string, token: string) {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL('/mcp', url), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  apps.push(c);
  return c;
}

const json = (r: Awaited<ReturnType<Client['callTool']>>) => JSON.parse((r.content as Array<{ type: string; text: string }>)[0]!.text);

describe('MCP', () => {
  it('crée, liste et retire un jeton personnel ; sa valeur ne se montre qu’une fois', async () => {
    const { app } = await setup();
    const made = await app.inject({ method: 'POST', url: '/api/me/tokens', payload: { name: 'Claude bureau' } });
    expect(made.statusCode).toBe(200);
    const { token, url, info } = made.json();
    expect(token).toMatch(/^ftd_[\w-]{32}$/);
    expect(url).toMatch(/\/mcp$/);
    expect(info).toMatchObject({ name: 'Claude bureau', team: 'flowtherapy', scope: 'read' });
    const list = (await app.inject('/api/me/tokens')).json();
    expect(list.tokens).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(token);
    expect((await app.inject({ method: 'DELETE', url: `/api/me/tokens/${info.id}` })).statusCode).toBe(200);
    expect((await app.inject('/api/me/tokens')).json().tokens).toHaveLength(0);
    expect((await app.inject({ method: 'DELETE', url: `/api/me/tokens/${info.id}` })).statusCode).toBe(404);
  });

  it('refuse un appel sans jeton ou avec un jeton retiré', async () => {
    const { app } = await setup();
    const call = (token?: string) =>
      app.inject({
        method: 'POST',
        url: '/mcp',
        headers: { accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      });
    const none = await call();
    expect(none.statusCode).toBe(401);
    expect(none.headers['www-authenticate']).toContain('Bearer');
    expect((await call('ftd_inconnu_inconnu_inconnu_inconnu')).statusCode).toBe(401);
    const { token, info } = (await app.inject({ method: 'POST', url: '/api/me/tokens', payload: {} })).json();
    expect((await call(token)).statusCode).toBe(200);
    // claude.ai envoie une clé fixe dans x-api-key
    const viaKey = await app.inject({ method: 'POST', url: '/mcp', headers: { accept: 'application/json, text/event-stream', 'x-api-key': token }, payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
    expect(viaKey.statusCode).toBe(200);
    await app.inject({ method: 'DELETE', url: `/api/me/tokens/${info.id}` });
    expect((await call(token)).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/mcp' })).statusCode).toBe(405);
  });

  it('expose des outils en lecture seule : contexte, campagnes, compositions', async () => {
    const { app, url } = await setup();
    const camp = (await app.inject({ method: 'POST', url: '/api/campaigns', payload: { name: 'Concert du 12', date: '2026-12-12', place: 'La Cigale' } })).json().campaign;
    const doc = { formatId: 'carre', campaign: camp.id, targets: [{ channel: 'instagram', format: 'carre' }], layers: [] };
    await app.inject({ method: 'PUT', url: '/api/ateliers/affiche-concert', payload: { title: 'Affiche du concert', doc } });
    await app.inject({ method: 'PUT', url: '/api/ateliers/autre', payload: { title: 'Autre', doc: { formatId: 'a4', layers: [] } } });
    const { token } = (await app.inject({ method: 'POST', url: '/api/me/tokens', payload: {} })).json();
    const c = await client(url, token);

    const { tools } = await c.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['get_context', 'get_activity', 'list_formats', 'list_fonts', 'search_library', 'list_compositions', 'get_composition', 'render_composition', 'check_composition', 'get_charte', 'list_campaigns', 'get_campaign']),
    );
    // rien n'écrit : chaque outil se déclare en lecture seule
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);

    expect(json(await c.callTool({ name: 'get_context', arguments: {} }))).toMatchObject({ activity: { id: 'flowtherapy' }, role: 'owner', access: 'lecture seule', rendering: false });
    expect(json(await c.callTool({ name: 'list_campaigns', arguments: {} }))).toEqual([expect.objectContaining({ id: camp.id, name: 'Concert du 12', date: '2026-12-12', place: 'La Cigale', plan: 0 })]);
    const full = json(await c.callTool({ name: 'get_campaign', arguments: { id: camp.id } }));
    expect(full.compositions.map((m: { id: string }) => m.id)).toEqual(['affiche-concert']);
    const mine = json(await c.callTool({ name: 'list_compositions', arguments: { campaign: camp.id } }));
    expect(mine).toEqual([expect.objectContaining({ id: 'affiche-concert', title: 'Affiche du concert', publications: [{ channel: 'instagram', format: 'carre' }] })]);
    expect(json(await c.callTool({ name: 'list_compositions', arguments: {} }))).toHaveLength(2);
    expect(json(await c.callTool({ name: 'list_formats', arguments: {} })).formats.map((f: { id: string }) => f.id)).toContain('story');
    expect(json(await c.callTool({ name: 'get_activity', arguments: {} }))).toMatchObject({ id: 'flowtherapy' });
    const missing = await c.callTool({ name: 'get_campaign', arguments: { id: 'nulle-part' } });
    expect(missing.isError).toBe(true);
    // sans atelier compilé, le rendu le dit
    const r = await c.callTool({ name: 'render_composition', arguments: { id: 'affiche-concert' } });
    expect(r.isError).toBe(true);
    expect((r.content as Array<{ text: string }>)[0]!.text).toContain('rendu');
  });

  it('avec les comptes : le jeton agit au nom de son membre, et cesse quand il quitte l’activité', async () => {
    const auth = { providers: [], publicUrl: 'https://designer.example', allowedEmails: ['chef@example.com'], sessionSecret: SECRET };
    const { app, url } = await setup({ auth, adminEmails: ['chef@example.com'] });
    const as = (email: string) => ({ cookie: `${SESSION_COOKIE}=${sessionValue({ email }, SECRET)}` });
    // l'administrateur fait entrer une musicienne, qui crée son jeton
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: as('chef@example.com') })).statusCode).toBe(200);
    await app.inject({ method: 'POST', url: '/api/teams/flowtherapy/members', headers: as('chef@example.com'), payload: { email: 'lea@example.com', role: 'viewer' } });
    expect((await app.inject({ method: 'POST', url: '/api/me/tokens', payload: {} })).statusCode).toBe(401);
    const made = (await app.inject({ method: 'POST', url: '/api/me/tokens', headers: as('lea@example.com'), payload: {} })).json();
    expect(made.url).toBe('https://designer.example/mcp');
    // le jeton de l'une n'apparaît pas chez l'autre, ni ne se retire par lui
    expect((await app.inject({ url: '/api/me/tokens', headers: as('chef@example.com') })).json().tokens).toHaveLength(0);
    expect((await app.inject({ method: 'DELETE', url: `/api/me/tokens/${made.info.id}`, headers: as('chef@example.com') })).statusCode).toBe(404);

    const c = await client(url, made.token);
    expect(json(await c.callTool({ name: 'get_context', arguments: {} }))).toMatchObject({ person: { email: 'lea@example.com' }, role: 'viewer' });
    await app.inject({ method: 'DELETE', url: '/api/teams/flowtherapy/members/lea@example.com', headers: as('chef@example.com') });
    await expect(c.callTool({ name: 'get_context', arguments: {} })).rejects.toThrow();
  });

  // rendu réel : l'atelier compilé (npm run build:atelier) et un Chromium (FTD_TEST_CHROMIUM=/chemin/chrome)
  const atelierDist = path.resolve(here, '../../atelier/dist');
  it.skipIf(!process.env.FTD_TEST_CHROMIUM || !existsSync(atelierDist))(
    'rend une composition, la décrit et contrôle le contraste de ses textes',
    async () => {
      const { app, url } = await setup({ atelierDist, chromiumPath: process.env.FTD_TEST_CHROMIUM });
      const mini = JSON.parse(await readFile(path.join(here, 'fixtures/atelier-mini.json'), 'utf8'));
      await app.inject({ method: 'PUT', url: '/api/ateliers/mini', payload: mini });
      // une couleur liée à la marque, changée depuis : le rendu suit la charte actuelle, comme l'atelier à l'ouverture
      const linked = structuredClone(mini);
      linked.doc.guides[2] = { ...linked.doc.guides[2], role: 'principale', token: { t: 'principale', at: 'brand', v: 1 } };
      await app.inject({ method: 'PUT', url: '/api/ateliers/liee', payload: linked });
      await app.inject({ method: 'PUT', url: '/api/teams/flowtherapy/profile', payload: { branding: { palettes: [{ id: 'p', name: 'Principale', colors: [{ hex: '#12ab34', role: 'principale' }] }] } } });
      const { token } = (await app.inject({ method: 'POST', url: '/api/me/tokens', payload: {} })).json();
      const c = await client(url, token);
      const img = await c.callTool({ name: 'render_composition', arguments: { id: 'mini', pub: 1, size: 400 } });
      const [picture, about] = img.content as Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
      expect(picture).toMatchObject({ type: 'image', mimeType: 'image/png' });
      expect(Buffer.from(picture!.data!, 'base64').subarray(1, 4).toString()).toBe('PNG');
      // la story est plus haute que large
      expect(JSON.parse(about!.text!)).toMatchObject({ pub: 1, format: 'story', width: 225, height: 400 });
      const d = json(await c.callTool({ name: 'get_composition', arguments: { id: 'mini' } }));
      expect(d.publications).toHaveLength(2);
      expect(d.layers.map((l: { id: string }) => l.id)).toEqual(['fond', 'r14', 'r16']);
      expect(d.layers[1]).toMatchObject({ kind: 'text', text: 'JENNI' });
      for (const k of ['x0', 'y0', 'x1', 'y1']) expect(d.layers[1].box[k]).toBeGreaterThanOrEqual(0);
      expect(json(await c.callTool({ name: 'get_composition', arguments: { id: 'liee' } })).palette[2].hex).toBe('#12ab34');
      const checks = json(await c.callTool({ name: 'check_composition', arguments: { id: 'mini' } }));
      expect(checks.checks.some((x: { layer: string; message: string }) => x.layer === 'r14' && x.message.startsWith('Contraste faible'))).toBe(true);
      const missing = await c.callTool({ name: 'render_composition', arguments: { id: 'absente' } });
      expect(missing.isError).toBe(true);
    },
    120_000,
  );
});
