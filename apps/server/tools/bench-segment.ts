/**
 * Mesure la découpe des objets (MobileSAM) sur une ou plusieurs images : durée par étape, mémoire, nombre d'objets.
 * Usage (depuis apps/server) : npx tsx tools/bench-segment.ts <dossier des modèles> <image> [image…]
 */
import { Segmenter } from '../src/segment.js';

const [dir, ...files] = process.argv.slice(2);
if (!dir || !files.length) {
  console.error('usage : bench-segment.ts <dossier des modèles> <image> [image…]');
  process.exit(1);
}
const mb = (n: number) => Math.round(n / 1e6);
let peak = 0;
const tick = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 50);
const seg = new Segmenter(dir);
console.log('modèle présent :', await seg.available(), '· fils :', process.env.FTD_SEG_THREADS ?? '2 (défaut)');
console.log('mémoire au départ :', mb(process.memoryUsage().rss), 'Mo');
for (const f of files) {
  const t0 = performance.now();
  const steps: Array<[string, number]> = [];
  let last = '';
  const r = await seg.segment(f, (_p, step) => {
    const name = step.startsWith('points') ? 'points' : step;
    if (name !== last) steps.push([(last = name), performance.now() - t0]);
  });
  const total = performance.now() - t0;
  const marks = steps.map(([s, t], i) => `${s} ${Math.round(((steps[i + 1]?.[1] ?? total) - t) / 100) / 10} s`).join(' · ');
  console.log(`\n${f}\n  total ${Math.round(total / 100) / 10} s · ${r?.objects.length ?? 0} objets · grille ${r?.w}×${r?.h}\n  ${marks}`);
  console.log('  mémoire après :', mb(process.memoryUsage().rss), 'Mo · pic :', mb(Math.max(peak, process.memoryUsage().rss)), 'Mo');
}
clearInterval(tick);
