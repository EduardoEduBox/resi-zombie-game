import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { DOORWAYS, SITES, floorOf } from './sim/building.ts';
import { BROKEN, SHUT } from './sim/doors.ts';
import { DOOR, HALL, NEAR, buildingOf, doorAt, numberOf, sideOf, storeyOf } from './sim/flats.ts';
import { clamp, seeded } from './sim/util.ts';

// The front doors of the flats as they are seen. Those that stay locked have a grille in front of them and are part of the hall.
// The leaves of the others move, so they are drawn on their own, all of a kind at once: they swing into the flat, shake
// when something beats at them, and fall flat on its floor when they give way.

const LEAVES = ['#e4ddcc', '#6d3627', '#5a1f1b', '#8d918f', '#a77f27', '#ded6c2', '#4f3a2c', '#7f8f7a', '#59697a', '#b08a5e'], FRAMES = ['#ebe8df', '#4a1c19', '#3a2724', '#8f6c22', '#e2ddd2'], GRILLES = ['#efece4', '#d8c078', '#3a3d40', '#7c6a58'];
const PLATE = '#22262a', DIGIT = '#e9e4d2', LOCK = '#d8d3c4', STRIP = '#c9d3d6', KNOB = '#6d6f70', WHITE = '#ffffff';
/** What these colours stand for. */
export const DOOR_MADE = { wood: [...LEAVES, ...FRAMES, WHITE], metal: [...GRILLES, LOCK, KNOB], paint: [PLATE, DIGIT], glass: [STRIP] };

export interface DoorLook { leaf: string; frame: string; grille: string; /** With a strip of glass instead of panels. */ glass: boolean }
/** Always the same for the same door. */
export function lookOf(door: number): DoorLook {
  const random = seeded(door * 53 + 19), pick = (list: string[]) => list[Math.floor(random() * list.length)];
  return { leaf: pick(LEAVES), frame: pick(FRAMES), grille: pick(GRILLES), glass: random() < 0.35 };
}

const W = DOOR.half, H = DOOR.height, RIM = 0.06; // half a door, its height, and the width of its frame
/** The frame of a door, from `d0` to `d1` out of the wall. @param a its middle */
export function doorFrame(out: Faces, m: Space, a: number, y: number, color: string, d0 = 0, back = false) {
  for (const [l, r] of [[a - W, a - W + RIM], [a + W - RIM, a + W]]) out.box(m, l, r, y, y + H, d0, 0.05, color, back);
  out.box(m, a - W, a + W, y + H - RIM, y + H, d0, 0.05, color, back);
}
/** The floor under a door that opens, right through the wall. */
export function doorSill(out: Faces, m: Space, a: number, y: number, color: string) { out.box(m, a - W, a + W, y - 0.02, y + 0.006, -0.13, 0.02, color); }
/** One that never opens, with the barred gate most people here have in front of it. */
export function lockedDoor(out: Faces, m: Space, a: number, y: number, { leaf, frame, grille, glass }: DoorLook) {
  const w = W - RIM, h = H - RIM;
  out.plate(m, a - w, a + w, y, y + h, 0.012, leaf);
  if (glass) out.plate(m, a + 0.14, a + 0.24, y + 0.75, y + 1.65, 0.016, STRIP);
  else for (const [b, c] of [[0.14, 0.86], [1.02, 1.88]]) for (const s of [-1, 1]) out.box(m, a + s * 0.24 - 0.17, a + s * 0.24 + 0.17, y + b, y + c, 0.012, 0.024, leaf);
  doorFrame(out, m, a, y, frame);
  const n = 8, l = a - W + 0.03, r = a + W - 0.03;
  for (let i = 0; i <= n; i++) { const x = l + ((r - l) * i) / n, t = i % n ? 0.008 : 0.016; out.box(m, x - t, x + t, y + 0.03, y + H - 0.03, 0.07, 0.085, grille); }
  for (const b of [0.03, 0.62, 1.2, 1.76, H - 0.05]) out.box(m, l, r, y + b, y + b + 0.022, 0.066, 0.09, grille);
  out.box(m, r - 0.13, r - 0.01, y + 0.93, y + 1.05, 0.06, 0.105, LOCK);
}
/** Which strokes a digit has: top, upper right, lower right, bottom, lower left, upper left, middle. */
const STROKES = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
/** The number of the flat over its door. */
export function doorPlate(out: Faces, m: Space, a: number, y: number, door: number) {
  const w = 0.055, h = 0.055, t = 0.009, mid = y + H + 0.17;
  out.plate(m, a - 0.17, a + 0.17, mid - 0.09, mid + 0.09, 0.008, PLATE);
  [...`${numberOf(door)}`].forEach((c, i) => {
    const x = a + (i - 1) * 0.095, l = x - w / 2, r = x + w / 2, on = STROKES[+c], bar = (k: number, p: number, q: number, e: number, f: number) => { if (on[k] === '1') out.plate(m, p, q, mid + e, mid + f, 0.011, DIGIT); };
    bar(0, l, r, h, h + t); bar(1, r - t, r, 0, h); bar(2, r - t, r, -h, 0); bar(3, l, r, -h - t, -h); bar(4, l, l + t, -h, 0); bar(5, l, l + t, 0, h); bar(6, l, r, -t / 2, t / 2);
  });
}

/** The leaf of a door that opens: its hinge is at the left end for whoever looks at it from the hall. All but the colour is the same for all. */
function leafShape(glass: boolean) {
  return madeOf('wood', DOOR_MADE, () => {
    const out = new Faces(), m: Space = (a, y, d) => [a, y, d], back: Space = (a, y, d) => [-a, y, -d], w = W - RIM - 0.006, h = H - RIM - 0.006;
    out.box(m, -w, w, 0.01, h, -0.02, 0.02, WHITE, true);
    for (const [side, s] of [[m, 1], [back, -1]] as const) {
      if (glass) out.plate(side, s * 0.19 - 0.05, s * 0.19 + 0.05, 0.75, 1.65, 0.022, STRIP);
      else for (const [b, c] of [[0.14, 0.86], [1.02, 1.88]]) for (const t of [-1, 1]) out.box(side, t * 0.24 - 0.17, t * 0.24 + 0.17, b, c, 0.02, 0.032, WHITE);
      out.box(side, s * (w - 0.08) - 0.055, s * (w - 0.08) + 0.055, 0.99, 1.015, 0.05, 0.07, KNOB); out.box(side, s * (w - 0.05) - 0.02, s * (w - 0.05) + 0.02, 0.93, 1.07, 0.02, 0.03, KNOB);
    }
    return out.geometry();
  });
}

const WIDE_OPEN = 1.68, _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _c = new THREE.Color(), MOST = 80;
interface Leaf { door: number; at: THREE.Matrix4; look: DoorLook; /** From 0 to 1: open, and lying on the floor. */ open: number; fallen: number; speed: number; /** What is left of the last blow, and what all of them did to it. */ shake: number; harm: number; lean: number }

export class DoorLeaves {
  group = new THREE.Group();
  #leaves = new Map<number, Leaf>();
  #meshes: THREE.InstancedMesh[];
  /** Where on the pattern of the wood each is. It turns with the door. */
  #spots: THREE.InstancedBufferAttribute[];
  /** The buildings whose doors are drawn now. */
  #shown = '';
  #time = 0;

  /** @param material one made for things that move */
  constructor(material: THREE.Material) {
    this.#spots = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1));
    this.#meshes = [false, true].map((glass) => {
      const mesh = new THREE.InstancedMesh(leafShape(glass), material, MOST);
      mesh.geometry.setAttribute('spot', this.#spots[+glass]);
      mesh.setColorAt(0, _c.set(WHITE)); // so that there is room for the colours before the shader is built
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      return mesh;
    });
    this.group.add(...this.#meshes);
    for (const door of DOORWAYS) {
      const s = sideOf(door), site = SITES[buildingOf(door)], [x, y, z] = site.toWorld(s * (HALL + NEAR) / 2, floorOf(storeyOf(door)), doorAt(door));
      this.#leaves.set(door, { door, at: new THREE.Matrix4().makeRotationY(site.turn - (s * Math.PI) / 2).setPosition(x, y, z), look: lookOf(door), open: 0, fallen: 0, speed: 0, shake: 0, harm: 0, lean: seeded(door)() - 0.5 });
    }
  }

  /** A blow of the horde. @param harm what is gone of the door, from 0 to 1 */
  bang(door: number, harm: number) { const l = this.#leaves.get(door); if (l) { l.shake = 1; l.harm = harm; } }

  /** @param states what each door is  @param near which buildings are close enough */
  update(dt: number, states: ArrayLike<number>, near: number[]) {
    const shown = near.join(), all = shown !== this.#shown, jump = (l: Leaf) => all && !this.#shown.split(',').includes(`${buildingOf(l.door)}`);
    let moved = all;
    this.#time += dt;
    const list = [...this.#leaves.values()].filter((l) => near.includes(buildingOf(l.door)));
    for (const l of list) {
      const state = states[l.door], open = state === SHUT || state === BROKEN ? 0 : 1, was = l.open + l.fallen * 2 + l.shake * 4;
      if (state === SHUT && l.fallen) l.fallen = l.speed = l.harm = 0; // a new game
      if (state !== BROKEN && !l.shake && l.open === open) continue;
      if (jump(l)) { l.open = open; l.fallen = state === BROKEN ? 1 : 0; l.shake = 0; } // nobody saw it move
      else {
        l.open = Math.abs(open - l.open) < 0.004 ? open : l.open + (open - l.open) * (1 - Math.exp(-dt * 9));
        if (state === BROKEN && l.fallen < 1) { l.speed += dt * (1.2 + 9 * l.fallen); l.fallen = Math.min(1, l.fallen + (l.speed + 0.6) * dt); }
        l.shake = l.shake < 0.01 ? 0 : l.shake * Math.exp(-dt * 7);
      }
      moved ||= was !== l.open + l.fallen * 2 + l.shake * 4;
    }
    if (!moved) return;
    this.#shown = shown;
    const counts = [0, 0], w = W - RIM;
    for (const l of list) {
      const mesh = this.#meshes[+l.look.glass], i = counts[+l.look.glass];
      if (i >= MOST) continue;
      counts[+l.look.glass]++;
      const jolt = l.shake * Math.sin(this.#time * 55 + l.door), swing = l.open * WIDE_OPEN + (l.fallen || l.open ? 0 : l.harm * 0.05 + Math.abs(jolt) * 0.05);
      _m.copy(l.at);
      if (l.fallen) { const f = l.fallen; _m.multiply(_n.makeTranslation(0, 0.03 * f, -0.12 * f)).multiply(_n.makeRotationY(l.lean * 0.5 * f)).multiply(_n.makeRotationX(-1.55 * f)); }
      else _m.multiply(_n.makeTranslation(-w, 0, 0)).multiply(_n.makeRotationY(swing)).multiply(_n.makeRotationZ(l.open ? 0 : l.harm * 0.012 * Math.sign(l.lean))).multiply(_n.makeTranslation(w, 0, 0));
      mesh.setMatrixAt(i, _m);
      this.#spots[+l.look.glass].setX(i, (l.door * 0.618) % 1);
      mesh.setColorAt(i, _c.set(l.look.leaf).multiplyScalar(1 - 0.35 * clamp(l.fallen || l.harm, 0, 1)));
    }
    this.#meshes.forEach((m, k) => { m.count = counts[k]; m.instanceMatrix.needsUpdate = this.#spots[k].needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }
}
