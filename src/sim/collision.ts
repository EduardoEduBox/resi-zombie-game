import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BULL } from './bull.ts';
import { HOUSES, clearLots, lotTriangles, measureEdges, type Edge } from './building.ts';
import { entranceTriangles, groundTriangles, measureGround, type Heights } from './entrance.ts';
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
    this.nav = new NavGrid(positions, this.bounds, HOUSES);
    this.home = this.nav.nearestOpen(-3, 16);
    this.nav.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.wide = this.nav.roomy(BULL.room);
    this.wide.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
  }

  /** The same map with flow fields of its own. */
  fork(): Collision { return Object.create(this, { nav: { value: this.nav.fork() }, wide: { value: this.wide.fork() } }); }

  /** Nearest hit of a ray with the map, or null. `dir` must be normalised. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far = 300): THREE.Intersection | null {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    return this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
  }

  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    const d = _los.subVectors(b, a);
    const len = d.length();
    if (len < 0.01) return true;
    return !this.raycast(a, d.multiplyScalar(1 / len), len);
  }
}
