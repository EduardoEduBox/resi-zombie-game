import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { Collision } from '../src/sim/collision.ts';
import { ROLL } from '../src/sim/roll.ts';
import { decodeMove } from '../src/sim/protocol.ts';

interface Body {
  pos: THREE.Vector3; vel: THREE.Vector3; yaw: number; onGround: boolean; stamina: number; roll: number; rollYaw: number;
  thirdPerson: boolean; tp: number;
  rig: { root: THREE.Object3D; hips: THREE.Object3D }; reset(x: number, z: number): void;
  update(dt: number, input: object): void; updateCamera(camera: THREE.PerspectiveCamera, dt: number): void;
}
const file = '../src/player.ts';
const { Player } = await import(file) as { Player: new (game: object) => Body };
const onlineFile = '../src/online.ts';
const { Online } = await import(onlineFile) as { Online: new (game: object, net: object, joined: object) => { sendT: number; report(dt: number): void } };
let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });
const STEP = 1 / 60;

function setup() {
  const toasts: string[] = [], none = () => {};
  const game = {
    scene: new THREE.Scene(), world: map, obstacles: [], mapOnly: true, online: null, time: 0, settings: { fov: 75 },
    hud: { warn: none, toast: (s: string) => toasts.push(s) }, audio: { step: none },
    weapons: { swing: null, scoped: false },
  };
  const player = new Player(game);
  player.reset(map.nav.cellX(map.home), map.nav.cellZ(map.home));
  const step = (over: Partial<{ x: number; z: number; roll: boolean; jump: boolean; sprint: boolean }> = {}) =>
    player.update(STEP, { x: 0, z: 0, roll: false, jump: false, sprint: false, fire: false, aim: false, stab: false, ...over });
  for (let i = 0; i < 30; i++) step();
  player.yaw = 0;
  return { player, step, toasts };
}

test('rolling spends exactly 40% and follows all movement directions, including diagonals', () => {
  for (const [x, z] of [[0, -1], [-1, 0], [0, 1], [1, 0], [1, -1]]) {
    const { player, step } = setup(), start = player.pos.clone(), length = Math.hypot(x, z);
    step({ x, z, roll: true });
    assert.ok(Math.abs(player.stamina - (1 - ROLL.energy)) < 1e-10);
    assert.ok(player.roll > 0);
    assert.ok(Math.abs(player.vel.x - x / length * ROLL.speed) < 1e-8);
    assert.ok(Math.abs(player.vel.z - z / length * ROLL.speed) < 1e-8);
    assert.ok((player.pos.x - start.x) * x + (player.pos.z - start.z) * z > 0);
    const turn = Math.sin(player.roll * Math.PI);
    assert.ok(Math.abs(player.rig.hips.quaternion.x - (-z / length) * turn) < 1e-8, 'forward/backward rotation');
    assert.ok(Math.abs(player.rig.hips.quaternion.z - (x / length) * turn) < 1e-8, 'sideways rotation');
  }
});

test('a roll keeps its direction, does not repeat while held, and resets its pose', () => {
  const { player, step } = setup();
  step({ z: -1, roll: true });
  player.yaw = Math.PI / 2;
  step({ x: 1, roll: true, jump: true });
  assert.ok(Math.abs(player.vel.x) < 1e-8 && player.vel.z < 0);
  assert.ok(Math.abs(player.rig.root.rotation.y - Math.PI) < 1e-8, 'body keeps its starting orientation');
  assert.ok(player.onGround, 'cannot jump during a roll');
  for (let i = 0; i < Math.ceil(ROLL.duration / STEP) + 1; i++) step({ z: -1, roll: true });
  assert.equal(player.roll, 0);
  assert.equal(player.rig.hips.rotation.x, 0);
  assert.ok(player.stamina >= 1 - ROLL.energy, 'holding the key did not spend energy again');
  step({ z: -1 });
  step({ z: -1, roll: true });
  assert.ok(player.roll > 0, 'a new press starts another roll');
});

test('first-person view turns through a full revolution in the roll direction', () => {
  for (const [x, z] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const { player, step } = setup(), camera = new THREE.PerspectiveCamera();
    step({ x, z, roll: true });
    player.roll = 0.25;
    player.updateCamera(camera, STEP);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    assert.ok(Math.abs(up.x - x) < 1e-8 && Math.abs(up.z - z) < 1e-8, `quarter turn for ${x}, ${z}`);
    player.roll = 0.5;
    player.updateCamera(camera, STEP);
    assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y < -0.999, 'upside down halfway');
    player.roll = 0.999;
    player.updateCamera(camera, STEP);
    assert.ok(camera.quaternion.angleTo(new THREE.Quaternion()) < 0.01, 'returns to the original view');
    player.thirdPerson = true;
    player.tp = 1;
    player.roll = 0.5;
    player.updateCamera(camera, STEP);
    assert.ok(camera.quaternion.angleTo(new THREE.Quaternion()) < 1e-8, 'third-person camera stays upright');
  }
});

test('multiplayer reports the beginning and end of a roll before the next shot', () => {
  const sent: ArrayBuffer[] = [], player = {
    alive: true, held: -1, onGround: true, sprinting: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, battery: 0,
  };
  const online = new Online({ player, weapons: { aiming: false, reloading: 0, current: 'pistol' }, story: { state: {} } },
    { send: (data: ArrayBuffer) => sent.push(data) }, { code: 'TEST', you: 1, pickups: [] });
  online.sendT = 1;
  online.report(STEP);
  assert.equal(sent.length, 0);
  player.roll = 0.2;
  online.report(STEP);
  assert.ok(decodeMove(new Uint8Array(sent.at(-1)!))!.roll > 0);
  player.roll = 0;
  online.report(STEP);
  assert.equal(sent.length, 2);
  assert.equal(decodeMove(new Uint8Array(sent[1]))!.roll, 0);
});

test('rolling requires a direction, enough energy and ground contact', () => {
  const { player, step, toasts } = setup();
  step({ roll: true });
  assert.equal(player.roll, 0);
  assert.equal(player.stamina, 1);
  assert.equal(toasts.at(-1), 'Ande para rolar');
  step();
  player.stamina = ROLL.energy - 0.01;
  step({ z: -1, roll: true });
  assert.equal(player.roll, 0);
  assert.equal(toasts.at(-1), 'Sem energia para rolar');
  step();
  player.stamina = 1;
  player.onGround = false;
  step({ z: -1, roll: true });
  assert.equal(player.roll, 0);
  assert.equal(toasts.at(-1), 'Espere tocar o chão para rolar');
});
