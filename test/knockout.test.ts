import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { ServerPlayer } from '../server/player.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { KNOCKOUT } from '../src/sim/knockout.ts';
import { TICK, decodeSnapshot, type Message, type PlayerState, type ServerMessage } from '../src/sim/protocol.ts';
import type { Point } from '../src/sim/util.ts';
import { WEAPONS } from '../src/sim/weapons.ts';
import { Posture, stanceOf, type Stance } from '../src/stance.ts';
import { makeSurvivor, poseSurvivor, type SurvivorPose } from '../src/survivor.ts';

let map: Collision;
before(() => { map = loadMap(); });

/** A room without waves. Everyone stands in one spot. */
function setup(names = ['Ana', 'Bia']) {
  const room = new Room({ code: 'TEST2', map });
  room.waves.update = () => {};
  const people = names.map((name) => {
    const inbox: ServerMessage[] = [], seen: PlayerState[][] = [];
    const player = room.join(name, (m) => { if (m instanceof ArrayBuffer) seen.push(decodeSnapshot(m)!.players); else inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
    player.kick = () => room.leave(player);
    const all = <T extends ServerMessage['t']>(t: T) => inbox.filter((m): m is Message<T> => m.t === t);
    return { player, all, sees: (id: number) => seen.at(-1)!.find((p) => p.id === id)!, events: () => all('ev').flatMap((m) => m.ev.map((e) => e.e)) };
  });
  for (const { player } of people) player.pos.copy(people[0].player.pos);
  return { room, people };
}
const run = (room: Room, seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds / TICK); i++) { each?.(); room.tick(); } };
const knock = (p: ServerPlayer) => p.damage(1e3, null);
const move = (p: ServerPlayer, pos: Point) => p.move({ seq: p.seq, pos: { ...pos }, yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, torch: false, spinning: false, weapon: 'pistol', battery: 3 });

test('whoever runs out of health is knocked out: unhurt, and out of the fight when nobody comes', () => {
  const { room, people: [a, b] } = setup();
  knock(b.player);
  assert.equal(b.all('hurt').at(-1)?.down, KNOCKOUT.lasts);
  assert.equal(b.player.alive, false);
  b.player.damage(50, b.player.pos);
  assert.equal(b.all('hurt').length, 1, 'nothing hurts them any more');
  assert.equal(b.player.takeShot({ w: 'pistol', o: b.player.eye.toArray(), d: [0, 0, 1], s: 0, seed: 1, at: room.time }), null);
  const z = room.horde.spawn('walker', b.player.pos.x + 1, b.player.pos.z, 1);
  room.tick();
  assert.equal(z.target, a.player, 'zombies leave them alone');
  room.horde.clear();
  run(room, KNOCKOUT.lasts - 1);
  assert.ok(a.sees(b.player.id).down > 0 && !a.events().includes('out'));
  run(room, 1.5);
  assert.equal(a.sees(b.player.id).down, 0);
  assert.equal(a.events().filter((e) => e === 'out').length, 1);
  room.help(a.player, { id: b.player.id });
  run(room, KNOCKOUT.help + 1);
  assert.equal(b.player.alive, false, 'now it is too late');
  room.onWaveCleared(1);
  assert.ok(b.player.alive, 'they return with the next wave, as before');
});

test('knocked out, one crawls but cannot run', () => {
  const { room, people: [, { player, all }] } = setup();
  run(room, 1);
  knock(player);
  const { nav } = room.world, from = player.pos.clone(), way = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * 0.785), Math.sin(k * 0.785)]).find(([x, z]) => nav.canStand(from.x + x * 5, from.z + z * 5, from.y))!;
  let far = 0;
  const go = (speed: number, seconds: number) => run(room, seconds, () => { far += speed * TICK; move(player, { x: from.x + way[0] * far, y: from.y, z: from.z + way[1] * far }); });
  const fixes = all('place').length;
  go(KNOCKOUT.speed, 4);
  assert.ok(player.pos.distanceTo(from) > KNOCKOUT.speed * 3.8);
  assert.equal(all('place').length, fixes);
  go(8, 6);
  assert.ok(all('place').length > fixes, 'the server puts them back');
});

test('a friend needs five seconds without a break to help somebody up', () => {
  const { room, people: [a, b] } = setup(), help = (id: number) => room.help(a.player, { id }), { id } = b.player;
  assert.ok(KNOCKOUT.help >= 5);
  b.player.ammo.pistol = 0;
  knock(b.player);
  run(room, 3);
  help(id);
  run(room, KNOCKOUT.help - 0.5, () => help(id)); // repeating it does not help
  const mate = a.sees(id);
  assert.ok(!mate.alive && mate.saved > 0.8 && mate.saved < 1);
  assert.equal(b.sees(a.player.id).helps, id);
  assert.equal(a.player.takeShot({ w: 'pistol', o: a.player.eye.toArray(), d: [0, 0, 1], s: 0, seed: 1, at: room.time }), null, 'both hands are busy');
  help(0);
  run(room, 0.2);
  assert.equal(a.sees(id).saved, 0, 'all over again');
  help(id);
  const since = room.time;
  while (!b.player.alive && room.time - since < 9) room.tick();
  assert.ok(room.time - since >= KNOCKOUT.help - 1e-6, `after ${room.time - since} s`);
  assert.ok(room.time - since < KNOCKOUT.help + 0.2);
  assert.equal(b.player.hp, KNOCKOUT.hp);
  assert.deepEqual(b.all('up').map((m) => [m.hp, m.by]), [[KNOCKOUT.hp, 'Ana']]);
  assert.equal(b.player.ammo.pistol, WEAPONS.pistol.loaded + WEAPONS.pistol.reserve);
  assert.equal(a.player.helps, 0);
  b.player.damage(10, null);
  assert.equal(b.player.hp, KNOCKOUT.hp, 'nothing hurts them while they get up');
  run(room, KNOCKOUT.rise + 0.1);
  assert.ok(a.events().includes('saved'));
  b.player.damage(10, null);
  assert.equal(b.player.hp, KNOCKOUT.hp - 10);
});

test('time does not run out under the hands of a friend', () => {
  const { room, people: [a, b] } = setup();
  knock(b.player);
  run(room, KNOCKOUT.lasts - 1);
  room.help(a.player, { id: b.player.id });
  run(room, KNOCKOUT.help + 0.2);
  assert.ok(b.player.alive);
});

test('help ends when the friend goes away, is knocked out or leaves, and only one can help', () => {
  const start = () => { const s = setup(['Ana', 'Bia', 'Cris']), [a, b, c] = s.people.map((p) => p.player); knock(b); s.room.help(a, { id: b.id }); run(s.room, 1); assert.ok(b.saved > 0); return { room: s.room, a, b, c }; };
  const away = start();
  away.a.pos.x += KNOCKOUT.reach * 2;
  away.room.tick();
  assert.deepEqual([away.a.helps, away.b.saved], [0, 0]);
  const hit = start();
  knock(hit.a);
  hit.room.tick();
  assert.deepEqual([hit.a.helps, hit.b.saved], [0, 0]);
  const gone = start();
  gone.room.leave(gone.a);
  gone.room.tick();
  assert.equal(gone.b.saved, 0);
  const both = start();
  both.room.help(both.c, { id: both.b.id });
  assert.equal(both.c.helps, 0);
});

test('nobody is helped from afar, on their feet, or by nonsense', () => {
  const { room, people: [{ player: a }, { player: b }] } = setup();
  for (const id of [b.id, a.id, 0, 99, -1, 'x', null, {}, undefined]) { room.help(a, { id }); assert.equal(a.helps, 0, String(id)); }
  knock(b);
  a.pos.x += KNOCKOUT.reach * 2;
  room.help(a, { id: b.id });
  assert.equal(a.helps, 0);
});

test('when the last one goes down the game is over at once', () => {
  const { room, people: [{ player: a }, { player: b }] } = setup();
  knock(b);
  knock(a);
  assert.ok(room.over);
  assert.deepEqual([a.down, b.down], [0, 0]);
  run(room, 13);
  assert.ok(!room.over && a.alive && b.alive);
  assert.equal(b.hp, b.maxHp);
});

/** Lowest point of the limbs of a body, as it is drawn. */
function lowest(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  let y = Infinity;
  const p = new THREE.Vector3();
  root.traverseVisible((o) => { const g = (o as THREE.Mesh).geometry?.attributes.position; if (g) for (let i = 0; i < g.count; i++) y = Math.min(y, p.fromBufferAttribute(g as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).y); });
  return y;
}

test('bodies stay on the ground in every pose, flow from one into the next, and stand as before in the end', () => {
  const { rig, gunMount, knife } = makeSurvivor(), posture = new Posture(rig, gunMount);
  gunMount.clear();
  const s: SurvivorPose = { pos: new THREE.Vector3(), camY: 0, yaw: 0.4, pitch: 0, phase: 0, gait: 0, onGround: true, air: 0, sprinting: false, roll: 0, rollYaw: 0, rollFacing: 0, recoil: 0, knife, swing: null, throwT: Infinity, alive: true, deadT: 0, down: 1, posture, patient: new THREE.Vector3(0.5, 0, 0) };
  const turns = () => [rig.hips, rig.torso, rig.head, rig.armL, rig.legL, rig.shinR].map((o) => o.quaternion.clone());
  poseSurvivor(rig, gunMount, s);
  const upright = turns();
  let last = upright;
  for (const want of ['crawl', 'lie', 'crawl', 'lie', 'knee', 'stand', 'help', 'stand'] as Stance[]) {
    for (let t = 0; t < 1.5; t += 1 / 60) {
      s.phase += 0.05;
      posture.update(1 / 60, want);
      poseSurvivor(rig, gunMount, s);
      const now = turns();
      now.forEach((q, i) => assert.ok(q.angleTo(last[i]) < 0.25, `${want} jumps by ${q.angleTo(last[i])}`));
      last = now;
    }
    const y = lowest(rig.root);
    assert.ok(y > -0.09 && y < 0.09, `${want}: ${y.toFixed(3)} m above the ground`);
    if (want === 'help') assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.quaternion).x > 0.99, 'turned to the friend');
  }
  turns().forEach((q, i) => assert.ok(q.angleTo(upright[i]) < 1e-6));
});

test('the pose follows from what the server says', () => {
  const of = (over: Partial<Parameters<typeof stanceOf>[0]>) => stanceOf({ alive: true, down: 0, saved: 0, rise: 0, helps: false, ...over });
  assert.deepEqual([of({}), of({ helps: true }), of({ rise: KNOCKOUT.rise }), of({ alive: false, down: 9 }), of({ alive: false, down: 9, saved: 0.1 })], ['stand', 'help', 'knee', 'crawl', 'lie']);
});
