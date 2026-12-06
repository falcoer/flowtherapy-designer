/**
 * Tests de non-régression qui ont besoin d'un vrai canevas : on sert l'atelier avec Vite et on
 * l'interroge dans Chromium (playwright-core, déjà installé pour l'export côté serveur).
 * Hors CI, sans Chromium installé, ces tests sont sautés ; en CI ils doivent tourner.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import type { ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let page: Page | undefined;
let skip = '';

beforeAll(async () => {
  const { chromium } = await import('playwright-core');
  try {
    browser = await chromium.launch({ executablePath: process.env.FTD_CHROMIUM_PATH, args: ['--no-sandbox'] });
  } catch (e) {
    if (process.env.CI) throw e;
    skip = `Chromium indisponible : ${(e as Error).message.split('\n')[0]}`;
    return;
  }
  const { createServer } = await import('vite');
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  const addr = server.httpServer!.address() as { port: number };
  page = await browser.newPage();
  // une page vide de la même origine suffit : les modules se chargent à la demande
  await page.goto(`http://127.0.0.1:${addr.port}/@vite/client`);
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

/** Exécute `fn` dans la page, avec les modules de l'atelier (src/…) importés. */
async function run<T>(fn: string): Promise<T> {
  return page!.evaluate(`(async () => {
    const scene = await import('/src/scene.ts');
    const model = await import('/src/model.ts');
    const mold = await import('/src/mold.ts');
    const spill = await import('/src/spill.ts');
    const brush = await import('/src/brush.ts');
    const blank = await import('/src/blank.ts');
    const f = model.formatOf('a4');
    const doc = blank.blankDoc();
    const line = (y, x0 = 0.1, x1 = 0.9, n = 30) => Array.from({ length: n }, (_, i) => ({ x: x0 + (i * (x1 - x0)) / (n - 1), y, p: 0.7 }));
    const shape = (strokes, extra = {}) => ({ id: 'a', name: 'a', kind: 'shape', shape: 'rounded', anchor: { frame: 'repartition', point: 'h1/2 v1/2' }, dx: 0, dy: 0, w: 0.4, h: 0.3, guide: 1, height: 0, visible: true, strokes, ...extra });
    const alpha = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const compare = (A, B) => {
      let sum = 0, big = 0, ink = 0;
      for (let i = 3; i < A.length; i += 4) {
        const d = Math.abs(A[i] - B[i]);
        sum += d;
        if (d > 64) big++;
        if (B[i] > 64) ink++;
      }
      return { mean: sum / (A.length / 4), big, ink };
    };
    ${fn}
  })()`);
}

const t = (name: string, fn: () => Promise<void>) =>
  it(name, async (ctx) => {
    if (skip) return ctx.skip();
    await fn();
  }, 60_000);

describe('dans le navigateur', () => {
  describe('passes d’aquarelle', () => {
    t('peindre trait par trait donne la même image que tout repeindre', async () => {
      const r = await run<{ mean: number; big: number; ink: number }>(`
        const S = [
          { brush: 'acrylic', guide: 2, size: 0.03, opacity: 1, seed: 1, pts: line(0.2) },
          { brush: 'aquarelle', guide: 3, size: 0.05, opacity: 0.8, seed: 2, pts: line(0.45), wash: 1 },
          { brush: 'aquarelle', guide: 4, size: 0.05, opacity: 0.8, seed: 3, pts: line(0.55), wash: 1 },
          { brush: 'aquarelle', guide: 2, size: 0.05, opacity: 0.8, seed: 4, pts: line(0.7), wash: 2 },
        ];
        scene.forgetPaint();
        let c;
        for (let n = 1; n <= S.length; n++) c = scene.paintFor(shape(S.slice(0, n)), doc, f, 6);
        const A = alpha(c);
        scene.forgetPaint();
        const B = alpha(scene.paintFor(shape(S), doc, f, 6));
        return compare(A, B);
      `);
      expect(r.ink).toBeGreaterThan(1000);
      expect(r.mean).toBeLessThan(0.05);
      expect(r.big).toBe(0);
    });

    t('deux traits de la même passe se mêlent, une passe séchée se pose par-dessus', async () => {
      const r = await run<{ mean: number }>(`
        const a = { brush: 'aquarelle', guide: 3, size: 0.06, opacity: 0.8, seed: 2, pts: line(0.48), wash: 1 };
        const b = { brush: 'aquarelle', guide: 4, size: 0.06, opacity: 0.8, seed: 3, pts: line(0.52), wash: 1 };
        scene.forgetPaint();
        const wet = alpha(scene.paintFor(shape([a, b]), doc, f, 6));
        scene.forgetPaint();
        const dry = alpha(scene.paintFor(shape([a, { ...b, wash: 2 }]), doc, f, 6));
        return compare(wet, dry);
      `);
      // le rendu doit différer : sinon les passes humides ne font plus rien
      expect(r.mean).toBeGreaterThan(0.5);
    });
  });

  describe('Déborder', () => {
    /** Peint le trait dans la fenêtre du geste, comme l'atelier, puis en tire les contours de l'encre. */
    const SPILL = `
      const spillRings = (l, s) => {
        const { win, t } = spill.spillWindow(l, f, 6);
        const wet = document.createElement('canvas');
        wet.width = t.pw;
        wet.height = t.ph;
        brush.paintStroke(wet.getContext('2d'), spill.inWin(s, win), doc.guides, t);
        return spill.inkRings(l, f, s, doc.guides, 6, wet, win);
      };
    `;

    t('l’encre sortie de la boîte repousse la découpe', async () => {
      const r = await run<{ maxX: number; grown: boolean; molded: boolean; w0: number; w1: number }>(`${SPILL}
        const s = { brush: 'stamp', stamp: 'dot', guide: 2, size: 0.05, opacity: 1, seed: 5, pts: line(0.5, 0.7, 1.4, 12) };
        const l = shape([]);
        const rings = spillRings(l, s);
        const maxX = Math.max(...rings.flat().map((p) => p.x));
        const g = mold.growPatch({ ...l, strokes: [s] }, f, rings);
        return { maxX, grown: !!g.cut, molded: !!g.molded, w0: l.w, w1: g.w ?? l.w };
      `);
      expect(r.maxX).toBeGreaterThan(1.2);
      expect(r.grown).toBe(true);
      expect(r.molded).toBe(true);
      expect(r.w1).toBeGreaterThan(r.w0 * 1.15);
    });

    t('les poils ne sont pas tranchés par la fenêtre de l’aperçu', async () => {
      // pendant le geste, l'aperçu des poils n'est fait que de pastilles : les brins vont au-delà
      const r = await run<{ preview: number[]; full: number[] }>(`
        const s = { brush: 'hair', guide: 2, size: 0.04, opacity: 1, seed: 9, hairLen: 0.8, pts: line(0.5, 0.6, 1.3, 20) };
        const l = shape([]);
        const box = (wetPaint) => {
          const { win, t } = spill.spillWindow(l, f, 6);
          const wet = document.createElement('canvas');
          wet.width = t.pw;
          wet.height = t.ph;
          wetPaint(wet.getContext('2d'), spill.inWin(s, win), t);
          const pts = spill.inkRings(l, f, s, doc.guides, 6, wet, win).flat();
          return [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))];
        };
        return {
          preview: box((ctx, ws, t) => brush.previewStamps(ctx, ws, doc.guides, t, 0)),
          full: box((ctx, ws, t) => brush.paintStroke(ctx, ws, doc.guides, t)),
        };
      `);
      // même encre, que l'aperçu soit fait de pastilles ou des vrais brins
      r.full.forEach((v, i) => expect(Math.abs(r.preview[i]! - v)).toBeLessThan(0.01));
      // les brins dépassent nettement le bout du geste
      expect(r.full[2]).toBeGreaterThan(1.4);
    });

    t('l’encre restée dans la découpe ne change rien', async () => {
      const r = await run<{ rings: number; patch: string[] }>(`${SPILL}
        const s = { brush: 'stamp', stamp: 'dot', guide: 2, size: 0.03, opacity: 1, seed: 6, pts: line(0.5, 0.4, 0.6, 6) };
        const l = shape([]);
        const rings = spillRings(l, s);
        return { rings: rings.length, patch: Object.keys(mold.growPatch({ ...l, strokes: [s] }, f, rings)) };
      `);
      expect(r.rings).toBeGreaterThan(0);
      expect(r.patch).toEqual([]);
    });

    t('après un débordement, la peinture reprise vaut une repeinture complète', async () => {
      const r = await run<{ mean: number; big: number; ink: number; w: number; w0: number }>(`
        const S = [
          { brush: 'acrylic', guide: 2, size: 0.03, opacity: 1, seed: 1, pts: line(0.3) },
          { brush: 'aquarelle', guide: 3, size: 0.04, opacity: 0.8, seed: 2, pts: line(0.5), wash: 7 },
        ];
        const extra = { brush: 'aquarelle', guide: 4, size: 0.04, opacity: 0.8, seed: 3, pts: line(0.6, 0.5, 0.9), wash: 7 };
        scene.forgetPaint();
        const l = shape(S);
        const w0 = scene.paintFor(l, doc, f, 8).width;
        const ink = [[{ x: 0.9, y: -0.3 }, { x: 1.4, y: -0.3 }, { x: 1.4, y: 0.4 }, { x: 0.9, y: 0.4 }]];
        const g = mold.growPatch({ ...l, strokes: [...S, extra] }, f, ink);
        const l2 = { ...l, ...g };
        const kept = scene.paintFor(l2, doc, f, 8);
        const w = kept.width;
        const A = alpha(kept);
        scene.forgetPaint();
        return { ...compare(A, alpha(scene.paintFor(l2, doc, f, 8))), w, w0 };
      `);
      expect(r.w).toBeGreaterThan(r.w0);
      expect(r.ink).toBeGreaterThan(10_000);
      expect(r.mean).toBeLessThan(0.5);
      expect(r.big / r.ink).toBeLessThan(0.001);
    });
  });

  describe('cache de peinture', () => {
    t('la peinture d’une couche retirée est lâchée', async () => {
      const r = await run<{ before: number; after: number; again: number }>(`
        scene.forgetPaint();
        const S = [{ brush: 'acrylic', guide: 2, size: 0.03, opacity: 1, seed: 1, pts: line(0.3) }];
        const c = scene.paintFor(shape(S), doc, f, 6);
        const before = c.width;
        scene.prunePaints(['autre']);
        const after = c.width;
        return { before, after, again: scene.paintFor(shape(S), doc, f, 6).width };
      `);
      expect(r.before).toBeGreaterThan(0);
      expect(r.after).toBe(0);
      expect(r.again).toBe(r.before);
    });
  });

  describe('objet sans surface', () => {
    t('seul le bord se dessine : ni teinte, ni matière, ni volume, ni ombre de la surface', async () => {
      const r = await run<Record<string, number>>(`
        const k = 400 / f.width;
        const draw = (l) => {
          const c = document.createElement('canvas');
          c.width = Math.round(f.width * k);
          c.height = Math.round(f.height * k);
          const ctx = c.getContext('2d');
          ctx.setTransform(k, 0, 0, k, 0, 0);
          scene.drawLayers(ctx, { ...doc, layers: [l] }, f, { scale: k, onImage: () => {} });
          return c;
        };
        // encre dans la boîte du milieu (la surface) et sur toute l'image
        const ink = (c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let all = 0, mid = 0;
          for (let y = 0; y < c.height; y++)
            for (let x = 0; x < c.width; x++)
              if (d[(y * c.width + x) * 4 + 3] > 40) {
                all++;
                if (Math.abs(x / c.width - 0.5) < 0.1 && Math.abs(y / c.height - 0.5) < 0.05) mid++;
              }
          return { all, mid };
        };
        const border = { style: 'round', guide: 2, width: 0.02 };
        const full = ink(draw(shape([], { border, bevel: 0.5, extrude: 0.5, height: 0.4 })));
        const edge = ink(draw(shape([], { border, bevel: 0.5, extrude: 0.5, height: 0.4, hollow: true })));
        const none = ink(draw(shape([], { hollow: true, height: 0.4 })));
        return { fullMid: full.mid, fullAll: full.all, edgeMid: edge.mid, edgeAll: edge.all, none: none.all, opaque: scene.hollowOf(shape([], { hollow: true })) ? 1 : 0 };
      `);
      expect(r.fullMid).toBeGreaterThan(500);
      // le milieu est vide, le bord est toujours là
      expect(r.edgeMid).toBe(0);
      expect(r.edgeAll).toBeGreaterThan(300);
      expect(r.edgeAll).toBeLessThan(r.fullAll / 2);
      // sans bord, il ne reste rien, pas même une ombre
      expect(r.none).toBe(0);
      expect(r.opaque).toBe(1);
    });
  });
  describe('surface inversée en 3D', () => {
    t('un ensemble inversé donne une seule plaque, percée de toutes ses fenêtres', async () => {
      const r = await run<Record<string, number>>(`
        const px = await import('/src/parallax.tsx');
        const a = shape([], { id: 'g1', invert: true, link: 'e', w: 0.2, h: 0.2, dx: -0.25 });
        const b = shape([], { id: 'g2', invert: true, link: 'e', w: 0.2, h: 0.2, dx: 0.25 });
        const k = 300 / f.width;
        const plates = px.buildPlates({ ...doc, layers: [a, b] }, f, k);
        const P = plates[plates.length - 1];
        // alpha de la plaque à un point de la page (u, v en fraction)
        const at = (u, v) => P.c.getContext('2d').getImageData(Math.round(u * f.width * k) - P.x, Math.round(v * f.height * k) - P.y, 1, 1).data[3];
        return { n: plates.length, left: at(0.25, 0.5), right: at(0.75, 0.5), mid: at(0.5, 0.5) };
      `);
      // la feuille + une plaque pour l'ensemble
      expect(r.n).toBe(2);
      expect(r.left).toBe(0);
      expect(r.right).toBe(0);
      expect(r.mid).toBeGreaterThan(200);
    });
  });
  describe('pièce fondue en 3D', () => {
    t('une ombre en Produit se fond dans la plaque de son ensemble au lieu d’en faire une à sa teinte brute', async () => {
      const r = await run<Record<string, number>>(`
        const px = await import('/src/parallax.tsx');
        const body = shape([], { id: 'b', link: 'e' });
        // l'ombre : la moitié droite de la forme, même teinte, en Produit
        const shade = shape([], { id: 's', link: 'e', blend: 'multiply', w: 0.2, dx: 0.1 });
        const k = 300 / f.width;
        const plates = px.buildPlates({ ...doc, layers: [body, shade] }, f, k);
        const P = plates[plates.length - 1];
        const at = (u) => P.c.getContext('2d').getImageData(Math.round(u * f.width * k) - P.x, Math.round(0.5 * f.height * k) - P.y, 1, 1).data;
        const [l, rr] = [at(0.4), at(0.6)];
        return { n: plates.length, left: l[0] + l[1] + l[2], right: rr[0] + rr[1] + rr[2], alpha: rr[3] };
      `);
      // la feuille + une plaque pour l'ensemble
      expect(r.n).toBe(2);
      expect(r.right).toBeLessThan(r.left - 30);
      expect(r.alpha).toBeGreaterThan(200);
    });
  });
  describe('double bord écarté', () => {
    t('un écart vide sépare les deux bandes, aussi au bord d’une fenêtre de cache', async () => {
      const r = await run<Record<string, number>>(`
        const k = 800 / f.width;
        const draw = (l) => {
          const c = document.createElement('canvas');
          c.width = Math.round(f.width * k);
          c.height = Math.round(f.height * k);
          const ctx = c.getContext('2d');
          ctx.setTransform(k, 0, 0, k, 0, 0);
          scene.drawLayers(ctx, { ...doc, layers: [l] }, f, { scale: k, onImage: () => {} });
          return c;
        };
        // nombre de passages encre → vide sur l'horizontale du milieu, de u0 à u1
        const runs = (c, u0, u1) => {
          const y = Math.round(c.height / 2);
          const d = c.getContext('2d').getImageData(0, y, c.width, 1).data;
          let n = 0, prev = false;
          for (let x = Math.round(u0 * c.width); x < Math.round(u1 * c.width); x++) {
            const ink = d[x * 4 + 3] > 128;
            if (ink && !prev) n++;
            prev = ink;
          }
          return n;
        };
        const bd = (gap) => ({ style: 'double', guide: 2, guide2: 3, width: 0.02, gap });
        return {
          stuck: runs(draw(shape([], { border: bd(undefined) })), 0.5, 0.95),
          apart: runs(draw(shape([], { border: bd(1.5) })), 0.5, 0.95),
          // cache : le bord se pose dans la fenêtre, depuis son bord vers le milieu
          plateStuck: runs(draw(shape([], { border: bd(undefined), invert: true })), 0.5, 0.95),
          plateApart: runs(draw(shape([], { border: bd(1.5), invert: true })), 0.5, 0.95),
          bands: scene.borderBands(bd(1.5)),
        };
      `);
      // collées : une seule plage d'encre (la forme et ses deux bandes) ; écartées : la bande extérieure se détache
      expect(r.stuck).toBe(1);
      expect(r.apart).toBe(2);
      // fenêtre : vide au milieu puis bande, écart, bande collée au cache
      expect(r.plateStuck).toBe(1);
      expect(r.plateApart).toBe(2);
      expect(r.bands).toBe(3.5);
    });
  });
  describe('surface inversée', () => {
    t('la surface couvre la page, la découpe devient une fenêtre', async () => {
      const r = await run<Record<string, number>>(`
        const k = 400 / f.width;
        const draw = (l) => {
          const c = document.createElement('canvas');
          c.width = Math.round(f.width * k);
          c.height = Math.round(f.height * k);
          const ctx = c.getContext('2d');
          ctx.setTransform(k, 0, 0, k, 0, 0);
          scene.drawLayers(ctx, { ...doc, layers: [l] }, f, { scale: k, onImage: () => {} });
          return c;
        };
        const at = (c, u, v) => c.getContext('2d').getImageData(Math.round(u * c.width), Math.round(v * c.height), 1, 1).data[3];
        const plain = draw(shape([]));
        const inv = draw(shape([], { invert: true, bevel: 0.3, height: 0.2 }));
        return {
          plainMid: at(plain, 0.5, 0.5), plainCorner: at(plain, 0.05, 0.05),
          invMid: at(inv, 0.5, 0.5), invCorner: at(inv, 0.05, 0.05), invEdge: at(inv, 0.98, 0.98),
          // ensemble inversé : une seule plaque percée des deux fenêtres
          ...(() => {
            const a = shape([], { id: 'g1', invert: true, link: 'e', w: 0.2, h: 0.2, dx: -0.25 });
            const b = shape([], { id: 'g2', invert: true, link: 'e', w: 0.2, h: 0.2, dx: 0.25 });
            // deux pièces qui se chevauchent : la fenêtre est leur réunion, le chevauchement reste ouvert
            const o1 = shape([], { id: 'o1', invert: true, link: 'u', w: 0.4, h: 0.3, dx: -0.08 });
            const o2 = shape([], { id: 'o2', invert: true, link: 'u', w: 0.4, h: 0.3, dx: 0.08 });
            const cu = document.createElement('canvas');
            cu.width = Math.round(f.width * k);
            cu.height = Math.round(f.height * k);
            const ux = cu.getContext('2d');
            ux.setTransform(k, 0, 0, k, 0, 0);
            scene.drawLayers(ux, { ...doc, layers: [o1, o2] }, f, { scale: k, onImage: () => {} });
            const c = document.createElement('canvas');
            c.width = Math.round(f.width * k);
            c.height = Math.round(f.height * k);
            const ctx = c.getContext('2d');
            ctx.setTransform(k, 0, 0, k, 0, 0);
            scene.drawLayers(ctx, { ...doc, layers: [a, b] }, f, { scale: k, onImage: () => {} });
            return { overlap: at(cu, 0.5, 0.5), groupLeft: at(c, 0.25, 0.5), groupRight: at(c, 0.75, 0.5), groupMid: at(c, 0.5, 0.5) };
          })(),
          // peinture du cache : posée sur la plaque, hors de la boîte de la forme
          paintDiff: (() => {
            const rgb = (c, u, v) => Array.from(c.getContext('2d').getImageData(Math.round(u * c.width), Math.round(v * c.height), 1, 1).data.slice(0, 3));
            const plain = draw(shape([], { invert: true }));
            const painted = draw(shape([], { invert: true, platePaint: [{ brush: 'acrylic', guide: 3, size: 0.03, opacity: 1, seed: 1, pts: line(0.2, 0.1, 0.9) }] }));
            const m = Math.min(f.width, f.height);
            const v = (0.2 * (f.height + 0.4 * m) - 0.2 * m) / f.height;
            const [a, b] = [rgb(plain, 0.5, v), rgb(painted, 0.5, v)];
            return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
          })(),
          // image : sa silhouette perce le cache, la photo elle-même ne se dessine pas
          photoMid: at(draw(shape([], { kind: 'photo', shape: undefined, src: 'data:image/png;base64,iVBORw0KGgo=', cut: 'M0.2 0.2L0.8 0.2L0.8 0.8L0.2 0.8Z', invert: true })), 0.5, 0.5),
          photoCorner: at(draw(shape([], { kind: 'photo', shape: undefined, src: 'data:image/png;base64,iVBORw0KGgo=', cut: 'M0.2 0.2L0.8 0.2L0.8 0.8L0.2 0.8Z', invert: true })), 0.05, 0.05),
          // dégradé du cache : sa place se règle sur la plaque (plateGrad), toute la page
          gradDiff: (() => {
            const gdoc = { ...doc, guides: [...doc.guides, { name: 'g', type: 'gradient', stops: ['#000000', '#ffffff'] }] };
            const gi = gdoc.guides.length - 1;
            const rgb = (l) => {
              const c = document.createElement('canvas');
              c.width = Math.round(f.width * k);
              c.height = Math.round(f.height * k);
              const ctx = c.getContext('2d');
              ctx.setTransform(k, 0, 0, k, 0, 0);
              scene.drawLayers(ctx, { ...gdoc, layers: [l] }, f, { scale: k, onImage: () => {} });
              return Array.from(ctx.getImageData(Math.round(0.05 * c.width), Math.round(0.05 * c.height), 1, 1).data.slice(0, 3));
            };
            const a = rgb(shape([], { invert: true, guide: gi, plateGrad: { cx: 0.5, cy: 0.5, angle: 0, spread: 1 } }));
            const b = rgb(shape([], { invert: true, guide: gi, plateGrad: { cx: 0.5, cy: 0.5, angle: 180, spread: 1 } }));
            return Math.abs(a[0] - b[0]);
          })(),
          flag: scene.invertOf(shape([], { invert: true })) ? 1 : 0,
          hollowWins: scene.invertOf(shape([], { invert: true, hollow: true })) ? 1 : 0,
        };
      `);
      expect(r.plainMid).toBeGreaterThan(200);
      expect(r.plainCorner).toBe(0);
      // inversée : le milieu (la découpe) est vide, toute la page autour est couverte jusqu'au bord
      expect(r.invMid).toBe(0);
      expect(r.invCorner).toBeGreaterThan(200);
      expect(r.invEdge).toBeGreaterThan(200);
      expect(r.gradDiff).toBeGreaterThan(100);
      expect(r.photoMid).toBe(0);
      expect(r.photoCorner).toBeGreaterThan(200);
      expect(r.paintDiff).toBeGreaterThan(40);
      expect(r.overlap).toBe(0);
      expect(r.groupLeft).toBe(0);
      expect(r.groupRight).toBe(0);
      expect(r.groupMid).toBeGreaterThan(200);
      expect(r.flag).toBe(1);
      expect(r.hollowWins).toBe(0);
    });
  });
  describe('surface déformée gardée et posée en WebGL', () => {
    // un oiseau qui bat des ailes, peint d'un dégradé et d'un trait : sa surface se plie avec lui
    const setup = `
      const anim = await import('/src/anim.ts');
      const wgl = await import('/src/warp-gl.ts');
      anim.setAnimTiming({ period: 1, count: 4 });
      doc.guides.push({ name: 'g', type: 'gradient', stops: ['#ff0044', '#2244ff', '#ffee00'] });
      const G = doc.guides.length - 1;
      const bird = anim.GENERATORS.find((g) => g.kind === 'bird');
      const S = [{ brush: 'acrylic', guide: 2, size: 0.04, opacity: 1, seed: 1, pts: line(0.5, 0.05, 0.95) }];
      const L = { ...shape(S, { anim: anim.newAnim(bird, {}), w: 0.6, h: 0.4 }), shape: undefined, guide: G };
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = Math.round((600 * f.height) / f.width);
      const k = 600 / f.width;
      const draw = (d, t) => {
        anim.setAnimTime(t);
        const ctx = c.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.setTransform(k, 0, 0, k, 0, 0);
        scene.drawLayers(ctx, d, f, { scale: k, onImage: () => {} });
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const diff = (A, B) => {
        let sum = 0, big = 0;
        for (let i = 0; i < A.length; i++) {
          const d = Math.abs(A[i] - B[i]);
          sum += d;
          if (d > 64) big++;
        }
        return { mean: sum / A.length, big };
      };
    `;
    t('la surface gardée donne la même image que la surface refaite à chaque image', async () => {
      const r = await run<{ mean: number; big: number; kept: number }>(`${setup}
        const d = { ...doc, layers: [L] };
        wgl.warpGLTest({ gl: false, cache: false });
        const A = draw(d, 0.3);
        wgl.warpGLTest({ gl: false, cache: true });
        draw(d, 0.1);
        const B = draw(d, 0.3);
        const kept = wgl.warpGLState().kept;
        wgl.warpGLTest({ gl: true, cache: true, force: false });
        return { ...diff(A, B), kept };
      `);
      expect(r.kept).toBe(1);
      expect(r.mean).toBe(0);
    });
    t('une couleur changée dans la palette se voit tout de suite sur la surface gardée', async () => {
      const r = await run<{ before: number[]; after: number[] }>(`${setup}
        wgl.warpGLTest({ gl: false, cache: true });
        const d = { ...doc, layers: [{ ...L, strokes: [] }] };
        const at = (P) => { const x = 300, y = Math.round(c.height / 2); const i = (y * c.width + x) * 4; return [P[i], P[i + 1], P[i + 2], P[i + 3]]; };
        const before = at(draw(d, 0.3));
        const guides = doc.guides.slice();
        guides[G] = { name: 'g', type: 'color', color: '#00ff00' };
        const after = at(draw({ ...d, guides }, 0.3));
        wgl.warpGLTest({ gl: true, cache: true, force: false });
        return { before, after };
      `);
      expect(r.after[1]).toBeGreaterThan(200);
      expect(r.after[0]).toBeLessThan(40);
      expect(r.before).not.toEqual(r.after);
    });
    t('posée en WebGL, la surface pliée est celle du dessin par morceaux', async () => {
      const r = await run<{ mean: number; big: number; gl: boolean }>(`${setup}
        const d = { ...doc, layers: [L] };
        wgl.warpGLTest({ gl: false, cache: true });
        const A = draw(d, 0.3);
        wgl.warpGLTest({ gl: true, cache: true, force: true });
        const gl = wgl.warpGLState().gl;
        const B = draw(d, 0.3);
        wgl.warpGLTest({ gl: true, cache: true, force: false });
        return { ...diff(A, B), gl };
      `);
      // sans WebGL du tout (navigateur de test sans carte graphique ni rendu logiciel), rien à comparer
      if (!r.gl) return;
      expect(r.mean).toBeLessThan(0.05);
      expect(r.big).toBeLessThan(200);
    });
  });

  describe('vague tirée d’un trait', () => {
    const place = (x0: number, x1: number) => `
      const anim = await import('/src/anim.ts');
      // un paquet du moteur, servi par vite sous /@id/
      const gm = await import('/@id/@falcoer/engine-gesture/gesture-match');
      model.setAnchorMargin(0.06);
      const wave = anim.SHAPE_GENERATORS.wave;
      const pts = Array.from({ length: 200 }, (_, i) => { const t = i / 199; return { x: ${x0} + (${x1} - ${x0}) * t, y: 150 - 25 * Math.abs(Math.sin(Math.PI * 3 * t)) }; });
      const g = gm.readGesture(pts);
      const ext = gm.extentOf(wave.gesture, g, model.edgeLines(f), 5);
      const { set, box } = wave.fromGesture(anim.newAnim(wave), g, ext);
      const m = Math.min(f.width, f.height);
      const a = model.anchorFor(doc.frame, f, box.x + box.w / 2, box.y + box.h / 2);
      const layer = { id: 'w', name: 'w', kind: 'shape', anchor: a.anchor, dx: a.dx, dy: a.dy, w: box.w / m, h: box.h / m, guide: 0, anim: { ...anim.newAnim(wave, set), part: 'water' }, height: 0, visible: true, strokes: [], pins: ext.pins };
      const before = scene.pageBounds(layer, f);
      const e1 = model.edgeLines(f).margin;
      const f2 = model.formatOf('carre');
      model.setAnchorMargin(0.05);
      const held = scene.holdPins({ ...doc, layers: [layer] }, f2).layers[0];
      const after = scene.pageBounds(held, f2);
      const e2 = model.edgeLines(f2).margin;
      model.setAnchorMargin(0);
      return { pins: ext.pins, before, after, e1, e2 };`;
    t('un bout près de la marge s’y accroche et la suit au changement de format ; l’eau va jusqu’à la marge basse', async () => {
      const r = await run<{ pins: Record<string, unknown>; before: Box; after: Box; e1: Side; e2: Side }>(place(14, 150));
      expect(r.pins).toEqual({ left: 'margin', bottom: 'margin' });
      expect(r.before.x0).toBeCloseTo(r.e1.left, 0);
      expect(r.before.y1).toBeCloseTo(r.e1.bottom, 0);
      expect(r.after.x0).toBeCloseTo(r.e2.left, 0);
      expect(r.after.y1).toBeCloseTo(r.e2.bottom, 0);
    });
    t('deux bouts accrochés : la vague tient de marge à marge dans le nouveau format', async () => {
      const r = await run<{ pins: Record<string, unknown>; before: Box; after: Box; e1: Side; e2: Side }>(place(14, 195));
      expect(r.pins).toEqual({ left: 'margin', right: 'margin', bottom: 'margin' });
      expect(r.after.x0).toBeCloseTo(r.e2.left, 0);
      expect(r.after.x1).toBeCloseTo(r.e2.right, 0);
      expect(r.after.y1).toBeCloseTo(r.e2.bottom, 0);
    });
  });

  describe('formes qui suivent la lampe', () => {
    t('montagne : l’ombre change de côté avec la lampe de la scène, la forme reste', async () => {
      const r = await run<Record<string, boolean[]>>(`
        const anim = await import('/src/anim.ts');
        const out = {};
        for (const kind of ['mountain']) {
          const g = anim.SHAPE_GENERATORS[kind];
          const base = { id: kind, name: kind, kind: 'shape', anchor: { frame: 'repartition', point: 'h1/2 v1/2' }, dx: 0, dy: 0, w: 0.8, h: 0.4, guide: 0, height: 0, visible: true, strokes: [] };
          const shade = { ...base, anim: { ...anim.newAnim(g), part: 'shade' } };
          const body = { ...base, anim: { ...anim.newAnim(g), part: kind === 'cloud' ? 'body' : 'rock' } };
          const at = (x) => { scene.setLitScene({ ...doc, lamp: { x, y: 0.1, z: 0.5, color: '#ffffff' } }, f); return [scene.cutOf(shade), scene.cutOf(body)]; };
          const [sl, bl] = at(0.05);
          const [sr, br] = at(0.95);
          scene.setLitScene(null);
          out[kind] = [sl !== sr, bl === br, sl.length > 20];
        }
        return out;`);
      expect(r.mountain).toEqual([true, true, true]);
    });
  });
});
type Box = { x0: number; y0: number; x1: number; y1: number };
type Side = { left: number; right: number; top: number; bottom: number };
