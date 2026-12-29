import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { bunch, tube, wire } from './entrance.ts';
import { BALL } from './sim/ball.ts';
import { BIKES, BLOSSOMS, CASUARINAS, COURT, GOAL, GOALS, INSET, MIDDLE, NET, NET_POSTS, ROAD_POLES, ROAD_SIDES, WALLS, WALL_H, type Casuarina } from './sim/court.ts';
import type { Heights, P2 } from './sim/entrance.ts';
import { seeded, type Triple } from './sim/util.ts';

// Draws the sports court and what stands along the road beside it, after photos. Measures are in src/sim/court.ts.

const POST = '#3f6b4c', GOAL_WHITE = '#d9d8d0', BARK = ['#75604f', '#836a55', '#655143'], NEEDLES = ['#6f8360', '#7e9169', '#627655', '#8b9b72'], SLAB = '#9b968b', RAW = '#a4684a';
const POLE = '#8f8c86', LIME = '#dcd9d0', LAMP = '#d8dadb', STEEL = '#8d9396', TYRE = '#232326', RED = '#b8432c', DARK = '#1f2124', SEAT = '#2a2528', YELLOW = '#c99a2b', ROPE = '#8b7a5c', GREEN = ['#3f5f2c', '#4a6d33', '#35522a'], PETAL = '#e9e7dc';
const plain: Space = (u, y, v) => [u, y, v];

/** A tree with thin grey-green needles that hang down in tufts. The trunk leans, forks and bends. */
function casuarina(out: Faces, near: [Faces, Faces], far: Faces, g: Heights, { at: [u, v], r, h, lean }: Casuarina, random: () => number) {
  const y = g(u, v), shake = (k: number) => (random() - 0.5) * k, bark = () => BARK[Math.floor(random() * BARK.length)];
  // It stands on its roots.
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + random(), d = r * (2.2 + random() * 1.3); tube(out, [u + Math.cos(a) * d, y - 0.06, v + Math.sin(a) * d], [u + Math.cos(a) * r * 0.4, y + 0.42, v + Math.sin(a) * r * 0.4], r * 0.25, r * 0.6, bark(), 5); }
  const tuft = ([x, k, z]: Triple, size: number) => {
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4 + random(), out0 = size * (0.15 + random() * 0.6), hang = size * (0.35 + random() * 0.85), from: Triple = [x + shake(size * 0.9), k + shake(size * 0.6), z + shake(size * 0.9)];
      const c = Math.cos(a), s = Math.sin(a), w = 0.018 + random() * 0.022, mid: Triple = [from[0] + c * out0 * 0.7, from[1] + size * 0.12, from[2] + s * out0 * 0.7], tip: Triple = [from[0] + c * out0, from[1] - hang, from[2] + s * out0], color = NEEDLES[Math.floor(random() * NEEDLES.length)], shade = 0.8 + random() * 0.4;
      near[i % 2].tri(from, [mid[0] - s * w, mid[1], mid[2] + c * w], [mid[0] + s * w, mid[1], mid[2] - c * w], color, shade);
      near[i % 2].tri([mid[0] - s * w * 1.6, mid[1], mid[2] + c * w * 1.6], tip, [mid[0] + s * w * 1.6, mid[1], mid[2] - c * w * 1.6], color, shade * 0.92);
      if (i % 2) far.tri([from[0] - s * w * 1.6, from[1], from[2] + c * w * 1.6], tip, [mid[0] + s * w * 3.4, mid[1], mid[2] - c * w * 3.4], color, shade * 0.95); // from afar one does for two
    }
  };
  /** A bough that bends as it goes, and gives off thinner ones. */
  const bough = (from: Triple, way: Triple, long: number, thick: number, level: number) => {
    let p = from; const n = level ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const to: Triple = [p[0] + (way[0] * long) / n + shake(long * 0.1), p[1] + (way[1] * long) / n + shake(long * 0.04), p[2] + (way[2] * long) / n + shake(long * 0.1)];
      tube(out, p, to, thick * (1 - (i / n) * 0.55), thick * (1 - ((i + 1) / n) * 0.55), bark(), level > 1 ? 4 : 6);
      if (level < 2 && (level || i > 0)) for (let k = 0; k < (level ? 1 : 2); k++) { const a = random() * 6.283; bough(to, [Math.cos(a) * 0.85 + way[0] * 0.4, 0.35 + random() * 0.4, Math.sin(a) * 0.85 + way[2] * 0.4], long * (0.4 + random() * 0.2), thick * 0.4, level + 1); }
      if (level) tuft(to, 0.75 + random() * 0.55);
      p = to;
    }
    tuft(p, 1 + random() * 0.4);
  };
  const fork: Triple = [u + lean[0] * 0.18, y + 1.7 + random() * 0.8, v + lean[1] * 0.18], up = h - (fork[1] - y);
  tube(out, [u, y + 0.1, v], [u + lean[0] * 0.05 + shake(0.08), y + 0.9, v + lean[1] * 0.05], r * 1.25, r, BARK[1], 8);
  tube(out, [u + lean[0] * 0.05, y + 0.85, v + lean[1] * 0.05], fork, r * 1.02, r * 0.86, BARK[0], 8);
  bough(fork, [lean[0] / up, 0.95, lean[1] / up], up, r * 0.72, 0);
  bough(fork, [-lean[0] * 0.35 + 0.25, 0.8, lean[1] * 0.5 - 0.3], up * 0.72, r * 0.55, 0);
  if (random() < 0.45) tube(out, [u - 0.55, y - 0.1, v + 0.3], [u - 0.6, y + 0.38, v + 0.32], r * 0.62, r * 0.55, BARK[2], 7), tube(out, [u - 0.6, y + 0.38, v + 0.32], [u - 0.6, y + 0.42, v + 0.32], r * 0.55, 0.01, BARK[1], 7); // a stump of what grew beside it
}

function bike(out: Faces, g: Heights, at: P2, turn: number, red: boolean) {
  const y = g(...at), c = Math.cos(turn), s = Math.sin(turn), tilt = 0.12, m = (a: number, h: number, d: number): Triple => [at[0] + a * c - (d + h * tilt) * s, y + h, at[1] + a * s + (d + h * tilt) * c], paint = red ? RED : DARK;
  const rod = (a: Triple, b: Triple, r: number, color: string, n = 5) => tube(out, m(...a), m(...b), r, r, color, n);
  for (const a of [-0.65, 0.65]) {
    const p = (i: number, r: number, d: number) => m(a + Math.cos(i * 0.5236) * r, 0.3 + Math.sin(i * 0.5236) * r, d);
    for (let i = 0; i < 12; i++) { out.quad(p(i, 0.3, -0.05), p(i + 1, 0.3, -0.05), p(i + 1, 0.3, 0.05), p(i, 0.3, 0.05), TYRE); for (const d of [-0.05, 0.05]) out.quad(p(i, 0.3, d), p(i + 1, 0.3, d), p(i + 1, 0.21, d), p(i, 0.21, d), TYRE, 1.2); if (i % 3 === 0) rod([a, 0.3, 0], [a + Math.cos(i * 0.5236) * 0.22, 0.3 + Math.sin(i * 0.5236) * 0.22, 0], 0.012, STEEL, 3); }
  }
  const box: Space = (a, h, d) => m(a, h, d);
  out.box(box, -0.2, 0.22, 0.24, 0.56, -0.11, 0.11, STEEL, true);
  out.box(box, -0.02, 0.36, 0.62, 0.84, -0.11, 0.11, paint, true);
  out.box(box, -0.72, 0, 0.7, 0.8, -0.1, 0.1, SEAT, true);
  out.box(box, -0.92, -0.6, 0.62, 0.7, -0.07, 0.07, paint, true);
  out.box(box, 0.42, 0.86, 0.61, 0.65, -0.06, 0.06, paint, true);
  for (const d of [-0.07, 0.07]) { rod([0.65, 0.3, d], [0.4, 0.95, d], 0.02, STEEL); rod([-0.65, 0.3, d], [-0.1, 0.45, d], 0.022, DARK); rod([-0.5, 0.36, d], [-0.45, 0.7, d], 0.018, STEEL); }
  rod([0.38, 0.98, -0.34], [0.38, 0.98, 0.34], 0.016, DARK);
  rod([-0.75, 0.3, 0.13], [0.05, 0.28, 0.13], 0.035, STEEL);
  out.box(box, 0.42, 0.52, 0.8, 0.96, -0.08, 0.08, LAMP, true);
  for (const d of [-0.26, 0.26]) { rod([0.36, 0.98, d], [0.32, 1.14, d], 0.008, DARK, 3); out.box(box, 0.3, 0.32, 1.12, 1.21, d - 0.06, d + 0.06, DARK, true); }
}

/**
 * What stands on the court and beside the road, except for the walls and kerbs, which are bars of the entrance.
 * The attribute `part` is 0 and 1 for needles seen from close by, 3 for those that stand in for them, and 2 for all else.
 */
export const courtThings = (g: Heights) => madeOf('concrete', { paint: [POST, GOAL_WHITE, RED, LAMP, YELLOW], wood: BARK, leaf: [...NEEDLES, ...GREEN, PETAL], metal: [STEEL], rubber: [TYRE, SEAT], cloth: [ROPE] }, () => {
  const out = new Faces(), near: [Faces, Faces] = [new Faces(), new Faces()], far = new Faces(), random = seeded(61), { u0, u1, v0, v1, y, ground } = COURT, shake = (k: number) => (random() - 0.5) * k;
  // The sides of the slab. Its top is courtFloor().
  for (const [a, b] of [[[u0, v1], [u1, v1]], [[u1, v1], [u1, v0]], [[u1, v0], [u0, v0]], [[u0, v0], [u0, v1]]]) out.quad([a[0], ground - 0.3, a[1]], [b[0], ground - 0.3, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], SLAB);

  // Bricks where the wall fell down, and at the ends of the others.
  const brick = (u: number, v: number, h: number) => { const a = random() * 3.14, c = Math.cos(a), s = Math.sin(a), m: Space = (p, q, d) => [u + p * c - d * s, h + q, v + p * s + d * c]; out.box(m, -0.1, 0.1, -0.02, 0.05 + random() * 0.05, -0.05, 0.05, random() < 0.6 ? RAW : SLAB, true); };
  for (let i = 0; i < 46; i++) { const t = random() ** 1.4 * 4.2, side = random() < 0.5; brick(side ? u1 + 0.2 - t : u1 + shake(1.3), side ? v1 + shake(1.3) : v1 + 0.2 - t, (random() < 0.5 ? y : ground) + random() * 0.04); }

  const top = y + NET;
  for (const [u, v] of NET_POSTS) { const du = shake(0.16), dv = shake(0.16); tube(out, [u, ground - 0.1, v], [u + du, top + 0.05, v + dv], 0.045, 0.04, POST, 6); }
  // Rails along their tops: some have come loose at one end.
  for (const [a, b] of WALLS) { const drop = random() < 0.3 ? 0.9 + random() : 0; tube(out, [a[0], top, a[1]], [b[0], top - drop, b[1]], 0.028, 0.028, POST, 5); }
  for (const { v, out: o } of GOALS) {
    const [l, r] = [MIDDLE[0] - GOAL.half, MIDDLE[0] + GOAL.half], back = v + o * GOAL.deep, rod = (a: Triple, b: Triple, t: number = GOAL.r) => tube(out, a, b, t, t, GOAL_WHITE, 8);
    for (const u of [l, r]) { rod([u, y - 0.1, v], [u, y + GOAL.h + GOAL.r, v]); rod([u, y + GOAL.h, v], [u, y + GOAL.h, back - o * 0.35], 0.025); rod([u, y + GOAL.h, back - o * 0.35], [u, y, back], 0.025); rod([u, y + 0.03, v], [u, y + 0.03, back], 0.025); }
    rod([l - GOAL.r, y + GOAL.h, v], [r + GOAL.r, y + GOAL.h, v]); rod([l, y + 0.03, back], [r, y + 0.03, back], 0.025);
  }

  for (const c of CASUARINAS) casuarina(out, near, far, g, c, random);
  for (const { at, turn, red } of BIKES) bike(out, g, at, turn, !!red);
  for (const [u, v] of BLOSSOMS) {
    const b = g(u, v);
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + random(), k = 0.5 + random() * 0.4, end: Triple = [u + Math.cos(a) * k, b + 1.7 + random() * 0.9, v + Math.sin(a) * k * 0.7]; tube(out, [u, b - 0.1, v], end, 0.07, 0.035, BARK[1], 5); bunch(out, end, 0.62 + random() * 0.2, 0.85, GREEN, random); for (let f = 0; f < 9; f++) { const t = random() * 6.28, w = 0.5 + random() * 0.32; bunch(out, [end[0] + Math.cos(t) * w, end[1] + 0.15 + random() * 0.45, end[2] + Math.sin(t) * w], 0.09 + random() * 0.05, 0.7, [PETAL], random); } }
  }

  // Low posts with a rope that keep cars off the pavement.
  const heads = Array.from({ length: 6 }, (_, i): Triple => { const u = 20 + i * 2.7 + shake(0.4), v = ROAD_SIDES.v1 - 0.25 + shake(0.1), b = g(u, v), lean = shake(0.2); tube(out, [u, b - 0.1, v], [u + lean / 2, b + 0.42, v], 0.03, 0.03, DARK, 5); tube(out, [u + lean / 2, b + 0.42, v], [u + lean, b + 0.85, v], 0.03, 0.03, YELLOW, 5); return [u + lean, b + 0.8, v]; });
  heads.slice(1).forEach((p, i) => { if (i !== 3) wire(out, heads[i], p, 0.12 + random() * 0.1, 0.012, ROPE); }); // one is gone

  // Concrete poles, with far too many wires between them.
  const tops = ROAD_POLES.map(({ at: [u, v], r, h }): Triple => {
    const b = g(u, v);
    tube(out, [u, b - 0.3, v], [u, b + h, v], r * 1.25, r * 0.8, POLE, 7);
    tube(out, [u, b, v], [u, b + 1.4, v], r * 1.32, r * 1.26, LIME, 7);
    for (const d of [0.35, 1.2]) out.box(plain, u - 0.05, u + 0.05, b + h - d, b + h - d + 0.1, v - 0.8, v + 0.8, POLE, true);
    out.box(plain, u - 0.18, u + 0.18, b + h - 2.6, b + h - 2, v + r, v + r + 0.22, LAMP, true);
    return [u, b + h, v];
  });
  for (let k = 1; k < tops.length; k++) for (const [d, down] of [[-0.7, 0.25], [0, 0.25], [0.7, 0.25], [-0.4, 1.1], [0.4, 1.1], [0.1, 1.9], [0, 2.2]]) wire(out, [tops[k - 1][0], tops[k - 1][1] - down, tops[k - 1][2] + d], [tops[k][0], tops[k][1] - down, tops[k][2] + d], 0.3 + down * 0.15 + random() * 0.15);
  const all = new Faces(), part: number[] = [];
  [...near, out, far].forEach((f, i) => { for (const k of ['pos', 'col', 'surf'] as const) for (const v of f[k]) all[k].push(v); for (let n = f.surf.length; n--;) part.push(i); });
  const shape = all.geometry();
  shape.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  return shape;
});

// ---------- the painted floor

/** Concrete with the lines of a football court, most of whose paint has gone where people run. */
export function courtTexture(aniso: number) {
  const W = 1024, H = 2048, long = COURT.v1 - COURT.v0, wide = COURT.u1 - COURT.u0, random = seeded(9), sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!] as const; };
  const [c, x] = sheet(), [p, q] = sheet(), k = H / long, kx = W / wide;
  x.fillStyle = '#a19b8f'; x.fillRect(0, 0, W, H);
  /** Soft blots without any order. */
  const blots = (to: CanvasRenderingContext2D, n: number, small: number, large: number, color: string, most: number, at: () => P2 = () => [random() * W, random() * H]) => {
    for (let i = 0; i < n; i++) {
      const [a, b] = at(), r = small + random() ** 2 * (large - small);
      to.save(); to.translate(a, b); to.rotate(random() * 3.14); to.scale(1, 0.35 + random() * 0.65);
      const g = to.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
      to.globalAlpha = most * (0.3 + random() * 0.7); to.fillStyle = g; to.fillRect(-r, -r, r * 2, r * 2); to.restore();
    }
  };
  blots(x, 260, 20, 190, '#7d776b', 0.4); blots(x, 200, 15, 150, '#bdb6a6', 0.45);
  // The paint, on a sheet of its own so that it can wear off.
  const e = INSET, r = (u: number, v: number, w: number, h: number) => q.rect(u * kx, v * k, w * kx, h * k);
  q.fillStyle = '#5b7f86'; q.fillRect(0, 0, W, H);
  q.fillStyle = '#56795a'; q.beginPath(); r(e, e, wide - e * 2, long - e * 2); q.fill();
  q.strokeStyle = '#e4e1d4'; q.lineWidth = 0.08 * k;
  q.beginPath(); r(e, e, wide - e * 2, long - e * 2); q.stroke();
  q.beginPath(); q.moveTo(e * kx, H / 2); q.lineTo(W - e * kx, H / 2); q.stroke();
  const ring = (u: number, v: number, a: number, from = 0, to = 6.2832) => { q.beginPath(); q.ellipse(u * kx, v * k, a * kx, a * k, 0, from, to); };
  ring(wide / 2, long / 2, 2.4); q.stroke();
  q.fillStyle = '#e4e1d4'; ring(wide / 2, long / 2, 0.12); q.fill();
  for (const [v, s] of [[e, 1], [long - e, -1]]) { // a round area in front of each goal, and the spot for penalties
    const a = 4.2;
    ring(wide / 2 - GOAL.half, v, a, s > 0 ? Math.PI / 2 : Math.PI, s > 0 ? Math.PI : Math.PI * 1.5); q.stroke();
    ring(wide / 2 + GOAL.half, v, a, s > 0 ? 0 : Math.PI * 1.5, s > 0 ? Math.PI / 2 : Math.PI * 2); q.stroke();
    q.beginPath(); q.moveTo((wide / 2 - GOAL.half) * kx, (v + s * a) * k); q.lineTo((wide / 2 + GOAL.half) * kx, (v + s * a) * k); q.stroke();
    ring(wide / 2, v + s * 6, 0.1); q.fill();
  }
  q.globalCompositeOperation = 'destination-out';
  const bell = () => (random() + random() + random()) / 3;
  blots(q, 420, 8, 130, '#000', 0.75, () => [bell() * W, random() * H]); blots(q, 70, 60, 260, '#000', 0.8); blots(q, 900, 3, 22, '#000', 1);
  q.lineCap = 'round';
  for (let i = 0; i < 26; i++) { // cracks
    let a = random() * W, b = random() * H, way = random() * 6.28;
    q.globalAlpha = 0.9; q.lineWidth = 1.5 + random() * 2; q.beginPath(); q.moveTo(a, b);
    for (let j = 0; j < 8 + random() * 16; j++) { way += (random() - 0.5) * 1.1; a += Math.cos(way) * 26; b += Math.sin(way) * 26; q.lineTo(a, b); }
    q.stroke();
  }
  x.globalAlpha = 0.86; x.drawImage(p, 0, 0); x.globalAlpha = 1;
  // Sand that was carried in by the gaps in the wall, and dirt along the edges.
  const gaps: P2[] = [[(41.5 - COURT.u0) * kx, H], [W, H], [W, (-79.8 - COURT.v0) * k], [(52.7 - COURT.u0) * kx, 0], [0, (-73.6 - COURT.v0) * k]];
  for (const [a, b] of gaps) blots(x, 26, 30, 170, '#b9a37f', 0.7, () => [a + (bell() - 0.5) * 420, b + (bell() - 0.5) * 420]);
  blots(x, 240, 15, 80, '#5d5749', 0.45, () => (random() < 0.33 ? [random() * W, random() < 0.5 ? 0 : H] : [random() < 0.5 ? 0 : W, random() * H]));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}
export function courtFloor() {
  const { u0, u1, v0, v1, y } = COURT, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([u0, y, v1, u1, y, v1, u1, y, v0, u0, y, v1, u1, y, v0, u0, y, v0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(24), 4));
  g.computeVertexNormals();
  return g;
}

// ---------- nets

const CELL = 0.1; // metres from one knot to the next; the picture has eight by eight of them
function netTexture() {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, n = 256, s = n / 8;
  c.width = c.height = n;
  x.strokeStyle = '#fff'; x.lineWidth = 2.6;
  for (let i = -8; i <= 16; i++) for (const d of [1, -1]) { x.beginPath(); x.moveTo(i * s, d > 0 ? 0 : n); x.lineTo(i * s + n, d > 0 ? n : 0); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
/** Nets above the walls, green and torn, and white ones in the goals: a single mesh. */
export function nets(): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], random = seeded(33), color = new THREE.Color();
  /** @param at a place on the net, by how far along and how far up @param torn where there are holes: how far along, how far up, how large */
  const sheet = (long: number, high: number, at: (a: number, h: number) => Triple, paint: string, torn: [number, number, number][] = []) => {
    const n = Math.max(2, Math.round(long / 0.25)), m = Math.max(2, Math.round(high / 0.25)), hole = (a: number, h: number) => torn.some(([x, y, r]) => Math.hypot(a - x, (h - y) * 0.8) < r * (0.8 + 0.3 * Math.sin(Math.atan2(h - y, a - x) * 3 + x * 9) + random() * 0.16));
    /** Next to a hole it hangs down. */
    const sag = (a: number, h: number) => torn.reduce((s, [x, y, r]) => { const d = Math.hypot(a - x, (h - y) * 0.8) / r; return d < 2 && h > y ? s + (2 - d) * 0.22 * r : s; }, 0);
    color.set(paint).multiplyScalar(0.85 + random() * 0.3);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const [a0, a1, h0, h1] = [(long * i) / n, (long * (i + 1)) / n, (high * j) / m, (high * (j + 1)) / m];
      // Halves of a square come away along the threads.
      for (const half of (i + j) % 2 ? [[[a0, h0], [a1, h0], [a1, h1]], [[a0, h0], [a1, h1], [a0, h1]]] : [[[a0, h0], [a1, h0], [a0, h1]], [[a1, h0], [a1, h1], [a0, h1]]]) if (!hole((half[0][0] + half[1][0] + half[2][0]) / 3, (half[0][1] + half[1][1] + half[2][1]) / 3)) for (const [a, h] of half) { pos.push(...at(a, h - sag(a, h))); uv.push(a / (CELL * 8), h / (CELL * 8)); col.push(color.r, color.g, color.b); }
    }
  };
  for (const [a, b] of WALLS) {
    const whole = Math.hypot(b[0] - a[0], b[1] - a[1]), parts = Math.max(1, Math.round(whole / 4)), low = COURT.ground + WALL_H * 0.9, high = COURT.y + NET - low, du = (b[0] - a[0]) / whole, dv = (b[1] - a[1]) / whole;
    for (let i = 0; i < parts; i++) {
      const long = whole / parts, from = i * long, belly = (random() - 0.5) * 0.5, torn: [number, number, number][] = [];
      if (random() < 0.6) torn.push([random() * long, random() * high, 0.4 + random() * 0.9]);
      if (random() < 0.35) torn.push([random() * long, high, 0.8 + random() * 1.3]);
      if (random() < 0.12) continue; // all of it is gone
      sheet(long, high, (s, h) => { const k = Math.sin((s / long) * Math.PI) * belly * Math.sin((Math.max(0, h) / high) * Math.PI * 0.8 + 0.3); return [a[0] + du * (from + s) - dv * k, low + h, a[1] + dv * (from + s) + du * k]; }, '#2fae97', torn);
    }
  }
  for (const { v, out } of GOALS) {
    const l = MIDDLE[0] - GOAL.half, r = MIDDLE[0] + GOAL.half, y = COURT.y, near = GOAL.deep - 0.35, paint = '#e2e0d6';
    sheet(GOAL.half * 2, GOAL.h, (a, h) => [l + a, y + h, v + out * (GOAL.deep - (h / GOAL.h) * 0.35 + Math.sin((a / 3) * Math.PI) * 0.06)], paint, [[2.3, 0.6, 0.3]]);
    sheet(GOAL.half * 2, near, (a, h) => [l + a, y + GOAL.h - Math.sin((h / near) * Math.PI) * 0.06, v + out * h], paint);
    for (const u of [l, r]) sheet(GOAL.deep, GOAL.h, (a, h) => [u, y + h, v + out * Math.min(a, GOAL.deep - (h / GOAL.h) * 0.35)], paint);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: netTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.receiveShadow = false;
  mesh.name = 'nets';
  return mesh;
}

// ---------- the ball

/** White with black patches: those are the triangles around the twelve corners of an icosahedron. */
function ballShape() {
  const g = new THREE.IcosahedronGeometry(BALL.r, 4), at = g.attributes.position, corners = new THREE.IcosahedronGeometry(1, 0).attributes.position, out = new Faces(), m = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    const p = [0, 1, 2].map((k): Triple => [at.getX(i + k), at.getY(i + k), at.getZ(i + k)]);
    m.set(0, 0, 0); for (const [x, y, z] of p) m.add(c.set(x, y, z)); m.normalize();
    let near = 0; for (let k = 0; k < corners.count; k++) near = Math.max(near, m.dot(c.fromBufferAttribute(corners, k)));
    out.tri(p[0], p[1], p[2], near > 0.94 ? '#1d1d20' : '#e8e6df');
  }
  return out.geometry();
}
const _way = new THREE.Vector3(), _roll = new THREE.Quaternion();
export class BallView {
  mesh: THREE.Mesh;
  constructor(scene: THREE.Scene, material: THREE.Material) {
    this.mesh = new THREE.Mesh(madeOf('plaster', {}, ballShape), material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }
  /** Rolls it as far as it has moved. */
  sync({ x, y, z }: THREE.Vector3 | { x: number; y: number; z: number }) {
    const { mesh } = this;
    _way.set(x - mesh.position.x, 0, z - mesh.position.z);
    const far = _way.length();
    mesh.position.set(x, y, z);
    if (far < 1e-5 || far > 3) return;
    mesh.quaternion.premultiply(_roll.setFromAxisAngle(_way.set(_way.z / far, 0, -_way.x / far), far / BALL.r));
  }
}
