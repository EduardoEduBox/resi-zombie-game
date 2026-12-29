import * as THREE from 'three';
import { ball, box, madeOf, merge, sharedMaterial, tube } from './lowpoly.ts';
import type { Grenade } from './sim/grenades.ts';
import type { BlastKind } from './sim/weapons.ts';

let geo: THREE.BufferGeometry | undefined, roundGeo: THREE.BufferGeometry | undefined;
/** Also lies on the ground as a drop, larger. */
export const grenadeShape = () => (geo ??= madeOf('metal', { paint: ['#5f7040'] }, () => merge([
  ball(0.075, '#5f7040', { s: [1, 1.2, 1] }), tube(0.028, 0.034, 0.05, '#8b9098', { p: [0, 0.1, 0] }),
  box(0.022, 0.11, 0.016, '#a9b1bf', { p: [0.045, 0.07, 0], r: [0, 0, 0.35] }),
])));

const CASE = '#c9a13a', BAND = '#8b9098', NOSE = '#d8b23c', TIP = '#3a4049';
/** A round for the launcher, nose up: the same in the air, on the ground and, as an icon, on the HUD. */
export const roundShape = () => (roundGeo ??= madeOf('metal', { paint: [NOSE] }, () => merge([
  tube(0.042, 0.042, 0.012, CASE, { p: [0, -0.084, 0], seg: 10 }), tube(0.037, 0.037, 0.07, CASE, { p: [0, -0.043, 0], seg: 10 }),
  tube(0.034, 0.034, 0.008, TIP, { p: [0, -0.004, 0], seg: 10 }), tube(0.038, 0.038, 0.02, BAND, { p: [0, 0.01, 0], seg: 10 }),
  tube(0.034, 0.036, 0.022, NOSE, { p: [0, 0.031, 0], seg: 10 }), tube(0.026, 0.034, 0.02, NOSE, { p: [0, 0.052, 0], seg: 10 }), tube(0.013, 0.026, 0.017, NOSE, { p: [0, 0.0705, 0], seg: 10 }),
  tube(0.006, 0.013, 0.01, TIP, { p: [0, 0.084, 0], seg: 10 }),
])));
const SHAPE: Record<BlastKind, () => THREE.BufferGeometry> = { grenade: grenadeShape, launcher: roundShape };
const lampGeo = new THREE.SphereGeometry(0.035, 6, 5), lampMat = new THREE.MeshBasicMaterial({ color: '#ff3b24' });

const UP = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _size = new THREE.Vector3();
const PUFF = 0.02; // seconds between two puffs behind a round
const BIG = 1.8;   // how much larger than its shape a round flies, to be seen from behind

interface Shown { m: THREE.Mesh; /** How far it is drawn from where it is, how large it was there, and how much of both is left. */ off: THREE.Vector3; small: number; left: number; puff: number }

/** Draws the grenades in a list, and the rounds from launchers. */
export class GrenadeView {
  scene: THREE.Scene;
  trail: (at: THREE.Vector3) => void;
  shown = new Map<number, Shown>();
  starts = new Map<number, { from: THREE.Vector3; small: number }>();

  /** @param trail leaves some smoke behind a round */
  constructor(scene: THREE.Scene, trail: (at: THREE.Vector3) => void) { this.scene = scene; this.trail = trail; }

  /** Everything flies from the eye, or it would miss the crosshair, but is seen to leave the gun here, as small as that is in first person. */
  leaves(id: number, from: THREE.Vector3, small = 0.35) { this.starts.set(id, { from: from.clone(), small }); }
  /** And this one the hand, out of which it takes the place of the grenade in there. */
  thrown(id: number, held: THREE.Object3D) { this.leaves(id, held.getWorldPosition(_dir), held.getWorldScale(_size).x); }

  sync(list: Grenade[], dt: number) {
    const gone = new Set(this.shown.keys());
    for (const g of list) {
      gone.delete(g.id);
      let s = this.shown.get(g.id);
      if (!s) {
        const m = new THREE.Mesh(SHAPE[g.kind](), sharedMaterial), start = this.starts.get(g.id);
        m.castShadow = true;
        if (g.kind === 'grenade') {
          const lamp = new THREE.Mesh(lampGeo, lampMat);
          lamp.position.y = 0.14;
          m.add(lamp);
        }
        this.scene.add(m);
        this.shown.set(g.id, s = { m, off: new THREE.Vector3(), small: start?.small ?? 1, left: start ? 1 : 0, puff: 0 });
        if (start) s.off.subVectors(start.from, g.pos);
      } else s.left *= Math.exp(-dt * 14);
      const { m } = s;
      m.position.copy(g.pos).addScaledVector(s.off, s.left);
      m.scale.setScalar(THREE.MathUtils.lerp(g.kind === 'launcher' ? BIG : 1, s.small, s.left));
      if (g.kind === 'launcher') {
        m.quaternion.setFromUnitVectors(UP, _dir.copy(g.v).normalize()); // nose first
        if ((s.puff -= dt) <= 0) { s.puff = PUFF; this.trail(m.position); }
        continue;
      }
      const turn = g.v.length() * dt * 1.2;
      m.rotation.x += turn * 1.7; m.rotation.z += turn;
      m.children[0].visible = Math.sin(g.t * (8 + g.t * 9)) > 0; // blinks faster and faster
    }
    for (const id of gone) { this.shown.get(id)?.m.removeFromParent(); this.shown.delete(id); }
    for (const id of this.starts.keys()) if (!this.shown.has(id)) this.starts.delete(id); // over before it was drawn
  }

  clear() { this.sync([], 0); }
}
