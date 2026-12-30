import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { SITES, floorOf } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import { DOOR, FLATS, FLAT_SITE, SPOTS, doorAt, flatOf, isFront, planOf, sideOf, spotOf, standAt, storeyOf } from '../src/sim/flats.ts';
import type { Triple } from '../src/sim/util.ts';

const file = '../src/player.ts'; // in a variable, because the types behind it need a browser and these files are checked without
const { Player } = await import(file) as { Player: new (game: object) => { pos: THREE.Vector3; safe: THREE.Vector3; yaw: number; update(dt: number, input: object): void } };

const SITE = SITES[FLAT_SITE], ALL = Array.from({ length: FLATS }, (_, i) => i), PLACES = Array.from({ length: FLATS * SPOTS }, (_, i) => i);
let shared: Collision, map: Collision;
before(async () => { shared = await loadMap(new URL('../condo.glb', import.meta.url)); map = shared.fork(); map.setDoors(ALL); });

/** In front of something that can be searched, in the world. */
const front = (spot: number, far?: number): Triple => { const flat = flatOf(spot), [u, v] = standAt(flat, spotOf(spot), far); return SITE.toWorld(u, floorOf(storeyOf(flat)), v); };
const inHall = (flat: number): Triple => SITE.toWorld(sideOf(flat) * 0.7, floorOf(storeyOf(flat)), doorAt(flat));

test('everything in the flats that can be searched can be walked to, once their doors are open', () => {
  const home = { x: map.nav.cellX(map.home), z: map.nav.cellZ(map.home) }, { nav } = map;
  nav.updateField([home]);
  for (const spot of PLACES) {
    const [x, y, z] = front(spot), way = nav.pathDistance(x, z, y);
    assert.ok(way < Infinity, `no way to the ${spotOf(spot).kind} of flat ${flatOf(spot)}`);
  }
});

test('shut doors stop zombies, shots and looks, and only in their own game', () => {
  const game = shared.fork(), other = shared.fork(), open = 5, shut = 4;
  game.setDoors([open]);
  game.nav.updateField([{ x: game.nav.cellX(game.home), z: game.nav.cellZ(game.home) }]);
  for (const flat of [open, shut]) {
    const [x, y, z] = front(flat * SPOTS), from = new THREE.Vector3(...inHall(flat)).setY(y + 1.2), dir = new THREE.Vector3(...SITE.toWorld(sideOf(flat) * 3, 0, doorAt(flat))).setY(from.y).sub(from).normalize();
    assert.equal(game.nav.pathDistance(x, z, y) < Infinity, flat === open);
    assert.equal((game.raycast(from, dir, 1.6)?.distance ?? 9) < 0.8, flat === shut);
    assert.ok((other.raycast(from, dir, 1.6)?.distance ?? 9) < 0.8, 'open in another game');
  }
});

test('a player gets through the doors into every room and to everything in it, and never through a wall', () => {
  const none = () => {}, { nav } = map;
  const game = { scene: new THREE.Scene(), world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: { puff: none }, stains: { add: none }, picture: { hurt: 0 }, online: null, time: 0, weapons: { scoped: false, grenades: 0 }, hud: { warn: none, hurt: none }, audio: { step: none, hurt: none } };
  const player = new Player(game), input = { x: 0, z: -1, sprint: false, jump: false, fire: false, aim: false }, dir = new THREE.Vector3();
  for (const flat of [0, 1, 6, 15]) for (let i = 0; i < SPOTS; i++) {
    const to = front(flat * SPOTS + i, 0.55), [x, y, z] = inHall(flat);
    player.pos.set(x, y + 0.02, z); player.safe.copy(player.pos);
    nav.updateField([{ x: to[0], y: to[1], z: to[2] }]);
    let near = Infinity;
    for (let t = 0; t < 14 && near > 0.6; t += 1 / 60) {
      if (!nav.steer(player.pos.x, player.pos.z, dir, player.pos.y)) dir.set(to[0] - player.pos.x, 0, to[2] - player.pos.z).normalize();
      player.yaw = Math.atan2(-dir.x, -dir.z);
      player.update(1 / 60, input);
      near = Math.hypot(to[0] - player.pos.x, to[2] - player.pos.z);
      assert.ok(Math.abs(player.pos.y - to[1]) < 0.4, `flat ${flat}: height ${player.pos.y - to[1]}`);
    }
    assert.ok(near <= 0.6, `flat ${flat}, ${spotOf(flat * SPOTS + i).kind}: ${near.toFixed(2)} m short, at ${SITE.toLocal(player.pos.x, player.pos.z).map((n) => n.toFixed(2))}`);
  }
});

test('nothing in a flat stands in a wall, in a doorway or in something else', () => {
  for (const flat of [0, 2]) {
    const { walls, pieces, spots } = planOf(flat), all = [...pieces, ...spots], tall = walls.filter((w) => !w.y0);
    all.forEach((p, i) => { for (const [k, q] of [...all.slice(i + 1), ...walls].entries()) assert.ok(p.a1 <= q.a0 + 0.02 || q.a1 <= p.a0 + 0.02 || p.v1 <= q.v0 + 0.02 || q.v1 <= p.v0 + 0.02 || (p.kind === 'counter' || ('kind' in q && q.kind === 'counter')), `${p.kind} in ${'kind' in q ? q.kind : `wall ${k}`}`); });
    assert.ok(tall.length && all.every((p) => p.a0 > 1.5 && !(Math.abs((p.v0 + p.v1) / 2 - (isFront(flat) ? DOOR.front : DOOR.back)) < DOOR.half && p.a0 < 2.6)));
  }
});
