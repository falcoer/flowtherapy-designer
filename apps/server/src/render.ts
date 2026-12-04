import type { Browser, BrowserContext, Page } from 'playwright-core';

/**
 * Rendu des compositions côté serveur, pour Claude (MCP) : la page « rendu seul » de l'atelier
 * (/?rendu=1) est ouverte dans le Chromium sans tête du serveur, avec les droits de la personne
 * pour qui Claude travaille. Elle relit la composition par l'API, la rend comme l'export de
 * l'atelier et la décrit. Une page prête est gardée quelques minutes par personne et activité ;
 * ses appels passent l'un après l'autre (l'atelier garde des réglages globaux le temps d'un rendu).
 */

export interface RenderAs {
  email: string;
  name?: string;
  team: string;
}

export interface RendererOptions {
  launch: () => Promise<Browser>;
  /** Adresse du serveur lui-même (http://127.0.0.1:port), null tant qu'il n'écoute pas. */
  baseUrl: () => string | null;
  /** Cookies qui font entrer la page au nom de la personne, dans l'activité. */
  cookies: (as: RenderAs) => Array<{ name: string; value: string }>;
  /** En-têtes ajoutés (accès par mot de passe). */
  headers?: Record<string, string>;
  /** Durée de vie d'une page inutilisée (ms). */
  idleMs?: number;
  /** Délai maximal d'un appel (ms). */
  timeoutMs?: number;
}

export type RenderFn = 'ftdRender' | 'ftdInspect' | 'ftdCharte';

interface Slot {
  ctx: Promise<BrowserContext>;
  page: Promise<Page>;
  queue: Promise<unknown>;
  timer?: ReturnType<typeof setTimeout>;
  born: number;
}

export class RenderUnavailable extends Error {}

export class AtelierRenderer {
  private slots = new Map<string, Slot>();

  constructor(private opts: RendererOptions) {}

  /** Appelle une fonction de la page de rendu, au nom de la personne. */
  call<T>(as: RenderAs, fn: RenderFn, arg: unknown): Promise<T> {
    const slot = this.slot(as);
    const run = slot.queue.then(async () => {
      const page = await slot.page;
      return this.withTimeout(page.evaluate(([f, a]) => (window as unknown as Record<string, (x: unknown) => Promise<unknown>>)[f]!(a), [fn, arg] as const) as Promise<T>);
    });
    slot.queue = run.catch(() => undefined);
    this.touch(as, slot);
    return run.catch((err: Error) => {
      // une page fermée ou plantée : la prochaine demande en ouvre une neuve
      if (/Target .*closed|crash|Execution context was destroyed/i.test(err.message)) this.drop(key(as));
      throw new Error(err.message.replace(/^page\.evaluate: (Error: )?/, '').split('\n')[0]);
    });
  }

  private withTimeout<T>(p: Promise<T>): Promise<T> {
    const ms = this.opts.timeoutMs ?? 90_000;
    return new Promise((ok, ko) => {
      const t = setTimeout(() => ko(new Error(`Rendu trop long (plus de ${Math.round(ms / 1000)} s)`)), ms);
      p.then(
        (v) => (clearTimeout(t), ok(v)),
        (e) => (clearTimeout(t), ko(e)),
      );
    });
  }

  private slot(as: RenderAs): Slot {
    const k = key(as);
    const old = this.slots.get(k);
    // une page vit au plus 20 minutes : la fiche de l'activité et le catalogue y sont relus
    if (old && Date.now() - old.born < 20 * 60_000) return old;
    if (old) this.drop(k);
    const base = this.opts.baseUrl();
    if (!base) throw new RenderUnavailable('Le serveur n’écoute pas encore');
    const ctx = this.opts.launch().then(async (b) => {
      const c = await b.newContext({ viewport: { width: 800, height: 600 }, extraHTTPHeaders: this.opts.headers });
      await c.addCookies(this.opts.cookies(as).map((x) => ({ ...x, url: base })));
      return c;
    });
    const page = ctx.then(async (c) => {
      const p = await c.newPage();
      await p.goto(`${base}/?rendu=1`, { waitUntil: 'load', timeout: 60_000 });
      await p.waitForFunction(() => document.body?.dataset.rendu === 'pret', undefined, { timeout: 60_000 });
      return p;
    });
    const s: Slot = { ctx, page, queue: page.catch(() => undefined), born: Date.now() };
    // une ouverture ratée ne reste pas en mémoire
    page.catch(() => this.slots.get(k) === s && this.drop(k));
    this.slots.set(k, s);
    return s;
  }

  private touch(as: RenderAs, s: Slot) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => this.drop(key(as)), this.opts.idleMs ?? 5 * 60_000);
    s.timer.unref?.();
  }

  private drop(k: string) {
    const s = this.slots.get(k);
    if (!s) return;
    this.slots.delete(k);
    clearTimeout(s.timer);
    void s.ctx.then((c) => c.close()).catch(() => undefined);
  }

  async close() {
    for (const k of [...this.slots.keys()]) this.drop(k);
  }
}

const key = (as: RenderAs) => `${as.team}\u0000${as.email}`;
