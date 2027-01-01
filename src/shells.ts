import * as THREE from 'three';
import { madeOf, tube } from './lowpoly.ts';
import { surfaceMaterial } from './surfaces.ts';
import type { NavGrid } from './sim/nav.ts';

// Empty cartridges: they fly out to the right, bounce on the ground a few times and stay there for a while.

const MOST = 60, GRAVITY = 11, LASTS = 9;
interface Shell { p: THREE.Vector3; v: THREE.Vector3; turn: THREE.Euler; spin: number; t: number; big: number }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Shells {
  list: Shell[] = Array.from({ length: MOST }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Euler(), spin: 0, t: LASTS, big: 1 }));
  mesh: THREE.InstancedMesh;
  nav: NavGrid;
  #next = 0;

  constructor(scene: THREE.Scene, nav: NavGrid) {
    this.nav = nav;
    const shape = madeOf('metal', {}, () => tube(0.0065, 0.007, 0.03, '#ffffff', { seg: 7 }));
    this.mesh = new THREE.InstancedMesh(shape, surfaceMaterial({ detail: 4, held: true }), MOST);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MOST; i++) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, _c.set('#d8b24a')); }
    scene.add(this.mesh);
  }

  /** @param falls out of a chute below the gun, instead of being thrown to the right */
  throw(from: THREE.Vector3, camera: THREE.Camera, red: boolean, falls = false) {
    if (!this.mesh.parent) return; // not shown with very low graphics
    const i = this.#next, s = this.list[i];
    this.#next = (i + 1) % MOST;
    s.p.copy(from);
    if (falls) s.v.set(-0.3 - Math.random() * 0.6, -0.6 - Math.random() * 0.4, -0.5 - Math.random() * 0.5); else s.v.set(1.5 + Math.random() * 0.9, 1.7 + Math.random() * 0.8, 0.3 + Math.random() * 0.5);
    s.v.applyQuaternion(camera.quaternion);
    s.turn.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    s.spin = 14 + Math.random() * 18; s.t = 0; s.big = red ? 1.9 : 1;
    this.mesh.setColorAt(i, _c.set(red ? '#a02a20' : '#d8b24a'));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    this.list.forEach((s, i) => {
      if (s.t >= LASTS) return;
      s.t += dt;
      s.v.y -= GRAVITY * dt;
      s.p.addScaledVector(s.v, dt);
      s.turn.x += s.spin * dt; s.turn.z += s.spin * 0.6 * dt;
      const floor = this.nav.heightAt(s.p.x, s.p.z, s.p.y - 0.4) + 0.012;
      if (s.p.y < floor && s.v.y < 0) {
        s.p.y = floor;
        s.v.y *= -0.38; s.v.x *= 0.55; s.v.z *= 0.55; s.spin *= 0.5;
        if (s.v.y < 0.35) { s.v.set(0, 0, 0); s.spin = 0; s.turn.x = Math.PI / 2; s.turn.z = s.turn.y; }
      }
      this.mesh.setMatrixAt(i, _m.compose(s.p, _q.setFromEuler(s.turn), _s.setScalar(s.t < LASTS ? s.big : 0)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
