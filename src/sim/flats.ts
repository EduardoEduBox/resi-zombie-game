import type { Rect } from './building.ts';
import { seeded } from './util.ts';

// The flats: which of them can be entered, what is in them, where one can walk, and what can be searched.
// Only numbers. src/sim/building.ts turns them into walls, src/flats.ts draws them, src/sim/doors.ts has their doors and
// src/sim/story.ts the mission in one of the buildings.
//
// A flat has one of two plans for the front or one of two for the back, and the left one is the mirror of the right one. What
// stands in it is drawn by lot, always the same for the same flat, so that everyone in a room sees the same.
// Axes: a away from the hall, whose middle is 0 (|u| in the building), v towards the front, y from the floor.

/** The building of the mission, counted as in SITES: the one next to the sports court. */
export const FLAT_SITE = 16;
/** Flats on a storey: left and right in front, then left and right behind. */
export const PER_STOREY = 4;
export const FLATS = 16;
/** Half the width of a front door, its height, and where the two on each side of the hall are. */
export const DOOR = { half: 0.56, height: 2.1, front: 2.5, back: 0.7 };

export const storeyOf = (flat: number) => Math.floor((flat % FLATS) / PER_STOREY);
/** -1 on the left of someone who walks in, 1 on the right. */
export const sideOf = (flat: number) => (flat % 2 ? 1 : -1);
export const isFront = (flat: number) => flat % PER_STOREY < 2;
export const doorAt = (flat: number) => (isFront(flat) ? DOOR.front : DOOR.back);
/** What is written on the door: 001 is on the ground floor, 101 on the first. */
export const numberOf = (flat: number) => `${storeyOf(flat)}0${(flat % PER_STOREY) + 1}`;
/** A door has a number of its own among those of all buildings. What is above takes these numbers as well. */
export const doorOf = (building: number, flat: number) => building * FLATS + flat;
export const buildingOf = (door: number) => Math.floor(door / FLATS);

const PAIRS = [[0, 1], [2, 3], [0, 3], [1, 2], [0, 2], [1, 3]];
/** Two flats on every storey of every building can be entered. The others stay locked, with a grille in front of the door. */
const drawn = new Map<number, readonly number[]>();
export function enterable(door: number) {
  const storey = Math.floor(door / PER_STOREY);
  let pair = drawn.get(storey);
  if (!pair) drawn.set(storey, (pair = PAIRS[Math.floor(seeded(storey * 131 + 5)() * PAIRS.length)]));
  return pair.includes(door % PER_STOREY);
}

export interface Slab { a0: number; a1: number; v0: number; v1: number; /** If it does not go from the floor to the ceiling. */ y0?: number; y1?: number }
export type Facing = 'a+' | 'a-' | 'v+' | 'v-';
export type SpotKind = 'rack' | 'shelf' | 'drawers' | 'fridge' | 'nightstand' | 'wardrobe' | 'dresser' | 'sink' | 'closet';
export type Thing = SpotKind | 'sofa' | 'armchair' | 'coffee' | 'counter' | 'table' | 'bed' | 'toilet' | 'shower' | 'desk' | 'washer' | 'boxes' | 'pot';
/** A piece of furniture. `face` is where its front looks. */
export interface Piece extends Slab { kind: Thing; y1: number; face: Facing }
export interface Spot extends Piece { kind: SpotKind }
export type Use = 'living' | 'kitchen' | 'bed' | 'bath';
/** Part of a flat. Two of them may have no wall in between. */
export interface Room extends Rect { use: Use; floor: 'wood' | 'tile' | 'bath'; paint: number }
interface Layout { /** The walls inside, and what is over the doors in them. */ walls: Slab[]; rooms: Room[]; wanted: [use: Use, ...list: Thing[]][] }
export interface Plan extends Layout { pieces: Piece[]; spots: Spot[] }

/** The inner faces of the outer walls: next to the hall, at the side, at the recess in it, and at front and back. HALL: the other face of the first. */
export const HALL = 1.63, NEAR = 1.75, SIDE = 9.05, NOTCH = 6.85, NOTCH_V = 2.57, FAR_V = 8.45, PARTY: readonly [number, number] = [1.54, 1.66];
const TOP = 2.15; // of the doors inside

/** The windows of both sides: how high they are over the floor, and where: `deep` ones are in the recess. s: 1 on the right. */
export const GLASS = { sill: 1, tall: 1.28 };
export interface Opening { s: number; v: number; w: number; deep: boolean; /** How many panes it has. */ panes: number }
export const WINDOWS_AT: Opening[] = [
  { s: 1, v: 7.64, w: 1.27, deep: false, panes: 2 }, { s: 1, v: 3.45, w: 1.33, deep: false, panes: 2 }, { s: 1, v: 0.5, w: 1.85, deep: true, panes: 3 },
  { s: 1, v: -1.46, w: 1.36, deep: true, panes: 2 }, { s: 1, v: -3.45, w: 1.29, deep: false, panes: 2 }, { s: 1, v: -7.63, w: 1.28, deep: false, panes: 2 },
  { s: -1, v: -7.64, w: 1.27, deep: false, panes: 2 }, { s: -1, v: -3.45, w: 1.33, deep: false, panes: 2 }, { s: -1, v: -1.14, w: 1.85, deep: true, panes: 3 },
  { s: -1, v: 0.72, w: 1.36, deep: true, panes: 2 }, { s: -1, v: 3.45, w: 1.29, deep: false, panes: 2 }, { s: -1, v: 7.63, w: 1.28, deep: false, panes: 2 },
];
/** Those of a flat. */
export const windowsOf = (flat: number) => WINDOWS_AT.filter(({ s, v }) => s === sideOf(flat) && v > PARTY[1] === isFront(flat));

/** A wall along a or v with gaps in it. */
function pierced(from: number, to: number, gaps: [number, number][], make: (p: number, q: number) => Slab, top = TOP): Slab[] {
  const out: Slab[] = [];
  let at = from;
  for (const [p, q] of gaps) { if (p > at) out.push(make(at, p)); out.push({ ...make(p, q), y0: top }); at = q; }
  return at < to ? [...out, make(at, to)] : out;
}
const across = (v: number, from: number, to: number, ...gaps: [number, number][]) => pierced(from, to, gaps, (a0, a1) => ({ a0, a1, v0: v - 0.06, v1: v + 0.06 }));
const along = (a: number, from: number, to: number, ...gaps: [number, number][]) => pierced(from, to, gaps, (v0, v1) => ({ a0: a - 0.06, a1: a + 0.06, v0, v1 }));
const room = (use: Use, u0: number, u1: number, v0: number, v1: number, floor: Room['floor'], paint: number): Room => ({ use, u0, u1, v0, v1, floor, paint });

/** What is wanted in a room, the most important first. The eight that can be searched are in every flat. */
const LIVING: Thing[] = ['sofa', 'rack', 'shelf', 'coffee', 'table', 'armchair', 'pot', 'desk', 'boxes'], KITCHEN: Thing[] = ['counter', 'fridge', 'drawers'], BED: Thing[] = ['wardrobe', 'bed', 'nightstand'];
const FRONTS: Layout[] = [
  { // the living room goes all the way to the window, kitchen, bath and bedroom are in a row behind it
    walls: [...across(5.1, NEAR, SIDE, [2.2, 3.35], [3.76, 5.7], [6.15, 7.35]), ...along(3.66, 5.16, FAR_V), ...along(5.8, 5.16, FAR_V)],
    rooms: [
      room('living', NEAR, NOTCH, PARTY[1], 5.1, 'wood', 0), room('living', NOTCH, SIDE, NOTCH_V, 5.1, 'wood', 0), room('bath', NEAR, 3.66, 5.1, FAR_V, 'bath', 3),
      room('kitchen', 3.66, 5.8, 5.1, FAR_V, 'tile', 1), room('bed', 5.8, SIDE, 5.1, FAR_V, 'wood', 2),
    ],
    wanted: [['kitchen', ...KITCHEN], ['bath', 'toilet', 'sink', 'shower'], ['bed', ...BED, 'dresser', 'pot'], ['living', ...LIVING]],
  },
  { // the living room goes around the bedroom, with the kitchen at its end
    walls: [...along(5.3, PARTY[1], 5, [2.75, 3.95]), ...across(5, 5.24, SIDE), ...across(6.1, NEAR, 3.7, [2.2, 3.35]), ...along(3.7, 6.04, FAR_V)],
    rooms: [
      room('living', NEAR, 5.3, PARTY[1], 6.1, 'wood', 0), room('living', 5.3, SIDE, 5, 6.1, 'wood', 0), room('living', 6.9, SIDE, 6.1, FAR_V, 'wood', 0), room('kitchen', 3.7, 6.9, 6.1, FAR_V, 'tile', 1),
      room('bath', NEAR, 3.7, 6.1, FAR_V, 'bath', 3), room('bed', 5.3, NOTCH, PARTY[1], 5, 'wood', 2), room('bed', NOTCH, SIDE, NOTCH_V, 5, 'wood', 2),
    ],
    wanted: [['kitchen', ...KITCHEN], ['bath', 'toilet', 'sink', 'shower'], ['bed', ...BED, 'dresser'], ['living', ...LIVING]],
  },
];
const BACKS: Layout[] = [
  { // the kitchen opens into the living room, with a bedroom and the bath beside it, and a second bedroom at the back
    walls: [...across(-2.46, NEAR, NOTCH, [2.2, 5.2]), ...along(5.6, -FAR_V, -2.52, [-6, -4.85], [-4.1, -2.95]), ...across(-4.6, 5.66, SIDE), ...across(-6.2, NEAR, 5.54, [3.9, 5.05])],
    rooms: [
      room('living', NEAR, NOTCH, -2.46, PARTY[0], 'wood', 0), room('kitchen', NEAR, 5.6, -6.2, -2.46, 'tile', 1), room('bath', 5.6, SIDE, -4.6, -2.57, 'bath', 3),
      room('bed', 5.6, SIDE, -FAR_V, -4.6, 'wood', 4), room('bed', NEAR, 5.6, -FAR_V, -6.2, 'wood', 2),
    ],
    wanted: [['kitchen', ...KITCHEN, 'table', 'washer'], ['bath', 'toilet', 'sink', 'shower'], ['bed', 'bed', 'bed', 'wardrobe', 'closet', 'nightstand', 'desk'], ['living', 'sofa', 'rack', 'shelf', 'coffee', 'armchair', 'pot', 'boxes']],
  },
  { // one large room from the front door to the kitchen
    walls: [...along(5.6, -5.3, -2.46, [-4.75, -3.55]), ...across(-2.46, 5.54, NOTCH), ...across(-5.3, NEAR, SIDE, [2.2, 3.35], [4.15, 5.35]), ...along(3.8, -FAR_V, -5.36)],
    rooms: [
      room('living', NEAR, NOTCH, -2.46, PARTY[0], 'wood', 0), room('kitchen', NEAR, 5.6, -5.3, -2.46, 'wood', 0), room('bed', 5.6, SIDE, -5.3, -2.57, 'wood', 2),
      room('bath', NEAR, 3.8, -FAR_V, -5.3, 'bath', 3), room('bed', 3.8, SIDE, -FAR_V, -5.3, 'wood', 4),
    ],
    wanted: [['kitchen', ...KITCHEN, 'table'], ['bath', 'toilet', 'sink', 'shower', 'washer'], ['bed', 'bed', 'bed', 'wardrobe', 'closet', 'nightstand', 'desk'], ['living', 'sofa', 'rack', 'shelf', 'coffee', 'armchair', 'pot', 'boxes']],
  },
];

/** The walls of a flat itself, as everything in this file from the floor up. The holes for its windows are in windowsOf(). */
export function shellOf(front: boolean): Slab[] {
  const [low, high] = front ? [PARTY[1], FAR_V] : [-FAR_V, PARTY[0]], door = front ? DOOR.front : DOOR.back, notch = front ? NOTCH_V : -NOTCH_V, end = front ? FAR_V : -FAR_V, thin = 0.05, out = front ? thin : -thin;
  const span = (a: number, b: number) => ({ v0: Math.min(a, b), v1: Math.max(a, b) });
  return [
    ...pierced(low, high, [[door - DOOR.half, door + DOOR.half]], (v0, v1) => ({ a0: HALL, a1: NEAR, v0, v1 }), DOOR.height),
    { a0: NEAR, a1: SIDE, ...span(end, end + out) }, { a0: SIDE, a1: SIDE + thin, ...span(notch, end) }, { a0: NOTCH, a1: SIDE, ...span(notch - out, notch) }, { a0: NOTCH, a1: NOTCH + thin, ...span(notch, front ? PARTY[1] : PARTY[0]) },
  ];
}
/** The wall between the front and the back flat. */
export const PARTY_WALL: Slab = { a0: HALL, a1: NOTCH, v0: PARTY[0], v1: PARTY[1] };

// ---------- furniture

/** Width along the wall from and to, depth and height; `free`: how much room is left in front of it. */
const SIZES: Record<Thing, { w: [number, number]; d: number; h: number; free: number }> = {
  rack: { w: [1.1, 1.5], d: 0.42, h: 0.5, free: 0.75 }, shelf: { w: [0.9, 1.15], d: 0.32, h: 1.8, free: 0.75 }, drawers: { w: [0.6, 0.6], d: 0.6, h: 0.9, free: 0.75 }, fridge: { w: [0.68, 0.72], d: 0.66, h: 1.75, free: 0.75 },
  nightstand: { w: [0.44, 0.5], d: 0.42, h: 0.55, free: 0.62 }, wardrobe: { w: [1.35, 1.7], d: 0.58, h: 2.1, free: 0.75 }, dresser: { w: [0.85, 1.05], d: 0.43, h: 0.85, free: 0.75 }, sink: { w: [0.66, 0.8], d: 0.43, h: 0.85, free: 0.7 },
  closet: { w: [0.9, 1], d: 0.48, h: 2, free: 0.75 }, sofa: { w: [1.7, 2.05], d: 0.8, h: 0.8, free: 0.5 }, armchair: { w: [0.8, 0.85], d: 0.78, h: 0.85, free: 0.4 }, coffee: { w: [0.8, 1], d: 0.45, h: 0.38, free: 0 },
  counter: { w: [1.25, 2.3], d: 0.58, h: 0.9, free: 0.7 }, table: { w: [1, 1.3], d: 0.75, h: 0.75, free: 0 }, bed: { w: [1.05, 1.5], d: 1.95, h: 0.5, free: 0.4 }, toilet: { w: [0.4, 0.4], d: 0.62, h: 0.75, free: 0.5 },
  shower: { w: [0.85, 0.95], d: 0.85, h: 1.95, free: 0.5 }, desk: { w: [1, 1.3], d: 0.55, h: 0.75, free: 0.75 }, washer: { w: [0.6, 0.6], d: 0.6, h: 0.88, free: 0.6 }, boxes: { w: [0.6, 1], d: 0.55, h: 0.75, free: 0.3 }, pot: { w: [0.36, 0.44], d: 0.4, h: 1.2, free: 0.2 },
};
const KINDS: Record<SpotKind, 1> = { rack: 1, shelf: 1, drawers: 1, fridge: 1, nightstand: 1, wardrobe: 1, dresser: 1, sink: 1, closet: 1 };
const isSpot = (p: Piece): p is Spot => p.kind in KINDS;
/** What a flat can do without if there is no room for it. */
const spare = (kind: Thing) => !(kind in KINDS) && !['sofa', 'bed', 'counter', 'toilet'].includes(kind);

const hits = (p: Slab, q: Slab, by = 0) => p.a0 < q.a1 + by && p.a1 > q.a0 - by && p.v0 < q.v1 + by && p.v1 > q.v0 - by;
const within = (p: Slab, r: Rect) => p.a0 > r.u0 - 1e-6 && p.a1 < r.u1 + 1e-6 && p.v0 > r.v0 - 1e-6 && p.v1 < r.v1 + 1e-6;
const FACES: Facing[] = ['a+', 'a-', 'v+', 'v-'];

/** What nothing may stand in: walls, and the ways through them. There has to be room in front of each, and more of it where the front door swings. */
interface Bounds { tall: Slab[]; ways: Slab[] }
const boundsOf = ({ walls }: Layout, front: boolean): Bounds => {
  const all = [...walls, ...shellOf(front), PARTY_WALL];
  return { tall: all.filter((w) => !w.y0), ways: all.filter((w) => w.y0).map((w) => { const d = w.a0 < NEAR ? 1.2 : 0.85; return w.a1 - w.a0 > w.v1 - w.v0 ? { ...w, v0: w.v0 - d, v1: w.v1 + d } : { ...w, a0: w.a0 - d, a1: w.a1 + d }; }) };
};
const LAYOUTS = [BACKS, FRONTS].map((list, front) => list.map((layout) => ({ layout, bounds: boundsOf(layout, !!front) })));

/** How large the cells are in which one walks in a building, and where the first begin. */
export const CELLS = { size: 0.25, u0: -8.875, v0: -8.3 };
/** How far the middle of a zombie stays from walls and from furniture, and that of a player, who is wider, from both. */
const [WALL_ROOM, THING_ROOM, PLAYER_ROOM] = [0.28, 0.3, 0.37];

// Where one can walk in a flat: the same cells as in the grid of the building, from A0 on across and from its own end on along.
const A0 = 1, ACROSS = 33, ALONG = 40, C = CELLS.size, startOf = (front: boolean) => CELLS.v0 + C / 2 + (front ? 39 * C : 0);
const cellIn = (front: boolean, a: number, v: number) => Math.round((v - startOf(front)) / C) * ACROSS + Math.round((a - A0) / C);
/** Marks every cell whose middle is less than this far from something. */
function cover(cells: Uint8Array, front: boolean, { a0, a1, v0, v1 }: Slab, room: number) {
  const s = startOf(front), n0 = Math.max(0, Math.ceil((v0 - room - s) / C)), n1 = Math.min(ALONG - 1, Math.floor((v1 + room - s) / C)), m0 = Math.max(0, Math.ceil((a0 - room - A0) / C)), m1 = Math.min(ACROSS - 1, Math.floor((a1 + room - A0) / C));
  for (let n = n0; n <= n1; n++) cells.fill(1, n * ACROSS + m0, n * ACROSS + m1 + 1);
}
const bare = new Map<Layout['walls'], Map<number, Uint8Array>>();
/** What is in the way in a flat: 1 for each cell. */
function taken({ walls }: Layout, things: Slab[], front: boolean, wall = WALL_ROOM, thing = THING_ROOM) {
  let mine = bare.get(walls);
  if (!mine) bare.set(walls, (mine = new Map()));
  let empty = mine.get(wall);
  if (!empty) {
    mine.set(wall, (empty = new Uint8Array(ACROSS * ALONG)));
    for (let c = 0; c < empty.length; c++) { const a = A0 + (c % ACROSS) * C, v = startOf(front) + Math.floor(c / ACROSS) * C; if (!inFlat(a, v) || v > PARTY[1] !== front) empty[c] = 1; }
    for (const w of [...walls, ...shellOf(front), PARTY_WALL]) if (!w.y0) cover(empty, front, w, wall);
  }
  const cells = empty.slice();
  for (const p of things) cover(cells, front, p, thing);
  return cells;
}
/** Turns the cells one gets to from the front door into 2. */
function flood(cells: Uint8Array, front: boolean) {
  const list = [cellIn(front, NEAR + 0.5, front ? DOOR.front : DOOR.back)];
  if (cells[list[0]]) return cells;
  cells[list[0]] = 2;
  for (const c of list) for (const d of [1, -1, ACROSS, -ACROSS]) if (cells[c + d] === 0) { cells[c + d] = 2; list.push(c + d); }
  return cells;
}
/** Whether everything that can be searched, and every room, can be walked to, by the horde and by a player. */
function reachable(layout: Layout, things: Piece[], front: boolean) {
  const spots = things.filter(isSpot), horde = flood(taken(layout, things, front), front);
  if (!spots.every((p) => horde[cellIn(front, ...standAt(1, p))] === 2)) return false;
  const player = flood(taken(layout, things, front, PLAYER_ROOM, PLAYER_ROOM), front), s = startOf(front);
  return spots.every((p) => { const c = cellIn(front, ...standAt(1, p, 0.5)); return [0, 1, -1, ACROSS, -ACROSS].some((d) => player[c + d] === 2); }) && layout.rooms.every((r) => {
    let n = 0;
    for (let v = Math.ceil((r.v0 - s) / C); v <= (r.v1 - s) / C; v++) for (let a = Math.ceil((r.u0 - A0) / C); a <= (r.u1 - A0) / C; a++) if (player[v * ACROSS + a] === 2) n++;
    return n > 4;
  });
}

/** Something along a wall: from `at` on, with its back at `back`. */
const against = (kind: Thing, face: Facing, at: number, w: number, back: number): Piece => {
  const { d, h: y1 } = SIZES[kind], [c0, c1] = face[1] === '+' ? [back, back + d] : [back - d, back];
  return face[0] === 'a' ? { kind, a0: c0, a1: c1, v0: at, v1: at + w, y1, face } : { kind, a0: at, a1: at + w, v0: c0, v1: c1, y1, face };
};
/** The place in front of something, this deep. */
const before = (p: Piece, by: number): Slab => ({ a0: p.a0 - (p.face === 'a-' ? by : 0), a1: p.a1 + (p.face === 'a+' ? by : 0), v0: p.v0 - (p.face === 'v-' ? by : 0), v1: p.v1 + (p.face === 'v+' ? by : 0) });
const grownBy = (p: Slab, e: number): Slab => ({ a0: p.a0 - e, a1: p.a1 + e, v0: p.v0 - e, v1: p.v1 + e });
/** The walls that rooms end at, as opposed to those inside, which rooms end in the middle of. */
const OUTER = [NEAR, SIDE, NOTCH, PARTY[0], PARTY[1], FAR_V, -FAR_V, NOTCH_V, -NOTCH_V];

/** Puts everything that is wanted somewhere, by lot. @returns null if there was no room for something important */
function furnish(layout: Layout, { tall, ways }: Bounds, front: boolean, s: number, random: () => number): Plan | null {
  const { rooms, wanted } = layout, panes = WINDOWS_AT.filter((o) => o.s === s && o.v > PARTY[1] === front);
  const done: Piece[] = [], kept: Slab[] = []; // kept: what has to stay free
  const roomAt = (a: number, v: number, area: Rect[]) => { for (const r of area) if (a > r.u0 - 1e-6 && a < r.u1 + 1e-6 && v > r.v0 - 1e-6 && v < r.v1 + 1e-6) return true; return false; };
  const wallAt = (a: number, v: number) => { for (const q of tall) if (a > q.a0 && a < q.a1 && v > q.v0 && v < q.v1) return true; return false; };
  // Loops, as this is asked a hundred thousand times while the game starts.
  const fits = (p: Piece, keep: Slab, area: Rect[]) => {
    for (const q of kept) if (hits(p, q, -0.001)) return false;
    for (const q of done) if (hits(p, q, -0.001) || hits(keep, q, -0.001)) return false;
    for (const w of ways) if (hits(p, w)) return false;
    for (const w of tall) if (hits(p, w, -0.005) || hits(keep, w, -0.02)) return false;
    if (p.y1 > GLASS.sill) for (const o of panes) if (Math.abs((p.v0 + p.v1) / 2 - o.v) < (o.w + p.v1 - p.v0) / 2 && Math.abs(p.a1 - (o.deep ? NOTCH : SIDE)) < 0.5) return false; // not in front of a window
    return roomAt(p.a0, p.v0, area) && roomAt(p.a0, p.v1, area) && roomAt(p.a1, p.v0, area) && roomAt(p.a1, p.v1, area);
  };
  const place = (kind: Thing, area: Rect[]) => {
    const { w: [least, most], d, h, free } = SIZES[kind], pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    for (let i = 0; i < 70; i++) {
      const w = i < 35 ? least + random() * (most - least) : least, r = pick(area), face = pick(FACES), side = face[0] === 'a', plus = face[1] === '+';
      let p: Piece, keep: Slab;
      if (kind === 'coffee') { // in front of the sofa
        const q = done.find((o) => o.kind === 'sofa');
        if (!q || i) return false;
        const along = q.face[0] === 'a', out = q.face[1] === '+' ? 0.42 : -0.42;
        p = keep = { ...against(kind, q.face, (along ? q.v0 + q.v1 : q.a0 + q.a1) / 2 - w / 2, w, (along ? (out > 0 ? q.a1 : q.a0) : out > 0 ? q.v1 : q.v0) + out) };
      } else if (kind === 'table') { // with room for chairs all around
        const e = 0.75, [x, z] = side ? [d, w] : [w, d], a = r.u0 + e + random() * (r.u1 - r.u0 - x - 2 * e), v = r.v0 + e + random() * (r.v1 - r.v0 - z - 2 * e);
        p = { kind, a0: a, a1: a + x, v0: v, v1: v + z, y1: h, face };
        keep = grownBy(p, 0.5);
      } else {
        const [from, to] = side ? [r.v0 + 0.07, r.v1 - 0.07 - w] : [r.u0 + 0.07, r.u1 - 0.07 - w], snap = random(), wall = side ? (plus ? r.u0 : r.u1) : plus ? r.v0 : r.v1, back = wall + (OUTER.includes(wall) ? 0 : plus ? 0.06 : -0.06);
        if (from > to) continue;
        // Into a corner, right beside something else, or anywhere.
        let at = snap < 0.3 ? from : snap < 0.6 ? to : from + random() * (to - from);
        if (snap >= 0.6 && snap < 0.85) { const next = done.find((q) => q.face === face && within(q, r)); if (next) at = snap < 0.72 ? (side ? next.v1 : next.a1) + 0.01 : (side ? next.v0 : next.a0) - w - 0.01; }
        // There has to be a wall behind all of it.
        const behind = back + (plus ? -0.03 : 0.03), backed = (t: number) => (side ? wallAt(behind, at + w * t) : wallAt(at + w * t, behind));
        if (!backed(0.02) || !backed(0.98) || !backed(0.35) || !backed(0.65)) continue;
        p = against(kind, face, at, w, back);
        keep = before(p, free);
      }
      if (!fits(p, keep, area)) continue;
      done.push(p);
      if (kind !== 'coffee' && kind !== 'sofa') kept.push(keep);
      return true;
    }
    return false;
  };
  // What is important first, and then the rest as long as one still gets everywhere.
  for (const last of [false, true]) {
    for (const [use, ...list] of wanted) {
      const area = rooms.filter((r) => r.use === use), whole: Rect = { u0: Math.min(...area.map((r) => r.u0)), u1: Math.max(...area.map((r) => r.u1)), v0: Math.min(...area.map((r) => r.v0)), v1: Math.max(...area.map((r) => r.v1)) };
      for (const [nth, kind] of list.entries()) {
        if (spare(kind) !== last) continue;
        const was = kept.length, there = place(kind, front || use !== 'bed' ? [...area, whole] : kind === 'bed' ? [area[nth % 2]] : area); // two bedrooms: a bed in each
        if (!there && !last) return null;
        if (there && last && !reachable(layout, done, front)) { done.pop(); kept.length = was; }
      }
    }
    if (!last && !reachable(layout, done, front)) return null;
  }
  return { ...layout, spots: done.filter(isSpot), pieces: done.filter((p) => !isSpot(p)) };
}

const plans = new Map<number, Plan>();
/** Everything about a flat, by the number of its door; those of the mission are told by the number of the flat. */
export function planOf(door: number): Plan {
  if (door < FLATS) door = doorOf(FLAT_SITE, door);
  let plan = plans.get(door);
  if (plan) return plan;
  const front = isFront(door), random = seeded(door * 7919 + 31), list = LAYOUTS[+front], first = Math.floor(random() * list.length);
  for (let i = 0; !plan && i < 400; i++) {
    const { layout, bounds } = list[(first + (i > 60 ? i : 0)) % list.length];
    plan = furnish(layout, bounds, front, sideOf(door), random) ?? undefined;
  }
  if (!plan) throw new Error(`no room for the furniture of flat ${door}`);
  plans.set(door, plan);
  return plan;
}

/** Places that can be searched have numbers of their own, flat by flat, in the building of the mission. */
export const SPOTS = 8;
export const flatOf = (spot: number) => Math.floor(spot / SPOTS);
export const spotOf = (spot: number) => planOf(flatOf(spot)).spots[spot % SPOTS];

/** Is a point of a flat, or of its door, inside the walls of the building? */
export const inFlat = (u: number, v: number) => { const a = Math.abs(u), b = Math.abs(v); return a > HALL && b < FAR_V && a < (b < NOTCH_V ? NOTCH : SIDE); };
/** The number on its storey of the flat that a point is in. */
export const flatAt = (u: number, v: number) => (v > (PARTY[0] + PARTY[1]) / 2 ? 0 : 2) + (u > 0 ? 1 : 0);
const full = new Map<number, Uint8Array>();
/** Is there room for a body in this cell? @param door the flat that is meant */
export function flatOpen(door: number, u: number, v: number) {
  let cells = full.get(door);
  if (!cells) { const plan = planOf(door); full.set(door, (cells = taken(plan, [...plan.pieces, ...plan.spots], isFront(door)))); }
  return !cells[cellIn(isFront(door), Math.abs(u), v)];
}
/** The flat whose doorway a point is in, or -1. */
export function doorway(k: number, u: number, v: number) {
  const a = Math.abs(u);
  if (a < HALL - 0.3 || a > NEAR + WALL_ROOM) return -1;
  for (const front of [true, false]) if (Math.abs(v - (front ? DOOR.front : DOOR.back)) < DOOR.half) return k * PER_STOREY + (front ? 0 : 2) + (u > 0 ? 1 : 0);
  return -1;
}
/** Where one stands to search something: right in front of it, in the axes of the building. */
export function standAt(flat: number, { a0, a1, v0, v1, face }: Piece, far = 0.45): [u: number, v: number] {
  const a = face === 'a+' ? a1 + far : face === 'a-' ? a0 - far : (a0 + a1) / 2, v = face === 'v+' ? v1 + far : face === 'v-' ? v0 - far : (v0 + v1) / 2;
  return [sideOf(flat) * a, v];
}
