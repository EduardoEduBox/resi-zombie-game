import { GATE, HOUSES, LEDGES, SHELL, SITES, UPPER, covers, type Rect, type Site } from './building.ts';
import type { Bar, Heights, Home, P2, Post } from './entrance.ts';
import { clamp, lerp, seeded, type Triple } from './util.ts';

// The land of the condo: the car park between two rows of buildings, the terrace on the east side of it with its wall of stones,
// ramps and stairs, the gardens, parked cars, the hill behind the terrace, and what closes the map. What stands on the hill is in upper.ts. Its heights were measured on a scan of the real place,
// what it looks like comes from photos. Only what is solid is here; src/land.ts draws it from the same numbers.
//
// Axes: those of the entrance (GATE), u to the east and v to the south. Metres. The entrance has ground of its own.

/** Where the car park ends: at the wall of the terrace in the east, and at a kerb in the west. */
export const WALL_U = 104.5, KERB_U = 57;
/** Height of the terrace, and of the ground around the buildings west of the car park. */
export const TERRACE = 2.1, WEST = -0.2;

/** The border around the car park and the terrace, from the wall in the south of the terrace round to its north-east corner. */
const AROUND: P2[] = [
  [128, 47], [80, 47], [80, 37], [KERB_U, 37], [KERB_U, 29.2], [53.8, 29.2], [53.8, 38.6], [38, 33.4], [24, 28], [8, 23.3], [-31, 23.3], [-31, 11.4], [-10.9, 11.4],
  [-10.3, 0], [-10.3, -7.7], [-5.7, -7.7], [-5.7, -106], [16, -106], [16, -116], [34, -116], [34, -126], [KERB_U, -126], [KERB_U, -133], [129, -133], [129, -104], [138, -104], [138, -95], [147, -95],
];
/** All of it below the hill. */
const LOWER: P2[] = [...AROUND, [147, -87], [163, -87], [163, 4], [147, 4], [147, 25], [128, 25]];
/** Everything one can get to, the street outside included. Nobody gets further than this, not even off a roof. On the hill it is the wall of the condo, and the old gate. */
export const BORDER: P2[] = [...AROUND, [163.3, -95], [171, -87], [255, 0.7], [229.5, 34], [214.5, 55.6], [196, 85.5], [149, 66.5], [143.5, 64.3], [128, 57.5]];
export function within(u: number, v: number, line = BORDER) {
  let odd = false, p = line[line.length - 1];
  for (let i = 0; i < line.length; i++) { // asked for every cell of the map, so without taking points apart
    const q = line[i];
    if (q[1] > v !== p[1] > v && u < ((p[0] - q[0]) * (v - q[1])) / (p[1] - q[1]) + q[0]) odd = !odd;
    p = q;
  }
  return odd;
}
/** The closest point of the border, and how far away it is. */
export function toBorder(u: number, v: number, line = BORDER): { at: P2; far: number } {
  let at: P2 = line[0], far = Infinity;
  line.forEach(([a, b], i) => {
    const [c, d] = line[(i + 1) % line.length], t = clamp(((u - a) * (c - a) + (v - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2), 0, 1), p: P2 = [a + (c - a) * t, b + (d - b) * t], l = Math.hypot(u - p[0], v - p[1]);
    if (l < far) { far = l; at = p; }
  });
  return { at, far };
}

// ---------- the ground

/** Ramps from the car park up to the terrace: they climb along u. */
export const RAMPS: Rect[] = [{ u0: 103, u1: 119, v0: -109.6, v1: -104.1 }, { u0: 88, u1: 106.5, v0: 41.5, v1: 47 }];
/** Stairs up the wall, one for each yard between the buildings, never in the same place: their middle, and half their width. */
export const STAIRS: { v: number; half: number; u0: number }[] = [{ v: -75.6, half: 1.15, u0: 100.9 }, { v: -48.6, half: 1.3, u0: 101 }, { v: -12.2, half: 1.15, u0: 100.9 }, { v: 13.4, half: 1.25, u0: 101.1 }];
/** The car park falls a little towards the west. */
const carPark = (u: number, v: number) => GATE.site.toWorld(u, 0, v)[0] * 0.005 - 0.36;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/**
 * The hill behind the terrace, as measured on a scan: its height where these lines cross, and straight from one to the next. From the terrace
 * it climbs to a level place with three buildings (u 184 to 223), which is cut into it, and on to the corner in the south.
 */
const HILL_U = [125, 134, 143, 152, 158, 164, 170, 177, 184, 190, 200, 210, 223, 226.5, 240, 256];
const HILL: [v: number, ...heights: number[]][] = [
  [-100, 2.1, 2.1, 2.1, 2.1, 2.1, 3.2, 4.3, 4.8, 5.2, 5.6, 6.2, 7, 7.8, 8, 7.2, 10],
  [-88, 2.1, 2.1, 2.1, 2.1, 2.1, 2.5, 4.5, 5.1, 5.6, 6, 6.7, 7.4, 8, 8.4, 8, 11],
  [-80, 2.1, 2.1, 2.1, 2.1, 2.1, 2.2, 3.9, 5.6, 6.1, 6.3, 6.8, 7.6, 8.5, 9, 10, 12],
  [-74, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 4.4, 6, 6.8, 7, 7.3, 8, 9, 10, 11, 13],
  [-68, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 3.7, 6.1, 7, 7.3, 7.8, 8, 9.5, 10.5, 12, 14],
  [-62, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 3.5, 6.2, 7.3, 7.7, 8, 8.2, 10, 11, 12, 14],
  [-54, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 3.9, 6.9, 7.8, 8, 8, 8.2, 10, 11, 13, 15],
  [-44, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 4.4, 7.3, 8, 8, 8, 8, 9.5, 11, 13, 15],
  [-22, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 4.6, 7.5, 8, 8, 8, 8, 8, 9.2, 12, 14],
  [-8, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 4.7, 7.7, 8, 8, 8, 8, 8, 10.6, 11.8, 14],
  [4, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 5.1, 7.9, 8, 8, 8, 8, 8, 11.2, 13, 15.8],
  [8.5, 2.1, 2.1, 2.1, 2.1, 2.3, 2.8, 5.6, 8.1, 8.2, 8, 8, 8, 8.2, 11.8, 14.2, 17],
  [12, 2.1, 2.1, 2.1, 2.1, 2.4, 3.6, 6.2, 8.6, 9, 10.6, 11, 11.1, 11.6, 12.4, 14.6, 17.6],
  [16, 2.1, 2.1, 2.1, 2.1, 2.8, 4.3, 7, 9.3, 9.7, 12.1, 12.5, 12.9, 13.4, 13.8, 14.7, 18],
  [20, 2.1, 2.1, 2.1, 2.1, 3.9, 5.3, 7.9, 10, 10.6, 12.6, 13.2, 13.5, 13.9, 14.2, 15, 19],
  [25, 2.1, 2.1, 2.1, 2.1, 4.5, 6.6, 9.1, 10.8, 11.3, 13.1, 13.7, 14.1, 14.5, 14.7, 15.2, 20],
  [30, 2.1, 2.1, 2.1, 3, 5.4, 8, 10.2, 11.6, 12.1, 13.5, 14.1, 14.6, 15.1, 15.2, 16, 21],
  [38, 2.1, 2.1, 2.6, 5, 7.6, 10.1, 11.4, 12.6, 13.3, 14.2, 14.7, 15.4, 17, 17.8, 19.5, 25],
  [46, 2.1, 2.6, 4.4, 7.7, 10, 11.3, 12.4, 13.5, 14.2, 15.2, 17.5, 19.4, 21.6, 22.4, 24.5, 29],
  [54, 4.6, 6.8, 8.8, 10.8, 11.7, 12.6, 13.6, 15.4, 16.8, 18.6, 20.8, 22.4, 24.8, 25.6, 28, 31],
  [60, 8.8, 10, 11.2, 12.1, 12.5, 14.6, 17, 18.6, 19.7, 20.9, 22.4, 24.2, 26.4, 27.2, 29, 32.5],
  [66, 10.4, 11.2, 11.8, 12.1, 15, 17.6, 19.2, 20.3, 21.3, 22.6, 23.9, 25.8, 28.6, 29.4, 31, 33.5],
  [74, 10.7, 11.1, 12, 16, 19, 20, 21.3, 22.6, 23.8, 25, 26.6, 28.8, 30.2, 31, 32.6, 34.5],
  [88, 15, 17, 19.5, 21.8, 23, 24, 25.3, 26.6, 28.1, 29.5, 31.3, 32.8, 34.6, 35, 36.5, 40],
];
/** The highest ground there is. */
export const SUMMIT = 32;
function hillAt(u: number, v: number) {
  let i = 1, j = 1;
  while (i < HILL_U.length - 1 && HILL_U[i] < u) i++;
  while (j < HILL.length - 1 && HILL[j][0] < v) j++;
  const [p, q] = [HILL[j - 1], HILL[j]], s = clamp((u - HILL_U[i - 1]) / (HILL_U[i] - HILL_U[i - 1]), 0, 1), t = clamp((v - p[0]) / (q[0] - p[0]), 0, 1);
  return lerp(lerp(p[i], p[i + 1], s), lerp(q[i], q[i + 1], s), t);
}

function level(u: number, v: number) {
  for (const r of RAMPS) if (v > r.v0 && v < r.v1 && u > r.u0 && u < r.u1) return lerp(carPark(r.u0, v), TERRACE, (u - r.u0) / (r.u1 - r.u0));
  if (u > WALL_U) return within(u, v, LOWER) ? TERRACE : hillAt(u, v);
  return lerp(WEST, carPark(u, v), clamp(u - KERB_U + 1, 0, 1));
}
/** Height of the ground away from the entrance. Beyond the border the hill goes on in the east, and the land falls away in the north-west. */
export const landAt: Heights = (u, v) => {
  if (within(u, v)) return level(u, v);
  const { at, far } = toBorder(u, v), k = Math.min(1, 0.4 / Math.max(far, 0.01)), base = level(at[0] + (at[0] - u) * k, at[1] + (at[1] - v) * k);
  const up = Math.max(smooth(100, 135, u), smooth(25, 60, v) * 0.6), down = Math.max(smooth(8, -14, u), smooth(-98, -122, v) * smooth(74, 48, u)) * (1 - smooth(-20, 12, v));
  const waves = (Math.sin(u * 0.23 + v * 0.11) + Math.sin(v * 0.31 - u * 0.07)) * 0.5 * Math.min(1, far / 14), low = base + (0.36 * up - 0.24 * down) * Math.min(far, 17) + waves * Math.max(up, down);
  const hill = v < -20 ? smooth(138, 166, u) : smooth(92, 112, u), street = smooth(152, 145, u) * smooth(56, 62, v); // the street outside the old gate is level
  return hill ? lerp(low, hillAt(u, v) + (0.22 * Math.min(far, 17) + waves) * (1 - street), hill) : low;
};

/** Numbers from `from` to `to` with these among them, no further apart than `fine`, or `coarse` outside of a and b. */
function lines(from: number, to: number, a: number, b: number, breaks: number[], fine: number, coarse: number) {
  const fixed = [...new Set([from, to, a, b, ...breaks])].filter((x) => x >= from && x <= to).sort((p, q) => p - q);
  return fixed.flatMap((x, i) => {
    const y = fixed[i + 1];
    if (y === undefined) return [x];
    const n = Math.ceil((y - x) / (x >= a && y <= b ? fine : coarse) - 1e-9);
    return Array.from({ length: n }, (_, k) => x + ((y - x) * k) / n);
  });
}
const plots = [...GATE.rects, ...GATE.court], [B0, B1, B2, B3] = [0, 1].flatMap((k) => { const l = BORDER.map((p) => p[k]); return [Math.floor(Math.min(...l)), Math.ceil(Math.max(...l))]; });
/** How far the ground goes on beyond the border. */
const OUT = 46, SEEN = 62;
const US = lines(B0 - OUT, B1 + OUT, B0 - 2, B1 + 2, [...HILL_U, ...plots.flatMap((r) => [r.u0, r.u1]), ...RAMPS.flatMap((r) => [r.u0, r.u1]), WALL_U, KERB_U, KERB_U - 1], 2.5, 8);
const VS = lines(B2 - OUT, B3 + OUT, B2 - 2, B3 + 2, [...HILL.map(([v]) => v), ...plots.flatMap((r) => [r.v0, r.v1]), ...RAMPS.flatMap((r) => [r.v0, r.v1])], 2.5, 8);
/** Is a point in a building, or less than this far from one? */
export const inHouse = (u: number, v: number, room: number) => SITES.some((s) => { const [a, b] = local(s, u, v); return Math.abs(a) < SHELL.hw + room && Math.abs(b) < SHELL.hl + room; });
function local(s: Site, u: number, v: number) { const [x, , z] = GATE.site.toWorld(u, 0, v); return s.toLocal(x, z); }
export type Field = Rect & { hidden: boolean };
/** The pieces of ground. Where one is steeper than a ramp its corners take their height from its own side. `hidden`: under a building. */
export const FIELDS: Field[] = US.slice(1).flatMap((u1, i) => VS.slice(1).map((v1, j) => ({ u0: US[i], u1, v0: VS[j], v1 })))
  .filter((r) => { const u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2; return !covers(u, v) && (within(u, v) || toBorder(u, v).far < SEEN); }).map((r) => ({ ...r, hidden: [[r.u0, r.v0], [r.u1, r.v0], [r.u0, r.v1], [r.u1, r.v1]].every(([u, v]) => inHouse(u, v, -2.4)) }));
export const fieldCorners = ({ u0, u1, v0, v1 }: Rect) => {
  const m = (u0 + u1) / 2, n = (v0 + v1) / 2, at = (u: number, v: number): Triple => [u, landAt(u + (m - u) * 0.002, v + (n - v) * 0.002), v];
  return [at(u0, v0), at(u1, v0), at(u0, v1), at(u1, v1)];
};

// ---------- the walls of stones, with a white kerb on top

/** A wall that holds the terrace: its foot and its top at both ends. */
export interface Retaining { a: P2; b: P2; w: number; low: [number, number]; top: [number, number] }
export const LIP = 0.16; // the kerb stands out over the terrace by this much
export const RETAINING: Retaining[] = (() => {
  const gaps = [...RAMPS.map((r): P2 => [r.v0 - 0.25, r.v1 + 0.25]), ...STAIRS.map((s): P2 => [s.v - s.half - 0.1, s.v + s.half + 0.1])].sort((p, q) => p[0] - q[0]), out: Retaining[] = [];
  let from = -133;
  for (const [a, b] of [...gaps, [47, 47]]) { if (a - from > 0.3) out.push({ a: [WALL_U, from], b: [WALL_U, a], w: 0.5, low: [carPark(WALL_U, from), carPark(WALL_U, a)], top: [TERRACE + LIP, TERRACE + LIP] }); from = b; }
  const [r, s] = RAMPS, foot = carPark(WALL_U, r.v0), slope = (u: number, q: Rect) => lerp(carPark(q.u0, q.v0), TERRACE, (u - q.u0) / (q.u1 - q.u0));
  for (const v of [r.v0 - 0.25, r.v1 + 0.25]) out.push({ a: [WALL_U - 0.25, v], b: [r.u1, v], w: 0.5, low: [foot, TERRACE], top: [TERRACE + LIP + 0.02, TERRACE + LIP + 0.02] });
  out.push({ a: [s.u0, s.v0 - 0.2], b: [WALL_U + 0.25, s.v0 - 0.2], w: 0.4, low: [carPark(s.u0, s.v0), carPark(WALL_U, s.v0)], top: [slope(s.u0, s) + LIP, slope(WALL_U, s) + LIP] });
  return out;
})();

// ---------- what closes the map

export const stretch = (kind: Bar['kind'], w: number, h: number, ...pts: P2[]): Bar[] => pts.slice(1).flatMap((b, i) => {
  const a = pts[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9));
  return Array.from({ length: n }, (_, k): Bar => ({ kind, a: [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)], b: [lerp(a[0], b[0], (k + 1) / n), lerp(a[1], b[1], (k + 1) / n)], w, h }));
});
/** Walls, hedges and kerbs. They stand a little inside the border. */
export const LAND_BARS: Bar[] = [
  ...stretch('wall', 0.2, 2.3, [-5.5, -83.4], [-5.5, -105.8]), ...stretch('old', 0.22, 2.5, [-5.5, -105.8], [15.8, -105.8], [15.8, -115.8], [33.8, -115.8]), ...stretch('brick', 0.2, 2.6, [33.8, -115.8], [33.8, -125.8], [57.2, -125.8], [57.2, -132.8]),
  ...stretch('old', 0.24, 2.6, [57.2, -132.8], [80, -132.8]), ...stretch('brick', 0.2, 2.9, [80, -132.8], [104.2, -132.8]), ...stretch('old', 0.24, 2.3, [104.8, -132.8], [128.8, -132.8]), ...stretch('hedge', 1, 2.8, [128.6, -132.3], [128.6, -104.4]),
  ...stretch('brick', 0.2, 2.4, [128.8, -103.8], [137.8, -103.8], [137.8, -94.8]),
  // The wall of the condo up the hill, all the way round to the old gate and on to the terrace.
  ...stretch('old', 0.22, 2.5, [137.8, -94.8], [163.1, -94.8], [170.8, -86.9], [254.7, 0.7], [229.3, 33.9], [214.3, 55.4], [195.9, 85.2], [149.1, 66.3]), ...stretch('old', 0.22, 2.5, [143.5, 64], [128.2, 57.3], [128.2, 47]),
  ...stretch('old', 0.24, 2.5, [127.8, 46.8], [106.8, 46.8]),
  ...stretch('brick', 0.2, 2.7, [106.4, 47.1], [80.2, 47.1], [80.2, 36.8]), ...stretch('old', 0.24, 2.7, [80.2, 36.8], [57.2, 36.8], [57.2, 29], [53.6, 28.9]),
  ...stretch('kerb', 0.18, 0.13, [KERB_U - 0.9, -125.6], [KERB_U - 0.9, -92.2]), ...stretch('kerb', 0.18, 0.13, [KERB_U - 0.9, -29.8], [KERB_U - 0.9, 28.8]),
];
/** Houses behind them; as those on the street outside. */
export const LAND_HOMES: Home[] = ([
  [58, 69, -135.6, 1, ['vd-', 'wbw'], 'cream', 'tile'], [69.6, 79, -136.4, 1, ['v-', 'ww'], 'green', 'sheet'], [79.6, 91, -135.8, 1, ['---', 'bww', 'w-w'], 'brick', 'flat'], [91.8, 103.6, -136.6, 1, ['vv', 'wbw'], 'white', 'tile'], [105.4, 117, -136, 1, ['v-', 'wb'], 'grey', 'flat'],
  [126, 116.6, 50.4, -1, ['vv', 'bw'], 'beige', 'tile'], [116, 107.4, 50, -1, ['--', 'ww'], 'brick', 'sheet'], [105, 93, 50.2, -1, ['---', 'wbw', '-ww'], 'cream', 'flat'], [92, 81, 50.6, -1, ['--', 'bw'], 'white', 'tile'], [78.6, 68.4, 40.4, -1, ['vd', 'wb'], 'green', 'flat'], [67.8, 57.6, 40, -1, ['---', 'wwb'], 'brick', 'sheet'],
  [35, 45.6, -129.6, 1, ['--', 'wb'], 'brick', 'sheet'], [46.4, 56, -129, 1, ['v-', 'ww'], 'cream', 'flat'],
  [135, 124.6, 75.4, -1, ['vd-'], 'white', 'sheet'], [123.6, 112, 75.6, -1, ['-dv', 'ww-'], 'brick', 'flat'], [111, 122.4, 64.6, 1, ['vd', 'wb'], 'cream', 'tile'], // on the street outside the old gate
] as [number, number, number, 1 | -1, string[], Home['look'], Home['roof']][]).map(([a, b, v, , floors, look, roof]): Home => ({ a: [a, v], b: [b, v], deep: 7, floors, look, roof }));

// ---------- parked cars

export type CarKind = 'car' | 'pickup' | 'van' | 'truck';
/** Half its length and width; the bonnet, the cabin from back to front, and the roof. */
export const CAR_SIZE: Record<CarKind, { l: number; w: number; body: number; cab: [number, number]; top: number }> = {
  car: { l: 2.05, w: 0.86, body: 0.88, cab: [-0.9, 1.5], top: 1.44 }, pickup: { l: 2.45, w: 0.86, body: 0.95, cab: [-1.2, 0.45], top: 1.55 },
  van: { l: 2.4, w: 0.86, body: 1.02, cab: [-1.9, 2.36], top: 1.95 }, truck: { l: 4.7, w: 1.2, body: 1.5, cab: [-2.75, 4.7], top: 2.95 },
};
export const PAINTS = { white: '#e9e7e1', silver: '#a9afb5', grey: '#70767c', black: '#25282d', navy: '#2f4a78', red: '#b3262a', wine: '#5a2233', teal: '#1c7f97', sky: '#8fb0cf', orange: '#c0702a', blue: '#27508f', pale: '#3f7fae' };
/** In the world: x, z, colour, kind, and 1 if it stands across. Read off the scan. */
const PARKED: [number, number, keyof typeof PAINTS, CarKind?, number?][] = [
  [0.2, -74.3, 'grey'], [6.9, -74, 'white', 'car', 1], [17.2, -70.5, 'white'], [17.6, -65.4, 'black'], [3.9, -67.2, 'silver'], [-2, -63.2, 'white'], [-21.8, -63.8, 'white'],
  [-20.3, -53.6, 'navy'], [4.7, -50.2, 'white'], [1.4, -47, 'silver'], [8.2, -47.4, 'black'], [8, -44.6, 'sky'], [2.4, -43, 'white'], [-3.2, -43, 'grey', 'pickup'],
  [21.6, -45.2, 'white'], [22, -41, 'teal'], [8.8, -39.8, 'silver'], [-17.2, -37.9, 'black'], [3.2, -33.8, 'black'], [3.4, -31, 'sky'], [9.8, -31.8, 'grey'],
  [6.4, -28.7, 'silver'], [6.8, -26.2, 'white'], [3.6, -23.4, 'navy'], [11, -24, 'white'], [10.3, -21.4, 'black'], [24, -26, 'white'], [-14.7, -21.6, 'black'],
  [5.1, -18.9, 'wine'], [11.2, -18.7, 'white'], [26.6, -17.6, 'teal'], [7, -12.8, 'black'], [26.6, -11.6, 'grey', 'pickup'], [5.6, -9.7, 'wine'], [8.2, -4.2, 'white'],
  [27.2, -7.4, 'silver'], [13.6, -2.5, 'silver'], [29, 0, 'silver'], [-10.5, 1.5, 'red'], [8.6, 4.4, 'white'], [14.7, 6.6, 'grey'], [8.4, 8.6, 'white'],
  [16.3, 9.2, 'black'], [27.7, 4.9, 'white'], [31, 11.2, 'silver'], [12.5, 17, 'grey'], [-7.6, 19.3, 'white'], [8.4, 21.8, 'white'], [12, 25.2, 'black'],
  [32.6, 28.6, 'white', 'van'], [12.5, 32.3, 'red'], [-5.3, 34.6, 'black'], [-4.7, 37.5, 'sky'], [36.3, 40.1, 'black'], [15.4, 41.2, 'silver'], [20.4, 40.7, 'white'],
  [13.2, 44.6, 'white'], [20.4, 43.4, 'sky'], [14.2, 49.6, 'orange'], [21.9, 50.4, 'white'], [-1.9, 51, 'white'], [15.4, 54.7, 'silver'], [22, 57.6, 'white', 'pickup'],
  [27.9, 57.1, 'white'], [37.8, 48.1, 'silver'], [38.6, 58.8, 'silver'], [23.2, 62.8, 'silver', 'car', 1], [17.6, 62.2, 'black'], [14.9, 67.2, 'white'], [24.4, 67.2, 'black'],
  [18.8, 70.4, 'navy'], [1.6, 66.6, 'silver'], [38.4, 63.8, 'sky', 'car', 1], [40.9, 63.8, 'sky', 'car', 1], [40.4, 70.5, 'silver'], [2.4, 72.6, 'black'], [2.8, 75.8, 'black'],
  [7.6, 78.4, 'navy'], [22.3, 84, 'white', 'car', 1], [30.8, 84, 'black', 'car', 1], [34, 84, 'sky', 'car', 1], [44, 80.6, 'black'], [44.4, 83.8, 'silver'], [-10.3, -69.5, 'blue', 'truck', 1],
  [17.4, 83, 'pale', 'truck', 1],
];
export interface Car { x: number; z: number; turn: number; kind: CarKind; color: string; /** Always the same number from 0 to 1. */ mix: number }
type Four = [P2, P2, P2, P2];
export const footprint = ({ x, z, turn }: Pick<Car, 'x' | 'z' | 'turn'>, l: number, w: number): Four => { const c = Math.cos(turn), s = Math.sin(turn); return ([[-l, -w], [l, -w], [l, w], [-l, w]] as P2[]).map(([a, d]): P2 => [x + a * c + d * s, z - a * s + d * c]) as Four; };
/** Do two shapes with straight sides overlap? */
function overlap(a: P2[], b: P2[]) {
  for (const q of [a, b]) for (let i = 0; i < q.length; i++) {
    const p = q[i], r = q[(i + 1) % q.length], nx = p[1] - r[1], nz = r[0] - p[0], on = (k: P2[]) => k.map((v) => v[0] * nx + v[1] * nz), A = on(a), B = on(b);
    if (Math.max(...A) < Math.min(...B) || Math.max(...B) < Math.min(...A)) return false;
  }
  return true;
}
const toWorld = (u: number, v: number): P2 => { const [x, , z] = GATE.site.toWorld(u, 0, v); return [x, z]; };
const area = ({ u0, u1, v0, v1 }: Rect): P2[] => [toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1)];
/** Where nothing may stand: in front of ramps and stairs, and where the road comes in. */
const CLEAR = [...RAMPS.map((r) => area({ ...r, u0: r.u0 - 5.5, u1: r.u1 + 2 })), ...STAIRS.map(({ v, half, u0 }) => area({ u0: u0 - 2.2, u1: WALL_U + 2, v0: v - half - 0.5, v1: v + half + 0.5 })), area({ u0: 52, u1: 63, v0: -50.5, v1: -42.5 })];
const taken: P2[][] = [];
export const CARS: Car[] = (() => {
  const random = seeded(7);
  return PARKED.flatMap(([x, z, paint, kind = 'car', across = 0]): Car[] => {
    const { l, w } = CAR_SIZE[kind], mix = random(), sway = random(), back = random() < 0.5;
    const car: Car = { x, z, kind, color: PAINTS[paint], mix, turn: across ? (kind === 'truck' ? -Math.PI / 2 - 0.07 : ((back ? 1 : -1) * Math.PI) / 2 - 0.07 + (sway - 0.5) * 0.06) : 0.1 + (sway - 0.5) * 0.1 + (back ? Math.PI : 0) };
    const box = footprint(car, l + 0.12, w + 0.12), [u, v] = GATE.site.toLocal(x, z);
    if ([...taken, ...CLEAR].some((o) => overlap(o, box)) || u > WALL_U - 1 || !within(u, v)) return [];
    taken.push(box);
    return [car];
  });
})();

// ---------- what grows, and what stands about

/** How something is drawn; see src/land.ts. The first four can be walked through. */
export type PlantKind = 'shrub' | 'flowers' | 'agave' | 'ferns' | 'palm' | 'areca' | 'tree' | 'pot' | 'tyre';
export interface Plant extends Post { kind: PlantKind; size: number; mix: number }
/** Ways of concrete from the doors to the car park, 1.2 m wide, and the one along the top of the wall. */
export const PATHS: [P2, P2][] = (() => {
  const out: [P2, P2][] = [[[WALL_U + 1.05, -131], [WALL_U + 1.05, RAMPS[0].v0 - 0.4]], [[WALL_U + 1.05, RAMPS[0].v1 + 0.4], [WALL_U + 1.05, RAMPS[1].v0 - 0.4]]];
  for (const s of SITES.slice(0, UPPER)) {
    const [x, , z] = s.toWorld(0, 0, SHELL.hl + 0.4), [u, v] = GATE.site.toLocal(x, z), east = u > WALL_U, end = east ? WALL_U + 1.05 : KERB_U - 0.9;
    if (covers(u, v) && !east) continue; // those at the entrance stand on ground of its own
    const off = [0, 0.95, -0.95, 1.5, -1.5].find((d) => { for (let k = 0.06; k <= 1; k += 0.02) if (inHouse(lerp(u, end, k), v + d, 0.45) || covers(lerp(u, end, k), v + d)) return false; return true; });
    if (off === undefined) continue;
    out.push([[u, v + off], [end, v + off]]);
  }
  return out;
})();
const beside = (u: number, v: number, far: number) => PATHS.some(([[a, b], [c, d]]) => { const t = clamp(((u - a) * (c - a) + (v - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2), 0, 1); return Math.hypot(u - a - (c - a) * t, v - b - (d - b) * t) < far; });
/** Places on the walls that the horde climbs: nothing solid in front of those. */
export const CLIMBED = HOUSES.flatMap((h) => (h.walls ?? []).map(({ u, v, nu, nv }): P2 => { const [x, , z] = h.toWorld(u + nu, 0, v + nv); return [x, z]; }));
/** Below the lowest thing on a wall, where whoever comes down that way lands. */
export const LANDINGS = SITES.flatMap((s, k) => LEDGES[k].filter((l) => !l.row).map((l): P2 => { const [x, , z] = s.toWorld(l.s * (SHELL.hw + l.d + 0.5), 0, l.v); return [x, z]; }));
/** Is there room for something this wide? */
function vacant(u: number, v: number, r: number, solid: boolean) {
  const [x, z] = toWorld(u, v), box: P2[] = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
  return within(u, v, LOWER) && toBorder(u, v, LOWER).far > r + 0.5 && !inHouse(u, v, 0.3 + r) && !beside(u, v, 0.65 + r) && !(Math.abs(u - WALL_U) < r + 0.4) && ![...taken, ...CLEAR].some((o) => overlap(o, box))
    && !(solid && CLIMBED.some(([a, b]) => Math.hypot(a - x, b - z) < r + 0.55)) && (!covers(u, v) || (u > 14 && v > -41 && v < 9)) && !(solid && LANDINGS.some(([a, b]) => Math.hypot(a - x, b - z) < r + 1.3));
}
export const SOLID: Partial<Record<PlantKind, [r: number, h: number]>> = { palm: [0.14, 3], areca: [0.42, 2.4], tree: [0.15, 2.6], pot: [0.3, 0.55], tyre: [0.45, 0.32] };
export const PLANTS: Plant[] = (() => {
  const random = seeded(101), out: Plant[] = [], put = (kind: PlantKind, u: number, v: number, size: number) => {
    const [r, h] = SOLID[kind] ?? [0.3, 0.6];
    if (!vacant(u, v, r, kind in SOLID) || out.some((p) => Math.hypot(p.at[0] - u, p.at[1] - v) < 0.55 + (r + p.r) * 0.8)) return;
    out.push({ kind, at: [u, v], r, h: h * (kind === 'palm' ? 0.7 + size * 0.5 : 1), size, mix: random() });
  };
  const some = (odds: [PlantKind, number][]) => { let n = random() * odds.reduce((s, [, k]) => s + k, 0); return odds.find(([, k]) => (n -= k) < 0)?.[0] ?? odds[0][0]; };
  // Along the walls of every building. What the people there like differs from one to the next.
  SITES.slice(0, UPPER).forEach((s) => {
    const { hw, hl } = SHELL, taste: [PlantKind, number][] = [['shrub', 3 + random() * 4], ['flowers', random() * 5], ['agave', random() * 4], ['ferns', 1 + random() * 3], ['areca', random() * 2.4], ['pot', random() * 2.6], ['tyre', random() * 1.4], ['palm', random() * 1.6], ['tree', random() * 0.9]], full = 0.35 + random() * 0.5;
    const place = (a: number, b: number) => { if (random() > full) return; const [x, , z] = s.toWorld(a, 0, b), [u, v] = GATE.site.toLocal(x, z); put(some(taste), u, v, 0.7 + random() * 0.6); };
    for (let a = 1.9; a < hw; a += 1 + random() * 0.8) for (const t of [-1, 1]) for (const e of [-1, 1]) place(t * a, e * (hl + 0.75 + random() * 0.7));
    for (let b = -hl; b < hl; b += 1 + random() * 0.9) for (const t of [-1, 1]) place(t * (hw + 0.7 + random() * 0.7), b);
  });
  // Groups in the yards, and along the edge of the terrace.
  for (let n = 0; n < 420; n++) {
    const east = random() < 0.68, u = east ? WALL_U + 2 + random() * 56 : 16 + random() * 40, v = -130 + random() * 172, kind = some([['palm', 4], ['areca', 3], ['tree', 3], ['shrub', 1], ['flowers', 1]]);
    if (inHouse(u, v, 1.6) || out.some((p) => p.kind in SOLID && Math.hypot(p.at[0] - u, p.at[1] - v) < 2.6)) continue; // the horde has to get through
    put(kind, u, v, 0.8 + random() * 0.7);
    for (let k = 0; k < 4; k++) if (random() < 0.7) { const a = random() * 6.283, d = 0.9 + random() * 1.3; put(some([['shrub', 3], ['ferns', 3], ['flowers', 2], ['agave', 2], ['palm', 1]]), u + Math.cos(a) * d, v + Math.sin(a) * d, 0.6 + random() * 0.6); }
  }
  for (let v = -130; v < 40; v += 2.2 + random() * 5) put(some([['palm', 3], ['shrub', 3], ['pot', 2], ['agave', 3], ['flowers', 2], ['tyre', 1]]), WALL_U + 2.05 + random() * 0.4, v, 0.7 + random() * 0.5);
  return out;
})();

/** The large trees between the parked cars, each in the gap that is closest to where it stood on the scan: x, z and the size of its crown. */
const SHADE: Triple[] = [
  [0.3, -71.6, 1.7], [9.6, -72.5, 1.5], [1.2, -64.8, 1.9], [-21.3, -68.5, 1.6], [2.5, -58.5, 1.5], [4.9, -46, 2.5], [5.2, -38.3, 1.7], [19, -50.3, 1.4], [21.8, -38.4, 1.3], [23, -32.7, 1.5], [-16.9, -42.2, 1.2],
  [-18, -49.7, 1.2], [-14.3, -26.8, 1.2], [6.4, -32.4, 1.5], [7.4, -23.6, 2.5], [24.2, -23.3, 2.3], [-13, -17.6, 1.2], [8, -16.2, 1.4], [9.8, -9.5, 1.6], [26, -14.4, 1.4], [27.8, -4, 1.8], [9.7, -1.2, 1.8],
  [12.3, 11.6, 3.2], [31.3, 13.9, 1.5], [12.5, 19.6, 2.5], [-6, 22, 1.2], [32, 21, 1.4], [13, 28.6, 3.1], [34.4, 32, 1.4], [15, 37.6, 1.6], [17, 43.2, 2.4], [17.6, 51.6, 2.6], [-0.7, 54, 1.6],
  [37.7, 54.4, 1.5], [18.2, 58.8, 1.4], [19.2, 66, 3.1], [3.4, 69.6, 1.3], [20.5, 75.5, 3], [5, 84, 3.2], [2.8, 81, 2.6], [9.6, 85.6, 2.8],
];
export interface Shade extends Post { crown: number; mix: number }
export const SHADES: Shade[] = (() => {
  const random = seeded(31), held: P2[][] = [], yards = ([[124.6, -67.6, 2.7], [142.4, -58, 2.4], [107.8, -44.6, 2.2], [124.4, -5.6, 2.8], [142, 3.2, 2.3], [107.6, 16.2, 2.5], [124.2, 26.6, 2.6], [124.8, -97.4, 2.4], [107, -76.4, 2]] as Triple[]).map(([u, v, r]): Triple => [...toWorld(u, v), r]);
  return [...SHADE, ...yards].flatMap(([x0, z0, crown]): Shade[] => {
    for (let d = 0; d < 4; d += 0.3) for (let a = 0; a < 16; a++) {
      const x = x0 + Math.cos((a * Math.PI) / 8) * d, z = z0 + Math.sin((a * Math.PI) / 8) * d, r = 0.4, box: P2[] = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], [u, v] = GATE.site.toLocal(x, z);
      if ([...taken, ...CLEAR, ...held].some((o) => overlap(o, box)) || !within(u, v, LOWER) || toBorder(u, v, LOWER).far < 1 || Math.abs(u - WALL_U) < 1 || inHouse(u, v, 1.2)) continue;
      held.push(box);
      return [{ at: [u, v], r: 0.1 + crown * 0.045, h: 2.5 + crown * 0.45, crown, mix: random() }];
    }
    return [];
  });
})();

/** Poles with the cables of the whole condo between them. `lamp`: it has a street lamp, on the side away from the wall. */
export interface Pole extends Post { boxes: boolean; pipe: boolean }
export const LAND_POLES: Pole[] = ([
  [105.3, -128.4], [105.3, -100.6], [105.3, -70.2, 1], [105.3, -44.2, 0, 1], [105.3, -17.8, 1, 1], [105.3, 8.6], [105.3, 38.6, 1], // on top of the wall
  [123.6, -78.2, 0, 1], [123.2, -46.6, 1, 0], [123.4, -14.8, 0, 1], [123.2, 15.4, 1, 1], [142.6, -66.8, 0, 1], [142.4, -35.4], [142.6, -4.4, 1], [121.6, -106.9], // in the yards
  [56.2, -120.4], [56.2, -99.4, 1], [56.4, -34.6, 0, 1], [56.4, -8.4, 1], [56.4, 21.8], // west of the car park
] as [number, number, number?, number?][]).map(([u, v, boxes = 0, pipe = 0]) => ({ at: [u, v], r: 0.15, h: 8.4, boxes: !!boxes, pipe: !!pipe }));
/** Which of them are joined by cables. */
export const CABLES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [2, 7], [3, 8], [4, 9], [5, 10], [7, 11], [8, 12], [9, 13], [1, 14], [15, 16], [17, 18], [18, 19], [0, 15], [3, 17]];
/** A very tall trunk that lost its crown long ago, by the first yard, and low benches of concrete. */
export const STUMP: Post = { at: [107.2, -80.6], r: 0.17, h: 11.5 };
export const BENCHES: { at: P2; turn: number; long: number }[] = [{ at: [113.6, -46.4], turn: 0.06, long: 2.6 }, { at: [131.4, -36.8], turn: 1.6, long: 2.2 }, { at: [115.8, -14.2], turn: -0.05, long: 3 }, { at: [112.4, 17.4], turn: 1.5, long: 2.4 }, { at: [48.4, -5.6], turn: 0.1, long: 2.6 }, { at: [30, -14.2], turn: 1.4, long: 2.2 }, { at: [190.4, -22.6], turn: 0.05, long: 2.8 }, { at: [196.8, -25.4], turn: 1.5, long: 2.2 }];

// ---------- what is solid

/** Puts shapes together as triangles in the world. Everything with a `top` also goes into `tops`: ground to walk on with something below it. */
export function builder(g: Heights, tops: number[]) {
  const { site } = GATE;
  const quad = (out: number[], a: Triple, b: Triple, c: Triple, d: Triple) => { for (const [u, y, v] of [a, b, c, a, c, d]) out.push(...site.toWorld(u, y, v)); };
  /** Upright sides and a top. */
  const prism = (out: number[], base: readonly P2[], lows: readonly number[], ys: readonly number[], top = false) => {
    base.forEach((p, i) => { const j = (i + 1) % base.length, q = base[j]; quad(out, [p[0], lows[i], p[1]], [q[0], lows[j], q[1]], [q[0], ys[j], q[1]], [p[0], ys[i], p[1]]); });
    for (let i = 1; i < base.length - 1; i++) for (const list of top ? [out, tops] : [out]) for (const k of [0, i, i + 1]) list.push(...site.toWorld(base[k][0], ys[k], base[k][1]));
  };
  const post = (out: number[], [u, v]: P2, r: number, h: number, n = 6, top = false) => { const y = g(u, v), ring = Array.from({ length: n }, (_, i): P2 => [u + Math.cos((i / n) * 6.2832) * r, v + Math.sin((i / n) * 6.2832) * r]); prism(out, ring, ring.map(() => y - 0.4), ring.map(() => y + h), top); };
  const local4 = (f: Four) => f.map(([x, z]) => site.toLocal(x, z));
  const car = (out: number[], c: Car) => {
    const { l, w, body, cab: [c0, c1], top } = CAR_SIZE[c.kind], [u, v] = site.toLocal(c.x, c.z), y = g(u, v), base = local4(footprint(c, l, w)), mid = (c0 + c1) / 2, cos = Math.cos(c.turn), sin = Math.sin(c.turn);
    prism(out, base, Array(4).fill(y), Array(4).fill(y + body), true);
    prism(out, local4(footprint({ ...c, x: c.x + mid * cos, z: c.z - mid * sin }, (c1 - c0) / 2 - (top < 1.9 ? 0.25 : 0), w - 0.14)), Array(4).fill(y + body), Array(4).fill(y + top), true);
  };
  const plant = (out: number[], p: Plant) => { if (p.kind in SOLID) post(out, p.at, p.r, p.h, p.r > 0.2 ? 6 : 5, p.h < 1); };
  return { quad, prism, post, car, plant };
}

/** Triangles in the world. `walls`: only in the way of people and bullets, as the horde jumps down there; `tops`: see builder(). */
export function landTriangles(g: Heights): { ground: Float32Array; things: Float32Array; walls: Float32Array; tops: Float32Array } {
  const ground: number[] = [], things: number[] = [], walls: number[] = [], tops: number[] = [], { quad, prism, post, car, plant } = builder(g, tops);
  for (const f of FIELDS) { const [a, b, c, d] = fieldCorners(f); quad(ground, a, c, d, b); }

  for (const { a, b, w, low, top } of RETAINING) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P2 = [(-(b[1] - a[1]) / l) * (w / 2), ((b[0] - a[0]) / l) * (w / 2)];
    prism(walls, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], [low[0] - 0.4, low[1] - 0.4, low[1] - 0.4, low[0] - 0.4], [top[0], top[1], top[1], top[0]]);
  }
  for (const { v, half, u0 } of STAIRS) { // under the feet the steps are a slope
    const y = carPark(u0, v), e = WALL_U, base: P2[] = [[u0, v - half], [e, v - half], [e, v + half], [u0, v + half]]; // up to where the terrace begins: any further, and its edge stands out of the slope
    prism(things, base, Array(4).fill(y - 0.4), [y, TERRACE, TERRACE, y], true);
    for (const s of [-1, 1]) quad(walls, [u0, y, v + s * (half - 0.08)], [e, TERRACE, v + s * (half - 0.08)], [e, TERRACE + 0.95, v + s * (half - 0.08)], [u0, y + 0.95, v + s * (half - 0.08)]);
  }
  for (const c of CARS) car(things, c);
  for (const p of PLANTS) plant(things, p);
  for (const { at, r, h } of [...SHADES, ...LAND_POLES, STUMP]) post(things, at, r, h);
  for (const { at: [u, v], turn, long } of BENCHES) { const y = g(u, v), c = Math.cos(turn), s = Math.sin(turn), at = (a: number, d: number): P2 => [u + a * c - d * s, v + a * s + d * c]; prism(things, [at(-long / 2, -0.25), at(long / 2, -0.25), at(long / 2, 0.25), at(-long / 2, 0.25)], Array(4).fill(y - 0.2), Array(4).fill(y + 0.45), true); }
  return { ground: new Float32Array(ground), things: new Float32Array(things), walls: new Float32Array(walls), tops: new Float32Array(tops) };
}
