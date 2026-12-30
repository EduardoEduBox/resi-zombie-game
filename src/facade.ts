import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { Aged, type Finish } from './weathering.ts';
import { DOOR_WALL, OPENINGS, PLAN, SHELL, STEEL, TANKS, TOWER, WINDOWS, around, grown, innerRim, level, lift, without, type Edge, type Rect, type Rim } from './sim/building.ts';
import type { Triple } from './sim/util.ts';
import type { Pane } from './windows.ts';

// The outside of the building one can enter, as in the approved model, and the ground of its lot. What is
// solid about it is in src/sim/building.ts, the inside in src/hall.ts.

const { hw, hl, slot, slotDepth, recess, recessDepth, roof, height: H, wall: THICK } = SHELL;
const ix = hw - recessDepth, iz = hl - slotDepth;

const RED = '#9a4d50', SLATE = '#605f61', CAP = '#a89f93', SILL = '#bdb6ab', ROOF = '#877c72', TAN = '#a5947f', SIDE = '#d2cac0', FRAME = '#d6d2ca';
const GLASS = '#232627', GREY = '#4c5352', TEAL = '#333c3e', CREAM = '#aaa081'; // what can be seen in the windows
const WALL = { f: '#cec3b7', s: SIDE, r: '#a8a099', b: SIDE, bs: '#74706d', bp: RED, fs: '#74706d', fw: '#555557' };
const PLINTH = '#555659', PLINTH_IN = '#444547', PARAPET = '#b9ae9f';
/** What has aged, by its colour. The rest is as clean as on the first day. */
const FINISH: Record<string, Finish> = {
  [WALL.f]: 'plaster', [SIDE]: 'plaster', [WALL.r]: 'plaster', [RED]: 'paint', [SLATE]: 'paint', [WALL.fs]: 'paint', [WALL.fw]: 'paint',
  [PLINTH]: 'plinth', [PLINTH_IN]: 'plinth', [CAP]: 'concrete', [ROOF]: 'concrete', [TAN]: 'concrete', [PARAPET]: 'concrete',
};
type Kind = keyof typeof WALL;
/** What kind of wall begins at each corner of the outline: front, side, recess, back, and the slots in the front and the back. */
const KINDS: Kind[] = ['f', 's', 's', 'r', 's', 's', 'b', 'bs', 'bp', 'bs', 'b', 's', 's', 'r', 's', 's', 'f', 'fs', 'fw', 'fs'];

const ROWS = [2.34, 5.07, 7.76, 10.44].map((y, k) => y + lift(k)), BAND = 11.4 + lift(4), TALL = 1.28; // middle of the windows at the sides, and their height

const plain: Space = (u, y, v) => [u, y, v];
/** A wall across the building, looking in and looking out. */
const facing = (v: number): Space => (u, y, d) => [u, y, v + d], behind = (v: number): Space => (u, y, d) => [-u, y, v - d];
/** The wall at the end of the front slot, from outside. */
const doorWall = facing(iz);
/** The sides are alike: s is 1 on the right, -1 on the left. */
const side = (s: number, u: number): Space => (a, y, d) => [s * (u + d), y, -s * a];

/** A band around the building, from `o` to `i` metres outside the outline. */
function ring(out: Faces, o: number, i: number, y0: number, y1: number, color: (k: Kind) => string, { inner = false, bottom = false, doors = false } = {}) {
  const O = grown(o), I = grown(i), n = O.length;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, [a, b, r, s] = [O[k], O[j], I[k], I[j]], c = color(KINDS[k]);
    if (doors && k === DOOR_WALL) for (const h of around(b[0], y0, y1, OPENINGS)) out.plate(doorWall, h.u0, h.u1, h.y0, h.y1, o, c);
    else out.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], c);
    // On top, unless the gate goes through it.
    if (!(doors && k === DOOR_WALL && OPENINGS.some((h) => y1 > h.y0 && y1 < h.y1))) out.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [s[0], y1, s[1]], [r[0], y1, r[1]], c);
    else for (const h of around(b[0], y1 - 0.01, y1, OPENINGS)) out.quad([h.u0, y1, iz + o], [h.u1, y1, iz + o], [h.u1, y1, iz + i], [h.u0, y1, iz + i], c);
    if (inner) out.quad([s[0], y0, s[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [s[0], y1, s[1]], c);
    if (bottom) out.quad([r[0], y0, r[1]], [s[0], y0, s[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], c);
  }
}

type Window = [wall: Space, middle: number, y: number, width: number, panes: string[]];
/** The windows of one side, on the wall and in its recess. */
function sideWindows(s: number): Window[] {
  const w = side(s, hw), c = side(s, ix), D = GLASS, G = GREY, T = TEAL, C = CREAM;
  return ROWS.flatMap((y, r): Window[] => {
    const top = r === 3;
    return [
      [w, -7.64, y, 1.27, top ? [D, T] : [G, D]], [w, -3.29, y, 1.13, r === 1 ? [C, C] : [G, G]], [c, -1.14, y, 1.85, [D, D, D]],
      [c, 1.46, y, 1.36, [D, D]], [w, 3.27, y, 1.09, [D, D]], [w, 7.63, y, 1.28, top ? [T, T] : [D, G]],
    ];
  });
}
/** From where to where each pane goes. */
function panesIn(a: number, y: number, w: number, n: number) {
  const gap = 0.07, pw = (w - gap * (n + 1)) / n, b = y - TALL / 2;
  return Array.from({ length: n }, (_, i) => { const x = a - w / 2 + gap + i * (pw + gap); return [x, x + pw, b + gap, b + TALL - gap] as const; });
}
const corners = (m: Space, a: number, b: number, lo: number, hi: number, d: number): Pane => [m(a, lo, d), m(b, lo, d), m(b, hi, d), m(a, hi, d)];
/** Where light shines through the windows, for each window its panes, in the axes of the building. */
export const panesOf = () => [1, -1].flatMap((s) => sideWindows(s).map(([m, a, y, w, panes]) => panesIn(a, y, w, panes.length).map((p) => corners(m, ...p, 0.106))));

function window(out: Faces, m: Space, a: number, y: number, w: number, panes: string[]) {
  const l = a - w / 2, b = y - TALL / 2, n = panes.length;
  out.box(m, l, l + w, b, b + TALL, 0, 0.08, FRAME);
  panesIn(a, y, w, n).forEach((p, i) => out.plate(m, ...p, 0.1, panes[i]));
  if (n === 3) out.box(m, l, l + w, b + TALL - 0.24, b + TALL - 0.19, 0.09, 0.12, FRAME);
  out.box(m, l - 0.06, l + w + 0.06, b - 0.1, b, 0, 0.16, SILL); // sill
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

export const facadeShape = () => madeOf('concrete', {
  plaster: [WALL.f, SIDE, WALL.r, RED, SLATE, WALL.fs, WALL.fw, PARAPET], paint: [FRAME], glass: [GLASS, GREY, TEAL, CREAM], cloth: ['#8f8d8a', '#a19e9a'],
}, buildFacade);
function buildFacade() {
  const out = new Aged(FINISH);
  // Walls, parapet, cap, plinth and paving.
  ring(out, 0, -THICK, 0.6, H - 0.15, (k) => WALL[k], { doors: true });
  const I = grown(-THICK);
  I.forEach((r, k) => { const s = I[(k + 1) % I.length]; out.quad([s[0], roof, s[1]], [r[0], roof, r[1]], [r[0], H - 0.15, r[1]], [s[0], H - 0.15, s[1]], PARAPET); });
  ring(out, 0.16, -0.33, H - 0.15, H, (k) => (k === 'bp' ? RED : CAP), { inner: true, bottom: true });
  ring(out, SHELL.plinth, 0, 0, 0.6, (k) => (k === 'fw' ? PLINTH_IN : PLINTH), { doors: true });
  ring(out, 0.45, 0, 0, 0.12, () => TAN);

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
  for (const [a, b] of [[-iz + 0.34, t0], [t1 + 0.9, iz - 0.34]]) out.box(plain, -0.14, 0.14, roof, roof + 0.14, a, b, { s: SLATE, t: CAP }, true);
  for (const [a, b] of [[-ix + 0.34, -tw], [tw, STEEL.over - 0.1]]) out.box(plain, a, b, roof, roof + 0.14, -0.14, 0.14, { s: SLATE, t: CAP }, true);

  // The slot with the entrance: lintel, joint, floor, and a block on either side.
  out.box(plain, -slot, slot, PLAN.balcony.top, H - 0.15, iz, iz + 0.4, WALL.fw, true);
  out.box(plain, -slot, slot, 0, 0.06, iz, hl + 0.45, TAN, true);
  for (const s of [-1, 1]) out.box(plain, s * 1.21 - 0.49, s * 1.21 + 0.49, 0, 0.3, hl + 0.02, hl + 0.75, TAN, true);

  balcony(out);

  for (const s of [1, -1]) {
    const w = side(s, hw), c = side(s, ix);
    for (const [a, b] of [[-hl, -recess], [recess, hl]]) out.box(w, a, b, BAND, H - 0.15, 0, 0.12, SIDE);
    for (const a of [-5.43, 5.41]) out.box(w, a - 1.575, a + 1.575, 0.6, BAND, 0, 0.06, RED);
    for (const [m, a, y, wide, panes] of sideWindows(s)) window(out, m, a, y, wide, panes);
    if (s > 0) continue; // the steel stairs stand there
    // The barred window with washing hung out below it.
    for (let i = 0; i < 6; i++) { const y = ROWS[1] - 0.52 + i * 0.19; out.box(c, -2.03, -0.25, y, y + 0.05, 0.16, 0.2, FRAME); }
    const hung = lift(1);
    out.box(c, -2.1, -0.18, 4.3 + hung, 4.36 + hung, 0.16, 0.26, FRAME);
    const folds = 8, da = 1.83 / folds;
    for (let i = 0; i < folds; i++) {
      const a = -2.05 + i * da, [d0, d1] = i % 2 ? [0.28, 0.18] : [0.18, 0.28];
      out.quad(c(a, 3.2 + hung, d0), c(a + da, 3.2 + hung, d1), c(a + da, 4.32 + hung, d1), c(a, 4.32 + hung, d0), i % 2 ? '#8f8d8a' : '#a19e9a');
    }
  }
  return out.geometry();
}

const EARTH = '#a08a6e', GREENS = ['#4c5a30', '#57663a', '#434f2b'];

/** The ground of the lots, up to where the scan goes on. Where that has only treetops, a hedge closes the gap below them. */
export const groundShape = (edges: Edge[]) => madeOf('earth', { leaf: GREENS }, () => buildGround(edges));
function buildGround(edges: Edge[]) {
  const out = new Faces(), noise = (i: number) => 0.93 + 0.14 * Math.abs(Math.sin(i * 12.9898) % 1);
  for (const { lot, rect, rim } of edges) {
    const at = (u: number, y: number, v: number) => lot.site.toWorld(u, y, v), { u0, u1, v0, v1 } = level(rect);
    // Under it all, for the gaps where the scan had a tree but no ground. Only to be seen: it would lower the ground of the navigation.
    out.quad(at(rect.u0 - 1.3, -0.35, rect.v1 + 1.3), at(rect.u1 + 1.3, -0.35, rect.v1 + 1.3), at(rect.u1 + 1.3, -0.35, rect.v0 - 1.3), at(rect.u0 - 1.3, -0.35, rect.v0 - 1.3), '#87735a');
    // In squares, as one large flat face would stand out against the scan. Never twice in the same place, or it would flicker.
    const nu = Math.max(1, Math.round((u1 - u0) / 2.3)), nv = Math.max(1, Math.round((v1 - v0) / 2.3)), before = lot.rects.slice(0, lot.rects.indexOf(rect)).map(level);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const square: Rect = { u0: u0 + ((u1 - u0) * i) / nu, u1: u0 + ((u1 - u0) * (i + 1)) / nu, v0: v0 + ((v1 - v0) * j) / nv, v1: v0 + ((v1 - v0) * (j + 1)) / nv };
      for (const r of before.reduce((left, b) => left.flatMap((l) => without(l, b)), [square])) {
        const a = at(r.u0, 0, r.v1), b = at(r.u1, 0, r.v1), c = at(r.u1, 0, r.v0), d = at(r.u0, 0, r.v0);
        out.tri(a, b, c, EARTH, noise(i * 31 + j * 7));
        out.tri(a, c, d, EARTH, noise(i * 17 + j * 13 + 5));
      }
    }
    rim.forEach((p, i) => {
      const n = (i + 1) % rim.length, q = rim[n], [pu, pv] = innerRim(p, rect), [qu, qv] = innerRim(q, rect), flat = !p.low && !q.low ? -0.01 : 0; // under the squares
      out.quad(at(p.u, p.low + flat, p.v), at(pu, flat, pv), at(qu, flat, qv), at(q.u, q.low + flat, q.v), EARTH, noise(i));
      if (p.high === p.low && q.high === q.low) return;
      // Rough like foliage: every corner juts out by another bit, but the lowest and the highest.
      const rows = 6, leaf = (r: Rim, m: number, j: number): Triple => {
        const [iu, iv] = innerRim(r, rect), k = j % rows ? 0.75 * Math.abs(Math.sin(m * 7.3 + j * 4.1)) : 0;
        return at(r.u + (iu - r.u) * k, r.low + ((r.high - r.low) * j) / rows, r.v + (iv - r.v) * k);
      };
      for (let j = 0; j < rows; j++) {
        const a = leaf(p, i, j), b = leaf(q, n, j), c = leaf(q, n, j + 1), d = leaf(p, i, j + 1);
        out.tri(a, b, c, GREENS[(i + j) % 3], noise(i * 3 + j));
        out.tri(a, c, d, GREENS[(i + j * 2 + 1) % 3], noise(i * 5 + j));
      }
    });
  }
  return out.geometry();
}

/** Steel stairs in the recess on the right, and what stands on the roof. */
export const steelShape = () => madeOf('metal', { concrete: [STEP], paint: [RAIL, TANK, TANK_LID] }, buildSteel);
const RAIL = '#8b3a2c', BEAM = '#4a4e52', GRATE = '#6b7074', STEP = '#a59d92', TANK = '#2f6f9f', TANK_LID = '#3b83b8';
function buildSteel() {
  const out = new Faces(), { u0, u1, mid: m, v0, v1, turns, rise, top, rail, over } = STEEL, edge = ix - 0.33, steps = 8, deep = (2 * v0) / steps;
  /** Sheet metal under a handrail, from one point to another along v. `lift` over the steps, so that dirt and light fall through. */
  const railing = (u: number, a: number, ya: number, b: number, yb: number) => {
    const w = 0.02, at = (v: number, h: number, d: number): Triple => [u + d, (v === a ? ya : yb) + h, v];
    for (const [h0, h1, color, t] of [[0.12, rail - 0.12, RAIL, w], [rail - 0.05, rail, BEAM, 0.032]] as const) for (const s of [-1, 1]) {
      const q = [at(a, h0, s * t), at(b, h0, s * t), at(b, h1, s * t), at(a, h1, s * t)] as const;
      if ((b > a) === (s < 0)) out.quad(q[0], q[1], q[2], q[3], color); else out.quad(q[1], q[0], q[3], q[2], color);
      if (s > 0) for (const [h, up] of [[h1, true], [h0, false]] as const) { const p = [at(a, h, t), at(b, h, t), at(b, h, -t), at(a, h, -t)] as const; if ((b > a) === up) out.quad(p[0], p[1], p[2], p[3], color); else out.quad(p[1], p[0], p[3], p[2], color); }
    }
    for (const [v, y] of [[a, ya], [b, yb]]) out.box(plain, u - 0.03, u + 0.03, y, y + rail, v - 0.03, v + 0.03, BEAM, true);
  };
  const across = (v: number, a: number, b: number, y: number) => { out.box(plain, a, b, y + 0.12, y + rail - 0.12, v - 0.02, v + 0.02, RAIL, true); out.box(plain, a, b, y + rail - 0.05, y + rail, v - 0.032, v + 0.032, BEAM, true); };
  const landing = (y: number, a: number, b: number) => { out.box(plain, u0, u1, y - 0.07, y, a, b, { s: BEAM, t: GRATE }, true); };
  /** A flight along v; `to` is 1 towards the front. */
  const flight = (a: number, b: number, y: number, to: 1 | -1) => {
    for (let i = 0; i < steps; i++) { const w = -to * v0 + to * i * deep, h = y + ((i + 0.5) * rise) / steps; out.box(plain, a + 0.04, b - 0.04, h - 0.035, h + 0.01, Math.min(w, w + to * deep), Math.max(w, w + to * deep), { s: BEAM, t: GRATE }, true); }
    for (const u of [a + 0.02, b - 0.02]) for (const s of [-1, 1]) { // the beams they lie on
      const p: Triple[] = [[u + s * 0.02, y - 0.16, -to * v0], [u + s * 0.02, y + rise - 0.16, to * v0], [u + s * 0.02, y + rise + 0.04, to * v0], [u + s * 0.02, y + 0.04, -to * v0]];
      if ((to > 0) === (s < 0)) out.quad(p[0], p[1], p[2], p[3], BEAM); else out.quad(p[1], p[0], p[3], p[2], BEAM);
    }
  };
  for (let k = 0; k < turns; k++) {
    const y = 2 * rise * k, h = y + rise, n = h + rise;
    flight(m, u1, y, -1); flight(u0, m, h, 1); landing(h, -v1, -v0); landing(n, v0, v1);
    railing(u1, v0, y, -v0, h); railing(u1, -v0, h, -v1, h); railing(u1, v0, n, v1, n); railing(m, v0, y, -v0, h); railing(m, -v0, h, v0, n);
    across(-v1, hw, u1, h); across(v1, hw, u1, n);
  }
  across(v0, m, u1, top);
  for (const [u, v] of [[u1, -v1], [u1, -v0], [u1, v0], [u1, v1], [u0, -v0], [u0, v0]]) out.box(plain, u - 0.06, u + 0.06, 0, top, v - 0.06, v + 0.06, BEAM, true);
  out.box(plain, u0, u1 + 0.35, -0.1, 0.02, v0 - 0.1, v1 + 0.1, STEP, true);
  // Closed below, so that nobody hides there.
  for (let i = 0; i < 12; i++) { const a = -v1 + (i * (v1 + v0)) / 12, b = a + (v1 + v0) / 12 - 0.03, h = Math.min(rise, rise * (v0 - b) / (2 * v0)) - 0.05; if (h > 0.05) out.box(plain, u1 - 0.02, u1 + 0.02, 0, h, a, b, i % 5 === 3 ? BEAM : GRATE, true); }
  out.box(plain, u0, m, 0, 2 * rise - 0.08, v0 - 0.02, v0 + 0.02, GRATE, true); out.box(plain, ix, u1, 0, rise - 0.08, -v1 - 0.02, -v1 + 0.02, GRATE, true);
  // Over the parapet and down again.
  out.box(plain, edge, u0, top - 0.06, top, v0, v1, { s: BEAM, t: GRATE }, true);
  for (let i = 0; i < 3; i++) { const h = ((top - roof) * (i + 0.6)) / 3, w = (edge - over) / 3; out.box(plain, over + i * w, over + (i + 1) * w, roof, roof + h, v0, v1, STEP, true); }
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

/** What closes the gate and the windows of the hall while nobody is close enough to look in. */
export const shutShape = () => madeOf('glass', {}, buildShut);
function buildShut() {
  const out = new Faces(), dark = '#1c2126', g = OPENINGS[0];
  out.plate(facing(iz - 0.12), -g.half, g.half, 0, g.y1, 0, dark);
  out.plate(facing(TOWER.front - 0.1), -TOWER.door.half, TOWER.door.half, roof, roof + TOWER.door.height, 0, dark);
  for (const h of WINDOWS) out.plate(facing(PLAN.outer - 0.06), -h.half, h.half, h.y0, h.y1, 0, dark);
  return out.geometry();
}
/** The light of the hall behind them. */
export const litShut = (): Pane[] => [corners(facing(iz - 0.12), -OPENINGS[0].half, OPENINGS[0].half, 0, OPENINGS[0].y1, 0.006), ...WINDOWS.map((h) => corners(facing(PLAN.outer - 0.06), -h.half, h.half, h.y0, h.y1, 0.006))];
