import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { ServerPlayer } from '../server/player.ts';
import { Room } from '../server/room.ts';
import { GATE, LEDGE, LEDGES, PLAN, SHELL, SITES, TANKS, TOWER, ledgeAt, onBalcony, type Ledge, type Site } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import { FALL, hurtOf } from '../src/sim/fall.ts';
import { STAIRS, TERRACE, WALL_U, landAt } from '../src/sim/land.ts';
import { groundSpots } from '../src/sim/loot.ts';
import { TICK, type Move } from '../src/sim/protocol.ts';
import { BOLT } from '../src/sim/storm.ts';
import type { ZombieType } from '../src/sim/types.ts';
import type { Triple } from '../src/sim/util.ts';

const file = '../src/player.ts'; // in a variable, because the types behind it need a browser and these files are checked without
interface Body { pos: THREE.Vector3; safe: THREE.Vector3; yaw: number; hp: number; update(dt: number, input: object): void }
const { Player } = await import(file) as { Player: new (game: object) => Body };

let map: Collision;
before(() => { map = loadMap(); });

const { roof, height, hw } = SHELL;
/** The middle of something on a wall, in the axes of its building. */
const on = (l: Ledge): Triple => [l.s * (hw + l.d / 2), l.y + (l.kind === 'sheet' ? LEDGE.slope / 2 : 0), l.v];
/** The ways down each building, from the top to the bottom. */
const WAYS = LEDGES.map((list) => list.reduce<Ledge[][]>((ways, l, i) => { if (!i || l.row > list[i - 1].row) ways.push([]); ways.at(-1)!.push(l); return ways; }, []));

/** The player of the browser without a browser. */
function walker(at: Triple, { y: ground, toLocal, toWorld }: Site = SITES[0]) {
  const none = () => {}, any = new Proxy({}, { get: () => none });
  const game = { scene: new THREE.Scene(), world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: any, stains: any, picture: { hurt: 0 }, online: null, time: 0, weapons: { scoped: false, gun: null, burdened: false, brace: 0, stride: 1 }, hud: any, audio: any, onPlayerDeath: none, live: { zombies: [] } };
  const player = new Player(game), [x, y, z] = toWorld(...at);
  player.pos.set(x, y + 0.02, z); player.safe.copy(player.pos);
  const input = { x: 0, z: 0, sprint: false, jump: false, fire: false, aim: false };
  const place = (): Triple => { const [u, v] = toLocal(player.pos.x, player.pos.z); return [u, player.pos.y - ground, v]; };
  const go = (to: Triple, limit = 8, jump = false) => {
    const [tx, , tz] = toWorld(...to);
    for (let t = 0; t < limit; t += 1 / 60) {
      const dx = tx - player.pos.x, dz = tz - player.pos.z;
      if (Math.hypot(dx, dz) < 0.25 && Math.abs(place()[1] - to[1]) < 0.35) return true;
      player.yaw = Math.atan2(-dx, -dz);
      player.update(1 / 60, { ...input, z: -1, jump });
    }
    return false;
  };
  const wait = (seconds: number, over = {}) => { for (let t = 0; t < seconds; t += 1 / 60) player.update(1 / 60, { ...input, ...over }); };
  return { player, place, go, wait };
}

test('every building has a way down its walls that costs nothing, and none is like another', () => {
  for (const [i, site] of SITES.entries()) {
    assert.ok(WAYS[i].length, `none on building ${i}`);
    for (const way of WAYS[i]) {
      const [{ s, v }] = way, { go, place, player, wait } = walker([s * (hw - 1), roof, v], site), at = () => `building ${i}, ${place().map((n) => n.toFixed(2))}, ${player.hp} left`;
      wait(0.3);
      assert.ok(go([s * (hw - 0.1), height, v], 3, true), `not on the parapet: ${at()}`);
      for (const l of way) assert.ok(go(on(l), 3), `missed the ${l.kind} at ${on(l).map((n) => n.toFixed(2))}: ${at()}`);
      assert.ok(go([s * (hw + 2.4), 0, way.at(-1)!.v], 3), `not on the ground: ${at()}`);
      assert.equal(player.hp, 100, at());
    }
  }
  assert.equal(new Set(LEDGES.map((l) => JSON.stringify(l))).size, SITES.length);
});

test('the stairs to the terrace are walked up and down without a jump', () => {
  const { site } = GATE;
  for (const { v, half, u0 } of STAIRS) for (const side of [-0.6, 0, 0.6]) {
    const low: Triple = [u0 - 1.2, landAt(u0 - 1.2, v) - site.y, v + side * half], high: Triple = [WALL_U + 1.5, TERRACE - site.y, v + side * half];
    for (const [from, to] of [[low, high], [high, low]]) { const { go, place } = walker(from, site); assert.ok(go(to, 3), `stuck at ${place().map((n) => n.toFixed(2))}`); }
  }
});

test('zombies do not fall off the side of these stairs once they are up', () => {
  const { site } = GATE;
  for (const { v, u0 } of STAIRS) for (const side of [-14, 14]) {
    const room = new Room({ code: 'TEST2', map }), player = room.join('Ana', () => {})!, at = (u: number, w: number) => site.toWorld(u, 0, w), [px, , pz] = at(WALL_U + 6, v + side);
    player.damage = () => {};
    player.place(player.pos.clone().set(px, TERRACE, pz), 'fix');
    room.waves.phase = 'break'; room.waves.timer = 1e9;
    room.tick();
    const up = new Set<object>();
    let most = 0;
    for (let i = 0; i < 6; i++) { const [x, , z] = at(u0 - 2 - (i % 3), v + (i < 3 ? 0.5 : -0.5)); room.horde.spawn('walker', x, z, 1); }
    for (let t = 0; t < 14; t += TICK) {
      player.idle = 0;
      room.tick();
      for (const z of room.horde.list) {
        if (z.state === 'spawn') up.delete(z); // `unstick` has moved it somewhere else
        else if (z.pos.y > TERRACE - 0.3) up.add(z);
        else assert.ok(!up.has(z) || z.pos.y > TERRACE - 1, `down again beside the stairs at ${v}`);
      }
      most = Math.max(most, up.size);
    }
    assert.ok(most > 3, `${most} came up at ${v}`);
  }
});

test('nobody gets up there from outside', () => {
  for (const [i, site] of SITES.entries()) for (const way of WAYS[i]) for (const [k, l] of way.entries()) {
    const next = k ? way[k - 1] : null, to = next ? on(next) : [l.s * (hw - 0.1), height, l.v] as Triple;
    for (const from of [0, 0.3]) {
      const { player, place, wait } = walker(on(l), site), [tx, , tz] = site.toWorld(...to);
      wait(0.1);
      let top = 0;
      for (let t = 0; t < 1.2; t += 1 / 60) { player.yaw = Math.atan2(player.pos.x - tx, player.pos.z - tz); wait(1 / 60, { z: t >= from ? -1 : 0, jump: true, sprint: true }); top = Math.max(top, place()[1]); }
      assert.ok(top < to[1] - 0.2, `building ${i}: ${top.toFixed(2)} of ${to[1].toFixed(2)}`);
    }
  }
});

test('what hangs on the walls holds nobody for long, in the browser and on the server', () => {
  const l = LEDGES[3][1], { place, wait } = walker(on(l), SITES[3]);
  wait(LEDGE.holds - 0.5);
  assert.ok(Math.abs(place()[1] - on(l)[1]) < 0.15, 'not at once');
  wait(3);
  assert.ok(place()[1] < l.y - 2, `still at ${place()}`);
  const game = new Room({ code: 'TEST2', map }), p = game.join('Ana', () => {}) as ServerPlayer, [x, y, z] = SITES[3].toWorld(...on(l));
  assert.equal(ledgeAt({ x, y, z })?.[0], l);
  let t = 0;
  for (; t < 20 && p.hp === 100; t += TICK) { p.pos.set(x, y, z); p.onGround = true; p.idle = 0; game.tick(); }
  assert.ok(t > LEDGE.holds + 0.3 && t < LEDGE.holds + 3, `after ${t.toFixed(1)} s`);
});

test('every roof can be reached on foot, through the building', () => {
  const { nav, home } = map, only = nav.fork();
  only.walls = new Map(); // without climbing
  only.updateField([{ x: nav.cellX(home), z: nav.cellZ(home) }]);
  for (const [i, s] of SITES.entries()) for (const at of [[-4, roof, 0], [6, roof, 5]] as Triple[]) {
    const [x, y, z] = s.toWorld(...at);
    assert.ok(only.pathDistance(x, z, y + 0.1) < Infinity, `no way to ${at.map((n) => n.toFixed(1))} of building ${i}`);
  }
});

/** Zombies after a player who stands still on a roof. */
function room(at: Triple, site = SITES[0]) {
  const game = new Room({ code: 'TEST2', map }), player = game.join('Ana', () => {}), [x, y, z] = site.toWorld(...at);
  game.waves.update = () => {};
  game.waves.findSpawn = () => null;
  const stay = () => { player.idle = 0; player.pos.set(x, y, z); player.eye.set(x, y + 1.62, z); };
  stay();
  const run = (seconds: number, each?: () => boolean | void) => { for (let t = 0; t < seconds; t += TICK) { stay(); if (each?.()) return t; game.tick(); } return Infinity; };
  return { game, player, run };
}

test('zombies climb the walls slowly, one below the other, and get to whoever is on the roof', () => {
  const at: Triple = [-5, roof, -3];
  for (const type of ['walker', 'runner', 'bloater', 'brute'] as ZombieType[]) {
    const { game, player, run } = room(at);
    let struck = false, climbed = 0, top = 0;
    player.damage = () => { struck = true; };
    game.acid.lob = () => {}; game.rocks.throw = () => {};
    run(TICK);
    const [x, y, z] = SITES[0].toWorld(-10.6, 0, 5), it = game.horde.spawn(type, x, z, 1000, y);
    const t = run(90, () => { if (it.climb && it.pos.y > y + 1 && it.pos.y < y + SHELL.height - 0.1) climbed += TICK; top = Math.max(top, it.pos.y - y); return struck; });
    assert.ok(t < Infinity, `a ${type} never got there`);
    assert.ok(climbed > 8 && climbed < 32, `a ${type} took ${climbed.toFixed(1)} s for the wall`);
    assert.ok(top < SHELL.height + 1.5);
  }
});

test('a crowd gets up without anyone in the same place, and comes down again after the player', () => {
  const { game, player, run } = room([-5, roof, -3]);
  player.damage = () => {};
  run(TICK);
  const list = Array.from({ length: 24 }, (_, i) => { const [x, y, z] = SITES[0].toWorld(-10.6 - (i % 3), 0, -6 + (i % 8) * 1.6); return game.horde.spawn(i % 3 ? 'walker' : 'runner', x, z, 1000, y); });
  let close = 0;
  run(75, () => { for (const p of list) for (const q of list) if (p !== q && p.climb && q.climb && p.wall && p.wall === q.wall && p.pos.distanceTo(q.pos) < 0.7) close++; });
  assert.ok(close < 60, `${close} times two were in the same place`);
  const up = list.filter((z) => z.pos.y > SITES[0].y + roof - 0.3).length;
  assert.ok(up >= 20, `${up} of ${list.length} got up`);
  const [x, y, z] = SITES[0].toWorld(-16, 0, 0);
  let down = 0;
  for (let t = 0; t < 60 && down < 24; t += TICK) { player.idle = 0; player.pos.set(x, map.nav.heightAt(x, z), z); player.eye.set(x, y + 1.6, z); game.tick(); down = list.filter((q) => !q.wall && !map.nav.onTop(map.nav.index(q.pos.x, q.pos.z, q.pos.y))).length; }
  assert.ok(down >= 22, `${down} came down`);
});

test('one that is shot off the wall falls to the ground', () => {
  const { game, player, run } = room([-5, roof, -3]);
  player.damage = () => {};
  run(TICK);
  const [x, y, z] = SITES[0].toWorld(-10.6, 0, 5), it = game.horde.spawn('walker', x, z, 1, y);
  assert.ok(run(40, () => it.pos.y > y + 6) < Infinity);
  it.damage(1e6, false, new THREE.Vector3(1, 0, 0), 0, it.pos);
  run(2);
  assert.ok(it.pos.y < y + 1);
});

test('bulls and people do not climb', () => {
  assert.equal(map.wide.walls.size, 0);
  assert.ok(map.nav.walls.size > SITES.length * 40);
});

test('nothing lies on the roofs', () => {
  assert.ok(groundSpots(map).every((c) => !map.nav.onTop(c)));
});

test('over the balcony there is nothing but the sky, and it shelters nobody', () => {
  const { balcony, gateWall, outer } = PLAN, v = (outer + gateWall) / 2, up = new THREE.Vector3(0, 1, 0);
  for (const site of SITES) for (const u of [-1, 0, 1]) {
    const [x, y, z] = site.toWorld(u, balcony.floor + 0.3, v);
    assert.equal(map.raycast(new THREE.Vector3(x, y, z), up), null, `something over ${u} of building ${SITES.indexOf(site)}`);
  }
  const { player, go, place, wait } = walker([0, balcony.floor, v]);
  wait(1);
  assert.ok(Math.abs(place()[1] - balcony.floor) < 0.1 && onBalcony(player.pos), `at ${place()}`);
  const game = new Room({ code: 'TEST2', map }), p = game.join('Ana', () => {}) as ServerPlayer, { x, y, z } = player.pos;
  let t = 0;
  for (; t < 20 && p.hp === 100; t += TICK) { p.pos.set(x, y, z); p.onGround = true; p.idle = 0; game.tick(); }
  assert.ok(t < 15, 'no harm on the server');
  assert.ok(go([0, 0, SHELL.hl + 1.5], 6, true), `no way off it: ${place()}`);
  assert.ok(!onBalcony(player.pos));
});

test('a jump costs nothing, a fall from the roof nearly everything, in the browser and on the server', () => {
  assert.equal(hurtOf(1.6), 0);
  assert.equal(hurtOf(FALL.free), 0);
  assert.ok(hurtOf(roof) > 80 && hurtOf(roof) < 100 && hurtOf(roof + 1.6) >= 100);
  const jump = walker([0, 0, SHELL.hl + 2]);
  jump.wait(2, { jump: true });
  assert.equal(jump.player.hp, 100);
  const fall = walker([-SHELL.hw - 0.9, roof, 5]);
  fall.wait(3);
  assert.ok(fall.place()[1] < 1.2 && fall.player.hp < 25 && fall.player.hp > 0, `${fall.player.hp} left at ${fall.place()}`);

  const game = new Room({ code: 'TEST2', map }), p = game.join('Ana', () => {}) as ServerPlayer, [x, y, z] = SITES[0].toWorld(-SHELL.hw - 0.9, 0, 5);
  const move = (h: number, onGround: boolean) => p.move({ seq: p.seq, pos: new THREE.Vector3(x, y + h, z), yaw: 0, pitch: 0, battery: 1, weapon: 'pistol', onGround, sprinting: false, aiming: false, reloading: false, roll: 0, rollYaw: 0, rollFacing: 0, moving: false, gait: 0 } as unknown as Move);
  p.place(new THREE.Vector3(x, y + roof, z), 'fix');
  move(roof, true);
  for (let h = roof; h > 0; h -= 0.7) move(h, false);
  assert.equal(p.hp, 100, 'still in the air');
  move(0, true);
  assert.equal(p.hp, 100 - hurtOf(roof));
  move(0, true);
  assert.equal(p.hp, 100 - hurtOf(roof));
});

test('lightning strikes on roofs while it rains, after a warning, and nowhere else', () => {
  const try_ = (at: Triple, rain: boolean, leave = false) => {
    const { game, player } = room(at), [x, y, z] = SITES[0].toWorld(...at);
    let hits = 0, warned = -1, struck = -1, t = 0;
    player.damage = () => { hits++; };
    const { emit } = game;
    game.emit = (ev) => { if (ev.e === 'static') warned = t; if (ev.e === 'bolt') struck = t; emit.call(game, ev); };
    if (rain) game.rain.event = { start: game.clock - 20, duration: 1000 };
    for (; t < BOLT.wait[1] + BOLT.warn + 1 && struck < 0; t += TICK) { player.idle = 0; const off = leave && warned >= 0 ? BOLT.reach + 1 : 0; player.pos.set(x + off, y, z); player.eye.set(x + off, y + 1.6, z); game.tick(); }
    return { hits, warned, struck };
  };
  const hit = try_([-5, roof, -3], true);
  assert.ok(hit.hits === 1 && hit.warned >= BOLT.wait[0] - 0.1 && Math.abs(hit.struck - hit.warned - BOLT.warn) < 0.1);
  assert.equal(try_([-5, roof, -3], true, true).hits, 0, 'whoever leaves in time is spared');
  assert.equal(try_([-5, roof, -3], false).warned, -1, 'not without rain');
  assert.equal(try_([0, roof, TOWER.inner - 0.6], true).warned, -1, 'not under the roof of the tower');
  assert.equal(try_([0, 0, SHELL.hl + 3], true).warned, -1, 'not on the ground');
});

test('the tanks stand clear of the walls and the tower', () => {
  for (const { u, v, r } of TANKS) {
    assert.ok(Math.abs(u) + r < SHELL.hw - 0.5 && Math.abs(v) + r < SHELL.hl - 0.5);
    assert.ok(Math.abs(u) - r > TOWER.half);
  }
});
