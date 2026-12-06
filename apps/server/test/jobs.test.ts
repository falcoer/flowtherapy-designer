import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { JobQueue } from '../src/jobs.js';

const tmp = async () => path.join(await mkdtemp(path.join(os.tmpdir(), 'ftd-jobs-')), 'taches.json');

describe('file des tâches de fond', () => {
  it('traite une tâche à la fois, dans l’ordre, avec progression et propriétaire', async () => {
    const q = new JobQueue(await tmp());
    const order: string[] = [];
    let busy = 0;
    let most = 0;
    q.register('essai', async (job, ctx) => {
      busy++;
      most = Math.max(most, busy);
      ctx.report(0.5, 'moitié');
      await new Promise((r) => setTimeout(r, 15));
      order.push(job.title);
      busy--;
      return { n: 1 };
    });
    const a = await q.add({ kind: 'essai', title: 'a', owner: 'ana@x.fr', input: {} });
    await q.add({ kind: 'essai', title: 'b', owner: 'bob@x.fr', input: {} });
    await q.add({ kind: 'essai', title: 'c', owner: 'ana@x.fr', input: {} });
    await q.idle();
    expect(order).toEqual(['a', 'b', 'c']);
    expect(most).toBe(1);
    expect(q.get(a.id)).toMatchObject({ state: 'done', progress: 1, owner: 'ana@x.fr', result: { n: 1 } });
  });

  it('une même image demandée deux fois ne fait qu’une tâche ; une erreur est gardée', async () => {
    const q = new JobQueue(await tmp());
    q.register('essai', async (job) => {
      await new Promise((r) => setTimeout(r, 15));
      if (job.title === 'ko') throw new Error('image illisible');
    });
    const a = await q.add({ kind: 'essai', title: 'x', owner: 'a', key: 'k1', input: {} });
    const b = await q.add({ kind: 'essai', title: 'x', owner: 'b', key: 'k1', input: {} });
    expect(b.id).toBe(a.id);
    const ko = await q.add({ kind: 'essai', title: 'ko', owner: 'a', input: {} });
    await q.idle();
    expect(q.get(ko.id)).toMatchObject({ state: 'failed', error: 'image illisible' });
  });

  it('reprend après un redémarrage les tâches qui n’étaient pas finies', async () => {
    const file = await tmp();
    const q1 = new JobQueue(file);
    const j = await q1.add({ kind: 'plus-tard', title: 'x', owner: 'a', input: {} });
    // aucune sorte « plus-tard » déclarée : la tâche reste en file, puis le serveur s'arrête
    await new Promise((r) => setTimeout(r, 50));
    const q2 = new JobQueue(file);
    let ran = false;
    q2.register('plus-tard', async () => {
      ran = true;
    });
    await q2.idle();
    expect(ran).toBe(true);
    expect(q2.get(j.id)?.state).toBe('done');
  });
});
