import { GATE, LOTS, YARD, floorUnder, type Rect } from './building.ts';
import { BIKES, CASUARINAS, COURT, GENERATOR, COURT_BARS, GOAL, GOALS, MIDDLE, NET_POSTS, ROAD_POLES } from './court.ts';
import { seeded, type Triple } from './util.ts';

// The entrance of the condo, rebuilt from photos: gate, porter's lodge, the wall with palms along the paved road, and the
// playground. In the scan it was a lump of molten trees. Only what is solid is here; src/entrance.ts draws it from the
// same numbers. It is cut out of the scan like the lots of the buildings (GATE in src/sim/building.ts).
//
// Axes: u to the right of someone who drives in, y up, v from the gate towards the street outside. Metres.

export type P2 = readonly [u: number, v: number];

// ---------- the ground: a height for every metre, level on the road, and joined to the scan at the edge

const RECTS = [...GATE.rects, ...YARD.rects];
const U0 = Math.min(...RECTS.map((r) => r.u0)), V0 = Math.min(...RECTS.map((r) => r.v0));
const NU = Math.max(...RECTS.map((r) => r.u1)) - U0 + 1, NV = Math.max(...RECTS.map((r) => r.v1)) - V0 + 1;
const covers = (u: number, v: number) => RECTS.some((r) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1);

/**
 * Where a corner of the squares really is: one that would be on the lot of a building moves to its edge, so that the two meet.
 * `level` is the height of that lot. Null well inside a lot.
 */
function place(u: number, v: number): { at: P2; level?: number } | null {
  const [x, , z] = GATE.site.toWorld(u, 0, v), inside = (a: number, b: number, r: Rect) => a > r.u0 - 0.01 && a < r.u1 + 0.01 && b > r.v0 - 0.01 && b < r.v1 + 0.01;
  for (const { site, rects } of LOTS) {
    const [a, b] = site.toLocal(x, z);
    for (const r of rects) {
      if (!inside(a, b, r)) continue;
      const side = (p: number, lo: number, hi: number) => (p - lo < 1.2 ? lo : hi - p < 1.2 ? hi : null), s = side(a, r.u0, r.u1), t = side(b, r.v0, r.v1);
      if (s === null && t === null) return null;
      const p = s ?? a, q = t ?? b, [wx, , wz] = site.toWorld(p, 0, q);
      return { at: GATE.site.toLocal(wx, wz), level: site.y - (rects.some((o) => o !== r && inside(p, q, o)) ? 0.03 : 0) };
    }
  }
  return { at: [u, v] };
}
const NODES = Array.from({ length: NU * NV }, (_, i) => { const u = U0 + (i % NU), v = V0 + Math.floor(i / NU); return covers(u, v) ? place(u, v) : null; });
const nodeAt = (u: number, v: number) => NODES[(v - V0) * NU + u - U0];
const END = 97.2; // the map ends here
/** The squares of ground, by the corner with the lowest u and v. */
export const SQUARES: P2[] = Array.from({ length: NU * NV }, (_, i): P2 => [U0 + (i % NU), V0 + Math.floor(i / NU)]).filter(([u, v]) => {
  if (!covers(u + 0.5, v + 0.5) || GATE.site.toWorld(u + 0.5, 0, v + 0.5)[2] > END) return false;
  const c = [nodeAt(u, v), nodeAt(u + 1, v), nodeAt(u + 1, v + 1), nodeAt(u, v + 1)].map((n) => n?.at);
  let area = 0;
  for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; if (!p || !q) return false; area += p[0] * q[1] - q[0] * p[1]; }
  return area > 0.02;
});
/** The corners of a square: first those with the lower v. */
export const cornersOf = (g: Heights, u: number, v: number) => [[u, v], [u + 1, v], [u, v + 1], [u + 1, v + 1]].map(([a, b]): Triple => { const [x, z] = nodeAt(a, b)!.at; return [x, g(a, b), z]; });

/** Something that changes along u, in straight pieces. */
const along = (points: readonly P2[]) => (u: number) => {
  let k = 1;
  while (k < points.length - 1 && points[k][0] < u) k++;
  const [a, b] = [points[k - 1], points[k]];
  return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
};
const ROAD = -0.49;
/** Height of the road: it climbs a little to the gate and the street. */
const roadAt = (v: number) => (v < -8 ? ROAD : v < 0 ? ROAD + ((v + 8) / 8) * 0.31 : -0.18 + Math.min(v, 12) * 0.01);
/** The street outside runs along u, then uphill along the wall of the condo. Its two sides, as v. */
const WALL_LINE: P2[] = [[12.4, 13.5], [24, 17.8], [38, 23.4], [53.6, 28.9]], FRONT: P2[] = [[-31, 22.5], [8, 22.5], [24, 27.2], [38, 32.6], [54, 38]];
const nearSide = along([[12, 11], ...WALL_LINE]), farSide = along(FRONT), streetAt = along([[-31, -0.7], [-12, -0.25], [0, -0.05], [14, 0.15], [24, 0.7], [38, 1.25], [54, 1.7]]);
const onStreet = (u: number, v: number) => v >= nearSide(u) && v <= farSide(u) + 1;
const aroundCourt = (u: number, v: number) => u > COURT.u0 - 1.3 && u < COURT.u1 + 1.3 && v > COURT.v0 - 1.3 && v < COURT.v1 + 1.3;
const levelled = (u: number, v: number) => aroundCourt(u, v) || (u <= 4 && ((u >= -6 && v > -50 && v <= 10) || (u >= -10 && v >= -7 && v <= 10)));

export type Heights = (u: number, v: number) => number;
/** @param scan what clearLots() left */
export function measureGround(scan: Float32Array): Heights {
  const y = new Float32Array(NU * NV), fixed = new Uint8Array(NU * NV).fill(1), atGate = floorUnder(GATE, scan), inYard = floorUnder(YARD.lot, scan), lowest = (u: number, v: number) => Math.min(atGate(u, v), inYard(u - YARD.at[0], v - YARD.at[1])), rim = new Set<number>();
  for (let i = 0; i < y.length; i++) {
    const u = U0 + (i % NU), v = V0 + Math.floor(i / NU);
    if (!covers(u, v)) continue;
    fixed[i] = 0;
    y[i] = onStreet(u, v) ? streetAt(u) : aroundCourt(u, v) ? COURT.ground : roadAt(v);
    const level = NODES[i]?.level;
    if (level !== undefined) { y[i] = level; fixed[i] = 1; continue; }
    let low = Infinity, edge = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!covers(u + a * 0.03, v + b * 0.03)) { edge = true; low = Math.min(low, lowest(u + a * 0.03, v + b * 0.03)); }
    if (edge && low < (u > 19 && v > 15 ? 2.4 : 0.7)) { y[i] = low; fixed[i] = 1; rim.add(i); } else if (levelled(u, v) || onStreet(u, v)) fixed[i] = 1;
  }
  // The foot of a wall or tree that was cut through is no ground.
  for (const i of rim) for (const o of [1, -1, NU, -NU]) if (rim.has(i + o)) y[i] = Math.min(y[i], y[i + o] + 0.35);
  // All the rest as smooth as a cloth held at those points.
  for (let n = 0; n < 250; n++) for (let i = NU; i < y.length - NU; i++) {
    if (fixed[i]) continue;
    let sum = 0, k = 0;
    for (const o of [1, -1, NU, -NU]) if (covers(U0 + ((i + o) % NU), V0 + Math.floor((i + o) / NU))) { sum += y[i + o]; k++; }
    if (k) y[i] += (sum / k - y[i]) * 1.6;
  }
  return (u, v) => {
    const a = Math.min(NU - 1.001, Math.max(0, u - U0)), b = Math.min(NV - 1.001, Math.max(0, v - V0)), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, c = j * NU + i;
    return (y[c] * (1 - s) + y[c + 1] * s) * (1 - t) + (y[c + NU] * (1 - s) + y[c + NU + 1] * s) * t;
  };
}

// ---------- what stands on it

export type BarKind = 'wall' | 'old' | 'brick' | 'sheet' | 'sign' | 'kerb' | 'border' | 'hedge' | 'door' | 'step' | 'low' | 'stone';
/** Something long and straight: a wall, a kerb. `h` is how high it is over the ground at each end. */
export interface Bar { kind: BarKind; a: P2; b: P2; w: number; h: number }
/** Half the width of the gate: wide enough for the Bull. */
export const GATE_HALF = 3.2;
export const SIGN = { u0: -10, u1: -GATE_HALF, v: 0, w: 0.24, h: 2.3 };
/** The way in from the street widens between its kerbs. */
export const DRIVE: [left: P2[], right: P2[]] = [[[-3.4, 0.3], [-4.3, 3], [-7.6, 9.5]], [[3.6, 0.6], [3.9, 3], [4.7, 9.5]]];

const line = (kind: BarKind, w: number, h: number, ...pts: P2[]): Bar[] => pts.slice(1).map((b, i) => ({ kind, a: pts[i], b, w, h }));
export const BARS: Bar[] = [
  ...line('wall', 0.2, 2.3, [-5.5, -83.4], [-5.5, -72], [-5.5, -61], [-5.5, -50], [-5.5, -39], [-5.5, -28], [-5.5, -17], [-5.5, -7.4], [-10, -7.4], [-10, 0]),
  { kind: 'sign', a: [SIGN.u0, 0], b: [SIGN.u1, 0], w: SIGN.w, h: SIGN.h },
  ...line('kerb', 0.16, 0.14, [-4, -48], [-4, -36], [-4, -24], [-4, -12], [-4, -1]),
  ...line('kerb', 0.16, 0.14, [4, -42], [4, -30], [4, -18], [4, -8], [4, -3.2]),
  ...line('border', 0.34, 0.34, ...DRIVE[0]), ...line('border', 0.34, 0.4, ...DRIVE[1]),
  ...line('border', 0.3, 0.42, [-9.6, 5.4], [-6.6, 2.6], [-5.2, 0.5]), ...line('border', 0.2, 0.18, [6.1, 0.9], [6.3, 9.5]),
  ...line('hedge', 1.1, 3, [8.95, -0.7], [8.95, 6], [8.95, 12.4]), ...line('hedge', 1, 2.7, [-10.6, 0.2], [-10.6, 9]),
  // Outside: a gate of sheet metal beside the hedge, the old wall along the street, and what closes the street at both ends.
  { kind: 'sheet', a: [9.5, 12.7], b: [WALL_LINE[0][0] - 0.1, WALL_LINE[0][1]], w: 0.08, h: 2.2 }, ...line('old', 0.24, 2.4, ...WALL_LINE),
  { kind: 'brick', a: [53.6, 28.9], b: [53.6, 38], w: 0.2, h: 3 }, { kind: 'brick', a: [-30.8, 11.8], b: [-30.8, 22.6], w: 0.2, h: 2.6 },
  ...line('step', 1.1, 0.14, [5, 10.6], [8.2, 11.2]), ...line('step', 0.95, 0.12, [8.6, 14.9], [10.6, 15.5]), ...line('step', 0.95, 0.12, [-9.9, 13.2], [-7.6, 13.4]),
  { kind: 'door', a: [7, -0.2], b: [8.4, -0.2], w: 0.08, h: 2.35 },
  ...COURT_BARS,
];

/** The low walls that stand high enough to be in the way, in the world. */
export const FENCES = BARS.filter((b) => b.kind === 'low' && b.h > 0.6).map(({ a, b, h }) => { const [x, , z] = GATE.site.toWorld(a[0], 0, a[1]), [p, , q] = GATE.site.toWorld(b[0], 0, b[1]); return [x, z, p, q, h] as const; });

export interface Block { u0: number; u1: number; v0: number; v1: number; h: number }
/** The porter's lodge with its roof, and the house at the end of the playground. */
export const LODGE: Block = { u0: 3.4, u1: 7, v0: -3, v1: 0.3, h: 2.6 }, LODGE_ROOF = { over: 0.22, front: 0.5, h: 0.45 };
/**
 * The houses along the street. Seen from the street, `a` is their left end; they reach `deep` metres back.
 * A letter for every opening, storey by storey: d door, s shutter, w window, v window with bars, b balcony, - nothing.
 */
export interface Home { a: P2; b: P2; deep: number; floors: string[]; look: 'beige' | 'brick' | 'cream' | 'green' | 'grey' | 'white'; roof: 'sheet' | 'tile' | 'flat' }
export const STOREY = 3.1;
const f = (u: number): P2 => [u, farSide(u)];
export const HOMES: Home[] = [
  { a: [-24, 12], b: [-11.5, 12], deep: 10, floors: ['ddss', 'wbww'], look: 'beige', roof: 'sheet' }, { a: [-30.8, 11.6], b: [-24.1, 11.6], deep: 6, floors: ['sv'], look: 'brick', roof: 'flat' },
  ...([ // across the street, where the map ends
    [53.8, 46, ['vd', 'w-'], 'brick', 'sheet'], [46, 38, ['sdv'], 'cream', 'tile'], [38, 31.5, ['ds', 'bw'], 'green', 'sheet'], [31.5, 24, ['vdv'], 'white', 'tile'], [24, 16, ['ssd', 'wbw'], 'grey', 'flat'], [16, 8, ['dv-'], 'brick', 'sheet'],
    [8, 0.5, ['sds', 'www'], 'white', 'flat'], [0.5, -6, ['vd'], 'cream', 'tile'], [-6, -13.5, ['dsv', 'bww'], 'brick', 'flat'], [-13.5, -20, ['vd'], 'green', 'sheet'], [-20, -30.8, ['sdsv', 'wwbw'], 'cream', 'flat'],
  ] as [number, number, string[], Home['look'], Home['roof']][]).map(([a, b, floors, look, roof], i): Home => ({ a: f(a), b: f(b), deep: 5 + (i % 3) * 0.4, floors, look, roof })),
];
/** The way out of the front of a house. */
export const facing = ({ a, b }: Home): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
/** An old lorry that broke down: the whole of it, and the cab. */
export const LORRY: [Block, Block] = [{ u0: -20, u1: -14.4, v0: 14.4, v1: 16.3, h: 1.2 }, { u0: -16.9, u1: -15.6, v0: 14.45, v1: 16.25, h: 2 }];
export const HOUSE: Block & { ridge: number } = { u0: 8.6, u1: 13.4, v0: -10.4, v1: -4.2, h: 2.8, ridge: 1.1 };

/** Trunks and posts. */
export interface Post { at: P2; r: number; h: number }
const random = seeded(23), vary = (a: number, b: number) => a + (b - a) * random();
export interface Palm extends Post { size: number; /** in an old tyre */ tyre?: boolean }
const palm = (u: number, v: number, h: number, size: number): Palm => ({ at: [u, v], r: 0.13, h, size });
export const PALMS: Palm[] = [
  ...Array.from({ length: 11 }, (_, i) => palm(-4.72 + vary(-0.1, 0.12), -46.4 + i * 3.6 + vary(-0.5, 0.5), vary(1.9, 2.9), vary(1.7, 2.2))),
  ...([[-8.9, -2], [-7.5, -3.3], [-9, -5.2], [-6.9, -5.6], [-5.2, -3.4]] as P2[]).map(([u, v]) => palm(u, v, vary(2.4, 3.2), vary(1.9, 2.4))),
  palm(24.6, -42.5, 2.3, 2), palm(33, -42.4, 1.9, 1.8), palm(55.6, -41.2, 2.6, 2.1),
  palm(-9.4, 6.8, 2.2, 2), palm(-9.3, 1.9, 2.6, 2.3), palm(-8.3, 0.9, 3.1, 2.3),
  ...Array.from({ length: 6 }, (_, i): Palm => ({ ...palm(5.1 + vary(-0.1, 0.2), -36 + i * 4.6 + vary(-0.6, 0.6), 0.5, vary(1.2, 1.6)), tyre: true })),
];
export interface Tree extends Post { crown: number }
export const TREES: Tree[] = ([
  [9.4, -15.6, 5.4], [12.6, -24.5, 4.8], [9.2, -35, 4], [26, -16.6, 5], [36.5, -17.4, 4.4], [47, -16.8, 4], [46.5, -40.6, 3.8], [2, -77, 4.6], [10.5, -76.6, 4],
  [14.4, 6.4, 3.6], [23.4, 14, 3.4], [30.6, 15.6, 4.2], [-28, 0, 4.4],
] as [number, number, number][]).map(([u, v, crown]) => ({ at: [u, v], r: 0.2 + crown * 0.05, h: 2.1 + crown * 0.24, crown }));
/** Along the street, with wires from one to the next. */
export const STREET_POLES: Post[] = ([[-27.5, 12.6], [-10.8, 12.8], [8.6, 13.5], [24.5, 19], [39.5, 25], [52.6, 29.6]] as P2[]).map((at) => ({ at, r: 0.17, h: 8.6 }));
export const POLES: Post[] = [{ at: [-4.6, -11.6], r: 0.14, h: 8 }, { at: [-4.6, -33.2], r: 0.14, h: 8 }];
/** Street lamps that are lit, and which way they look: by the wall, beside the lodge, and on the street. */
export const LAMPS: { at: P2; way: P2 }[] = [{ at: [-5.1, -22.4], way: [1, 0] }, { at: [4.4, -4.6], way: [-1, 0] }, { at: [-12.6, 13.2], way: [0, 1] }, { at: [18, 16.8], way: [-0.36, 0.93] }];
/** The swings, the phone booth shaped like a butterfly, and round flower beds. */
export const SWINGS = { at: [7.6, -29] as P2, half: 1.9, deep: 0.8, h: 2.3 }, PHONE: Post = { at: [7, -11.6], r: 0.07, h: 1.5 };
export const BEDS: Post[] = [{ at: [9.4, -15.6], r: 1.7, h: 0.45 }, { at: [9.2, -35], r: 1.5, h: 0.45 }];

/** The two ends of a bar and its long sides, from above. */
export function outline({ a, b, w }: Bar): [P2, P2, P2, P2] {
  const du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv), p = (dv / l) * (w / 2), q = (-du / l) * (w / 2), e = (du / l) * (w / 2), f = (dv / l) * (w / 2); // a little longer, to close the corners
  return [[a[0] - e + p, a[1] - f + q], [b[0] + e + p, b[1] + f + q], [b[0] + e - p, b[1] + f - q], [a[0] - e - p, a[1] - f - q]];
}
/** The highest ground under a bar's ends, so that what is level at the top reaches its height everywhere. */
export const topOf = (g: Heights, { a, b, h, kind }: Bar): [number, number] => {
  const s = g(...a) + h, t = g(...b) + h, level = kind === 'sign' || kind === 'door' ? Math.max(s, t) : 0;
  return level ? [level, level] : [s, t];
};
const DEEP = 1.4; // how far things reach into the ground, which falls off behind the walls

/** The ground, as triangles in the world. */
export const groundTriangles = (g: Heights) => new Float32Array(SQUARES.flatMap(([u, v]) => { const [a, b, c, d] = cornersOf(g, u, v); return [a, c, d, a, d, b].flatMap(([x, y, z]) => GATE.site.toWorld(x, y, z)); }));

/** Everything solid on it, as triangles in the world. */
export function entranceTriangles(g: Heights): Float32Array {
  const out: number[] = [], put = (...p: Triple[]) => { for (const [u, y, v] of p) out.push(...GATE.site.toWorld(u, y, v)); };
  const quad = (a: Triple, b: Triple, c: Triple, d: Triple) => put(a, b, c, a, c, d);
  /** Upright sides and a top; no underside, which would count as the ground. */
  const prism = (base: readonly P2[], y0: number, tops: readonly number[]) => {
    base.forEach((p, i) => { const j = (i + 1) % base.length, q = base[j]; quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], tops[j], q[1]], [p[0], tops[i], p[1]]); });
    for (let i = 1; i < base.length - 1; i++) put([base[0][0], tops[0], base[0][1]], [base[i][0], tops[i], base[i][1]], [base[i + 1][0], tops[i + 1], base[i + 1][1]]);
  };
  const rect = ({ u0, u1, v0, v1 }: Omit<Block, 'h'>): P2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const post = ({ at: [u, v], r, h }: Post, n = 6) => { const y = g(u, v), ring = Array.from({ length: n }, (_, i): P2 => [u + Math.cos((i / n) * 6.2832) * r, v + Math.sin((i / n) * 6.2832) * r]); prism(ring, y - 0.4, ring.map(() => y + h)); };

  for (const b of BARS) { const [s, t] = topOf(g, b); prism(outline(b), Math.min(s, t) - b.h - DEEP, [s, t, t, s]); }
  const y = roadAt(0), { over, front, h } = LODGE_ROOF, L = LODGE, H = HOUSE, hy = g(H.u0, H.v0), mid = (H.v0 + H.v1) / 2;
  prism(rect(L), y - DEEP, Array(4).fill(y + L.h + h));
  prism(rect({ u0: L.u0 - over, u1: L.u1 + over, v0: L.v0 - over, v1: L.v1 + front }), y + L.h, Array(4).fill(y + L.h + h));
  prism(rect(H), hy - DEEP, Array(4).fill(hy + H.h));
  for (const v of [H.v0 - 0.4, H.v1 + 0.4]) quad([H.u0 - 0.3, hy + H.h, v], [H.u1 + 0.3, hy + H.h, v], [H.u1 + 0.3, hy + H.h + H.ridge, mid], [H.u0 - 0.3, hy + H.h + H.ridge, mid]);
  for (const p of PALMS) post({ ...p, r: p.tyre ? 0.45 : p.r, h: p.tyre ? 0.3 : p.h + 0.3 });
  for (const o of HOMES) {
    const { a, b, deep, floors } = o, [n, m] = facing(o), low = Math.min(g(...a), g(...b)), high = Math.max(g(...a), g(...b));
    prism([a, b, [b[0] - n * deep, b[1] - m * deep], [a[0] - n * deep, a[1] - m * deep]], low - DEEP, Array(4).fill(high + floors.length * STOREY));
  }
  for (const b of LORRY) { const h = g(b.u0, b.v0); prism(rect(b), h - 0.3, Array(4).fill(h + b.h)); }
  for (const p of [...TREES, ...POLES, ...STREET_POLES, ...ROAD_POLES, PHONE]) post(p);
  for (const { at, r } of CASUARINAS) post({ at, r, h: 2.2 }); // further up they lean out of the way
  prism(rect(COURT), COURT.ground - 0.4, Array(4).fill(COURT.y));
  prism(rect(GENERATOR), COURT.y - 0.2, Array(4).fill(COURT.y + GENERATOR.h));
  for (const at of NET_POSTS) post({ at, r: 0.05, h: 2.6 }, 4);
  for (const { v } of GOALS) for (const s of [-1, 1]) post({ at: [MIDDLE[0] + s * GOAL.half, v], r: GOAL.r, h: GOAL.h }, 4);
  for (const { at: [u, v], turn } of BIKES) {
    const c = Math.cos(turn), s = Math.sin(turn), h = g(u, v), at = (a: number, b: number): P2 => [u + a * c - b * s, v + a * s + b * c];
    prism([at(-0.95, -0.16), at(0.95, -0.16), at(0.95, 0.16), at(-0.95, 0.16)], h - 0.2, Array(4).fill(h + 0.8));
  }
  for (const b of BEDS) post(b, 10);
  const { at: [su, sv], half, deep, h: sh } = SWINGS;
  for (const s of [-1, 1]) for (const t of [-1, 1]) post({ at: [su + s * half, sv + t * deep * 0.6], r: 0.05, h: sh }, 4);
  return new Float32Array(out);
}
