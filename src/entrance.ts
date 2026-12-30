import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import {
  BARS, BEDS, DRIVE, GATE_HALF, HOMES, HOUSE, LODGE, LODGE_ROOF, LORRY, PALMS, PHONE, POLES, SIGN, SQUARES, STOREY, STREET_POLES, SWINGS, TREES, cornersOf, facing, outline, topOf, type BarKind, type Heights, type Home, type P2, type Palm, type Tree,
} from './sim/entrance.ts';
import { ROAD_SIDES } from './sim/court.ts';
import { seeded, type Triple } from './sim/util.ts';
import type { Pane } from './windows.ts';

// Draws the entrance of the condo after photos of it. Measures and what is solid are in src/sim/entrance.ts.

const MINT = '#b4e0cc', MINT_TOP = '#c4ead8', GROUT = '#93c2ac', WHITE = '#d9d7cf', KERB = '#cfcdc4', BORDER = '#86b574', BORDER_DARK = '#6d9a5e';
const EARTH = '#a08a6e', SAND = '#b09a7b', STONES = ['#8b8984', '#918f8a', '#858380'], CONCRETE = '#a39c92', PATH = '#b1aaa0';
const HEDGE = ['#35502a', '#3d5a2e', '#2d4525', '#48662f'], PALM = ['#5f8a35', '#6f9a3d', '#527a30', '#87a744'], OLD = '#a89a4c', CROWN = ['#31492a', '#3a5630', '#2a4025', '#456236'], SPIKES = ['#5a7a46', '#7e9a58', '#4a6a3e'];
const TRUNK = '#8d8577', LIME = '#dcd9d0', SHAFT = '#7f9a4a', BARK = '#574636', POLE = '#8f8c86', BAR = '#c9cdce', STEEL = '#8d9396', DARK = '#14181b', RED = '#b03a35', TEAL = '#a9cfca';
const TYRE = '#c8733a', RUBBER = '#26262a', BRICK = '#b89a78', ROOF = '#a4513a', BROWN = '#a5652c', YELLOW = '#d8b22c', BLACK = '#2b2a28', LAMP = '#d8dadb';

const LOW_WALL = '#a9a59a', STONE = '#908c84', OLD_WALL = '#cbc6ba', RAW = '#a4684a', JOINT = '#8f5a40', SHUTTER = '#a9adad', DIRT = '#a78f70', LORRY_COLOR = '#d6a21e', PLANK = '#6b5c4b', TANK = '#3f6fa8', RUST = '#8c6f5c';
const LOOKS: Record<Home['look'], [wall: string, trim: string]> = { beige: ['#cdc3ae', '#a08a68'], brick: [RAW, JOINT], cream: ['#d2c39a', '#b8a67c'], green: ['#a9bfa0', '#8ea486'], grey: ['#a9a7a2', '#8d8b86'], white: ['#d3d1ca', '#b1aea6'] };
const plain: Space = (u, y, v) => [u, y, v];
const made = <T>(build: () => T) => madeOf('concrete', {
  tile: [MINT, MINT_TOP], plaster: [OLD_WALL, LOW_WALL, LOOKS.cream[0], LOOKS.white[0]], earth: [EARTH, SAND, DIRT], leaf: [...HEDGE, ...PALM, ...CROWN, ...SPIKES, OLD, SHAFT], wood: [BARK, TRUNK, PLANK],
  cobble: STONES, paint: [RED, BROWN, BAR, LAMP, LORRY_COLOR], metal: [STEEL, RUST], rubber: [TYRE, RUBBER], glass: [DARK],
}, build);

/** The road is paved up to the gate, and at its other end past the sports court as far as the car park. */
const paved = (u: number, v: number) => (u >= -4 && u < 4 && v < 0 && v >= -51) || (u >= 4 && u < ROAD_SIDES.u1 && v < ROAD_SIDES.v1 && v >= ROAD_SIDES.v0);

export const entranceGround = (g: Heights) => made(() => {
  const out = new Faces(), random = seeded(5), at = (u: number, v: number, up = 0): Triple => [u, g(u, v) + up, v];
  const edges = new Set(SQUARES.map((p) => p.join()));
  for (const [u, v] of SQUARES) {
    const [a, b, c, d] = cornersOf(g, u, v), mix = (p: Triple, q: Triple, k: number): Triple => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    // The stones themselves are a texture. Up close no two of these patches are quite alike.
    if (paved(u, v)) {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const lo = i / 2, hi = lo + 0.5, [p, q, r, s] = [mix(a, c, j / 2), mix(b, d, j / 2), mix(a, c, (j + 1) / 2), mix(b, d, (j + 1) / 2)];
        out.quad(mix(r, s, lo), mix(r, s, hi), mix(p, q, hi), mix(p, q, lo), STONES[Math.floor(random() * STONES.length)], 0.96 + random() * 0.08);
      }
    } else out.quad(c, d, b, a, v > 9 ? DIRT : u > 4 && v < -8 ? SAND : EARTH, 0.97 + random() * 0.03);
    // Below the edge, for the gaps between two shapes that do not follow each other exactly.
    for (const [a, b, c, d] of [[u, v, u, v + 1], [u + 1, v + 1, u + 1, v], [u, v + 1, u + 1, v + 1], [u + 1, v, u, v]]) {
      const mu = (a + c) / 2, mv = (b + d) / 2, nu = mu * 2 - (u + 0.5) - 0.5, nv = mv * 2 - (v + 0.5) - 0.5;
      if (edges.has([nu, nv].join())) continue;
      const p = at(a, b), q = at(c, d), ou = (mu - u - 0.5) * 1.6, ov = (mv - v - 0.5) * 1.6;
      out.quad([p[0] + ou, p[1] - 0.3, p[2] + ov], [q[0] + ou, q[1] - 0.3, q[2] + ov], q, p, EARTH, 0.9);
    }
  }
  // Concrete between the kerbs of the way in, and beside it the path for those on foot.
  const along = (side: readonly P2[], v: number) => { let k = 1; while (k < side.length - 1 && side[k][1] < v) k++; const [a, b] = [side[k - 1], side[k]], t = (v - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; };
  const strip = (left: (v: number) => number, right: (v: number) => number, v0: number, v1: number, color: string) => {
    const n = Math.round((v1 - v0) / 0.95), m = 8;
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
      const a = v0 + ((v1 - v0) * j) / n, b = v0 + ((v1 - v0) * (j + 1)) / n, x = (v: number, k: number) => left(v) + ((right(v) - left(v)) * k) / m;
      out.quad(at(x(b, i), b, 0.025), at(x(b, i + 1), b, 0.025), at(x(a, i + 1), a, 0.025), at(x(a, i), a, 0.025), color, 0.95 + random() * 0.08);
    }
  };
  strip((v) => (v < 0.3 ? -GATE_HALF : along(DRIVE[0], v)), (v) => (v < 0.6 ? GATE_HALF + 0.2 : along(DRIVE[1], v)), 0, 11.4, CONCRETE);
  strip((v) => 6.1 + v * 0.02, () => 8.4, -0.1, 9.5, PATH);
  // A hump to slow cars down.
  for (let i = 0; i < 16; i++) {
    const a = -4 + i * 0.5, c = i % 2 ? YELLOW : BLACK, [p, q, r] = [-6.1, -5.8, -5.5];
    out.quad(at(a, r, 0.01), at(a + 0.5, r, 0.01), at(a + 0.5, q, 0.09), at(a, q, 0.09), c);
    out.quad(at(a, q, 0.09), at(a + 0.5, q, 0.09), at(a + 0.5, p, 0.01), at(a, p, 0.01), c);
  }
  return out.geometry();
});

/** A round thing between two points, thicker or thinner at its end. */
export function tube(out: Faces, a: Triple, b: Triple, r0: number, r1: number, color: string, n = 6) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new THREE.Vector3(0, 0, 1).cross(d);
  if (x.lengthSq() < 0.01) x.set(1, 0, 0);
  const y = d.clone().cross(x.normalize()), ring = (p: Triple, r: number, i: number): Triple => { const t = (i / n) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + x.x * c + y.x * s, p[1] + x.y * c + y.y * s, p[2] + x.z * c + y.z * s]; };
  for (let i = 0; i < n; i++) out.quad(ring(a, r0, i), ring(a, r0, i + 1), ring(b, r1, i + 1), ring(b, r1, i), color, 0.95 + (i % 3) * 0.04);
}

/** One leaf of a palm: a rib that bends down, with narrow leaflets on both sides. */
function frond(out: Faces, [x, y, z]: Triple, turn: number, rise: number, size: number, color: string, shade: number) {
  const n = 7, c = Math.cos(turn), s = Math.sin(turn), rib: Triple[] = [];
  let a = 0, h = 0;
  for (let i = 0; i <= n; i++) {
    rib.push([x + c * a, y + h, z + s * a]);
    const lean = rise - (i / n) * 2.1;
    a += (Math.cos(lean) * size) / n; h += (Math.sin(lean) * size) / n;
  }
  for (let i = 0; i < n; i++) for (const half of [0, 0.5]) {
    const t = (i + half) / n, p = rib[i], q = rib[i + 1], w = size * 0.3 * Math.sin(Math.PI * (0.16 + t * 0.8)), at = (k: number): Triple => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    const from = at(half), to = at(half + 0.46);
    for (const e of [-1, 1]) out.tri(from, to, [to[0] - s * w * e + c * w * 0.55, to[1] - w * 0.42, to[2] + c * w * e + s * w * 0.55], color, shade * (e > 0 ? 1.06 : 0.92));
  }
}

function palm(out: Faces, g: Heights, { at: [u, v], h, r, size, tyre }: Palm, random: () => number) {
  const y = g(u, v), lean = (random() - 0.5) * 0.3, top: Triple = [u + lean, y + h, v + (random() - 0.5) * 0.3];
  if (tyre) {
    const n = 10, p = (i: number, d: number, k: number): Triple => [u + Math.cos((i / n) * 6.2832) * d, y + k, v + Math.sin((i / n) * 6.2832) * d], c = random() < 0.7 ? TYRE : RUBBER;
    for (let i = 0; i < n; i++) { out.quad(p(i, 0.45, -0.1), p(i + 1, 0.45, -0.1), p(i + 1, 0.45, 0.24), p(i, 0.45, 0.24), c); out.quad(p(i, 0.45, 0.24), p(i + 1, 0.45, 0.24), p(i + 1, 0.27, 0.27), p(i, 0.27, 0.27), c, 0.9); out.tri(p(i, 0.27, 0.2), p(i + 1, 0.27, 0.2), [u, y + 0.2, v], EARTH, 0.7); }
    tube(out, [u, y, v], top, 0.08, 0.05, TRUNK, 5);
  } else {
    // The foot of the trunk is painted white, as everywhere in the condo.
    const k = Math.min(1.1, h * 0.45) / h, mid: Triple = [u + (top[0] - u) * k, y + h * k, v + (top[2] - v) * k];
    tube(out, [u, y - 0.2, v], mid, r * 1.25, r, LIME);
    tube(out, mid, top, r, r * 0.75, TRUNK);
    tube(out, top, [top[0], top[1] + 0.45, top[2]], r * 0.8, r * 0.35, SHAFT);
    top[1] += 0.35;
  }
  const n = tyre ? 9 : 13, turn = random() * 6;
  for (let i = 0; i < n; i++) {
    const old = !tyre && i % 13 === 5;
    frond(out, top, turn + i * 2.4 + random() * 0.3, old ? -0.2 : 0.35 + random() * 0.85, size * (0.82 + random() * 0.3), old ? OLD : PALM[Math.floor(random() * PALM.length)], 0.88 + random() * 0.24);
  }
}

/** A bunch of leaves: a ball whose corners are moved about. */
export function bunch(out: Faces, [x, y, z]: Triple, r: number, flat: number, colors: string[], random: () => number) {
  const p = new THREE.IcosahedronGeometry(1, r > 0.9 ? 2 : 1).attributes.position, moved = new Map<string, number>();
  const at = (i: number): Triple => {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, r * (0.8 + random() * 0.34));
    const k = moved.get(key)!;
    return [x + p.getX(i) * k, y + p.getY(i) * k * flat, z + p.getZ(i) * k];
  };
  for (let i = 0; i < p.count; i += 3) out.tri(at(i), at(i + 1), at(i + 2), colors[Math.floor(random() * colors.length)], 0.85 + random() * 0.3 + (p.getY(i) > 0 ? 0.12 : -0.08));
}

function tree(out: Faces, g: Heights, { at: [u, v], r, h, crown }: Tree, random: () => number) {
  const y = g(u, v), fork: Triple = [u, y + h, v];
  tube(out, [u, y - 0.3, v], [u, y + 0.5, v], r * 1.5, r, BARK, 8);
  tube(out, [u, y + 0.5, v], fork, r, r * 0.75, BARK, 8);
  for (let i = 0, n = 6, a = random() * 6; i < n; i++, a += 6.2832 / n) {
    const far = crown * (0.5 + random() * 0.14), end: Triple = [u + Math.cos(a) * far, y + h + crown * (0.3 + random() * 0.18), v + Math.sin(a) * far];
    tube(out, [u, y + h - 0.3, v], end, r * 0.42, r * 0.14, BARK, 5);
    bunch(out, end, crown * (0.46 + random() * 0.1), 0.72, CROWN, random);
  }
  bunch(out, [u, y + h + crown * 0.72, v], crown * 0.66, 0.74, CROWN, random);
}

/** A cable that hangs between two points. */
export function wire(out: Faces, a: Triple, b: Triple, sag: number, r = 0.016, color = BLACK) {
  const p = (t: number): Triple => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < 8; i++) tube(out, p(i / 8), p((i + 1) / 8), r, r, color, 3);
}

/** Stiff leaves out of one place, in a pot or in the ground. */
function spikes(out: Faces, [u, y, v]: Triple, h: number, spread: number, n: number, random: () => number, pot = false) {
  if (pot) { tube(out, [u, y, v], [u, y + 0.34, v], 0.17, 0.24, RUBBER, 8); y += 0.3; }
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + random(), k = spread * (0.35 + random() * 0.75), w = 0.035 + h * 0.02, c = Math.cos(a), s = Math.sin(a), l = h * (0.7 + random() * 0.4), color = SPIKES[i % 3];
    const mid: Triple = [u + c * k * 0.5, y + l * 0.62, v + s * k * 0.5], tip: Triple = [u + c * k * 1.1, y + l * (1 - k * 0.35), v + s * k * 1.1];
    out.quad([u - s * w, y, v + c * w], [u + s * w, y, v - c * w], [mid[0] + s * w, mid[1], mid[2] - c * w], [mid[0] - s * w, mid[1], mid[2] + c * w], color);
    out.tri([mid[0] - s * w, mid[1], mid[2] + c * w], [mid[0] + s * w, mid[1], mid[2] - c * w], tip, color, 1.12);
  }
}

const BAR_COLORS: Record<BarKind, [side: string, top: string]> = { wall: [WHITE, WHITE], old: [OLD_WALL, KERB], brick: [RAW, JOINT], sheet: [STEEL, STEEL], step: [CONCRETE, PATH], sign: [MINT, '#3b8b68'], kerb: [KERB, KERB], border: [BORDER_DARK, BORDER], hedge: [HEDGE[0], HEDGE[1]], door: [STEEL, BAR], low: [LOW_WALL, KERB], stone: [STONE, STONE] };

function lodge(out: Faces, y: number) {
  const { u0, u1, v0, v1, h } = LODGE, { over, front, h: rh } = LODGE_ROOF, top = y + h;
  out.box(plain, u0, u1, y - 0.6, top, v0, v1, MINT, true);
  out.box(plain, u0 - over, u1 + over, top, top + rh, v0 - over, v1 + front, { s: MINT_TOP, t: CONCRETE }, true);
  out.quad([u0 - over, top, v0 - over], [u1 + over, top, v0 - over], [u1 + over, top, v1 + front], [u0 - over, top, v1 + front], GROUT);
  const south: Space = (a, b, d) => [a, b, v1 + d], west: Space = (a, b, d) => [u0 - d, b, a], north: Space = (a, b, d) => [a, b, v0 - d];
  // The joints of the tiles.
  for (let k = 1; k < 9; k++) for (const [m, a, b] of [[south, u0, u1], [west, v0, v1], [north, u0, u1]] as const) out.plate(m, a, b, y + k * 0.29, y + k * 0.29 + 0.012, 0.004, GROUT);
  const barred = (m: Space, a: number, b: number, lo: number, hi: number) => {
    pane(out, m, a, b, y + lo, y + hi, 0.012);
    for (const [c, d] of [[lo - 0.06, lo], [hi, hi + 0.06], [(lo + hi) / 2 - 0.02, (lo + hi) / 2 + 0.02]]) out.box(m, a - 0.06, b + 0.06, y + c, y + d, 0, 0.07, BAR);
    const n = Math.round((b - a) / 0.17);
    for (let i = 0; i <= n; i++) { const c = a + ((b - a) * i) / n; out.box(m, c - 0.014, c + 0.014, y + lo, y + hi, 0.03, 0.06, BAR); }
  };
  barred(south, u0 + 0.75, u1 - 0.95, 1.15, 2.25);
  barred(west, v0 + 0.9, v1 - 0.6, 1.15, 2.2);
  out.box(north, u0 + 1.2, u0 + 2.05, y, y + 2.05, 0, 0.04, STEEL); // its door
  // Cameras under the roof, and the box to ring the bell.
  for (const d of [0.15, 0.75]) out.box(plain, u0 - over - 0.42, u0 - over, top + 0.08, top + 0.2, v1 - d - 0.12, v1 - d, LAMP, true);
  out.box(south, u1 - 0.32, u1 - 0.18, y + 1.35, y + 1.6, 0, 0.05, DARK);
  // A roof over the door for those on foot.
  out.quad([u1, top - 0.1, v1 + 0.5], [8.5, top - 0.3, v1 + 0.5], [8.5, top - 0.3, v0 + 1], [u1, top - 0.1, v0 + 1], STEEL);
}

function house(out: Faces, y: number) {
  const { u0, u1, v0, v1, h, ridge } = HOUSE, top = y + h, mid = (v0 + v1) / 2, north: Space = (a, b, d) => [a, b, v0 - d], west: Space = (a, b, d) => [u0 - d, b, a];
  out.box(plain, u0, u1, y - 0.6, top, v0, v1, { s: BRICK, f: WHITE }, true);
  for (const u of [u0, u1]) out.tri([u, top, v0], [u, top, v1], [u, top + ridge, mid], BRICK);
  for (const [v, s] of [[v0 - 0.4, 1], [v1 + 0.4, 0.88]]) for (let i = 0; i < 9; i++) { // rows of tiles
    const a = u0 - 0.3 + ((u1 - u0 + 0.6) * i) / 9, b = u0 - 0.3 + ((u1 - u0 + 0.6) * (i + 1)) / 9, low = top - 0.12;
    out.quad([a, low, v], [b, low, v], [b, top + ridge, mid], [a, top + ridge, mid], ROOF, s * (i % 2 ? 1.05 : 0.93));
  }
  for (const [m, a] of [[north, u0 + 0.9], [north, u0 + 3.1], [west, v0 + 1.2]] as const) {
    pane(out, m, a, a + 1.1, y + 1, y + 2.1, 0.012);
    for (let i = 0; i <= 6; i++) out.box(m, a + i * 0.18, a + i * 0.18 + 0.03, y + 1, y + 2.1, 0.02, 0.06, BAR);
    out.box(m, a - 0.06, a + 1.17, y + 0.92, y + 1, 0, 0.1, KERB);
  }
  out.plate(west, v0 + 3.6, v0 + 4.5, y, y + 2.1, 0.02, STEEL);
}

/** Windows with light behind them, and the street lamps on the concrete poles: in the axes of the gate, at their height in the world. */
export const SHINING: Pane[] = [];
function pane(out: Faces, m: Space, a: number, b: number, lo: number, hi: number, d: number) {
  out.plate(m, a, b, lo, hi, d, DARK);
  SHINING.push([m(a, lo, d + 0.004), m(b, lo, d + 0.004), m(b, hi, d + 0.004), m(a, hi, d + 0.004)]);
}

/** A house on the street, with all that its letters stand for. */
function home(out: Faces, g: Heights, o: Home, random: () => number) {
  const { a, b, deep, floors, look, roof } = o, long = Math.hypot(b[0] - a[0], b[1] - a[1]), [n, m] = facing(o), y = Math.max(g(...a), g(...b)), top = floors.length * STOREY, [wall, trim] = LOOKS[look];
  const at: Space = (s, h, d) => [a[0] + ((b[0] - a[0]) * s) / long + n * d, y + h, a[1] + ((b[1] - a[1]) * s) / long + m * d];
  out.box(at, 0, long, -1.6, top, -deep, 0, wall, true);
  out.box(at, 0, long, -0.4, 0.28, 0, 0.03, trim);
  floors.forEach((row, k) => {
    const h = k * STOREY, wide = long / row.length;
    if (k) out.box(at, 0, long, h - 0.12, h + 0.12, 0, 0.06, trim);
    [...row].forEach((what, i) => {
      const c = wide * (i + 0.5) + (random() - 0.5) * 0.3, half = what === 's' ? Math.min(1.25, wide * 0.42) : what === 'd' ? 0.48 : what === 'b' ? 0.95 : 0.6, open = (lo: number, hi: number, color: string) => {
        out.box(at, c - half - 0.08, c + half + 0.08, h + hi, h + hi + 0.09, 0, 0.07, trim);
        if (color === DARK) pane(out, at, c - half, c + half, h + lo, h + hi, 0.015);
        else out.plate(at, c - half, c + half, h + lo, h + hi, 0.015, color);
      };
      if (what === 's') { open(0, 2.5, SHUTTER); for (let j = 0; j < 12; j++) out.box(at, c - half, c + half, h + j * 0.208, h + j * 0.208 + 0.13, 0.015, 0.04, SHUTTER); }
      else if (what === 'd') { open(0, 2.15, random() < 0.5 ? BAR : BARK); out.box(at, c + half - 0.14, c + half - 0.08, h + 1, h + 1.1, 0.015, 0.06, DARK); }
      else if (what === 'b') { open(0.1, 2.35, DARK); out.box(at, c - 1.15, c + 1.15, h, h + 0.12, 0, 0.8, trim, true); for (let j = 0; j <= 10; j++) out.box(at, c - 1.12 + j * 0.22, c - 1.09 + j * 0.22, h + 0.12, h + 1, 0.74, 0.77, BAR); out.box(at, c - 1.15, c + 1.15, h + 1, h + 1.06, 0.72, 0.79, BAR); }
      else if (what !== '-') {
        open(1.05, 2.15, DARK);
        out.box(at, c - half - 0.08, c + half + 0.08, h + 0.97, h + 1.05, 0, 0.1, trim);
        if (what === 'v') for (let j = 0; j <= 6; j++) out.box(at, c - half + j * 0.2 - 0.012, c - half + j * 0.2 + 0.012, h + 1.05, h + 2.15, 0.03, 0.06, BAR);
        else out.box(at, c - 0.025, c + 0.025, h + 1.05, h + 2.15, 0.015, 0.04, BAR);
      }
    });
  });
  if (roof === 'flat') {
    out.box(at, -0.05, long + 0.05, top, top + 0.55, -deep - 0.05, 0.06, { s: trim, t: CONCRETE }, true);
    const s = long * (0.25 + random() * 0.5), low = at(s, top + 0.5, -deep * 0.55), high = at(s, top + 1.5, -deep * 0.55);
    tube(out, low, high, 0.62, 0.72, TANK, 10); tube(out, high, at(s, top + 1.72, -deep * 0.55), 0.76, 0.12, TANK, 10);
  } else {
    const strips = Math.round(long / 0.45), rise = roof === 'tile' ? 1.3 : 0.8, color = roof === 'tile' ? ROOF : RUST;
    for (const s of [0, long]) out.tri(at(s, top, 0), at(s, top, -deep), at(s, top + rise, -deep), wall);
    out.quad(at(0, top, -deep), at(long, top, -deep), at(long, top + rise, -deep), at(0, top + rise, -deep), wall);
    for (let i = 0; i < strips; i++) { const p = -0.25 + ((long + 0.5) * i) / strips, q = -0.25 + ((long + 0.5) * (i + 1)) / strips; out.quad(at(p, top - 0.06, 0.55), at(q, top - 0.06, 0.55), at(q, top + rise + 0.06, -deep - 0.2), at(p, top + rise + 0.06, -deep - 0.2), color, (i % 2 ? 1.08 : 0.9) + random() * 0.06); }
  }
}

/** The yellow lorry with its bonnet up. */
function lorry(out: Faces, g: Heights) {
  const [{ u0, u1, v0, v1 }, cab] = LORRY, y = g(u0, v0), mid = (v0 + v1) / 2, box = (a: number, b: number, lo: number, hi: number, c: number, d: number, color: string) => out.box(plain, a, b, y + lo, y + hi, c, d, color, true);
  box(u0, u1 - 0.1, 0.5, 0.68, v0 + 0.35, v1 - 0.35, BLACK);
  box(u0, cab.u0 - 0.1, 0.72, 0.84, v0, v1, PLANK);
  for (const [c, d] of [[v0, v0 + 0.05], [v1 - 0.05, v1]]) for (const h of [0.86, 1.02, 1.18]) box(u0, cab.u0 - 0.1, h, h + 0.12, c, d, PLANK);
  for (const u of [u0, cab.u0 - 0.15]) box(u, u + 0.05, 0.84, 1.32, v0, v1, PLANK);
  box(cab.u0, cab.u1, 0.5, 1.35, cab.v0, cab.v1, LORRY_COLOR);
  box(cab.u0 + 0.06, cab.u1 - 0.12, 1.35, 1.88, cab.v0 + 0.08, cab.v1 - 0.08, DARK);
  box(cab.u0, cab.u1 - 0.08, 1.88, 1.98, cab.v0 + 0.03, cab.v1 - 0.03, LORRY_COLOR);
  for (const u of [cab.u0, cab.u1 - 0.16]) for (const v of [cab.v0 + 0.05, cab.v1 - 0.12]) box(u, u + 0.08, 1.35, 1.9, v, v + 0.07, LORRY_COLOR);
  for (const [c, d] of [[v0 + 0.05, v0 + 0.32], [v1 - 0.32, v1 - 0.05]]) box(cab.u1, u1, 0.5, 1.05, c, d, LORRY_COLOR);
  box(cab.u1 + 0.1, u1 - 0.25, 0.55, 0.95, mid - 0.35, mid + 0.35, STEEL);
  box(u1 - 0.12, u1, 0.5, 1.02, v0 + 0.15, v1 - 0.15, BLACK);
  box(u1, u1 + 0.1, 0.42, 0.56, v0, v1, BAR);
  for (const v of [v0 + 0.32, v1 - 0.32]) tube(out, [u1 - 0.02, y + 0.82, v], [u1 + 0.04, y + 0.82, v], 0.11, 0.11, LAMP, 8);
  out.quad([cab.u1, y + 1.12, v0 + 0.1], [cab.u1, y + 1.12, v1 - 0.1], [u1 - 0.5, y + 1.95, v1 - 0.1], [u1 - 0.5, y + 1.95, v0 + 0.1], LORRY_COLOR);
  for (const u of [u0 + 1, u1 - 0.65]) for (const [c, d] of [[v0, v0 + 0.24], [v1 - 0.24, v1]]) {
    tube(out, [u, y + 0.38, c], [u, y + 0.38, d], 0.4, 0.4, RUBBER, 10);
    for (const v of [c, d]) for (let i = 0; i < 10; i++) { const p = (k: number, r: number): Triple => [u + Math.cos((k / 10) * 6.2832) * r, y + 0.38 + Math.sin((k / 10) * 6.2832) * r, v]; out.tri(p(i, 0.4), p(i + 1, 0.4), p(0, 0), RUBBER, i % 2 ? 1 : 1.2); }
  }
}

export const entranceThings = (g: Heights) => made(() => {
  SHINING.length = 0;
  const out = new Faces(), random = seeded(41), high = (u: number, v: number): Triple => [u, g(u, v), v];
  for (const b of BARS) {
    const [p, q, r, s] = outline(b), [t0, t1] = topOf(g, b), low = Math.min(t0, t1) - b.h - 1.2, [side, top] = BAR_COLORS[b.kind];
    if (b.kind === 'hedge') {
      // Rough on all sides: corners that jut out, the same for the faces that meet there.
      const long = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), n = Math.round(long / 0.55), rows = 6, jut = new Map<string, number>();
      const at = (from: P2, to: P2, i: number, j: number, out0: P2, key: string): Triple => {
        const k = `${key}${i},${j}`, t = i / n, base = t0 - b.h - 0.2;
        if (!jut.has(k)) jut.set(k, j ? random() * 0.22 : 0);
        return [from[0] + (to[0] - from[0]) * t + out0[0] * jut.get(k)!, base + ((b.h + 0.2) * j) / rows, from[1] + (to[1] - from[1]) * t + out0[1] * jut.get(k)!];
      };
      const l = Math.hypot(p[0] - s[0], p[1] - s[1]), d: P2 = [(p[0] - s[0]) / l, (p[1] - s[1]) / l], e: P2 = [-d[0], -d[1]], leaf = () => HEDGE[Math.floor(random() * HEDGE.length)], tone = () => 0.85 + random() * 0.3;
      for (let i = 0; i < n; i++) {
        for (const [f, to, o, key] of [[p, q, d, 'a'], [s, r, e, 'b']] as const) for (let j = 0; j < rows; j++) {
          const [w, x, y, z] = [at(f, to, i, j, o, key), at(f, to, i + 1, j, o, key), at(f, to, i + 1, j + 1, o, key), at(f, to, i, j + 1, o, key)];
          out.tri(w, x, y, leaf(), tone()); out.tri(w, y, z, leaf(), tone());
        }
        out.quad(at(p, q, i, rows, d, 'a'), at(p, q, i + 1, rows, d, 'a'), at(s, r, i + 1, rows, e, 'b'), at(s, r, i, rows, e, 'b'), leaf(), 1.15);
      }
      for (const [i] of [[0], [n]]) for (let j = 0; j < rows; j++) out.quad(at(p, q, i, j, d, 'a'), at(s, r, i, j, e, 'b'), at(s, r, i, j + 1, e, 'b'), at(p, q, i, j + 1, d, 'a'), leaf(), tone());
      continue;
    }
    const faces: [P2, P2, number, number][] = [[p, q, t0, t1], [q, r, t1, t1], [r, s, t1, t0], [s, p, t0, t0]];
    for (const [a, c, ya, yc] of faces) out.quad([a[0], low, a[1]], [c[0], low, c[1]], [c[0], yc, c[1]], [a[0], ya, a[1]], side);
    out.quad([p[0], t0, p[1]], [q[0], t1, q[1]], [r[0], t1, r[1]], [s[0], t0, s[1]], top);
  }
  for (const o of HOMES) home(out, g, o, random);
  lorry(out, g);
  { // Sheet metal in waves, and a cooler on the wall of the house beside the gate.
    const { a, b, h } = BARS.find((o) => o.kind === 'sheet')!, y = Math.max(g(...a), g(...b));
    for (let i = 0; i < 9; i++) out.quad([a[0] + 0.85, y + 0.15 + i * 0.23, a[1] + 0.29], [b[0], y + 0.15 + i * 0.23, b[1] + 0.05], [b[0], y + 0.38 + i * 0.23, b[1] + 0.1], [a[0] + 0.85, y + 0.38 + i * 0.23, a[1] + 0.34], STEEL, i % 2 ? 1.1 : 0.8);
    for (const k of [0, 0.29, 0.97]) { const u = a[0] + (b[0] - a[0]) * k, v = a[1] + (b[1] - a[1]) * k; out.box(plain, u, u + 0.07, y - 0.1, y + h, v - 0.02, v + 0.14, BAR, true); }
    out.box(plain, -11.5, -11.05, g(-11.5, 12) + 3.3, g(-11.5, 12) + 3.85, 8.4, 9.1, LAMP, true);
  }
  // Slats on the door for those on foot, and the sliding gate, which stands open behind the wall with the name.
  const y = g(0, 0), slats = (a: number, b: number, v: number, h: number, step: number) => { for (let u = a; u < b; u += step) out.box(plain, u, u + step * 0.55, y + 0.06, y + h, v - 0.03, v + 0.03, BAR, true); };
  slats(7.05, 8.35, -0.12, 2.3, 0.14);
  slats(-9.5, -3.3, -0.42, 2.1, 0.19);
  for (const h of [0.08, 1, 2.05]) out.box(plain, -9.5, -3.2, y + h, y + h + 0.08, -0.47, -0.37, LAMP, true);
  out.box(plain, -GATE_HALF + 0.02, -GATE_HALF + 0.14, y - 0.3, y + 2.5, -0.5, -0.3, YELLOW, true);
  out.box(plain, -9.6, GATE_HALF + 0.2, y - 0.03, y + 0.03, -0.46, -0.38, STEEL); // its rail

  lodge(out, y);
  house(out, g(HOUSE.u0, HOUSE.v0));
  for (const p of PALMS) palm(out, g, p, random);
  for (const t of TREES) tree(out, g, t, random);

  // Pots along the kerbs, agaves, and tufts of grass at the foot of the wall.
  for (const [u, v] of [[-4.9, 1.6], [-5.7, 1.1], [4.7, 1.2], [4.9, 3.1]]) spikes(out, high(u, v), 0.75, 0.22, 11, random, true);
  for (const [u, v] of [[-7.2, 2], [-6.4, 1.2], [5.2, 5.2], [5.3, 7.6], [-8.8, 7]]) spikes(out, high(u, v), 0.95, 0.75, 22, random);
  bunch(out, [5.1, y + 0.85, 1], 0.5, 0.9, PALM, random);
  for (let v = -47; v < -8; v += 1.3) if (random() < 0.75) spikes(out, high(-4.95 + random() * 0.6, v + random()), 0.25 + random() * 0.35, 0.35, 7, random, random() < 0.2);

  // Two concrete poles with street lamps, and the wires between them.
  const tops = POLES.map(({ at: [u, v], r, h }) => {
    const [, b] = high(u, v);
    tube(out, [u, b - 0.3, v], [u, b + h, v], r * 1.2, r * 0.8, POLE, 6);
    tube(out, [u, b + 0.02, v], [u, b + 1.3, v], r * 1.3, r * 1.24, LIME, 6);
    out.box(plain, u - 0.9, u + 0.9, b + h - 0.5, b + h - 0.38, v - 0.05, v + 0.05, POLE, true);
    out.box(plain, u + r, u + 0.5, b + h - 2, b + h - 1.4, v - 0.18, v + 0.18, LAMP, true);
    tube(out, [u, b + h - 2.4, v], [u + 1.5, b + h - 1.9, v], 0.035, 0.03, STEEL, 5);
    out.box(plain, u + 1.4, u + 2, b + h - 1.98, b + h - 1.88, v - 0.1, v + 0.1, LAMP, true);
    const low = b + h - 1.985;
    SHINING.push([[u + 1.4, low, v - 0.1], [u + 2, low, v - 0.1], [u + 2, low, v + 0.1], [u + 1.4, low, v + 0.1]]); // seen from below
    return [u, b + h - 0.36, v] as Triple;
  });
  for (const d of [-0.8, 0, 0.8]) wire(out, [tops[0][0] + d, tops[0][1], tops[0][2]], [tops[1][0] + d, tops[1][1], tops[1][2]], 0.6);
  // On the street they carry far more, as such poles do: cables in a tangle, coils, and to every house its own.
  const heads = STREET_POLES.map(({ at: [u, v], r, h }, k) => {
    const b = g(u, v), up = (y: number): Triple => [u, b + y, v];
    tube(out, up(-0.4), up(h), r * 1.25, r * 0.8, POLE, 7);
    tube(out, up(0), up(1.5), r * 1.32, r * 1.26, LIME, 7);
    for (const y of [h - 0.35, h - 1.25]) out.box(plain, u - 0.06, u + 0.06, b + y, b + y + 0.12, v - 0.95, v + 0.95, POLE, true);
    for (const d of [-0.85, -0.4, 0.4, 0.85]) tube(out, [u, b + h - 0.23, v + d], [u, b + h - 0.02, v + d], 0.05, 0.03, BLACK, 5);
    for (let c = 0; c < 3; c++) { const y = h - 2.7 - random() * 0.9, e = 0.25 + random() * 0.15, z = v + (c - 1) * 0.32, p = (i: number): Triple => [u + 0.25 + Math.cos(i * 0.785) * e, b + y + Math.sin(i * 0.785) * e, z]; for (let i = 0; i < 8; i++) tube(out, p(i), p(i + 1), 0.025, 0.025, BLACK, 3); }
    if (k % 2 === 0) { tube(out, [u - 0.9, b + h - 2.2, v + 0.2], [u - 0.25, b + h - 2.2, v + 0.2], 0.12, 0.12, BLACK, 7); tube(out, [u + 0.4, b + h - 2.05, v - 0.2], [u + 1, b + h - 1.95, v - 0.2], 0.12, 0.12, BLACK, 7); }
    return [u, b + h, v] as Triple;
  });
  const from = (k: number, d: number, down: number): Triple => [heads[k][0], heads[k][1] - down, heads[k][2] + d];
  for (let k = 1; k < heads.length; k++) for (const [d, down] of [[-0.85, 0.02], [0.4, 0.02], [0.85, 0.02], [-0.5, 1.15], [0.5, 1.15], [0.1, 2.2], [0, 2.7]]) wire(out, from(k - 1, d, down), from(k, d, down), 0.35 + down * 0.16 + random() * 0.15);
  wire(out, from(2, -0.4, 0.5), [tops[0][0], tops[0][1] - 0.4, tops[0][2]], 0.7);
  for (const o of HOMES) { // from the nearest pole
    const c: P2 = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], far = (h: Triple) => Math.hypot(h[0] - c[0], h[2] - c[1]), k = heads.reduce((best, h, i) => (far(h) < far(heads[best]) ? i : best), 0);
    wire(out, from(k, 0.2, 2.1), [c[0], Math.max(g(...o.a), g(...o.b)) + o.floors.length * STOREY - 0.15, c[1]], 0.3);
  }

  // Flower beds around the large trees.
  for (const { at: [u, v], r, h } of BEDS) {
    const b = g(u, v), n = 14, p = (i: number, d: number, k: number): Triple => [u + Math.cos((i / n) * 6.2832) * d, b + k, v + Math.sin((i / n) * 6.2832) * d];
    for (let i = 0; i < n; i++) { out.quad(p(i, r, -0.3), p(i + 1, r, -0.3), p(i + 1, r, h), p(i, r, h), TEAL); out.quad(p(i, r, h), p(i + 1, r, h), p(i + 1, r - 0.18, h), p(i, r - 0.18, h), TEAL, 1.08); out.tri(p(i, r - 0.18, h - 0.06), p(i + 1, r - 0.18, h - 0.06), [u, b + h - 0.04, v], EARTH, 0.75); }
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + random() * 0.4; bunch(out, [u + Math.cos(a) * (r - 0.55), b + h + 0.12, v + Math.sin(a) * (r - 0.55)], 0.32 + random() * 0.15, 0.8, i % 3 ? HEDGE : PALM, random); }
  }

  { // the swings
    const { at: [u, v], half, deep, h } = SWINGS, b = g(u, v);
    for (const s of [-1, 1]) for (const t of [-1, 1]) tube(out, [u + s * half, b - 0.1, v + t * deep], [u + s * half * 0.94, b + h, v], 0.045, 0.04, RED, 5);
    tube(out, [u - half, b + h, v], [u + half, b + h, v], 0.045, 0.045, RED, 5);
    for (const [c, swing] of [[-0.85, 0.12], [0.8, -0.3]]) {
      for (const e of [-0.24, 0.24]) tube(out, [u + c + e, b + h, v], [u + c + e, b + 0.5 + Math.abs(swing) * 0.2, v + swing], 0.012, 0.012, STEEL, 3);
      out.box(plain, u + c - 0.28, u + c + 0.28, b + 0.47 + Math.abs(swing) * 0.2, b + 0.51 + Math.abs(swing) * 0.2, v + swing - 0.13, v + swing + 0.13, LAMP, true);
    }
  }
  { // the phone booth: a post between two wings
    const { at: [u, v], h } = PHONE, b = g(u, v);
    tube(out, [u, b - 0.1, v], [u, b + h + 0.6, v], 0.07, 0.06, STEEL, 6);
    for (const s of [-1, 1]) {
      const wing: [number, number][] = [[0.06, 0.95], [0.5, 0.85], [0.8, 1.15], [0.74, 1.5], [1.02, 1.95], [0.95, 2.3], [0.55, 2.35], [0.06, 1.75]], bend = (a: number) => Math.abs(Math.sin(a * 1.6)) * 0.35;
      for (let i = 0; i < wing.length - 1; i++) {
        const [p, q] = [wing[i], wing[i + 1]], at = ([a, k]: [number, number], d = 0): Triple => [u + s * a, b + k, v - bend(a) - d], hub: Triple = [u + s * 0.3, b + 1.55, v - 0.12];
        out.tri(at(p), at(q), hub, BROWN, 0.9 + (i % 2) * 0.12);
        out.quad(at(p), at(q), at(q, 0.16), at(p, 0.16), BROWN, 0.7);
      }
    }
    out.box(plain, u - 0.14, u + 0.14, b + 1.15, b + 1.6, v - 0.22, v - 0.05, DARK, true);
  }
  return out.geometry();
});

// ---------- what is written

const SHEET = { w: 1024, h: 512, wall: 346 }, WALL_WIDE = SIGN.u1 - SIGN.u0;
/** The front of the wall with the name, and below it the plate on the wall inside. */
export function signTexture(aniso: number) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, k = SHEET.w / WALL_WIDE, green = '#17734f';
  c.width = SHEET.w; c.height = SHEET.h;
  x.fillStyle = MINT; x.fillRect(0, 0, SHEET.w, SHEET.h);
  x.fillStyle = GROUT;
  for (let j = 1; j < 9; j++) { x.fillRect(0, j * 0.29 * k, SHEET.w, 2); for (let i = 0; i < 14; i++) x.fillRect((i + (j % 2) / 2) * 0.5 * k, (j - 1) * 0.29 * k, 2, 0.29 * k); }
  x.fillStyle = '#3b8b68'; x.fillRect(0, 0, SHEET.w, 9);
  x.fillStyle = green; x.textAlign = 'center'; x.textBaseline = 'middle';
  const mid = 650;
  x.font = 'bold 40px Georgia, "Times New Roman", serif';
  [...'RESIDENCIAL'].forEach((ch, i) => x.fillText(ch, mid + (i - 5) * 27, 70));
  // On an arch, with letters that are taller in the middle.
  [...'PRIMAVERA'].forEach((ch, i) => {
    const t = (i - 4) / 4;
    x.save(); x.translate(mid + t * 205, 143 + t * t * 36); x.rotate(t * 0.32); x.scale(1, 1.12); x.font = 'bold 72px Georgia, "Times New Roman", serif'; x.fillText(ch, 0, 0); x.restore();
  });
  x.font = 'bold 66px Georgia, "Times New Roman", serif'; x.fillText('I', mid, 222);
  for (const s of [-1, 1]) { // a hummingbird on either side
    x.save(); x.translate(mid + s * 205, 66); x.scale(-s, 1); x.beginPath();
    x.moveTo(44, 2); x.quadraticCurveTo(20, -6, 12, -2); x.quadraticCurveTo(2, -30, -26, -36); x.quadraticCurveTo(-16, -14, -6, 2); x.quadraticCurveTo(-20, 12, -38, 34); x.quadraticCurveTo(-8, 28, 6, 14); x.quadraticCurveTo(16, 8, 18, 4); x.closePath(); x.fill(); x.restore();
  }
  x.fillStyle = '#2b3f78'; x.fillRect(0, SHEET.wall + 6, 256, 160);
  x.strokeStyle = x.fillStyle = '#e8e8e4'; x.lineWidth = 4; x.strokeRect(8, SHEET.wall + 14, 240, 144);
  ['ESTACIONAMENTO', 'EXCLUSIVO', 'PARA', 'VISITANTES'].forEach((s, i) => { x.font = `bold ${i < 2 ? 24 : 34}px Arial, sans-serif`; x.fillText(s, 128, SHEET.wall + [36, 62, 97, 133][i], 226); });
  { // no faster than 10 km/h
    const [cx, cy] = [340, SHEET.wall + 84];
    x.fillStyle = '#e8e6e0'; x.fillRect(260, SHEET.wall + 4, 160, 160);
    x.strokeStyle = '#b5282a'; x.lineWidth = 15; x.beginPath(); x.arc(cx, cy, 66, 0, 7); x.stroke();
    x.fillStyle = '#1c1c1c'; x.font = 'bold 70px Arial, sans-serif'; x.fillText('10', cx, cy - 6); x.font = 'bold 22px Arial, sans-serif'; x.fillText('km/h', cx, cy + 38);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

export function signs(g: Heights) {
  const pos: number[] = [], uv: number[] = [];
  const quad = (a: Triple, b: Triple, c: Triple, d: Triple, [l, t, r, s]: [number, number, number, number]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const [x0, x1, y0, y1] = [l / SHEET.w, r / SHEET.w, 1 - s / SHEET.h, 1 - t / SHEET.h];
    uv.push(x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1);
  };
  const { u0, u1, w, h } = SIGN, top = g(0, 0) + h, v = w / 2 + 0.012, low = top - h;
  quad([u0, low, v], [u1 + w / 2, low, v], [u1 + w / 2, top, v], [u0, top, v], [0, 0, SHEET.w, SHEET.wall]);
  const p = -5.38, y = g(-5, -21) + 1.15; // on the white wall
  quad([p, y, -20.4], [p, y, -21.6], [p, y + 0.75, -21.6], [p, y + 0.75, -20.4], [0, SHEET.wall + 6, 256, SHEET.h]);
  { // round, on a pole of the street
    const { at: [u, z], r } = STREET_POLES[2], b = g(u, z) + 2.7, d = z + r * 1.35 + 0.03, turn = (i: number) => (i / 14) * Math.PI * 2;
    for (let i = 0; i < 14; i++) for (const t of [0, turn(i), turn(i + 1)].map((a, k): [number, number] => (k ? [Math.cos(a), Math.sin(a)] : [0, 0]))) {
      pos.push(u + t[0] * 0.3, b + t[1] * 0.3, d);
      uv.push((340 + t[0] * 72) / SHEET.w, 1 - (SHEET.wall + 84 - t[1] * 72) / SHEET.h);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('edge', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 4), 4));
  geo.computeVertexNormals();
  return geo;
}
