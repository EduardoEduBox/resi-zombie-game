import * as THREE from 'three';
import type { Triple } from './sim/util.ts';
import { surfaceId, surfaceMaterial, type Surface } from './surfaces.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Everything that moves is assembled from flat-shaded primitives, merged per limb with the
// colours baked into vertices, so a whole zombie is about a dozen draw calls.

const _c = new THREE.Color();

/** What the shapes being built right now are made of, by their colour, and what the rest is. */
let made: { rest: Surface; of: Map<string, Surface> } = { rest: 'metal', of: new Map() };
/** Builds shapes whose colours mean something: `of` lists the colours of each surface. */
export function madeOf<T>(rest: Surface, of: Partial<Record<Surface, readonly string[]>>, build: () => T): T {
  const before = made;
  made = { rest, of: new Map((Object.entries(of) as [Surface, string[]][]).flatMap(([s, colors]) => colors.map((c): [string, Surface] => [c, s]))) };
  try { return build(); } finally { made = before; }
}
const surfaceOf = (color: string) => surfaceId(made.of.get(color) ?? made.rest);

/** Position, rotation and scale of a part, and how much its triangles differ in brightness. */
export interface PartOptions { p?: Triple; r?: Triple; s?: Triple; jitter?: number }
/** tx and tz: how much wider the top is than the bottom. */
export interface BoxOptions extends PartOptions { tx?: number; tz?: number }

/** @param sizes of a box: its edges can be seen, so that they look rounded and worn */
function finish(geo: THREE.BufferGeometry, color: string, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], jitter = 0.07 }: PartOptions = {}, sizes?: Triple) {
  const g = geo.index ? geo.toNonIndexed() : geo, count = g.attributes.position.count, edge = new Float32Array(count * 4);
  if (sizes) {
    const [w, h, d] = sizes.map((v, i) => v * s[i]), faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], { uv } = g.attributes;
    for (let i = 0; i < count; i++) { const [a, b] = faces[Math.floor(i / 6)]; edge.set([uv.getX(i) * a, uv.getY(i) * b, a, b], i * 4); }
  }
  g.setAttribute('edge', new THREE.BufferAttribute(edge, 4));
  g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(count).fill(surfaceOf(color)), 1));
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...s),
  ));
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    // One tint per triangle gives the faceted, hand-made look.
    const h = Math.sin((i + 1) * 91.7 + n * 3.1) * 43758.5453;
    _c.set(color).multiplyScalar(1 + ((h - Math.floor(h)) * 2 - 1) * jitter);
    for (let k = 0; k < 3; k++) _c.toArray(col, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Any other shape in one colour. */
export const painted = (g: THREE.BufferGeometry, color: string) => finish(g, color, { jitter: 0 });

/** Box whose top can be narrower or wider than its bottom. */
export function box(w: number, h: number, d: number, color: string, o: BoxOptions = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const { tx = 1, tz = 1 } = o;
  if (tx !== 1 || tz !== 1) {
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) { a.setX(i, a.getX(i) * tx); a.setZ(i, a.getZ(i) * tz); }
  }
  return finish(g, color, o, [w, h, d]);
}
export const ball = (r: number, color: string, o: PartOptions & { detail?: number } = {}) => finish(new THREE.IcosahedronGeometry(r, o.detail ?? 1), color, o);
export const rock = (r: number, color: string, o: PartOptions = {}) => finish(new THREE.DodecahedronGeometry(r, 0), color, o);
export const cone = (r: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) => finish(new THREE.ConeGeometry(r, h, o.seg ?? 4), color, o);
export const tube = (r0: number, r1: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) => finish(new THREE.CylinderGeometry(r0, r1, h, o.seg ?? 6), color, o);
/** A tube one can look into: `r` outside, `hole` inside. */
export const pipe = (r: number, hole: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) => finish(new THREE.LatheGeometry(
  [[hole, -h / 2], [r, -h / 2], [r, h / 2], [hole, h / 2], [hole, -h / 2]].map(([x, y]) => new THREE.Vector2(x, y)), o.seg ?? 6), color, o);
/** Corners of a flat shape. */
export type Outline = [number, number][];
/** A cross-section of a body: where its middle is, and half its width and height. `lean` is how much further back it is for each metre down. */
export type Ring = [y: number, z: number, w: number, h: number, lean?: number];
/**
 * A body along z, through all these cross-sections, from front to back.
 * @param o.outline what they look like, instead of round: [x, y] for a width and height of 1, anticlockwise from behind. All of it must be visible from the first corner.
 */
export function hull(rings: Ring[], color: string, o: PartOptions & { seg?: number; outline?: Outline } = {}) {
  const n = o.outline?.length ?? o.seg ?? 8, v: number[] = [];
  const unit = o.outline ?? Array.from({ length: n }, (_, i): [number, number] => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
  const at = ([y, z, w, h, lean = 0]: Ring, i: number): Triple => { const [a, b] = unit[i % n]; return [a * w, y + b * h, z - b * h * lean]; };
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1), at(rings[k + 1], i)];
    v.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  for (const [ring, back] of [[rings[0], true], [rings.at(-1)!, false]] as const) for (let i = 1; i < n - 1; i++) {
    const [p, q] = back ? [i + 1, i] : [i, i + 1];
    v.push(...at(ring, 0), ...at(ring, p), ...at(ring, q));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return finish(g, color, o);
}
/** A flat piece cut out along an outline seen from the side: [z, y] of its corners. `w` is how thick it is, and `bevel` how much of its edges is taken off. */
export function slab(outline: Outline, w: number, color: string, { bevel = 0, hole, ...o }: PartOptions & { bevel?: number; hole?: Outline } = {}) {
  const corners = (list: Outline) => list.map(([z, y]) => new THREE.Vector2(-z, y)), shape = new THREE.Shape(corners(outline));
  if (hole) shape.holes.push(new THREE.Path(corners(hole)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1 });
  return finish(g.translate(0, 0, bevel - w / 2).rotateY(Math.PI / 2), color, { jitter: 0.03, ...o });
}
/** A bent tube through these points, each with the radius it has there. */
export function bent(points: [x: number, y: number, z: number, r: number][], color: string, o: { seg?: number; jitter?: number } = {}) {
  return points.slice(1).map(([x1, y1, z1, r1], i) => {
    const [x0, y0, z0, r0] = points[i], d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), length = d.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(length)));
    return tube(r1, r0, length * 1.06, color, { ...o, p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r: [e.x, e.y, e.z] });
  });
}
/** Flat polygon seen from both sides; every corner must be visible from the first. */
export function sheet(points: Triple[], color: string, o: PartOptions = {}) {
  const v: number[] = [];
  for (let i = 1; i < points.length - 1; i++) v.push(...points[0], ...points[i], ...points[i + 1], ...points[0], ...points[i + 1], ...points[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return finish(g, color, o);
}
export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts);

/** The same shape with only some of its corners, or new ones: a list of numbers for each attribute. */
function rebuilt(names: string[], sizes: number[], corners: number[][][]) {
  const g = new THREE.BufferGeometry();
  names.forEach((name, j) => g.setAttribute(name, new THREE.Float32BufferAttribute(corners.flatMap((c) => c[j]), sizes[j])));
  return g;
}
const cornersOf = (g: THREE.BufferGeometry) => {
  const names = Object.keys(g.attributes), sizes = names.map((k) => g.attributes[k].itemSize);
  return { names, sizes, corner: (i: number) => names.map((k, j) => Array.from({ length: sizes[j] }, (_, c) => g.attributes[k].getComponent(i, c))) };
};
/** Takes a merged shape apart again, into the boxes and balls it was made of: whatever touches is one piece. */
export function pieces(whole: THREE.BufferGeometry) {
  const g = whole.index ? whole.toNonIndexed() : whole, p = g.attributes.position, up = Array.from({ length: p.count }, (_, i) => i), seen = new Map<string, number>();
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(4)).join(), same = seen.get(key);
    if (same === undefined) seen.set(key, i); else up[find(i)] = find(same);
    if (i % 3) up[find(i)] = find(i - (i % 3));
  }
  const groups = new Map<number, number[]>(), { names, sizes, corner } = cornersOf(g);
  for (let i = 0; i < p.count; i++) { const r = find(i), l = groups.get(r); if (l) l.push(i); else groups.set(r, [i]); }
  return [...groups.values()].map((l) => rebuilt(names, sizes, l.map(corner)));
}
/** Cuts long edges in half until none is longer than `most`, so that a shape can bend. It looks the same. */
export function finer(whole: THREE.BufferGeometry, most: number) {
  const g = whole.index ? whole.toNonIndexed() : whole, { names, sizes, corner } = cornersOf(g), at = names.indexOf('position'), out: number[][][] = [];
  const mid = (a: number[][], b: number[][]) => a.map((l, j) => l.map((v, c) => (v + b[j][c]) / 2)), far = (a: number[][], b: number[][]) => Math.hypot(...a[at].map((v, c) => v - b[at][c]));
  const cut = (a: number[][], b: number[][], c: number[][]) => {
    const l = [far(a, b), far(b, c), far(c, a)], m = Math.max(...l);
    if (m <= most) out.push(a, b, c);
    else if (l[0] === m) { const q = mid(a, b); cut(a, q, c); cut(q, b, c); }
    else if (l[1] === m) { const q = mid(b, c); cut(a, b, q); cut(a, q, c); }
    else { const q = mid(c, a); cut(a, b, q); cut(q, b, c); }
  };
  for (let i = 0; i < g.attributes.position.count; i += 3) cut(corner(i), corner(i + 1), corner(i + 2));
  return rebuilt(names, sizes, out);
}

/** A plane to build on: a to the right, y up, d towards whoever looks at it. */
export type Space = (a: number, y: number, d: number) => Triple;
/** One colour, or one each for the front, back, sides and top of a box. */
export type Paint = string | { f?: string; b?: string; s: string; t?: string };

/** Collects flat faces, seen from one side only, for what does not move. Corners go round anticlockwise. */
export class Faces {
  pos: number[] = [];
  col: number[] = [];
  surf: number[] = [];

  tri(a: Triple, b: Triple, c: Triple, color: string, shade = 1) {
    this.pos.push(...a, ...b, ...c);
    _c.set(color).multiplyScalar(shade);
    for (let i = 0; i < 3; i++) this.col.push(_c.r, _c.g, _c.b);
    const s = surfaceOf(color);
    this.surf.push(s, s, s);
  }
  quad(a: Triple, b: Triple, c: Triple, d: Triple, color: string, shade = 1) { this.tri(a, b, c, color, shade); this.tri(a, c, d, color, shade); }
  /** Something flat on a plane. */
  plate(m: Space, a0: number, a1: number, y0: number, y1: number, d: number, color: string, shade = 1) { this.quad(m(a0, y0, d), m(a1, y0, d), m(a1, y1, d), m(a0, y1, d), color, shade); }

  /** @param back whether the side on the plane can be seen as well */
  box(m: Space, a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, paint: Paint, back = false) {
    const p = typeof paint === 'string' ? { s: paint } : paint, { s, f = s, b = s, t = s } = p;
    this.quad(m(a0, y0, d1), m(a1, y0, d1), m(a1, y1, d1), m(a0, y1, d1), f);
    if (back) this.quad(m(a1, y0, d0), m(a0, y0, d0), m(a0, y1, d0), m(a1, y1, d0), b);
    this.quad(m(a0, y0, d0), m(a0, y0, d1), m(a0, y1, d1), m(a0, y1, d0), s);
    this.quad(m(a1, y0, d1), m(a1, y0, d0), m(a1, y1, d0), m(a1, y1, d1), s);
    this.quad(m(a0, y1, d1), m(a1, y1, d1), m(a1, y1, d0), m(a0, y1, d0), t);
    this.quad(m(a0, y0, d0), m(a1, y0, d0), m(a1, y0, d1), m(a0, y0, d1), s);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(this.surf.length * 4), 4));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(this.surf, 1));
    g.computeVertexNormals();
    return g;
  }
}

// ---------- what is drawn of a large shape

/** The sizes that triangles are sorted by, from large to small. */
const LEAST = [0.6, 0.42, 0.3, 0.21, 0.15, 0.1, 0.07, 0.05, 0.035, 0];
/** Set by the quality of the graphics. coarse: how many pixels wide something has to be to be drawn; cast: how large to throw a shadow, in metres. */
export const detail = { coarse: 1, cast: 0.07 };
/** How wide a pixel is a metre away, on a small screen. */
const PIXEL = 0.0021;

/** The same numbers in less room: as bytes if they are all from -1 to 1, or else as short floats. */
function tight(list: ArrayLike<number>, size: number, short = false) {
  let low = 0, high = 0;
  for (let i = 0; i < list.length; i++) { const v = list[i]; if (v < low) low = v; else if (v > high) high = v; }
  if (short || low < -1 || high > 1) return 'Float16Array' in globalThis ? new THREE.Float16BufferAttribute(list as number[], size) : new THREE.Float32BufferAttribute(list as number[], size); // older browsers have none
  const signed = low < 0, k = signed ? 127 : 255, out = signed ? new Int8Array(list.length) : new Uint8Array(list.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(list[i] * k);
  return new THREE.BufferAttribute(out, size, true);
}

/**
 * Makes a finished shape lighter to draw: corners that two triangles share are kept once, numbers take less room, and large
 * triangles come first, so that from far away the small ones can be left out by sparse().
 * @param parts the corners of parts for Cuts, which are changed to where they are now. They always stay.
 */
export function lean(g: THREE.BufferGeometry, parts?: Map<number, [from: number, count: number]>): THREE.BufferGeometry {
  const lists = Object.entries(g.attributes).map(([name, a]) => ({ name, size: a.itemSize, list: a.array as Float32Array })).filter(({ name, list }) => name !== 'edge' || list.some((v) => v !== 0)); // most shapes have no edges
  const p = g.attributes.position.array as Float32Array, n = p.length / 9, bucket = new Int8Array(n), fours = new Uint8Array(n), part = parts && new Int16Array(n).fill(-1), counts = new Uint32Array(LEAST.length + 1);
  if (parts) for (const [k, [from, count]] of parts) part!.fill(k, from / 3, (from + count) / 3);
  const told = lists.filter(({ name }) => name !== 'normal'), same = (a: number, b: number) => { for (const { size, list } of told) for (let i = 0; i < size; i++) if (list[a * size + i] !== list[b * size + i]) return false; return true; };
  let corners = 0;
  for (let t = 0; t < n; t++) {
    const v = t * 3, o = v * 3, four = t + 1 < n && (!part || part[t] === part[t + 1]) && same(v, v + 3) && same(v + 2, v + 4);
    const ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2], bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2], cx = bx - ax, cy = by - ay, cz = bz - az;
    const long = Math.sqrt(Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, cx * cx + cy * cy + cz * cz)) || 1e-6, wide = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / long, size = Math.sqrt(wide * Math.min(long, 1)); // a thin wire counts for more than its width
    let k = 0;
    if (!part || part[t] < 0) while (size < LEAST[k]) k++; else k = -1;
    bucket[t] = k; fours[t] = +four;
    counts[k + 1] += four ? 6 : 3; corners += four ? 4 : 3;
    if (four) { t++; bucket[t] = 99; }
  }
  // Where each size begins, in the order and among the corners.
  const starts = new Uint32Array(counts.length), index = corners > 65535 ? new Uint32Array(counts.reduce((a, b) => a + b, 0)) : new Uint16Array(counts.reduce((a, b) => a + b, 0)), from = new Uint32Array(corners);
  for (let k = 1; k < counts.length; k++) starts[k] = starts[k - 1] + counts[k - 1];
  const ends = Array.from(starts, (s, k) => s + counts[k]).slice(1), now = new Map<number, [number, number]>();
  let corner = 0;
  for (let k = -1; k < LEAST.length; k++) {
    let at = starts[k + 1];
    if (!counts[k + 1]) continue;
    for (let t = 0; t < n; t++) {
      if (bucket[t] !== k) continue;
      const v = t * 3, c = corner;
      if (k < 0) { const r = now.get(part![t]); if (r) r[1] += fours[t] ? 4 : 3; else now.set(part![t], [c, fours[t] ? 4 : 3]); }
      from[corner++] = v; from[corner++] = v + 1; from[corner++] = v + 2;
      index[at++] = c; index[at++] = c + 1; index[at++] = c + 2;
      if (fours[t]) { from[corner++] = v + 5; index[at++] = c; index[at++] = c + 2; index[at++] = c + 3; }
    }
  }
  if (parts) for (const [k, r] of now) parts.set(k, r);
  const out = new THREE.BufferGeometry();
  for (const { name, size, list } of lists) {
    const to = new Float32Array(corners * size);
    for (let i = 0; i < corners; i++) for (let j = 0; j < size; j++) to[i * size + j] = list[from[i] * size + j];
    out.setAttribute(name, name === 'position' || name === 'uv' ? new THREE.BufferAttribute(to, size) : tight(to, size, name === 'surf' || name === 'edge'));
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.userData.ends = ends;
  return out;
}

/** How much of a shape from lean() has to be drawn, for things of at least that size. */
const upTo = ({ userData: { ends } }: THREE.BufferGeometry, least: number) => (ends as number[])[LEAST.findIndex((l) => l <= least)];
/** Lets a mesh be drawn in part: see(mesh, metres) says how much of it. Several may share a shape. */
export function sparse<T extends THREE.Mesh>(mesh: T): T {
  const { geometry: g } = mesh;
  mesh.onBeforeRender = () => g.setDrawRange(0, mesh.userData.shown ?? Infinity);
  mesh.onBeforeShadow = () => g.setDrawRange(0, upTo(g, detail.cast));
  return mesh;
}
/** @param away how far the closest part of it is from the eye */
export const see = (mesh: THREE.Mesh, away: number) => { mesh.userData.shown = upTo(mesh.geometry, away * PIXEL * detail.coarse); };

/** Parts of a shape that can be left out for a while: they are folded up into a point. */
export class Cuts {
  shape: THREE.BufferGeometry;
  #parts: Map<number, [from: number, count: number]>;
  #kept = new Map<number, Float32Array>();

  /** @param parts for each part its first corner and how many it has */
  constructor(shape: THREE.BufferGeometry, parts: Map<number, [number, number]>) { this.shape = shape; this.#parts = parts; }

  out(part: number, gone: boolean) {
    const at = this.shape.attributes.position as THREE.BufferAttribute, list = at.array as Float32Array, range = this.#parts.get(part), kept = this.#kept.get(part);
    if (!range || gone === !!kept) return;
    const [from, count] = [range[0] * 3, range[1] * 3];
    if (kept) { list.set(kept, from); this.#kept.delete(part); } else { this.#kept.set(part, list.slice(from, from + count)); list.fill(0, from, from + count); }
    at.addUpdateRange(from, count);
    at.needsUpdate = true;
  }
}

/** For small things that move. */
export const makeMaterial = () => surfaceMaterial({ detail: 1.6 });
export const sharedMaterial = makeMaterial();
