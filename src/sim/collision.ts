import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BULL } from './bull.ts';
import { HOUSES, PLAN, SITES, clearLots, floorOf, lotTriangles, measureEdges, type Edge } from './building.ts';
import { FENCES, entranceTriangles, groundTriangles, measureGround, type Heights } from './entrance.ts';
import { DOOR, FLATS, FLAT_SITE, doorAt, sideOf, storeyOf } from './flats.ts';
import { NavGrid } from './nav.ts';
import type { Triple } from './util.ts';

// The scan's nodes carry a non-uniform scale (12.86 / 14.71 / 12.86) and are about 1.7x
// smaller than life (cars ~2.4 units long). These factors restore true proportions in
// metres, so people, cars and doorways have believable sizes.
const SCALE_XZ = 2;
const SCALE_Y = SCALE_XZ * (12.858 / 14.71);
const ORIGIN = [-33.3, 6.9, 14.7]; // centre of the car park, at ground level

export const MAP_SCALE: Triple = [SCALE_XZ, SCALE_Y, SCALE_XZ];
export const MAP_OFFSET = ORIGIN.map((v, i) => -v * MAP_SCALE[i]) as Triple;

const _ray = new THREE.Ray(), _los = new THREE.Vector3();
/** The building with flats, which way its u points, and how far from its middle a ray has to pass to have nothing to do with the doors. */
const HOME = SITES[FLAT_SITE], AXIS = [Math.cos(HOME.turn), -Math.sin(HOME.turn)] as const, CLOSE = 4;

function join(...parts: Float32Array[]) {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

/** What the map is to the game rules: solid triangles and a walkable grid. No rendering. */
export class Collision {
  // All set by build(), which comes before anything else.
  bounds!: THREE.Box3;
  bvh!: MeshBVH;
  nav!: NavGrid;
  /** The same for a bull, which is too large for the buildings and for narrow places. */
  wide!: NavGrid;
  /** Where the scan and the lots of the buildings meet. */
  edges!: Edge[];
  /** Height of the ground at the entrance. */
  forecourt!: Heights;
  /** Cell of the car park where players start. */
  home!: number;
  /** For each flat, whether its front door is open. Every game has its own. */
  open = new Uint8Array(FLATS);

  /** @param scan triangle soup in metres, nine numbers per triangle */
  build(scan: Float32Array) {
    scan = clearLots(scan);
    this.forecourt = measureGround(scan);
    scan = join(scan, groundTriangles(this.forecourt));
    this.edges = measureEdges(scan); // some lots end at the ground of the entrance
    const positions = join(scan, lotTriangles(this.edges), entranceTriangles(this.forecourt));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeBoundingBox();
    this.bounds = geo.boundingBox!;
    this.bvh = new MeshBVH(geo);
    // MeshBVH reorders an index, never the positions, so the nav grid can share them.
    this.nav = new NavGrid(positions, this.bounds, HOUSES, FENCES);
    this.home = this.nav.nearestOpen(-3, 16);
    this.nav.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.wide = this.nav.roomy(BULL.room);
    this.wide.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.setDoors([]);
  }

  /** Opens the front doors of these flats and shuts all the others. */
  setDoors(flats: readonly number[]) {
    this.open.fill(0);
    for (const f of flats) this.open[f] = 1;
    this.nav.setDoors(flats);
  }

  /** How far along a ray a shut front door is; Infinity if there is none. */
  doorOnWay(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    const x = o.x - HOME.x, z = o.z - HOME.z, near = Math.max(0, Math.min(far, -(x * d.x + z * d.z) / Math.max(1e-6, d.x * d.x + d.z * d.z)));
    if (Math.hypot(x + d.x * near, z + d.z * near) > CLOSE) return Infinity;
    const [u, v] = HOME.toLocal(o.x, o.z), du = d.x * AXIS[0] + d.z * AXIS[1], dv = d.z * AXIS[0] - d.x * AXIS[1], h = o.y - HOME.y;
    let best = Infinity;
    for (const s of [-1, 1]) {
      const hit = (s * PLAN.half - u) / du;
      if (!(hit > 0 && hit < Math.min(far, best))) continue;
      const w = v + dv * hit, y = h + d.y * hit;
      for (let f = 0; f < FLATS; f++) if (!this.open[f] && sideOf(f) === s && Math.abs(w - doorAt(f)) < DOOR.half && y > floorOf(storeyOf(f)) && y < floorOf(storeyOf(f)) + DOOR.height) best = hit;
    }
    return best;
  }

  /** Keeps someone upright in the hall out of the shut front doors. */
  keepOut(p: THREE.Vector3, radius: number) {
    const [u, v] = HOME.toLocal(p.x, p.z), a = Math.abs(u), h = p.y - HOME.y;
    if (a > PLAN.half + 0.3 || a < PLAN.half - radius || v < 0 || v > PLAN.front) return;
    for (let f = 0; f < FLATS; f++) {
      const y = floorOf(storeyOf(f));
      if (this.open[f] || sideOf(f) !== Math.sign(u) || Math.abs(v - doorAt(f)) > DOOR.half || h < y - 0.5 || h > y + 2) continue;
      const back = (PLAN.half - radius - a) * Math.sign(u);
      p.x += AXIS[0] * back; p.z += AXIS[1] * back;
      return;
    }
  }

  /** The same map with flow fields of its own. */
  fork(): Collision { return Object.create(this, { nav: { value: this.nav.fork() }, wide: { value: this.wide.fork() }, open: { value: this.open.slice() } }); }

  /** Nearest hit of a ray with the map, or null. `dir` must be normalised. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far = 300): THREE.Intersection | null {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far), door = this.doorOnWay(origin, dir, hit ? hit.distance : far);
    if (door === Infinity) return hit;
    const s = Math.sign(HOME.toLocal(origin.x, origin.z)[0]) || 1, normal = new THREE.Vector3(AXIS[0] * s, 0, AXIS[1] * s);
    if (normal.dot(dir) > 0) normal.negate();
    return { distance: door, point: origin.clone().addScaledVector(dir, door), face: { a: 0, b: 0, c: 0, normal, materialIndex: 0 } } as unknown as THREE.Intersection;
  }

  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    const d = _los.subVectors(b, a);
    const len = d.length();
    if (len < 0.01) return true;
    return !this.raycast(a, d.multiplyScalar(1 / len), len);
  }
}
