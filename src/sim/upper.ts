import { GATE, SHELL, SITES, UPPER } from './building.ts';
import type { Heights, P2, Post } from './entrance.ts';
import { CLIMBED, LANDINGS, PAINTS, SOLID, TERRACE, builder, footprint, inHouse, landAt, toBorder, within, type Car, type CarKind, type Plant, type PlantKind, type Shade } from './land.ts';
import { clamp, lerp, seeded } from './util.ts';

// The upper part of the condo, on the hill behind the terrace: the ways up to the blocks A, B and C, the old water tower, the old gate,
// which is locked, and the scrub all around. Measured on a scan from the air. Only what is solid is here; src/upper.ts draws it from the
// same numbers. The ground itself, its border and the wall on it are in land.ts.
//
// Axes: those of the entrance (GATE), u to the east and v to the south. Metres.

/** Something with straight sides that is turned: its middle, half its sizes, and its angle from u towards v. */
export interface Turned { at: P2; half: P2; turn: number }
/** A point of it, `a` along and `b` across. */
export const spot = ({ at: [u, v], turn }: Pick<Turned, 'at' | 'turn'>, a: number, b: number): P2 => [u + a * Math.cos(turn) - b * Math.sin(turn), v + a * Math.sin(turn) + b * Math.cos(turn)];
const corners = (o: Turned, more = 0) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]).map(([a, b]) => spot(o, a * (o.half[0] + more), b * (o.half[1] + more)));
const inside = ({ at: [x, y], half, turn }: Turned, u: number, v: number, more: number) => { const c = Math.cos(turn), s = Math.sin(turn), p = u - x, q = v - y; return Math.abs(p * c + q * s) < half[0] + more && Math.abs(q * c - p * s) < half[1] + more; };

// ---------- the ways up

/** A way by its middle, and half its width. */
export interface Way { line: P2[]; half: number }
/** The ramp: a road of concrete that leads up from the terrace. */
export const RAMP: Way = { line: [[159.6, -86.3], [163.4, -82.6], [172.4, -73.6], [181, -65.2], [187.5, -58.6]], half: 2.2 };
/** What is left of the road from the old gate, which ends at the water tower. */
export const OLD_ROAD: Way = { line: [[146.4, 65], [149.6, 61], [157, 58], [165, 53.4], [176.5, 46.8], [188, 40], [198, 35], [203.6, 31.6]], half: 2.1 };
/** Worn earth, where cars and people go: behind the terrace, in front of the blocks and down to the old road, and a footpath on the hill. */
export const TRACKS: Way[] = [
  { line: [[161.2, -84], [161.6, 2]], half: 2.2 }, { line: [[183, -60], [180.4, -52], [180.2, 4], [180.8, 16], [179.4, 34], [178.2, 45]], half: 2.7 },
  { line: [[204, 30.5], [199.5, 40], [197.5, 50], [198.6, 59], [193, 68], [190, 78]], half: 0.5 }, { line: [[206, 14.5], [222, 14], [238, 12.5]], half: 0.4 },
];
/** The level place the blocks stand on, as bare as the tracks. */
export const YARD = { u0: 183, u1: 223.5, v0: -60, v1: 9 };
/** Slabs from the doors to the road. */
export const DOOR_WAYS: [P2, P2][] = SITES.slice(UPPER).map((s): [P2, P2] => { const [x, , z] = s.toWorld(0, 0, SHELL.hl + 0.4), [u, v] = GATE.site.toLocal(x, z); return [[u, v], [182.6, v - (u > 190 ? 1.1 : 0)]]; });
/** How far a point is from the middle of a way. */
export const offWay = ({ line }: Way, u: number, v: number) => Math.min(...line.slice(1).map(([c, d], i) => { const [a, b] = line[i], t = clamp(((u - a) * (c - a) + (v - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2), 0, 1); return Math.hypot(u - a - (c - a) * t, v - b - (d - b) * t); }));

/**
 * The stairs of stone straight up the hill, without any rail: a flight, a long level stretch to the south, and another flight. Each part
 * climbs from y0 to y1 towards the east, in so many steps, or is level.
 */
export interface Flight { u0: number; u1: number; v0: number; v1: number; y0: number; y1: number; steps: number }
const MID = 5.65, TOP = 7.55;
export const FLIGHTS: Flight[] = [
  { u0: 164, u1: 169.5, v0: -31.4, v1: -29.4, y0: TERRACE, y1: MID, steps: 20 }, { u0: 169.5, u1: 171.7, v0: -31.4, v1: -20.8, y0: MID, y1: MID, steps: 0 }, { u0: 171.7, u1: 177.3, v0: -22.8, v1: -20.8, y0: MID, y1: TOP, steps: 11 },
];

// ---------- what stands there

/** The old water tower: a box of concrete on four legs, with beams between them over the heads of everyone. leg: half as wide as one is. */
export const TOWER_TANK: Turned & { leg: number; beam: [number, number]; low: number; top: number } = { at: [211, 32], half: [3.75, 4.05], turn: -0.398, leg: 0.34, beam: [17.3, 17.75], low: 19.2, top: 25.2 };
/** Garages for cars, with roofs of sheet metal. bank: it is built into one, so that the horde gets onto its roof from there, as people do. */
export const SHEDS: (Turned & { h: number; bank?: boolean })[] = [{ at: [196.1, -56.4], half: [2.8, 2.65], turn: 0.785, h: 2.5 }, { at: [213.8, -36.2], half: [2.4, 2.1], turn: 0.8, h: 2.4 }, { at: [216.4, 7.1], half: [5, 3], turn: 0, h: 2.6, bank: true }];
/** The old gate of the condo, which has been locked for years: both ends, its height, and the pillars it hangs on. */
export const OLD_GATE: { a: P2; b: P2; h: number; pillar: number } = { a: [143.75, 64.1], b: [148.85, 66.2], h: 3.2, pillar: 0.26 };
/** A beam of concrete that somebody left beside the road. */
export const BLOCKING: Turned & { h: number } = { at: [174, 43.6], half: [2.1, 0.32], turn: -1.2, h: 0.62 };
/** Where building rubble was tipped out: the middle, and how far it reaches. Flat enough to walk over. */
export const RUBBLE: [u: number, v: number, r: number][] = [[201.8, 24.6, 2.6], [198.4, 57.2, 1.5], [178, -76.6, 1.7], [225.8, 17.5, 1.6]];

/** Parked up there: where, which way, and what. */
export const UPPER_CARS: Car[] = ([
  [190.2, -61.6, -0.9, 'navy'], [188.4, -51, 1.5, 'black'], [191.6, -50.8, 1.62, 'silver'], [205.2, -35.4, -0.42, 'white', 'van'], [208.6, -29.4, -0.46, 'white', 'pickup'],
  [204.8, -1.1, 0.06, 'white'], [207.6, 5, 1.52, 'silver', 'pickup'], [177.9, -5.4, 1.6, 'black'], [184.9, 12.2, 1.7, 'wine'],
] as [number, number, number, keyof typeof PAINTS, CarKind?][]).map(([u, v, way, paint, kind = 'car'], i) => { const [x, , z] = GATE.site.toWorld(u, 0, v); return { x, z, turn: GATE.site.turn - way, kind, color: PAINTS[paint], mix: (i * 0.37) % 1 }; });
const parked = UPPER_CARS.map((c) => footprint(c, 2.6, 1).map(([x, z]) => GATE.site.toLocal(x, z)));

/** Poles with the cables for the three blocks, which come up from the terrace, and then go on along the road to the old gate. */
export const UPPER_POLES: (Post & { boxes: boolean; pipe: boolean })[] = ([[163, -46, 0, 0], [183.4, -52.8, 1, 1], [183.2, -24.6, 0, 1], [184.8, 7, 1, 0], [183.4, 34.6, 0, 0], [161.6, 51.6, 0, 1]] as [number, number, number, number][]).map(([u, v, boxes, pipe]) => ({ at: [u, v], r: 0.15, h: 8.4, boxes: !!boxes, pipe: !!pipe }));
/** Street lamps, as far apart as everywhere, and which way they look; and barrels with a fire in them. */
export const UPPER_LAMPS: { at: P2; way: P2 }[] = [
  { at: [163.9, -26.6], way: [-1, 0] }, { at: [183.4, -19.4], way: [-1, 0] }, { at: [176.4, -73.2], way: [-0.7, 0.7] }, { at: [183.8, -50.4], way: [-1, 0] }, { at: [203.2, -28.2], way: [0.3, -0.95] },
  { at: [221.8, -12], way: [-1, 0] }, { at: [204.8, 7.2], way: [-0.2, -1] }, { at: [183.6, 24], way: [-1, 0] }, { at: [205.4, 26.2], way: [0.8, 0.6] }, { at: [170.4, 47.2], way: [0.5, 0.86] }, { at: [149.8, 57.6], way: [0.3, 0.95] },
];
export const UPPER_BARRELS: P2[] = [[187.4, -19.2], [209.2, 27.4], [155.4, 54.6]];

// ---------- what grows

/** Is there room for something this wide, off the roads and away from all that stands there? */
function vacant(u: number, v: number, r: number, solid: boolean) {
  if (!within(u, v) || toBorder(u, v).far < r + 0.6 || landAt(u, v) < TERRACE + 0.15 || inHouse(u, v, 0.35 + r)) return false;
  if ([RAMP, OLD_ROAD, ...TRACKS].some((w) => offWay(w, u, v) < w.half + r + (solid ? 0.5 : -0.2)) || DOOR_WAYS.some((line) => offWay({ line, half: 0 }, u, v) < 0.7 + r)) return false;
  if (FLIGHTS.some((f) => u > f.u0 - r - 0.2 && u < f.u1 + r + 0.2 && v > f.v0 - r - 0.2 && v < f.v1 + r + 0.2) || [TOWER_TANK, ...SHEDS, BLOCKING].some((o) => inside(o, u, v, r + 0.3))) return false;
  if (parked.some((p) => p.some(([a, b]) => Math.hypot(a - u, b - v) < 1.4 + r) || Math.hypot((p[0][0] + p[2][0]) / 2 - u, (p[0][1] + p[2][1]) / 2 - v) < 1.8 + r)) return false;
  if ([...UPPER_LAMPS.map((l) => l.at), ...UPPER_BARRELS, ...UPPER_POLES.map((p) => p.at)].some(([a, b]) => Math.hypot(a - u, b - v) < 0.6 + r)) return false;
  const [x, , z] = GATE.site.toWorld(u, 0, v);
  return !solid || ![...CLIMBED, ...LANDINGS].some(([a, b]) => Math.hypot(a - x, b - z) < r + 1.2);
}
const yard = (u: number, v: number) => u > YARD.u0 && u < YARD.u1 && v > YARD.v0 && v < YARD.v1;

/** The trees, each with the size of its crown: those one sees on the scan, the largest of which stands behind block J. */
export const UPPER_TREES: Shade[] = (() => {
  const random = seeded(4711), out: Shade[] = [], put = (u: number, v: number, crown: number, mix: number, apart: number) => {
    if (vacant(u, v, 0.4, true) && !out.some((t) => Math.hypot(t.at[0] - u, t.at[1] - v) < apart)) out.push({ at: [u, v], r: 0.1 + crown * 0.045, h: 2.5 + crown * 0.45, crown, mix });
  };
  for (const [u, v, crown, mix] of [
    [153.5, 8.5, 5.8, 0.6], [217.6, 37.4, 3.6, 0.1], [224, 33.6, 2.4, 0.3], [212.6, 22.4, 2.3, 0.35], [229.4, -2, 2.3, 0.9], [210.4, 11.6, 1.8, 0.1], [157.6, 18.6, 2, 0.1], [153.4, 27, 2, 0.35], [150, 34, 2.1, 0.1], [145.4, 40, 2, 0.9],
    [139.2, 48.4, 2.2, 0.8], [172, 22.6, 1.7, 0.3], [167.6, 31, 2, 0.1], [174.6, 33.4, 1.6, 0.35], [188.4, 31.4, 1.7, 0.1], [174.2, -81.8, 1.7, 0.1], [187, -67.6, 1.8, 0.35], [203.4, -51.8, 1.7, 0.6], [136.4, 54.4, 2.6, 0.9],
  ]) put(u, v, crown, mix, 1.5);
  // The wood on the slope south of the old road.
  for (let n = 0; n < 260 && out.length < 50; n++) { const u = 152 + random() * 78, v = 44 + random() * 42, crown = 1.7 + random() * 1.3; if (v > 47 + Math.max(0, 176 - u) * 0.62) put(u, v, crown, random() < 0.3 ? 0.8 + random() * 0.2 : random() * 0.55, 5.4); }
  return out;
})();

/** Shrubs and the like, the same kinds as below. Most of them can be walked through. */
export const UPPER_PLANTS: Plant[] = (() => {
  const random = seeded(2027), out: Plant[] = [], put = (kind: PlantKind, u: number, v: number, size: number, apart = 0.9) => {
    const [r, h] = SOLID[kind] ?? [0.3, 0.6];
    if (!vacant(u, v, r, kind in SOLID) || out.some((p) => Math.abs(p.at[0] - u) < 2 && Math.hypot(p.at[0] - u, p.at[1] - v) < apart + (r + p.r) * 0.8)) return;
    out.push({ kind, at: [u, v], r, h: h * (kind === 'palm' ? 0.7 + size * 0.5 : 1), size, mix: random() });
  };
  // Along the walls of the three blocks.
  for (const s of SITES.slice(UPPER)) for (let n = 0; n < 46; n++) {
    const side = random() < 0.65, t = random() < 0.5 ? -1 : 1, e = random() < 0.5 ? -1 : 1, [x, , z] = side ? s.toWorld(t * (SHELL.hw + 0.8 + random() * 0.5), 0, (random() * 2 - 1) * SHELL.hl) : s.toWorld(t * (2.4 + random() * 6.6), 0, e * (SHELL.hl + 0.8 + random() * 0.5)), [u, v] = GATE.site.toLocal(x, z), k = random();
    put(k < 0.55 ? 'shrub' : k < 0.72 ? 'flowers' : k < 0.86 ? 'ferns' : k < 0.95 ? 'agave' : 'pot', u, v, 0.6 + random() * 0.6);
  }
  // Scrub: in patches, and thicker towards the old gate.
  for (let n = 0; n < 2600 && out.length < 430; n++) {
    const u = 128 + random() * 126, v = -94 + random() * 180, thick = 0.5 + 0.5 * Math.sin(u * 0.19 + Math.sin(v * 0.13) * 2.2) * Math.cos(v * 0.17), slope = u < 177 && v < 6;
    if (yard(u, v) || random() > (slope ? 0.1 : v > 14 && u < 212 ? 0.3 + 0.7 * thick : v < -20 ? 0.5 : 0.1 + 0.3 * thick)) continue;
    const k = random();
    put(k < 0.84 ? 'shrub' : k < 0.9 ? 'agave' : k < 0.96 ? 'ferns' : 'palm', u, v, slope ? 0.6 + random() * 0.4 : 0.9 + random() * 1.1, 1.2);
  }
  return out;
})();

/** Tufts of tall grass, by where they stand, how high they are and how dry. */
export const TUFTS: { at: P2; h: number; dry: number }[] = (() => {
  const random = seeded(909), out: { at: P2; h: number; dry: number }[] = [];
  for (let n = 0; n < 9000 && out.length < 3600; n++) {
    const u = 128 + random() * 126, v = -94 + random() * 180, dry = 0.5 + 0.5 * Math.sin(u * 0.11 + 1.3 * Math.sin(v * 0.09));
    if (random() > (yard(u, v) ? 0.05 : 0.9) || !vacant(u, v, 0.1, false)) continue;
    out.push({ at: [u, v], h: 0.3 + random() * (v > 14 && u < 212 ? 0.75 : 0.45), dry: clamp(dry + (random() - 0.5) * 0.5, 0, 1) });
  }
  return out;
})();

// ---------- what is solid

/** Where the ground under the gate is highest. */
export const gateBase = (g: Heights) => Math.max(g(...OLD_GATE.a), g(...OLD_GATE.b));

/** Everything solid up there, as triangles in the world. `tops`: see builder() in land.ts. */
export function upperTriangles(g: Heights): { things: Float32Array; tops: Float32Array } {
  const things: number[] = [], tops: number[] = [], { quad, prism, post, car, plant } = builder(g, tops);
  const block = (o: Turned, lows: number[], y: number, top = false) => prism(things, corners(o), lows, Array(4).fill(y), top), ground = (o: Turned) => corners(o).map((p) => g(...p) - 0.4);
  for (const { u0, u1, v0, v1, y0, y1 } of FLIGHTS) { // under the feet the steps are a slope
    const base: P2[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    prism(things, base, base.map(([u, v]) => Math.min(g(u, v), y0) - 0.4), [y0, y1, y1, y0], true);
  }
  { // the water tower
    const T = TOWER_TANK, { leg, beam, low, top } = T, box = (o: Turned, y0: number, y1: number) => { const c = corners(o); block(o, Array(4).fill(y0), y1); quad(things, ...(c.map(([u, v]) => [u, y0, v]) as [[number, number, number], [number, number, number], [number, number, number], [number, number, number]])); };
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const o: Turned = { at: spot(T, a * (T.half[0] - leg), b * (T.half[1] - leg)), half: [leg, leg], turn: T.turn }; block(o, ground(o), low); }
    for (const s of [-1, 1]) { box({ at: spot(T, 0, s * (T.half[1] - leg)), half: [T.half[0] - 2 * leg, 0.16], turn: T.turn }, ...beam); box({ at: spot(T, s * (T.half[0] - leg), 0), half: [0.16, T.half[1] - 2 * leg], turn: T.turn }, ...beam); }
    box(T, low, top);
  }
  for (const s of SHEDS) block(s, ground(s), g(...s.at) + s.h, s.bank);
  block(BLOCKING, ground(BLOCKING), g(...BLOCKING.at) + BLOCKING.h, true);
  { // the gate and its pillars
    const { a, b, h, pillar } = OLD_GATE, y = gateBase(g), low = Math.min(g(...a), g(...b)) - 1, long = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    block({ at: [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5)], half: [long / 2, 0.15], turn }, Array(4).fill(low), y + h);
    for (const at of [a, b]) block({ at, half: [pillar, pillar], turn }, Array(4).fill(low), y + h + 0.35);
  }
  for (const c of UPPER_CARS) car(things, c);
  for (const p of UPPER_PLANTS) plant(things, p);
  for (const { at, r, h } of [...UPPER_TREES, ...UPPER_POLES]) post(things, at, r, h);
  return { things: new Float32Array(things), tops: new Float32Array(tops) };
}
