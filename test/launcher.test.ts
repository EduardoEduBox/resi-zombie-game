import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK, type ServerMessage } from '../src/sim/protocol.ts';
import type { Triple } from '../src/sim/util.ts';
import { GRENADE, GUNS, LAUNCHER, SECONDARY, secondaryOf, type PickupKind } from '../src/sim/weapons.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

const { drop, max, rate } = SECONDARY.launcher;

function setup({ rounds = max, guns = ['gun-smg'] as PickupKind[] } = {}) {
  const room = new Room({ code: 'TEST7', map }), inbox: ServerMessage[] = [];
  room.waves.update = () => {};
  room.pickups.spread = () => {};
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  for (const g of guns) player.collect(g);
  player.secondary.launcher = rounds;
  const run = (s: number) => { for (let t = 0; t < s; t += TICK) room.tick(); };
  const pull = (d: Triple = [0, 1, 0], over: object = {}) => room.second(player, { w: 'smg', o: player.eye.toArray(), d, ...over });
  const lay = (kind: PickupKind) => { room.pickups.drop(kind, player.pos.x, player.pos.z); room.tick(); return room.pickups.list.length; };
  run(0.5);
  return { room, player, inbox, run, pull, lay, events: () => inbox.flatMap((m) => (m.t === 'ev' ? m.ev : [])) };
}

/** A walker that stands still, this far away in plain view, and the way there from the eye. */
function target({ room, player }: ReturnType<typeof setup>, far: number, up = 1.1) {
  const { nav } = room.world;
  for (let a = 0; a < 6.3; a += 0.1) {
    const x = player.pos.x + Math.cos(a) * far, z = player.pos.z + Math.sin(a) * far;
    if (!nav.canStand(x, z, player.pos.y)) continue;
    const zombie = room.horde.spawn('walker', x, z, 1), at = zombie.pos.clone().setY(zombie.pos.y + up);
    if (room.world.hasLineOfSight(player.eye, at)) { zombie.update = () => true; zombie.set('chase'); return { zombie, dir: at.sub(player.eye).normalize().toArray() as Triple }; }
    room.horde.clear();
  }
  throw new Error('no free spot for a target');
}

test('rounds for the launcher come from zombies, one at a time, up to the most one can carry', () => {
  const { room, player, lay } = setup({ rounds: 0 });
  assert.deepEqual([drop, max], [1, 3]);
  for (let n = 1; n <= max; n++) { assert.equal(lay('launcher'), 0); assert.equal(player.secondary.launcher, n); }
  assert.equal(lay('launcher'), 1, 'someone with full pockets leaves it');
  assert.equal(player.secondary.launcher, max);
  player.secondary.launcher = 0;
  room.pickups.list = [];
  for (let n = 1; n < 5; n++) room.onWaveCleared(n);
  assert.equal(player.secondary.launcher, 0, 'clearing waves gives none');
});

test('without the SMG they stay on the ground, and nobody drops any', () => {
  const { room, player, lay } = setup({ rounds: 0, guns: GUNS.filter((g) => g !== 'pistol' && !secondaryOf(g)).map((g) => `gun-${g}` as PickupKind) });
  const z = room.horde.spawn('walker', player.pos.x + 5, player.pos.z, 1);
  const share = (n: number) => { let k = 0; for (let i = 0; i < n; i++) { room.pickups.list = []; room.pickups.lootFrom(z, player); k += room.pickups.list.filter((p) => p.kind === 'launcher').length; } room.pickups.list = []; return k / n; };
  assert.equal(share(3000), 0);
  assert.equal(lay('launcher'), 1);
  assert.equal(player.secondary.launcher, 0);
  room.pickups.list = [];
  player.collect('gun-smg');
  assert.equal(player.secondary.launcher, 0, 'the gun comes without any');
  const found = share(6000);
  assert.ok(found > 0.03 && found < 0.15, `now and then: ${found}`);
});

test('they are kept after being down, but not for a new game', () => {
  const { player } = setup({ rounds: 2 });
  player.restock(); player.place(player.pos.clone(), 'revive');
  assert.equal(player.secondary.launcher, 2);
  player.newGame();
  assert.equal(player.secondary.launcher, 0);
});

test('a round goes off at the zombie it hits, with the blast of a grenade, and is scored', () => {
  const s = setup({ rounds: 1 }), { room, player, inbox, run, pull, events } = s, { zombie, dir } = target(s, 10);
  pull(dir);
  assert.equal(player.secondary.launcher, 0);
  assert.equal(room.grenades.list.length, 1);
  run(10 / LAUNCHER.speed + 0.1);
  assert.equal(room.grenades.list.length, 0, 'long before any fuse');
  assert.equal(zombie.alive, false);
  const boom = events().find((e) => e.e === 'boom')!;
  assert.ok(boom.e === 'boom' && Math.hypot(boom.p[0] - zombie.pos.x, boom.p[2] - zombie.pos.z) < 0.8, 'at the zombie, not behind it');
  assert.ok(events().some((e) => e.e === 'toss' && e.k === 'launcher' && e.by === player.id));
  assert.ok(events().some((e) => e.e === 'kill' && e.w === 'launcher'));
  assert.equal(player.kills, 1);
  assert.ok(inbox.some((m) => m.t === 'mark' && m.kill));
});

test('it goes off at the ground, where it does not bounce, and hurts who stands close to that', () => {
  const s = setup(), { room, run, pull, events } = s, { zombie } = target(s, 7);
  const beside = zombie.pos.clone().lerp(s.player.pos, 0.25); // on the ground, short of its feet
  pull(beside.sub(s.player.eye).normalize().toArray() as Triple);
  run(0.6);
  assert.equal(room.grenades.list.length, 0);
  assert.equal(zombie.alive, false);
  assert.equal(events().filter((e) => e.e === 'boom').length, 1);
});

test('at a wall or a ceiling it goes off on the side it came from', () => {
  const { room, player, run, events } = setup(), { world } = room, { nav } = world, up = new THREE.Vector3(0, 1, 0), eye = new THREE.Vector3();
  const inside = nav.ground.findIndex((y, c) => nav.indoors(c) && nav.playable(c) && !!world.raycast(eye.set(nav.cellX(c), y + 1.62, nav.cellZ(c)), up, 4));
  assert.ok(inside >= 0); // which leaves `eye` in there
  const wall = Array.from({ length: 24 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.26), 0, Math.sin(i * 0.26))).find((d) => { const hit = world.raycast(eye, d, 12); return hit && hit.distance > 2; })!;
  for (const dir of [up, wall]) {
    const hit = world.raycast(eye, dir, 12)!, near = hit.point.clone().addScaledVector(dir, -0.9);
    // Someone beside the way of the round, close to where it ends.
    const side = [1, -1].map((k) => new THREE.Vector3(wall.z, 0, -wall.x).multiplyScalar(k)).find((d) => !world.raycast(near, d, 1.2))!;
    const zombie = room.horde.spawn('walker', eye.x, eye.z, 1), full = zombie.hp;
    zombie.update = () => true;
    zombie.pos.copy(near).addScaledVector(side, 0.9).setY(nav.ground[inside]);
    room.grenades.launch(player, eye, dir);
    run(0.5);
    const at = new THREE.Vector3(...(events().filter((e) => e.e === 'boom').at(-1) as { p: Triple }).p);
    assert.ok(at.distanceTo(hit.point) < 0.6 && at.clone().sub(eye).dot(dir) < hit.distance, 'close to it, but not inside');
    assert.ok(zombie.hp < full, 'it gives no cover to those on this side');
    room.horde.clear();
  }
});

test('its blast is the one of a grenade: as strong at every distance, and with the same reach', () => {
  const { room, player } = setup(), { nav } = room.world, hurt = (kind: 'toss' | 'launch', far: number) => {
    room.horde.clear();
    const at = player.pos.clone(), z = room.horde.spawn('walker', at.x + far, at.z, 100), full = z.hp;
    z.pos.y = at.y;
    z.update = () => true;
    // Both end right here: one because its time is up, the other because of the ground below.
    room.grenades[kind](player, at.setY(nav.heightAt(at.x, at.z, at.y) + 0.3), new THREE.Vector3(0, -1, 0));
    const [g] = room.grenades.list, { pos } = g;
    if (kind === 'toss') { g.t = GRENADE.fuse; g.v.set(0, 0, 0); }
    player.hp = 100;
    room.grenades.update(1e-3);
    if (room.grenades.list.length) room.grenades.update(0.02);
    assert.equal(room.grenades.list.length, 0, kind);
    return { hp: full - z.hp, own: 100 - player.hp, y: pos.y };
  };
  for (const far of [0.8, 2, 4, 6, GRENADE.reach + 1]) {
    const thrown = hurt('toss', far), fired = hurt('launch', far);
    assert.ok(Math.abs(thrown.hp - fired.hp) < GRENADE.damage * 0.03, `${far} m: ${thrown.hp} and ${fired.hp}`);
    assert.ok(Math.abs(thrown.own - fired.own) <= 2 && fired.own > 0, 'the same for whoever fired it');
    if (far > GRENADE.reach) assert.equal(fired.hp, 0);
  }
});

test('one that meets nothing is gone after a while', () => {
  const { room, run, pull } = setup();
  pull([0, 1, 0]);
  room.grenades.list[0].pos.y = 500;
  run(LAUNCHER.fuse + 0.1);
  assert.equal(room.grenades.list.length, 0);
});

test('pulls are limited, and bad ones are refused', () => {
  const { room, player, run, pull } = setup(), here = player.eye.toArray();
  for (const bad of [{ o: [0, 500, 0] }, { o: null }, { d: [NaN, 0, 0] }, { d: [0, 0, 0] }, { w: 'pistol' }, { w: 'rifle' }, { w: 'knife' }, { w: 'toString' }, { w: null }]) pull([0, 1, 0], { o: here, ...bad });
  player.roll = 0.5;
  pull();
  player.roll = 0;
  assert.equal(player.secondary.launcher, max);
  for (let i = 0; i < 9; i++) pull();
  assert.equal(player.secondary.launcher, max - 1, 'one at a time');
  run(rate);
  pull();
  assert.equal(player.secondary.launcher, max - 2);
  run(rate);
  player.guns = ['pistol'];
  pull();
  assert.equal(player.secondary.launcher, max - 2, 'nobody launches with a gun they do not have');
  player.guns.push('smg');
  player.secondary.launcher = 0;
  const flying = room.grenades.list.length;
  pull();
  assert.equal(room.grenades.list.length, flying, 'nor without a round');
});
