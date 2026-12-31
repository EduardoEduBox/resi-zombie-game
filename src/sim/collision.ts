import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BULL } from './bull.ts';
import { DOOR_COUNT, GATE, HOUSES, PLAN, SITES, buildingTriangles, floorOf } from './building.ts';
import { FENCES, entranceTriangles, groundTriangles, measureGround, type Heights } from './entrance.ts';
import { DOOR, PER_STOREY, doorOf, enterable, flatAt } from './flats.ts';
import { BORDER, landTriangles, toBorder, within } from './land.ts';
import { NavGrid } from './nav.ts';

const _ray = new THREE.Ray(), _los = new THREE.Vector3();
/** Which way u points in each building, and how far from its middle a ray has to pass to have nothing to do with the doors. */
const AXES = SITES.map(({ turn }) => [Math.cos(turn), -Math.sin(turn)] as const), CLOSE = 4;
/** The door that opens at a place in the wall of a hall, y over the ground of the building; or -1. */
function doorIn(building: number, u: number, y: number, v: number) {
  const k = Math.floor((y - PLAN.ground) / PLAN.storey), f = k * PER_STOREY + flatAt(u, v);
  if (k < 0 || k >= PLAN.storeys || y > floorOf(k) + DOOR.height || Math.abs(v - (f % PER_STOREY < 2 ? DOOR.front : DOOR.back)) > DOOR.half) return -1;
  const door = doorOf(building, f);
  return enterable(door) ? door : -1;
}

function join(...parts: Float32Array[]): Float32Array<ArrayBuffer> {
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
  /** Height of the ground, in the axes of the entrance. */
  heights!: Heights;
  /** Cell of the car park where players start. */
  home!: number;
  /** How each front door is, as in src/sim/doors.ts: shut, open or broken. Every game has its own. */
  doors = new Uint8Array(DOOR_COUNT);

  build() {
    this.heights = measureGround();
    const { ground, things, walls, tops } = landTriangles(this.heights), solid = join(ground, groundTriangles(this.heights), things, buildingTriangles(), entranceTriangles(this.heights));
    const positions = join(solid, walls), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.bounds = new THREE.Box3();
    for (const [u, v] of BORDER) this.bounds.expandByPoint(new THREE.Vector3(...GATE.site.toWorld(u, 0, v)));
    this.bounds.expandByVector(new THREE.Vector3(2, 25, 2));
    this.bvh = new MeshBVH(geo);
    // MeshBVH reorders an index, never the positions, so the nav grid can share them.
    this.nav = new NavGrid(solid, this.bounds, HOUSES, FENCES, tops, (x, z) => within(...GATE.site.toLocal(x, z)));
    this.home = this.nav.nearestOpen(-3, 16);
    this.nav.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.wide = this.nav.roomy(BULL.room);
    this.wide.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.resetDoors();
  }

  setDoor(door: number, state: number) { this.doors[door] = state; this.nav.setDoor(door, !state); }
  /** Shuts them all. */
  resetDoors() { this.doors.fill(0); this.nav.shutDoors(); }

  /** How far along a ray a shut front door is, and in which building; Infinity if there is none. */
  doorOnWay(o: THREE.Vector3, d: THREE.Vector3, far: number): [far: number, building: number] {
    const flat = Math.max(1e-6, d.x * d.x + d.z * d.z);
    let best = Infinity, where = -1;
    for (let b = 0; b < SITES.length; b++) {
      const S = SITES[b], x = o.x - S.x, z = o.z - S.z, near = Math.max(0, Math.min(far, -(x * d.x + z * d.z) / flat)), p = x + d.x * near, q = z + d.z * near;
      if (p * p + q * q > CLOSE * CLOSE) continue;
      const [u, v] = S.toLocal(o.x, o.z), [ax, az] = AXES[b], du = d.x * ax + d.z * az, dv = d.z * ax - d.x * az, h = o.y - S.y;
      for (const s of [-1, 1]) {
        const hit = (s * PLAN.half - u) / du;
        if (!(hit > 0 && hit < Math.min(far, best))) continue;
        const door = doorIn(b, s, h + d.y * hit, v + dv * hit);
        if (door >= 0 && !this.doors[door]) { best = hit; where = b; }
      }
    }
    return [best, where];
  }

  /** Nobody gets past the border, not even off a roof. */
  keepIn(p: THREE.Vector3) {
    const [u, v] = GATE.site.toLocal(p.x, p.z);
    if (within(u, v)) return;
    const [a, b] = toBorder(u, v).at;
    [p.x, , p.z] = GATE.site.toWorld(a, 0, b);
  }

  /** Keeps someone upright out of the shut front doors, on whichever side of them they are. */
  keepOut(p: THREE.Vector3, radius: number) {
    const c = this.nav.indoorCell(p.x, p.z, p.y);
    if (c < 0) return;
    const b = this.nav.houseOf(c).home, S = SITES[b], [u, v] = S.toLocal(p.x, p.z), a = Math.abs(u);
    if (Math.abs(a - PLAN.half) >= radius) return;
    const door = doorIn(b, u, p.y - S.y + 0.5, v);
    if (door < 0 || this.doors[door]) return;
    const by = (a < PLAN.half ? PLAN.half - radius - a : PLAN.half + radius - a) * Math.sign(u);
    p.x += AXES[b][0] * by; p.z += AXES[b][1] * by;
  }

  /** The same map with flow fields of its own. */
  fork(): Collision { return Object.create(this, { nav: { value: this.nav.fork() }, wide: { value: this.wide.fork() }, doors: { value: this.doors.slice() } }); }

  /** Nearest hit of a ray with the map, or null. `dir` must be normalised. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far = 300): THREE.Intersection | null {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far), [door, b] = this.doorOnWay(origin, dir, hit ? hit.distance : far);
    if (b < 0) return hit;
    const normal = new THREE.Vector3(AXES[b][0], 0, AXES[b][1]);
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
