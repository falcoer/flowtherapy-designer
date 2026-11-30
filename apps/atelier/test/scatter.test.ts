import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Stroke } from "../src/model";
import { polyline, rng, scatterAlong } from "../src/scatter";
import { sowPrints } from "../src/sow";
import type { StampDef } from "../src/stamps";
import { oldSowPrints } from "./golden/sow-legacy";
import { waveDigests } from "./golden/wave-golden";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "golden");

describe("écume de la vague : rendu identique à l’ancien", () => {
  it("chaque style × écume × graine donne la même découpe", () => {
    const now = waveDigests();
    const file = path.join(dir, "wave.json");
    if (process.env.GOLDEN)
      writeFileSync(file, JSON.stringify(now, null, 1) + "\n");
    const ref = JSON.parse(readFileSync(file, "utf8")) as Record<
      string,
      string
    >;
    expect(Object.keys(now).length).toBe(Object.keys(ref).length);
    for (const k of Object.keys(ref)) expect(now[k], k).toBe(ref[k]);
  }, 120000);
});

describe("semis de tampons : rendu identique à l’ancien", () => {
  const T = { pw: 800, ph: 600, pxPerMin: 600 };
  const def = (pair: boolean, ahead?: number) =>
    ({
      id: "x",
      name: "x",
      w: 10,
      h: 10,
      parts: [],
      pair,
      ahead,
    }) as unknown as StampDef;
  const stroke = (seed: number, n: number, density: number): Stroke => {
    const r = rng(seed);
    const pts = [];
    let x = r(),
      y = r();
    for (let i = 0; i < n; i++) {
      // des points en double de temps en temps (segments nuls)
      if (i && r() < 0.1) pts.push({ ...pts[i - 1]! });
      else
        pts.push({
          x,
          y,
          p: r() < 0.2 ? undefined : r(),
          r: i === 0 ? r() * 3 : undefined,
        });
      x += (r() - 0.4) * 0.05;
      y += (r() - 0.5) * 0.05;
    }
    return {
      pts,
      size: 0.01 + r() * 0.03,
      seed,
      sow: { density, spread: r(), persp: r() },
    } as unknown as Stroke;
  };
  it("mêmes empreintes, et la suite aléatoire reste au même point", () => {
    let count = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const pair of [false, true]) {
        const s = stroke(
          seed,
          seed % 7 === 0 ? 1 : 5 + (seed % 40),
          (seed % 10) / 10,
        );
        const d = def(pair, seed % 3 ? 0.3 : undefined);
        const [ra, rb] = [rng(seed * 31), rng(seed * 31)];
        const a = oldSowPrints(s, T, ra, d);
        const b = sowPrints(s, T, rb, d);
        expect(b).toStrictEqual(a);
        expect(rb()).toBe(ra());
        count += a.length;
      }
    }
    expect(count).toBeGreaterThan(500);
  });
});

describe("scatterAlong", () => {
  const line = polyline([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
  ]);
  it("repères : position, tangente, normale à gauche, abscisse", () => {
    const at = line.at(120);
    expect(at.p).toEqual({ x: 100, y: 20 });
    expect(at.t).toEqual({ x: 0, y: 1 });
    expect(at.n).toEqual({ x: 1, y: -0 });
    expect(at.s).toBe(120);
    expect(line.length).toBe(150);
  });
  it("pas régulier sans aléa, fin comprise ou non", () => {
    expect(scatterAlong(line, { step: 50 }).map((q) => q.s)).toEqual([
      0, 50, 100,
    ]);
    expect(
      scatterAlong(line, { step: 50, closedEnd: true }).map((q) => q.s),
    ).toEqual([0, 50, 100, 150]);
  });
  it("trois graines : régler l’échelle ne déplace pas les copies, et la n-ième copie garde son allure", () => {
    const make =
      (k: number) =>
      (_: unknown, d: { shape: () => number; warp: () => number }) => ({
        size: k * d.shape(),
        bend: d.warp(),
      });
    const a = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: 42,
      make: make(1),
    });
    const b = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: 42,
      make: make(3),
    });
    expect(b.map((q) => q.s)).toEqual(a.map((q) => q.s));
    expect(b.map((q) => q.item.bend)).toEqual(a.map((q) => q.item.bend));
    // changer le pas : les copies bougent, mais chacune garde sa déformation
    const c = scatterAlong(line, {
      step: 11,
      jitter: [0.5, 1],
      seed: 42,
      make: make(1),
    });
    expect(c.map((q) => q.item.bend)).toEqual(
      a.slice(0, c.length).map((q) => q.item.bend),
    );
    // une graine à part par suite : changer celle des déformations ne bouge ni les places ni les tailles
    const d = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: { place: 1, shape: 2, warp: 3 },
      make: make(1),
    });
    const e = scatterAlong(line, {
      step: 7,
      jitter: [0.5, 1],
      seed: { place: 1, shape: 2, warp: 9 },
      make: make(1),
    });
    expect(e.map((q) => [q.s, q.item.size])).toEqual(
      d.map((q) => [q.s, q.item.size]),
    );
    expect(e.map((q) => q.item.bend)).not.toEqual(d.map((q) => q.item.bend));
  });
});
