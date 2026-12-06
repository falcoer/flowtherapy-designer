import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { decodeRle, encodeRle, pickObjects } from '../src/segment.js';

const repoLibrary = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/library');

describe('analyses d’images en tâche de fond', () => {
  it('met l’image en file, une seule tâche par image ; l’administrateur voit propriétaire et détail', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ftd-'));
    await cp(repoLibrary, root, { recursive: true });
    const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'ftd-cache-'));
    const ateliersRoot = path.join(await mkdtemp(path.join(os.tmpdir(), 'ftd-ateliers-')), 'ateliers');
    // pas de modèle dans ce dossier : la tâche échoue proprement
    const app = await buildApp({ libraryRoot: root, cacheRoot, ateliersRoot, webFonts: false, modelsRoot: path.join(cacheRoot, 'aucun') });
    const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 200, g: 100, b: 50 } } }).jpeg().toBuffer();
    const send = async () => {
      const b = '----ftd';
      const body = Buffer.concat([
        Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="key"\r\n\r\n${'b'.repeat(40)}\r\n--${b}\r\nContent-Disposition: form-data; name="title"\r\n\r\nConcert\r\n--${b}\r\nContent-Disposition: form-data; name="file"; filename="c.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
        jpg,
        Buffer.from(`\r\n--${b}--\r\n`),
      ]);
      return app.inject({ method: 'POST', url: '/api/analyses', headers: { 'content-type': `multipart/form-data; boundary=${b}` }, payload: body });
    };
    const r1 = await send();
    expect(r1.statusCode).toBe(200);
    const id = r1.json().job.id;
    const list = (await app.inject('/api/taches')).json();
    expect(list.model).toBe(false);
    expect(list.jobs[0]).toMatchObject({ id, kind: 'objets', title: 'Concert', owner: 'local' });
    // attendre la fin (échec : pas de modèle)
    for (let i = 0; i < 100 && ['queued', 'running'].includes((await app.inject(`/api/taches/${id}`)).json().state); i++) await new Promise((r) => setTimeout(r, 20));
    const j = (await app.inject(`/api/taches/${id}`)).json();
    expect(j.state).toBe('failed');
    expect(j.error).toMatch(/Modèle de découpe absent/);
    expect((await app.inject({ method: 'POST', url: `/api/taches/${id}/relancer` })).statusCode).toBe(200);
    expect((await app.inject(`/api/masques/${'b'.repeat(40)}/objets`)).statusCode).toBe(404);
    // réanalyse : l'image envoyée (et celles de la bibliothèque) remises en file, sans doublon
    for (let i = 0; i < 100 && (await app.inject('/api/taches')).json().jobs.some((x: { state: string }) => x.state === 'queued' || x.state === 'running'); i++) await new Promise((r) => setTimeout(r, 20));
    const re = await app.inject({ method: 'POST', url: '/api/taches/reanalyser', payload: { mode: 'manquantes' } });
    expect(re.statusCode).toBe(200);
    expect(re.json().queued).toBeGreaterThanOrEqual(1);
    const again = (await app.inject('/api/taches')).json().jobs.filter((x: { key?: string }) => x.key === 'b'.repeat(40));
    expect(again[0].title).toBe('Concert');
  });
});

describe('tri des objets découpés', () => {
  it('garde un objet sûr et stable, écarte les doublons et les incertains', () => {
    const LOW = 256;
    const square = (x0: number, y0: number, s: number, v = 5) => {
      const l = new Float32Array(LOW * LOW).fill(-5);
      for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) l[y * LOW + x] = v;
      return l;
    };
    const objs = pickObjects(
      [
        { logits: square(10, 10, 40), iou: 0.95 },
        { logits: square(11, 10, 40), iou: 0.93 },
        { logits: square(100, 100, 30), iou: 0.9 },
        { logits: square(150, 20, 30), iou: 0.5 },
        { logits: square(180, 150, 30, 0.5), iou: 0.97 },
      ],
      200,
      200,
    );
    expect(objs.length).toBe(2);
    expect(objs[0]!.box).toEqual([10 / 200, 10 / 200, 50 / 200, 50 / 200]);
    const bits = decodeRle(objs[1]!.rle, 200 * 200);
    expect(bits[110 * 200 + 110]).toBe(1);
    expect(bits[5]).toBe(0);
    expect(decodeRle(encodeRle(bits), bits.length)).toEqual(bits);
  });
});
