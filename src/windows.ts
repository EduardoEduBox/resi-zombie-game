import * as THREE from 'three';
import { litShut, panesOf } from './facade.ts';
import { SHINING } from './entrance.ts';
import { GATE, SITES } from './sim/building.ts';
import { look } from './surfaces.ts';
import type { Triple } from './sim/util.ts';

// The light in the windows, as it is seen from outside: one bright pane in front of each dark one, all in one mesh.
// They shine but light nothing, because every real light costs time in every pixel.

/** Four corners, counted against the clock from the lower left as seen from outside. */
export type Pane = [Triple, Triple, Triple, Triple];

const HUES = ['#ff9d42', '#ffbe72', '#ff8f36', '#ffd29a', '#ffac55', '#ffa04a', '#c4d4ff'].map((c) => new THREE.Color(c)); // bulbs of all kinds, and few cold ones
const mix = (n: number) => { const h = Math.imul(n + 7919, 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

function shapeOf(panes: { pane: Pane; room: number }[]) {
  const pos: number[] = [], col: number[] = [];
  for (const { pane, room } of panes) {
    const hue = HUES[Math.floor(mix(room) * HUES.length)], strong = 0.45 + mix(room + 5000) * 0.75;
    for (const i of [0, 1, 2, 0, 2, 3]) { const k = strong * (i < 2 ? 0.5 : 1); pos.push(...pane[i]); col.push(hue.r * k, hue.g * k, hue.b * k); } // darker below, away from the lamp
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export class Windows {
  #glow = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  /** @param shut what closes the openings of each building: its light goes where that goes */
  constructor(scene: THREE.Scene, shut: THREE.Object3D[]) {
    let room = 0;
    const all = SITES.flatMap(({ toWorld }) => panesOf().flatMap((window) => { room++; return window.map((p) => ({ pane: p.map((c) => toWorld(...c)) as Pane, room })); }));
    for (const p of SHINING) { // these are at their height in the world already
      room++;
      all.push({ pane: p.map(([u, y, v]) => { const [x, , z] = GATE.site.toWorld(u, 0, v); return [x, y, z]; }) as Pane, room });
    }
    scene.add(new THREE.Mesh(shapeOf(all), this.#glow));
    shut.forEach((m, k) => m.add(new THREE.Mesh(shapeOf(litShut().map((pane, i) => ({ pane, room: 9000 + k * 7 + i }))), this.#glow)));
    this.update(0);
  }

  /** @param on how much light there is in them, from 0 to 1 */
  update(on: number) {
    this.#glow.visible = on > 0.01 && !look.plain;
    this.#glow.color.setScalar(on * 0.95);
  }
}
