import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Frontière du générateur de formes : le moteur et les formes ne dépendent pas de l'atelier.
 * Ce que l'atelier leur prête (texte, silhouettes) passe par les services de l'hôte (shape-kit/host.ts).
 * Ces fichiers partiront dans leurs propres paquets : ils ne peuvent importer qu'entre eux et polygon-clipping.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '../src');
const ENGINE_FILES = ['cut.ts', 'scatter.ts', 'expr.ts', 'pattern.ts', 'assemble.ts', 'shape-module.ts', 'gesture-match.ts'];
const DIRS = ['shape-kit', 'stickers', 'solid'];
const NPM_OK = new Set(['polygon-clipping']);

const files = [...ENGINE_FILES, ...DIRS.flatMap((d) => readdirSync(join(SRC, d)).filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f}`))];
const inside = new Set(files.map((f) => normalize(f)));

describe('frontière du générateur de formes', () => {
  it("le moteur et les formes n'importent rien de l'atelier", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(SRC, f), 'utf8');
      for (const m of src.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+'([^']+)'|\bimport\('([^']+)'\)/gm)) {
        const spec = (m[1] ?? m[2])!;
        if (!spec.startsWith('.')) {
          if (!NPM_OK.has(spec)) bad.push(`${f} → ${spec}`);
          continue;
        }
        const target = normalize(relative(SRC, join(SRC, dirname(f), spec)) + (spec.endsWith('.ts') ? '' : '.ts'));
        const asIndex = normalize(relative(SRC, join(SRC, dirname(f), spec, 'index.ts')));
        if (!inside.has(target) && !inside.has(asIndex)) bad.push(`${f} → ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
