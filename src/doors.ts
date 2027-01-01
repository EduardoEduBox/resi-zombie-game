import * as THREE from 'three';
import { Faces, madeOf, type Space } from './lowpoly.ts';
import { festive } from './belongings.ts';
import { DOORWAYS, PLAN, SITES, floorOf, placeOf } from './sim/building.ts';
import { BROKEN, SHUT } from './sim/doors.ts';
import { DOOR, HALL, INNER, INNERS, INNER_TOP, NEAR, buildingOf, doorAt, homeOf, innerDoor, isFront, isInner, numberOf, sideOf, storeyOf } from './sim/flats.ts';
import { clamp, seeded } from './sim/util.ts';

// The doors of the flats as they are seen. The leaves move, so they are drawn on their own, all of a kind at once: those of the front
// doors swing into the flat, shake when something beats at them, and fall flat on its floor when they give way. Inside, those of the
// bedrooms swing into the room and that of the bathroom into the corridor. Front doors that are locked in this game have a grille.

const LEAVES = ['#e4ddcc', '#6d3627', '#5a1f1b', '#8d918f', '#a77f27', '#ded6c2', '#4f3a2c', '#7f8f7a', '#59697a', '#b08a5e'], FRAMES = ['#ebe8df', '#4a1c19', '#3a2724', '#8f6c22', '#e2ddd2'], GRILLES = ['#efece4', '#d8c078', '#3a3d40', '#7c6a58'];
const PLATE = '#22262a', DIGIT = '#e9e4d2', LOCK = '#d8d3c4', STRIP = '#c9d3d6', KNOB = '#6d6f70', WHITE = '#ffffff';
const INSIDE = ['#e2dcc9', '#ecebe5', '#cdbb98', '#a98a62', '#7d5b3f'];
/** What these colours stand for. */
export const DOOR_MADE = { wood: [...LEAVES, ...FRAMES, ...INSIDE, WHITE], metal: [...GRILLES, LOCK, KNOB], paint: [PLATE, DIGIT], glass: [STRIP] };

export interface DoorLook { leaf: string; frame: string; grille: string; /** With a strip of glass instead of panels. */ glass: boolean }
/** Always the same for the same door. Inside a flat all are alike. */
export function lookOf(door: number): DoorLook {
  if (isInner(door)) { const leaf = INSIDE[Math.floor(seeded(homeOf(door) * 89 + 3)() * INSIDE.length)]; return { leaf, frame: leaf, grille: leaf, glass: false }; }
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
/** The barred gate that most people here have in front of their door, in front of its leaf. */
const grilleShape = () => madeOf('metal', DOOR_MADE, () => {
  const out = new Faces(), from = (HALL + NEAR) / 2 - PLAN.half, m: Space = (a, y, d) => [a, y, d + from], n = 8, l = -W + 0.03, r = W - 0.03; // the leaf is in the middle of the wall, and this before it
  for (let i = 0; i <= n; i++) { const x = l + ((r - l) * i) / n, t = i % n ? 0.008 : 0.016; out.box(m, x - t, x + t, 0.03, H - 0.03, 0.07, 0.085, WHITE, true); }
  for (const b of [0.03, 0.62, 1.2, 1.76, H - 0.05]) out.box(m, l, r, b, b + 0.022, 0.066, 0.09, WHITE, true);
  out.box(m, r - 0.13, r - 0.01, 0.93, 1.05, 0.06, 0.105, LOCK, true);
  return out.geometry();
});
/** Which strokes a digit has: top, upper right, lower right, bottom, lower left, upper left, middle. */
const STROKES = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
/** The number of the flat over its door. */
export function doorPlate(out: Faces, m: Space, a: number, y: number, door: number) {
  const w = 0.055, h = 0.055, t = 0.009, mid = y + H + 0.17;
  out.plate(m, a - 0.17, a + 0.17, mid - 0.09, mid + 0.09, 0.008, PLATE);
  [...numberOf(door)].forEach((c, i) => {
    const x = a + (i - 1) * 0.095, l = x - w / 2, r = x + w / 2, on = STROKES[+c], bar = (k: number, p: number, q: number, e: number, f: number) => { if (on[k] === '1') out.plate(m, p, q, mid + e, mid + f, 0.011, DIGIT); };
    bar(0, l, r, h, h + t); bar(1, r - t, r, 0, h); bar(2, r - t, r, -h, 0); bar(3, l, r, -h - t, -h); bar(4, l, l + t, -h, 0); bar(5, l, l + t, 0, h); bar(6, l, r, -t / 2, t / 2);
  });
}

/** The leaf of a door: its hinge is at the left end for whoever looks at it from the hall. All but the colour is the same for all. */
function leafShape(glass: boolean, w = W - RIM - 0.006, h = H - RIM - 0.006) {
  return madeOf('wood', DOOR_MADE, () => {
    const out = new Faces(), m: Space = (a, y, d) => [a, y, d], back: Space = (a, y, d) => [-a, y, -d];
    out.box(m, -w, w, 0.01, h, -0.02, 0.02, WHITE, true);
    for (const [side, s] of [[m, 1], [back, -1]] as const) {
      if (glass) out.plate(side, s * 0.19 - 0.05, s * 0.19 + 0.05, 0.75, 1.65, 0.022, STRIP);
      else for (const [b, c] of [[0.14, 0.86], [1.02, 1.88]]) for (const t of [-1, 1]) out.box(side, t * 0.24 - 0.17, t * 0.24 + 0.17, b, c, 0.02, 0.032, WHITE);
      out.box(side, s * (w - 0.08) - 0.055, s * (w - 0.08) + 0.055, 0.99, 1.015, 0.05, 0.07, KNOB); out.box(side, s * (w - 0.05) - 0.02, s * (w - 0.05) + 0.02, 0.93, 1.07, 0.02, 0.03, KNOB);
    }
    return out.geometry();
  });
}
/** What still hangs on some of the front doors, on the side of the hall. */
const festiveShape = (stocking: boolean) => { const out = new Faces(); festive(out, (a, y, d) => [a, y, d - 0.065], stocking); return out.geometry(); };

/** From the edge of an opening inside a flat to the edge of its leaf. */
const JAMB = 0.046, LEAF = DOOR.half - JAMB;
/** Where the hinge of each of them is, which way from it the leaf goes, and which way it swings, in the flat in front on the right: open it lies along a wall. */
const HINGES = INNERS.map(({ a, v, across }, n) => (across ? { at: [a - LEAF, v], along: [1, 0], opens: [0, -1] } : { at: [a, v + (n ? -LEAF : LEAF)], along: [0, n ? 1 : -1], opens: [1, 0] }));
/** What the leaf of a door inside a flat covers when it stands open: nothing hangs there. */
export const openLeaves = (front: boolean) => HINGES.map(({ at, along, opens }) => {
  const far = [at[0] + opens[0] * 2 * LEAF + along[0] * 0.05, at[1] + opens[1] * 2 * LEAF + along[1] * 0.05], t = front ? 1 : -1, v = [t * at[1], t * far[1]];
  return { a0: Math.min(at[0], far[0]) - 0.16, a1: Math.max(at[0], far[0]) + 0.16, v0: Math.min(...v) - 0.16, v1: Math.max(...v) + 0.16 };
});

const WIDE_OPEN = 1.68, _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _c = new THREE.Color(), MOST = 96;
/** What is drawn all at once: leaves of wood, those with glass, those inside the flats, grilles, stockings and wreaths. */
const PLAIN = 0, GLASS = 1, INDOOR = 2, GRILLE = 3, STOCKING = 4, WREATH = 5;
interface Leaf {
  door: number; at: THREE.Matrix4; look: DoorLook; kind: number; /** Half its width, and how far it swings; less than 0 is towards whoever it faces. */ w: number; swing: number; hung?: number;
  /** From 0 to 1: open, and lying on the floor. */ open: number; fallen: number; speed: number; /** What is left of the last blow, and what all of them did to it. */ shake: number; harm: number; lean: number;
}

export class DoorLeaves {
  group = new THREE.Group();
  #leaves = new Map<number, Leaf>();
  #meshes: THREE.InstancedMesh[];
  /** Where on the pattern of the wood each is. It turns with the door. */
  #spots: THREE.InstancedBufferAttribute[];
  /** The doors that are drawn now, and which of them are locked. */
  #shown = new Set<number>();
  #barred = '';
  #time = 0;

  /** @param material one made for things that move */
  constructor(material: THREE.Material) {
    const shapes = [leafShape(false), leafShape(true), leafShape(false, LEAF, INNER_TOP - 0.05), grilleShape(), festiveShape(true), festiveShape(false)];
    this.#spots = shapes.map(() => new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1));
    this.#meshes = shapes.map((shape, k) => {
      const mesh = new THREE.InstancedMesh(shape, material, MOST);
      mesh.geometry.setAttribute('spot', this.#spots[k]);
      mesh.setColorAt(0, _c.set(WHITE)); // so that there is room for the colours before the shader is built
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      return mesh;
    });
    this.group.add(...this.#meshes);
    for (const door of DOORWAYS) {
      const s = sideOf(door), site = SITES[buildingOf(door)], y = floorOf(storeyOf(door)), look = lookOf(door), lot = seeded(door * 71 + 3)(), still = { open: 0, fallen: 0, speed: 0, shake: 0, harm: 0 };
      this.#leaves.set(door, {
        door, at: new THREE.Matrix4().makeRotationY(site.turn - (s * Math.PI) / 2).setPosition(...site.toWorld(s * (HALL + NEAR) / 2, y, doorAt(door))), look, kind: look.glass ? GLASS : PLAIN, w: W - RIM, swing: WIDE_OPEN,
        hung: lot < 0.06 ? STOCKING : lot < 0.12 ? WREATH : undefined, lean: seeded(door)() - 0.5, ...still,
      });
      for (let n = 0; n < INNER; n++) {
        const id = innerDoor(door, n), { u, v } = placeOf(id), { along, opens } = HINGES[n], t = isFront(door) ? 1 : -1, [du, dv] = [s * along[0], t * along[1]], turn = Math.atan2(-dv, du);
        const away = -(s * opens[0] * Math.sin(turn) + t * opens[1] * Math.cos(turn)); // 1 if it swings away from the side it faces
        this.#leaves.set(id, { door: id, at: new THREE.Matrix4().makeRotationY(site.turn + turn).setPosition(...site.toWorld(u, y, v)), look: lookOf(id), kind: INDOOR, w: LEAF, swing: (Math.sign(away) * Math.PI) / 2, lean: seeded(id)() - 0.5, ...still });
      }
    }
  }

  /** A blow of the horde. @param harm what is gone of the door, from 0 to 1 */
  bang(door: number, harm: number) { const l = this.#leaves.get(door); if (l) { l.shake = 1; l.harm = harm; } }

  /** @param states what each door is  @param locked which front doors are  @param near which buildings are close enough  @param flats those that are drawn in full, whose doors inside are seen */
  update(dt: number, states: ArrayLike<number>, locked: ArrayLike<number>, near: number[], flats: Iterable<number> = []) {
    const list = [...near.flatMap((k) => DOORWAYS.slice(k * (DOORWAYS.length / SITES.length), (k + 1) * (DOORWAYS.length / SITES.length))), ...[...flats].flatMap((d) => [0, 1, 2].map((n) => innerDoor(d, n)))].map((d) => this.#leaves.get(d)!);
    const was = this.#shown, barred = list.map((l) => locked[l.door] ?? 0).join('');
    let moved = was.size !== list.length || barred !== this.#barred || list.some((l) => !was.has(l.door));
    this.#barred = barred;
    this.#time += dt;
    for (const l of list) {
      const state = states[l.door], open = state === SHUT || state === BROKEN ? 0 : 1, before = l.open + l.fallen * 2 + l.shake * 4;
      if (state === SHUT && l.fallen) l.fallen = l.speed = l.harm = 0; // a new game
      if (state !== BROKEN && !l.shake && l.open === open) continue;
      if (!was.has(l.door)) { l.open = open; l.fallen = state === BROKEN ? 1 : 0; l.shake = 0; } // nobody saw it move
      else {
        l.open = Math.abs(open - l.open) < 0.004 ? open : l.open + (open - l.open) * (1 - Math.exp(-dt * 9));
        if (state === BROKEN && l.fallen < 1) { l.speed += dt * (1.2 + 9 * l.fallen); l.fallen = Math.min(1, l.fallen + (l.speed + 0.6) * dt); }
        l.shake = l.shake < 0.01 ? 0 : l.shake * Math.exp(-dt * 7);
      }
      moved ||= before !== l.open + l.fallen * 2 + l.shake * 4;
    }
    if (!moved) return;
    this.#shown = new Set(list.map((l) => l.door));
    const counts = this.#meshes.map(() => 0);
    const put = (kind: number, l: Leaf, color: string, shade: number) => {
      const i = counts[kind];
      if (i >= MOST) return;
      counts[kind]++;
      this.#meshes[kind].setMatrixAt(i, _m);
      this.#spots[kind].setX(i, (l.door * 0.618) % 1);
      this.#meshes[kind].setColorAt(i, _c.set(color).multiplyScalar(shade));
    };
    for (const l of list) {
      const jolt = l.shake * Math.sin(this.#time * 55 + l.door), way = Math.sign(l.swing), swing = l.open * l.swing + (l.fallen || l.open ? 0 : way * (l.harm * 0.05 + Math.abs(jolt) * 0.05));
      _m.copy(l.at);
      if (locked[l.door] && states[l.door] === SHUT) put(GRILLE, l, l.look.grille, 1);
      if (l.fallen) { const f = l.fallen; _m.multiply(_n.makeTranslation(0, 0.03 * f, -0.12 * f * way)).multiply(_n.makeRotationY(l.lean * 0.5 * f)).multiply(_n.makeRotationX(-1.55 * f * way)); }
      else _m.multiply(_n.makeTranslation(-l.w, 0, 0)).multiply(_n.makeRotationY(swing)).multiply(_n.makeRotationZ(l.open ? 0 : l.harm * 0.012 * Math.sign(l.lean))).multiply(_n.makeTranslation(l.w, 0, 0));
      put(l.kind, l, l.look.leaf, 1 - 0.35 * clamp(l.fallen || l.harm, 0, 1));
      if (l.hung !== undefined && !l.fallen) put(l.hung, l, WHITE, 1);
    }
    this.#meshes.forEach((m, k) => { m.count = counts[k]; m.instanceMatrix.needsUpdate = this.#spots[k].needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }
}
