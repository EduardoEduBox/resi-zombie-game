import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK, type ServerMessage } from '../src/sim/protocol.ts';
import type { Triple } from '../src/sim/util.ts';
import { GRENADE } from '../src/sim/weapons.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

function setup() {
  const room = new Room({ code: 'TEST3', map }), inbox: ServerMessage[] = [];
  room.waves.update = () => {};
  room.pickups.spread = () => {};
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  const run = (s: number) => { for (let t = 0; t < s; t += TICK) room.tick(); };
  const toss = (d: Triple = [0, -0.2, -1]) => room.toss(player, { o: player.eye.toArray(), d });
  run(0.5);
  return { room, player, inbox, run, toss, events: () => inbox.flatMap((m) => (m.t === 'ev' ? m.ev : [])) };
}

test('a game starts without grenades; drops and cleared waves bring them', () => {
  const { room, player, toss } = setup();
  assert.equal(player.grenades, 0);
  toss();
  assert.equal(room.grenades.list.length, 0);
  room.pickups.drop('grenade', player.pos.x, player.pos.z);
  room.tick();
  assert.equal(player.grenades, GRENADE.drop);
  room.onWaveCleared(1);
  assert.equal(player.grenades, Math.min(GRENADE.max, GRENADE.drop + GRENADE.wave));
  for (let i = 0; i < 9; i++) player.collect('wave');
  assert.equal(player.grenades, GRENADE.max);
  room.pickups.drop('grenade', player.pos.x, player.pos.z);
  room.tick();
  assert.equal(room.pickups.list.length, 1, 'someone with full pockets leaves it');
  player.newGame();
  assert.equal(player.grenades, 0);
});

test('a grenade bounces, goes off, kills the group around it and is scored', () => {
  const { room, player, inbox, run, toss, events } = setup();
  player.grenades = 1;
  toss();
  assert.equal(player.grenades, 0);
  run(GRENADE.fuse - 0.15);
  const [g] = room.grenades.list, { nav } = room.world, ground = nav.heightAt(g.pos.x, g.pos.z), near = [];
  assert.ok(Math.abs(g.pos.y - ground) < 1.5, `it rests near the ground, not ${g.pos.y - ground} m off it`);
  for (let a = 0; a < 6.2 && near.length < 3; a += 0.5) {
    const x = g.pos.x + Math.cos(a) * 1.6, z = g.pos.z + Math.sin(a) * 1.6;
    if (!nav.canStand(x, z, ground)) continue;
    const zombie = room.horde.spawn('walker', x, z, 1);
    zombie.update = () => true;
    near.push(zombie);
  }
  assert.ok(near.length);
  run(0.4);
  assert.equal(room.grenades.list.length, 0);
  assert.ok(near.every((z) => !z.alive));
  assert.equal(player.kills, near.length);
  assert.ok(events().some((e) => e.e === 'toss' && e.id === g.id) && events().some((e) => e.e === 'boom' && e.id === g.id));
  assert.ok(events().some((e) => e.e === 'kill' && e.w === 'grenade'));
  assert.ok(inbox.some((m) => m.t === 'mark' && m.kill));
});

test('throws are limited, and bad ones are refused', () => {
  const { room, player, run, toss } = setup();
  player.grenades = GRENADE.max;
  const m = { o: player.eye.toArray(), d: [0, 1, 0] };
  for (const bad of [{ o: [0, 500, 0] }, { o: null }, { d: [NaN, 0, 0] }, { d: [0, 0, 0] }]) room.toss(player, { ...m, ...bad });
  assert.equal(player.grenades, GRENADE.max);
  for (let i = 0; i < 9; i++) toss([0, 1, 0]);
  assert.equal(player.grenades, GRENADE.max - 1, 'one at a time');
  run(GRENADE.rate);
  toss([0, 1, 0]);
  assert.equal(player.grenades, GRENADE.max - 2);
});

test('the thrower can be hurt, teammates and those who left cannot', () => {
  const { room, player, run } = setup(), mate = room.join('Bia', () => {});
  const drop = () => { player.hp = mate.hp = 100; mate.pos.copy(player.pos); room.grenades.toss(player, player.pos.clone().setY(player.pos.y + 0.5), player.vel.clone()); run(GRENADE.fuse + 0.1); };
  drop();
  assert.ok(player.hp < 100);
  assert.equal(mate.hp, 100);
  room.grenades.toss(player, player.pos.clone().setY(player.pos.y + 0.5), player.vel.clone());
  room.leave(player);
  player.hp = 1;
  run(GRENADE.fuse + 0.1);
  assert.equal(player.hp, 1);
  assert.equal(room.over, false);
});

test('nobody carries more than three', () => {
  assert.equal(GRENADE.max, 3);
  const { room, player } = setup();
  for (let i = 0; i < 5; i++) player.collect('grenade');
  assert.equal(player.grenades, 3);
  room.onWaveCleared(1);
  assert.equal(player.grenades, 3);
});

test('the blast hurts less the further away, up to its reach', () => {
  const { room, player } = setup(), at = player.pos.clone(), { nav } = room.world;
  const hurt = (far: number) => {
    room.horde.clear();
    const zombie = room.horde.spawn('walker', at.x + far, at.z, 100), full = zombie.hp;
    zombie.pos.y = at.y;
    zombie.update = () => true;
    room.grenades.toss(player, at.clone().setY(nav.heightAt(at.x, at.z, at.y) + 0.3), new THREE.Vector3());
    const [g] = room.grenades.list;
    g.t = GRENADE.fuse;
    g.v.set(0, 0, 0);
    room.grenades.update(1e-3);
    return full - zombie.hp;
  };
  const [near, half, edge, beyond] = [0.1, 0.5, 0.95, 1.05].map((part) => hurt(part * GRENADE.reach));
  assert.equal(near, GRENADE.damage);
  assert.ok(near > half && half > edge && edge > 0, `${near}, ${half}, ${edge}`);
  assert.equal(beyond, 0);
});
