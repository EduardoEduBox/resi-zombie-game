import * as THREE from 'three';
import { litShut, panesOf } from './facade.ts';
import { SHINING } from './entrance.ts';
import { Cuts } from './lowpoly.ts';
import { GATE, SITES } from './sim/building.ts';
import { doorOf, enterable } from './sim/flats.ts';
import { look } from './surfaces.ts';
import type { Triple } from './sim/util.ts';

// The light in the windows, as it is seen from outside: bright panes in front of some of the rooms, all in one mesh.
// They shine but light nothing, because every real light costs time in every pixel.

/** Four corners, counted against the clock from the lower left as seen from outside. */
export type Pane = [Triple, Triple, Triple, Triple];

const HUES = ['#ff9d42', '#ffbe72', '#ff8f36', '#ffd29a', '#ffac55', '#ffa04a', '#ffb868', '#ffc888', '#ff9a48', '#e6e4e0'].map((c) => new THREE.Color(c)); // bulbs of all kinds, and few cold ones
const TV = new THREE.Color('#8fa8e0');
/** Always the same number from 0 to 1 for a room, and another one for each `use`. */
const mix = (room: number, use: number) => { let h = Math.imul(room * 31 + use * 1013 + 7919, 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 13), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** Someone is at home in fewer than half of the rooms: a wall with light in every window looks like a toy. */
const AT_HOME = 0.36;
/** Did someone leave the light on in this flat? Only asked for those one can enter, which are lit inside as well. */
export const litFlat = (door: number) => mix(door, 9) < 0.55;
interface Room { panes: Pane[]; /** Lit in any case: a hall, or a street lamp. */ always?: boolean; /** The door of the flat, if one can enter it. */ door?: number; /** The building whose hall it is. */ hall?: number }
/** Halls are parts of the shape like flats, with numbers of their own. */
const hallPart = (building: number) => -1 - building;

function shapeOf(rooms: Room[]) {
  const parts = new Map<number, [number, number]>();
  const pos: number[] = [], col: number[] = [];
  const quad = ([a, b, c, d]: Pane, hue: THREE.Color, low: number, high: number) => {
    for (const [p, k] of [[a, low], [b, low], [c, high], [a, low], [c, high], [d, high]] as const) { pos.push(...p); col.push(hue.r * k, hue.g * k, hue.b * k); }
  };
  const across = (a: Triple, b: Triple, t: number): Triple => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  rooms.forEach(({ panes, always, door, hall }, room) => {
    const kind = mix(room, 1);
    if (door !== undefined ? !litFlat(door) : !always && mix(room, 0) > AT_HOME) return;
    const from = pos.length / 3;
    const tv = !always && kind < 0.05, veiled = !always && kind > 0.55; // a television in the dark, or curtains that are drawn
    const hue = tv ? TV : HUES[Math.floor(mix(room, 2) * HUES.length)], strong = (0.45 + mix(room, 3) * 0.75) * (tv ? 0.3 : veiled ? 0.35 : 1);
    // Curtains hang to one side or to both, and hide more or less. Light comes from above.
    const left = always ? 0 : mix(room, 4) * 0.55, right = always ? 1 : 1 - mix(room, 5) * 0.55, n = panes.length;
    panes.forEach(([a, b, c, d], k) => {
      const cuts = [0, left * n - k, right * n - k, 1].map((t) => Math.min(1, Math.max(0, t)));
      for (let j = 0; j < 3; j++) {
        const [s, t] = [cuts[j], cuts[j + 1]], shade = strong * (j === 1 || veiled ? 1 : 0.28);
        if (t - s > 0.01) quad([across(a, b, s), across(a, b, t), across(d, c, t), across(d, c, s)], hue, shade * 0.45, shade);
      }
    });
    const part = hall !== undefined ? hallPart(hall) : door;
    if (part !== undefined) { const first = parts.get(part)?.[0] ?? from; parts.set(part, [first, pos.length / 3 - first]); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new Cuts(g, parts);
}

export class Windows {
  #glow = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(0.95), vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  #all: Cuts;

  constructor(scene: THREE.Scene) {
    const windows = panesOf().sort((a, b) => a.flat - b.flat); // flat by flat, so that each can be left out
    const rooms: Room[] = SITES.flatMap(({ toWorld }, k) => windows.map(({ flat, panes }) => ({ door: enterable(doorOf(k, flat)) ? doorOf(k, flat) : undefined, panes: panes.map((p) => p.map((c) => toWorld(...c)) as Pane) })));
    for (const p of SHINING) { // these are at their height in the world already
      const flat = p.every(([, y]) => y === p[0][1]); // seen from below: a street lamp
      rooms.push({ always: flat, panes: [p.map(([u, y, v]) => { const [x, , z] = GATE.site.toWorld(u, 0, v); return [x, y, z]; }) as Pane] });
    }
    SITES.forEach(({ toWorld }, k) => rooms.push(...litShut().map((pane): Room => ({ hall: k, always: true, panes: [pane.map((c) => toWorld(...c)) as Pane] }))));
    this.#all = shapeOf(rooms);
    scene.add(new THREE.Mesh(this.#all.shape, this.#glow));
    this.update(0);
  }

  /** Leaves out the light in the windows of a flat, while one can see into it. */
  open(door: number, gone: boolean) { this.#all.out(door, gone); }
  /** The same for the gate and the windows of a hall. */
  openHall(building: number, gone: boolean) { this.#all.out(hallPart(building), gone); }

  /** @param on how much light there is in them, from 0 to 1 */
  update(on: number) {
    this.#glow.visible = on > 0.01 && !look.plain;
    this.#glow.opacity = on; // at dusk one still sees the rooms behind it
  }
}
