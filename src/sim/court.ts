import type { Bar, P2 } from './entrance.ts';
import { seeded } from './util.ts';

// The sports court, after photos of it: a slab of concrete inside a low wall with gaps in it, green posts with what is left
// of a net above the wall, and two football goals. In the axes of the entrance (src/sim/entrance.ts), which it belongs to.
// src/court.ts draws it, and the ball in src/sim/ball.ts bounces off the nets and goals, which nothing else touches.

export const COURT = { u0: 39.2, u1: 54.8, v0: -89.2, v1: -56.8, /** the ground around it, and its own top */ ground: -0.44, y: -0.36 };
/** The generator of the condo, in the corner behind a goal, where it is in nobody's way. `h` is above the court. */
export const GENERATOR = { u0: 39.5, u1: 40.6, v0: -88.5, v1: -86.2, h: 1.55 };
export const MIDDLE: P2 = [(COURT.u0 + COURT.u1) / 2, (COURT.v0 + COURT.v1) / 2];
/** The lines painted on it are this far from its edge. */
export const INSET = 1;
/** r: of its posts. deep: how far the net reaches back. */
export const GOAL = { half: 1.5, h: 2, deep: 0.8, r: 0.05 };
/** Where the line of each goal is, and which way is out. */
export const GOALS = [{ v: COURT.v0 + INSET, out: -1 }, { v: COURT.v1 - INSET, out: 1 }];
/** Height of the net over the court. */
export const NET = 4.4;

const A = COURT.u0 - 0.1, B = COURT.u1 + 0.1, C = COURT.v0 - 0.1, D = COURT.v1 + 0.1;
/** The wall, between its gaps. At the corner towards the car park it has fallen down. */
export const WALLS: [P2, P2][] = [
  [[A, D], [40.6, D]], [[42.4, D], [50.2, D]], [[B, -61.4], [B, -78.8]], [[B, -80.8], [B, C]],
  [[B, C], [53.6, C]], [[51.8, C], [A, C]], [[A, C], [A, -74.6]], [[A, -72.6], [A, D]],
];
export const WALL_H = 1.05;
/** Which of its ends are next to a gap: there it has crumbled. */
const torn = ([u, v]: P2) => !((u === A || u === B) && (v === C || v === D));

/** Straight pieces along a line, each a little different. @param lower how much of the height is missing at a torn end */
function pieces(kind: Bar['kind'], w: number, h: number, long: number, a: P2, b: P2, random: () => number, lower: [number, number] = [0, 0]): Bar[] {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / long)), at = (i: number): P2 => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
  return Array.from({ length: n }, (_, i) => ({ kind, a: at(i), b: at(i + 1), w: w * (0.96 + random() * 0.08), h: h * (0.95 + random() * 0.08) - Math.max(i ? 0 : lower[0], i < n - 1 ? 0 : lower[1]) }));
}
const random = seeded(77), fallen = (p: P2) => (!torn(p) ? 0 : p[0] > 50 && p[1] > -62 ? 0.62 : 0.08 + random() * 0.3);
/** The road that leads past it, from the way in to the car park: between these two kerbs. */
export const ROAD_SIDES = { v0: -50, v1: -43, u0: 4, u1: 57 };
const { v0, v1 } = ROAD_SIDES;
export const COURT_BARS: Bar[] = [
  ...WALLS.flatMap(([a, b]) => pieces('low', 0.18, WALL_H, 1.3, a, b, random, [fallen(a), fallen(b)])),
  ...pieces('stone', 0.24, 0.17, 1.1, [19.4, v0 - 0.12], [56.6, v0 - 0.12], random), ...pieces('stone', 0.24, 0.15, 1.1, [18.6, v1 + 0.12], [56.6, v1 + 0.12], random),
];

/** The green posts that hold the net: at the ends of each piece of wall, and about every four metres. */
export const NET_POSTS: P2[] = WALLS.flatMap(([a, b]) => {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
  return Array.from({ length: n + 1 }, (_, i): P2 => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
}).filter((p, i, all) => all.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.1) === i);

/** Casuarinas in the sand between road and court. lean: which way, and how far, the top is from the foot. */
export interface Casuarina { at: P2; r: number; h: number; lean: P2 }
export const CASUARINAS: Casuarina[] = ([
  [21, -52.2, 0.24, 8.2, 1.2, 0.8], [24.6, -55, 0.2, 7.2, -0.6, 1.1], [28, -51.9, 0.28, 8.8, 1.6, -0.4], [32.2, -54.4, 0.22, 7.8, -1.3, 0.5], [35.4, -51.8, 0.25, 8.4, 0.5, 1.3],
  [39.6, -53.6, 0.27, 8.9, 1.8, 0.2], [43.2, -51.9, 0.2, 7.4, -0.9, 0.9], [47.6, -53.9, 0.26, 8.5, 1.1, -0.7], [52.6, -52, 0.23, 7.9, -1.5, 0.7],
] as const).map(([u, v, r, h, a, b]) => ({ at: [u, v], r, h, lean: [a, b] }));

/** Motorbikes parked beside the road. */
export const BIKES: { at: P2; turn: number; red?: boolean }[] = [{ at: [21.4, -44.3], turn: 1.45 }, { at: [22.9, -44.2], turn: 1.72 }, { at: [26.2, -44.4], turn: 1.2, red: true }, { at: [44.6, -44.2], turn: 1.66 }];
/** Concrete poles with wires along the road. */
export const ROAD_POLES: { at: P2; r: number; h: number }[] = ([[22.6, -50.7], [37.4, -50.7], [50.4, -42.3]] as P2[]).map((at) => ({ at, r: 0.15, h: 8.2 }));
/** Bushes with white flowers. */
export const BLOSSOMS: P2[] = [[29.4, -42.45], [41.4, -42.2]];
