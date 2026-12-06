import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Tâches de fond du serveur (analyse d'une image importée…) : une file d'attente, traitée
 * une tâche à la fois (ou `concurrency`), pour que plusieurs imports simultanés de plusieurs
 * personnes ne saturent pas la machine. Chaque tâche a un propriétaire, une progression et un
 * détail lisibles dans l'écran administrateur. L'historique (les 300 dernières) est gardé sur
 * disque ; au redémarrage, une tâche en cours ou en attente repart de la file.
 */

export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  /** Sorte de tâche (ex. « objets » : découpe des objets d'une image). */
  kind: string;
  /** Titre lisible (nom de l'image…). */
  title: string;
  /** Qui l'a demandée (adresse ou « local »), et pour quelle équipe. */
  owner: string;
  ownerName?: string;
  team?: string;
  /** Clé de dédoublonnage : une même clé déjà en file ou en cours ne crée pas de seconde tâche. */
  key?: string;
  state: JobState;
  /** 0..1 */
  progress: number;
  /** Étape en cours, en mots. */
  step?: string;
  error?: string;
  /** Petit résumé du résultat (ex. nombre d'objets). */
  result?: Record<string, unknown>;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** Paramètres propres à la sorte de tâche (chemins de fichiers…). */
  input: Record<string, unknown>;
}

export interface JobContext {
  /** Avance la tâche : progression 0..1 et étape. */
  report(progress: number, step?: string): void;
  /** Vrai quand la tâche a été annulée : le travail doit s'arrêter au plus tôt. */
  cancelled(): boolean;
}

export type JobRunner = (job: Job, ctx: JobContext) => Promise<Record<string, unknown> | void>;

const KEEP = 300;

export class JobQueue {
  private jobs: Job[] = [];
  private running = new Set<string>();
  private runners = new Map<string, JobRunner>();
  private saving: Promise<void> = Promise.resolve();
  private loaded: Promise<void>;
  private seq = 0;

  constructor(
    private readonly file: string,
    private readonly concurrency = 1,
  ) {
    this.loaded = this.load();
  }

  /** Déclare ce que fait une sorte de tâche. */
  register(kind: string, run: JobRunner) {
    this.runners.set(kind, run);
    void this.loaded.then(() => this.pump());
  }

  private async load() {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Job[];
      // interrompues par un arrêt du serveur : elles repartent de la file
      this.jobs = raw.map((j) => (j.state === 'running' ? { ...j, state: 'queued', progress: 0, step: 'reprise après redémarrage' } : j));
    } catch {
      this.jobs = [];
    }
  }

  private save() {
    const data = JSON.stringify(this.jobs.slice(-KEEP));
    this.saving = this.saving.then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, data);
      await rename(tmp, this.file);
    }).catch(() => undefined);
    return this.saving;
  }

  /** Ajoute une tâche (ou rend celle de même clé déjà en file ou en cours). */
  async add(j: Pick<Job, 'kind' | 'title' | 'owner' | 'input'> & Partial<Pick<Job, 'ownerName' | 'team' | 'key'>>): Promise<Job> {
    await this.loaded;
    if (j.key) {
      const same = this.jobs.find((x) => x.key === j.key && x.kind === j.kind && (x.state === 'queued' || x.state === 'running'));
      if (same) return same;
    }
    const job: Job = {
      id: `${Date.now().toString(36)}-${(++this.seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      state: 'queued',
      progress: 0,
      createdAt: new Date().toISOString(),
      ...j,
    };
    this.jobs.push(job);
    if (this.jobs.length > KEEP * 2) this.jobs = this.jobs.filter((x, i) => x.state === 'queued' || x.state === 'running' || i >= this.jobs.length - KEEP);
    void this.save();
    this.pump();
    return job;
  }

  get(id: string) {
    return this.jobs.find((x) => x.id === id);
  }

  /** Les tâches, les plus récentes d'abord, avec leur rang dans la file pour celles en attente. */
  async list(): Promise<Array<Job & { rank?: number }>> {
    await this.loaded;
    const queued = this.jobs.filter((x) => x.state === 'queued');
    return [...this.jobs].reverse().map((x) => (x.state === 'queued' ? { ...x, rank: queued.indexOf(x) + 1 } : x));
  }

  /** Rang d'une tâche en attente (1 = la prochaine). */
  rank(id: string) {
    const queued = this.jobs.filter((x) => x.state === 'queued');
    const i = queued.findIndex((x) => x.id === id);
    return i < 0 ? undefined : i + 1;
  }

  /** Annule une tâche en attente ou en cours (celle en cours s'arrête à sa prochaine étape). */
  cancel(id: string) {
    const j = this.get(id);
    if (!j || (j.state !== 'queued' && j.state !== 'running')) return false;
    j.state = 'cancelled';
    j.finishedAt = new Date().toISOString();
    void this.save();
    return true;
  }

  /** Attend que la file soit vide (tests). */
  async idle() {
    await this.loaded;
    while (this.jobs.some((x) => x.state === 'queued' || x.state === 'running')) await new Promise((r) => setTimeout(r, 10));
    await this.saving;
  }

  private pump() {
    while (this.running.size < this.concurrency) {
      const next = this.jobs.find((x) => x.state === 'queued' && this.runners.has(x.kind));
      if (!next) return;
      this.running.add(next.id);
      void this.run(next);
    }
  }

  private async run(job: Job) {
    const runner = this.runners.get(job.kind)!;
    job.state = 'running';
    job.startedAt = new Date().toISOString();
    job.progress = 0;
    job.error = undefined;
    void this.save();
    let lastSave = 0;
    const ctx: JobContext = {
      report: (p, step) => {
        if (job.state !== 'running') return;
        job.progress = Math.max(0, Math.min(1, p));
        if (step !== undefined) job.step = step;
        // l'historique sur disque n'a pas besoin de chaque pas
        if (Date.now() - lastSave > 2000) {
          lastSave = Date.now();
          void this.save();
        }
      },
      cancelled: () => job.state === 'cancelled',
    };
    try {
      const result = await runner(job, ctx);
      if (job.state === 'running') {
        job.state = 'done';
        job.progress = 1;
        job.step = 'terminé';
        if (result) job.result = result;
      }
    } catch (err) {
      if (job.state === 'running') {
        job.state = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
      }
    } finally {
      job.finishedAt ??= new Date().toISOString();
      this.running.delete(job.id);
      void this.save();
      this.pump();
    }
  }
}
