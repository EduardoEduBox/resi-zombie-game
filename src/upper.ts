import { Faces, madeOf, type Space } from './lowpoly.ts';
import { tube, wire } from './entrance.ts';
import { OF, car, plant, pole, shadeTree } from './land.ts';
import { GATE, SHELL, SITES, UPPER } from './sim/building.ts';
import type { Heights, P2 } from './sim/entrance.ts';
import { FIELDS, LAND_BARS, LAND_POLES, fieldCorners, landAt, type Field } from './sim/land.ts';
import { BLOCKING, DOOR_WAYS, FLIGHTS, OLD_GATE, OLD_ROAD, RAMP, RUBBLE, SHEDS, TOWER_TANK, TUFTS, UPPER_CARS, UPPER_PLANTS, UPPER_POLES, UPPER_TREES, gateBase, spot, type Turned, type Way } from './sim/upper.ts';
import { lerp, seeded, type Triple } from './sim/util.ts';

// Draws the upper part of the condo after a scan from the air: the stairs of stone, the ramp, the old water tower, the old gate and the
// scrub. Measures and what is solid are in src/sim/upper.ts. Nothing here is neat, as nothing there is.

const SLABS = ['#aaa398', '#9f988d', '#b3aca0'], STONES = ['#a39b8d', '#958e81', '#aea698', '#8b8478'], UNDER = '#8a8377', KERB = '#cfccc3', ROAD = ['#a8a195', '#9c9589', '#b0a99c'], WALK = '#aaa296';
const GREY = '#a3a19b', DARK_GREY = '#7d7c77', MOSS = '#5d6650', HOLE = '#1c1e1e', POST = '#9b978d';
const TIN = ['#c9cdcd', '#b9bebf'], ROUGH = '#b7ab98', DOOR = '#8b9296';
const RUST = ['#7a4a30', '#8a5537', '#6a4230'], FRAME = '#54392b', CHAIN = '#8f9497', LOCK = '#b08a35';
const WHITISH = ['#c9c4b8', '#b8b2a5', '#a7654a', '#d5d1c7'], STRAW = ['#b3a25f', '#a89a5c', '#c0ae6c'], GREEN = ['#6f8a3c', '#7d9646', '#5f7a34'];
const made = <T>(build: () => T) => madeOf('concrete', {
  ...OF, leaf: [...OF.leaf, ...STRAW, ...GREEN, MOSS], metal: [...OF.metal, ...RUST, FRAME, CHAIN, LOCK, ...TIN, DOOR], plaster: [ROUGH], earth: OF.earth,
}, build);
const plain: Space = (u, y, v) => [u, y, v];
/** The axes of something turned: along it, up, and across. */
const axes = (o: Pick<Turned, 'at' | 'turn'>, y: number): Space => (a, h, b) => { const [u, v] = spot(o, a, b); return [u, y + h, v]; };

/** Height of the ground as it is drawn, in triangles: between the corners of a piece that is not quite landAt(), and a road would sink in. */
function drawnGround(): Heights {
  const us = [...new Set(FIELDS.map((f) => f.u0))].sort((a, b) => a - b), vs = [...new Set(FIELDS.map((f) => f.v0))].sort((a, b) => a - b), pieces = new Map<number, Field>();
  const find = (list: number[], x: number) => { let a = 0, b = list.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (list[m] <= x) a = m; else b = m - 1; } return a; };
  for (const f of FIELDS) if (f.u0 > 130) pieces.set(find(us, f.u0) * 10000 + find(vs, f.v0), f);
  return (u, v) => {
    const f = pieces.get(find(us, u) * 10000 + find(vs, v));
    if (!f || u > f.u1 || v > f.v1) return landAt(u, v);
    const [a, b, c, d] = fieldCorners(f).map((p) => p[1]), s = (u - f.u0) / (f.u1 - f.u0), t = (v - f.v0) / (f.v1 - f.v0);
    return t > s ? a + t * (c - a) + s * (d - c) : a + s * (b - a) + t * (d - b);
  };
}

/** A strip that lies on the ground, in pieces of about a metre with an edge that has crumbled by up to `torn`. */
function strip(out: Faces, ground: Heights, { line, half }: Way, colors: string[], up: number, torn: number, random: () => number, kerbs = false) {
  const lengths = line.slice(1).map(([c, d], i) => Math.hypot(c - line[i][0], d - line[i][1])), all = lengths.reduce((a, b) => a + b, 0), n = Math.round(all / 1.1), m = 4;
  /** A point of the middle and the way to the side there, the same for two pieces that meet in a bend. */
  const along = (s: number): [P2, P2] => {
    let i = 0;
    while (i < lengths.length - 1 && s > lengths[i]) s -= lengths[i++];
    const way = (k: number): P2 => { const j = Math.min(Math.max(k, 0), lengths.length - 1); return [(line[j + 1][0] - line[j][0]) / lengths[j], (line[j + 1][1] - line[j][1]) / lengths[j]]; }, t = s / lengths[i], k = t < 0.5 ? i - 1 : i, mix = t < 0.5 ? t + 0.5 : t - 0.5;
    const p = way(k), q = way(k + 1), d: P2 = [lerp(p[0], q[0], mix), lerp(p[1], q[1], mix)], l = Math.hypot(...d);
    return [[lerp(line[i][0], line[i + 1][0], t), lerp(line[i][1], line[i + 1][1], t)], [-d[1] / l, d[0] / l]];
  };
  const rows = Array.from({ length: n + 1 }, (_, i) => { const [p, side] = along((all * i) / n), wide = [half - random() * torn, half - random() * torn]; return Array.from({ length: m + 1 }, (_, k): P2 => { const d = lerp(-wide[0], wide[1], k / m); return [p[0] + side[0] * d, p[1] + side[1] * d]; }); });
  const on = ([u, v]: P2, h = up): Triple => [u, ground(u, v) + h, v];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < m; k++) { if (torn > 0.5 && random() < 0.03) continue; out.quad(on(rows[i][k]), on(rows[i][k + 1]), on(rows[i + 1][k + 1]), on(rows[i + 1][k]), colors[Math.floor(random() * colors.length)], 0.94 + random() * 0.1); }
    if (kerbs) for (const e of [0, m]) { // low and white, in pieces
      const p = rows[i][e], q = rows[i + 1][e], c = rows[i][m / 2], d: P2 = [(p[0] - c[0]) / half * 0.16, (p[1] - c[1]) / half * 0.16], h = up + 0.1 + random() * 0.04, o = (r: P2): P2 => [r[0] + d[0], r[1] + d[1]], tone = 0.9 + random() * 0.12;
      const faces = [[on(p, 0), on(q, 0), on(q, h), on(p, h)], [on(p, h), on(q, h), on(o(q), h), on(o(p), h)], [on(o(p), h), on(o(q), h), on(o(q), -0.2), on(o(p), -0.2)]];
      for (const [a, b, c, d] of faces) if (e) out.quad(a, b, c, d, KERB, tone); else out.quad(d, c, b, a, KERB, tone);
    }
  }
}

/** Steps of stone, each of two or three blocks that do not quite match, on a body of rough stone. */
function flights(out: Faces, g: Heights, random: () => number) {
  for (const { u0, u1, v0, v1, y0, y1, steps } of FLIGHTS) {
    const n = steps || Math.round((v1 - v0) / 1.2), level = !steps;
    for (let i = 0; i < n; i++) {
      const [a, b] = level ? [u0, u1] : [lerp(u0, u1, i / n), lerp(u0, u1, (i + 1) / n)], [c, d] = level ? [lerp(v0, v1, i / n), lerp(v0, v1, (i + 1) / n)] : [v0, v1], top = level ? y0 : lerp(y0, y1, (i + 1) / n), low = Math.min(g(a, c), g(b, c), g(a, d), g(b, d)) - 0.3;
      out.box(plain, a, b, low, top - 0.1, c + (level ? 0 : 0.04), d - (level ? 0 : 0.04), UNDER, true); // what it lies on
      const cut = c + (d - c) * (0.35 + random() * 0.3), gap = 0.012;
      for (const [e, f] of level ? [[c + gap, d - gap]] : [[c, cut - gap], [cut + gap, d]]) out.box(plain, a - (level ? 0 : 0.03) + random() * 0.02, b, top - 0.13, top - random() * 0.022, e, f, { s: STONES[Math.floor(random() * 4)], t: SLABS[Math.floor(random() * 3)] }, true);
    }
  }
}

/** Old concrete that has been rained on for decades: dark streaks from the top, and green where it stays wet. */
function tower(out: Faces, g: Heights, random: () => number) {
  const T = TOWER_TANK, [A, B] = T.half, { leg, low, top, beam } = T, m = axes(T, 0), tall = top - low;
  for (const a of [-1, 1]) for (const b of [-1, 1]) { // the legs, a little thicker at the foot
    const [x, z] = [a * (A - leg), b * (B - leg)], foot = g(...spot(T, x, z)) - 0.4;
    out.box(m, x - leg, x + leg, foot, low, z - leg, z + leg, GREY, true);
    out.box(m, x - leg - 0.12, x + leg + 0.12, foot, foot + 0.75, z - leg - 0.12, z + leg + 0.12, DARK_GREY, true);
    for (const s of [-1, 1]) out.box(m, x - leg * 0.5, x + leg * 0.4, lerp(foot, low, 0.4), low, z + s * (leg + 0.006) - 0.004, z + s * (leg + 0.006) + 0.004, DARK_GREY, true);
  }
  for (const s of [-1, 1]) { out.box(m, 2 * leg - A, A - 2 * leg, ...beam, s * (B - leg) - 0.16, s * (B - leg) + 0.16, GREY, true); out.box(m, s * (A - leg) - 0.16, s * (A - leg) + 0.16, ...beam, 2 * leg - B, B - 2 * leg, GREY, true); }
  out.box(m, -A, A, low, top, -B, B, { s: GREY, t: '#aeaca6' }, true);
  out.box(m, -A - 0.08, A + 0.08, low - 0.02, low + 0.4, -B - 0.08, B + 0.08, DARK_GREY, true); // the ring it rests on
  out.box(m, -A - 0.1, A + 0.1, top - 0.16, top + 0.02, -B - 0.1, B + 0.1, '#b4b2ab', true);
  for (const [long, face] of [[A, (s: number) => (a: number, y: number, d: number) => m(a * s, y, s * (B + d))], [B, (s: number) => (a: number, y: number, d: number) => m(s * (A + d), y, -a * s)]] as [number, (s: number) => Space][]) for (const s of [-1, 1]) {
    for (let a = -long + 0.1; a < long - 0.3; a += 0.25 + random() * 0.5) { const w = 0.12 + random() * 0.34, down = tall * (0.15 + random() ** 2 * 0.75); if (random() < 0.75) out.plate(face(s), a, Math.min(long - 0.05, a + w), top - 0.16 - down, top - 0.16, 0.012, random() < 0.25 ? MOSS : DARK_GREY, 0.9 + random() * 0.25); }
    for (let k = 1; k < 4; k++) out.plate(face(s), -long, long, low + (tall * k) / 4, low + (tall * k) / 4 + 0.035, 0.016, DARK_GREY, 0.85); // where the boards of the mould met
  }
  out.box(m, -0.62, 0.62, top, top + 0.14, -0.62, 0.62, GREY, true); out.plate((a, d, y) => m(a, top + 0.14 + y, -d), -0.45, 0.45, -0.45, 0.45, 0.01, HOLE); // the hatch, open
  // What is left of a ladder, and the pipe that comes down.
  const x = -A - 0.14, foot = g(...spot(T, x, 1)) + 2.9;
  for (const b of [0.8, 1.2]) tube(out, m(x, foot, b), m(x, top + 0.5, b), 0.025, 0.025, RUST[0], 4);
  for (let y = foot + 0.1; y < top; y += 0.34) if (random() < 0.85) tube(out, m(x, y, 0.8), m(x, y, 1.2), 0.016, 0.016, RUST[1], 4);
  const pipe = spot(T, 0.5, 0.3); tube(out, [pipe[0], g(...pipe) - 0.2, pipe[1]], [pipe[0], low, pipe[1]], 0.13, 0.13, RUST[2], 7);
}

/** A garage for cars: rough walls, a door that rolls up, and a roof of sheet metal. */
function shed(out: Faces, g: Heights, s: (typeof SHEDS)[number], random: () => number) {
  const y = g(...s.at), [A, B] = s.half, m = axes(s, y), n = Math.round((A * 2) / 0.5), rise = 0.35, back = (b: number) => s.h - 0.06 + ((b + B) / (2 * B)) * rise;
  out.box(m, -A + 0.1, A - 0.1, -0.6, s.h - 0.05, -B + 0.1, B - 0.1, ROUGH, true);
  for (const e of [-1, 1]) { const u = e * (A - 0.1), p = [m(u, s.h - 0.05, 0.1 - B), m(u, s.h - 0.05, B - 0.1), m(u, back(B), B - 0.1)] as const; if (e > 0) out.tri(p[1], p[0], p[2], ROUGH); else out.tri(p[0], p[1], p[2], ROUGH); }
  out.box(m, -A + 0.1, A - 0.1, s.h - 0.05, back(B), B - 0.14, B - 0.1, ROUGH, true);
  for (let i = 0; i < n; i++) { const a = lerp(-A, A, i / n), b = lerp(-A, A, (i + 1) / n), k = (i % 2 ? 1.05 : 0.92) + random() * 0.04, c = TIN[i % 2], o = 0.14; out.quad(m(a, back(B) + 0.05, B + o), m(b, back(B) + 0.05, B + o), m(b, back(-B) + 0.05, -B - o), m(a, back(-B) + 0.05, -B - o), c, k); out.quad(m(a, back(-B) + 0.04, -B - o), m(b, back(-B) + 0.04, -B - o), m(b, back(B) + 0.04, B + o), m(a, back(B) + 0.04, B + o), c, 0.6); }
  const doors = Math.max(1, Math.floor((A * 2) / 3.2)), wide = (A * 2 - 0.4) / doors;
  for (let i = 0; i < doors; i++) for (let k = 0; k < 10; k++) { const a = -A + 0.2 + i * wide + 0.25, h = k * 0.215; out.box((p, q, d) => m(-p, q, -B + 0.1 - d), a, a + wide - 0.5, h, h + 0.19, 0, 0.03, DOOR); }
}

/** Two leaves of sheet metal on a frame, more rust than paint, with a chain and a padlock where they meet. */
function gate(out: Faces, g: Heights, random: () => number) {
  const { a, b, h, pillar } = OLD_GATE, long = Math.hypot(b[0] - a[0], b[1] - a[1]), o = { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P2, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }, y = gateBase(g), m = axes(o, y), half = long / 2, low = Math.min(g(...a), g(...b)) - y;
  for (const s of [-1, 1]) {
    out.box(m, s * half - pillar, s * half + pillar, low - 0.6, h + 0.3, -pillar, pillar, POST, true);
    out.box(m, s * half - pillar - 0.06, s * half + pillar + 0.06, h + 0.3, h + 0.4, -pillar - 0.06, pillar + 0.06, GREY, true);
    const edge = s * (half - pillar - 0.05), meet = s * 0.03, [l, r] = [Math.min(edge, meet), Math.max(edge, meet)], n = 9, sag = s > 0 ? 0.05 : 0; // one hangs lower than the other
    for (let i = 0; i < n; i++) { const p = lerp(l, r, i / n), q = lerp(l, r, (i + 1) / n), low = 0.07 - sag + random() * 0.05, top = h - 0.08 - sag - random() * 0.03; out.box(m, p, q - 0.008, low, top, -0.015 - (i % 2) * 0.02, 0.015 - (i % 2) * 0.02, RUST[Math.floor(random() * 3)], true); }
    for (const z of [-1, 1]) {
      const side = (a: number, b: number, c: number, d: number) => out.box(m, a, b, c - sag, d - sag, z * 0.05 - 0.03, z * 0.05 + 0.03, FRAME, true);
      side(l, l + 0.09, 0.03, h); side(r - 0.09, r, 0.03, h); for (const c of [0.05, h * 0.5, h - 0.1]) side(l, r, c, c + 0.09);
      for (const [c, d] of [[0.1, h * 0.5], [h * 0.55, h - 0.1]]) tube(out, m(l + 0.06, c - sag, z * 0.055), m(r - 0.06, d - sag, z * 0.055), 0.026, 0.026, FRAME, 4);
    }
    for (const c of [0.5, h - 0.55]) tube(out, m(edge, c - 0.1, 0.06), m(edge, c + 0.1, 0.06), 0.06, 0.06, FRAME, 6); // hinges
    for (let i = 0; i < 9; i++) tube(out, m(lerp(l, r, (i + 0.5) / n), h - 0.06 - sag, 0), m(lerp(l, r, (i + 0.5) / n), h + 0.2 - sag, 0), 0.02, 0.002, FRAME, 4); // spikes on top
  }
  for (const z of [-1, 1]) {
    for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1, p = m(t * 0.2, 1.32 - (1 - t * t) * 0.16, z * 0.1), q = m(t * 0.2 + 0.05, 1.3 - (1 - t * t) * 0.16, z * (i % 2 ? 0.12 : 0.1)); tube(out, p, q, 0.016, 0.016, CHAIN, 4); }
    out.box(m, -0.055, 0.055, 1.0, 1.12, z * 0.12 - 0.025, z * 0.12 + 0.025, LOCK, true); tube(out, m(-0.035, 1.12, z * 0.12), m(0.035, 1.18, z * 0.12), 0.012, 0.012, CHAIN, 4);
  }
}

/** The posts that stand in the wall around the hill where two pieces of it meet, and what the rain has left on those pieces. */
function wall(out: Faces, g: Heights, random: () => number) {
  for (const { a, b, w, h } of LAND_BARS.filter((o) => o.kind === 'old' && (o.a[0] > 138 || (o.a[0] > 128 && o.a[1] > 46)))) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), o = { at: a, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }, m = axes(o, 0), n = Math.max(1, Math.round(long / 2.4)), y = (s: number) => lerp(g(...a), g(...b), s / long);
    for (let i = 0; i < n; i++) {
      const s = (i * long) / n;
      out.box(m, s - 0.09, s + 0.09, y(s) - 1, y(s) + h + 0.05, -w / 2 - 0.06, w / 2 + 0.06, POST, true);
      for (const z of [-1, 1]) for (let k = 0; k < 2; k++) { const c = s + 0.2 + random() * (long / n - 0.8), e = c + 0.2 + random() * 0.5, down = 0.3 + random() * 1.3, d = z * (w / 2 + 0.01), p = [m(c, y(c) + h - down, d), m(e, y(e) + h - down * (0.5 + random() * 0.5), d), m(e, y(e) + h - 0.02, d), m(c, y(c) + h - 0.02, d)] as const; if (z > 0) out.quad(p[0], p[1], p[2], p[3], random() < 0.3 ? MOSS : DARK_GREY, 1.05 + random() * 0.3); else out.quad(p[3], p[2], p[1], p[0], random() < 0.3 ? MOSS : DARK_GREY, 1.05 + random() * 0.3); }
    }
  }
}

/** Blades out of one place, each a triangle. */
function tuft(out: Faces, g: Heights, [u, v]: P2, h: number, dry: number, random: () => number) {
  const y = g(u, v) - 0.03, n = 6 + Math.floor(random() * 3);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + random(), c = Math.cos(a), s = Math.sin(a), d = 0.04 + random() * 0.14, w = 0.03 + h * 0.035, l = h * (0.65 + random() * 0.5), k = l * (0.2 + random() * 0.4), list = random() < dry ? STRAW : GREEN;
    out.tri([u + c * d - s * w, y, v + s * d + c * w], [u + c * d + s * w, y, v + s * d - c * w], [u + c * (d + k), y + l, v + s * (d + k)], list[Math.floor(random() * 3)], 0.85 + random() * 0.3);
  }
}

/** Everything that stands up there, and by itself what has leaves, as it is drawn close by and from afar. */
export const upperThings = (g: Heights) => made(() => {
  const out = new Faces(), leaves = { near: new Faces(), far: new Faces() }, random = seeded(1959), ground = drawnGround();
  strip(out, ground, RAMP, ROAD, 0.05, 0, random, true);
  strip(out, ground, OLD_ROAD, ROAD, 0.045, 0.7, random);
  for (const line of DOOR_WAYS) strip(out, ground, { line, half: 0.6 }, [WALK, ...SLABS], 0.035, 0.05, random);
  flights(out, g, random);
  tower(out, g, random);
  for (const s of SHEDS) shed(out, g, s, random);
  gate(out, g, random);
  wall(out, g, random);
  out.box(axes(BLOCKING, g(...BLOCKING.at)), -BLOCKING.half[0], BLOCKING.half[0], -0.4, BLOCKING.h, -BLOCKING.half[1], BLOCKING.half[1], KERB, true);
  for (const [u, v, r] of RUBBLE) for (let i = 0; i < 34; i++) { // broken bricks and concrete
    const d = r * Math.sqrt(random()), a = random() * 6.283, at: P2 = [u + Math.cos(a) * d, v + Math.sin(a) * d], s = 0.06 + random() * 0.15, m = axes({ at, turn: random() * 3 }, g(...at));
    out.box(m, -s, s, -0.05, s * (0.5 + random() * 0.5), -s * 0.7, s * 0.7, WHITISH[Math.floor(random() * 4)], true);
  }
  for (const c of UPPER_CARS) car(out, g, c);
  for (const t of UPPER_TREES) shadeTree(out, leaves, g, t, random);
  for (const p of UPPER_PLANTS) plant(out, leaves, g, p, random);
  for (const { at, h, dry } of TUFTS) tuft(out, g, at, h, dry, random);
  // The cables: up from the last pole on the terrace, from one to the next, and to each of the three blocks.
  const start = LAND_POLES.reduce((p, q) => (Math.hypot(q.at[0] - 163, q.at[1] + 46) < Math.hypot(p.at[0] - 163, p.at[1] + 46) ? q : p)), heads = [[start.at[0], g(...start.at) + start.h, start.at[1]] as Triple, ...UPPER_POLES.map((p) => pole(out, g, p, random))];
  for (const [i, j] of [[0, 1], [1, 3], [3, 2], [3, 4], [4, 5], [5, 6]]) for (const [d, down] of [[-0.7, 0.05], [0.3, 0.05], [0.7, 0.05], [0, 1.15]]) wire(out, [heads[i][0] + d, heads[i][1] - down, heads[i][2]], [heads[j][0] + d, heads[j][1] - down, heads[j][2]], 0.4 + random() * 0.3, 0.014);
  for (const s of SITES.slice(UPPER)) {
    const [x, , z] = s.toWorld((random() - 0.5) * 6, 0, SHELL.hl), [u, v] = GATE.site.toLocal(x, z), far = (h: Triple) => Math.hypot(h[0] - u, h[2] - v), near = heads.reduce((a, h) => (far(h) < far(a) ? h : a));
    for (const e of [0, 0.35]) wire(out, [near[0], near[1] - 1.6 - e, near[2]], [u, s.y + 8.6 - e * 2, v], 0.5 + e, 0.014);
  }
  return { things: out.geometry(), near: leaves.near.geometry(), far: leaves.far.geometry() };
});
