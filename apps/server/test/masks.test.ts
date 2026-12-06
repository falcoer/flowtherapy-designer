import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const repoLibrary = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/library');

describe('masques des personnes', () => {
  it('range un masque PNG sous sa clé et le relit', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ftd-'));
    await cp(repoLibrary, root, { recursive: true });
    const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'ftd-cache-'));
    const ateliersRoot = path.join(await mkdtemp(path.join(os.tmpdir(), 'ftd-ateliers-')), 'ateliers');
    const app = await buildApp({ libraryRoot: root, cacheRoot, ateliersRoot, webFonts: false });
    const key = 'a'.repeat(40);
    expect((await app.inject(`/api/masques/${key}`)).statusCode).toBe(404);
    const png = await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer();
    const put = await app.inject({ method: 'PUT', url: `/api/masques/${key}`, headers: { 'content-type': 'image/png' }, payload: png });
    expect(put.statusCode).toBe(200);
    const got = await app.inject(`/api/masques/${key}`);
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(got.rawPayload, png)).toBe(0);
    // ni clé inventée ni autre chose qu'un PNG
    expect((await app.inject({ method: 'PUT', url: '/api/masques/..%2F..%2Fx', headers: { 'content-type': 'image/png' }, payload: png })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/masques/${key}`, headers: { 'content-type': 'image/png' }, payload: Buffer.from('pas une image, vraiment pas') })).statusCode).toBe(400);
  });
});
