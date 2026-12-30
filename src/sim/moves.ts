import type { Rig } from '../characters.ts';
import { CLIPS, FRAMES } from './moves-data.ts';
import { clamp } from './util.ts';

// The recorded movements of the zombies. A frame has a turn for each of 22 joints, of which only x, y and z are kept
// as w follows from them, and then where the hips, the whole body and the belly are.

/** Those that walk upright. */
const HUMAN = ['hips', 'torso', 'mid', 'chest', 'belly', 'nape', 'head', 'jaw', 'claviL', 'armL', 'foreL', 'handL', 'claviR', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'] as const;
const BEAST = ['hips', 'torso', 'mid', 'chest', 'belly', 'neck', 'neck2', 'neck3', 'head', 'limb', 'claw', 'tail', 'tail2', 'tail3', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR'] as const;
type Joint = (typeof HUMAN)[number] | (typeof BEAST)[number];
const JOINTS = 22, REST = JOINTS * 4, PACKED = JOINTS * 3 + 8, WIDE = REST + 8, METRES = 8000;

/** Four numbers for each joint, then the place of the hips (3), of the whole body (up, ahead), and of the belly (up, ahead, size). */
export type Pose = Float32Array;
export const makePose = (): Pose => new Float32Array(REST + 8);

/** The frames, unpacked: the same as a pose, one after the other. */
const frames = (() => {
  const s = atob(FRAMES), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const packed = new Int16Array(bytes.buffer), n = packed.length / PACKED, out = new Float32Array(n * WIDE);
  for (let f = 0, i = 0, o = 0; f < n; f++) {
    for (let j = 0; j < JOINTS; j++, i += 3, o += 4) {
      const x = packed[i] / 32767, y = packed[i + 1] / 32767, z = packed[i + 2] / 32767;
      out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    }
    for (let j = 0; j < 8; j++) out[o++] = packed[i++] / METRES;
  }
  return out;
})();

export type Mover = keyof typeof CLIPS;
type Clip = readonly [from: number, frames: number, lasts: number, loops: 0 | 1];

/** A moment of a movement. @param t seconds into it */
export function sample<K extends Mover>(out: Pose, kind: K, name: keyof (typeof CLIPS)[K], t: number) {
  const [from, n, lasts, loops] = CLIPS[kind][name] as unknown as Clip;
  const f = loops ? (((t / lasts) % 1) + 1) % 1 * n : clamp(t / lasts, 0, 1) * (n - 1), i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = (from + i) * WIDE, b = (from + (i + 1 < n ? i + 1 : loops ? 0 : i)) * WIDE;
  for (let o = 0; o < REST; o += 4) turn(out, o, frames[a + o], frames[a + o + 1], frames[a + o + 2], frames[a + o + 3], frames[b + o], frames[b + o + 1], frames[b + o + 2], frames[b + o + 3], k);
  for (let o = REST; o < WIDE; o++) out[o] = frames[a + o] * (1 - k) + frames[b + o] * k;
  return out;
}
/** Seconds that a movement takes. */
export const lasts = <K extends Mover>(kind: K, name: keyof (typeof CLIPS)[K]) => (CLIPS[kind][name] as unknown as Clip)[2];

/** Part of the way from one turn to another, the short way round. */
function turn(out: Pose, o: number, ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number, k: number) {
  const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -k : k, r = 1 - k;
  const x = ax * r + bx * s, y = ay * r + by * s, z = az * r + bz * s, w = aw * r + bw * s, d = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  out[o] = x * d; out[o + 1] = y * d; out[o + 2] = z * d; out[o + 3] = w * d;
}

/** Turns a pose into another by a share of `k`. */
export function mix(a: Pose, b: Pose, k: number) {
  if (k <= 0) return a;
  for (let o = 0; o < REST; o += 4) turn(a, o, a[o], a[o + 1], a[o + 2], a[o + 3], b[o], b[o + 1], b[o + 2], b[o + 3], k);
  for (let o = REST; o < REST + 8; o++) a[o] += (b[o] - a[o]) * k;
  return a;
}

/**
 * What is inside a quaternion. Setting it there leaves out the angles that three.js works out from every change, which took
 * longer than all the rest of a pose. So `rotation` is out of date until `quaternion` is next set as usual.
 */
interface Bare { _x: number; _y: number; _z: number; _w: number }
const jointsOf = (rig: Rig): readonly Joint[] => (rig.neck ? BEAST : HUMAN);

/** Puts the joints of a rig as a pose says, but not its root. */
export function wear(rig: Rig, p: Pose) {
  const joints: Bare[] = (rig.root.userData.joints ??= jointsOf(rig).map((name) => rig[name]!.quaternion));
  for (let i = 0, o = 0; i < JOINTS; i++, o += 4) { const q = joints[i]; q._x = p[o]; q._y = p[o + 1]; q._z = p[o + 2]; q._w = p[o + 3]; }
  rig.hips.position.set(p[REST], p[REST + 1], p[REST + 2]);
  const { belly, torso } = rig, lift = rig.waist;
  belly!.position.set(belly!.userData.home[0], belly!.userData.home[1] + p[REST + 5], belly!.userData.home[2] + p[REST + 6]);
  belly!.scale.setScalar(p[REST + 7]);
  torso.position.set(0, -lift, 0).applyQuaternion(torso.quaternion).y += lift + 0.06; // it bends a little above where it is attached
}
/** The pose a rig is in. */
export function read(rig: Rig, p: Pose): Pose {
  jointsOf(rig).forEach((name, i) => rig[name]!.quaternion.toArray(p, i * 4));
  rig.hips.position.toArray(p, REST);
  p.fill(0, REST + 3); p[REST + 7] = 1;
  return p;
}
/** How far up and ahead of its place the whole body is. */
export const offset = (p: Pose) => [p[REST + 3], p[REST + 4]] as const;
