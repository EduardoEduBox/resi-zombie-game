import type { Vector3 } from 'three';
import type { Acid } from './acid.ts';
import type { Ball } from './ball.ts';
import type { Collision } from './collision.ts';
import type { DoorState, Doors } from './doors.ts';
import type { Grenades } from './grenades.ts';
import type { Pickups } from './pickups.ts';
import type { Rocks } from './rocks.ts';
import type { Story } from './story.ts';
import type { ZombieType } from './types.ts';
import type { Point, Triple } from './util.ts';
import type { Waves } from './waves.ts';
import type { BlastKind, Blow, GunKind, KillerKind, PickupKind, SecondaryKind, SupplyKind, Wound } from './weapons.ts';
import type { Horde } from './zombies.ts';

/** A player as the rules see one, be it the person at this page or someone in a room. */
export interface HostPlayer {
  /** Only players in a room have one. */
  readonly id?: number;
  readonly alive: boolean;
  readonly maxHp: number;
  hp: number;
  /** What is left of the vest. */
  armor: number;
  pos: Vector3;
  eye: Vector3;
  vel: Vector3;
  onGround: boolean;
  /** How many they carry. */
  readonly grenades: number;
  /** Rounds for the second trigger of their guns. */
  readonly secondary: Readonly<Record<SecondaryKind, number>>;
  /** Cells left for the flashlight. */
  readonly battery: number;
  /** The guns they have. */
  readonly guns: readonly GunKind[];
  /** Seconds until acid may burn again. */
  acidT?: number;
  /** Id of the zombie that carries them along and decides where they are, or -1. */
  readonly held: number;
  damage(amount: number, from: Point | null, knock?: number, lift?: number): void;
  /** Caught by a zombie, which moves them from now on, and let go by it. */
  seize(by: number): void;
  release(): void;
  /** For this many seconds they can do nothing but look around. */
  daze(seconds: number): void;
  collect(kind: PickupKind | SupplyKind): void;
}

/** What the rules run in: the browser (single player) or a room on the server. */
export interface Host {
  readonly world: Collision;
  readonly time: number;
  /** Seconds since this game began. */
  readonly clock: number;
  readonly players: HostPlayer[];
  readonly horde: Horde;
  readonly waves: Waves;
  readonly pickups: Pickups;
  readonly acid: Acid;
  readonly rocks: Rocks;
  readonly grenades: Grenades;
  readonly ball: Ball;
  readonly story: Story;
  readonly doors: Doors;
  /** Seconds between a blow landing on screen and it hurting. */
  readonly strikeDelay: number;
  /** Tells whoever draws the game what just happened. */
  emit(event: GameEvent): void;
  /** With 0 a part of the mission is over instead: the same help, without points. */
  onWaveCleared(n: number): void;
  /** Points for something other than a kill. */
  reward(to: HostPlayer, points: number): void;
  /** A grenade hurt zombies, and killed these. */
  onBlast(by: HostPlayer, kills: Wound[], w: BlastKind): void;
}

/** What happens in the simulation. `p` is where, `k` a kind and `h` 1 for a headshot. */
export type SimEvent =
  | { e: 'spawn' | 'swipe' | 'slam' | 'stomp'; p: Triple }
  | { e: 'roar'; k: ZombieType; p: Triple }
  /** `k`: whose voice goes with it, if any. */
  | { e: 'shriek' | 'punch'; p: Triple; k?: ZombieType; both?: boolean } // with both fists
  | { e: 'bellow' | 'ram'; p: Triple; /** Number of the building that a bull is about to hit, or has hit; -1 when it goes for a player. */ b: number }
  | { e: 'groan'; k: ZombieType; p: Triple }
  | { e: 'hit'; z: number; k: ZombieType; h: 0 | 1; p: Triple; d: Triple; by?: number }
  | { e: 'die'; z: number; k: ZombieType; p: Triple; at: Triple }
  | { e: 'spit' | 'rock'; id: number; p: Triple; v: Triple; g: number }
  | { e: 'toss'; id: number; k: BlastKind; p: Triple; v: Triple; by?: number }
  | { e: 'splat' | 'crash' | 'boom'; id: number; p: Triple }
  | { e: 'puddle'; p: Triple; r: number; life: number }
  | { e: 'drop'; id: number; k: PickupKind; p: Triple; /** It lies there until everyone is far away. */ s?: 1 }
  | { e: 'gone'; id: number }
  | { e: 'fog' }
  /** The air crackles where lightning is about to strike a roof, and then it does. */
  | { e: 'static' | 'bolt'; p: Triple }
  /** The front door of a flat: what it is now, or how much of it a blow has left, from 0 to 1 when it gives way. */
  | { e: 'door'; n: number; s: DoorState; p: Triple }
  | { e: 'bang'; n: number; d: number; p: Triple }
  | { e: 'ball'; p: Triple; /** How hard it was hit, in m/s. */ s: number }
  | { e: 'goal'; p: Triple; /** Who touched the ball last; nobody if it was a zombie. */ by?: number }
  | { e: 'wave'; n: number; count: number; /** Which ones is up to Waves.bosses(n). */ bosses: number }
  | { e: 'clear'; n: number };

export interface KillEvent { e: 'kill'; by: number; name: string; w: KillerKind; h: 0 | 1; k: ZombieType }

/** What only happens among several players. */
export type RoomEvent =
  | KillEvent
  | { e: 'joined' | 'left'; name: string }
  | { e: 'shot'; by: number; w: GunKind; to: Triple[]; /** Two shells at once. */ two?: boolean }
  | { e: 'cut'; by: number; b: Blow }
  | { e: 'held'; id: number; by: number }
  /** Knocked out, and out of the fight because nobody came in time. */
  | { e: 'down' | 'out'; id: number; name: string }
  | { e: 'saved'; id: number; name: string; /** The friend who helped them up. */ by: number; who: string }
  | { e: 'over'; n: number };

export type GameEvent = SimEvent | RoomEvent;
