import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Cuts, Faces, detail, lean, see, sparse, type Space } from '../src/lowpoly.ts';

// Large shapes are packed for the graphics card, and drawn only in part from far away.

const flat: Space = (a, y, d) => [a, y, d];
/** The sum of the areas of all triangles that are drawn, in all or up to a number of corners. */
function area(g: THREE.BufferGeometry, upTo = Infinity) {
  const p = g.attributes.position, at = [0, 1, 2].map(() => new THREE.Vector3()), t = new THREE.Triangle(), corner = (i: number) => (g.index ? g.index.getX(i) : i);
  let sum = 0;
  for (let i = 0; i < Math.min(upTo, g.index?.count ?? p.count); i += 3) { at.forEach((v, k) => v.fromBufferAttribute(p, corner(i + k))); sum += t.set(at[0], at[1], at[2]).getArea(); }
  return sum;
}
/** A wall with a hundred small things on it, and a door on top. */
function wall() {
  const f = new Faces();
  for (let i = 0; i < 100; i++) f.box(flat, i * 0.1, i * 0.1 + 0.02, 1, 1.02, 0, 0.02, '#ff0000');
  const door: [number, number] = [f.pos.length / 3, 0];
  f.box(flat, 3, 3.03, 0, 0.03, 0, 0.03, '#00ff00');
  door[1] = f.pos.length / 3 - door[0];
  f.quad([0, 0, 0], [10, 0, 0], [10, 3, 0], [0, 3, 0], '#0000ff');
  return { shape: f.geometry(), parts: new Map([[7, door]]) };
}

test('packing a shape loses nothing', () => {
  const { shape } = wall(), whole = area(shape), packed = lean(shape);
  assert.ok(Math.abs(area(packed) - whole) < 1e-4);
  assert.ok(packed.attributes.position.count < shape.attributes.position.count * 0.7, 'corners are shared');
  const size = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((n, a) => n + (a.array as Float32Array).byteLength, g.index?.array.byteLength ?? 0);
  assert.ok(size(packed) < size(shape) * 0.5, `${size(packed)} of ${size(shape)} bytes`);
  const { color, normal } = packed.attributes, seen = new Set<string>();
  for (let i = 0; i < color.count; i++) {
    seen.add([color.getX(i), color.getY(i), color.getZ(i)].map((v) => v.toFixed(1)).join());
    assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 0.02);
  }
  assert.deepEqual([...seen].sort(), ['0.0,0.0,1.0', '0.0,1.0,0.0', '1.0,0.0,0.0']);
});

test('from far away only what is large is drawn, and up close everything', () => {
  const { shape, parts } = wall(), mesh = sparse(new THREE.Mesh(lean(shape, parts)));
  const drawn = (away: number) => { see(mesh, away); return mesh.userData.shown as number; }, all = mesh.geometry.index!.count;
  assert.equal(drawn(0), all);
  assert.ok(drawn(200) < all * 0.1);
  assert.ok(area(mesh.geometry, drawn(200)) > 30, 'the wall itself is always there');
  const { coarse } = detail;
  try { detail.coarse = 1; const fine = drawn(8); detail.coarse = 3; assert.ok(drawn(8) < fine, 'low graphics leave out more'); } finally { detail.coarse = coarse; }
});

test('a door in a packed shape can be cut out and put back, whatever its size', () => {
  const { shape, parts } = wall(), whole = lean(shape, parts), mesh = sparse(new THREE.Mesh(whole)), cuts = new Cuts(whole, parts), before = area(whole);
  const [from, count] = parts.get(7)!, { color } = whole.attributes;
  for (let i = from; i < from + count; i++) assert.ok(color.getY(i) > 0.9, 'the corners told are those of the door');
  see(mesh, 500);
  assert.ok(whole.index!.array.slice(0, mesh.userData.shown as number).includes(from), 'it is drawn from anywhere');
  cuts.out(7, true);
  assert.ok(area(whole) < before - 0.004);
  cuts.out(7, false);
  assert.ok(Math.abs(area(whole) - before) < 1e-6);
});
