import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { frond, palm, spikes, tube, wire } from './entrance.ts';
import { surfaceId, type Surface } from './surfaces.ts';
import { GATE, SHELL, SITES, UPPER, covers } from './sim/building.ts';
import { HOMES, type Heights, type P2 } from './sim/entrance.ts';
import {
  BENCHES, BORDER, CABLES, CARS, CAR_SIZE, FIELDS, KERB_U, LAND_HOMES, LAND_POLES, LIP, PATHS, PLANTS, RAMPS, RETAINING, SHADES, STAIRS, STUMP, TERRACE, WALL_U, fieldCorners, landAt, toBorder, within,
  type Car, type Plant, type Pole, type Retaining, type Shade,
} from './sim/land.ts';
import { RAMP, TRACKS, UPPER_CARS, YARD, offWay } from './sim/upper.ts';
import { clamp, lerp, seeded, type Triple } from './sim/util.ts';

// Draws the land of the condo after photos of it: cobbles, the wall of stones, white stairs, gardens, parked cars, poles with
// their cables, and the woods behind it all. Measures and what is solid are in src/sim/land.ts.

const STONE = ['#474a4e', '#54575a', '#3e4145', '#5f605f', '#4d4f52', '#6a6863', '#43474d'], MORTAR = '#8d877c', WHITE = '#d8d5cc', WORN = '#c6c2b6', CONCRETE = '#a49e94', SLAB = ['#aea79c', '#a39c91', '#b5aea2'];
const RAIL = '#9aa0a3', POLE = '#8f8c86', PIPE = '#8b9296', LIME = '#dcd9d0', CABLE = '#1f1f1e', BOX = '#b9bcba', BARK = '#5a4837', PALE = '#8d8577', SOIL = '#7d6348', BRICK = '#9c5540', CLAY = '#b0623f', TYRES = ['#c8733a', '#3f86a8', '#d8c048', '#f0ede4'], RUBBER = '#1b1c1f';
const GLASS = '#161e29', HUB = '#9a9ea3', HEAD = '#f2ecd0', TAIL = '#9c1c1c', PLATE = '#cfd2d2', CARGO = '#8c8f8e';
const LEAVES = [['#648a40', '#739d47', '#567d3b', '#82aa55'], ['#547e47', '#618f50', '#486f40', '#6f9e59'], ['#899d46', '#99ad4f', '#788b3f', '#a9bb54'], ['#42603a', '#4d7041', '#3a5533', '#5b7f48']];
const FRONDS = ['#5f8a35', '#6f9a3d', '#527a30', '#87a744', '#9aa24a'], PETALS = ['#f3efe6', '#d96a8a', '#c8372f', '#e6b93a', '#b86fc0'];
const plain: Space = (u, y, v) => [u, y, v];
/** What the colours of everything in here are made of. */
export const OF = {
  leaf: [...LEAVES.flat(), ...FRONDS, ...PETALS], wood: [BARK, PALE], earth: [SOIL], raw: [BRICK], paint: [...new Set([...CARS, ...UPPER_CARS].map((c) => c.color)), ...TYRES, CLAY, CARGO, HEAD, TAIL, PLATE], glass: [GLASS], rubber: [RUBBER], metal: [RAIL, PIPE, BOX, HUB],
} satisfies Partial<Record<Surface, string[]>>;
const made = <T>(build: () => T) => madeOf('concrete', OF, build);

// ---------- the ground

const hash = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Soft spots of about this size, from 0 to 1. */
function spots(u: number, v: number, size: number) {
  const a = u / size, b = v / size, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t);
  return lerp(lerp(hash(i, j), hash(i + 1, j), p), lerp(hash(i, j + 1), hash(i + 1, j + 1), p), q);
}
const tint = (c: string) => new THREE.Color(c), _c = new THREE.Color();
const GROUND = { cobble: tint('#8b8780'), dark: tint('#6f6b65'), sand: tint('#b09a7b'), earth: tint('#9a8264'), soil: tint('#7a6348'), grass: tint('#66703c'), wild: tint('#4e5b30'), straw: tint('#94855a'), dust: tint('#bfa27a') };
/** Paved with stones: the car park and the ramps. */
const paved = (u: number, v: number) => (u > KERB_U - 1 && u < WALL_U) || RAMPS.some((r) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1);
/** How bare the ground on the hill is, from 0 to 1: worn by cars and people, or cut off to make room for the blocks. */
function bare(u: number, v: number) {
  const worn = Math.max(...TRACKS.map((w) => 1 - (offWay(w, u, v) - w.half * 0.7) / (0.8 + w.half * 0.5))), flat = 1 - Math.max(YARD.u0 - u, u - YARD.u1, YARD.v0 - v, v - YARD.v1) / 2.5;
  return clamp(Math.max(worn, flat, 1.2 - offWay(RAMP, u, v) / 4), 0, 1);
}
/** The colour changes from corner to corner, so that no squares are seen. */
function shade(u: number, v: number, stones: boolean, inside: boolean, y: number) {
  const a = spots(u, v, 9), b = spots(u + 40, v, 3.4), c = spots(u, v + 70, 21);
  if (stones) return _c.copy(GROUND.cobble).lerp(GROUND.dark, clamp(a * 0.7 + b * 0.5 - 0.35, 0, 1)).lerp(GROUND.sand, clamp(b * 1.6 - 1.15, 0, 0.4)); // sand is carried onto it here and there
  if (!inside) return _c.copy(GROUND.wild).lerp(GROUND.grass, a).lerp(GROUND.soil, clamp(b * 1.4 - 0.7, 0, 0.6));
  if (u > 125 && (y > TERRACE + 0.05 || u > 163)) { // dry grass on the hill, greener towards the south
    const green = clamp(c * 1.5 + b * 0.5 - 0.75 + clamp((v - 8) / 60, 0, 0.5) * (u < 215 ? 1 : 0.2), 0, 0.9);
    return _c.copy(GROUND.straw).lerp(GROUND.earth, clamp(a * 1.1 - 0.35, 0, 0.7)).lerp(GROUND.grass, green).lerp(GROUND.dust, bare(u, v) * (0.75 + b * 0.25)).lerp(GROUND.soil, clamp(b * 1.5 - 1.05, 0, 0.35));
  }
  return _c.copy(GROUND.sand).lerp(GROUND.earth, clamp(a * 1.3 - 0.2, 0, 1)).lerp(GROUND.grass, clamp((c + b * 0.5) * 2.2 - (y > 1 ? 1.45 : 1.75), 0, 0.75)).lerp(GROUND.soil, clamp(b * 1.5 - 1, 0, 0.5));
}
export function landGround() {
  const stone = surfaceId('cobble'), earth = surfaceId('earth'), pos: number[] = [], col: number[] = [], made: number[] = [];
  for (const f of FIELDS) {
    if (f.hidden) continue;
    const mu = (f.u0 + f.u1) / 2, mv = (f.v0 + f.v1) / 2, stones = paved(mu, mv) && within(mu, mv), inside = within(mu, mv), [a, b, c, d] = fieldCorners(f);
    for (const p of [a, c, d, a, d, b]) { pos.push(...p); const k = shade(p[0], p[2], stones, inside, p[1]); col.push(k.r, k.g, k.b); made.push(stones ? stone : earth); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(made.length * 4), 4));
  g.setAttribute('surf', new THREE.Float32BufferAttribute(made, 1));
  g.computeVertexNormals();
  return g;
}

/** Slabs of concrete laid one after the other, and the beds along the walls of the buildings. */
function paths(out: Faces, g: Heights, random: () => number) {
  for (const [a, b] of PATHS) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 1.15)), x: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], y: P2 = [-x[1], x[0]];
    for (let i = 0; i < n; i++) {
      if (random() < 0.05) continue; // one is missing now and then
      const p = (i * l) / n + 0.02, q = ((i + 1) * l) / n - 0.02, up = 0.022 + random() * 0.012, at = (s: number, d: number): Triple => { const u = a[0] + x[0] * s + y[0] * d, v = a[1] + x[1] * s + y[1] * d; return [u, g(u, v) + up, v]; };
      out.quad(at(p, 0.6), at(q, 0.6), at(q, -0.6), at(p, -0.6), SLAB[Math.floor(random() * 3)], 0.93 + random() * 0.12);
    }
  }
  for (const s of SITES.slice(0, UPPER)) {
    const local = (a: number, d: number, up: number): Triple => { const [x, , z] = s.toWorld(a, 0, d), [u, v] = GATE.site.toLocal(x, z); return [u, g(u, v) + up, v]; };
    const free = (a: number, d: number) => { const [u, , v] = local(a, d, 0); return within(u, v) && Math.abs(u - WALL_U) > 1.8 && !covers(u, v); };
    for (const t of [-1, 1]) {
      const from = 2.45 + random() * 0.5, to = 4.5 + random() * 4, v0 = SHELL.hl + 0.46, v1 = v0 + 0.7 + random() * 0.6;
      if (random() < 0.3 || ![from, to].every((a) => free(t * a, v1))) continue;
      const [lo, hi] = [Math.min(t * from, t * to), Math.max(t * from, t * to)];
      out.quad(local(lo, v1, 0.03), local(hi, v1, 0.03), local(hi, v0, 0.03), local(lo, v0, 0.03), SOIL, 0.9 + random() * 0.2);
      for (let a = lo; a < hi - 0.1; a += 0.23) { // bricks on edge around it
        const h = 0.1 + random() * 0.06, k = 0.8 + random() * 0.4;
        out.quad(local(a, v1 + 0.08, 0), local(a + 0.2, v1 + 0.08, 0), local(a + 0.2, v1 + 0.02, h), local(a, v1 + 0.02, h), BRICK, k);
        out.quad(local(a, v1 + 0.02, h), local(a + 0.2, v1 + 0.02, h), local(a + 0.2, v1 - 0.06, h), local(a, v1 - 0.06, h), BRICK, k * 1.1);
      }
    }
  }
}

// ---------- walls and stairs

/** One face of a wall of stones, seen from the side `n` points to. Every stone is a flat shape of its own in front of the mortar. */
function stones(out: Faces, { a, b, low, top }: Pick<Retaining, 'a' | 'b' | 'low' | 'top'>, n: P2, seed: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], turned = x[0] * n[1] - x[1] * n[0] < 0;
  const at = (s: number, y: number, d: number): Triple => [a[0] + x[0] * s + n[0] * d, y, a[1] + x[1] * s + n[1] * d], floor = (s: number) => lerp(low[0], low[1], s / l), roof = (s: number) => lerp(top[0], top[1], s / l) - LIP;
  const face = (p: Triple[], color: string, k: number) => { const q = turned ? [...p].reverse() : p; for (let i = 1; i < q.length - 1; i++) out.tri(q[0], q[i], q[i + 1], color, k); };
  const parts = Math.max(1, Math.round(l / 6));
  for (let i = 0; i < parts; i++) { const p = (i * l) / parts, q = ((i + 1) * l) / parts; face([at(p, floor(p) - 0.3, 0), at(q, floor(q) - 0.3, 0), at(q, roof(q), 0), at(p, roof(p), 0)], MORTAR, 0.86 + hash(i, seed) * 0.2); }
  // Cut to no pattern: each has the ground that is closer to its middle than to any other.
  const W = 0.56, H = 0.44, base = Math.min(...low) - 0.2, middle = (i: number, j: number): P2 => [(i + 0.5 + (j % 2) * 0.5 + (hash(i + seed * 3, j * 7 + 1) - 0.5) * 0.86) * W, base + (j + 0.5 + (hash(i * 5 + 2, j + seed) - 0.5) * 0.86) * H];
  /** What is left of a shape on the side of a line where n·p < c. */
  const clip = (p: P2[], nx: number, ny: number, c: number) => p.flatMap((q, k): P2[] => { const r = p[(k + 1) % p.length], e = q[0] * nx + q[1] * ny - c, f = r[0] * nx + r[1] * ny - c, t = e / (e - f), cut: P2[] = e * f < 0 ? [[q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]] : []; return e <= 0 ? [q, ...cut] : cut; });
  const line = (y: (s: number) => number, up: 1 | -1, room: number) => { const k = (y(l) - y(0)) / l, n = Math.hypot(k, 1); return [(-k * up) / n, up / n, (y(0) * up) / n - room] as const; }, over = line(roof, 1, 0.015), under = line((s) => floor(s) - 0.15, -1, 0);
  for (let j = 0; base + (j - 1) * H < Math.max(...top); j++) for (let i = -1; (i - 1) * W < l; i++) {
    const [s, y] = middle(i, j);
    let p: P2[] = [[s - 0.9, y - 0.7], [s + 0.9, y - 0.7], [s + 0.9, y + 0.7], [s - 0.9, y + 0.7]];
    for (let e = -2; e <= 2; e++) for (let f = -2; f <= 2; f++) if (e || f) { const q = middle(i + e, j + f), nx = q[0] - s, ny = q[1] - y, d = Math.hypot(nx, ny); p = clip(p, nx / d, ny / d, (nx * (s + q[0]) + ny * (y + q[1])) / 2 / d - 0.013); }
    p = clip(clip(clip(clip(p, -1, 0, -0.02), 1, 0, l - 0.02), ...over), ...under);
    if (p.length < 3 || Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])) < 0.07) continue;
    const d = 0.012 + hash(i, j + seed * 3) * 0.025, t = [hash(i, j * 9) - 0.5, hash(i * 9, j) - 0.5];
    face(p.map(([a, b]) => at(a, b, d + (a - s) * t[0] * 0.05 + (b - y) * t[1] * 0.05)), STONE[Math.floor(hash(i * 13, j + seed) * STONE.length)], 0.8 + hash(i, j * 17 + seed) * 0.45);
  }
  // Pipes that let the rain out.
  for (let s = 3 + hash(seed, 3) * 3; s < l - 1; s += 5 + hash(Math.round(s), seed) * 5) { const y = floor(s) + 0.55 + hash(Math.round(s), 9) * 0.5; if (y < roof(s) - 0.3) tube(out, at(s, y, -0.05), at(s, y - 0.02, 0.11), 0.05, 0.05, PIPE, 6); }
}
function retaining(out: Faces) {
  RETAINING.forEach((r, k) => {
    const { a, b, w, low, top } = r, l = Math.hypot(b[0] - a[0], b[1] - a[1]), x: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: P2 = [-x[1], x[0]], off = (p: P2, d: number): P2 => [p[0] + n[0] * d, p[1] + n[1] * d], along = a[0] === b[0];
    for (const s of along ? [n[0] < 0 ? 1 : -1] : [1, -1]) stones(out, { a: off(a, (s * w) / 2), b: off(b, (s * w) / 2), low, top }, [n[0] * s, n[1] * s], k * 7 + (s > 0 ? 1 : 4));
    // Its ends, and the white kerb on top in pieces that have settled differently.
    for (const [p, y0, y1, e] of [[a, low[0], top[0], -1], [b, low[1], top[1], 1]] as const) if (y1 - y0 > 0.4) { const c = off(p, (w / 2) * e), d = off(p, (-w / 2) * e); out.quad([c[0], y0 - 0.3, c[1]], [d[0], y0 - 0.3, d[1]], [d[0], y1 - LIP, d[1]], [c[0], y1 - LIP, c[1]], MORTAR, 0.7); }
    const parts = Math.max(1, Math.round(l / 2.4)), h = w / 2 + 0.05;
    for (let i = 0; i < parts; i++) {
      const p = (i * l) / parts + (i ? 0.006 : -0.03), q = ((i + 1) * l) / parts + (i === parts - 1 ? 0.03 : -0.006), y = (s: number) => lerp(top[0], top[1], s / l) + (hash(i, k) - 0.5) * 0.02, tone = 0.86 + hash(i * 5, k + 2) * 0.16, color = hash(i, k * 3) < 0.7 ? WHITE : WORN;
      const at = (s: number, d: number, up: number): Triple => [a[0] + x[0] * s + n[0] * d, y(s) + up, a[1] + x[1] * s + n[1] * d];
      out.quad(at(p, h, -LIP), at(q, h, -LIP), at(q, h, 0), at(p, h, 0), color, tone); out.quad(at(q, -h, -LIP), at(p, -h, -LIP), at(p, -h, 0), at(q, -h, 0), color, tone);
      out.quad(at(p, h, 0), at(q, h, 0), at(q, -h, 0), at(p, -h, 0), color, tone * 1.05);
      out.quad(at(q, h, -LIP), at(q, -h, -LIP), at(q, -h, 0), at(q, h, 0), color, tone * 0.9); out.quad(at(p, -h, -LIP), at(p, h, -LIP), at(p, h, 0), at(p, -h, 0), color, tone * 0.9);
    }
  });
}
/** White stairs with posts and two rails of steel on either side. */
function stairs(out: Faces) {
  STAIRS.forEach(({ v, half, u0 }, k) => {
    const y = landAt(u0, v), e = WALL_U + 0.02, n = 12, deep = (e - u0) / n, rise = (TERRACE - y) / n, cheek = 0.16, inner = half - cheek, tone = (i: number) => 0.9 + hash(i, k * 9) * 0.13;
    for (let i = 0; i < n; i++) { const a = u0 + i * deep, h = y + (i + 1) * rise; out.box(plain, a, a + deep + 0.02, h - rise - 0.02, h, v - inner, v + inner, { s: i % 3 ? WHITE : WORN, t: WORN }); out.quad([a, h - rise, v - inner], [a, h - rise, v + inner], [a, h, v + inner], [a, h, v - inner], WHITE, tone(i)); }
    for (const s of [-1, 1]) {
      const [lo, hi] = [Math.min(v + s * inner, v + s * half), Math.max(v + s * inner, v + s * half)], side = (z: number, d: 1 | -1) => { const p: Triple[] = [[u0 - 0.05, y - 0.3, z], [e, y - 0.3, z], [e, TERRACE + 0.1, z], [u0 - 0.05, y + 0.16, z]]; if (d < 0) p.reverse(); out.quad(p[0], p[1], p[2], p[3], WHITE, tone(20 + s)); };
      side(hi, 1); side(lo, -1);
      out.quad([u0 - 0.05, y + 0.16, hi], [e, TERRACE + 0.1, hi], [e, TERRACE + 0.1, lo], [u0 - 0.05, y + 0.16, lo], WORN);
      out.quad([u0 - 0.05, y - 0.3, lo], [u0 - 0.05, y - 0.3, hi], [u0 - 0.05, y + 0.16, hi], [u0 - 0.05, y + 0.16, lo], WHITE);
      const m = v + s * (half - cheek / 2), up = (u: number) => lerp(y, TERRACE, (u - u0) / (e - u0)), posts = [u0 + 0.1, (u0 + e) / 2, e - 0.12];
      for (const u of posts) out.box(plain, u - 0.07, u + 0.07, up(u), up(u) + 1.02, m - 0.07, m + 0.07, WHITE, true);
      for (const h of [0.5, 0.92]) tube(out, [posts[0], up(posts[0]) + h, m], [posts[2], up(posts[2]) + h, m], 0.028, 0.028, RAIL, 5);
    }
  });
}

// ---------- cars

export function car(out: Faces, g: Heights, c: Car) {
  const { l: L, w: W } = CAR_SIZE[c.kind], [u, v] = GATE.site.toLocal(c.x, c.z), y = g(u, v), cos = Math.cos(c.turn), sin = Math.sin(c.turn), body = c.color, van = c.kind === 'van', open = c.kind === 'pickup';
  const T = ([a, b, d]: Triple): Triple => { const [p, q] = GATE.site.toLocal(c.x + a * cos + d * sin, c.z - a * sin + d * cos); return [p, y + b, q]; };
  /** A flat shape that looks away from the middle. */
  const F = (pts: Triple[], color: string, k = 1, from: Triple = [0, 0.6, 0]) => {
    const [a, b, d] = pts, n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    const q = (n[0] * (a[0] - from[0]) + n[1] * (a[1] - from[1]) + n[2] * (a[2] - from[2]) < 0 ? [...pts].reverse() : pts).map(T);
    for (let i = 1; i < q.length - 1; i++) out.tri(q[0], q[i], q[i + 1], color, k);
  };
  const sides = (pts: Triple[], color: string, k = 1, from?: Triple) => { for (const s of [-1, 1]) F(pts.map(([a, b, w]): Triple => [a, b, s * w]), color, k, from); };
  const front = (a: number, y0: number, y1: number, color: string, k = 1) => F([[a, y0, -W], [a, y0, W], [a, y1, W], [a, y1, -W]], color, k);
  const lamps = (a: number, y0: number, y1: number, color: string) => { for (const s of [-1, 1]) F([[a, y0, s * (W - 0.42)], [a, y0, s * (W - 0.06)], [a, y1, s * (W - 0.06)], [a, y1, s * (W - 0.42)]], color); };
  const wheel = (a: number, r: number) => { for (const s of [-1, 1]) for (const [q, color, d] of [[r * 1.12, RUBBER, 0.012], [r * 0.58, HUB, 0.03]] as const) F(Array.from({ length: 9 }, (_, i): Triple => [a + Math.cos(i * 0.698 + 0.3) * q, Math.max(0.01, r + Math.sin(i * 0.698 + 0.3) * q), s * (W + d)]), color, 1, [a, r, 0]); };
  const l = L - 0.28, w = W - 0.16; // dark under it, down to the ground
  sides([[-l, -0.12, w], [l, -0.12, w], [l, 0.34, w], [-l, 0.34, w]], RUBBER);
  for (const s of [-1, 1]) F([[s * l, -0.12, -w], [s * l, -0.12, w], [s * l, 0.34, w], [s * l, 0.34, -w]], RUBBER);
  if (c.kind === 'truck') {
    sides([[-L, 0.5, W], [-2.9, 0.5, W], [-2.9, 2.5, W], [-4.3, 2.5, W], [-L, 1.5, W]], body); F([[-L, 1.5, -W], [-L, 1.5, W], [-4.3, 2.5, W], [-4.3, 2.5, -W]], GLASS);
    sides([[-4.35, 1.5, W + 0.01], [-3.2, 1.5, W + 0.01], [-3.2, 2.2, W + 0.01], [-4.2, 2.2, W + 0.01]], GLASS);
    front(-L, 0.5, 1.5, body); lamps(-L - 0.01, 0.65, 0.9, HEAD); F([[-4.3, 2.5, -W], [-2.9, 2.5, -W], [-2.9, 2.5, W], [-4.3, 2.5, W]], body); F([[-2.9, 0.5, -W], [-2.9, 0.5, W], [-2.9, 2.5, W], [-2.9, 2.5, -W]], body, 0.8, [-3.5, 1, 0]);
    const back = -2.75, h = 2.95, m: Triple = [1, 1.6, 0];
    sides([[back, 0.75, W], [L, 0.75, W], [L, h, W], [back, h, W]], CARGO, 1, m);
    for (const a of [back, L]) F([[a, 0.75, -W], [a, 0.75, W], [a, h, W], [a, h, -W]], CARGO, 0.85, m);
    F([[back, h, -W], [L, h, -W], [L, h, W], [back, h, W]], CARGO, 1.1, m);
    for (let a = -2; a < L; a += 0.9) sides([[a, 0.75, W + 0.01], [a + 0.08, 0.75, W + 0.01], [a + 0.08, h, W + 0.01], [a, h, W + 0.01]], CARGO, 0.7);
    lamps(L + 0.01, 0.8, 1, TAIL); sides([[-2.9, 0.34, W - 0.08], [L, 0.34, W - 0.08], [L, 0.75, W - 0.08], [-2.9, 0.75, W - 0.08]], RUBBER);
    for (const a of [-3.8, 1.9, 3.1]) wheel(a, 0.48);
    return;
  }
  const hatch = c.mix < 0.5, h0 = van ? 0.95 : 0.72, b = van ? 1.02 : open ? 0.95 : 0.88, roof = CAR_SIZE[c.kind].top, narrow = van ? 0.78 : 0.66;
  const c0 = van ? -1.95 : open ? -1.3 : -0.98, c3 = van ? 2.36 : open ? 0.45 : hatch ? 1.96 : 1.5, c1 = van ? -1.4 : c0 + 0.65, c2 = van ? 2.3 : open ? 0.3 : hatch ? 1.55 : 0.95, yb = 0.22, tr = b - 0.04;
  sides([[-L, yb, W], [c0, yb, W], [c0, b, W], [-L, h0, W]], body); sides([[c0, yb, W], [c3, yb, W], [c3, b, W], [c0, b, W]], body); sides([[c3, yb, W], [L, yb, W], [L, tr, W], [c3, b, W]], body);
  sides([[-L, yb, W + 0.006], [L, yb, W + 0.006], [L, yb + 0.1, W + 0.006], [-L, yb + 0.1, W + 0.006]], body, 0.72);
  front(-L, yb, h0, body); front(L, yb, tr, body); F([[-L, h0, -W], [-L, h0, W], [c0, b, W], [c0, b, -W]], body, 1.06);
  if (open) {
    const f = 0.62; F([[c3, f, 0.1 - W], [L, f, 0.1 - W], [L, f, W - 0.1], [c3, f, W - 0.1]], RUBBER, 1.3, [1, 0, 0]);
    for (const s of [-1, 1]) { F([[c3, b, s * W], [L, tr, s * W], [L, tr, s * (W - 0.1)], [c3, b, s * (W - 0.1)]], body, 0.85); F([[c3, f, s * (W - 0.1)], [L, f, s * (W - 0.1)], [L, tr, s * (W - 0.1)], [c3, b, s * (W - 0.1)]], body, 0.7, [1, 0.8, s * W]); }
  } else F([[c3, b, -W], [c3, b, W], [L, tr, W], [L, tr, -W]], body, 1.06);
  sides([[c0, b, W], [c3, b, W], [c2, roof, narrow], [c1, roof, narrow]], GLASS);
  const m = (c1 + c2) / 2 + 0.05; sides([[m - 0.05, b, W + 0.008], [m + 0.05, b, W + 0.008], [m + 0.04, roof, narrow + 0.008], [m - 0.04, roof, narrow + 0.008]], body);
  F([[c0, b, -W], [c0, b, W], [c1, roof, narrow], [c1, roof, -narrow]], GLASS, 1, [0.5, 0.5, 0]); F([[c3, b, -W], [c3, b, W], [c2, roof, narrow], [c2, roof, -narrow]], GLASS, 1, [0, 0.5, 0]);
  sides([[c0, b, W + 0.006], [c0 + 0.1, b, W + 0.006], [c1 + 0.08, roof, narrow + 0.006], [c1, roof, narrow + 0.006]], body); sides([[c3 - 0.12, b, W + 0.006], [c3, b, W + 0.006], [c2, roof, narrow + 0.006], [c2 - 0.1, roof, narrow + 0.006]], body);
  F([[c1, roof, -narrow], [c2, roof, -narrow], [c2, roof, narrow], [c1, roof, narrow]], body, 1.04);
  lamps(-L - 0.01, h0 - 0.2, h0 - 0.05, HEAD); lamps(L + 0.01, tr - 0.24, tr - 0.06, TAIL); front(-L - 0.006, yb, yb + 0.14, RUBBER); front(L + 0.006, yb, yb + 0.14, RUBBER);
  F([[L + 0.015, 0.5, -0.2], [L + 0.015, 0.5, 0.2], [L + 0.015, 0.62, 0.2], [L + 0.015, 0.62, -0.2]], PLATE);
  for (const a of [-1.28, 1.28]) wheel((a * L) / 2.05, 0.31);
}
/** The front lamps of a car, in the world, and which way they look. */
export const lampsOf = (c: Car, g: Heights) => [-1, 1].map((s) => {
  const { l, w } = CAR_SIZE[c.kind], a = -l - 0.02, d = s * (w - 0.24), cos = Math.cos(c.turn), sin = Math.sin(c.turn), y = g(...GATE.site.toLocal(c.x, c.z));
  return { x: c.x + a * cos + d * sin, y: y + (c.kind === 'truck' ? 0.78 : c.kind === 'van' ? 0.82 : 0.6), z: c.z - a * sin + d * cos, dx: -cos, dz: sin };
});

// ---------- what grows

const pick = <T>(list: readonly T[], k: number) => list[Math.floor(k * list.length) % list.length];
export type Ball = [x: number, y: number, z: number, r: number];
const sphere = (fine: number) => { const p = new THREE.IcosahedronGeometry(1, fine).attributes.position; return Array.from({ length: p.count }, (_, i): Triple => [p.getX(i), p.getY(i), p.getZ(i)]); };
/** A ball of leaves, and what is enough of one from far away. */
const ROUND = sphere(1), CHUNK = sphere(0);
const _low = new THREE.Color(), _high = new THREE.Color(), _leaf = new THREE.Color();
/** Round clumps of leaves that grow into one another, dark below and bright on top. What lies inside another one, or in the ground, is left out. */
export function clumps({ near, far }: Leaves, balls: Ball[], flat: number, colors: string[], random: () => number, ground = -Infinity) {
  if (near) cluster(near, ROUND, balls, flat, colors, random, ground);
  if (far) cluster(far, CHUNK, balls, flat, colors, rough, ground);
}
/** Where leaves go that are seen from close by, and what stands in for them far away. */
export interface Leaves { near?: Faces; far?: Faces }
const rough = seeded(5); // of its own, so that nothing else depends on whether there are any
function cluster(out: Faces, ball: Triple[], balls: Ball[], flat: number, colors: string[], random: () => number, ground: number) {
  const low = Math.min(...balls.map(([, y, , r]) => y - r * flat * 0.6)), high = Math.max(...balls.map(([, y, , r]) => y + r * flat)), green = surfaceId('leaf');
  _low.set(colors[2]).multiplyScalar(0.72); _high.set(colors[3]).multiplyScalar(1.12);
  balls.forEach(([x, y, z, r], n) => {
    const seed = random() * 90, at = ([a, b, c]: Triple): Triple => { const k = r * (0.94 + 0.12 * hash(Math.round(a * 50) + seed, Math.round(b * 50) + Math.round(c * 50) * 7)); return [x + a * k, y + Math.max(b, -0.6) * k * flat, z + c * k]; };
    const inside = (p: Triple) => p[1] < ground || balls.some(([a, b, c, q], m) => m !== n && Math.hypot(p[0] - a, (p[1] - b) / flat, p[2] - c) < q * 0.93);
    for (let i = 0; i < ball.length; i += 3) {
      const face = [at(ball[i]), at(ball[i + 1]), at(ball[i + 2])];
      if (face.every(inside)) continue;
      const tone = 0.96 + random() * 0.08;
      for (const p of face) { const t = clamp((p[1] - low) / (high - low), 0, 1); _leaf.copy(_low).lerp(_high, t * t * (3 - 2 * t)).multiplyScalar(tone); out.pos.push(...p); out.col.push(_leaf.r, _leaf.g, _leaf.b); out.surf.push(green); }
    }
  });
}
/** The crown of a tree: one large clump, and smaller ones around it. */
function foliage(out: Leaves, [x, y, z]: Triple, r: number, n: number, colors: string[], random: () => number) {
  const balls: Ball[] = [[x + (random() - 0.5) * r * 0.2, y + r * 0.16, z + (random() - 0.5) * r * 0.2, r * 0.7]];
  for (let i = 0, a = random() * 6; i < n; i++, a += 6.283 / n + (random() - 0.5) * 0.4) { const d = r * (0.5 + random() * 0.12); balls.push([x + Math.cos(a) * d, y + r * (random() * 0.26 - 0.14), z + Math.sin(a) * d, r * (0.44 + random() * 0.14)]); }
  clumps(out, balls, 0.94, colors, random);
}
export function shadeTree(out: Faces, leaves: Leaves, g: Heights, { at: [u, v], r, h, crown: c, mix }: Shade, random: () => number) {
  const y = g(u, v), colors = pick(LEAVES, mix), base = y + Math.max(2.45, h - 0.3), balls = c > 2 ? 4 : 3, lean = (random() - 0.5) * 0.6, top: Triple = [u + lean, base + 0.3, v + (random() - 0.5) * 0.4];
  for (let i = 0; i < 8; i++) { const p = (k: number): Triple => [u + Math.cos(k * 0.785) * (0.42 + r), y + 0.03, v + Math.sin(k * 0.785) * (0.42 + r)]; out.tri(p(i + 1), p(i), [u, y + 0.05, v], SOIL); }
  const knee: Triple = [u + lean * 0.3 + (random() - 0.5) * 0.2, y + 1.3, v + (random() - 0.5) * 0.2];
  tube(out, [u, y - 0.1, v], knee, r * 1.2, r * 0.85, BARK, 6); tube(out, knee, top, r * 0.85, r * 0.62, BARK, 6);
  for (let i = 0, a = random() * 6; i < 3; i++, a += 2.1) tube(out, [top[0], top[1] - 0.15, top[2]], [top[0] + Math.cos(a) * c * 0.5, top[1] + c * 0.5, top[2] + Math.sin(a) * c * 0.5], r * 0.5, r * 0.26, BARK, 4);
  foliage(leaves, [top[0], base + c * 0.72, top[2]], c, balls, colors, random);
}
/** Small blossoms all over something round. */
function blossoms(out: Faces, [x, y, z]: Triple, r: number, flat: number, n: number, color: string, random: () => number) {
  for (let i = 0; i < n; i++) {
    const a = random() * 6.283, e = Math.asin(random() * 1.15 - 0.15), c = Math.cos(e), k = r * (0.96 + random() * 0.2), p: Triple = [x + Math.cos(a) * c * k, y + Math.sin(e) * k * flat, z + Math.sin(a) * c * k], s = 0.022 + random() * 0.022, b = random() * 6;
    for (let j = 0; j < 2; j++) { const q = b + j * 1.57, w: Triple = [-Math.sin(a) * Math.cos(q) * s - Math.cos(a) * Math.sin(e) * Math.sin(q) * s, c * Math.sin(q) * s, Math.cos(a) * Math.cos(q) * s - Math.sin(a) * Math.sin(e) * Math.sin(q) * s], t = [Math.cos(a) * c, Math.sin(e), Math.sin(a) * c]; out.tri([p[0] - w[0], p[1] - w[1], p[2] - w[2]], [p[0] + w[0], p[1] + w[1], p[2] + w[2]], [p[0] + t[0] * s, p[1] + t[1] * s + s, p[2] + t[2] * s], color, 0.9 + random() * 0.2); }
  }
}
export function plant(out: Faces, leaves: Leaves & { near: Faces }, g: Heights, p: Plant, random: () => number) {
  const [u, v] = p.at, y = g(u, v), { size: s, mix, kind } = p, colors = pick(LEAVES, mix), at: Triple = [u, y, v];
  switch (kind) {
    case 'shrub': clumps(leaves, [[u, y + 0.26 * s, v, 0.44 * s], [u + 0.4 * s, y + 0.18 * s, v + (mix - 0.5) * s, 0.32 * s], ...(mix > 0.5 ? [[u - 0.34 * s, y + 0.16 * s, v + (0.7 - mix) * s, 0.28 * s] as Ball] : [])], 0.9 + mix * 0.3, colors, random, y); break;
    case 'flowers': { const b: Ball[] = [[u, y + 0.3 * s, v, 0.42 * s], [u + 0.36 * s, y + 0.2 * s, v + (mix - 0.5) * s, 0.3 * s]]; clumps(leaves, b, 0.95, colors, random, y); for (const [a, h, c, r] of b) blossoms(leaves.near, [a, h, c], r, 0.95, 16, pick(PETALS, (mix * 7.3) % 1), random); break; }
    case 'agave': spikes(out, at, 0.6 + 0.45 * s, 0.5 + 0.35 * s, 18, random); break;
    case 'ferns': for (let i = 0; i < 7; i++) frond(out, [u, y + 0.04, v], i * 2.4 + mix * 6, 0.9 + random() * 0.5, 0.65 * s, pick(FRONDS, random()), 0.85 + random() * 0.25); break;
    case 'palm': palm(out, g, { ...p, size: 1.4 + s * 0.6 }, random); break;
    case 'areca': // many thin stems out of one place
      for (let i = 0; i < 9; i++) { const a = i * 2.4 + mix * 6, d = 0.08 + 0.05 * (i % 4), h = (0.7 + random() * 1.1) * s, top: Triple = [u + Math.cos(a) * d * 2.6, y + h, v + Math.sin(a) * d * 2.6]; tube(out, [u + Math.cos(a) * d, y - 0.05, v + Math.sin(a) * d], top, 0.03, 0.022, '#87a744', 3); for (const b of [0, 1]) frond(out, top, a + b * 2.6 + random(), 0.75 + random() * 0.6, (1.05 + random() * 0.5) * s, pick(FRONDS, random()), 0.86 + random() * 0.26); }
      break;
    case 'tree': {
      const h = 1.7 + 0.5 * s, top: Triple = [u + (mix - 0.5) * 0.5, y + h, v], white = mix < 0.6, balls: Ball[] = [];
      tube(out, [u, y - 0.1, v], [u, y + 0.8, v], 0.085, 0.07, LIME, 5); tube(out, [u, y + 0.8, v], top, 0.07, 0.05, PALE, 5);
      for (let i = 0; i < 3; i++) { const a = i * 2.1 + mix * 6, e: Triple = [top[0] + Math.cos(a) * 0.55 * s, y + h + 0.5 * s + (i % 2) * 0.25, top[2] + Math.sin(a) * 0.55 * s]; tube(out, top, e, 0.04, 0.02, PALE, 4); balls.push([...e, (0.52 + random() * 0.14) * s]); }
      clumps(leaves, balls, 0.8, colors, random);
      if (white) for (const [a, b, c, r] of balls) blossoms(leaves.near, [a, b, c], r, 0.8, 16, PETALS[0], random);
      break;
    }
    case 'pot': tube(out, at, [u, y + 0.5, v], 0.2, 0.29, pick([CLAY, WHITE, RUBBER], mix), 8); if (random() < 0.5) spikes(out, [u, y + 0.46, v], 0.8 * s, 0.3, 11, random); else clumps(leaves, [[u, y + 0.74, v, 0.33]], 1, colors, random); break;
    case 'tyre': {
      const n = 9, color = pick(TYRES, mix), q = (i: number, d: number, k: number): Triple => [u + Math.cos((i / n) * 6.2832) * d, y + k, v + Math.sin((i / n) * 6.2832) * d];
      for (let i = 0; i < n; i++) { out.quad(q(i + 1, 0.45, -0.05), q(i, 0.45, -0.05), q(i, 0.45, 0.24), q(i + 1, 0.45, 0.24), color); out.quad(q(i + 1, 0.45, 0.24), q(i, 0.45, 0.24), q(i, 0.27, 0.27), q(i + 1, 0.27, 0.27), color, 0.9); out.tri(q(i + 1, 0.27, 0.2), q(i, 0.27, 0.2), [u, y + 0.2, v], SOIL); }
      clumps(leaves, [[u, y + 0.4, v, 0.36]], 0.9, colors, random, y + 0.2); if (mix > 0.4) blossoms(leaves.near, [u, y + 0.4, v], 0.37, 0.9, 14, pick(PETALS, (mix * 5.1) % 1), random);
    }
  }
}

// ---------- poles and cables

export function pole(out: Faces, g: Heights, { at: [u, v], r, h, boxes, pipe }: Pole, random: () => number): Triple {
  const b = g(u, v), up = (y: number): Triple => [u, b + y, v];
  tube(out, up(-0.4), up(h), r * 1.25, r * 0.8, POLE, 7);
  tube(out, up(0), up(1.35), r * 1.32, r * 1.26, LIME, 7);
  for (const y of [h - 0.35, h - 1.2]) out.box(plain, u - 0.8, u + 0.8, b + y, b + y + 0.11, v - 0.05, v + 0.05, POLE, true);
  for (const d of [-0.7, -0.3, 0.3, 0.7]) tube(out, [u + d, b + h - 0.24, v], [u + d, b + h - 0.05, v], 0.045, 0.03, CABLE, 4);
  for (let c = 0; c < 2; c++) { const y = h - 2.5 - random() * 0.7, e = 0.2 + random() * 0.14, z = v + (c - 0.5) * 0.4, p = (i: number): Triple => [u + 0.2 + Math.cos(i * 0.785) * e, b + y + Math.sin(i * 0.785) * e, z]; for (let i = 0; i < 8; i++) tube(out, p(i), p(i + 1), 0.022, 0.022, CABLE, 3); }
  if (pipe) for (const [x, y] of [[r + 0.04, h - 2], [-r * 0.6, h - 3.4]]) tube(out, [u + x, b - 0.1, v + 0.12], [u + x * 0.8, b + y, v + 0.1], 0.04, 0.04, PIPE, 5);
  if (boxes) { out.box(plain, u - 0.2, u + 0.2, b + 1.35, b + 1.95, v + r, v + r + 0.2, BOX, true); out.box(plain, u - 0.14, u + 0.1, b + 2.2, b + 2.55, v + r, v + r + 0.16, BOX, true); tube(out, [u, b + 2.5, v + r + 0.08], [u, b + h - 2, v + r + 0.02], 0.025, 0.025, PIPE, 4); }
  return [u, b + h, v];
}

/** Everything that stands on the ground, and by itself what has leaves, as it is drawn close by and from afar. */
export const landThings = (g: Heights) => made(() => {
  const out = new Faces(), leaves = { near: new Faces(), far: new Faces() }, random = seeded(977);
  paths(out, g, random);
  retaining(out);
  stairs(out);
  for (const c of CARS) car(out, g, c);
  for (const s of SHADES) shadeTree(out, leaves, g, s, random);
  for (const p of PLANTS) plant(out, leaves, g, p, random);
  for (const { at: [u, v], turn, long } of BENCHES) { // slabs of concrete on two blocks
    const y = g(u, v), c = Math.cos(turn), s = Math.sin(turn), m: Space = (a, h, d) => [u + a * c - d * s, y + h, v + a * s + d * c];
    out.box(m, -long / 2, long / 2, 0.36, 0.46, -0.25, 0.25, CONCRETE, true);
    for (const e of [-1, 1]) out.box(m, e * long * 0.36 - 0.12, e * long * 0.36 + 0.12, -0.1, 0.36, -0.2, 0.2, WORN, true);
  }
  { const [u, v] = STUMP.at, y = g(u, v); tube(out, [u, y - 0.3, v], [u + 0.1, y + 4, v], 0.24, 0.17, PALE, 7); tube(out, [u + 0.1, y + 4, v], [u - 0.15, y + STUMP.h, v + 0.1], 0.17, 0.13, PALE, 7); }
  const heads = LAND_POLES.map((p) => pole(out, g, p, random));
  for (const [i, j] of CABLES) for (const [d, down] of [[-0.7, 0.05], [0.3, 0.05], [0.7, 0.05], [0, 1.15], [0.1, 2.1], [-0.1, 2.4]]) wire(out, [heads[i][0] + d, heads[i][1] - down, heads[i][2]], [heads[j][0] + d, heads[j][1] - down, heads[j][2]], 0.3 + down * 0.2 + random() * 0.25, down > 2 ? 0.026 : 0.014, CABLE);
  for (const s of SITES.slice(0, UPPER)) { // to every building from the closest pole
    const [x, , z] = s.toWorld((random() - 0.5) * 6, 0, SHELL.hl), [u, v] = GATE.site.toLocal(x, z), far = (h: Triple) => Math.hypot(h[0] - u, h[2] - v), near = heads.reduce((a, h) => (far(h) < far(a) ? h : a));
    if (far(near) < 30) for (const e of [0, 0.35]) wire(out, [near[0], near[1] - 1.6 - e, near[2]], [u, s.y + 8.6 - e * 2, v], 0.5 + e, 0.014, CABLE);
  }
  return { things: out.geometry(), near: leaves.near.geometry(), far: leaves.far.geometry() };
});

/** Mist that hides where the land ends, all around and further up in the distance. It stands as far outside of the border everywhere, and higher where the land is. `aFar`: how thick it is there. */
export function mist() {
  const pos: number[] = [], far: number[] = [], n = 72;
  const rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), s = Math.sin(a), [u, v] = BORDER.reduce((p, q) => (q[0] * c + q[1] * s > p[0] * c + p[1] * s ? q : p)); return { u, v, c, s }; });
  const at = (i: number, r: number, y: number): Triple => { const { u, v, c, s } = rim[i % n]; return [u + c * r, y + Math.max(0, landAt(u, v)) * 0.7, v + s * r]; };
  for (const [r0, y0, a0, r1, y1, a1] of [[28, -9, 0, 36, 10, 0.55], [36, 10, 0.55, 36, 30, 0], [42, -9, 0.9, 48, 16, 0.9], [48, 16, 0.9, 48, 44, 0]]) for (let i = 0; i < n; i++) for (const [p, a] of [[at(i, r0, y0), a0], [at(i + 1, r0, y0), a0], [at(i + 1, r1, y1), a1], [at(i, r0, y0), a0], [at(i + 1, r1, y1), a1], [at(i, r1, y1), a1]] as const) { pos.push(...p); far.push(a); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFar', new THREE.Float32BufferAttribute(far, 1));
  return g;
}

/** What is seen over the walls: trees that stand closer together where the hill is. Nobody gets there. */
export const woods = () => made(() => {
  const out = new Faces(), random = seeded(64), houses = [...HOMES, ...LAND_HOMES].map(({ a, b, deep }) => { const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return { m, r: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + deep * 0.6 }; }), stood: P2[] = [];
  for (let n = 0; n < 3200 && stood.length < 420; n++) { // first those around the car park, then those around the hill
    const [u, v] = n < 1500 ? [-70 + random() * 215, -172 + random() * 256] : [145 + random() * 145, -130 + random() * 250], far = within(u, v) ? 0 : toBorder(u, v).far, east = clamp((u - 95) / 40, 0, 1);
    if (far < 2.6 || far > 30 || random() > (0.25 + 0.75 * east) * (1.25 - far / 30) || houses.some((h) => Math.hypot(u - h.m[0], v - h.m[1]) < h.r + 1) || (u > 104 && u < 148 && v > 64 && v < 76) || stood.some((p) => Math.hypot(p[0] - u, p[1] - v) < 4.2 - east)) continue;
    stood.push([u, v]);
    const y = landAt(u, v), c = 1.9 + random() * 1.7 + east * 0.6, h = 2.6 + random() * 2.6 + east * 2, colors = pick(LEAVES, random());
    if (random() < 0.16) { palm(out, landAt, { at: [u, v], r: 0.16, h: h + 1.6, size: 2.4 }, random); continue; }
    tube(out, [u, y - 0.4, v], [u, y + h, v], 0.24, 0.15, BARK, 5);
    foliage(far < 7 ? { near: out } : { far: out }, [u, y + h + c * 0.5, v], c * 1.25, far < 12 ? 3 : 2, colors, random);
  }
  return out.geometry();
});
