import { DOORWAYS, SITES, frontDoor, PLAN } from './building.ts';
import type { Collision } from './collision.ts';
import { DOOR, FLATS, PER_STOREY, buildingOf, doorAt, doorOf, enterable } from './flats.ts';
import type { Host, HostPlayer } from './host.ts';
import type { ZombieType } from './types.ts';
import type { Point, Triple } from './util.ts';

// The front doors of the flats that can be entered. E opens and shuts them, and the horde beats down the ones that are in its
// way. How each of them is stands in Collision.doors, where whoever looks for a way or shoots needs it; here is what changes it.

/** What a door can be. A broken one stays open for the rest of the game. */
export const SHUT = 0, OPEN = 1, BROKEN = 2;
export type DoorState = typeof SHUT | typeof OPEN | typeof BROKEN;
/** hp: what it takes to beat one down; reach: how close one has to be to its middle to use it; blow: what each kind does to it. */
export const DOORS: { hp: number; reach: number; blow: Record<ZombieType, number> } = {
  hp: 190, reach: 1.7, blow: { walker: 12, runner: 8, bloater: 34, flyer: 7, brute: 70, bull: 0 },
};

/** All that are not shut. */
export type DoorList = [door: number, state: DoorState][];

/** The middle of every door that opens. */
const MIDDLE = new Map(DOORWAYS.map((d) => [d, frontDoor(d)] as const));
export const middleOf = (door: number): Triple => MIDDLE.get(door) ?? frontDoor(door);

/**
 * The door that E is for, if there is one: also asked by the page, to say so.
 * @param slack how much further away it may be
 */
export function doorFor(world: Collision, p: Point, slack = 1): number {
  let best = -1, bd = DOORS.reach * slack;
  const c = world.nav.index(p.x, p.z, p.y);
  if (!world.nav.indoors(c)) return -1;
  const { home } = world.nav.houseOf(c), k = Math.round((p.y - SITES[home].y - PLAN.ground) / PLAN.storey);
  for (let f = Math.max(0, k * PER_STOREY); f < Math.min(FLATS, (k + 1) * PER_STOREY); f++) {
    const d = doorOf(home, f);
    if (!enterable(d) || world.doors[d] === BROKEN) continue;
    const [x, y, z] = middleOf(d), far = Math.hypot(x - p.x, z - p.z);
    if (far < bd && Math.abs(y - p.y) < 1.2) { bd = far; best = d; }
  }
  return best;
}

export class Doors {
  host: Host;
  hp = new Map<number, number>();
  /** Changed in a way that everyone has to hear of. */
  dirty = true;
  /** The flats with someone in them. */
  #lived = new Set<number>();

  constructor(host: Host) { this.host = host; }

  clear() {
    this.hp.clear();
    this.#lived.clear();
    this.host.world.resetDoors();
    this.dirty = true;
  }

  /** What has to be told to someone who joins. */
  get list(): DoorList { return listOf(this.host.world); }

  #set(door: number, state: DoorState) {
    this.host.world.setDoor(door, state);
    this.dirty = true;
    this.host.emit({ e: 'door', n: door, s: state, p: middleOf(door) });
  }

  /** Is someone standing where the leaf has to go? */
  #inTheWay(door: number) {
    const { toLocal } = SITES[buildingOf(door)], y = middleOf(door)[1], v0 = doorAt(door);
    const there = ({ x, y: h, z }: Point) => { if (Math.abs(h - y) > 1.5) return false; const [u, v] = toLocal(x, z); return Math.abs(Math.abs(u) - PLAN.half) < 0.5 && Math.abs(v - v0) < DOOR.half + 0.15; };
    return this.host.players.some((p) => p.alive && there(p.pos)) || this.host.horde.list.some((z) => z.alive && there(z.pos));
  }

  /** Opens or shuts a door for a player. @returns whether it did */
  use(p: HostPlayer, slack = 1) {
    const door = p.alive ? doorFor(this.host.world, p.pos, slack) : -1;
    if (door < 0) return false;
    const open = this.host.world.doors[door] === OPEN;
    if (open && this.#inTheWay(door)) return false;
    this.#set(door, open ? SHUT : OPEN);
    return true;
  }

  /** A blow of the horde. */
  hit(door: number, by: ZombieType) {
    if (this.host.world.doors[door] !== SHUT) return;
    const left = (this.hp.get(door) ?? DOORS.hp) - DOORS.blow[by];
    this.hp.set(door, left);
    if (left > 0) this.host.emit({ e: 'bang', n: door, p: middleOf(door), d: 1 - left / DOORS.hp });
    else this.#set(door, BROKEN);
  }

  /**
   * Works out the way to some places for everyone who walks. Flats with nobody in them are left out: there are so many that
   * they would take most of the time.
   */
  lead(targets: Point[], reach?: number) {
    const { world: { nav }, horde, players } = this.host, lived = new Set<number>();
    const see = ({ x, y, z }: Point) => { const f = nav.flatOf(nav.index(x, z, y)); if (f >= 0) lived.add(f); };
    targets.forEach(see);
    for (const p of players) see(p.pos);
    for (const z of horde.list) if (z.alive) see(z.pos);
    for (const f of this.#lived) if (!lived.has(f)) nav.setLived(f, false);
    for (const f of lived) if (!this.#lived.has(f)) nav.setLived(f, true);
    this.#lived = lived;
    nav.updateField(targets, reach);
  }
}

export const listOf = ({ doors }: Collision): DoorList => DOORWAYS.filter((d) => doors[d]).map((d) => [d, doors[d] as DoorState]);
