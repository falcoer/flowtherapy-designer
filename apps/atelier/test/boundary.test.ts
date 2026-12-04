import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Host } from '../src/shape-kit/host';
import type { Context } from '../src/stickers/kit';

// ce que l'atelier passe aux formes, champ par champ : un nouveau champ doit être ajouté ici sciemment (vérifié par tsc)
type ContextFields = 'each' | 'host' | 'light' | 'draft';
type HostFields = 'textCut' | 'lettersOf' | 'textEpoch' | 'silhouette';
const contextOnly: [Exclude<keyof Context, ContextFields>] extends [never] ? true : never = true;
const hostOnly: [Exclude<keyof Host, HostFields>] extends [never] ? true : never = true;
const hostHolds: [Exclude<keyof NonNullable<Context['host']>, 'text' | 'cut'>] extends [never] ? true : never = true;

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
  it('le contexte des formes ne porte que des éléments de rendu (liste fermée, vérifiée par tsc)', () => {
    expect([contextOnly, hostOnly, hostHolds]).toEqual([true, true, true]);
  });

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

  it("une famille n'importe que le socle, les moteurs et ses propres fichiers ; le moteur n'importe aucune famille", () => {
    // famille de chaque fichier de forme : elles deviendront chacune un paquet (@ftd/forms-…)
    const FAMILY: Record<string, string> = {
      'basic-forms': 'surfaces', 'organic-forms': 'surfaces', paths: 'surfaces', badges: 'surfaces',
      wave: 'paysages', 'wave-foam': 'paysages', mountain: 'paysages', cloud: 'paysages', city: 'paysages', rampart: 'paysages', forest: 'paysages', 'skyline-kit': 'paysages', arch: 'paysages',
      plants: 'plantes',
      car: 'vehicules',
      bird: 'animaux', eye: 'animaux', alpaca: 'animaux',
      humanoid: 'humanoide', rig: 'humanoide', turn: 'humanoide',
      letters: 'textes', countdown: 'textes',
      forms: 'estampes', generated: 'estampes',
      propeller: 'stickers', puddle: 'stickers',
    };
    // le catalogue (index.ts) et la table des sections connaissent toutes les familles : ils iront dans l'atelier
    const CATALOGUE = new Set(['index', 'sections']);
    const famOf = (f: string) => (f.startsWith('stickers/') ? FAMILY[f.slice(9, -3)] : undefined);
    const bad: string[] = [];
    for (const f of files) {
      if (f.startsWith('stickers/') && CATALOGUE.has(f.slice(9, -3))) continue;
      const src = readFileSync(join(SRC, f), 'utf8');
      for (const m of src.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+'([^']+)'|\bimport\('([^']+)'\)/gm)) {
        const spec = (m[1] ?? m[2])!;
        if (!spec.startsWith('.')) continue;
        const target = normalize(relative(SRC, join(SRC, dirname(f), spec)) + '.ts');
        const to = famOf(target);
        if (to && to !== famOf(f)) bad.push(`${f} → ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("le moteur et les formes ne touchent ni au réseau, ni à la page, ni au stockage", () => {
    // un module ne reçoit et ne rend que du rendu : aucun accès aux comptes, aux jetons ou à l'interface de l'atelier
    const FORBIDDEN = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|document|window|globalThis|self|navigator|localStorage|sessionStorage|indexedDB|caches|cookieStore|importScripts|eval|Function|postMessage|Worker|setTimeout|setInterval)\b/;
    const bad: string[] = [];
    for (const f of files) {
      const code = readFileSync(join(SRC, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
      code.split('\n').forEach((line, i) => {
        const m = FORBIDDEN.exec(line);
        if (m) bad.push(`${f}:${i + 1} ${m[1]}`);
      });
      if (/\bimport\s*\(/.test(code)) bad.push(`${f} import()`);
    }
    expect(bad).toEqual([]);
  });
});
