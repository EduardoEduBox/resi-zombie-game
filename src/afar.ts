import * as THREE from 'three';
import { flatAfar } from './flats.ts';
import { hallAfar } from './hall.ts';
import { Cuts, Faces, detail, lean, merge } from './lowpoly.ts';
import { SITES } from './sim/building.ts';
import { FLATS, doorOf, enterable } from './sim/flats.ts';
import type { Point } from './sim/util.ts';
import { INDOORS, surfaceMaterial } from './surfaces.ts';
import { litFlat } from './windows.ts';

// The inside of the buildings as one sees it from further away, through the windows and the gate: the same rooms in the same
// colours, in few shapes, one mesh for each building. Whatever src/flats.ts and src/hall.ts draw in full is cut out of it.

/** The number of the hall among the parts of a building. Those before it are its flats. */
export const HALL_PART = FLATS;
/** Furniture has numbers of its own, this much higher: from very far away it is left out. */
const THINGS = FLATS + 1, FURNISHED = 60;
/** Which of the lamps light a part, see Afar.update(). */
const DAY = 0, LIT = 1, HALL = 2;

/** @returns the shape with its parts for Cuts, and how much of it has to be drawn without the furniture */
export function insideAfar(building: number) {
  const shapes: THREE.BufferGeometry[] = [], parts = new Map<number, [from: number, count: number]>();
  let at = 0;
  const add = (part: number, faces: Faces, lamp: number) => {
    const count = faces.surf.length, g = faces.geometry();
    g.setAttribute('lamp', new THREE.Float32BufferAttribute(new Float32Array(count).fill(lamp), 1));
    shapes.push(g); parts.set(part, [at, count]); at += count;
  };
  const flats = Array.from({ length: FLATS }, (_, flat) => flat).filter((flat) => enterable(doorOf(building, flat))).map((flat) => { const door = doorOf(building, flat); return { flat, lamp: litFlat(door) ? LIT : DAY, ...flatAfar(door) }; });
  for (const { flat, lamp, rooms } of flats) add(flat, rooms, lamp);
  add(HALL_PART, hallAfar(building), HALL);
  const bare = at;
  for (const { flat, lamp, things } of flats) add(flat + THINGS, things, lamp);
  return { shape: lean(merge(shapes), parts), parts, bare };
}

/** What is behind the openings of one building where nothing is drawn in full: the above, or on very low graphics dark plates, as in the look the game began with. */
class Behind {
  mesh: THREE.Mesh;
  bare: number;
  #plates: Cuts;
  #rooms: Cuts;
  #gone = new Set<number>();
  #plain = true;

  constructor(building: number, plates: Cuts, material: THREE.Material) {
    const { shape, parts, bare } = insideAfar(building);
    shape.computeBoundingSphere(); // before anything is cut out
    this.#plates = plates; this.#rooms = new Cuts(shape, parts); this.bare = bare;
    this.mesh = new THREE.Mesh(shape, material);
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1; // the outside hides most of it, so that comes first
  }

  /** Takes a flat or the hall away while it is drawn in full, or brings it back. */
  out(part: number, gone: boolean) {
    if (gone) this.#gone.add(part); else this.#gone.delete(part);
    this.#plates.out(part, gone || !this.#plain);
    this.#rooms.out(part, gone); this.#rooms.out(part + THINGS, gone);
  }
  set plain(on: boolean) {
    this.#plain = on; this.mesh.visible = !on;
    for (let part = 0; part <= HALL_PART; part++) this.#plates.out(part, this.#gone.has(part) || !on);
  }
}

export class Afar {
  /** For each building. */
  behind: Behind[];
  #lamps = { value: [new THREE.Color(0), new THREE.Color(0), new THREE.Color(0)] };

  /** @param places the axes of each building  @param plates what closes its openings on very low graphics */
  constructor(places: THREE.Group[], plates: Cuts[]) {
    const material = surfaceMaterial({ fixed: true, reflect: 0.15, wear: INDOORS, lamp: this.#lamps, sunless: true });
    this.behind = places.map((place, k) => { const b = new Behind(k, plates[k], material); place.add(b.mesh); return b; });
  }
  set plain(on: boolean) { for (const b of this.behind) b.plain = on; }

  /** @param lamps what lights flats without and with a lamp on, and the halls */
  update(eye: Point, lamps: [day: THREE.Color, lit: THREE.Color, hall: THREE.Color]) {
    lamps.forEach((c, i) => this.#lamps.value[i].copy(c));
    this.behind.forEach(({ mesh, bare }, k) => { mesh.geometry.setDrawRange(0, Math.hypot(SITES[k].x - eye.x, SITES[k].z - eye.z) * detail.coarse < FURNISHED ? Infinity : bare); });
  }
}
