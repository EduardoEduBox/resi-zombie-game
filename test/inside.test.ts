import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Cuts, Faces } from '../src/lowpoly.ts';
import { DOORWAYS, SHELL, SITES, frontDoor } from '../src/sim/building.ts';
import { DOOR, FLATS, GLASS, HALL, NEAR, NOTCH, SIDE, buildingOf, doorAt, planOf, sideOf, storeyOf, windowsOf } from '../src/sim/flats.ts';
import { floorOf } from '../src/sim/building.ts';
import { SURFACES } from '../src/surfaces.ts';

// What the halls and the flats look like inside. In variables, because this file is checked without a browser.
const hallFile = '../src/hall.ts', flatsFile = '../src/flats.ts', doorsFile = '../src/doors.ts', afarFile = '../src/afar.ts';
const { hallShape } = await import(hallFile) as { hallShape: (building: number) => THREE.BufferGeometry };
interface Seen { flats: Map<number, { group: THREE.Group; lit: boolean }>; reach: number; update(dt: number, doors: ArrayLike<number>, searched: number[], eye: { x: number; y: number; z: number }, outside: THREE.Color, power: number, dark: number): void }
const { FlatView } = await import(flatsFile) as { FlatView: new (places: THREE.Group[], panes: { out(part: number, gone: boolean): void }[], glow: THREE.Material) => Seen };
const { lookOf, DoorLeaves } = await import(doorsFile) as { lookOf: (door: number) => { leaf: string }; DoorLeaves: new (m: THREE.Material) => { group: THREE.Group; bang(d: number, harm: number): void; update(dt: number, states: ArrayLike<number>, near: number[]): void } };

interface Behind { mesh: THREE.Mesh; bare: number; out(part: number, gone: boolean): void }
const { Afar, HALL_PART, insideAfar } = await import(afarFile) as { HALL_PART: number; insideAfar: (building: number) => { shape: THREE.BufferGeometry; parts: Map<number, [from: number, count: number]>; bare: number }; Afar: new (places: THREE.Group[], plates: Cuts[]) => { behind: Behind[]; plain: boolean; update(eye: { x: number; y: number; z: number }, lamps: THREE.Color[]): void } };

const white = new THREE.Color(1, 1, 1);
function view() {
  const closed = SITES.map(() => new Set<number>()), glow = new THREE.MeshBasicMaterial();
  const flats = new FlatView(SITES.map(() => new THREE.Group()), closed.map((s) => ({ out: (part: number, gone: boolean) => { if (gone) s.add(part); else s.delete(part); } })), glow);
  return { flats, closed, shown: () => [...flats.flats].filter(([, f]) => f.group.visible).map(([d]) => d) };
}

test('no two halls look alike, and each looks the same every time', () => {
  const sums = SITES.map((_, k) => { const { position, color } = hallShape(k).attributes; assert.ok(position.count < 40000, `hall ${k} is light`); let sum = 0; for (const x of color.array) { assert.ok(Number.isFinite(x)); sum += x; } return `${position.count} ${sum.toFixed(3)}`; });
  assert.equal(new Set(sums).size, SITES.length);
  const { position, color } = hallShape(3).attributes;
  assert.equal(`${position.count} ${[...color.array].reduce((a, b) => a + b, 0).toFixed(3)}`, sums[3]);
});

test('no piece of a hall stands in a doorway that opens', () => {
  for (const building of [0, 7, 16]) {
    const { position } = hallShape(building).attributes, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3(), ray = new THREE.Ray();
    for (const door of DOORWAYS.filter((d) => buildingOf(d) === building)) {
      const s = sideOf(door);
      for (const [dv, h] of [[0, 1], [0.3, 1.6], [-0.3, 0.5]]) {
        ray.origin.set(s * (HALL - 0.5), floorOf(storeyOf(door)) + h, doorAt(door) + dv); ray.direction.set(s, 0, 0);
        for (let i = 0; i < position.count; i += 3) {
          a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, i + 1); c.fromBufferAttribute(position, i + 2);
          assert.ok(!ray.intersectTriangle(a, b, c, false, hit) || Math.abs(hit.x) > NEAR + 0.1, `door ${door} is blocked at ${hit.x}`);
        }
      }
    }
  }
});

test('a flat is there when one can see into it: through its open door, its windows, or from within', () => {
  const door = DOORWAYS.find((d) => buildingOf(d) === 4)!, doors = new Uint8Array(SITES.length * 16), { toWorld } = SITES[4], floor = floorOf(storeyOf(door)), s = sideOf(door);
  const look = (local: [number, number, number], states = doors, frames = 40) => { const v = view(), [x, y, z] = toWorld(...local); for (let i = 0; i < frames; i++) v.flats.update(0.016, states, [], { x, y, z }, white, 1, 0); return v; };
  const inHall: [number, number, number] = [0, floor + 1.6, doorAt(door)];
  assert.ok(!look(inHall).shown().includes(door), 'behind its shut door it is not drawn');
  const open = Uint8Array.from(doors); open[door] = 1;
  const seen = look(inHall, open);
  assert.ok(seen.shown().includes(door));
  assert.ok(seen.closed[4].has(door % 16), 'nothing closes its windows any more');
  const { rooms } = planOf(door), [r] = rooms;
  assert.ok(look([s * (r.u0 + r.u1) / 2, floor + 1.6, (r.v0 + r.v1) / 2]).shown().includes(door), 'from within');
  assert.ok(look([s * 15, 1.6, 4]).shown().length > 0, 'through the windows');
  assert.equal(look([s * 900, 1.6, 4]).shown().length, 0, 'from far away nothing is drawn');
});

test('flats nobody sees are thrown away again, one is built in a frame, and they are made of known things', () => {
  const { flats } = view(), doors = new Uint8Array(SITES.length * 16).fill(1), most: number[] = [];
  for (const door of DOORWAYS.filter((_, i) => i % 3 === 0)) {
    const [x, y, z] = frontDoor(door, -0.8), before = flats.flats.size;
    flats.update(0.5, doors, [], { x, y: y + 1.6, z }, white, 1, 1);
    assert.ok(flats.flats.size <= before + 1);
    for (let i = 0; i < 20; i++) flats.update(0.5, doors, [], { x, y: y + 1.6, z }, white, 1, 1);
    most.push(flats.flats.size);
  }
  assert.ok(Math.max(...most) < 40, `${Math.max(...most)} flats at once`);
  for (const { group } of flats.flats.values()) group.traverse((o) => {
    const surf = (o as THREE.Mesh).geometry?.attributes.surf;
    if (surf) for (let i = 0; i < surf.count; i += 97) assert.ok(SURFACES[surf.getX(i)]);
  });
});

test('doors have different colours, and a broken one lies on the floor', () => {
  assert.ok(new Set(DOORWAYS.map((d) => lookOf(d).leaf)).size > 3);
  const leaves = new DoorLeaves(new THREE.MeshBasicMaterial()), states = new Uint8Array(SITES.length * 16), door = DOORWAYS[0], near = [buildingOf(door)], m = new THREE.Matrix4();
  const upright = () => { let flat = 0; for (const mesh of leaves.group.children as THREE.InstancedMesh[]) for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); if (Math.abs(m.elements[5]) < 0.3) flat++; } return flat; };
  leaves.update(0.016, states, near);
  assert.equal(upright(), 0);
  states[door] = 2;
  leaves.bang(door, 0.9);
  for (let i = 0; i < 90; i++) leaves.update(0.016, states, near);
  assert.equal(upright(), 1);
  assert.ok(DOOR.height > 2);
});

test('from afar one sees the rooms of a flat through its windows, and never past them into the hall', () => {
  const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  for (const building of [0, 7, 18]) {
    const { shape, parts } = insideAfar(building), { position } = shape.attributes, index = shape.index!;
    assert.ok(index.count / 3 < 5000, `${index.count / 3} triangles`);
    for (const door of DOORWAYS.filter((d) => buildingOf(d) === building)) {
      const s = sideOf(door), flat = door % FLATS, own = [flat, flat + FLATS + 1].map((part) => parts.get(part)!), y = floorOf(storeyOf(door)) + GLASS.sill;
      for (const o of windowsOf(door)) for (const [dv, dy] of [[0, 0], [0.8, 0], [-0.8, 0], [0.3, 0.4], [-0.3, -0.25]]) for (const at of [-0.4, 0, 0.4]) {
        ray.origin.set(s * ((o.deep ? NOTCH : SIDE) + SHELL.wall), y + GLASS.tall / 2, o.v + at * o.w); ray.direction.set(-s, dy, dv).normalize();
        let near = Infinity, first = -1;
        for (let i = 0; i < index.count; i += 3) {
          a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)); c.fromBufferAttribute(position, index.getX(i + 2));
          if (ray.intersectTriangle(a, b, c, true, hit) && hit.distanceTo(ray.origin) < near) { near = hit.distanceTo(ray.origin); first = index.getX(i); }
        }
        assert.ok(own.some(([from, count]) => first >= from && first < from + count), `door ${door}, window at ${o.v}: ${first < 0 ? 'nothing' : 'something else'} ${near.toFixed(1)} m behind it`);
      }
    }
  }
});

test('what is drawn in full is cut out of what one sees from afar, and very low graphics have dark plates instead', () => {
  const plates = SITES.map(() => { const f = new Faces(), parts = new Map<number, [number, number]>(); for (let part = 0; part <= HALL_PART; part++) { parts.set(part, [part * 6, 6]); f.quad([part, 0, 1], [part + 1, 0, 1], [part + 1, 1, 1], [part, 1, 1], '#111111'); } return new Cuts(f.geometry(), parts); });
  const afar = new Afar(SITES.map(() => new THREE.Group()), plates), there = afar.behind[4], door = DOORWAYS.find((d) => buildingOf(d) === 4)!, flat = door % FLATS;
  const { parts } = insideAfar(4), seen = (g: THREE.BufferGeometry, [from, count]: [number, number]) => { const { array } = g.attributes.position; for (let i = from * 3; i < (from + count) * 3; i++) if (array[i]) return true; return false; };
  const room = (part: number) => seen(there.mesh.geometry, parts.get(part)!), plate = (part: number) => seen(plates[4].shape, [part * 6, 6]);
  afar.plain = false;
  assert.ok(there.mesh.visible && room(flat) && room(HALL_PART) && !plate(flat) && !plate(HALL_PART), 'rooms, and nothing dark in front of them');
  there.out(flat, true);
  assert.ok(!room(flat) && !room(flat + FLATS + 1) && room(HALL_PART), 'only this flat is gone, with its furniture');
  afar.plain = true;
  assert.ok(!there.mesh.visible && !plate(flat) && plate(HALL_PART), 'dark, but for the flat that is drawn');
  there.out(flat, false);
  assert.ok(plate(flat) && room(flat));
  const lamps = [white, white, white], drawn = (d: number) => { afar.update({ x: SITES[4].x + d, y: 2, z: SITES[4].z }, lamps); return there.mesh.geometry.drawRange.count; };
  assert.equal(drawn(20), Infinity);
  assert.equal(drawn(500), there.bare, 'without furniture from very far away');
});
