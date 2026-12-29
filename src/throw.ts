import * as THREE from 'three';
import type { Rig } from './characters.ts';
import { grenadeShape } from './grenades.ts';
import { makeArm } from './guns.ts';
import { flow, secondsTo } from './knife.ts';
import { madeOf, merge, pipe, sharedMaterial, tube } from './lowpoly.ts';
import type { Track } from './reload.ts';
import type { Triple } from './sim/util.ts';
import { GRENADE } from './sim/weapons.ts';

// How a grenade is thrown: the right hand brings it up, the left one pulls its pin, and off it goes. Only for the eye: when it
// leaves the hand is up to `GRENADE` in src/sim/weapons.ts. A throw is known by the seconds since it began.

// Moments go as those of the knife do: from 0 to 1 until it leaves the hand, from 1 to 2 until the weapon is back.
const PACE = { lands: GRENADE.leaves, rate: GRENADE.rate };
const PULL = 0.42, BACK = 1.4;
/** Seconds after which the pin comes out. */
export const PIN = secondsTo(PULL, PACE);
/** Whether the hands are busy with the grenade, so that the weapon is out of sight. */
export const handsFull = (t: number) => t < secondsTo(BACK, PACE);

const STEEL = '#c3cad3';
/** Where the ring is, seen from the middle of the grenade. */
export const RING: Triple = [-0.092, 0.1, 0];
let pinGeo: THREE.BufferGeometry | undefined;
/** The pin through the neck of a grenade, with the ring to pull it by at its left. */
function makePin() {
  pinGeo ??= madeOf('metal', {}, () => merge([
    tube(0.006, 0.006, 0.1, STEEL, { p: [-0.012, 0.108, 0], r: [0, 0, Math.PI / 2] }),
    pipe(0.034, 0.024, 0.009, STEEL, { p: RING, r: [Math.PI / 2, 0, 0], seg: 10 }),
  ]));
  return new THREE.Mesh(pinGeo, sharedMaterial);
}

export type Held = THREE.Mesh & { userData: { pin: THREE.Mesh } };
/** A grenade in the hand, with its pin. */
export function makeHeld() {
  const grenade = new THREE.Mesh(grenadeShape(), sharedMaterial) as unknown as Held, pin = makePin();
  grenade.castShadow = true;
  grenade.add(pin);
  grenade.userData = { pin };
  return grenade;
}

/** In first person: where a hand is, seen from the eye, and how its arm is turned. Both come from below the picture and go back there. */
const HANDS: Record<'left' | 'right', { p: Track<Triple>; r: Track<Triple> }> = {
  right: { // up to the middle, back beside the head, and forward over the shoulder
    p: [[0, [0.16, -0.62, -0.34]], [0.28, [0.07, -0.17, -0.44]], [0.46, [0.07, -0.17, -0.44]], [0.76, [0.38, 0.03, -0.36]], [1, [0.12, 0.06, -0.66]], [1.3, [-0.06, -0.3, -0.56]], [1.6, [-0.04, -0.72, -0.4]]],
    r: [[0, [0.9, 0.4, 0]], [0.28, [0.7, 0.45, 0]], [0.46, [0.7, 0.45, 0]], [0.76, [1.25, 0.3, -0.35]], [1, [0.5, 0.3, 0]], [1.3, [0.15, 0.5, 0.2]], [1.6, [0.3, 0.5, 0.2]]],
  },
  left: { // to the ring, away with it, and down
    p: [[0, [-0.26, -0.62, -0.34]], [0.3, [-0.07, -0.1, -0.42]], [PULL, [-0.07, -0.1, -0.42]], [0.62, [-0.32, -0.14, -0.38]], [0.95, [-0.36, -0.68, -0.32]]],
    r: [[0, [0.9, -0.4, 0]], [0.3, [0.55, -0.75, 0]], [PULL, [0.55, -0.75, 0]], [0.62, [0.5, -0.5, 0.35]], [0.95, [0.9, -0.3, 0]]],
  },
};

export interface Thrower { group: THREE.Group; left: THREE.Object3D; right: THREE.Object3D; grenade: Held; /** The pin once it is in the left hand. */ pulled: THREE.Object3D }
const place = ({ left, right }: Thrower, t: number) => {
  for (const [hand, { p, r }] of [[left, HANDS.left], [right, HANDS.right]] as const) { hand.position.set(...flow(p, PACE, t)); hand.rotation.set(...flow(r, PACE, t)); }
};

/** Both hands with the grenade, as seen in first person. */
export function makeThrower(): Thrower {
  const group = new THREE.Group(), left = makeArm(), right = makeArm(), grenade = makeHeld(), pulled = makePin();
  grenade.position.set(0, 0.075, -0.03);
  grenade.rotation.set(-0.55, -0.3, 0);
  grenade.scale.setScalar(0.72);
  right.add(grenade);
  grenade.add(pulled);
  group.add(left, right);
  const hands = { group, left, right, grenade, pulled };
  place(hands, PIN);
  left.attach(pulled); // it stays in the fingers just as they took it
  poseHands(hands, Infinity);
  return hands;
}

export function poseHands(hands: Thrower, t: number) {
  const { group, grenade, pulled } = hands;
  group.visible = t < GRENADE.rate;
  grenade.visible = t < GRENADE.leaves;
  grenade.userData.pin.visible = t < PIN;
  pulled.visible = t >= PIN;
  if (group.visible) place(hands, t);
}

type Limb = 'armR' | 'foreR' | 'armL' | 'foreL' | 'torso';
/** On a character: how the arms are turned, and how far the chest turns along. */
const BODY: Record<Limb, Track<Triple>> = {
  armR: [[0.28, [-0.8, 0, 0.35]], [0.46, [-0.8, 0, 0.35]], [0.76, [-2.75, 0, -0.3]], [1, [-1.95, 0, 0.05]], [1.35, [-0.75, 0, 0.45]]],
  foreR: [[0.28, [-1.55, 0, 0.2]], [0.46, [-1.55, 0, 0.2]], [0.76, [-1.5, 0, 0]], [1, [-0.2, 0, 0]], [1.35, [-0.35, 0, 0]]],
  armL: [[0.3, [-0.85, 0, -0.35]], [PULL, [-0.85, 0, -0.35]], [0.62, [-0.6, 0, 0.55]], [1, [-0.5, 0, 0.2]]],
  foreL: [[0.3, [-1.6, 0, -0.35]], [PULL, [-1.6, 0, -0.35]], [0.62, [-1.5, 0, 0]], [1, [-0.9, 0, 0]]],
  torso: [[0.46, [0, 0, 0]], [0.76, [-0.08, -0.4, 0]], [1, [0.12, 0.25, 0]], [1.35, [0.2, 0.35, 0]], [2, [0, 0, 0]]],
};
const smooth = THREE.MathUtils.smoothstep;

/** Has a character throw, from however it stands. Its gun hangs down in front of it meanwhile. */
export function poseThrow(rig: Rig, gunMount: THREE.Object3D, t: number, pitch: number) {
  if (t >= GRENADE.rate) return;
  const taken = smooth(t, 0, secondsTo(0.28, PACE)) * (1 - smooth(t, secondsTo(BACK, PACE), GRENADE.rate));
  for (const [k, track] of Object.entries(BODY) as [Limb, Track<Triple>][]) {
    const [x, y, z] = flow(track, PACE, t), { rotation: r } = rig[k];
    if (k === 'torso') { r.x += x; r.y += y; continue; }
    r.set(...([[r.x, x - (k === 'armR' ? pitch * 0.5 : 0)], [r.y, y], [r.z, z]].map(([from, to]) => THREE.MathUtils.lerp(from, to, taken)) as Triple));
  }
  rig.head.rotation.y -= rig.torso.rotation.y; // which keeps looking ahead
  gunMount.rotation.x = THREE.MathUtils.lerp(gunMount.rotation.x, 1.25, taken);
  gunMount.position.z -= 0.17 * taken;
}
