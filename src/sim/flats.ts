import type { Rect } from './building.ts';

// The flats of the one building where doors open: what is in them, where one can walk, and what can be searched.
// Only numbers. src/sim/building.ts turns them into walls, src/flats.ts draws them, src/sim/story.ts has the rules.
//
// All four flats of a storey have one of two plans, for the front and for the back. The left one is the mirror of the
// right one. Axes: a away from the hall, whose middle is 0 (|u| in the building), v towards the front, y from the floor.

/** Which building it is, counted as in SITES: the one next to the sports court. */
export const FLAT_SITE = 16;
/** Flats on a storey: left and right in front, then left and right behind. A door has the number of its flat. */
export const PER_STOREY = 4;
export const FLATS = 16;
/** How many of them can be opened in a game. The others keep the grille in front of their door. */
export const USABLE = 6;
/** Half the width of a front door, its height, and where the two on each side of the hall are. */
export const DOOR = { half: 0.52, height: 2.1, front: 2.4, back: 0.8 };

export const storeyOf = (flat: number) => Math.floor(flat / PER_STOREY);
/** -1 on the left of someone who walks in, 1 on the right. */
export const sideOf = (flat: number) => (flat % 2 ? 1 : -1);
export const isFront = (flat: number) => flat % PER_STOREY < 2;
export const doorAt = (flat: number) => (isFront(flat) ? DOOR.front : DOOR.back);
/** What is written on the door: 101 is on the ground floor. */
export const numberOf = (flat: number) => (storeyOf(flat) + 1) * 100 + (flat % PER_STOREY) + 1;

export interface Slab { a0: number; a1: number; v0: number; v1: number; /** If it does not go from the floor to the ceiling. */ y0?: number; y1?: number }
export type Facing = 'a+' | 'a-' | 'v+' | 'v-';
export type SpotKind = 'rack' | 'shelf' | 'drawers' | 'fridge' | 'nightstand' | 'wardrobe' | 'dresser' | 'sink' | 'closet';
export type Thing = SpotKind | 'sofa' | 'coffee' | 'counter' | 'table' | 'bed' | 'toilet';
/** A piece of furniture. `face` is where its front looks. */
export interface Piece extends Slab { kind: Thing; y1: number; face: Facing }
export interface Spot extends Piece { kind: SpotKind }
export interface Plan { /** The walls inside, and what is over the doors in them. */ walls: Slab[]; pieces: Piece[]; spots: Spot[]; rooms: (Rect & { floor: 'wood' | 'tile' | 'bath'; paint: number })[] }

/** The inner faces of the outer walls: next to the hall, at the side, at the recess in it, and at front and back. */
export const NEAR = 1.56, SIDE = 9.05, NOTCH = 6.85, NOTCH_V = 2.57, FAR_V = 8.45, PARTY: readonly [number, number] = [1.54, 1.66];
const TOP = 2.1; // of the doors inside

/** A wall along a or v with gaps in it. */
function pierced(from: number, to: number, gaps: [number, number][], make: (p: number, q: number) => Slab): Slab[] {
  const out: Slab[] = [];
  let at = from;
  for (const [p, q] of gaps) { out.push(make(at, p), { ...make(p, q), y0: TOP }); at = q; }
  return [...out, make(at, to)];
}
const across = (v: number, from: number, to: number, ...gaps: [number, number][]) => pierced(from, to, gaps, (a0, a1) => ({ a0, a1, v0: v - 0.06, v1: v + 0.06 }));
const along = (a: number, from: number, to: number, ...gaps: [number, number][]) => pierced(from, to, gaps, (v0, v1) => ({ a0: a - 0.06, a1: a + 0.06, v0, v1 }));
const piece = <K extends Thing>(kind: K, a0: number, a1: number, v0: number, v1: number, y1: number, face: Facing) => ({ kind, a0, a1, v0, v1, y1, face });

const FRONT: Plan = {
  walls: [...across(5.6, NEAR, 5.59, [2.3, 3.5]), ...along(5.65, PARTY[1], FAR_V, [2.9, 3.8], [4.5, 5.4]), ...across(4.3, 5.71, SIDE)],
  rooms: [
    { u0: NEAR, u1: 5.65, v0: PARTY[1], v1: 5.6, floor: 'wood', paint: 0 }, { u0: NEAR, u1: 5.65, v0: 5.6, v1: FAR_V, floor: 'tile', paint: 1 },
    { u0: 5.65, u1: SIDE, v0: 4.3, v1: FAR_V, floor: 'wood', paint: 2 }, { u0: 5.65, u1: SIDE, v0: PARTY[1], v1: 4.3, floor: 'bath', paint: 3 },
  ],
  pieces: [
    piece('sofa', 3.3, 5.2, 1.68, 2.46, 0.8, 'v+'), piece('coffee', 3.8, 4.7, 3.2, 3.65, 0.38, 'v+'), piece('counter', 1.58, 4.3, 7.85, 8.43, 0.9, 'v-'),
    piece('table', 4.35, 5.4, 6.05, 6.75, 0.75, 'v-'), piece('bed', 7.05, 9, 6.9, 8.3, 0.5, 'a-'), piece('toilet', 8.4, 9.02, 2.7, 3.1, 0.75, 'a-'),
  ],
  spots: [
    piece('rack', 3.7, 4.85, 5.1, 5.53, 0.5, 'v-'), piece('shelf', NEAR, 1.88, 3.7, 4.7, 1.8, 'a+'), piece('drawers', 2.65, 3.25, 7.82, 8.43, 0.9, 'v-'), piece('fridge', 4.85, 5.55, 7.75, 8.43, 1.75, 'v-'),
    piece('nightstand', 8.6, 9.02, 6.35, 6.8, 0.55, 'a-'), piece('wardrobe', 7, 8.6, 4.37, 4.95, 2.1, 'v+'), piece('dresser', 5.8, 6.7, 8, 8.43, 0.85, 'v-'), piece('sink', 6.5, 7.2, 3.8, 4.23, 0.85, 'v-'),
  ],
};
const BACK: Plan = {
  walls: [
    ...across(-2.46, NEAR, NOTCH, [2.3, 3.4], [4.85, 5.85]), ...along(4.79, -FAR_V, -2.52, [-6.7, -5.8]), ...across(-5.34, NEAR, 4.73),
    ...along(5.91, -FAR_V, -2.52, [-6.2, -5.3], [-3.9, -3]), ...across(-4.76, 5.97, SIDE),
  ],
  rooms: [
    { u0: NEAR, u1: NOTCH, v0: -2.46, v1: PARTY[0], floor: 'wood', paint: 0 }, { u0: NEAR, u1: 4.79, v0: -5.34, v1: -2.46, floor: 'tile', paint: 1 }, { u0: 4.79, u1: 5.91, v0: -FAR_V, v1: -2.46, floor: 'wood', paint: 0 },
    { u0: NEAR, u1: 4.79, v0: -FAR_V, v1: -5.34, floor: 'wood', paint: 2 }, { u0: 5.91, u1: SIDE, v0: -FAR_V, v1: -4.76, floor: 'wood', paint: 4 }, { u0: 5.91, u1: SIDE, v0: -4.76, v1: -2.46, floor: 'bath', paint: 3 },
  ],
  pieces: [
    piece('sofa', 6.02, 6.82, -1.1, 0.8, 0.8, 'a-'), piece('table', 3.4, 4.5, -0.95, -0.2, 0.75, 'v+'), piece('counter', NEAR, 2.16, -5.25, -3, 0.9, 'a+'),
    piece('bed', 3.25, 4.65, -8.4, -6.9, 0.5, 'v+'), piece('bed', 7, 9, -8.35, -6.95, 0.5, 'a-'), piece('toilet', 8.4, 9.02, -3.35, -2.95, 0.75, 'a-'), piece('dresser', 7.2, 8.2, -5.26, -4.83, 0.85, 'v-'),
  ],
  spots: [
    piece('rack', NEAR, 1.98, -1.9, -0.65, 0.5, 'a+'), piece('shelf', 3.6, 4.7, 1.2, 1.53, 1.8, 'v-'), piece('drawers', NEAR, 2.19, -4.3, -3.7, 0.9, 'a+'), piece('fridge', 3.95, 4.65, -5.27, -4.6, 1.75, 'v+'),
    piece('nightstand', 2.65, 3.1, -8.43, -8, 0.55, 'v+'), piece('wardrobe', NEAR, 2.15, -7.5, -5.95, 2.1, 'a+'), piece('sink', 6.9, 7.6, -4.69, -4.26, 0.85, 'v+'), piece('closet', 4.88, 5.82, -8.43, -7.95, 2, 'v+'),
  ],
};
export const planOf = (flat: number) => (isFront(flat) ? FRONT : BACK);

/** Places that can be searched have numbers of their own, flat by flat. */
export const SPOTS = 8;
export const flatOf = (spot: number) => Math.floor(spot / SPOTS);
export const spotOf = (spot: number) => planOf(flatOf(spot)).spots[spot % SPOTS];

/** The walls of a flat itself, as everything in this file from the floor up. */
export function shellOf(front: boolean): Slab[] {
  const [low, high] = front ? [PARTY[1], FAR_V] : [-FAR_V, PARTY[0]], door = front ? DOOR.front : DOOR.back, notch = front ? NOTCH_V : -NOTCH_V, end = front ? FAR_V : -FAR_V, thin = 0.05, out = front ? thin : -thin;
  const span = (a: number, b: number) => ({ v0: Math.min(a, b), v1: Math.max(a, b) });
  return [
    ...pierced(low, high, [[door - DOOR.half, door + DOOR.half]], (v0, v1) => ({ a0: 1.44, a1: NEAR, v0, v1 })),
    { a0: NEAR, a1: SIDE, ...span(end, end + out) }, { a0: SIDE, a1: SIDE + thin, ...span(notch, end) }, { a0: NOTCH, a1: SIDE, ...span(notch - out, notch) }, { a0: NOTCH, a1: NOTCH + thin, ...span(notch, front ? PARTY[1] : PARTY[0]) },
  ];
}
/** The wall between the front and the back flat. */
export const PARTY_WALL: Slab = { a0: 1.44, a1: NOTCH, v0: PARTY[0], v1: PARTY[1] };

const [WALL_ROOM, THING_ROOM] = [0.28, 0.2]; // how far the middle of a zombie stays from walls and from furniture
const solid = [true, false].map((front) => {
  const { walls, pieces, spots } = front ? FRONT : BACK, tall = [...walls, ...shellOf(front), PARTY_WALL].filter((w) => !w.y0);
  return [...tall.map((w) => [w, WALL_ROOM] as const), ...[...pieces, ...spots].map((p) => [p, THING_ROOM] as const)];
});
/** Is a point of a flat, or of its door, inside the walls of the building? */
export const inFlat = (u: number, v: number) => { const a = Math.abs(u), b = Math.abs(v); return a > 1.44 && b < FAR_V && a < (b < NOTCH_V ? NOTCH : SIDE); };
/** Is there room for a body? */
export function flatOpen(u: number, v: number) {
  const a = Math.abs(u), list = solid[v > (PARTY[0] + PARTY[1]) / 2 ? 0 : 1];
  return inFlat(u, v) && !list.some(([s, r]) => a > s.a0 - r && a < s.a1 + r && v > s.v0 - r && v < s.v1 + r);
}
/** The flat whose doorway a point is in, or -1. */
export function doorway(k: number, u: number, v: number) {
  const a = Math.abs(u);
  if (a < 1.14 || a > NEAR + WALL_ROOM) return -1;
  for (const front of [true, false]) if (Math.abs(v - (front ? DOOR.front : DOOR.back)) < DOOR.half) return k * PER_STOREY + (front ? 0 : 2) + (u > 0 ? 1 : 0);
  return -1;
}
/** Where one stands to search something: right in front of it, in the axes of the building. */
export function standAt(flat: number, { a0, a1, v0, v1, face }: Piece, far = 0.45): [u: number, v: number] {
  const a = face === 'a+' ? a1 + far : face === 'a-' ? a0 - far : (a0 + a1) / 2, v = face === 'v+' ? v1 + far : face === 'v-' ? v0 - far : (v0 + v1) / 2;
  return [sideOf(flat) * a, v];
}
