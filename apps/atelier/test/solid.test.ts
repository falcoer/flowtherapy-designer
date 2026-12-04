import { describe, expect, it } from 'vitest';
import { frameOf, render, type Scene } from '@falcoer/engine-solid/engine';
import { lathe, loft, slab } from '@falcoer/engine-solid/mesh';

// le moteur seul, sans aucun objet de l'atelier : un pavé dont chaque face est une pièce, et un disque tourné
const box = (): Scene => {
  const ring = (x: number) => [[x, -1, -0.5], [x, 1, -0.5], [x, 1, 0.5], [x, -1, 0.5]] as Array<[number, number, number]>;
  return {
    parts: 3,
    // pièces : 0 l'avant (+x), 1 le flanc droit (−y), 2 le reste
    surfaces: [{ tris: loft([ring(-2), ring(2)], 1), shade: (_p, n) => (n[0] > 0.9 ? 0 : n[1] < -0.9 ? 1 : 2) }],
  };
};

describe('moteur de vue', () => {
  it('montre les faces tournées vers l’œil, et elles seules', () => {
    const S = box();
    const front = render(S, { yaw: 0, pitch: 0, persp: 0 }, frameOf(S, { yaw: 0, pitch: 0, persp: 0 }), 200);
    expect(front.parts[0]!.length).toBeGreaterThan(10);
    expect(front.parts[1]).toBe('');
    const side = render(S, { yaw: 90, pitch: 0, persp: 0 }, frameOf(S, { yaw: 90, pitch: 0, persp: 0 }), 200);
    expect(side.parts[0]).toBe('');
    expect(side.parts[1]!.length).toBeGreaterThan(10);
    const back = render(S, { yaw: 180, pitch: 0, persp: 0 }, frameOf(S, { yaw: 180, pitch: 0, persp: 0 }), 200);
    expect(back.parts[0]).toBe('');
    expect(back.parts[1]).toBe('');
  });

  it('le cadre ne dépend pas de l’angle autour', () => {
    const S = box();
    expect(frameOf(S, { yaw: 0, pitch: 20, persp: 0.3 })).toEqual(frameOf(S, { yaw: 70, pitch: 20, persp: 0.3 }));
  });

  it('un profil tourné est fermé et vu rond de face', () => {
    const disc = lathe([[0, -0.1], [1, -0.1], [1, 0.1], [0, 0.1]], 32);
    const S: Scene = { parts: 1, surfaces: [{ tris: disc, shade: () => 0 }] };
    // axe y : vu depuis −y (yaw 90), c'est un disque ; sa découpe tient dans la boîte
    const r = render(S, { yaw: 90, pitch: 0, persp: 0 }, frameOf(S, { yaw: 90, pitch: 0, persp: 0 }), 200);
    const nums = [...r.parts[0]!.matchAll(/-?\d*\.?\d+/g)].map((m) => Number(m[0]));
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(1);
  });
});

describe('briques', () => {
  it('un profil tourné ferme ses deux bouts', () => {
    const t = lathe([[0, -0.1], [1, -0.1], [1, 0.1], [0, 0.1]], 16);
    // aucun triangle plat, et deux fonds de 16 triangles
    let flat = 0;
    let caps = 0;
    for (let i = 0; i < t.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from(t.slice(i, i + 9));
      const n = [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)];
      if (Math.hypot(n[0]!, n[1]!, n[2]!) < 1e-9) flat++;
      else if (Math.abs(n[1]!) > 0.99 * Math.hypot(n[0]!, n[1]!, n[2]!)) caps++;
    }
    expect(flat).toBe(0);
    expect(caps).toBe(32);
  });

  it('le cadre contient le bord d’une plaque', () => {
    const S: Scene = { parts: 1, surfaces: [{ tris: slab([[-2, -1], [2, -1], [2, 1], [-2, 1]], 0), shade: () => 0 }] };
    const f = frameOf(S, { yaw: 0, pitch: 90, persp: 0 });
    expect(f.w).toBeGreaterThanOrEqual(2);
    expect(f.h).toBeGreaterThanOrEqual(4);
  });
});
