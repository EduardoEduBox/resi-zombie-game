import * as THREE from 'three';
import { madeOf, merge, pipe, sharedMaterial, tube } from './lowpoly.ts';
import type { Air } from './air.ts';
import type { Collision } from './sim/collision.ts';
import type { Teammate } from './teammate.ts';

// The flashlights of the other players in a room. One's own is in main.ts, at the eye. Every real light costs time in every
// pixel, so only those of the nearest teammates light anything; of the others one sees the lamp and, in the dark, its beam.

export const TORCH = { color: '#ffe2b0', far: 46, angle: 0.47, soft: 0.65, decay: 0.25 };
/** Real lights in very low and low, medium, and high graphics. */
const LIGHTS = [1, 2, 3];
const BEAM = 6.5; // metres that the beam can be seen in the air

const lit = new THREE.MeshBasicMaterial();
/** The glass of a lamp: brighter than white where the picture has bloom. */
export const setLens = (plain: boolean) => { lit.color.set(TORCH.color); if (!plain) lit.color.multiplyScalar(7); };
setLens(false);

let caseGeo: THREE.BufferGeometry | undefined;
const lensGeo = new THREE.CircleGeometry(0.026, 10);
/** A lamp to wear on the chest, shining along +Z. It is only there while it is on. */
export function makeLamp() {
  const X90: [number, number, number] = [Math.PI / 2, 0, 0];
  caseGeo ??= madeOf('metal', {}, () => merge([tube(0.022, 0.022, 0.07, '#1e2126', { r: X90, seg: 8 }), pipe(0.034, 0.026, 0.03, '#3b4048', { p: [0, 0, 0.045], r: X90, seg: 10 })]));
  const lamp = new THREE.Mesh(caseGeo, sharedMaterial), lens = new THREE.Mesh(lensGeo, lit);
  lens.position.z = 0.052;
  lamp.add(lens);
  lamp.visible = false;
  return lamp;
}

/** The way somebody looks. */
const aheadOf = ({ yaw, pitch }: { yaw: number; pitch: number }, out: THREE.Vector3) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

type Bearer = Pick<Teammate, 'torch' | 'lamp' | 'yaw' | 'pitch'>;
interface Slot { light: THREE.SpotLight; at: Bearer | null; strength: number }
/** Where a lamp is, where it points, and how far away the next wall is. */
interface Ray { mate: Bearer; at: THREE.Vector3; dir: THREE.Vector3; reach: number }

export class Torches {
  slots: Slot[];
  #map: Pick<Collision, 'raycast'>;
  #air?: Pick<Air, 'shine'>;

  constructor(scene: THREE.Scene, map: Pick<Collision, 'raycast'>, air?: Pick<Air, 'shine'>) {
    this.#map = map;
    this.#air = air;
    this.slots = Array.from({ length: LIGHTS.at(-1)! }, () => {
      const light = new THREE.SpotLight(TORCH.color, 0, TORCH.far, TORCH.angle, TORCH.soft, TORCH.decay);
      scene.add(light, light.target);
      return { light, at: null, strength: 0 };
    });
  }

  /** From 0 to 2. The number of lights only changes here, as every shader is built again for it. */
  set quality(level: number) { this.slots.forEach((s, i) => { s.light.visible = i < LIGHTS[level]; s.at = null; s.strength = 0; }); }

  /** @param power how strong a flashlight is now @param dark how dark it is outside, from 0 to 1 */
  update(dt: number, mates: Iterable<Bearer>, eye: THREE.Vector3, power: number, dark: number) {
    const rays = [...mates].filter((m) => m.torch).map((mate): Ray => {
      const at = mate.lamp.getWorldPosition(new THREE.Vector3()), dir = aheadOf(mate, new THREE.Vector3());
      return { mate, at, dir, reach: this.#map.raycast(at, dir, TORCH.far)?.distance ?? TORCH.far };
    }).sort((a, b) => a.at.distanceToSquared(eye) - b.at.distanceToSquared(eye));

    const slots = this.slots.filter((s) => s.light.visible), wanted = rays.slice(0, slots.length);
    const free = wanted.filter((r) => !slots.some((s) => s.at === r.mate));
    for (const slot of slots) {
      const { light } = slot;
      if (!rays.some((r) => r.mate === slot.at)) { slot.at = null; slot.strength = 0; } // switched off or gone
      const stays = wanted.some((r) => r.mate === slot.at);
      slot.strength = THREE.MathUtils.clamp(slot.strength + (stays ? dt : -dt) * 5, 0, 1); // it goes out before it moves on to somebody nearer
      if (!stays && slot.strength <= 0) { slot.at = free.shift()?.mate ?? null; if (slot.at) slot.strength = Math.min(1, dt * 5); }
      const ray = rays.find((r) => r.mate === slot.at);
      light.intensity = ray ? power * slot.strength : 0;
      if (!ray) continue;
      light.position.copy(ray.at).addScaledVector(ray.dir, 0.1);
      light.target.position.copy(ray.at).addScaledVector(ray.dir, 10);
      light.distance = Math.min(TORCH.far, ray.reach * 1.5 + 1); // without a shadow it would light the rooms behind the wall
    }
    this.#air?.shine(rays.map(({ at, dir, reach }) => ({ at, dir, long: Math.min(BEAM, reach) })), dark * Math.min(1, power));
  }
}
