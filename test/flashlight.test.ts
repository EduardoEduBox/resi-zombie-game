import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { BATTERY, DROP_SHARE, cellsLeft, lifeOf } from '../src/sim/pickups.ts';
import { decodeMove, decodeSnapshot, encodeMove, type ServerMessage } from '../src/sim/protocol.ts';
import type { ZombieType } from '../src/sim/types.ts';
import type { PickupKind } from '../src/sim/weapons.ts';

interface Body { battery: number; torch: boolean; hp: number; reset(x: number, z: number): void; toggleTorch(): void; collect(kind: PickupKind): void; update(dt: number, input: object): void }
interface Bearer { torch: boolean; lamp: THREE.Object3D; yaw: number; pitch: number }
interface Lights { slots: { light: THREE.SpotLight }[]; quality: number; update(dt: number, mates: Bearer[], eye: THREE.Vector3, power: number, dark: number): void }
const files = ['../src/player.ts', '../src/weapons.ts', '../src/torches.ts']; // in variables, because the types behind them need a browser and these files are checked without
const [{ Player }, { Weapons }, { Torches }] = await Promise.all(files.map((f) => import(f))) as [{ Player: new (game: object) => Body }, { Weapons: new (game: object) => object }, { Torches: new (scene: THREE.Scene, map: object) => Lights }];

let map: Collision;
before(() => { map = loadMap(); });

const { cells, drop: GAIN, lasts } = BATTERY, STEP = 1 / 20;

/** The player of the browser, standing still. */
function page(over: object = {}) {
  const none = () => { }, toasts: string[] = [];
  const game = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: { puff: none }, stains: { add: none }, picture: { hurt: 0 }, online: null, time: 0, settings: { fov: 75 }, input: {}, stats: {},
    hud: { warn: none, toast: (s: string) => { toasts.push(s); } }, audio: { step: none, click: none, pickup: none }, ...over,
  };
  const player = new Player(game);
  Object.assign(game, { player, weapons: new Weapons(Object.assign(game, { player })) });
  const { nav, home } = map;
  player.reset(nav.cellX(home), nav.cellZ(home));
  const still = { x: 0, z: 0, jump: false, sprint: false, fire: false, aim: false, stab: false };
  const run = (seconds: number) => { for (let i = Math.round(seconds / STEP); i > 0; i--) player.update(STEP, still); };
  return { player, toasts, run };
}

/** A player on the server whose page reports a charge. */
function room() {
  const inbox: ServerMessage[] = [], r = new Room({ code: 'TEST7', map });
  r.waves.update = () => {};
  r.pickups.spread = () => {};
  const player = r.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  const drop = () => { r.pickups.drop('battery', player.pos.x, player.pos.z); r.tick(); };
  const report = (battery: number, torch = false) => player.move(decodeMove(new Uint8Array(encodeMove(player.seq, { alive: true, onGround: true, weapon: 'pistol', pos: player.pos, yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, battery, torch })))!);
  return { room: r, player, inbox, drop, report };
}

test('only light uses up the battery, one cell after another', () => {
  const { player, run } = page();
  run(lasts);
  assert.deepEqual([player.torch, player.battery], [false, cells], 'a game starts with the light off and all cells');
  player.toggleTorch();
  run(lasts * 2.5);
  assert.equal(cellsLeft(player), cells - 2);
  player.toggleTorch();
  const { battery } = player;
  run(lasts);
  assert.equal(player.battery, battery);
});

test('the light goes out with the last cell and needs a new one', () => {
  const { player, toasts, run } = page();
  player.battery = 1;
  player.toggleTorch();
  run(lasts - 1);
  assert.deepEqual([player.torch, cellsLeft(player), toasts.length], [true, 1, 0]);
  run(2);
  assert.deepEqual([player.torch, player.battery, toasts.length], [false, 0, 1], 'and the player hears why');
  player.toggleTorch();
  assert.deepEqual([player.torch, toasts.length], [false, 2]);
  player.collect('battery');
  assert.deepEqual([player.torch, player.battery], [false, GAIN]);
  player.toggleTorch();
  assert.equal(player.torch, true);
});

test('looking around the map without zombies costs no battery', () => {
  const { player, run } = page({ mapOnly: true });
  player.toggleTorch();
  run(lasts * 2);
  assert.deepEqual([player.torch, player.battery], [true, cells]);
});

test('the server hands out batteries by what the page reports', () => {
  const { room: r, player, inbox, drop, report } = room();
  drop();
  assert.equal(r.pickups.list.length, 1, 'nobody takes one they have no room for');
  report(cells - 0.5);
  r.tick();
  assert.equal(r.pickups.list.length, 1, 'not even after the first moments of light');
  report(cells - 1);
  r.tick();
  assert.deepEqual([r.pickups.list.length, player.battery], [0, cells], 'never more than it holds');
  assert.ok(inbox.some((m) => m.t === 'got' && m.k === 'battery'), 'the page hears of it');
  report(0);
  drop();
  assert.equal(player.battery, GAIN);
});

test('whole cells arrive whole', () => {
  const { player, report } = room();
  for (let n = 0; n <= cells; n++) { report(n); assert.equal(cellsLeft(player), n); }
});

test('coming back from being down brings a full battery, being sent back does not', () => {
  const { player, report } = room();
  report(2);
  player.place(player.pos.clone(), 'fix');
  assert.equal(player.battery, 2);
  player.place(player.pos.clone(), 'revive');
  assert.equal(player.battery, cells);
});

test('every kind of zombie may leave a battery behind', () => {
  const { room: r, player } = room();
  const share = (type: ZombieType, n = 6000) => {
    const z = r.horde.spawn(type, player.pos.x + 5, player.pos.z, 1);
    let found = 0;
    for (let i = 0; i < n; i++) { r.pickups.list = []; r.pickups.lootFrom(z, player); found += r.pickups.list.filter((p) => p.kind === 'battery').length; }
    return found / n;
  };
  for (const type of ['walker', 'runner', 'flyer', 'bloater'] as const) { const s = share(type); assert.ok(s > 0.02 * DROP_SHARE && s < 0.4, `${type}: ${s}`); }
  assert.equal(share('brute', 50), 1);
  assert.equal(lifeOf('battery'), lifeOf('pistol'), 'it stays as long as ammunition');
});

test('everyone in the room hears whose light is on', () => {
  const { room: r, player, report } = room();
  let seen: boolean | undefined;
  r.join('Bia', (m) => { if (m instanceof ArrayBuffer) seen = decodeSnapshot(m)!.players.find((p) => p.id === player.id)!.torch; });
  const told = () => { r.tick(); return seen; };
  assert.equal(told(), false);
  report(cells, true);
  assert.equal(told(), true);
  report(0, true);
  assert.equal(told(), false, 'there is no light without a battery');
  report(cells, true);
  player.place(player.pos.clone(), 'restart');
  assert.equal(told(), false, 'a new game begins with the light off');
});

test('the lights of the nearest teammates shine where they look, and not through walls', () => {
  const WALL = 6, torches = new Torches(new THREE.Scene(), { raycast: () => ({ distance: WALL }) }), eye = new THREE.Vector3();
  const mates = [30, 5, 20, 10, 15].map((x): Bearer => { const lamp = new THREE.Object3D(); lamp.position.set(x, 1.3, 0); return { torch: true, lamp, yaw: 0, pitch: 0 }; });
  const run = () => { for (let i = 0; i < 20; i++) torches.update(STEP, mates, eye, 5, 1); };
  const lit = () => torches.slots.filter(({ light }) => light.visible && light.intensity > 0).map(({ light }) => light.position.x).sort((a, b) => a - b);
  torches.quality = 2;
  run();
  assert.deepEqual(lit(), [5, 10, 15]);
  for (const { light } of torches.slots) {
    assert.ok(light.target.position.z < light.position.z - 5, 'yaw 0 looks along -z');
    assert.ok(light.distance > WALL && light.distance < WALL * 2);
  }
  mates[1].torch = false;
  torches.update(STEP, mates, eye, 5, 1);
  assert.ok(!lit().includes(5), 'it goes out at once');
  run();
  assert.deepEqual(lit(), [10, 15, 20], 'and the next one gets its light');
  torches.quality = 0;
  run();
  assert.deepEqual(lit(), [10]);
  mates.length = 0;
  run();
  assert.deepEqual(lit(), []);
});
