import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { SITES } from '../src/sim/building.ts';
import { BULL } from '../src/sim/bull.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK } from '../src/sim/protocol.ts';
import { TYPES, TYPE_NAMES, type ZombieType } from '../src/sim/types.ts';
import type { Point } from '../src/sim/util.ts';

interface Body {
  pos: THREE.Vector3; eye: THREE.Vector3; focus: Point; yaw: number; pitch: number; hp: number; onGround: boolean; held: number; ghost: boolean; readonly alive: boolean;
  reset(x: number, z: number): void; haunt(on: boolean): void; seize(by: number): void; damage(amount: number, from: Point | null): void;
  update(dt: number, input: object): void; updateCamera(camera: THREE.PerspectiveCamera, dt: number): void;
}
type SpotFor = (type: ZombieType, by: object, world: Collision, others: { pos: Point; type: ZombieType; alive: boolean }[]) => THREE.Vector3 | null;
const files = ['../src/player.ts', '../src/sandbox.ts']; // in variables, because the types behind them need a browser and these files are checked without
const [{ Player }, { spotFor }] = await Promise.all(files.map((f) => import(f))) as [{ Player: new (game: object) => Body }, { spotFor: SpotFor }];

let map: Collision;
before(() => { map = loadMap(); });

const STEP = 1 / 60;
const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** The player of the browser in the car park, in a game where the map is free to roam. */
function page() {
  const none = () => { }, camera = new THREE.PerspectiveCamera();
  const game = {
    scene: new THREE.Scene(), camera, world: map, obstacles: [], roaming: true, online: null, time: 0, settings: { fov: 75 }, picture: { hurt: 0 },
    hud: { warn: none, toast: none, hurt: none }, audio: { step: none, fell: none, hurt: none }, weapons: { swing: null, scoped: false, brace: 0, stride: 1 }, onPlayerDeath: () => assert.fail('nobody should die here'),
  };
  const player = new Player(game);
  player.reset(map.nav.cellX(map.home), map.nav.cellZ(map.home));
  const run = (seconds: number, over: object = {}) => {
    for (let t = 0; t < seconds - 1e-6; t += STEP) { player.update(STEP, { x: 0, z: 0, jump: false, roll: false, sprint: false, fire: false, aim: false, stab: false, ...over }); player.updateCamera(camera, STEP); }
  };
  run(0.5);
  return { player, camera, run };
}

/** Someone in a room without waves, who stands still. */
function room() {
  const r = new Room({ code: 'TEST9', map }), player = r.join('Ana', () => {});
  r.waves.update = () => {};
  r.pickups.spread = () => {};
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) { player.idle = 0; r.tick(); } };
  return { r, player, run };
}

test('frozen zombies stand still and hurt nobody, and go on afterwards', () => {
  const { r, player, run } = room(), z = r.horde.spawn('walker', player.pos.x + 4, player.pos.z, 1);
  run(1.5);
  assert.equal(z.state, 'chase');
  r.horde.freeze(true);
  const was = z.pos.clone(), { t, yaw, phase } = z;
  run(5);
  assert.deepEqual([z.pos.distanceTo(was), z.t, z.yaw, z.phase, player.hp], [0, t, yaw, phase, player.maxHp]);
  r.horde.freeze(false);
  run(5);
  assert.ok(z.pos.distanceTo(was) > 1 && player.hp < player.maxHp, 'it comes and claws');
});

test('while frozen, new ones still come out of the ground, and dead ones go away', () => {
  const { r, player, run } = room();
  r.horde.freeze(true);
  const kinds = TYPE_NAMES.map((type, i) => r.horde.spawn(type, player.pos.x - 10 + i * 4, player.pos.z, 1));
  run(2);
  assert.deepEqual(kinds.map((z) => z.state), kinds.map(() => 'chase'));
  const [first] = kinds;
  assert.ok(first.damage(first.hp * 2, false, new THREE.Vector3(1, 0, 0), 1, first.pos), 'a shot still kills');
  run(6);
  assert.deepEqual([r.horde.list.includes(first), r.horde.aliveCount], [false, kinds.length - 1]);
  r.horde.clear();
  assert.equal(r.horde.frozen, false, 'a new game begins with everything moving');
});

test('a frozen bull lets go of whoever is on its horns', () => {
  const { r, player } = room(), bull = r.horde.spawn('bull', player.pos.x, player.pos.z - 9, 1);
  bull.set('charge');
  bull.prey.push(player);
  player.seize(bull.id);
  r.horde.freeze(true);
  assert.equal(player.held, -1);
});

test('a spectator flies through walls, is not there for the rules, and comes down where they are', () => {
  const { player, camera, run } = page(), left = player.pos.clone();
  player.seize(7);
  player.haunt(true);
  assert.deepEqual([player.alive, player.held], [false, -1]);
  player.damage(60, null);
  assert.equal(player.hp, 100);

  // Straight through the nearest building.
  const { nav } = map, eye = player.eye.clone(), to = SITES.map((s) => new THREE.Vector3(s.x, s.y, s.z)).sort((a, b) => flat(a, eye) - flat(b, eye))[0], far = flat(to, eye) + 12;
  player.yaw = Math.atan2(eye.x - to.x, eye.z - to.z);
  let inside = false;
  for (let i = 0; i < 60 * 20 && flat(player.eye, eye) < far; i++) { run(STEP, { z: -1 }); inside ||= nav.buildingAt(player.eye) >= 0; }
  assert.ok(inside && flat(player.eye, eye) >= far, 'nothing stops them');
  assert.ok(camera.position.distanceTo(player.eye) < 1e-9 && player.focus === player.eye);
  assert.equal(player.pos.distanceTo(left), 0, 'the body stays');

  const high = player.eye.y;
  run(1, { jump: true });
  assert.ok(player.eye.y > high + 5);
  player.haunt(false);
  assert.ok(player.alive && flat(player.pos, player.eye) < 1.5 && player.focus === player.pos);
  run(4);
  assert.ok(player.onGround && flat(player.pos, left) > 20 && player.hp === 100, 'the fall costs nothing');
});

test('a spectator under the ground comes up again', () => {
  const { player, run } = page();
  player.haunt(true);
  run(1, { roll: true });
  assert.ok(player.eye.y < player.pos.y - 3);
  player.haunt(false);
  run(1);
  assert.ok(player.onGround && Math.abs(player.pos.y - map.nav.heightAt(player.pos.x, player.pos.z)) < 0.4);
});

test('zombies are called to where there is room, in sight, ahead, and not into each other', () => {
  const { player } = page(), others: { pos: THREE.Vector3; type: ZombieType; alive: boolean }[] = [];
  for (const type of [...TYPE_NAMES, ...TYPE_NAMES]) {
    const at = spotFor(type, player, map, others)?.clone();
    assert.ok(at, type);
    assert.ok(map.nav.canStand(at.x, at.z, at.y) && map.hasLineOfSight(player.eye, at.clone().setY(at.y + 2)), type);
    assert.ok(others.every((o) => flat(o.pos, at) >= TYPES[o.type].radius + TYPES[type].radius), type);
    assert.ok(flat(at, player.pos) >= (type === 'bull' ? BULL.charge.least : 4), type);
    others.push({ pos: at, type, alive: true });
  }
  const ahead = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), first = others[0].pos.clone().sub(player.pos).setY(0).normalize();
  assert.ok(first.dot(ahead) > 0.5, 'the first one stands ahead');
});

test('a spectator points at where a zombie should be', () => {
  const { player, run } = page();
  player.haunt(true);
  run(1, { jump: true });
  player.pitch = -0.7;
  const at = spotFor('walker', player, map, []), aim = map.raycast(player.eye, new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')))!.point;
  assert.ok(at && flat(at, aim) < 3, `${at?.toArray()} instead of ${aim.toArray()}`);
});
