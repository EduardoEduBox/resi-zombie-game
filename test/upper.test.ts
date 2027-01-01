import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { GATE, SHELL, SITES, UPPER } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import type { P2 } from '../src/sim/entrance.ts';
import { BORDER, CARS, TERRACE, landAt, toBorder, within } from '../src/sim/land.ts';
import { TICK } from '../src/sim/protocol.ts';
import { DOOR_WAYS, FLIGHTS, OLD_GATE, OLD_ROAD, RAMP, SHEDS, TOWER_TANK, UPPER_BARRELS, UPPER_CARS, UPPER_LAMPS, UPPER_PLANTS, UPPER_TREES } from '../src/sim/upper.ts';
import type { Triple } from '../src/sim/util.ts';

const file = '../src/player.ts'; // in a variable, because the types behind it need a browser and these files are checked without
const { Player } = await import(file) as { Player: new (game: object) => { pos: THREE.Vector3; safe: THREE.Vector3; yaw: number; hp: number; update(dt: number, input: object): void } };

let map: Collision;
before(() => { map = loadMap(); });
const { site } = GATE;
/** On the ground, or on the stairs. */
const on = ([u, v]: P2): Triple => { const [x, , z] = site.toWorld(u, 0, v); return [x, map.nav.heightAt(x, z), z]; };

/** The player of the browser without a browser, who walks from one place to the next; or says where they got stuck. */
function walk(line: P2[], over = {}) {
  const none = () => {}, any = new Proxy({}, { get: () => none });
  const player = new Player({ scene: new THREE.Scene(), world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: any, stains: any, picture: { hurt: 0 }, online: null, time: 0, weapons: { scoped: false, gun: null, burdened: false, brace: 0, stride: 1 }, hud: any, audio: any, onPlayerDeath: none, live: { zombies: [] } });
  player.pos.set(...on(line[0])); player.pos.y += 0.02; player.safe.copy(player.pos);
  for (const to of line.slice(1)) {
    const [x, y, z] = on(to), limit = Math.hypot(x - player.pos.x, z - player.pos.z) / 2 + 2;
    for (let t = 0; ; t += 1 / 60) {
      const dx = x - player.pos.x, dz = z - player.pos.z;
      if (Math.hypot(dx, dz) < 0.3 && Math.abs(player.pos.y - y) < 0.6) break;
      if (t > limit) { const [u, , v] = [...site.toLocal(player.pos.x, player.pos.z)].toSpliced(1, 0, 0); return `stuck at ${u.toFixed(1)}, ${v.toFixed(1)}, ${player.pos.y.toFixed(1)} high, on the way to ${to}`; }
      player.yaw = Math.atan2(-dx, -dz);
      player.update(1 / 60, { x: 0, z: -1, sprint: false, jump: false, fire: false, aim: false, ...over });
    }
  }
  return player.hp === 100 ? '' : `hurt: ${player.hp}`;
}

test('the blocks A, B and C are reached over the stairs of stone and over the ramp, both ways', () => {
  const [low, mid, top] = FLIGHTS, n = (low.v0 + low.v1) / 2, s = (top.v0 + top.v1) / 2, m = (mid.u0 + mid.u1) / 2;
  const stairs: P2[] = [[low.u0 - 2, n], [low.u1, n], [m, n], [m, s], [top.u1 + 1.5, s], [180.2, s]], ramp = RAMP.line;
  for (const line of [stairs, ramp]) { assert.equal(walk(line), ''); assert.equal(walk([...line].reverse()), ''); }
  assert.ok(on(stairs[0])[1] < TERRACE + 0.2 && on(stairs.at(-1)!)[1] > 7.3);
  const doors = DOOR_WAYS.map(([door]): P2 => [door[0], door[1]]);
  assert.equal(doors.length, SITES.length - UPPER);
  for (const d of doors) assert.equal(walk([[180.3, d[1]], [d[0] - 0.3, d[1]]]), '', `door at ${d}`);
});

test('the old road leads to the old gate, which nobody gets through or over', () => {
  assert.equal(walk([...OLD_ROAD.line.slice(1), [147.6, 63.6] as P2].reverse()), '');
  assert.equal(walk([[147.6, 63.6], ...OLD_ROAD.line.slice(1)]), '');
  const { a, b, h } = OLD_GATE, [gu, gv] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]), out: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  for (const y of [0.6, 1.6, h - 0.3]) for (const t of [-0.4, 0, 0.4]) {
    const u = gu + (b[0] - a[0]) * t, v = gv + (b[1] - a[1]) * t, floor = Math.max(landAt(...a), landAt(...b));
    const from = new THREE.Vector3(...site.toWorld(u - out[0] * 2, floor + y, v - out[1] * 2)), to = new THREE.Vector3(...site.toWorld(u + out[0] * 2, floor + y, v + out[1] * 2));
    assert.ok(!map.hasLineOfSight(from, to), `a hole at ${u}, ${v}`);
  }
  assert.match(walk([[gu - out[0] * 3, gv - out[1] * 3], [gu + out[0] * 3, gv + out[1] * 3]], { jump: true, sprint: true }), /stuck/);
});

test('the wall around the hill has no gap, and nobody gets over it', () => {
  const edge = BORDER.slice(BORDER.findIndex(([u, v]) => u === 138 && v === -95));
  for (const [i, a] of edge.entries()) {
    const b = edge[i + 1] ?? BORDER[0], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    for (let d = 0.6; d < l - 0.6; d += 0.5) {
      const p: P2 = [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l], s = within(p[0] + n[0] * 0.5, p[1] + n[1] * 0.5) ? 1 : -1, [iu, iv] = [p[0] + n[0] * s * 1.3, p[1] + n[1] * s * 1.3];
      const y = Math.max(landAt(iu, iv), landAt(...p)) + 1.1;
      assert.ok(!map.hasLineOfSight(new THREE.Vector3(...site.toWorld(iu, y, iv)), new THREE.Vector3(...site.toWorld(p[0] - n[0] * s * 0.8, y, p[1] - n[1] * s * 0.8))), `a gap at ${p.map((k) => k.toFixed(1))}`);
    }
  }
});

test('the horde comes from up there too, and gets everywhere', () => {
  const { nav } = map, high = nav.spawnCells.filter((c) => nav.ground[c] > 6);
  assert.ok(high.length > 3000, `${high.length} places to appear at on the hill`);
  // Nothing one can stand on is out of reach, apart from a few corners behind things.
  let all = 0, cut = 0;
  for (let c = 0; c < nav.outdoors; c++) {
    if (nav.blocked[c]) continue;
    const [u, v] = site.toLocal(nav.cellX(c), nav.cellZ(c));
    if (u < 165 || !within(u, v) || SHEDS.slice(0, 2).some((s) => Math.hypot(u - s.at[0], v - s.at[1]) < 4.2)) continue;
    all++; if (!nav.playable(c)) cut++;
  }
  assert.ok(cut < all * 0.01, `${cut} of ${all} cells are cut off`);
});

test('a bull, which needs room, gets to all three blocks as well', () => {
  const { wide } = map, [x, , z] = on([150, -40]);
  wide.updateField([{ x, z }]);
  for (const [d] of DOOR_WAYS) { const [px, , pz] = on([d[0] - 2, d[1]]), far = wide.pathDistance(px, pz); assert.ok(far < 150, `${far.toFixed(0)} m from the door at ${d}`); }
});

test('no roof of a garage is a refuge: one cannot get up, or the horde can as well', () => {
  const { nav } = map;
  for (const { at, h, bank } of SHEDS) {
    const [x, y, z] = on(at), roof = map.raycast(new THREE.Vector3(x, 40, z), new THREE.Vector3(0, -1, 0), 40)!.point.y;
    assert.ok(Math.abs(roof - landAt(...at) - h) < 0.05 && h > 2.3);
    assert.equal(nav.playable(nav.index(x, z, y)), !!bank);
    if (bank) { const [bx, , bz] = on([at[0], at[1] + 6]); nav.updateField([{ x, y: roof, z }]); assert.ok(nav.pathDistance(bx, bz) < 12, `${nav.pathDistance(bx, bz)} m from the bank`); }
  }
});

test('walking and running downhill is no fall', () => {
  for (const sprint of [false, true]) for (const line of [[[183, -36], [162, -36]], [[183, -10], [162, -10]], [[200, 60], [190, 44], [180, 30]], [[230, 30], [222, 16]]] as P2[][]) assert.equal(walk(line, { sprint }), '', `${line[0]} ${sprint}`);
});

test('a zombie climbs up to a player in front of block A, online as well', () => {
  const room = new Room({ code: 'UPHILL', map }), sent: unknown[] = [], player = room.join('Ana', (m: unknown) => sent.push(m))!, [x, y, z] = on([195, -16]);
  player.damage = () => {};
  player.place(player.pos.clone().set(x, y, z), 'fix');
  room.waves.phase = 'break'; room.waves.timer = 1e9;
  for (const at of [[158, -30], [158, -86], [150, -60]] as P2[]) { const [zx, , zz] = on(at); room.horde.spawn('runner', zx, zz, 1); }
  let near = Infinity;
  for (let t = 0; t < 40 && near > 2; t += TICK) { player.idle = 0; room.tick(); for (const o of room.horde.list) near = Math.min(near, Math.hypot(o.pos.x - x, o.pos.y - y, o.pos.z - z)); }
  assert.ok(near <= 2, `${near.toFixed(1)} m short`);
  assert.ok(Math.abs(player.pos.x - x) < 0.5 && x > 128, 'further away than positions could once be sent');
});

test('the water tower stands on its legs over the heads of everyone', () => {
  const { at, half: [a], low, top, leg } = TOWER_TANK, [x, y, z] = on(at);
  assert.ok(low - y > 3.5);
  const ray = map.raycast(new THREE.Vector3(x, y + 1, z), new THREE.Vector3(0, 1, 0), 30);
  assert.ok(ray && Math.abs(ray.point.y - low) < 0.05);
  assert.ok(map.raycast(new THREE.Vector3(x, top + 5, z), new THREE.Vector3(0, -1, 0), 30)!.point.y > top - 0.05);
  assert.ok(map.nav.playable(map.nav.index(x, z, y)), 'one can walk under it');
  assert.ok(a > leg * 4);
});

test('nothing up there stands in something else, or outside', () => {
  const stands: [string, P2, number][] = [...UPPER_TREES.map((t): [string, P2, number] => ['tree', t.at, t.r]), ...UPPER_PLANTS.filter((p) => p.r > 0.25).map((p): [string, P2, number] => [p.kind, p.at, 0]), ...UPPER_LAMPS.map((l): [string, P2, number] => ['lamp', l.at, 0.2]), ...UPPER_BARRELS.map((b): [string, P2, number] => ['barrel', b, 0.35]), ...SHEDS.map((s): [string, P2, number] => ['shed', s.at, Math.min(...s.half)]), ...UPPER_CARS.map((c): [string, P2, number] => { const [u, v] = site.toLocal(c.x, c.z); return ['car', [u, v], 0.9]; })];
  for (const [what, [u, v], r] of stands) {
    assert.ok(within(u, v) && toBorder(u, v).far > r, `${what} at ${u}, ${v} is outside`);
    for (const s of SITES) { const [x, , z] = site.toWorld(u, 0, v), [a, b] = s.toLocal(x, z); assert.ok(Math.abs(a) > SHELL.hw + r || Math.abs(b) > SHELL.hl + r, `${what} at ${u}, ${v} is in ${s.name}`); }
  }
  assert.equal(new Set([...CARS, ...UPPER_CARS].map((c) => `${c.x},${c.z}`)).size, CARS.length + UPPER_CARS.length);
});
