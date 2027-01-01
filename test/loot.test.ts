import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { SPREAD, freeSpot, groundSpots } from '../src/sim/loot.ts';
import { DROP_SHARE, lifeOf } from '../src/sim/pickups.ts';
import { TICK } from '../src/sim/protocol.ts';
import { TYPES, TYPE_NAMES, type ZombieType } from '../src/sim/types.ts';
import { FOUND, GUNS, RARE, START, SUPPLIES, WEAPONS, isGunDrop, type PickupKind } from '../src/sim/weapons.ts';

let map: Collision;
before(() => { map = loadMap(); });

function setup(names = ['Ana']) {
  const room = new Room({ code: 'TEST6', map }), players = names.map((n) => room.join(n, () => {})), [player] = players;
  room.waves.update = () => {};
  room.pickups.spread = () => {};
  const drop = (kind: PickupKind) => { room.pickups.drop(kind, player.pos.x, player.pos.z); room.tick(); };
  /** What this many zombies of a kind leave behind, each on ground that was empty before. */
  const loot = (type: ZombieType, n: number) => {
    const z = room.horde.spawn(type, player.pos.x + 5, player.pos.z, 1), all: PickupKind[] = [];
    for (let i = 0; i < n; i++) { room.pickups.list = []; room.pickups.lootFrom(z, player); all.push(...room.pickups.list.map((p) => p.kind)); }
    room.pickups.list = [];
    return all;
  };
  return { room, players, player, drop, loot };
}

test('a game starts with the pistol as the only gun', () => {
  const { room, player } = setup();
  assert.deepEqual(player.guns, START);
  assert.deepEqual(START, ['pistol']);
  for (const k of FOUND) {
    assert.equal(player.ammo[k], 0);
    room.shoot(player, { w: k, o: player.eye.toArray(), d: [0, 0, -1], s: 0, seed: 1, at: room.time });
    player.move({ seq: player.seq, pos: player.pos, yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, torch: false, spinning: false, weapon: k, battery: 0 });
    assert.equal(player.weapon, 'pistol', 'nobody is seen with a gun they do not have');
  }
  assert.equal(player.shots, 0);
});

test('a gun that was found comes loaded, and only then is there ammunition for it', () => {
  for (const k of FOUND) {
    const { room, player, drop } = setup();
    drop(k);
    assert.equal(player.ammo[k], 0);
    assert.equal(room.pickups.list.length, 1, 'ammunition for a gun one lacks stays on the ground');
    room.pickups.list = [];
    drop(`gun-${k}`);
    const load = WEAPONS[k].loaded + WEAPONS[k].reserve;
    assert.deepEqual(player.guns, [...START, k]);
    assert.equal(player.ammo[k], load);
    player.ammo[k] = 1; // some come with all they can hold
    drop(k);
    assert.equal(player.ammo[k], 1 + SUPPLIES[k][k]!);
    drop(`gun-${k}`);
    assert.equal(room.pickups.list.length, 1, 'a second one is left for someone else');
  }
});

test('a cleared wave gives ammunition only for the guns one has', () => {
  const { room, player } = setup(), had = { ...player.ammo };
  player.collect('gun-smg');
  room.onWaveCleared(1);
  assert.deepEqual(player.ammo, { ...had, pistol: had.pistol + SUPPLIES.wave.pistol!, smg: WEAPONS.smg.loaded + WEAPONS.smg.reserve + SUPPLIES.wave.smg! });
});

test('guns are kept after being down, but not for a new game', () => {
  const { player } = setup();
  player.collect('gun-shotgun');
  player.restock(); player.place(player.pos.clone(), 'revive');
  assert.deepEqual(player.guns, [...START, 'shotgun']);
  player.newGame();
  assert.deepEqual(player.guns, START);
  assert.equal(player.ammo.shotgun, 0);
});

test('guns are rare, and likelier the stronger the zombie', () => {
  const { loot } = setup(), byStrength = [...TYPE_NAMES].sort((a, b) => TYPES[a].score - TYPES[b].score);
  byStrength.reduce((a, b) => { assert.ok(TYPES[a].arms < TYPES[b].arms, `${a} and ${b}`); return b; });
  for (const type of ['walker', 'runner', 'flyer'] as const) assert.ok(TYPES[type].arms <= 0.05, type);
  for (const type of TYPE_NAMES) {
    const arms = TYPES[type].arms * DROP_SHARE, n = 8000, share = loot(type, n).filter(isGunDrop).length / n;
    assert.ok(Math.abs(share - arms) < 5 * Math.sqrt(arms * (1 - arms) / n), `${type}: ${share} instead of ${arms}`);
  }
});

test('only guns that someone lacks are dropped, and never one too many', () => {
  const { room, player, loot } = setup();
  player.guns = GUNS.filter((k) => k !== 'smg');
  assert.deepEqual([...new Set(loot('brute', 200).filter(isGunDrop))], ['gun-smg']);
  room.pickups.drop('gun-smg', player.pos.x + 9, player.pos.z);
  assert.equal(room.pickups.anyGun(), undefined, 'the last one is on the ground already');
  player.guns = [...GUNS];
  room.pickups.list = [];
  assert.equal(room.pickups.anyGun(), undefined);
  assert.equal(loot('brute', 200).filter(isGunDrop).length, 0);
});

test('the minigun hardly ever turns up, and not for certain when it is the only gun missing', () => {
  const { room, player } = setup(), n = 20000, share = () => { let found = 0; for (let i = 0; i < n; i++) if (room.pickups.anyGun() === 'gun-minigun') found++; return found / n; };
  const rare = RARE.minigun!, near = (s: number) => Math.abs(s - rare) < 5 * Math.sqrt(rare * (1 - rare) / n);
  assert.ok(rare < 0.05 && near(share()));
  player.guns = GUNS.filter((k) => k !== 'minigun');
  assert.ok(near(share()));
  player.guns = [...GUNS];
  assert.equal(share(), 0);
});

test('ammunition is for guns that someone in the room has', () => {
  const { players: [, b], loot } = setup(['Ana', 'Bia']);
  const kinds = () => [...new Set(loot('bloater', 300).filter((k) => (GUNS as string[]).includes(k)))].sort();
  assert.deepEqual(kinds(), ['pistol']);
  b.guns.push('smg');
  assert.deepEqual(kinds(), ['pistol', 'smg']);
});

test('a gun stays on the ground longer than anything else', () => {
  const { room, player } = setup();
  for (const kind of ['pistol', 'gun-smg'] as const) room.pickups.drop(kind, player.pos.x + 9, player.pos.z);
  for (let t = 0; t < lifeOf('pistol') + 1; t += TICK) room.pickups.update(TICK);
  assert.deepEqual(room.pickups.list.map((p) => p.kind), ['gun-smg']);
  for (let t = 0; t < lifeOf('gun-smg'); t += TICK) room.pickups.update(TICK);
  assert.equal(room.pickups.list.length, 0);
});

test('someone with only the pistol gets enough ammunition from a boss to bring it down', () => {
  for (const type of TYPE_NAMES.filter((t) => TYPES[t].boss)) {
    const { room, player } = setup(), boss = room.horde.spawn(type, player.pos.x + 6, player.pos.z, 1), dir = boss.pos.clone().sub(player.pos).normalize();
    let shots = 0;
    while (boss.alive) { boss.damage(WEAPONS.pistol.damage, false, dir, 1, boss.pos, player); shots++; }
    const rounds = room.pickups.list.filter((p) => p.kind === 'pistol').length * SUPPLIES.pistol.pistol!;
    assert.ok(rounds > shots * 1.3, `${type}: ${rounds} rounds for ${shots} shots`);
  }
});

/** A room as it is played, with things turning up on the map. */
function mapRoom() {
  const room = new Room({ code: 'TEST8', map }), player = room.join('Ana', () => {});
  room.waves.update = () => {};
  const found = () => room.pickups.list.filter((p) => p.stays);
  return { room, player, found };
}

test('things lie around on the map from the start, on ground one can walk to and never on top of anything', () => {
  const { room, player, found } = mapRoom(), { nav } = map, spots = new Set(groundSpots(map));
  room.tick();
  assert.equal(found().length, SPREAD.each);
  for (const p of found()) {
    const c = nav.index(p.x, p.z, p.y), d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    assert.ok(spots.has(c) && freeSpot(map, c), `${p.kind} at ${p.x}, ${p.y}, ${p.z}`);
    assert.ok(d >= SPREAD.near && d <= SPREAD.reach, `${d} m away`);
  }
  const car = [...spots].find((c) => !nav.indoors(c) && !freeSpot(map, c));
  assert.ok(car !== undefined, 'some ground is under something');
});

test('they do not run out of time, only out of reach, and others take their place', () => {
  const { room, player, found } = mapRoom();
  room.pickups.spread(0);
  const first = found().map((p) => p.id);
  for (let t = 0; t < 3 * lifeOf('gun-smg'); t += 1) room.pickups.update(1);
  assert.deepEqual(found().map((p) => p.id), first);
  player.pos.x += 1000;
  room.pickups.update(TICK);
  assert.equal(found().length, 0);
});

test('one that was taken is replaced after a while', () => {
  const { room, found } = mapRoom();
  room.pickups.spread(0);
  room.pickups.list.shift();
  room.pickups.spread(SPREAD.every / 2);
  assert.equal(found().length, SPREAD.each - 1);
  room.pickups.spread(SPREAD.every);
  assert.equal(found().length, SPREAD.each);
  room.pickups.clear();
  room.pickups.spread(0);
  assert.equal(found().length, SPREAD.each, 'a new game is filled at once');
});

test('a gun lying on the map does not keep zombies from leaving it', () => {
  const { room, player } = mapRoom();
  player.guns = GUNS.filter((k) => k !== 'smg');
  room.pickups.drop('gun-smg', player.pos.x + 30, player.pos.z, undefined, true);
  assert.equal(room.pickups.anyGun(true), undefined);
  assert.equal(room.pickups.anyGun(), 'gun-smg');
});
