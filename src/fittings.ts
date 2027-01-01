import type * as THREE from 'three';
import { ROWS, STRIPE, panesIn, side, sideWindows, type SideWindow } from './facade.ts';
import { tube } from './entrance.ts';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { BAND, LEDGE, LEDGES, SHELL, TOWER, type Ledge } from './sim/building.ts';
import { FLATS, doorOf, enterable } from './sim/flats.ts';
import { seeded, type Triple } from './sim/util.ts';

// What the people who live there have put on the outside of the buildings, after photos: awnings, bars in front of windows,
// boxes of concrete for air conditioning, aerials and plants. The walls are the same for all buildings; this is not. Which
// building has what is drawn by lot, always the same, and nobody bumps into any of it, except for what one can climb down on: LEDGES.

const CLOTHS = [['#5d6064', '#54575b'], ['#5d6064', '#686b6f'], ['#2f5f9b', '#2a568d'], ['#3d6b4c', '#376245'], ['#8d8a83', '#7f7c76'], ['#a49b8b', '#6d6a66'], ['#7a3f3a', '#6d3833']];
const BARS = ['#e2dfd8', '#e2dfd8', '#d2cec5', '#55585a', '#7c6a58'], SLAB = '#9a9287', SLAB_LOW = '#7f786f', UNIT = '#dcd9d1', UNIT_OLD = '#c4bda9', DARK = '#33363a', GRILL = '#8f918f', AERIAL = '#9b9ea0', CORD = '#2a2a2a';
const PANES = ['#232627', '#2a2f31', '#4c5352', '#333c3e', '#1d2326'], VEILS = ['#aaa081', '#8f8a7c', '#6f7a80', '#86695c', '#a8a59c', '#59604f'];
const ZINC = ['#8e9394', '#7c8182'], RUST = '#7a5138', FRAME = '#6a6f72', WORN = '#c79a2b';
const POT = '#a9623f', LEAF = ['#4f7a36', '#3e6a33', '#6b8d3d'], BLOOM = ['#d64f6d', '#e8d9c8', '#d9a531'], LINEN = ['#c9c4bb', '#8fa3b5', '#b56a62', '#d8c78f', '#6c7f6a'];

/** A bent piece of cloth over a window, with folds and a wavy edge. */
function awning(out: Faces, m: Space, a: number, top: number, wide: number, random: () => number) {
  const [c, d] = CLOTHS[Math.floor(random() * CLOTHS.length)], w = wide + 0.28 + random() * 0.2, deep = 0.6 + random() * 0.3, tall = 0.42 + random() * 0.2, n = Math.round(w / 0.15), k = 4, torn = random() < 0.14 ? Math.floor(random() * n) : -9, y0 = top - 0.16;
  const at = (i: number, j: number): Triple => { const t = (j / k) * 1.45; return m(a - w / 2 + (i * w) / n, y0 + Math.cos(t) * tall, 0.1 + Math.sin(t) * deep); };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) if (!(Math.abs(i - torn) < 2 && j > 1)) out.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), i % 2 ? c : d, 1.05 - j * 0.05);
    if (Math.abs(i - torn) < 2) continue;
    const [p, q] = [at(i, k), at(i + 1, k)], low = 0.09 + 0.05 * (i % 2);
    out.quad([p[0], p[1] - low, p[2]], [q[0], q[1] - low, q[2]], q, p, i % 2 ? c : d, 0.86);
  }
  for (const i of [0, n]) for (let j = 0; j < k; j++) out.tri(m(a - w / 2 + (i * w) / n, y0, 0.1), at(i, j), at(i, j + 1), d, 0.8);
}
/** Bars that stand out from the wall like a cage. */
function bars(out: Faces, m: Space, a: number, y: number, wide: number, tall: number, random: () => number) {
  const color = BARS[Math.floor(random() * BARS.length)], w = wide + 0.12, lo = y - tall / 2 - 0.06, hi = y + tall / 2 + 0.04, d = 0.2 + (random() < 0.4 ? 0.16 : 0), n = Math.round(w / 0.135), t = 0.011, l = a - w / 2;
  for (let i = 0; i <= n; i++) { const x = l + (i * w) / n; out.plate(m, x - t, x + t, lo, hi, d, color, 0.94 + (i % 2) * 0.08); }
  for (const h of [lo, y - tall * 0.2, y + tall * 0.2, hi]) { out.plate(m, l - t, l + w + t, h - 0.013, h + 0.013, d + 0.006, color); for (const x of [l, l + w]) out.quad(m(x, h - 0.013, 0), m(x, h - 0.013, d), m(x, h + 0.013, d), m(x, h + 0.013, 0), color, 0.8); }
}
/** Upright bars right in front of the small windows of kitchens and bathrooms, which all have them. */
function grating(out: Faces, { m, a, y, w, tall }: SideWindow, color: string, rail: boolean) {
  const n = Math.round(w / 0.14), lo = y - tall / 2 - 0.05, hi = y + tall / 2 + 0.05, d = 0.06;
  for (let i = 0; i < n; i++) { const x = a - w / 2 + ((i + 0.5) * w) / n; out.plate(m, x - 0.009, x + 0.009, lo, hi, d, color, 0.94 + (i % 2) * 0.08); }
  for (const h of rail ? [lo + 0.03, y, hi - 0.03] : [lo + 0.03, hi - 0.03]) out.plate(m, a - w / 2 - 0.02, a + w / 2 + 0.02, h - 0.009, h + 0.009, d - 0.004, color);
}
/** Bars in front of a window, with a rack below them where washing hangs. */
function drying(out: Faces, m: Space, a: number, y: number, wide: number, tall: number, random: () => number) {
  const w = wide / 2, c = BARS[0], low = y - tall / 2 - 0.14, folds = 7, l = w * (1.2 + random() * 0.7), from = a - w + random() * (2 * w - l), cloth = LINEN[Math.floor(random() * LINEN.length)];
  for (let i = 0; i < 6; i++) { const h = y - tall * 0.42 + i * tall * 0.155; out.box(m, a - w, a + w, h, h + 0.04, 0.16, 0.19, c); }
  out.box(m, a - w - 0.03, a + w + 0.03, low, low + 0.05, 0.16, 0.26, c);
  for (let i = 0; i < folds; i++) { const x = from + (i * l) / folds, [d0, d1] = i % 2 ? [0.28, 0.18] : [0.18, 0.28]; out.quad(m(x, low - 1, d0), m(x + l / folds, low - 1, d1), m(x + l / folds, low, d1), m(x, low, d0), cloth, i % 2 ? 0.86 : 1); }
}
function cooler(out: Faces, m: Space, a: number, y: number, random: () => number) {
  const w = 0.36, tone = 0.86 + random() * 0.22;
  out.box(m, a - w, a + w, y - 0.07, y, 0, 0.5, { s: SLAB_LOW, t: SLAB }, false);
  if (random() < 0.75) out.box(m, a - w, a + w, y + 0.44, y + 0.5, 0, 0.44, { s: SLAB_LOW, t: SLAB }, false);
  if (random() < 0.35) return; // the box was built, but nobody bought the machine
  const [l, r, h] = [a - 0.3, a + 0.3, 0.38], old = random() < 0.4, c = old ? UNIT_OLD : UNIT, d = 0.46;
  out.box(m, l, r, y + 0.01, y + h, 0.08, d, { s: c, t: c }, false);
  if (old) for (let i = 0; i < 6; i++) out.plate(m, l + 0.04, r - 0.04, y + 0.06 + i * 0.05, y + 0.085 + i * 0.05, d + 0.004, GRILL, tone);
  else for (let i = 0; i < 8; i++) { const p = (k: number, q: number): Triple => m(a - 0.06 + Math.cos(k * 0.785) * q, y + 0.2 + Math.sin(k * 0.785) * q, d + 0.004); out.tri(p(i, 0.155), p(i + 1, 0.155), m(a - 0.06, y + 0.2, d + 0.004), DARK, 0.9 + (i % 2) * 0.3); }
  if (random() < 0.7) out.plate(m, a + 0.24, a + 0.262, y - 0.9 - random() * 2.4, y, 0.075, UNIT, 0.8); // its pipe down the wall
}
/** The front of a machine: a fan behind a grille, or slats on an old one. */
function machine(out: Faces, m: Space, l: number, r: number, y: number, h: number, d0: number, d1: number, random: () => number) {
  const old = random() < 0.4, c = old ? UNIT_OLD : UNIT, tone = 0.86 + random() * 0.2, a = (l + r) / 2 - 0.06, k = h * 0.4, b = y + h / 2;
  out.box(m, l, r, y, y + h, d0, d1, { s: c, t: c }, false);
  if (old) { for (let i = 0; i < 6; i++) out.plate(m, l + 0.04, r - 0.04, y + h * (0.12 + i * 0.13), y + h * (0.18 + i * 0.13), d1 + 0.004, GRILL, tone); return; }
  for (let i = 0; i < 10; i++) { const p = (n: number): Triple => m(a + Math.cos(n * 0.6283) * k, b + Math.sin(n * 0.6283) * k, d1 + 0.004); out.tri(p(i), p(i + 1), m(a, b, d1 + 0.004), DARK, 0.9 + (i % 2) * 0.3); }
}
/** Something that holds a person for a moment, drawn exactly where it is solid. A worn line of paint on its edge shows that it does. */
function ledge(out: Faces, m: Space, { s, v, y, w, d, h, kind }: Ledge, random: () => number) {
  const a = -s * v, l = a - w / 2, r = a + w / 2, low = y - h, tone = 0.9 + random() * 0.16;
  const strut = (x: number, from: number, to: number, deep: number, color: string) => { for (const [p, q] of [[x - 0.025, x + 0.025], [x + 0.025, x - 0.025]]) out.quad(m(p, from, 0.02), m(q, from, 0.02), m(q, to, deep), m(p, to, deep), color, p < q ? 1 : 0.7); };
  if (kind === 'slab') {
    out.box(m, l, r, low, y, 0, d, { s: SLAB_LOW, t: SLAB }, true);
    for (const x of [l + 0.22, r - 0.22]) for (const t of [-0.05, 0.05]) { const p = [m(x + t, low - 0.34, 0), m(x + t, low, d * 0.7), m(x + t, low, 0)] as const; if (t > 0) out.tri(p[0], p[1], p[2], SLAB_LOW, tone); else out.tri(p[1], p[0], p[2], SLAB_LOW, tone); }
  } else if (kind === 'sheet') {
    const n = Math.round(w / 0.11), at = (i: number, deep: number, under = 0): Triple => m(l + (i * w) / n, y + LEDGE.slope * (1 - deep) - under + (i % 2 ? 0 : -0.018), deep * d), rust = Math.floor(random() * n);
    for (let i = 0; i < n; i++) {
      const c = Math.abs(i - rust) < 2 ? RUST : ZINC[i % 2];
      out.quad(at(i, 1), at(i + 1, 1), at(i + 1, 0), at(i, 0), c, tone);
      out.quad(at(i, 0, 0.012), at(i + 1, 0, 0.012), at(i + 1, 1, 0.012), at(i, 1, 0.012), c, 0.6);
    }
    out.box(m, l, r, low - 0.02, low + 0.03, d - 0.07, d - 0.02, FRAME, true);
    for (const x of [l + 0.1, a, r - 0.1]) strut(x, low - 0.42, low, d - 0.05, FRAME);
  } else {
    const n = kind === 'rack' || random() < 0.6 ? 2 : 1, box = kind === 'box', wall = 0.07;
    if (box) { // concrete all round, open to the front
      out.box(m, l, r, y - wall, y, 0, d, { s: SLAB_LOW, t: SLAB }, true); out.box(m, l, r, low, low + wall, 0, d, { s: SLAB_LOW, t: SLAB }, true);
      for (const x of [l, r - wall, ...(n > 1 ? [a - wall / 2] : [])]) out.box(m, x, x + wall, low + wall, y - wall, 0, d - 0.03, { s: SLAB_LOW, t: SLAB }, false);
      out.plate(m, l + wall, r - wall, low + wall, y - wall, 0.02, DARK);
    } else {
      out.box(m, l, r, low, low + 0.05, 0, d, FRAME, true); out.box(m, l, r, y - 0.04, y, 0, d, { s: FRAME, t: GRILL }, true); // the machines carry a lid of sheet metal
      for (const x of [l + 0.08, r - 0.08]) strut(x, low - 0.45, low, d - 0.08, FRAME);
    }
    for (let i = 0; i < n; i++) {
      const p = l + (i * w) / n + 0.09, q = l + ((i + 1) * w) / n - 0.09;
      if (box && n > 1 && random() < 0.25) continue; // nobody bought that one
      machine(out, m, p, q, low + (box ? wall : 0.05), h - (box ? 2 * wall + 0.03 : 0.09), 0.1, d - (box ? 0.14 : 0.06), random);
    }
    if (random() < 0.8) out.plate(m, r - 0.2, r - 0.17, low - 0.7 - random() * 1.6, low, 0.03, UNIT, 0.8);
  }
  for (let x = l + 0.04; x < r - 0.08;) { const q = Math.min(r - 0.04, x + 0.12 + random() * 0.4); if (random() < 0.8) out.quad(m(x, y + 0.008, d + 0.004), m(q, y + 0.008, d + 0.004), m(q, y + 0.008 + (kind === 'sheet' ? 0.01 : 0), d - 0.08), m(x, y + 0.008 + (kind === 'sheet' ? 0.01 : 0), d - 0.08), WORN, 0.85 + random() * 0.25); x = q + 0.02; }
}
function plant(out: Faces, m: Space, a: number, y: number, d: number, random: () => number) {
  const r = 0.075 + random() * 0.03, bloom = random() < 0.5 && BLOOM[Math.floor(random() * 3)];
  out.box(m, a - r, a + r, y, y + 0.15, d - r, d + r, POT, true);
  for (let i = 0; i < 9; i++) { const t = i * 2.4, l = 0.13 + random() * 0.15, s = 0.035, x = Math.cos(t), z = Math.sin(t); out.tri(m(a - z * s, y + 0.14, d + x * s), m(a + z * s, y + 0.14, d - x * s), m(a + x * l, y + 0.17 + random() * 0.24, d + z * l), bloom && i % 3 === 0 ? bloom : LEAF[i % 3], 0.85 + random() * 0.3); }
}
function aerial(out: Faces, u: number, y: number, v: number, random: () => number) {
  const h = 1.5 + random() * 1.4, t = random() * 3, c = Math.cos(t), s = Math.sin(t);
  tube(out, [u, y, v], [u, y + h, v], 0.02, 0.015, AERIAL, 4);
  tube(out, [u - c * 0.6, y + h - 0.1, v - s * 0.6], [u + c * 0.6, y + h - 0.1, v + s * 0.6], 0.012, 0.012, AERIAL, 3);
  for (let i = 0; i < 6; i++) { const k = -0.55 + i * 0.22, l = 0.36 - i * 0.03; tube(out, [u + c * k + s * l, y + h - 0.1, v + s * k - c * l], [u + c * k - s * l, y + h - 0.1, v + s * k + c * l], 0.007, 0.007, AERIAL, 3); }
}
function dish(out: Faces, u: number, y: number, v: number, random: () => number) {
  const t = random() * 6, r = 0.36, n = 10, c = Math.cos(t), s = Math.sin(t), at = (i: number, k: number): Triple => { const a = (i / n) * 6.2832, p = Math.cos(a) * r * k, q = Math.sin(a) * r * k, b = k * k * 0.12 + q * 0.5; return [u + s * p + c * b * -1, y + 0.75 + q * 0.86, v - c * p + s * b * -1]; };
  tube(out, [u, y, v], [u, y + 0.75, v], 0.025, 0.025, AERIAL, 4);
  for (let i = 0; i < n; i++) out.tri(at(i, 1), at(i + 1, 1), at(0, 0), '#c9c7c1', 0.86 + (i % 3) * 0.07);
}

/** What one sees in a window that nobody looks out of: dark glass, or a curtain behind it that may be half drawn. */
function panes(out: Faces, w: SideWindow, random: () => number) {
  const dark = PANES[Math.floor(random() * PANES.length)], veil = VEILS[Math.floor(random() * VEILS.length)], closed = random() < 0.45 ? random() * 1.3 : 0, left = random() < 0.5, list = panesIn(w);
  list.forEach(([a, b, lo, hi], i) => { const share = Math.min(1, Math.max(0, closed * list.length - (left ? i : list.length - 1 - i))), cut = left ? a + (b - a) * share : b - (b - a) * share; if (share < 0.02 || share > 0.98) { out.plate(w.m, a, b, lo, hi, 0.05, share > 0.5 ? veil : dark); return; } out.plate(w.m, a, cut, lo, hi, 0.05, left ? veil : dark); out.plate(w.m, cut, b, lo, hi, 0.05, left ? dark : veil); });
}

const made = <T>(build: () => T) => madeOf('concrete', { glass: [...PANES, ...VEILS], cloth: [...CLOTHS.flat(), ...LINEN], paint: [...BARS, UNIT, UNIT_OLD, POT, DARK, WORN, '#c9c7c1'], metal: [GRILL, AERIAL, FRAME, RUST, ...ZINC], rubber: [CORD], leaf: [...LEAF, ...BLOOM] }, build);
/** What is on this building, in its axes. */
export function fittings(index: number): THREE.BufferGeometry {
  return made(() => {
    const random = seeded(4001 + index * 77), small = seeded(9001 + index * 77), out = new Faces(), { hw, recessDepth, roof, hl } = SHELL, wealth = 0.5 + random() * 0.8, fear = 0.12 + random() * 0.5;
    for (let flat = 0; flat < FLATS; flat++) {
      const to = enterable(doorOf(index, flat)) ? new Faces() : out; // one sees the rooms of those: their lots are drawn all the same, or all buildings would look different
      for (const w of [1, -1].flatMap(sideWindows)) if (w.flat === flat) panes(to, w, w.slot ? small : random);
    }
    for (const s of [1, -1]) {
      const w = side(s, hw), inside = side(s, hw - recessDepth);
      for (const w of sideWindows(s)) {
        const { m, a, y, w: wide, tall, row, deep, flat } = w;
        if (w.slot) { grating(out, w, BARS[Math.floor(small() * BARS.length)], small() < 0.4); continue; }
        const lived = enterable(doorOf(index, flat)), dries = !lived && deep && row > 0 && random() < 0.3; // one looks out of these windows, so nothing is in front of them
        if (dries) drying(out, m, a, y, wide, tall, random);
        else if (!lived && random() < (row === 0 ? 0.88 : fear)) bars(out, m, a, y, wide, tall, random);
        const over = LEDGES[index].some((l) => l.s === s && l.row === row && !deep && Math.abs(-s * l.v - a) < 1) ? 1 : random();
        if (over < 0.3 * wealth) awning(out, m, a, y + tall / 2, wide, random);
        else if (over < 0.3 * wealth + 0.1) out.box(m, a - wide / 2 - 0.15, a + wide / 2 + 0.15, y + tall / 2 + 0.06, y + tall / 2 + 0.13, 0, 0.5 + random() * 0.2, { s: SLAB_LOW, t: SLAB });
        if (random() < 0.12) for (let i = 0; i < 1 + random() * 2; i++) plant(out, m, a - wide * 0.3 + i * 0.3, y - tall / 2, 0.1, random);
      }
      // A column of boxes on each red stripe, not all at the same height.
      for (const a of [-STRIPE.at, STRIPE.at]) { const x = a + (random() - 0.5) * 1.7; for (const y of ROWS) { const h = y - 0.35 + (random() - 0.5) * 0.5; if (random() < 0.45 + wealth * 0.35 && !LEDGES[index].some((l) => l.s === s && Math.abs(-s * l.v - a) < 1 && l.y > h - 0.2 && l.y - l.h < h + 1.2)) cooler(out, w, x + (random() - 0.5) * 0.24, h, random); } }
      // The way down, and where it begins on the parapet.
      for (const l of LEDGES[index]) if (l.s === s) {
        ledge(out, w, l, random);
        if (l.row === ROWS.length - 1) for (let i = 0; i < 5; i++) { const x = -s * l.v - 0.75 + i * 0.3 + random() * 0.05; out.quad(w(x, SHELL.height + 0.008, 0.13), w(x + 0.22, SHELL.height + 0.008, 0.13), w(x + 0.22, SHELL.height + 0.008, -0.1 - random() * 0.18), w(x, SHELL.height + 0.008, -0.1 - random() * 0.18), WORN, 0.8 + random() * 0.3); }
      }
      if (random() < 0.45) { // washing on a line from wall to wall of the recess
        const y = ROWS[2 + Math.floor(random() * 2)] - 0.75; for (let a = -1.9; a < 1.8;) { const l = 0.3 + random() * 0.35, h = 0.4 + random() * 0.45; if (random() < 0.72) out.quad(inside(a, y - h, 0.5), inside(a + l, y - h * (0.9 + random() * 0.15), 0.52), inside(a + l, y, 0.5), inside(a, y, 0.5), LINEN[Math.floor(random() * LINEN.length)], 0.9 + random() * 0.2); a += l + 0.06; }
        tube(out, inside(-2.3, y + 0.03, 0.5), inside(2.3, y, 0.5), 0.008, 0.008, CORD, 3);
      }
      for (let i = 0; i < 3; i++) if (random() < 0.7) { const a = (random() < 0.5 ? -1 : 1) * (2.45 + random() * 0.25), y = 2 + random() * 6; out.plate(w, a, a + 0.014, y, BAND, 0.012, CORD); } // cables that somebody led down the wall
    }
    const { half, back, front } = TOWER;
    for (let i = 0; i < 2 + random() * 3; i++) { const u = (random() < 0.5 ? -1 : 1) * (half + 1.2 + random() * 3), v = (random() < 0.5 ? back - 0.6 - random() * 2 : front + 1.2 + random() * 2.4); if (Math.abs(v) < hl - 1) (random() < 0.7 ? aerial : dish)(out, u, roof, v, random); }
    return out.geometry();
  });
}
