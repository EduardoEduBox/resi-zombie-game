import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Rig, VARIANTS } from '../src/characters.ts';
import { HordeView, landed } from '../src/horde.ts';
import { finer, pieces } from '../src/lowpoly.ts';
import { CLIPS, FRAMES } from '../src/sim/moves-data.ts';
import { poseZombie } from '../src/sim/pose.ts';
import { LAPS, TYPES, TYPE_NAMES, traits, type ZombieAction, type ZombieState, type ZombieType } from '../src/sim/types.ts';

const zombie = (type: ZombieType, over: Partial<ZombieState> = {}): ZombieState => ({ id: 8, type, state: 'chase', t: 0, pos: new THREE.Vector3(), yaw: 0, gait: 0, phase: 0, climb: false, fall: 1, health: 1, ...traits(8, type), ...over });
/** Where the joints of a zombie are, in metres of a body of normal size. */
function joints(rig: Rig, z: ZombieState, time = 0) {
  poseZombie(rig, z, time);
  rig.root.updateMatrixWorld(true);
  return [rig.head, rig.hips, rig.torso, rig.foreL, rig.foreR, rig.shinL, rig.shinR].map((o) => o.getWorldPosition(new THREE.Vector3()).divideScalar(TYPES[z.type].scale));
}
const furthest = (a: THREE.Vector3[], b: THREE.Vector3[]) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
/** How long the movements of a state take in the rules. */
const DONE: [ZombieType, ZombieAction, number][] = [['walker', 'claw', 0.95], ['bloater', 'vomit', 1.5], ['bloater', 'slam', 1.6], ['brute', 'punch', 1.15], ['brute', 'smash', 1.15], ['brute', 'throw', 1.5], ['brute', 'taunt', 3.4], ['bull', 'stomp', 2.1], ['bull', 'recover', 1.3], ['runner', 'scratch', 0.55], ['runner', 'recover', 0.65]];

test('all frames of the recorded movements are there', () => {
  const clips = Object.values(CLIPS).flatMap((c) => Object.values(c)).sort((a, b) => a[0] - b[0]), last = clips.reduce((n, [from, frames]) => { assert.equal(from, n); return from + frames; }, 0);
  assert.equal(Buffer.from(FRAMES, 'base64').length, last * (22 * 3 + 8) * 2);
});

test('no zombie jumps while it walks, not even where its walk starts over', () => {
  for (const type of TYPE_NAMES) for (const id of [8, 9, 10, 11]) {
    const rig = new Rig(type), end = Math.PI * 2 * LAPS, at = (phase: number) => joints(rig, zombie(type, { id, gait: 9, phase }));
    assert.ok(furthest(at(end - 1e-6), at(0)) < 0.01, `${type} starts over`);
    let was = at(0);
    for (let p = 0.05; p < end; p += 0.05) { const now = at(p); assert.ok(furthest(was, now) < 0.16, `${type} at ${p}: ${furthest(was, now)}`); was = now; }
  }
});

test('a blow begins and ends in the pose of whoever walks', () => {
  for (const [type, state, over] of DONE) {
    const rig = new Rig(type), walks = joints(rig, zombie(type));
    if (state !== 'recover' || type !== 'runner') assert.ok(furthest(walks, joints(rig, zombie(type, { state, t: 0 }))) < 0.02, `${type} ${state} begins`);
    assert.ok(furthest(walks, joints(rig, zombie(type, { state, t: over }))) < 0.03, `${type} ${state} ends`);
  }
});

test('walkers have four characters, which follow from the id alone', () => {
  const rig = new Rig('walker'), of = (id: number) => joints(rig, zombie('walker', { id, size: 1, speed: 2, gait: 2, phase: 1 }));
  for (let a = 0; a < 4; a++) for (let b = 0; b < a; b++) assert.ok(furthest(of(a), of(b)) > 0.08, `${a} and ${b}`);
  assert.ok(furthest(of(1), of(5)) < 1e-6);
});

test('a wound is on the part that was hit, wherever that has got to', () => {
  new HordeView().prepare();
  for (const type of TYPE_NAMES) for (let variant = 0; variant < VARIANTS[type]; variant++) {
    const rig = new Rig(type, { look: variant });
    joints(rig, zombie(type, { gait: 9, phase: 2 }));
    const { bone, at } = landed({ rig, type, variant }, rig.head.localToWorld(new THREE.Vector3(0, type === 'bull' ? -0.3 : 0.17, 0)));
    assert.equal(bone, 2, `${type}: the head`);
    assert.ok(Math.abs(at.x) < 0.1);
  }
});

test('a shape stays the same when it is taken apart and cut finer', () => {
  const area = (g: THREE.BufferGeometry) => { const p = g.attributes.position, [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()); let sum = 0; for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); sum += b.cross(c).length() / 2; } return sum; };
  const g = new Rig('walker').torso.geometry, parts = pieces(g), whole = area(g.index ? g.toNonIndexed() : g);
  assert.ok(parts.length > 3);
  assert.ok(Math.abs(parts.reduce((n, p) => n + area(finer(p, 0.11)), 0) - whole) < 1e-4);
});
