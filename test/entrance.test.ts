import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { GATE } from '../src/sim/building.ts';
import { GATE_HALF, HOMES, HOUSE, LAMPS, LODGE, PALMS, SIGN, facing, type Home } from '../src/sim/entrance.ts';
import type { Collision } from '../src/sim/collision.ts';
import { placeProps } from '../src/props.ts';

let map: Collision;
before(() => { map = loadMap(); });
const at = (u: number, y: number, v: number) => new THREE.Vector3(...GATE.site.toWorld(u, y, v));

test('everybody gets through the gate without a detour, even a bull', () => {
  const inside = at(0, 0, -20), outside = at(0, 0, 10);
  for (const nav of [map.nav, map.wide]) {
    nav.updateField([inside]);
    assert.ok(nav.pathDistance(outside.x, outside.z) < 34, `${nav.pathDistance(outside.x, outside.z)} m`);
  }
  for (const p of [inside, outside]) assert.ok(map.nav.playable(map.nav.index(p.x, p.z)));
});

test('walls, lodge, house and palms are solid, and the gate stands open', () => {
  const hit = (u: number, v: number) => map.raycast(at(u, 1.2, v + 4), at(0, 0, -1).sub(at(0, 0, 0)).normalize(), 4.5);
  assert.ok(hit((SIGN.u0 + SIGN.u1) / 2, SIGN.v) && hit((LODGE.u0 + LODGE.u1) / 2, LODGE.v1) && hit((HOUSE.u0 + HOUSE.u1) / 2, HOUSE.v1));
  for (const u of [-GATE_HALF + 0.3, 0, GATE_HALF - 0.3]) assert.equal(hit(u, 0), null);
  for (const { at: [u, v], tyre } of PALMS) if (!tyre) assert.ok(map.raycast(at(u, 1, v + 1), at(0, 0, -1).sub(at(0, 0, 0)).normalize(), 1.2), `palm at ${u}, ${v}`);
});

test('the ground has no gap or step where it meets the buildings and the car park', () => {
  const down = new THREE.Vector3(0, -1, 0), floor = (u: number, v: number) => map.raycast(at(u, 1.6, v), down)?.point.y ?? NaN;
  // Where people walk: from the playground to the buildings beside it, and between those buildings to the car park.
  const walk = (name: string, points: [number, number][]) => points.slice(1).forEach(([u, v], i) => assert.ok(Math.abs(floor(u, v) - floor(...points[i])) < 0.3, `${name} at ${u}, ${v}: ${floor(...points[i])} to ${floor(u, v)}`));
  for (const v of [-40, -32, -25, -6, 0, 6]) walk('buildings', Array.from({ length: 12 }, (_, i) => [16.4 + i * 0.2, v]));
  for (const v of [-38, -6]) walk('car park', Array.from({ length: 46 }, (_, i) => [50.1 + i * 0.25, v]));
  walk('beside a building', Array.from({ length: 24 }, (_, i) => [55.5 + i * 0.25, -20]));
});

test('the street outside can be walked to its end and is closed there', () => {
  map.nav.updateField([at(0, 0, -20)]);
  for (const u of [-28, -10, 14, 30, 50]) { const p = at(u, 0, u < 12 ? 18 : 18 + (u - 12) * 0.36); assert.ok(map.nav.pathDistance(p.x, p.z) < 100, `at ${u}: ${map.nav.pathDistance(p.x, p.z)}`); }
  for (const { a, b } of HOMES) { const [u, v] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [n, m] = facing({ a, b } as Home), p = at(u + n, 2, v + m); assert.ok(map.raycast(p, at(-n, 0, -m).sub(at(0, 0, 0)).normalize(), 1.5), `house at ${u}, ${v}`); }
});

test('its street lamps are lit', () => {
  const { lamps } = placeProps(map.nav, { x: map.nav.cellX(map.home), z: map.nav.cellZ(map.home) });
  for (const { at: [u, v] } of LAMPS) { const p = at(u, 0, v); assert.ok(lamps.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 0.1)); }
});
