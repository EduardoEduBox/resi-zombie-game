import { tube } from './entrance.ts';
import type { Faces, Space } from './lowpoly.ts';
import type { Triple } from './sim/util.ts';

// What stands and hangs in the halls: each thing is built on a wall, with `a` along it, `y` up and `d` out of it, so that the
// same few shapes fit everywhere. Which hall has what is drawn by lot in src/hall.ts. Nothing here is solid, so all of it
// stays within 0.3 m of the wall, where nobody walks.

type Lot = () => number;
/** One thing: `a` is its middle and `y` the floor. */
export type Thing = (out: Faces, m: Space, a: number, y: number, lot: Lot) => void;

const POTS = ['#e6e3da', '#2b3540', '#a9623f', '#23262b', '#7d6a55', '#4d6470'], GREENS = ['#3f6b2f', '#35602c', '#557a3a', '#2c5127', '#6b8040'], BLOOMS = ['#c4202c', '#d9a531', '#d64f6d', '#e8d9c8'];
const PAPERS = ['#efeee8', '#e3c63f', '#cfdce0', '#d9b0a0', '#dfe6c8'], TIMBER = ['#6d3627', '#7b5a3c', '#4f3a2c', '#a27c52'], ART = ['#8a9a45', '#4d6b8f', '#b56a42', '#8c4a45', '#c2a24a', '#5d7a6a', '#22272b'], MATS = ['#245a35', '#a5232a', '#1f5c62', '#1a1b1d', '#6a2222', '#c8641f', '#3a2620', '#5c5a52', '#2f4a70'];
const IRON = '#8a8d8d', DARK = '#1d1e20', RED = '#a3191c', CASE = '#dfe1df', STEEL = '#8f9598', GAS = '#5b7f93', WATER = '#6fa3c9', BAG = '#1b1c1f', CARD = '#a58458', CARD_DARK = '#8a6c46', SOIL = '#3b2f26', BLUE = '#1f4d9c', RUBBER = '#26272a', LIGHT = '#ebe8df';
const FRAMES = ['#c23b32', '#2f5f9b', '#3d6b4c', '#d2cec5', '#33363a'];
/** What these colours stand for. */
export const THINGS_MADE = {
  cloth: [...MATS, BLUE, '#cfc8b4'], leaf: [...GREENS, ...BLOOMS], wood: [...TIMBER, CARD, CARD_DARK], paint: [RED, GAS, ...FRAMES, CASE, ...PAPERS, ...ART], metal: [IRON, STEEL], rubber: [DARK, BAG, RUBBER], glass: [WATER], tile: [...POTS, LIGHT], earth: [SOIL],
};

const pick = <T>(list: readonly T[], lot: Lot) => list[Math.floor(lot() * list.length)];

/** A pot with leaves that bend over: long and pointed, or many small ones. */
export function pot(out: Faces, m: Space, a: number, y: number, d: number, size: number, lot: Lot) {
  const color = pick(POTS, lot), green = pick(GREENS, lot), bloom = lot() < 0.25 ? pick(BLOOMS, lot) : null, long = lot() < 0.5, n = long ? 11 : 16, r = 0.12 * size, h = 0.21 * size;
  tube(out, m(a, y, d), m(a, y + h, d), r * 0.72, r, color, 7);
  for (let i = 0; i < 7; i++) { const p = (k: number): Triple => m(a + Math.cos(k * 0.8976) * r * 0.92, y + h - 0.015, d - Math.sin(k * 0.8976) * r * 0.92); out.tri(m(a, y + h - 0.015, d), p(i), p(i + 1), SOIL); }
  for (let i = 0; i < n; i++) {
    const t = i * 2.4 + lot() * 0.5, lean = (long ? 0.12 : 0.3) + (i % 4) * (long ? 0.13 : 0.2), l = (long ? 0.42 + lot() * 0.2 : 0.2 + lot() * 0.16) * size, w = (long ? 0.028 : 0.045) * size, c = Math.cos(t), s = Math.sin(t) * 0.75;
    const at = (k: number, e: number): Triple => { const x = Math.sin(lean * (0.5 + k)) * l * k; return m(a + c * x - s * e, y + h + Math.cos(lean * (0.5 + k)) * l * k, Math.max(0.01, d + s * x + c * e)); };
    const tip = at(1, 0), [p, q, u, v] = [at(0, -w * 0.4), at(0, w * 0.4), at(0.55, w), at(0.55, -w)], hue = bloom && i % 3 === 0 ? bloom : green;
    out.quad(p, q, u, v, green, 0.82 + (i % 3) * 0.12); out.quad(q, p, v, u, green, 0.72 + (i % 3) * 0.1); out.tri(v, u, tip, hue, 1.05); out.tri(u, v, tip, hue, 0.85);
  }
}
const plant: Thing = (out, m, a, y, lot) => pot(out, m, a, y, 0.19, 1.1 + lot() * 0.8, lot);

const picture: Thing = (out, m, a, y, lot) => {
  const w = 0.17 + lot() * 0.15, h = 0.16 + lot() * 0.14, c = y + 1.55 + lot() * 0.2, art = pick(ART, lot), other = pick(ART, lot), cut = c - h * (lot() - 0.3);
  out.box(m, a - w - 0.03, a + w + 0.03, c - h - 0.03, c + h + 0.03, 0, 0.025, pick([...TIMBER, LIGHT, DARK], lot));
  out.plate(m, a - w, a + w, c - h, cut, 0.027, art); out.plate(m, a - w, a + w, cut, c + h, 0.027, lot() < 0.5 ? '#cfdce0' : other);
  const x = a + (lot() - 0.5) * w; out.tri(m(x - w * 0.4, cut - 0.02, 0.029), m(x + w * 0.4, cut - 0.02, 0.029), m(x + w * 0.1, cut + h * 0.5, 0.029), pick(ART, lot));
};
const extinguisher: Thing = (out, m, a, y) => {
  tube(out, m(a, y + 0.9, 0.09), m(a, y + 1.36, 0.09), 0.072, 0.072, RED, 8); tube(out, m(a, y + 1.36, 0.09), m(a, y + 1.44, 0.09), 0.072, 0.025, RED, 8);
  out.box(m, a - 0.02, a + 0.02, y + 1.44, y + 1.49, 0.03, 0.15, DARK); out.plate(m, a - 0.05, a + 0.05, y + 1.05, y + 1.22, 0.166, LIGHT);
  tube(out, m(a + 0.04, y + 1.45, 0.1), m(a + 0.09, y + 1.02, 0.13), 0.012, 0.015, DARK, 4);
  out.plate(m, a - 0.1, a + 0.1, y + 1.68, y + 1.88, 0.006, RED); out.plate(m, a - 0.03, a + 0.03, y + 1.71, y + 1.84, 0.008, LIGHT);
};
/** The meters for electricity of all the flats. */
const meters: Thing = (out, m, a, y, lot) => {
  const n = 3, rows = 2 + Math.floor(lot() * 2), w = 0.17, h = 0.24, l = a - (n * w) / 2, b = y + 0.95;
  out.box(m, l - 0.05, l + n * w + 0.05, b - 0.05, b + rows * h + 0.05, 0, 0.05, CASE);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const x = l + i * w, z = b + j * h; out.box(m, x + 0.015, x + w - 0.015, z + 0.02, z + h - 0.02, 0.05, 0.09, LIGHT); out.plate(m, x + 0.04, x + w - 0.04, z + 0.12, z + 0.18, 0.092, DARK); }
  out.box(m, a - 0.02, a + 0.02, b + rows * h + 0.05, y + 2.64, 0, 0.03, IRON);
};
const mailbox: Thing = (out, m, a, y, lot) => {
  const c = pick([IRON, CASE, '#6d3627', '#4d6470'], lot), w = 0.2, h = 0.16, l = a - 2 * w, b = y + 0.95;
  out.box(m, l - 0.02, l + 4 * w + 0.02, b - 0.02, b + 4 * h + 0.02, 0, 0.14, c);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = l + i * w, z = b + j * h, bent = lot() < 0.12;
    out.plate(m, x + 0.01, x + w - 0.01, z + 0.01, z + h - 0.01, 0.144, bent ? DARK : c, bent ? 1 : 1.12); out.plate(m, x + 0.05, x + w - 0.05, z + h - 0.045, z + h - 0.03, 0.146, DARK);
    if (lot() < 0.25) out.box(m, x + 0.06, x + w - 0.05, z + h - 0.05, z + h - 0.03, 0.144, 0.2, pick(PAPERS, lot)); // post that nobody took out
  }
};
const board: Thing = (out, m, a, y, lot) => {
  const w = 0.42, h = 0.3, c = y + 1.55;
  out.box(m, a - w - 0.03, a + w + 0.03, c - h - 0.03, c + h + 0.03, 0, 0.02, pick(TIMBER, lot)); out.plate(m, a - w, a + w, c - h, c + h, 0.022, CARD);
  for (let i = 0; i < 6; i++) { const x = a - w + 0.12 + (i % 3) * 0.28 + lot() * 0.04, z = c - 0.13 + Math.floor(i / 3) * 0.27 + lot() * 0.03, t = lot() * 0.03; if (lot() < 0.8) out.quad(m(x - 0.08, z - 0.1 + t, 0.025), m(x + 0.08, z - 0.1 - t, 0.025), m(x + 0.08, z + 0.1 - t, 0.025), m(x - 0.08, z + 0.1 + t, 0.025), pick(PAPERS, lot)); }
};
const bench: Thing = (out, m, a, y, lot) => {
  const c = pick(TIMBER, lot), w = 0.5;
  for (const d of [0.03, 0.12, 0.21]) out.box(m, a - w, a + w, y + 0.42, y + 0.45, d, d + 0.07, c, true);
  for (const x of [a - w + 0.08, a + w - 0.12]) for (const d of [0.04, 0.22]) out.box(m, x, x + 0.04, y, y + 0.42, d, d + 0.04, DARK, true);
};
const bicycle: Thing = (out, m, a, y, lot) => {
  const c = pick(FRAMES, lot), s = lot() < 0.5 ? 1 : -1, at = (x: number, h: number, d = 0.14): Triple => m(a + s * x, y + h, d - h * 0.06), r = 0.31;
  for (const x of [-0.5, 0.5]) for (let i = 0; i < 12; i++) {
    const p = (k: number, q: number, d: number): Triple => { const t = (k / 12) * Math.PI * 2; return at(x + Math.cos(t) * q, r + 0.01 + Math.sin(t) * q, d); };
    const f = [p(i, r - 0.045, 0.14), p(i, r, 0.14), p(i + 1, r, 0.14), p(i + 1, r - 0.045, 0.14)] as const; out.quad(f[0], f[1], f[2], f[3], RUBBER); out.quad(f[3], f[2], f[1], f[0], RUBBER);
    if (i % 3 === 0) tube(out, at(x, r), p(i, r - 0.04, 0.14), 0.004, 0.004, STEEL, 3);
  }
  const back = at(-0.5, r), front = at(0.5, r), pedal = at(-0.08, 0.28), seat = at(-0.22, 0.78), head = at(0.36, 0.78);
  for (const [p, q] of [[back, pedal], [pedal, seat], [back, seat], [seat, head], [pedal, head], [head, front]]) tube(out, p, q, 0.017, 0.017, c, 5);
  tube(out, seat, at(-0.24, 0.9), 0.012, 0.012, STEEL, 4); tube(out, at(-0.36, 0.91), at(-0.12, 0.92), 0.05, 0.02, DARK, 5);
  tube(out, head, at(0.33, 0.96), 0.014, 0.014, STEEL, 4); tube(out, at(0.33, 0.96, 0.05), at(0.33, 0.97, 0.3), 0.013, 0.013, DARK, 4);
};
const boxes: Thing = (out, m, a, y, lot) => {
  let h = y;
  for (let i = 0; i < 1 + lot() * 2.4; i++) { const w = 0.17 + lot() * 0.08, t = 0.2 + lot() * 0.14, x = a + (lot() - 0.5) * 0.08, d = 0.26 + lot() * 0.03; out.box(m, x - w, x + w, h, h + t, 0.01, d, { s: CARD_DARK, t: CARD, f: CARD }); out.plate(m, x - 0.025, x + 0.025, h, h + t, d + 0.002, PAPERS[0]); h += t; }
};
const bags: Thing = (out, m, a, y, lot) => { for (let i = 0; i < 1 + lot() * 2; i++) { const x = a + (i - 0.5) * 0.26, r = 0.13 + lot() * 0.03, h = 0.24 + lot() * 0.1; tube(out, m(x, y, 0.15), m(x + 0.02, y + h * 0.6, 0.15), r * 0.9, r, BAG, 7); tube(out, m(x + 0.02, y + h * 0.6, 0.15), m(x, y + h, 0.15), r, 0.025, BAG, 7); tube(out, m(x, y + h, 0.15), m(x + 0.01, y + h + 0.06, 0.15), 0.02, 0.045, BAG, 5); } };
/** The blue bottles that gas and water come in. */
const gas: Thing = (out, m, a, y) => { tube(out, m(a, y + 0.02, 0.16), m(a, y + 0.36, 0.16), 0.135, 0.135, GAS, 9); tube(out, m(a, y + 0.36, 0.16), m(a, y + 0.45, 0.16), 0.135, 0.06, GAS, 9); tube(out, m(a, y + 0.45, 0.16), m(a, y + 0.55, 0.16), 0.08, 0.085, GAS, 7); };
const water: Thing = (out, m, a, y) => { tube(out, m(a, y, 0.15), m(a, y + 0.32, 0.15), 0.13, 0.13, WATER, 9); tube(out, m(a, y + 0.32, 0.15), m(a, y + 0.41, 0.15), 0.13, 0.035, WATER, 9); tube(out, m(a, y + 0.41, 0.15), m(a, y + 0.47, 0.15), 0.03, 0.03, LIGHT, 6); };
const mop: Thing = (out, m, a, y, lot) => {
  tube(out, m(a - 0.08, y, 0.16), m(a - 0.08, y + 0.24, 0.16), 0.09, 0.12, pick(['#2f5f9b', '#c23b32', '#d2cec5'], lot), 8);
  tube(out, m(a + 0.12, y + 0.1, 0.2), m(a + 0.05, y + 1.35, 0.03), 0.012, 0.012, pick(TIMBER, lot), 4); out.box(m, a, a + 0.24, y, y + 0.1, 0.16, 0.24, LIGHT, true);
};
const shoes: Thing = (out, m, a, y, lot) => {
  const c = pick(TIMBER, lot), w = 0.3; for (const h of [0.12, 0.34]) out.box(m, a - w, a + w, y + h, y + h + 0.02, 0.01, 0.27, c, true); for (const x of [a - w, a + w - 0.02]) out.box(m, x, x + 0.02, y, y + 0.4, 0.01, 0.27, c, true);
  for (let i = 0; i < 6; i++) if (lot() < 0.75) { const x = a - w + 0.09 + (i % 3) * 0.2, h = i < 3 ? 0.14 : 0.36, k = pick([DARK, ...MATS], lot); for (const e of [-0.04, 0.04]) out.box(m, x + e - 0.032, x + e + 0.032, y + h, y + h + 0.07, 0.03, 0.25, k); }
};
const chair: Thing = (out, m, a, y, lot) => { const c = pick(['#e6e3da', '#2f5f9b', ...TIMBER], lot), w = 0.2; out.box(m, a - w, a + w, y + 0.42, y + 0.45, 0.02, 0.36, c, true); out.box(m, a - w, a + w, y + 0.6, y + 0.88, 0.02, 0.045, c, true); for (const x of [a - w, a + w - 0.03]) { out.box(m, x, x + 0.03, y, y + 0.88, 0.02, 0.05, c, true); out.box(m, x, x + 0.03, y, y + 0.42, 0.33, 0.36, c, true); } };
const umbrella: Thing = (out, m, a, y, lot) => { const c = pick([DARK, ...FRAMES], lot); tube(out, m(a, y, 0.12), m(a + 0.02, y + 0.55, 0.05), 0.012, 0.045, c, 6); tube(out, m(a + 0.02, y + 0.55, 0.05), m(a + 0.03, y + 0.82, 0.03), 0.01, 0.01, TIMBER[0], 4); };

/** What fits where: how wide each thing is. */
export const ALONG: [Thing, number][] = [[bench, 1.1], [bicycle, 1.7], [plant, 0.5], [picture, 0.7], [boxes, 0.55], [chair, 0.5], [board, 1], [bags, 0.6], [picture, 0.7], [mop, 0.5], [plant, 0.5]];
export const FIRST: [Thing, number][] = [[meters, 0.65], [mailbox, 0.9], [extinguisher, 0.3]];
/** Beside the doors upstairs, and right at the window. */
export const BESIDE: Thing[] = [plant, picture, extinguisher, gas, water, shoes, bags, umbrella, boxes, picture, mop], NARROW: Thing[] = [umbrella, gas, water, bags];
export const UNDER: Thing[] = [plant, plant, boxes, chair, bags, shoes, mop, gas];
export { extinguisher, picture };

export function mat(out: Faces, u: number, v: number, y: number, w: number, d: number, lot: Lot) {
  const color = pick(MATS, lot), t = (lot() - 0.5) * 0.3, c = Math.cos(t), s = Math.sin(t), kind = lot(), at: Space = (a, h, e) => [u + a * c + e * s, y + h, v - a * s + e * c];
  out.box(at, -w / 2, w / 2, 0, 0.016, -d / 2, d / 2, color);
  // Too small to read from any distance: a row of blocks stands for the words, or stripes.
  const lie = (a0: number, a1: number, e0: number, e1: number, hue: string) => out.quad(at(a0, 0.018, e1), at(a1, 0.018, e1), at(a1, 0.018, e0), at(a0, 0.018, e0), hue);
  const across = w > d, long = across ? w : d, wide = across ? d : w, put = (p: number, q: number, e: number, f: number, hue: string) => (across ? lie(p, q, e, f, hue) : lie(e, f, p, q, hue));
  if (kind < 0.35) { for (let i = 0; i < 7; i++) if (i !== 3) put(-long * 0.36 + i * long * 0.105, -long * 0.36 + i * long * 0.105 + long * 0.07, -0.04, 0.04, '#cfc8b4'); }
  else if (kind < 0.6) for (const e of [-0.28, 0, 0.28]) put(long * e - 0.03, long * e + 0.03, -wide / 2, wide / 2, pick(MATS, lot));
}

/** A flat spot with a ragged edge, such as where paint came off. `r`: about how far it reaches. */
export function spot(out: Faces, m: Space, a: number, y: number, d: number, color: string, r: number, lot: Lot, tall = 1) {
  const n = 9, list = Array.from({ length: n }, () => r * (0.6 + lot() * 0.7)), at = (i: number) => { const t = ((i % n) / n) * Math.PI * 2; return m(a + Math.cos(t) * list[i % n], y + Math.sin(t) * list[i % n] * tall, d); };
  list.forEach((_, i) => out.tri(m(a, y, d), at(i), at(i + 1), color));
}
export const socket = (out: Faces, m: Space, a: number, y: number) => { out.box(m, a - 0.04, a + 0.04, y - 0.06, y + 0.06, 0, 0.012, LIGHT); out.plate(m, a - 0.012, a + 0.012, y - 0.02, y + 0.02, 0.014, IRON); };
/** A stocking or a wreath that was still on the door when all of this began. */
export function festive(out: Faces, m: Space, a: number, y: number, lot: Lot) {
  if (lot() < 0.5) { const c = pick([RED, '#245a35', CARD], lot); out.box(m, a - 0.055, a + 0.055, y + 1.44, y + 1.7, 0.1, 0.135, c); out.box(m, a - 0.055, a + 0.12, y + 1.34, y + 1.44, 0.1, 0.135, c); out.box(m, a - 0.065, a + 0.065, y + 1.65, y + 1.72, 0.098, 0.14, LIGHT); return; }
  for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2, r = 0.14, p = (k: number, q: number): Triple => { const e = t + k * 0.3; return m(a + Math.cos(e) * q, y + 1.56 + Math.sin(e) * q, 0.12); }; out.quad(p(-1, r - 0.05), p(-1, r + 0.05), p(1, r + 0.06), p(1, r - 0.05), i % 4 ? GREENS[3] : BLOOMS[0], 0.8 + (i % 3) * 0.15); }
}
