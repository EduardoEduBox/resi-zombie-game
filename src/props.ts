import type { NavGrid } from './sim/nav.ts';
import { GATE, SHELL, SITES, UPPER } from './sim/building.ts';
import { LANDINGS } from './sim/land.ts';
import { LAMPS as AT_GATE, type P2 } from './sim/entrance.ts';
import { UPPER_BARRELS, UPPER_LAMPS } from './sim/upper.ts';
import type { Point } from './sim/util.ts';

// Where the things stand that give light and smoke: street lamps, burning barrels, floodlights and manholes.
// Their places are worked out from the map, so everybody in a room sees the same ones. The rules know
// nothing of them: they stand close to walls, where neither people nor zombies need to pass.

/** Something against a wall, and which way is away from it. */
export interface Prop extends Point { dx: number; dz: number }
export type FloodKind = 'grid' | 'blinds' | 'fan';
/** A floodlight in front of a wall, and the point on the wall that it is aimed at. */
export interface Flood extends Point { kind: FloodKind; at: Point }
export interface Props { lamps: Prop[]; barrels: Prop[]; manholes: Point[]; floods: Flood[] }

const LAMPS = { apart: 17, most: 34 }, BARRELS = { apart: 24, from: 6, most: 14 }, MANHOLES = { apart: 22, most: 14 };
const REACH = 78; // metres from where players start: beyond that hardly anyone goes, but for the hill, which has a list of its own

/** Always the same number from 0 to 1 for a cell, to pick them in no visible order. */
const mix = (c: number) => { const h = Math.imul(c ^ (c >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 12)) >>> 0) / 4294967296; };

export function placeProps(nav: NavGrid, start: { x: number; z: number }): Props {
  const { w, ground, ceiling, outdoors } = nav, edge: [Prop, number][] = [], open: [Point, number][] = [];
  const free = (c: number) => c >= 0 && c < outdoors && nav.playable(c) && LANDINGS.every(([x, z]) => Math.hypot(nav.cellX(c) - x, nav.cellZ(c) - z) > 1.6) && ceiling[c] - ground[c] < 0.35;
  const clear = (c: number, step: number, n: number) => { for (let i = 1; i <= n; i++) if (!free(c + step * i)) return false; return true; };
  for (let c = 0; c < outdoors; c++) {
    if (!free(c)) continue;
    const x = nav.cellX(c), z = nav.cellZ(c), away = Math.hypot(x - start.x, z - start.z);
    if (away > REACH || away < 4) continue;
    const at = { x, y: ground[c], z };
    for (const [step, dx, dz] of [[1, 1, 0], [-1, -1, 0], [w, 0, 1], [-w, 0, -1]]) {
      // A wall behind it that goes on to both sides, and room in front.
      const side = Math.abs(step) === 1 ? w : 1;
      if ([-side, 0, side].some((s) => free(c - step + s)) || !clear(c, step, 7) || !clear(c, side, 2) || !clear(c, -side, 2)) continue;
      edge.push([{ ...at, dx, dz }, mix(c)]);
      break;
    }
    if ([1, -1, w, -w].every((s) => clear(c, s, 4) && Math.abs(ground[c + s * 2] - ground[c]) < 0.05)) open.push([at, mix(c)]);
  }
  const far = (list: Point[], p: Point, d: number) => list.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= d);
  const near = <T extends Point>(list: [T, number][]) => list.map(([p, r]): [T, number] => [p, Math.hypot(p.x - start.x, p.z - start.z) + r * 9]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
  const { turn, toWorld } = GATE.site, lit = ({ at: [u, v], way: [a, b] }: { at: P2; way: P2 }): Prop => { const [x, , z] = toWorld(u, 0, v); return { x, y: nav.heightAt(x, z), z, dx: a * Math.cos(turn) + b * Math.sin(turn), dz: b * Math.cos(turn) - a * Math.sin(turn) }; }, lamps = AT_GATE.map(lit);
  const barrels: Prop[] = [], manholes: Point[] = [], walls = near(edge);
  for (const p of walls) if (lamps.length < LAMPS.most && far(lamps, p, LAMPS.apart)) lamps.push(p);
  for (const p of walls) if (barrels.length < BARRELS.most && far(barrels, p, BARRELS.apart) && far(lamps, p, BARRELS.from)) barrels.push(p);
  for (const p of near(open)) if (manholes.length < MANHOLES.most && far(manholes, p, MANHOLES.apart) && far([...lamps, ...barrels], p, 5)) manholes.push(p);

  lamps.push(...UPPER_LAMPS.map(lit));
  barrels.push(...UPPER_BARRELS.map((at) => lit({ at, way: [1, 0] })));

  const kinds: FloodKind[] = ['blinds', 'fan', 'grid'], floods: Flood[] = [];
  for (const [k, s] of SITES.entries()) for (const side of k % 2 ? [1, -1] : [-1, 1]) {
    const u = side * 5, [x, y, z] = s.toWorld(u, 0, SHELL.hl + 3.4), c = nav.index(x, z), floor = nav.heightAt(x, z);
    if ((k < UPPER && Math.hypot(x - start.x, z - start.z) > REACH) || !nav.playable(c) || Math.abs(floor - y) > 1) continue;
    const [ax, ay, az] = s.toWorld(u * 0.94, floor - y + 2.3, SHELL.hl);
    floods.push({ x, y: floor, z, kind: kinds[floods.length % 3], at: { x: ax, y: ay, z: az } });
    break;
  }
  return { lamps, barrels, manholes, floods };
}

/** What a player bumps into: a round thing with this radius. */
export interface Obstacle extends Point { r: number; h: number }
export const obstaclesOf = ({ lamps, barrels, floods }: Props): Obstacle[] => [
  ...lamps.map(({ x, y, z }) => ({ x, y, z, r: 0.12, h: 5 })), ...barrels.map(({ x, y, z }) => ({ x, y, z, r: 0.31, h: 0.95 })), ...floods.map(({ x, y, z }) => ({ x, y, z, r: 0.28, h: 1.2 })),
];
