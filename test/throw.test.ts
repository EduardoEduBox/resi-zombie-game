import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GRENADE } from '../src/sim/weapons.ts';
import { PIN, RING, handsFull, makeThrower, poseHands } from '../src/throw.ts';

const DT = 1 / 200, times = Array.from({ length: Math.ceil(GRENADE.rate / DT) }, (_, i) => i * DT);
/** Where a part is, seen from the eye, once the hands are at this moment. */
function at(hands: ReturnType<typeof makeThrower>, t: number, part: THREE.Object3D) { poseHands(hands, t); hands.group.updateMatrixWorld(true); return part.getWorldPosition(new THREE.Vector3()); }
const below = (p: THREE.Vector3) => p.y < p.z * 0.9; // under the edge of the picture, which is about 0.77 of the way ahead

test('the pin comes out before the grenade leaves, and the weapon is back by the end', () => {
  assert.ok(PIN > 0.1 && PIN < GRENADE.leaves && GRENADE.leaves < GRENADE.rate);
  assert.ok(handsFull(0) && handsFull(GRENADE.leaves) && !handsFull(GRENADE.rate - 0.2) && !handsFull(Infinity));
});

test('the left hand takes the pin off the grenade, and keeps it', () => {
  const hands = makeThrower(), { grenade, pulled, left } = hands, { pin } = grenade.userData;
  assert.ok(at(hands, PIN - 1e-6, pin).distanceTo(at(hands, PIN, pulled)) < 1e-3, 'it does not jump');
  assert.ok(at(hands, PIN, left).distanceTo(pulled.localToWorld(new THREE.Vector3(...RING))) < 0.09, 'the fingers are at the ring');
  for (const t of times) {
    poseHands(hands, t);
    assert.deepEqual([pin.visible, pulled.visible, grenade.visible], [t < PIN, t >= PIN, t < GRENADE.leaves]);
  }
  const apart = (t: number) => at(hands, t, pulled).distanceTo(at(hands, t, grenade));
  assert.ok(apart((PIN + GRENADE.leaves) / 2) > apart(PIN) + 0.2);
});

test('the hands come from below the picture, never jump, and are gone in the end', () => {
  const hands = makeThrower();
  for (const hand of [hands.left, hands.right]) {
    assert.ok(below(at(hands, 0, hand)) && below(at(hands, GRENADE.rate - DT, hand)));
    assert.ok(!below(at(hands, PIN, hand)), 'both can be seen when the pin comes out');
    for (const t of times.slice(1)) assert.ok(at(hands, t, hand).distanceTo(at(hands, t - DT, hand)) < 0.06, `after ${t} s`);
  }
  assert.ok(at(hands, GRENADE.leaves, hands.right).z < at(hands, GRENADE.leaves * 0.76, hands.right).z - 0.2, 'thrown forward');
  poseHands(hands, Infinity);
  assert.equal(hands.group.visible, false);
});
