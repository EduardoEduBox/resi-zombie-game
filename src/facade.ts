import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { Aged, type Finish } from './weathering.ts';
import { tube } from './entrance.ts';
import { BAND, BLOCK, DOOR_WALL, OPENINGS, OUTLINE, PLAN, SHELL, TANKS, TOWER, TRANSFORMER, WINDOWS, around, floorOf, grown, lift, sideWall, slotWall } from './sim/building.ts';
import { ALCOVE, PER_STOREY, WINDOWS_AT, toSlot } from './sim/flats.ts';
import type { Triple } from './sim/util.ts';
import type { Pane } from './windows.ts';

// The outside of the building one can enter, as in the approved model. What is
// solid about it is in src/sim/building.ts, the inside in src/hall.ts.

const { hw, hl, slot, slotDepth, recess, recessDepth, roof, height: H, wall: THICK } = SHELL;
const ix = hw - recessDepth, iz = hl - slotDepth;

const RED = '#d08c84', SLATE = '#605f61', CAP = '#a89f93', SILL = '#bdb6ab', ROOF = '#877c72', TAN = '#a5947f', SIDE = '#ddd6c6', FRONT = '#d9d1c0', FRAME = '#d6d2ca';
const WALL = { f: FRONT, s: SIDE, r: '#c4bcac', b: SIDE, bs: '#8a8278', bp: RED, fs: FRONT, fw: FRONT };
const PLINTH = '#555659', PLINTH_IN = '#444547', PARAPET = '#b9ae9f';
/** The transformer: its frame, its doors and what is on them. */
const WHITEWASH = '#cdc8ba', SHEET = '#bab9af', MOSS = '#4d4f45', HOLE = '#1b1d1e', RIM = '#f4f2ea', RUST = '#70442f', PIPE = '#26282a';
/** What has aged, by its colour. The rest is as clean as on the first day. */
const FINISH: Record<string, Finish> = {
  [FRONT]: 'plaster', [SIDE]: 'plaster', [WALL.r]: 'plaster', [RED]: 'paint', [SLATE]: 'paint',
  [WHITEWASH]: 'plaster', [SHEET]: 'paint', [MOSS]: 'concrete',
  [PLINTH]: 'plinth', [PLINTH_IN]: 'plinth', [CAP]: 'concrete', [ROOF]: 'concrete', [TAN]: 'concrete', [PARAPET]: 'concrete',
};
type Kind = keyof typeof WALL;
/** What kind of wall begins at each corner of the outline: front, side, recess, back, and the slots in the front and the back. */
const KINDS: Kind[] = ['f', 's', 's', 'r', 's', 's', 'b', 'bs', 'bp', 'bs', 'b', 's', 's', 'r', 's', 's', 'f', 'fs', 'fw', 'fs'];

/** About the middle of the windows at the sides. */
export const ROWS = Array.from({ length: PLAN.storeys }, (_, k) => floorOf(k) + 1.6);
/** The red stripe between two windows: where its middle is, and half its width. */
export const STRIPE = { at: 5.78, half: 1.25 };

const plain: Space = (u, y, v) => [u, y, v];
/** A wall across the building, looking in and looking out. */
const facing = (v: number): Space => (u, y, d) => [u, y, v + d], behind = (v: number): Space => (u, y, d) => [-u, y, v - d];
/** The wall at the end of the front slot, from outside. */
const doorWall = facing(iz);
/** The sides are alike: s is 1 on the right, -1 on the left. */
export const side = (s: number, u: number): Space => (a, y, d) => [s * (u + d), y, -s * a];

/** A band around the building, from `o` to `i` metres outside the outline. */
function ring(out: Faces, o: number, i: number, y0: number, y1: number, color: (k: Kind) => string, { inner = false, bottom = false, doors = false, holes = false, slots = true } = {}) {
  const O = grown(o), I = grown(i), n = O.length;
  for (let k = 0; k < n; k++) {
    if (!slots && slotWall(k)) continue; // see slotSide()
    const j = (k + 1) % n, [a, b, r, s] = [O[k], O[j], I[k], I[j]], c = color(KINDS[k]);
    if (doors && k === DOOR_WALL) for (const h of around(b[0], y0, y1, OPENINGS)) out.plate(doorWall, h.u0, h.u1, h.y0, h.y1, o, c);
    else if (holes && sideWall(k)) { const s = Math.sign(OUTLINE[k][0]), at = [-s * a[1], -s * b[1]]; pierced(out, side(s, Math.abs(OUTLINE[k][0])), Math.min(...at), Math.max(...at), y0, y1, sideWindows(s).filter((w) => !w.slot && Math.abs(w.u - Math.abs(OUTLINE[k][0])) < 0.01), o, c); }
    else out.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], c);
    // On top, unless the gate goes through it.
    if (!(doors && k === DOOR_WALL && OPENINGS.some((h) => y1 > h.y0 && y1 < h.y1))) out.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [s[0], y1, s[1]], [r[0], y1, r[1]], c);
    else for (const h of around(b[0], y1 - 0.01, y1, OPENINGS)) out.quad([h.u0, y1, iz + o], [h.u1, y1, iz + o], [h.u1, y1, iz + i], [h.u0, y1, iz + i], c);
    if (inner) out.quad([s[0], y0, s[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [s[0], y1, s[1]], c);
    if (bottom) out.quad([r[0], y0, r[1]], [s[0], y0, s[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], c);
  }
}

/** A window of a flat: on which wall, its middle, how wide and tall it is and its panes, and the flat it belongs to. u: how far the wall is from the middle of the building. */
export interface SideWindow { m: Space; u: number; a: number; y: number; w: number; tall: number; panes: number; /** In the recess of a side. */ deep: boolean; /** Of a kitchen or bathroom, looking into a slot. */ slot: boolean; row: number; flat: number }
/** Those of one half of the building, on the wall, in its recess and in the slots. */
export const sideWindows = (s: number): SideWindow[] => ROWS.flatMap((_, row) => WINDOWS_AT.filter((o) => o.s === s).map((o) => {
  const { v, w, tall, sill, panes, out: u } = o, slot = toSlot(o);
  return { m: slot ? side(-s, -u) : side(s, u), u, a: slot ? s * v : -s * v, y: floorOf(row) + sill + tall / 2, w, tall, panes, deep: !slot && u < hw - 1, slot, row, flat: row * PER_STOREY + (v > 0 ? 0 : 2) + (s > 0 ? 1 : 0) };
}));
/** A wall with the holes for its windows, which are one above the other. */
function pierced(out: Faces, m: Space, a0: number, a1: number, y0: number, y1: number, holes: SideWindow[], d: number, color: string) {
  let at = a0;
  for (const a of [...new Set(holes.map((h) => h.a))].filter((a) => a > a0 && a < a1).sort((p, q) => p - q)) { // the other half of the side has windows too
    const column = holes.filter((h) => h.a === a).sort((p, q) => p.y - q.y), l = a - column[0].w / 2, r = a + column[0].w / 2;
    out.plate(m, at, l, y0, y1, d, color);
    let y = y0;
    for (const h of column) { out.plate(m, l, r, y, h.y - h.tall / 2, d, color); y = h.y + h.tall / 2; }
    out.plate(m, l, r, y, y1, d, color);
    at = r;
  }
  out.plate(m, at, a1, y0, y1, d, color);
}
const GAP = 0.07; // the width of a frame
/** From where to where each pane of a window goes. */
export function panesIn({ a, y, w, tall, panes: n }: Pick<SideWindow, 'a' | 'y' | 'w' | 'tall' | 'panes'>) {
  const pw = (w - GAP * (n + 1)) / n, b = y - tall / 2;
  return Array.from({ length: n }, (_, i) => { const x = a - w / 2 + GAP + i * (pw + GAP); return [x, x + pw, b + GAP, b + tall - GAP] as const; });
}
const corners = (m: Space, a: number, b: number, lo: number, hi: number, d: number): Pane => [m(a, lo, d), m(b, lo, d), m(b, hi, d), m(a, hi, d)];
/** Where light shines through the windows, for each window its panes, in the axes of the building, and the flat it belongs to. */
export const panesOf = () => [1, -1].flatMap((s) => sideWindows(s).map((w) => ({ flat: w.flat, panes: panesIn(w).map((p) => corners(w.m, ...p, 0.056)) })));

/** Only its frame. What is behind it differs from one building to the next, so that it is in src/fittings.ts. */
function window(out: Faces, { m, a, y, w, tall, slot: small, panes: n }: SideWindow) {
  const l = a - w / 2, r = a + w / 2, b = y - tall / 2, t = b + tall, d = small ? 0.03 : 0.08;
  for (const [p, q, e, f] of [[l, l + GAP, b, t], [r - GAP, r, b, t], [l + GAP, r - GAP, b, b + GAP], [l + GAP, r - GAP, t - GAP, t]]) out.plate(m, p, q, e, f, d, FRAME);
  out.quad(m(l, b, 0), m(l, b, d), m(l, t, d), m(l, t, 0), FRAME); out.quad(m(r, b, d), m(r, b, 0), m(r, t, 0), m(r, t, d), FRAME); out.quad(m(l, t, d), m(r, t, d), m(r, t, 0), m(l, t, 0), FRAME);
  for (let i = 1; i < n; i++) { const x = l + (i * (w - GAP)) / n; out.plate(m, x, x + GAP, b + GAP, t - GAP, d - 0.01, FRAME); }
  if (n === 3) out.plate(m, l + GAP, r - GAP, t - 0.3, t - 0.25, d, FRAME);
  if (small) out.box(m, l - 0.03, r + 0.03, b - 0.05, b, 0, 0.07, SILL); else out.box(m, l - 0.06, r + 0.06, b - 0.1, b, 0, 0.16, SILL); // sill
}

/** Above the gate the slot goes on to the windows of the hall, over the roof of the ground floor. */
function balcony(out: Faces) {
  const { half, outer, gateWall, balcony: { floor, kerb, top } } = PLAN, wall = facing(outer), inner = behind(gateWall);
  for (const r of around(half, floor, top, WINDOWS)) out.plate(wall, r.u0, r.u1, r.y0, r.y1, 0, WALL.fw);
  for (const h of WINDOWS) out.box(wall, -h.half - 0.05, h.half + 0.05, h.y0 - 0.07, h.y0, 0, 0.06, SILL);
  out.box(wall, -half, half, 6.36 + lift(2), 6.42 + lift(2), 0, 0.03, '#2b2c2e'); // a joint between the panels
  out.quad([-half, floor, gateWall], [half, floor, gateWall], [half, floor, outer], [-half, floor, outer], ROOF);
  out.quad([-half, top, outer], [half, top, outer], [half, top, iz], [-half, top, iz], SLATE);
  out.plate(inner, -half, half, floor, kerb, 0, WALL.fs);
  out.box(plain, -slot, slot, kerb, kerb + 0.05, gateWall - 0.04, iz + 0.05, CAP, true);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-gateWall, -outer] : [outer, gateWall], [c, d] = s < 0 ? [-half, -slot] : [slot, half], [e, f] = s < 0 ? [-iz, -gateWall] : [gateWall, iz];
    out.plate(side(-s, -half), a, b, floor, top, 0, WALL.fs);
    out.plate(side(-s, -slot), e, f, kerb, top, 0, WALL.fs);
    out.plate(inner, c, d, kerb, top, 0, WALL.fs);
  }
}

/** One side of a slot: its wall stands back at the windows of kitchen and bathroom, from the ground up to the band under the roof. s: 1 on the right, t: 1 in front. */
function slotSide(out: Faces, s: number, t: number) {
  const { v0, v1, out: back } = ALCOVE, near = side(-s, -slot), far = side(-s, -back), color = t > 0 ? WALL.fs : WALL.bs, low = 0.6, top = H - 0.15, k = s * t;
  const from = (a: number, b: number): [number, number] => [Math.min(k * a, k * b), Math.max(k * a, k * b)], mine = sideWindows(s).filter((w) => w.slot && w.a * k > 0), at = (u: number) => mine.filter((w) => w.u === u);
  pierced(out, near, ...from(iz, v0), low, BAND, at(slot), 0, color);
  pierced(out, far, ...from(v0, v1), low, BAND, at(back), 0, color);
  out.plate(near, ...from(v1, hl), low, BAND, 0, color);
  out.plate(near, ...from(iz, hl), BAND, top, 0, color);
  // The ends of the alcove, which look at each other, and what closes it at the top.
  for (const [v, way] of [[v0, t], [v1, -t]]) { const u = [s * slot, s * back].map((c) => way * c).sort((p, q) => p - q); out.plate((way > 0 ? facing : behind)(t * v), u[0], u[1], 0, BAND, 0, color); }
  const [p, q] = [Math.min(s * slot, s * back), Math.max(s * slot, s * back)], [c, d] = [Math.min(t * v0, t * v1), Math.max(t * v0, t * v1)];
  out.quad([p, BAND, c], [q, BAND, c], [q, BAND, d], [p, BAND, d], color);
  out.box(near, ...from(iz, v0), 0, low, 0, SHELL.plinth, PLINTH_IN); out.box(near, ...from(v1, hl + SHELL.plinth), 0, low, 0, SHELL.plinth, PLINTH);
  if (k > 0 && t > 0) return transformer(out);
  out.box(far, ...from(v0, v1), 0, low, 0, SHELL.plinth, PLINTH_IN);
  out.quad([p, 0.12, d], [q, 0.12, d], [q, 0.12, c], [p, 0.12, c], TAN);
}

/** The transformer under the windows on the right, after photos: three doors of sheet metal in a frame of plaster, two of them with holes to let the heat out. */
function transformer(out: Faces) {
  const { u, top, back: high, doors: { y0, y1 } } = TRANSFORMER, { v0, v1, out: back } = ALCOVE, m = side(-1, -u), l = v0 + 0.13, r = v1 - 0.14, deep = -0.045;
  out.plate(m, v0, v1, 0, y0, 0, MOSS); out.plate(m, v0, l, y0, y1, 0, WHITEWASH); out.plate(m, r, v1, y0, y1, 0, WHITEWASH); out.plate(m, v0, v1, y1, top - 0.02, 0, WHITEWASH);
  const end = (a: number, way: 1 | -1, y: number, h: number, color: string, shade: number) => { const [p, q] = way < 0 ? [deep, 0] : [0, deep]; out.quad(m(a, y, p), m(a, y, q), m(a, h, q), m(a, h, p), color, shade); };
  end(l, 1, y0, y1, WHITEWASH, 0.8); end(r, -1, y0, y1, WHITEWASH, 0.8); end(v0, -1, 0, top, WHITEWASH, 0.9); end(v1, 1, 0, top, WHITEWASH, 0.9);
  out.quad(m(l, y0, 0), m(r, y0, 0), m(r, y0, deep), m(l, y0, deep), MOSS); out.quad(m(l, y1, deep), m(r, y1, deep), m(r, y1, 0), m(l, y1, 0), WHITEWASH, 0.6);
  // The ledge over it, from which rain runs down, rises to the wall with the windows.
  out.box(m, v0, v1, top - 0.02, top + 0.04, 0, 0.05, MOSS); out.quad(m(v0, top + 0.04, 0), m(v1, top + 0.04, 0), m(v1, high, u - back), m(v0, high, u - back), MOSS, 1.1);
  const wide = (r - l - 0.49) / 2, leaves = [[l, l + 0.47], [l + 0.49, l + 0.485 + wide], [l + 0.49 + wide, r]];
  out.plate(m, l, r, y0, y1, deep - 0.012, HOLE);
  leaves.forEach(([a, b], i) => {
    out.plate(m, a, b, y0 + 0.012, y1 - 0.012, deep, SHEET, [0.98, 1.04, 1][i]);
    for (const [c, d, e, f] of [[a, a + 0.012, y0, y1], [a, b, y0 + 0.012, y0 + 0.03], [a + 0.1, b - 0.18, y1 - 0.026, y1 - 0.012], [b - 0.03, b, y0 + 0.02, y0 + 0.24]]) out.plate(m, c, d, e, f, deep + 0.002, RUST);
    if (!i) return;
    for (const x of [0.16, 0.47, 0.78]) for (const y of [0.24, 0.54, 0.88]) {
      const c = a + (b - a) * x, h = y0 + (y1 - y0) * y, corner = (w: number, k: number, d: number): Triple => { const e = [[1, 0.45], [0.5, 1], [-0.5, 1], [-1, 0.45], [-1, -0.45], [-0.5, -1], [0.5, -1], [1, -0.45]][k % 8]; return m(c + e[0] * w, h + e[1] * w * 0.84, deep + d); };
      for (const [w, d, color] of [[0.07, 0.003, RIM], [0.058, 0.006, HOLE]] as const) for (let k = 1; k < 7; k++) out.tri(corner(w, 0, d), corner(w, k, d), corner(w, k + 1, d), color);
    }
  });
  for (const a of [leaves[1][0] - 0.05, leaves[2][0] - 0.04, leaves[2][0] + 0.03]) out.box(m, a, a + 0.03, y0 + 0.55, y0 + 0.59, deep, deep + 0.03, HOLE); // where padlocks were
  out.box(m, (l + r) / 2 + 0.02, (l + r) / 2 + 0.14, y1 + 0.035, y1 + 0.08, 0, 0.008, HOLE);
  // The cable comes down the tip of the wall in a black pipe, and turns up again beside the doors.
  const w = side(-1, -slot), a = v1 + 0.08, b = v1 - 0.06, pipe = (p: Triple, q: Triple) => tube(out, p, q, 0.022, 0.022, PIPE, 5);
  pipe(w(a, BAND - 0.5, 0.03), w(a, 1.06, 0.03)); pipe(w(a, 1.06, 0.03), w(a - 0.05, 0.98, 0.05)); pipe(w(a - 0.05, 0.98, 0.05), w(b + 0.03, 0.98, 0.07)); pipe(w(b + 0.03, 0.98, 0.07), w(b, 1.06, 0.07)); pipe(w(b, 1.06, 0.07), w(b, 1.55, 0.07));
}

export const facadeShape = () => madeOf('concrete', {
  plaster: [FRONT, SIDE, WALL.r, RED, SLATE, PARAPET, WHITEWASH], paint: [FRAME, SHEET, RIM], metal: [RUST], rubber: [PIPE, HOLE],
}, buildFacade);
function buildFacade() {
  const out = new Aged(FINISH);
  // Walls, parapet, cap, plinth and paving.
  ring(out, 0, -THICK, 0.6, H - 0.15, (k) => WALL[k], { doors: true, holes: true, slots: false });
  const I = grown(-THICK);
  I.forEach((r, k) => { const s = I[(k + 1) % I.length]; out.quad([s[0], roof, s[1]], [r[0], roof, r[1]], [r[0], H - 0.15, r[1]], [s[0], H - 0.15, s[1]], PARAPET); });
  ring(out, 0.16, -0.33, H - 0.15, H, (k) => (k === 'bp' ? RED : CAP), { inner: true, bottom: true });
  ring(out, SHELL.plinth, 0, 0, 0.6, (k) => (k === 'fw' ? PLINTH_IN : PLINTH), { doors: true, slots: false });
  ring(out, 0.45, 0, 0, 0.12, () => TAN);
  for (const s of [1, -1]) for (const t of [1, -1]) slotSide(out, s, t);

  const R = grown(-0.2).map(([u, v]) => new THREE.Vector2(u, v));
  // Not under the tower, where the stairs come up.
  const { half: tw, back: t0, front: t1, top: tt, door } = TOWER, hole = [[-tw, t0], [-tw, t1], [tw, t1], [tw, t0]].map(([u, v]) => new THREE.Vector2(u, v)), all = [...R, ...hole];
  for (const f of THREE.ShapeUtils.triangulateShape(R, [hole])) {
    let [a, b, c] = f.map((i) => all[i]);
    if ((b.y - a.y) * (c.x - a.x) < (b.x - a.x) * (c.y - a.y)) [b, c] = [c, b];
    out.tri([a.x, roof, a.y], [b.x, roof, b.y], [c.x, roof, c.y], ROOF);
  }
  // The tower on the roof with its door, and the low kerbs that divide it.
  for (const s of [-1, 1]) out.plate(side(s, tw), ...(s > 0 ? [-t1, -t0] as const : [t0, t1] as const), roof, tt - 0.15, 0, SLATE);
  out.plate(behind(t0), -tw, tw, roof, tt - 0.15, 0, RED);
  for (const r of around(tw, roof, tt - 0.15, [{ half: door.half, y0: roof, y1: roof + door.height }])) out.plate(facing(t1), r.u0, r.u1, r.y0, r.y1, 0, SLATE);
  out.box(plain, -tw - 0.1, tw + 0.1, tt - 0.15, tt, t0 - 0.1, t1 + 0.1, { s: CAP, t: ROOF }, true);
  out.box(plain, -door.half - 0.35, door.half + 0.35, roof + door.height + 0.1, roof + door.height + 0.18, t1, t1 + 0.55, CAP, true);
  for (const [a, b] of [[-iz + 0.34, t0], [t1 + 0.9, iz - 0.34]]) if (b > a) out.box(plain, -0.14, 0.14, roof, roof + 0.14, a, b, { s: SLATE, t: CAP }, true);
  for (const [a, b] of [[-ix + 0.34, -tw], [tw, ix - 0.34]]) out.box(plain, a, b, roof, roof + 0.14, -0.14, 0.14, { s: SLATE, t: CAP }, true);

  // The slot with the entrance: lintel, joint, floor, and a block on either side.
  out.box(plain, -slot, slot, PLAN.balcony.top, H - 0.15, iz, iz + 0.4, WALL.fw, true);
  const { ground, porch: { v0: p0, v1: p1, low } } = PLAN;
  out.box(plain, -slot, slot, 0, low, iz, hl + 0.45, TAN, true);
  out.box(plain, -slot, slot, 0, ground, iz, p0, TAN, true); out.box(plain, -slot, slot, 0, (ground + low) / 2, p0, p1, TAN, true);
  for (const s of [-1, 1]) out.box(plain, s * BLOCK.u - BLOCK.half, s * BLOCK.u + BLOCK.half, 0, BLOCK.high, hl + 0.02, hl + 0.75, TAN, true);

  balcony(out);

  for (const s of [1, -1]) {
    const w = side(s, hw);
    for (const [a, b] of [[-hl, -recess], [recess, hl]]) out.box(w, a, b, BAND, H - 0.15, 0, 0.12, SIDE);
    for (const t of [-1, 1]) out.box(w, t * STRIPE.at - STRIPE.half, t * STRIPE.at + STRIPE.half, 0.6, BAND, 0, 0.06, RED);
    for (const o of sideWindows(s)) window(out, o);
  }
  return out.geometry();
}

/** The water tanks on the roof. */
export const tanksShape = () => madeOf('paint', { concrete: [STEP] }, buildTanks);
const STEP = '#a59d92', TANK = '#2f6f9f', TANK_LID = '#3b83b8';
function buildTanks() {
  const out = new Faces();
  for (const { u, v, r, h } of TANKS) {
    const ring = (i: number, k: number, y: number): Triple => { const a = (i * Math.PI) / 6; return [u + Math.cos(a) * r * k, roof + y, v - Math.sin(a) * r * k]; };
    for (let i = 0; i < 12; i++) {
      out.quad(ring(i, 0.88, 0.1), ring(i + 1, 0.88, 0.1), ring(i + 1, 1, h * 0.72), ring(i, 1, h * 0.72), TANK, 0.94 + 0.1 * (i % 2));
      out.quad(ring(i, 1.05, h * 0.72), ring(i + 1, 1.05, h * 0.72), ring(i + 1, 1.05, h * 0.8), ring(i, 1.05, h * 0.8), TANK_LID);
      out.quad(ring(i, 1.05, h * 0.8), ring(i + 1, 1.05, h * 0.8), ring(i + 1, 0.4, h), ring(i, 0.4, h), TANK_LID, 0.96 + 0.06 * (i % 3));
      out.tri(ring(i, 0.4, h), ring(i + 1, 0.4, h), [u, roof + h, v], TANK_LID);
    }
    out.box(plain, u - r, u + r, roof, roof + 0.1, v - r, v + r, STEP, true);
  }
  return out.geometry();
}

/** The light of the hall behind them. */
export const litShut = (): Pane[] => [corners(facing(iz - 0.12), -OPENINGS[0].half, OPENINGS[0].half, 0, OPENINGS[0].y1, 0.006), ...WINDOWS.map((h) => corners(facing(PLAN.outer - 0.06), -h.half, h.half, h.y0, h.y1, 0.006))];
