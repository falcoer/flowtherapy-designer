import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Frontières du générateur de formes, rangé en paquets :
 * - le socle (@ftd/shape-kit) n'importe aucun moteur ni aucune famille ;
 * - un moteur (@ftd/engine-*) n'importe que le socle et d'autres moteurs, jamais une famille ;
 * - une famille (@ftd/forms-*) n'importe que le socle, les moteurs et ses propres fichiers, jamais une autre famille ;
 * - aucun n'importe l'atelier ; chaque paquet utilisé est déclaré dans son package.json ;
 * - sécurité (règle de Lauris) : un module ne communique que du rendu, donc aucun accès au réseau, à la page ni au stockage.
 * Le contexte passé aux formes est une liste fermée de champs : packages/shape-kit/src/contract-guard.ts (vérifié par tsc).
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const groups = ['packages/shape-kit', ...['engines', 'forms'].flatMap((g) => readdirSync(join(ROOT, 'packages', g)).map((d) => `packages/${g}/${d}`))];
const pkgs = groups.map((dir) => {
  const pj = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8')) as { name: string; dependencies?: Record<string, string> };
  const files = readdirSync(join(ROOT, dir, 'src')).filter((f) => f.endsWith('.ts'));
  return { dir, name: pj.name, deps: new Set(Object.keys(pj.dependencies ?? {})), files };
});
const IMPORT = /^(?:import|export)\b[^;]*?\bfrom\s+'([^']+)'|\bimport\('([^']+)'\)/gm;
const kindOf = (name: string) => (name === '@ftd/shape-kit' ? 'kit' : name.startsWith('@ftd/engine-') ? 'engine' : name.startsWith('@ftd/forms-') ? 'forms' : 'other');

describe('frontières du générateur de formes', () => {
  it('les paquets existent', () => {
    expect(pkgs.filter((p) => p.name.startsWith('@ftd/engine-')).length).toBeGreaterThanOrEqual(5);
    expect(pkgs.filter((p) => p.name.startsWith('@ftd/forms-')).length).toBeGreaterThanOrEqual(9);
  });

  it("socle, moteurs et familles n'importent que ce que leur étage permet, et le déclarent", () => {
    const bad: string[] = [];
    for (const p of pkgs) {
      for (const f of p.files) {
        const src = readFileSync(join(ROOT, p.dir, 'src', f), 'utf8');
        for (const m of src.matchAll(IMPORT)) {
          const spec = (m[1] ?? m[2])!;
          const at = `${p.name}/${f} → ${spec}`;
          if (spec.startsWith('.')) {
            const to = normalize(relative(join(ROOT, p.dir, 'src'), join(ROOT, p.dir, 'src', spec)));
            if (to.startsWith('..')) bad.push(`${at} (sort du paquet)`);
            continue;
          }
          if (spec === 'polygon-clipping') {
            if (!p.deps.has(spec)) bad.push(`${at} (non déclaré)`);
            continue;
          }
          const name = spec.split('/').slice(0, 2).join('/');
          const from = kindOf(p.name);
          const to = kindOf(name);
          if (to === 'other') bad.push(`${at} (hors des paquets de formes)`);
          else if (from === 'kit' && to !== 'kit') bad.push(`${at} (le socle n'importe ni moteur ni famille)`);
          else if (from === 'engine' && to === 'forms') bad.push(`${at} (un moteur n'importe aucune famille)`);
          else if (from === 'forms' && to === 'forms' && name !== p.name) bad.push(`${at} (une famille n'importe pas une autre famille)`);
          if (name !== p.name && !p.deps.has(name)) bad.push(`${at} (non déclaré dans package.json)`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('le moteur et les formes ne touchent ni au réseau, ni à la page, ni au stockage', () => {
    const FORBIDDEN = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|document|window|globalThis|self|navigator|localStorage|sessionStorage|indexedDB|caches|cookieStore|importScripts|eval|Function|postMessage|Worker|setTimeout|setInterval|require)\b/;
    const bad: string[] = [];
    for (const p of pkgs) {
      for (const f of p.files) {
        const code = readFileSync(join(ROOT, p.dir, 'src', f), 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '')
          .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
        code.split('\n').forEach((line, i) => {
          const m = FORBIDDEN.exec(line);
          if (m) bad.push(`${p.name}/${f}:${i + 1} ${m[1]}`);
        });
        if (/\bimport\s*\(/.test(code)) bad.push(`${p.name}/${f} import()`);
      }
    }
    expect(bad).toEqual([]);
  });
});
