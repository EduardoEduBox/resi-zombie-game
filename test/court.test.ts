import assert from 'node:assert/strict';
import { before, beforeEach, test } from 'node:test';
import * as THREE from 'three';
import { COST_PER_METRE } from '../src/sim/nav.ts';
import { TICK, decodeSnapshot } from '../src/sim/protocol.ts';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { BALL, type Ball } from '../src/sim/ball.ts';
import { GATE } from '../src/sim/building.ts';
import { CASUARINAS, COURT, GOAL, GOALS, MIDDLE, WALLS } from '../src/sim/court.ts';
import type { Collision } from '../src/sim/collision.ts';
import type { GameEvent } from '../src/sim/host.ts';

let map: Collision, room: Room, ball: Ball, heard: GameEvent[];
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });
beforeEach(() => { room = new Room({ code: 'BALLS', map }); ({ ball } = room); heard = []; room.emit = (e) => { heard.push(e); }; });
const at = (u: number, y: number, v: number) => new THREE.Vector3(...GATE.site.toWorld(u, y, v)), way = (u: number, y: number, v: number) => at(u, y, v).sub(at(0, 0, 0));
const local = () => GATE.site.toLocal(ball.pos.x, ball.pos.z);
const run = (seconds: number, dt = 0.05) => { for (let t = 0; t < seconds; t += dt) ball.update(dt); };
const kick = (u: number, y: number, v: number) => { ball.v.copy(way(u, y, v)); ball.still = false; };
const down = new THREE.Vector3(0, -1, 0);

test('the court lies on the ground, with nothing open under its edge', () => {
  for (const [u, v] of [MIDDLE, [COURT.u0 + 1, COURT.v0 + 1], [COURT.u1 - 1, COURT.v1 - 1]]) assert.ok(Math.abs(map.raycast(at(u, 1, v), down)!.point.y - COURT.y) < 0.01);
  const floor = (u: number, v: number) => map.raycast(at(u, 0.4, v), down)?.point.y ?? NaN;
  for (const [u, v, du, dv] of [[41.5, COURT.v1 - 1, 0, 1], [54, COURT.v1 - 1, 0.5, 1], [52.7, COURT.v0 + 1, 0, -1], [COURT.u0 + 1, -73.6, -1, 0], [COURT.u1 - 1, -79.8, 0.6, 0]]) { // out through each gap
    let last = floor(u, v);
    for (let i = 1; i < 14; i++) { const y = floor(u + du * i * 0.2, v + dv * i * 0.2); assert.ok(Math.abs(y - last) < 0.2, `${u + du * i * 0.2}, ${v + dv * i * 0.2}: ${last} to ${y}`); last = y; }
  }
});

test('zombies and bulls get onto the court, and down the road to the car park', () => {
  for (const nav of [map.nav, map.wide]) {
    nav.updateField([at(...[MIDDLE[0], 0, MIDDLE[1]] as const)]);
    const p = at(30, 0, -46.5), q = at(60, 0, -46);
    assert.ok(nav.pathDistance(p.x, p.z) < 60, `${nav.pathDistance(p.x, p.z)} m`);
    assert.ok(nav.pathDistance(q.x, q.z) < 60, `${nav.pathDistance(q.x, q.z)} m`);
  }
  for (let u = 6; u < 60; u += 2) { const p = at(u, 0, -46.5); assert.ok(map.nav.playable(map.nav.index(p.x, p.z)), `road at ${u}`); }
});

test('walls, posts and trees are solid', () => {
  for (const [a, b] of WALLS) { const n = a[1] === b[1] ? way(0, 0, 1) : way(1, 0, 0), m = at((a[0] + b[0]) / 2, COURT.y + 0.4, (a[1] + b[1]) / 2); assert.ok(map.raycast(m.addScaledVector(n, -1), n, 2)); }
  for (const { at: [u, v] } of CASUARINAS) assert.ok(map.raycast(at(u, 0.8, v + 1), way(0, 0, -1), 1.2), `tree at ${u}, ${v}`);
});

test('the ball bounces, rolls out and lies still', () => {
  ball.pos.y += 2; ball.still = false;
  let low = 9, again = 0;
  for (let t = 0; t < 1.6; t += 0.05) { ball.update(0.05); low = Math.min(low, ball.pos.y); if (low < COURT.y + 0.2) again = Math.max(again, ball.pos.y); }
  assert.ok(again > COURT.y + 0.4, `bounces to ${again}`);
  kick(3, 0, 1);
  run(20);
  assert.ok(ball.still);
  assert.ok(Math.abs(ball.pos.y - COURT.y - BALL.r) < 0.01);
  const [u, v] = local();
  assert.ok(Math.hypot(u - MIDDLE[0], v - MIDDLE[1]) > 3);
});

test('walls and nets keep it on the court, however hard and in whatever steps it is kicked', () => {
  for (const dt of [0.05, 1 / 144]) for (let i = 0; i < 24; i++) {
    ball.clear();
    const a = i * 0.7;
    ball.pos.y += 0.5;
    kick(Math.cos(a) * BALL.fastest * 0.8, (i % 4) * 2, Math.sin(a) * BALL.fastest * 0.8);
    for (let t = 0; t < 4 && !ball.scored; t += dt) {
      ball.update(dt);
      const [u, v] = local(), y = ball.pos.y - COURT.y;
      if (u > COURT.u0 && u < COURT.u1 && v > COURT.v0 && v < COURT.v1) assert.ok(y > BALL.r * 0.8, `through the floor: ${y}`);
      for (const [p, q] of WALLS) { // never inside one
        const flat = p[1] === q[1], along = flat ? u : v, off = flat ? v - p[1] : u - p[0], lo = Math.min(flat ? p[0] : p[1], flat ? q[0] : q[1]), hi = Math.max(flat ? p[0] : p[1], flat ? q[0] : q[1]);
        if (y < 4 && along > lo + 0.2 && along < hi - 0.2) assert.ok(Math.abs(off) > 0.05 || y > 4, `in the wall at ${u}, ${v}, ${y}`);
      }
    }
  }
});

test('a shot at goal counts once, and the ball goes back to the middle', () => {
  for (const { v, out } of GOALS) {
    heard = [];
    ball.clear();
    ball.pos.copy(at(MIDDLE[0] + 0.6, COURT.y + BALL.r, v - out * 5));
    ball.by = 7;
    kick(0, 2, out * 14);
    run(1.5);
    const [, d] = local();
    assert.ok((d - v) * out > 0 && (d - v) * out < GOAL.deep, `held by the net: ${d} ${v}`);
    assert.deepEqual(heard.filter((e) => e.e === 'goal').map((e) => (e.e === 'goal' ? e.by : 0)), [7]);
    run(BALL.goal);
    assert.ok(ball.still && Math.hypot(local()[0] - MIDDLE[0], local()[1] - MIDDLE[1]) < 0.01);
  }
  // Against the post, and over the bar.
  for (const [u, y] of [[GOAL.half, 0], [0, 9]]) { ball.clear(); heard = []; ball.pos.copy(at(MIDDLE[0] + u, COURT.y + BALL.r, GOALS[1].v - 5)); kick(0, y, 14); run(1); assert.ok(!heard.some((e) => e.e === 'goal'), `${u}, ${y}`); }
});

test('players kick it by running into it, and bullets, knives and grenades move it', () => {
  const p = room.join('Pele', () => {});
  room.waves.update = () => {};
  p.pos.copy(at(MIDDLE[0], COURT.y, MIDDLE[1] - 0.6));
  p.vel.copy(way(0, 0, 6));
  for (let i = 0; i < 4; i++) { ball.update(0.05); p.pos.addScaledVector(p.vel, 0.05); }
  assert.ok(ball.v.dot(way(0, 0, 1)) > 6, `${ball.v.length()} m/s`);
  assert.equal(ball.by, p.id);
  assert.ok(heard.some((e) => e.e === 'ball'));
  ball.clear();
  const from = at(MIDDLE[0], 1.2, MIDDLE[1] - 6), dir = ball.pos.clone().sub(from).normalize();
  assert.ok(!ball.struck(from, way(1, 0, 0), 30, BALL.shot) && ball.still);
  assert.ok(!ball.struck(from, dir, 3, BALL.shot), 'behind a wall');
  assert.ok(ball.struck(from, dir, 30, BALL.shot) && !ball.still);
  ball.clear();
  ball.blast(ball.pos.clone().add(way(1, 0, 0)), 7);
  assert.ok(ball.v.dot(way(-1, 0, 0)) > 5);
});

test('a lost ball comes back, and a new game puts it in the middle', () => {
  const home = ball.pos.clone();
  ball.pos.copy(at(47, 0.5, -46)); ball.still = false;
  run(5);
  assert.ok(ball.still, 'lies on the road');
  run(BALL.lost);
  assert.ok(ball.pos.distanceTo(home) < 1e-6);
});

test('everybody in a room is told where it is', () => {
  let seen: { x: number; y: number; z: number } | undefined;
  room.join('Marta', (data) => { if (data instanceof ArrayBuffer) seen = decodeSnapshot(data)?.balls[0].pos; });
  kick(4, 0, 2);
  for (let i = 0; i < 20; i++) room.tick();
  assert.ok(seen && ball.pos.distanceTo(new THREE.Vector3(seen.x, seen.y, seen.z)) < 0.01);
  assert.ok(Math.hypot(local()[0] - MIDDLE[0], local()[1] - MIDDLE[1]) > 1);
});

test('the horde gets over the low wall or goes through its gaps, and nobody walks through it', () => {
  const { nav } = room.world, [A, B] = WALLS[7], u0 = A[0], v = (A[1] + B[1]) / 2;
  const p = room.join('Ana', () => {});
  p.damage = () => {}; p.kick = () => {};
  room.waves.timer = 1e9; room.rain.last = 1e9;
  p.place(at(u0 + 7, COURT.y, v), 'fix');
  nav.updateField([p.pos]);
  for (const type of ['walker', 'runner', 'bloater', 'brute'] as const) {
    room.horde.clear();
    const start = at(u0 - 4, 0, v), z = room.horde.spawn(type, start.x, start.z, 1) ?? room.horde.list[0];
    let over = 0, high = -Infinity, inside = false;
    for (let t = 0; t < 14 && !inside; t += TICK) {
      p.idle = 0;
      const before = GATE.site.toLocal(z.pos.x, z.pos.z)[0];
      room.tick();
      const now = GATE.site.toLocal(z.pos.x, z.pos.z)[0];
      if (z.state === 'vault') { over++; high = Math.max(high, z.pos.y); }
      if (before < u0 && now >= u0) assert.ok(z.state === 'vault' || z.state === 'leap', `${type} crosses it in ${z.state}`);
      inside = now > u0 + 1;
    }
    assert.ok(inside && over > 5 && high > COURT.y + 0.2, `${type}: ${over} ticks, up to ${high}`);
    assert.ok(nav.canStand(z.pos.x, z.pos.z, z.pos.y));
  }
  const gap = at(u0 - 2, 0, -73.6), c = nav.index(gap.x, gap.z);
  p.place(at(u0 + 2, COURT.y, -73.6), 'fix');
  nav.updateField([p.pos]);
  const here = nav.dist[c] / COST_PER_METRE;
  nav.hops = false;
  nav.updateField([p.pos]);
  assert.equal(nav.dist[c] / COST_PER_METRE, here, 'straight through a gap');
  nav.hops = true;
  const slow = nav.fork();
  slow.hops = false;
  slow.updateField([at(u0 + 2, 0, v)]);
  const out = at(u0 - 2, 0, v);
  assert.ok(slow.pathDistance(out.x, out.z) > 9 && slow.pathDistance(out.x, out.z) < 60, 'others go around');
});
