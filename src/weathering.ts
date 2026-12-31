import * as THREE from 'three';
import { Faces } from './lowpoly.ts';
import { surfaceMaterial, weave } from './surfaces.ts';
import { SHELL } from './sim/building.ts';
import { clamp, lerp, seeded, type Triple } from './sim/util.ts';

// What sun and rain did to the outside of the buildings: streaks under the roof, plaster that peels off over the
// plinth, chips and cracks. It is one texture for all of them, made while the game loads. A face keeps its own colour,
// and the texture only says how much lighter or darker the paint has become there, so it adds no shapes.

/** What a face is made of, which decides how it ages. */
export type Finish = 'plaster' | 'paint' | 'plinth' | 'concrete' | 'plain';
/** How much of the red, green and blue is left. */
type Tint = [number, number, number];

const WIDE = 20, W = 2048, PAD = 8; // metres and pixels from left to right, after which it starts over, and spare rows between the bands
const EAVES = SHELL.height - 0.15; // where the walls end, under the cap

/** The texture has one band above the other for each finish: the metres it covers from bottom to top, its rows, and how bright it can get. */
const BANDS: Record<Finish, { from: number; to: number; rows: number; most: number }> = {
  plaster: { from: 0.6, to: EAVES, rows: 1024, most: 1.2 },
  paint: { from: 0, to: SHELL.height + 1.6, rows: 400, most: 1.6 },
  plinth: { from: 0, to: 0.6, rows: 96, most: 4.6 },
  concrete: { from: -9.6, to: SHELL.height + 1.6, rows: 496, most: 1.3 },
  plain: { from: 0, to: 1, rows: 32, most: 1 },
};
const FINISHES = Object.keys(BANDS) as Finish[], ROWS = FINISHES.reduce((sum, f) => sum + BANDS[f].rows, 0);
const start = (f: Finish) => FINISHES.slice(0, FINISHES.indexOf(f)).reduce((sum, g) => sum + BANDS[g].rows, 0);

const smooth = (t: number) => t * t * (3 - 2 * t);
/** From 0 to 1 while `v` goes from a to b. */
const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);
/** Always the same numbers, so that everybody in a room sees the same walls. */
const random = seeded(7);
/** Soft spots of about `du` by `dy` metres, from 0 to 1. Gives one row of the texture at a time. */
function spots(du: number, dy: number) {
  const n = Math.round(WIDE / du), m = 89, row = new Float32Array(W);
  const grid = Float32Array.from({ length: n * m }, random);
  // For each pixel the two columns of the grid it lies between, and how far it is from the first to the second.
  const left = new Uint16Array(W), right = new Uint16Array(W), share = new Float32Array(W);
  for (let i = 0; i < W; i++) { const c = (i * n) / W; left[i] = Math.floor(c); right[i] = (left[i] + 1) % n; share[i] = smooth(c - left[i]); }
  return (y: number) => {
    const at = y / dy + m * 50, j = Math.floor(at), t = smooth(at - j), a = (j % m) * n, b = ((j + 1) % m) * n;
    for (let i = 0; i < W; i++) {
      const k = left[i], l = right[i], s = share[i];
      const low = grid[a + k] + (grid[a + l] - grid[a + k]) * s, high = grid[b + k] + (grid[b + l] - grid[b + k]) * s;
      row[i] = low + (high - low) * t;
    }
    return row;
  };
}

/** Puts the pixels of one row of a band, from left to right. Rows come from top to bottom, `y` in metres. */
type Painter = (y: number, put: (r: number, g: number, b: number) => void) => void;

const BARE: Tint = [0.7, 0.62, 0.53], GRIME: Tint = [0.27, 0.27, 0.25], CHIP: Tint = [4.3, 3.9, 3.2];

function plaster(): Painter {
  const cloud = spots(3.3, 2.6), patch = spots(0.8, 0.7), rough = spots(0.2, 0.17), fine = spots(0.06, 0.05), grain = spots(0.022, 0.025);
  const climb = spots(1.7, 40), reach = spots(0.8, 40), run = spots(0.13, 2.6), thin = spots(0.045, 1.4), damp = spots(2.6, 3.4), line = spots(1.9, 0.8), where = spots(1.9, 1.5);
  // Of the row above and of this one: how bare the wall is, and on which side of a line that wanders about it lies.
  let bareAbove = new Float32Array(W), bare = new Float32Array(W), sideAbove = new Uint8Array(W).fill(2), side = new Uint8Array(W);
  return (y, put) => {
    const up = y - BANDS.plaster.from, down = EAVES - y;
    const [c, p, r, f, g, cl, re, ru, th, da, li, wh] = [cloud, patch, rough, fine, grain, climb, reach, run, thin, damp, line, where].map((s) => s(y));
    for (let i = 0; i < W; i++) {
      let k = 0.89 + 0.14 * c[i] + 0.05 * p[i] + 0.07 * (r[i] - 0.5) + 0.12 * (g[i] - 0.5);
      // Bare plaster: high up only here and there, over the plinth nearly everywhere.
      const loose = 0.46 * p[i] + 0.3 * r[i] + 0.24 * f[i] + 0.36 * clamp(1 - up / (0.15 + 2.3 * cl[i] * cl[i]), 0, 1);
      const off = (bare[i] = ramp(loose, 0.758, 0.772)), near = 0.6 * ramp(loose, 0.67, 0.76), v = 0.84 + 0.3 * f[i];
      const tr = lerp(1 - 0.05 * near, BARE[0] * v, off), tg = lerp(1 - 0.07 * near, BARE[1] * v, off), tb = lerp(1 - 0.1 * near, BARE[2] * v, off);
      k *= 1 - 0.5 * Math.max(0, off - bareAbove[i]); // the shadow of the paint that is left over it
      side[i] = li[i] + 0.22 * r[i] + 0.09 * f[i] > 0.655 ? 1 : 0;
      if (wh[i] > 0.6 && sideAbove[i] < 2 && (side[i] !== sideAbove[i] || (i > 0 && side[i] !== side[i - 1]))) k *= lerp(1, 0.58, ramp(wh[i], 0.6, 0.72)); // a crack
      k *= 1 - 0.32 * ramp(0.7 * f[i] + 0.3 * g[i], 0.84, 0.88); // a small chip
      // Rain takes the dirt of the roof down the wall.
      const length = 0.4 + 3.8 * re[i] * re[i], wet = clamp(1 - down / length, 0, 1);
      const dirt = clamp(wet * ramp(0.65 * ru[i] + 0.35 * th[i], 0.28, 0.78) * 1.05 + 0.3 * ramp(da[i], 0.62, 0.95) * ramp(ru[i], 0.3, 0.8) + 0.35 * ramp(down, 0.16, 0), 0, 0.92);
      put(k * tr * lerp(1, GRIME[0], dirt), k * tg * lerp(1, GRIME[1], dirt), k * tb * lerp(1, GRIME[2], dirt));
    }
    [bareAbove, bare, sideAbove, side] = [bare, bareAbove, side, sideAbove];
  };
}

function paint(): Painter {
  const cloud = spots(1.6, 1.3), rough = spots(0.3, 0.4), run = spots(0.09, 1.8), fine = spots(0.05, 0.08);
  return (y, put) => {
    const [c, r, u, f] = [cloud, rough, run, fine].map((s) => s(y));
    for (let i = 0; i < W; i++) { const k = 0.8 + 0.18 * c[i] + 0.1 * r[i] + 0.1 * u[i] + (f[i] > 0.93 ? 0.3 : 0.04 * f[i]); put(k, k, k); }
  };
}

function plinth(): Painter {
  const where = spots(1.3, 0.9), rough = spots(0.13, 0.09), fine = spots(0.04, 0.03), cloud = spots(0.7, 0.4);
  return (y, put) => {
    const [w, r, f, c] = [where, rough, fine, cloud].map((s) => s(y)), foot = 0.05 * ramp(y, 0.2, 0) + 0.05 * ramp(y, 0.55, 0.6);
    for (let i = 0; i < W; i++) {
      const off = ramp(0.36 * w[i] + 0.34 * r[i] + 0.3 * f[i] + foot, 0.7, 0.725), k = 0.84 + 0.32 * c[i], v = 0.55 + 0.35 * f[i];
      put(lerp(k, CHIP[0] * v, off), lerp(k, CHIP[1] * v, off), lerp(k, CHIP[2] * v, off));
    }
  };
}

function concrete(): Painter {
  const cloud = spots(2.2, 2), patch = spots(0.6, 0.6), rough = spots(0.17, 0.17), fine = spots(0.06, 0.08), run = spots(0.12, 9);
  return (y, put) => {
    const [c, p, r, f, u] = [cloud, patch, rough, fine, run].map((s) => s(y)), cap = y > SHELL.height - 0.2 ? 1 : 0; // no floor reaches as far as this
    for (let i = 0; i < W; i++) {
      const dirt = clamp(0.4 * ramp(0.5 * c[i] + 0.5 * p[i], 0.5, 0.85) + (f[i] > 0.85 ? 0.22 : 0) + cap * 0.7 * ramp(u[i], 0.2, 0.75), 0, 0.85), k = 0.86 + 0.14 * p[i] + 0.16 * r[i];
      put(k * lerp(1, GRIME[0], dirt), k * lerp(1, GRIME[1], dirt), k * lerp(1, GRIME[2], dirt));
    }
  };
}

const plain = (): Painter => (_, put) => { for (let i = 0; i < W; i++) put(1, 1, 1); };
const PAINTERS: Record<Finish, () => Painter> = { plaster, paint, plinth, concrete, plain };

function texture() {
  const data = new Uint8Array(W * ROWS * 4).fill(255);
  /** Light to bytes, which is the slow part of it. */
  const byte = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  for (const f of FINISHES) {
    const { from, to, rows, most } = BANDS[f], paintRow = PAINTERS[f](), scale = 4096 / most;
    for (let j = rows - 1; j >= 0; j--) {
      let o = (start(f) + j) * W * 4;
      paintRow(clamp(lerp(from, to, (j + 0.5 - PAD) / (rows - 2 * PAD)), from, to), (r, g, b) => {
        data[o] = byte[Math.min(4096, (r * scale) | 0)]; data[o + 1] = byte[Math.min(4096, (g * scale) | 0)]; data[o + 2] = byte[Math.min(4096, (b * scale) | 0)];
        o += 4;
      });
    }
  }
  const map = new THREE.DataTexture(data, W, ROWS);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

/** Faces that have aged. What they are made of goes by their colour. */
export class Aged extends Faces {
  uv: number[] = [];
  finish: Record<string, Finish>;

  constructor(finish: Record<string, Finish>) { super(); this.finish = finish; }

  override tri(a: Triple, b: Triple, c: Triple, color: string, shade = 1) {
    const f = this.finish[color] ?? 'plain', { from, to, rows, most } = BANDS[f];
    super.tri(a, b, c, color, shade * most);
    const [e, g] = [b, c].map((p) => p.map((v, i) => v - a[i])), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]].map(Math.abs);
    // Walls show the band at their height, floors at their depth. Each plane begins at another place, or all would look alike.
    const lies = n[1] > n[0] && n[1] > n[2], away = lies ? 1 : n[0] > n[2] ? 0 : 2, along = away === 0 ? 2 : 0, up = lies ? 2 : 1;
    for (const p of [a, b, c]) {
      const row = f === 'plain' ? rows / 2 : PAD + clamp((p[up] - from) / (to - from), 0, 1) * (rows - 2 * PAD);
      this.uv.push(f === 'plain' ? 0 : (p[along] + 3.1 * a[away]) / WIDE, (start(f) + row) / ROWS);
    }
  }

  override geometry() {
    return super.geometry().setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
  }
}

/** For shapes made of Aged faces. */
export function agedMaterial(anisotropy: number) {
  const map = texture(), material = surfaceMaterial({ map, fixed: true, wear: 0.4 });
  map.anisotropy = anisotropy;
  // All buildings share one shape, but not the same stains: each begins somewhere else on the
  // texture. With these two numbers neighbours are at least 3 m apart on it.
  // The paint of some has faded more, or has gone grey, and the red differs too.
  material.onBeforeCompile = (s) => {
    weave(s);
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x += fract(modelMatrix[3].x * 0.113 + modelMatrix[3].z * 0.03);')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec2 paint = fract(modelMatrix[3].xz * vec2(0.731, 0.417) + modelMatrix[3].zx * vec2(0.193, 0.577));
        vColor.rgb *= color.r > color.g * 2.0 ? mix(vec3(0.72, 0.74, 0.78), vec3(1.14, 1.2, 1.16), paint.y) : mix(vec3(0.84, 0.86, 0.9), vec3(1.05, 1.02, 0.95), paint.x);`);
  };
  return material;
}
