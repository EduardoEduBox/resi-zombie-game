import * as THREE from 'three';
import type { Rig } from './characters.ts';
import { KNOCKOUT } from './sim/knockout.ts';
import { clamp, lerp, lerpAngle, type Point, type Triple } from './sim/util.ts';

// How people lie, crawl, help each other up and get back on their feet. Only for the eye: who is knocked out, and when somebody is
// up again, is up to `KNOCKOUT` in src/sim/knockout.ts. From each of these one flows into the next, from whatever pose the body was in.

/** On all fours; on the back while a friend helps; kneeling on one knee on the way up; and on both, pressing on the chest of a friend. */
export type Stance = 'stand' | 'crawl' | 'lie' | 'knee' | 'help';
/** Seconds to get into each. */
const TAKES: Record<Stance, number> = { stand: 0.5, crawl: 0.55, lie: 0.7, knee: 0.7, help: 0.4 };
const KNEE = 0.45;      // share of getting up that is left when the knee comes off the ground
const PRESS = 11;       // radians per second: about 105 times a minute, as one learns it
const CHEST = 0.32;     // metres from the hips of someone who lies there to the chest
/** How far from that a friend kneels, for the arms to reach it. */
export const BESIDE = 0.5;

const LIMBS = ['hips', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'] as const;
type Limb = (typeof LIMBS)[number];
/** Height of the hips in the measures of the rig, and how each limb is turned. */
interface Pose { high: number; turns: Record<Limb, Triple> }

/** Every pose but standing. @param t seconds since it began  @param phase of the steps */
function poseOf(stance: Exclude<Stance, 'stand'>, t: number, phase: number): Pose {
  const press = Math.max(0, Math.sin(t * PRESS)) * clamp((t - 0.6) * 2, 0, 1);
  switch (stance) {
    case 'crawl': {
      const sw = Math.sin(phase), tired = Math.sin(t * 2.2) * 0.03;
      return { high: 0.5, turns: {
        hips: [0, 0, sw * 0.05], torso: [1.32 + tired, 0, -sw * 0.08], head: [-0.62 - tired * 2, 0, sw * 0.06],
        armL: [-1.4 + sw * 0.38, 0, 0.1], armR: [-1.4 - sw * 0.38, 0, -0.1], foreL: [-0.14 - Math.max(0, -sw) * 0.3, 0, 0], foreR: [-0.14 - Math.max(0, sw) * 0.3, 0, 0],
        legL: [-sw * 0.28, 0, 0.06], legR: [sw * 0.28, 0, -0.06], shinL: [1.85 + sw * 0.28, 0, 0], shinR: [1.85 - sw * 0.28, 0, 0],
      } };
    }
    case 'lie': return { high: 0.26, turns: { // propped up a little by the backpack, one knee up
      hips: [-1.45, 0, 0], torso: [0.1 - press * 0.05, 0, 0], head: [0.2 + press * 0.09, 0.25, 0],
      armL: [0.16, 0, 0.5], armR: [0.16, 0, -0.65], foreL: [-0.1, 0, 0.1], foreR: [-0.15, 0, -0.1],
      legL: [0, 0, 0.12], legR: [-0.7, 0, -0.08], shinL: [0.06, 0, 0], shinR: [1.2, 0, 0],
    } };
    case 'knee': return { high: 0.48, turns: { // one hand on the knee, to push oneself up
      hips: [0, 0, 0], torso: [0.42, 0, 0], head: [-0.1, 0, 0],
      armL: [-1.05, 0, -0.05], armR: [-0.5, 0, -0.12], foreL: [-0.5, 0, 0], foreR: [-0.3, 0, 0],
      legL: [-1.5, 0, 0.05], legR: [0.12, 0, -0.05], shinL: [1.5, 0, 0], shinR: [1.72, 0, 0],
    } };
    case 'help': return { high: 0.5, turns: { // straight arms, both hands on one spot, and the weight of the body
      hips: [0, 0, 0], torso: [0.72 + press * 0.13, 0, 0], head: [-0.1, 0, 0],
      armL: [-1.06 - press * 0.08, 0, -0.42], armR: [-1.06 - press * 0.08, 0, 0.42], foreL: [0, 0, 0], foreR: [0, 0, 0],
      legL: [0.02, 0, 0.14], legR: [0.02, 0, -0.14], shinL: [1.83, 0, 0], shinR: [1.83, 0, 0],
    } };
  }
}
/** The gun hangs across the back while the hands are needed. */
const SLUNG = { p: new THREE.Vector3(0.1, 0.36, -0.42), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0.5, Math.PI / 2)) };

/** Which one somebody is in. */
export const stanceOf = ({ alive, down, saved, rise, helps }: { alive: boolean; down: number; saved: number; rise: number; helps: boolean }): Stance =>
  !alive && down > 0 ? (saved > 0 ? 'lie' : 'crawl') : !alive ? 'stand' : rise > KNOCKOUT.rise * KNEE ? 'knee' : helps ? 'help' : 'stand';

const _q = new THREE.Quaternion();

/** One body on its way from pose to pose. */
export class Posture {
  now: Stance = 'stand';
  /** Seconds since it began to take this one. */
  t = Infinity;
  /** Which way the body is turned, on the ground also when its owner looks elsewhere. */
  turn = 0;
  #rig: Rig;
  #gun: THREE.Object3D;
  #from = { high: 0, turn: 0, turns: LIMBS.map(() => new THREE.Quaternion()), gun: { p: new THREE.Vector3(), q: new THREE.Quaternion() } };

  constructor(rig: Rig, gun: THREE.Object3D) { this.#rig = rig; this.#gun = gun; }

  reset() { this.now = 'stand'; this.t = Infinity; }

  /** To be called before the body is posed: what it leaves is the pose of the last frame. */
  update(dt: number, want: Stance) {
    this.t += dt;
    if (want === this.now) return;
    const from = this.#from, rig = this.#rig;
    LIMBS.forEach((k, i) => from.turns[i].copy(rig[k].quaternion));
    from.high = rig.hips.position.y;
    from.turn = rig.root.rotation.y;
    from.gun.p.copy(this.#gun.position); from.gun.q.copy(this.#gun.quaternion);
    this.now = want;
    this.t = 0;
  }

  /** Comes after the standing pose, which it replaces as far as it has to. @param towards what someone who helps kneels before */
  pose(phase: number, towards?: Point | null) {
    const { now, t } = this, rig = this.#rig, gun = this.#gun, from = this.#from, { root, hips } = rig;
    if (now !== 'stand') {
      const { high, turns } = poseOf(now, t, phase);
      for (const k of LIMBS) rig[k].rotation.set(...turns[k]);
      hips.position.y = high;
      gun.position.copy(SLUNG.p); gun.quaternion.copy(SLUNG.q);
      if (now === 'lie') root.rotation.y = from.turn;
      if (now === 'help') root.rotation.y = towards && Math.hypot(towards.x - root.position.x, towards.z - root.position.z) > 0.05 ? Math.atan2(towards.x - root.position.x, towards.z - root.position.z) : this.turn;
    }
    if (t < TAKES[now]) {
      const k = THREE.MathUtils.smoothstep(t / TAKES[now], 0, 1);
      LIMBS.forEach((name, i) => rig[name].quaternion.copy(_q.copy(from.turns[i]).slerp(rig[name].quaternion.clone(), k)));
      hips.position.y = lerp(from.high, hips.position.y, k);
      root.rotation.y = lerpAngle(from.turn, root.rotation.y, k);
      gun.position.lerpVectors(from.gun.p, gun.position.clone(), k);
      _q.copy(from.gun.q).slerp(gun.quaternion.clone(), k);
      gun.quaternion.copy(_q);
    }
    this.turn = root.rotation.y;
  }

  /** Where the chest of this body is while it lies at a place. */
  chest(at: Point, out: THREE.Vector3) { return out.set(at.x - Math.sin(this.turn) * CHEST, at.y, at.z - Math.cos(this.turn) * CHEST); }
}
