import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Accounts, ActivityProfile, Campaign, Role, TokenScope } from './accounts.js';
import type { AtelierMeta, Ateliers } from './ateliers.js';
import type { Library } from './library.js';
import { RenderUnavailable, type AtelierRenderer, type RenderAs } from './render.js';

/**
 * Serveur MCP de FT Designer (étape 1 : lecture et rendu).
 *
 * Claude (connecteur personnalisé de claude.ai, ou tout client MCP) entre par POST /mcp avec un jeton
 * personnel (Préférences › Claude) : il agit au nom de ce membre, dans l'activité du jeton, avec ses
 * droits, et seulement en lecture. Chaque requête monte un serveur MCP sans session (Streamable HTTP,
 * réponses JSON) : rien n'est gardé entre deux appels.
 */

export interface McpDeps {
  accounts: Accounts;
  lib: Library;
  storesOf: (team: string) => { ateliers: Ateliers; objets: Ateliers };
  /** Rendu des compositions (null : atelier non compilé sur ce serveur). */
  renderer: AtelierRenderer | null;
  /** Fiche de l'activité, sans secrets. */
  profileOf: (team: string) => ActivityProfile & { id: string; name: string };
  /** Polices proposées par l'atelier (livrées et installées). */
  fonts: () => Promise<Array<{ id: string; family: string; tags?: string[]; installed?: boolean }>>;
  isAdmin: (email: string) => boolean;
  /** Sans connexion externe (accès local ou par mot de passe) : tout jeton vaut responsable. */
  authOn: boolean;
  version?: { version: string; commit?: string };
}

export interface McpCaller extends RenderAs {
  role: Role;
  scope: TokenScope;
  token: string;
}

const INSTRUCTIONS = `FT Designer compose des publications (affiches, posts, stories, bannières) pour une activité (un groupe de musique, une association…).
Vocabulaire : une activité a une fiche (types de projet, médias, variantes de couleurs, polices) et une charte en cascade marque › campagne › document (jetons typés : couleur, épaisseur, arrondi, bordure, police, style de texte). Une campagne promeut un évènement (date, lieu) et a un plan de publication en étapes (J−21, J−3…) avec textes et compositions déposés. Une composition a une ou plusieurs publications (média, format, variante) ; chaque publication a ses propres objets (surface, support, photo, forme, texte), posés sur des ancrages, avec une hauteur (ombre, relief).
Coordonnées : les boîtes des objets sont en fractions de la page (0..1 depuis le coin haut gauche) ; les marges et la zone d'intérêt en fractions de largeur (gauche, droite) et de hauteur (haut, bas).
Pour juger une mise en page, regarde le rendu (render_composition) et lis get_composition ou check_composition. Cet accès est en lecture seule : propose les changements en mots, la personne les fait dans l'atelier.`;

const text = (v: unknown): CallToolResult => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] });
const fail = (msg: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: msg }] });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const ID = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'identifiant en minuscules et tirets');

/** Ce qu'une composition montre dans une liste. */
const metaOf = (m: AtelierMeta & { votes?: string[] }) => ({
  id: m.id,
  title: m.title,
  updated: m.updated,
  ...(m.by ? { by: m.by } : {}),
  ...(m.campaign ? { campaign: m.campaign } : {}),
  ...(m.targets ? { publications: m.targets } : m.formatId ? { publications: [{ format: m.formatId }] } : {}),
  ...(m.review ? { review: m.review.status } : {}),
  ...(m.caption ? { caption: m.caption.slice(0, 300) } : {}),
});

const campaignBrief = (c: Campaign) => ({
  id: c.id,
  name: c.name,
  ...(c.date ? { date: c.date } : {}),
  ...(c.time ? { time: c.time } : {}),
  ...(c.place ? { place: c.place } : {}),
  ...(c.kind ? { kind: c.kind } : {}),
  ...(c.operation ? { operation: c.operation } : {}),
  plan: c.plan?.length ?? 0,
  published: c.plan?.filter((p) => p.published).length ?? 0,
  scheduled: c.plan?.filter((p) => p.postiz?.state === 'queue').length ?? 0,
  ...(c.closed ? { closed: c.closed } : {}),
});

/** La fiche de l'activité utile à Claude : sans logos ni accès des branchements. */
function activityOf(p: ReturnType<McpDeps['profileOf']>) {
  const { logos: _l, channels, ...rest } = p as typeof p & { logos?: unknown };
  return {
    ...rest,
    ...(channels ? { channels: channels.map(({ connections: _c, api: _a, secret: _s, secretSet: _ss, ...c }) => c) } : {}),
  };
}

function buildServer(deps: McpDeps, who: McpCaller): McpServer {
  const server = new McpServer({ name: 'ft-designer', version: deps.version?.version ?? '0.0.0' }, { instructions: INSTRUCTIONS });
  const stores = deps.storesOf(who.team);
  const render = async <T>(fn: 'ftdRender' | 'ftdInspect' | 'ftdCharte', arg: unknown): Promise<T> => {
    if (!deps.renderer) throw new RenderUnavailable('Le rendu n’est pas disponible sur ce serveur (atelier non compilé)');
    return deps.renderer.call<T>(who, fn, arg);
  };
  const guard = <A>(fn: (a: A) => Promise<CallToolResult>) => async (a: A): Promise<CallToolResult> => {
    try {
      return await fn(a);
    } catch (err) {
      return fail((err as Error).message);
    }
  };

  server.registerTool(
    'get_context',
    { title: 'Qui, où', description: 'La personne au nom de qui Claude lit, son activité, son rôle et ce que permet cet accès.', annotations: READ },
    guard(async () => {
      const team = deps.accounts.team(who.team);
      return text({
        person: { email: who.email, ...(who.name ? { name: who.name } : {}) },
        activity: { id: who.team, name: team?.name },
        role: who.role,
        access: who.scope === 'read' ? 'lecture seule' : who.scope,
        rendering: !!deps.renderer,
        server: deps.version,
      });
    }),
  );

  server.registerTool(
    'get_activity',
    {
      title: 'Fiche de l’activité',
      description: 'Fiche de l’activité : nature, raison d’être, mots-clés, variantes de couleurs par rôle, polices par usage, charte de la marque, médias et leurs formats, types de projet et leurs étapes de publication, coordonnées.',
      annotations: READ,
    },
    guard(async () => text(activityOf(deps.profileOf(who.team)))),
  );

  server.registerTool(
    'list_formats',
    { title: 'Formats et médias', description: 'Formats du catalogue (taille, unité, marges et zone d’intérêt par défaut) et types de médias (réseaux, impression…).', annotations: READ },
    guard(async () => {
      const c = deps.accounts.catalog();
      return text({ formats: c.formats, media: c.media });
    }),
  );

  server.registerTool(
    'list_fonts',
    { title: 'Polices', description: 'Polices proposées par l’atelier (livrées et installées), avec leurs familles et étiquettes.', annotations: READ },
    guard(async () => text(await deps.fonts())),
  );

  server.registerTool(
    'search_library',
    {
      title: 'Chercher dans la bibliothèque',
      description: 'Cherche dans la bibliothèque de l’activité (objets préparés : pièces, matières, couleurs, rangés par section) et dans la bibliothèque commune (images, palettes, textes, formes).',
      inputSchema: { query: z.string().max(120).optional().describe('mots cherchés dans les titres et étiquettes'), type: z.string().max(20).optional().describe('image, palette, text, shape, font… (bibliothèque commune)') },
      annotations: READ,
    },
    guard(async ({ query, type }) => {
      const q = (query ?? '').trim().toLowerCase();
      const objets = (await stores.objets.list())
        .filter((m) => !q || [m.title, m.section, m.block].some((x) => x?.toLowerCase().includes(q)))
        .slice(0, 60)
        .map((m) => ({ id: m.id, title: m.title, ...(m.section ? { section: m.section } : {}), ...(m.block ? { holds: m.block } : {}), updated: m.updated }));
      const shared = (await deps.lib.search({ type: type || undefined, text: q || undefined }))
        .slice(0, 60)
        .map((e) => ({ id: e.id, type: e.type, ...(e.title ? { title: e.title } : {}), ...(e.tags?.length ? { tags: e.tags } : {}) }));
      return text({ objets, commune: shared });
    }),
  );

  server.registerTool(
    'list_compositions',
    {
      title: 'Compositions',
      description: 'Compositions de l’activité, les plus récentes d’abord : titre, campagne, publications (média, format, variante), état de validation.',
      inputSchema: { campaign: ID.optional().describe('seulement celles de cette campagne'), limit: z.number().int().min(1).max(200).optional() },
      annotations: READ,
    },
    guard(async ({ campaign, limit }) => {
      const list = (await stores.ateliers.list()).filter((m) => !campaign || m.campaign === campaign);
      return text(list.slice(0, limit ?? 50).map(metaOf));
    }),
  );

  const compArgs = {
    id: ID.describe('identifiant de la composition (list_compositions)'),
    pub: z.number().int().min(0).max(15).optional().describe('publication (index dans publications) ; absente : celle affichée dans l’atelier'),
  };

  server.registerTool(
    'get_composition',
    {
      title: 'Lire une composition',
      description:
        'Décrit une composition et l’une de ses publications : format et pixels d’export, marges, zone d’intérêt, palette du document, charte du document, et chaque objet (type, texte, police, boîte en fractions de page, ancrage, hauteur, couleur, bord, lueur, champs liés à la charte), dans l’ordre de dessin (le premier est au fond).',
      inputSchema: compArgs,
      annotations: READ,
    },
    guard(async ({ id, pub }) => text(await render('ftdInspect', { id, pub }))),
  );

  server.registerTool(
    'render_composition',
    {
      title: 'Voir une composition',
      description: 'Rend une publication d’une composition en image PNG, comme l’export de l’atelier (lumière, matières, scène).',
      inputSchema: { ...compArgs, size: z.number().int().min(256).max(2048).optional().describe('plus grand côté en pixels (1024 par défaut)') },
      annotations: READ,
    },
    guard(async ({ id, pub, size }) => {
      const r = await render<{ title: string; pub: number; format: string; width: number; height: number; png: string }>('ftdRender', { id, pub, maxSide: size ?? 1024 });
      const data = r.png.replace(/^data:image\/png;base64,/, '');
      return {
        content: [
          { type: 'image', data, mimeType: 'image/png' },
          { type: 'text', text: JSON.stringify({ title: r.title, pub: r.pub, format: r.format, width: r.width, height: r.height }) },
        ],
      };
    }),
  );

  server.registerTool(
    'check_composition',
    {
      title: 'Contrôler une mise en page',
      description:
        'Contrôles calculés sur une publication : textes coupés par le bord, hors marge ou hors zone d’intérêt, textes trop petits à l’export, textes qui se chevauchent, contraste entre chaque texte et le fond rendu sous lui. À compléter par ton propre regard sur render_composition.',
      inputSchema: compArgs,
      annotations: READ,
    },
    guard(async ({ id, pub }) => {
      const r = await render<{ title: string; pub: number; format: unknown; margins: unknown; zone?: unknown; checks: unknown[]; layers: Array<Record<string, unknown>> }>('ftdInspect', { id, pub, checks: true });
      return text({ title: r.title, pub: r.pub, format: r.format, margins: r.margins, ...(r.zone ? { zone: r.zone } : {}), checks: r.checks, ok: !r.checks.length });
    }),
  );

  server.registerTool(
    'get_charte',
    {
      title: 'Charte graphique',
      description:
        'Charte résolue en cascade : la marque seule, une campagne (marque + campagne) ou une composition (les trois niveaux). Chaque jeton dit sa valeur, le niveau qui la donne et ceux qu’il surcharge ; pour une composition, les champs liés qui ne suivent plus la charte.',
      inputSchema: { campaign: ID.optional(), composition: ID.optional() },
      annotations: READ,
    },
    guard(async ({ campaign, composition }) => text(await render('ftdCharte', { campaign, id: composition }))),
  );

  server.registerTool(
    'list_campaigns',
    { title: 'Campagnes', description: 'Campagnes de l’activité : nom, évènement (date, heure, lieu), type de projet, avancement du plan de publication.', annotations: READ },
    guard(async () => text(deps.accounts.campaigns(who.team).map(campaignBrief))),
  );

  server.registerTool(
    'get_campaign',
    {
      title: 'Lire une campagne',
      description: 'Une campagne en entier : évènement, contact, textes (principal et nommés), mots-dièse, lien, plan de publication par étape (réseau, format, date, composition et texte déposés, état chez Postiz), charte de la campagne, et ses compositions.',
      inputSchema: { id: ID },
      annotations: READ,
    },
    guard(async ({ id }) => {
      const c = deps.accounts.campaign(who.team, id);
      if (!c) return fail('Campagne introuvable');
      const compositions = (await stores.ateliers.list()).filter((m) => m.campaign === id).map(metaOf);
      return text({ ...c, compositions });
    }),
  );

  return server;
}

/** Monte POST /mcp (et refuse poliment GET et DELETE : pas de session). */
export function registerMcp(app: FastifyInstance, deps: McpDeps) {
  const deny = (reply: FastifyReply, code: number, message: string) => {
    if (code === 401) reply.header('WWW-Authenticate', 'Bearer realm="FT Designer", error="invalid_token"');
    return reply.code(code).send({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });
  };
  /** Le jeton du porteur : la personne, l'activité, son rôle aujourd'hui. */
  const callerOf = (req: FastifyRequest): McpCaller | string => {
    // Authorization: Bearer …, ou les en-têtes que claude.ai propose d'office pour une clé fixe
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
    const plain = (h: string | string[] | undefined) => (typeof h === 'string' ? h.trim().replace(/^Bearer\s+/i, '') : undefined);
    const token = m?.[1] ?? plain(req.headers['x-api-key']) ?? plain(req.headers['x-auth-token']);
    const owner = token ? deps.accounts.tokenOwner(token) : null;
    if (!token || !owner) return 'Jeton absent ou inconnu : crée-en un dans FT Designer › Préférences › Claude';
    const team = deps.accounts.team(owner.team);
    if (!team) return 'L’activité de ce jeton n’existe plus';
    const role = deps.authOn ? (deps.accounts.roleIn(owner.team, owner.email) ?? (deps.isAdmin(owner.email) ? 'owner' : undefined)) : 'owner';
    if (!role) return 'Tu ne fais plus partie de cette activité';
    const user = deps.authOn ? deps.accounts.members(owner.team).find((x) => x.email === owner.email) : undefined;
    return { email: owner.email, ...(user?.name ? { name: user.name } : {}), team: owner.team, role, scope: owner.scope, token: owner.id };
  };

  app.post('/mcp', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const who = callerOf(req);
    if (typeof who === 'string') return deny(reply, 401, who);
    const server = buildServer(deps, who);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack();
    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } catch (err) {
      req.log.error({ err }, 'MCP');
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Erreur interne' }, id: null }));
      }
    }
  });
  for (const method of ['GET', 'DELETE'] as const)
    app.route({ method, url: '/mcp', handler: async (_req, reply) => reply.code(405).header('Allow', 'POST').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Méthode non permise : ce serveur MCP est sans session (POST seulement)' }, id: null }) });
}
