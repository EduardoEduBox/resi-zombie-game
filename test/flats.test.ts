import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { DOORWAYS, PLAN, SITES, floorOf, frontDoor } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import { BROKEN, DOORS, OPEN, SHUT, doorFor } from '../src/sim/doors.ts';
import { FLATS, FLAT_SITE, PER_STOREY, SPOTS, buildingOf, doorAt, doorOf, enterable, numberOf, planOf, sideOf, standAt, storeyOf, windowsOf } from '../src/sim/flats.ts';
import type { Triple } from '../src/sim/util.ts';
import { TICK } from '../src/sim/protocol.ts';
import { Room } from '../server/room.ts';

const file = '../src/player.ts'; // in a variable, because the types behind it need a browser and these files are checked without
const { Player } = await import(file) as { Player: new (game: object) => { pos: THREE.Vector3; safe: THREE.Vector3; yaw: number; update(dt: number, input: object): void } };

/** Every door, open or not; a few that open, one of each side and end; and those of the mission. */
const SOME = [[0, 1], [0, -1], [1, 1], [1, -1]].flatMap(([front, side]) => DOORWAYS.filter((d) => (d % PER_STOREY < 2 ? 1 : 0) === front && sideOf(d) === side).filter((_, i) => i % 23 === 7)), HERE = DOORWAYS.filter((d) => buildingOf(d) === FLAT_SITE);
let shared: Collision, map: Collision;
before(() => { shared = loadMap(); map = shared.fork(); for (const d of DOORWAYS) { map.setDoor(d, OPEN); map.nav.setLived(d, true); } });

/** In front of the n-th thing in a flat that can be searched, in the world. */
const front = (door: number, n: number, far?: number): Triple => { const [u, v] = standAt(door, planOf(door).spots[n], far); return SITES[buildingOf(door)].toWorld(u, floorOf(storeyOf(door)), v); };
/** In the hall, `off` metres from a door. */
const inHall = (door: number, off = 0.8): Triple => frontDoor(door, off);
const way = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

test('two flats on every storey can be entered, the same ones for everybody, and they are not all alike', () => {
  for (const [b] of SITES.entries()) for (let k = 0; k < PLAN.storeys; k++) assert.equal(DOORWAYS.filter((d) => buildingOf(d) === b && storeyOf(d) === k).length, 2);
  assert.ok(new Set(DOORWAYS.map((d) => JSON.stringify(planOf(d).spots.map((p) => [p.a0.toFixed(1), p.v0.toFixed(1)])))).size > DOORWAYS.length * 0.95);
  assert.ok(new Set(DOORWAYS.map((d) => d % PER_STOREY)).size === PER_STOREY);
});

test('the ground floor begins with 001 and the storey over it with 101, in every building', () => {
  const numbers = (b: number) => Array.from({ length: FLATS }, (_, f) => numberOf(doorOf(b, f)));
  assert.deepEqual(numbers(0), ['001', '002', '003', '004', '101', '102', '103', '104', '201', '202', '203', '204', '301', '302', '303', '304']);
  for (const [b] of SITES.entries()) assert.deepEqual(numbers(b), numbers(0));
});

test('everything in every flat that can be searched can be walked to, once the doors are open', () => {
  const { nav } = map;
  nav.updateField([{ x: nav.cellX(map.home), z: nav.cellZ(map.home) }]);
  for (const d of DOORWAYS) {
    const { spots } = planOf(d);
    assert.equal(spots.length, SPOTS);
    assert.equal(new Set(spots.map((p) => p.kind)).size, SPOTS);
    spots.forEach((p, i) => { const [x, y, z] = front(d, i); assert.ok(nav.pathDistance(x, z, y) < Infinity, `no way to the ${p.kind} of flat ${d}`); });
  }
});

test('shut doors stop shots and looks, and only in their own game', () => {
  const game = shared.fork(), other = shared.fork(), [open, shut] = SOME;
  game.setDoor(open, OPEN);
  for (const door of [open, shut]) {
    const from = way(...inHall(door)); from.y += 1.2;
    const dir = way(...frontDoor(door, -0.5)).setY(from.y).sub(from).normalize();
    assert.equal((game.raycast(from, dir, 1.6)?.distance ?? 9) < 0.9, door === shut);
    assert.ok((other.raycast(from, dir, 1.6)?.distance ?? 9) < 0.9, 'open in another game');
  }
  const locked = Array.from({ length: FLATS }, (_, f) => doorOf(3, f)).filter((d) => !enterable(d));
  for (const d of locked) { const from = way(...inHall(d)); from.y += 1.2; assert.ok(map.raycast(from, way(...frontDoor(d, -0.5)).setY(from.y).sub(from).normalize(), 1.6)!.distance < 0.9, 'the others are locked'); assert.equal(doorFor(map, way(...inHall(d))) === d, false); }
});

test('one can look and shoot out of the windows of a flat, and those of the others are shut', () => {
  const at = way;
  for (const d of [...SOME, ...HERE]) for (const w of windowsOf(d)) {
    const site = SITES[buildingOf(d)], y = floorOf(storeyOf(d)) + w.sill + w.tall * 0.6, way = Math.sign(w.out - w.in), low = w.tall * 0.6 + 0.2;
    for (const k of [-0.4, 0, 0.4]) {
      const from = at(...site.toWorld(w.s * (w.in - way * 0.15), y, w.v + k * w.w)), to = at(...site.toWorld(w.s * (w.out + way * 0.2), y, w.v + k * w.w));
      assert.ok(map.hasLineOfSight(from, to), `window at ${w.s} ${w.v} of ${d}`);
      assert.ok(!map.hasLineOfSight(from.setY(from.y - low), to.setY(to.y - low)), 'the wall below it is solid');
    }
  }
  const other = Array.from({ length: FLATS }, (_, f) => doorOf(FLAT_SITE, f)).find((d) => !enterable(d))!, shut = windowsOf(other);
  assert.equal(shut.length, 6);
  for (const w of shut) { const y = floorOf(storeyOf(other)) + w.sill + w.tall * 0.6, way = Math.sign(w.out - w.in); assert.ok(!map.hasLineOfSight(at(...SITES[FLAT_SITE].toWorld(w.s * (w.out + way * 0.2), y, w.v)), at(...SITES[FLAT_SITE].toWorld(w.s * (w.in - way * 0.15), y, w.v)))); }
});

test('a player gets through the doors into every room and to everything in it, and never through a wall', () => {
  const none = () => {}, { nav } = map;
  const game = { scene: new THREE.Scene(), world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: { puff: none }, stains: { add: none }, picture: { hurt: 0 }, online: null, time: 0, weapons: { scoped: false, grenades: 0 }, hud: { warn: none, hurt: none }, audio: { step: none, hurt: none, fell: none } };
  const player = new Player(game), input = { x: 0, z: -1, sprint: false, jump: false, fire: false, aim: false }, dir = new THREE.Vector3();
  for (const door of SOME) for (let i = 0; i < SPOTS; i++) {
    const to = front(door, i, 0.55), [x, y, z] = inHall(door);
    player.pos.set(x, y + 0.02, z); player.safe.copy(player.pos);
    nav.updateField([{ x: to[0], y: to[1], z: to[2] }]);
    let near = Infinity;
    for (let t = 0; t < 14 && near > 0.6; t += 1 / 60) {
      if (!nav.steer(player.pos.x, player.pos.z, dir, player.pos.y)) dir.set(to[0] - player.pos.x, 0, to[2] - player.pos.z).normalize();
      player.yaw = Math.atan2(-dir.x, -dir.z);
      player.update(1 / 60, input);
      near = Math.hypot(to[0] - player.pos.x, to[2] - player.pos.z);
      assert.ok(Math.abs(player.pos.y - to[1]) < 0.4, `flat ${door}: height ${player.pos.y - to[1]}`);
    }
    assert.ok(near <= 0.6, `flat ${door}, ${planOf(door).spots[i].kind}: ${near.toFixed(2)} m short, at ${SITES[buildingOf(door)].toLocal(player.pos.x, player.pos.z).map((n) => n.toFixed(2))}`);
  }
});

test('nothing in a flat stands in a wall, in something else or in front of its door', () => {
  for (const door of DOORWAYS) {
    const { walls, pieces, spots } = planOf(door), all = [...pieces, ...spots];
    all.forEach((p, i) => { for (const [k, q] of [...all.slice(i + 1), ...walls.filter((w) => !w.y0)].entries()) assert.ok(p.a1 <= q.a0 + 0.02 || q.a1 <= p.a0 + 0.02 || p.v1 <= q.v0 + 0.02 || q.v1 <= p.v0 + 0.02, `${p.kind} in ${'kind' in q ? q.kind : `wall ${k}`} of ${door}`); });
    assert.ok(all.every((p) => p.a0 > 1.7 && !(Math.abs((p.v0 + p.v1) / 2 - doorAt(door)) < 0.6 && p.a0 < 2.7)));
  }
});

test('E opens and shuts the door one stands at, but not on somebody', () => {
  const room = new Room({ code: 'DOORS', map: shared }), player = room.join('Ana', () => {}), [door] = SOME, { world, doors } = room;
  const stand = (off: number) => { player.pos.set(...inHall(door, off)); return player; };
  assert.equal(doorFor(world, stand(0.8).pos), door);
  assert.ok(doors.use(player) && world.doors[door] === OPEN);
  assert.ok(!doors.use(stand(0)) && world.doors[door] === OPEN, 'someone is in the way');
  assert.ok(doors.use(stand(-1)) && (world.doors[door] as number) === SHUT, 'also from inside');
  assert.ok(!doors.use(stand(-4)));
  const [d] = room.events.filter((e) => e.e === 'door');
  assert.ok(d && d.n === door && d.s === OPEN);
});

for (const type of ['walker', 'runner', 'bloater', 'brute'] as const) test(`a ${type} beats down the door of whoever hides in a flat, which takes it a while`, () => {
  const room = new Room({ code: 'DOORS', map: shared }), player = room.join('Ana', () => {}), door = HERE[1], { world } = room;
  room.waves.held = true; room.waves.update = () => {};
  const at = front(door, 3);
  const [x, y, z] = inHall(door, 1.2), foe = room.horde.spawn(type, x, z, 1, y + 0.1);
  let broke = 0, hurt = 0;
  for (let t = 0; t < 60 && !hurt; t += TICK) {
    player.pos.set(...at); player.eye.set(at[0], at[1] + 1.6, at[2]); player.vel.set(0, 0, 0); player.idle = 0; player.hp = 100;
    room.tick();
    if (!broke && world.doors[door] === BROKEN) broke = t;
    if (!broke) assert.equal(player.hp, 100, 'nobody is hurt through a door');
    else if (player.hp < 100) hurt = t;
  }
  assert.ok(broke > (type === 'brute' ? 2 : 4) && broke < 45, `${type} took ${broke} s, ${foe.state} at ${SITES[FLAT_SITE].toLocal(foe.pos.x, foe.pos.z).map((n) => n.toFixed(2))}`);
  assert.ok(hurt > broke, 'and then comes in');
  assert.ok(DOORS.hp > 0);
});
