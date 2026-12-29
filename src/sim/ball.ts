import * as THREE from 'three';
import { GATE } from './building.ts';
import { COURT, GOAL, GOALS, MIDDLE, NET, WALLS } from './court.ts';
import type { P2 } from './entrance.ts';
import type { Host } from './host.ts';
import { clamp, xyz } from './util.ts';

/** The football on the court. bounce: how much speed a wall or the floor gives back. slow: what rolling costs, on the court and on sand, in m/s². */
export const BALL = {
  r: 0.12, gravity: 12, bounce: 0.62, slow: [0.7, 3.2], fastest: 24,
  /** What a kick by walking into it, a bullet, a knife and a grenade right beside it do. */
  kick: 1.45, lift: 0.2, shot: 7, cut: 9, blast: 16,
  /** Seconds until it is back in the middle: after a goal, and when it lies outside the court. */
  goal: 2.5, lost: 20,
};
const BODY = 0.35, TALL = 1.8, STEP = 0.07; // metres it moves at most before it looks again: less than its radius, so it goes through nothing
const WIDE: Partial<Record<string, number>> = { brute: 0.8, bull: 1.3 };

const { site } = GATE, cos = Math.cos(site.turn), sin = Math.sin(site.turn);
const _n = new THREE.Vector3(), _p = new THREE.Vector3(), _hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
const inside = (u: number, v: number, over: number) => u > COURT.u0 - over && u < COURT.u1 + over && v > COURT.v0 - over && v < COURT.v1 + over;

/** A football that people and zombies run into. Rolls, bounces, and knows when it is in a goal. */
export class Ball {
  readonly id = 0; readonly yaw = 0; // as Snapshots wants them
  host: Host;
  pos = new THREE.Vector3();
  v = new THREE.Vector3();
  /** Lies still, until something touches it. */
  still = true;
  /** Who touched it last. */
  by?: number;
  /** Seconds since it went into a goal, or 0. */
  scored = 0;
  lost = 0;
  quiet = 0;

  constructor(host: Host) { this.host = host; this.clear(); }

  clear() {
    this.pos.set(...site.toWorld(MIDDLE[0], COURT.y + BALL.r, MIDDLE[1]));
    this.v.set(0, 0, 0);
    this.still = true;
    this.by = undefined;
    this.scored = this.lost = this.quiet = 0;
  }

  #sound(speed: number) {
    if (speed < 1.2 || this.quiet > 0) return;
    this.quiet = 0.12;
    this.host.emit({ e: 'ball', p: xyz(this.pos), s: Math.round(Math.min(speed, 20) * 10) / 10 });
  }
  /** Changes how it moves. */
  #push(by: number | undefined, speed: number) {
    this.v.clampLength(0, BALL.fastest);
    this.still = false;
    this.lost = 0;
    if (by !== undefined) this.by = by;
    this.#sound(speed);
  }

  /** A bullet or blade goes along here. Hits the ball if that is on the way. @param dir normalised */
  struck(from: THREE.Vector3, dir: THREE.Vector3, far: number, speed: number, by?: number, girth = 0.04) {
    const t = _p.subVectors(this.pos, from).dot(dir);
    if (t < 0 || t > far + BALL.r || _p.addScaledVector(dir, -t).length() > BALL.r + girth) return false;
    this.v.addScaledVector(dir, speed);
    this.v.y += speed * 0.2;
    this.#push(by, speed);
    return true;
  }
  blast(at: THREE.Vector3, reach: number, by?: number) {
    const d = _p.subVectors(this.pos, at).length(), k = 1 - d / reach;
    if (k <= 0) return;
    this.v.addScaledVector(_p.divideScalar(Math.max(d, 0.01)), BALL.blast * k);
    this.v.y += 6 * k;
    this.#push(by, BALL.blast * k);
  }

  /** Someone upright stands here and moves this way. */
  #touch(at: THREE.Vector3, vx: number, vz: number, r: number, tall: number, by?: number) {
    const { pos, v } = this, dx = pos.x - at.x, dz = pos.z - at.z, room = r + BALL.r;
    if (Math.abs(dx) > room || Math.abs(dz) > room || pos.y < at.y - BALL.r || pos.y > at.y + tall) return;
    const d = Math.hypot(dx, dz);
    if (d >= room) return;
    const [nx, nz] = d > 0.01 ? [dx / d, dz / d] : [1, 0], rel = (vx - v.x) * nx + (vz - v.z) * nz;
    pos.x = at.x + nx * room; pos.z = at.z + nz * room;
    if (rel < 0.15) { this.still = false; return; }
    v.x += nx * rel * BALL.kick; v.z += nz * rel * BALL.kick;
    if (rel > 2.5) v.y += rel * BALL.lift;
    this.#push(by, rel);
  }

  /** Off something with this normal. @param give 1 for a wall, less for a net @param drag what is left of the speed along it */
  #bounce(give: number, drag = 0.98) {
    const into = this.v.dot(_n);
    if (into >= 0) return;
    this.v.addScaledVector(_n, -into);
    if (into > -0.8) return; // it only leans on it, or rolls
    this.v.multiplyScalar(drag).addScaledVector(_n, -into * BALL.bounce * give);
    if (give === 1) this.#sound(-into);
  }

  /** The nets around the court, and the goals, in the axes of the court. */
  #nets(from: P2) {
    const [u, v] = site.toLocal(this.pos.x, this.pos.z), y = this.pos.y - COURT.y, R = BALL.r;
    if (!inside(u, v, 1)) return;
    /** Moves the ball by this much, and reflects it that way. */
    const off = (du: number, dy: number, dv: number, give: number, drag: number) => {
      const d = Math.hypot(du, dy, dv);
      if (d < 1e-6) return;
      this.pos.x += du * cos + dv * sin; this.pos.y += dy; this.pos.z += dv * cos - du * sin;
      _n.set((du * cos + dv * sin) / d, dy / d, (dv * cos - du * sin) / d);
      this.#bounce(give, drag);
    };
    /** A sheet at p = at. It keeps the ball on the side it came from. */
    const sheet = (p: number, was: number, at: number) => { const side = was < at ? -1 : 1, deep = R - (p - at) * side; return deep > 0 && deep < R * 3 ? side * deep : 0; };
    if (y < NET) for (const [a, b] of WALLS) {
      const flat = a[1] === b[1], along = flat ? u : v, lo = Math.min(flat ? a[0] : a[1], flat ? b[0] : b[1]), hi = Math.max(flat ? a[0] : a[1], flat ? b[0] : b[1]);
      if (along < lo || along > hi) continue;
      const k = flat ? sheet(v, from[1], a[1]) : sheet(u, from[0], a[0]);
      if (k) off(flat ? 0 : k, 0, flat ? k : 0, 0.35, 0.8);
    }
    for (const g of GOALS) {
      const a = u - MIDDLE[0], d = (v - g.v) * g.out, wa = from[0] - MIDDLE[0], wd = (from[1] - g.v) * g.out;
      if (Math.abs(a) > GOAL.half + 0.4 || d < -0.4 || d > GOAL.deep + 0.4 || y > GOAL.h + 0.4) continue;
      // Posts and the bar between them.
      for (const [pu, py] of [[-GOAL.half, Math.min(y, GOAL.h)], [GOAL.half, Math.min(y, GOAL.h)], [clamp(a, -GOAL.half, GOAL.half), GOAL.h]]) {
        const du = a - pu, dy = y - py, l = Math.hypot(du, dy, d), k = (R + GOAL.r - l) / Math.max(l, 1e-4);
        if (k > 0) { off(du * k, dy * k, d * g.out * k, 1, 0.98); return; }
      }
      if (d < 0) continue;
      if (Math.abs(a) < GOAL.half && y < GOAL.h) { const k = sheet(d, wd, GOAL.deep); if (k) off(0, 0, k * g.out, 0.1, 0.5); }
      if (d < GOAL.deep) {
        if (y < GOAL.h) for (const s of [-1, 1]) { const k = sheet(a, wa, s * GOAL.half); if (k) off(k, 0, 0, 0.1, 0.5); }
        if (Math.abs(a) < GOAL.half && Math.abs(y - GOAL.h) < R) off(0, y < GOAL.h ? GOAL.h - R - y : GOAL.h + R - y, 0, 0.1, 0.6);
      }
      if (!this.scored && d > R && d < GOAL.deep && Math.abs(a) < GOAL.half && y < GOAL.h) { this.scored = 1e-6; this.host.emit({ e: 'goal', p: xyz(this.pos), by: this.by }); }
    }
  }

  update(dt: number) {
    const { host: { world, players, horde }, pos, v } = this;
    this.quiet = Math.max(0, this.quiet - dt);
    if (this.scored && (this.scored += dt) > BALL.goal) { this.clear(); return; }
    for (const p of players) if (p.alive) this.#touch(p.pos, p.vel.x, p.vel.z, BODY, TALL, p.id);
    for (const z of horde.list) if (z.alive) this.#touch(z.pos, Math.sin(z.yaw) * z.gait, Math.cos(z.yaw) * z.gait, WIDE[z.type] ?? 0.32, TALL);
    const at = site.toLocal(pos.x, pos.z), away = !inside(at[0], at[1], 0.4);
    this.lost = away ? this.lost + dt : 0;
    if (this.lost > BALL.lost || pos.y < -6) { this.clear(); return; }
    if (this.still) return;

    const steps = clamp(Math.ceil((v.length() * dt) / STEP), 1, 40), h = dt / steps;
    let floor = false;
    for (let i = 0; i < steps; i++) {
      const from = site.toLocal(pos.x, pos.z);
      v.y -= BALL.gravity * h;
      pos.addScaledVector(v, h);
      this.#nets(from);
      for (let k = 0; k < 3; k++) { // more than one where a wall meets the floor
        const hit = world.bvh.closestPointToPoint(pos, _hit, 0, BALL.r);
        if (!hit || hit.distance >= BALL.r - 1e-5) break;
        _n.subVectors(pos, hit.point);
        if (hit.distance < 1e-5) _n.set(0, 1, 0); else _n.divideScalar(hit.distance);
        pos.addScaledVector(_n, BALL.r - hit.distance);
        if (_n.y > 0.6) floor = true;
        this.#bounce(1);
      }
    }
    v.multiplyScalar(Math.exp(-dt * 0.12));
    if (!floor) return;
    const speed = Math.hypot(v.x, v.z), left = Math.max(0, speed - BALL.slow[away ? 1 : 0] * dt) / Math.max(speed, 1e-6);
    v.x *= left; v.z *= left;
    if (speed * left < 0.05 && Math.abs(v.y) < 0.8) { v.set(0, 0, 0); this.still = true; }
  }
}
