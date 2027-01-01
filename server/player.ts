import * as THREE from 'three';
import { ledgeAt, onBalcony } from '../src/sim/building.ts';
import { Drop } from '../src/sim/fall.ts';
import type { HostPlayer } from '../src/sim/host.ts';
import { KNOCKOUT } from '../src/sim/knockout.ts';
import { CHANGE, FIRST, GRENADE, KNIFE, SECONDARY, SPIN, START, WEAPONS, costOf, gunIn, isGunDrop, isSecondary, magOf, noRounds, secondaryOf, suppliesOf, wind, type Blow, type Cut, type GunKind, type PickupKind, type Shot, type SupplyKind, type WeaponKind } from '../src/sim/weapons.ts';
import { BATTERY, VEST, charge, soak } from '../src/sim/pickups.ts';
import { carries } from '../src/sim/story.ts';
import { clamp, type Point, type Triple } from '../src/sim/util.ts';
import { TICK, type CutMessage, type KickReason, type Move, type PlaceReason, type PlayerState, type SecondMessage, type ServerMessage, type ShotMessage, type TossMessage } from '../src/sim/protocol.ts';
import type { Room } from './room.ts';

const EYE = 1.62;
const TOP_SPEED = 10, LEASH = 20;     // metres per second, and metres of slack after a network hiccup
const BURST = 0.25;                   // seconds of shots or blows that may arrive bunched together
const EARLY = 1 - 2 * BURST / SPIN.up; // how fast barrels have to turn here for a shot: word that they began may have been held up

/** Sends a message; text is JSON already, and binary data a snapshot. */
export type Send = (data: ServerMessage | string | ArrayBuffer) => void;
/** A message with the right name and anything at all in it: it comes from a stranger. */
export type Untrusted<T> = { [K in keyof T]?: unknown };

const isGun = (w: unknown): w is GunKind => typeof w === 'string' && Object.hasOwn(WEAPONS, w);
const isBlow = (b: unknown): b is Blow => typeof b === 'string' && Object.hasOwn(KNIFE, b);
const isNumber = (n: unknown): n is number => Number.isFinite(n);
const isTriple = (a: unknown): a is Triple => Array.isArray(a) && a.length === 3 && a.every(isNumber);

/** One person in a room. They move themselves; everything that happens to them is decided here. */
export class ServerPlayer implements HostPlayer, PlayerState {
  room: Room;
  id: number;
  name: string;
  send: Send;
  /** Removes the player from the room and tells them why. Set by whoever holds the connection. */
  kick!: (why: KickReason) => void;
  /** Its ping goes into the score table. */
  connection?: { latency?: number };

  pos = new THREE.Vector3();
  eye = new THREE.Vector3();
  vel = new THREE.Vector3();
  last = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  weapon: WeaponKind = FIRST;
  onGround = true;
  drop = new Drop();
  sprinting = false;
  aiming = false;
  reloading = false;
  spinning = false;
  spin = 0;     // how fast the barrels of a minigun turn, from 0 to 1
  roll = 0;
  rollYaw = 0;
  rollFacing = 0;

  hp = 0;
  maxHp = 100;
  armor = 0;    // what is left of the vest
  battery = BATTERY.cells; // as the page reports it, like whether the light is on
  torch = false;
  acidT = 0;
  outside = 0;  // seconds out of the horde's reach
  held = -1;    // the zombie that carries them along
  dazedTo = 0;  // the room's `time` until which they can do nothing
  down = 0;     // seconds left of being knocked out
  helped = 0;   // seconds a friend has been helping them up
  helps = 0;    // the friend they are helping up
  upT = 0;      // seconds until they are on their feet again, unhurt until then
  idle = 0;     // seconds without touching the mouse
  seq = 0;      // number of the last teleport
  slack = 0;    // metres the player may still move
  cool = 0;     // seconds of shooting still allowed
  readyAt: Partial<Record<GunKind, number>> = {}; // the room's `time` from which a slow gun may fire again

  score = 0;
  kills = 0;
  heads = 0;
  downs = 0;
  shots = 0;
  hits = 0;
  guns: GunKind[] = [];
  ammo: Record<GunKind, number> = { pistol: 0, shotgun: 0, smg: 0, sniper: 0, rifle: 0, minigun: 0 };

  grenades = 0;
  tossCool = 0; // seconds until the next throw
  secondary = noRounds();
  secondCool = 0; // seconds until the next pull of a second trigger
  cutAt = -Infinity; // the room's `time` from which the next blow with the knife may begin

  constructor(room: Room, id: number, name: string, send: Send) {
    this.room = room;
    this.id = id;
    this.name = name;
    this.send = send;
    this.newGame();
  }

  newGame() {
    this.score = 0; this.kills = 0; this.heads = 0; this.downs = 0; this.shots = 0; this.hits = 0;
    this.ammo = { pistol: 0, shotgun: 0, smg: 0, sniper: 0, rifle: 0, minigun: 0 };
    this.guns = [...START];
    this.grenades = 0;
    this.secondary = noRounds();
    this.restock();
  }

  /** At least a starting load, so nobody comes back with nothing to shoot with. */
  restock() { for (const k of START) this.ammo[k] = Math.max(this.ammo[k], WEAPONS[k].loaded + WEAPONS[k].reserve); }

  get alive() { return this.hp > 0; }
  get vest() { return this.armor > 0; }
  get saved() { return Math.min(1, this.helped / KNOCKOUT.help); }
  /** On the horns of a bull, or dazed. */
  get stunned() { return this.held >= 0 || this.room.time < this.dazedTo; }
  /** Unable to do anything: also while getting up, or helping a friend to. */
  get helpless() { return this.stunned || this.upT > 0 || this.helps > 0; }

  /** Puts the player somewhere. Positions they sent before hearing of it are ignored. */
  place(pos: THREE.Vector3, why: PlaceReason) {
    this.pos.copy(pos);
    this.last.copy(pos);
    this.drop.reset();
    this.eye.copy(pos).setY(pos.y + EYE);
    this.vel.set(0, 0, 0);
    this.seq = (this.seq + 1) & 0xff;
    this.slack = 4;
    this.roll = 0;
    if (why !== 'fix') {
      this.hp = this.maxHp; this.armor = 0; this.battery = BATTERY.cells;
      this.yaw = Math.PI * 0.02; this.pitch = 0;
      this.weapon = FIRST;
      this.torch = false; // until the page reports it
      this.onGround = true;
      this.sprinting = this.aiming = this.reloading = this.spinning = false;
      this.spin = 0;
      this.rollYaw = this.rollFacing = 0;
      this.held = -1; this.dazedTo = 0;
      this.down = this.helped = this.helps = this.upT = 0;
      this.outside = 0; this.acidT = 0; this.cool = BURST; this.readyAt = {}; this.tossCool = this.secondCool = 0;
    }
    this.send({ t: 'place', why, seq: this.seq, p: pos.toArray() });
  }

  move(m: Move) {
    if ((!this.alive && !this.down) || m.seq !== this.seq || this.held >= 0) return;
    if (m.yaw !== this.yaw || m.pitch !== this.pitch) this.idle = 0;
    this.yaw = m.yaw; this.pitch = m.pitch; this.battery = m.battery; this.torch = m.torch && m.battery > 0;
    this.weapon = m.weapon === 'knife' || this.guns.includes(m.weapon) ? m.weapon : FIRST;
    this.onGround = m.onGround; this.sprinting = m.sprinting; this.aiming = m.aiming; this.reloading = m.reloading;
    this.spinning = m.spinning && this.weapon !== 'knife' && !!WEAPONS[this.weapon].spins;
    const step = Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z);
    const { bounds } = this.room.world;
    if (step > this.slack || m.pos.y > bounds.max.y + 3 || m.pos.y < bounds.min.y - 9) { this.place(this.pos.clone(), 'fix'); return; }
    this.roll = this.alive ? m.roll : 0; this.rollYaw = m.rollYaw; this.rollFacing = m.rollFacing;
    this.slack -= step;
    this.pos.copy(m.pos);
    this.eye.copy(m.pos).setY(m.pos.y + EYE);
    const hurt = this.drop.update(m.pos.y, m.onGround);
    if (hurt) this.damage(hurt, null);
  }

  /** Whoever carries a fuse has one hand left, which is enough for the pistol. */
  #free(w: GunKind) { return w === FIRST || !carries(this.room.story.state, this.id); }

  /** Checks a shot against rate of fire, ammunition and position; null when it is not allowed. */
  takeShot({ w, o, d: towards, s, seed, at, two: both }: Untrusted<ShotMessage>): (Shot & { at: number }) | null {
    if (!this.alive || this.helpless || this.roll > 0 || !isGun(w) || !this.#free(w) || !isTriple(o) || !isTriple(towards) || !isNumber(s) || !isNumber(at) || !isNumber(seed) || !Number.isInteger(seed)) return null;
    const d = WEAPONS[w], two = both === true, { rounds, rate } = costOf(w, two), { time } = this.room, ready = this.readyAt[w] ?? 0;
    if ((two && d.secondary !== 'double') || (d.spins && this.spin < EARLY)) return null;
    const early = d.x === 'burst' ? BURST : 0; // the rounds of a burst come faster than single ones, and pay with the pause after them
    if (this.cool < -early || time < ready - BURST || this.ammo[w] < rounds) return null;
    const origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...towards);
    if (origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.cool -= Math.min(rate, CHANGE); // by then another gun can be in hand, while this one has to wait longer
    if (rate > CHANGE) this.readyAt[w] = Math.max(time, ready) + rate;
    this.ammo[w] -= rounds;
    this.shots++;
    this.idle = 0;
    return { weapon: w, origin, dir: dir.normalize(), spread: clamp(s, d.scope ? 0 : d.spread * 0.3, 0.2), seed, at, ...(two && { two }) };
  }

  /** Checks a blow with the knife, which began a moment before it lands; null when it is not allowed. */
  takeCut({ b, o, d, at }: Untrusted<CutMessage>): (Cut & { at: number }) | null {
    if (!this.alive || this.helpless || !isBlow(b) || !isTriple(o) || !isTriple(d) || !isNumber(at)) return null;
    const { lands, rate } = KNIFE[b], began = this.room.time - lands, origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...d);
    if (began < this.cutAt - BURST || origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.cutAt = Math.max(began, this.cutAt) + rate;
    this.idle = 0;
    return { blow: b, origin, dir: dir.normalize(), at };
  }

  /** Checks a throw; null when it is not allowed. */
  takeToss({ o, d }: Untrusted<TossMessage>) {
    if (!this.alive || this.helpless || !isTriple(o) || !isTriple(d) || this.grenades <= 0 || this.tossCool > 0) return null;
    const origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...d);
    if (origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.grenades--;
    this.tossCool = GRENADE.rate - BURST;
    this.idle = 0;
    return { origin, dir: dir.normalize() };
  }

  /** Checks a pull of a gun's second trigger; null when it is not allowed. */
  takeSecond({ w, o, d }: Untrusted<SecondMessage>) {
    if (!this.alive || this.helpless || this.roll > 0 || !isGun(w) || !this.#free(w) || !this.guns.includes(w) || !isTriple(o) || !isTriple(d)) return null;
    const kind = secondaryOf(w), origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...d);
    if (!kind || this.secondary[kind] <= 0 || this.secondCool > 0 || origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.secondary[kind]--;
    this.secondCool = SECONDARY[kind].rate - BURST;
    this.idle = 0;
    return { kind, origin, dir: dir.normalize() };
  }

  damage(amount: number, from: Point | null, knock = 0, lift = 0) {
    if (!this.alive || this.room.over || this.upT > 0) return;
    if (from) amount = soak(this, amount); // a vest does not help against acid underfoot
    this.hp = Math.max(0, this.hp - amount);
    this.slack += knock / 5 + lift; // being thrown is not cheating
    if (!this.alive) {
      if (this.held >= 0) this.release();
      this.roll = this.dazedTo = 0;
      this.room.onDown(this);
    }
    this.send({ t: 'hurt', n: amount, hp: this.hp, armor: this.armor, from: from && [from.x, from.y, from.z], knock, lift, down: this.down });
  }

  /** On their feet again where they lie, with what they had. */
  getUp(by: string) {
    this.hp = KNOCKOUT.hp;
    this.down = this.helped = this.outside = this.idle = 0;
    this.upT = KNOCKOUT.rise;
    this.drop.reset();
    this.restock();
    this.send({ t: 'up', hp: this.hp, by });
  }

  /** From now on the zombie decides where they are. The page does the same once it sees that moment. */
  seize(by: number) {
    this.held = by;
    this.roll = this.upT = 0;
    this.onGround = this.sprinting = this.aiming = this.spinning = false;
    this.room.emit({ e: 'held', id: this.id, by });
  }
  release() {
    this.held = -1;
    this.drop.reset();
    this.slack = Math.max(this.slack, 8); // the page lets go a moment later, somewhere else
  }

  daze(seconds: number) {
    this.dazedTo = this.room.time + seconds;
    this.send({ t: 'daze', s: seconds });
  }

  heal(n: number) { if (this.alive) this.hp = Math.min(this.maxHp, this.hp + n); }

  collect(kind: PickupKind | SupplyKind) {
    if (kind === 'med') this.heal(35);
    else if (kind === 'grenade') this.#addGrenades(GRENADE.drop);
    else if (isSecondary(kind)) this.secondary[kind] = Math.min(SECONDARY[kind].max, this.secondary[kind] + SECONDARY[kind].drop);
    else if (kind === 'vest') this.armor = Math.min(VEST.max, this.armor + VEST.gain);
    else if (kind === 'battery') this.battery = charge(this); // until the page reports it
    else if (isGunDrop(kind)) this.#take(gunIn(kind));
    else for (const [k, n] of suppliesOf(kind, this.guns)) this.ammo[k] = Math.min(this.ammo[k] + n, WEAPONS[k].max + magOf(k, this.room.story.state.prize));
    if (kind === 'wave') this.#addGrenades(GRENADE.wave);
    this.send({ t: 'got', k: kind });
  }
  #take(gun: GunKind) {
    if (this.guns.includes(gun)) return;
    this.guns.push(gun);
    this.ammo[gun] = WEAPONS[gun].loaded + WEAPONS[gun].reserve;
  }
  #addGrenades(n: number) { this.grenades = Math.min(GRENADE.max, this.grenades + n); }

  update() {
    this.slack = Math.min(LEASH, this.slack + (this.down ? KNOCKOUT.speed * 1.5 : TOP_SPEED) * TICK);
    this.cool = Math.min(BURST, this.cool + TICK);
    this.tossCool -= TICK;
    this.secondCool -= TICK;
    this.upT = Math.max(0, this.upT - TICK);
    this.spin = wind(this.spin, this.spinning && this.alive, TICK);
    this.vel.lerp(this.last.subVectors(this.pos, this.last).divideScalar(TICK).setY(0), 0.4);
    this.last.copy(this.pos);
    if (!this.alive) return;
    if (this.held >= 0) this.eye.copy(this.pos).setY(this.pos.y + EYE);
    this.idle += TICK;

    // Other rooftops and the woods cannot be reached by the horde, so they are not a refuge. Nor are the balconies, and what hangs on the walls, which the page lets them fall off before this hurts.
    const { nav } = this.room.world, c = nav.index(this.pos.x, this.pos.z, this.pos.y);
    const refuge = (!nav.playable(c) && nav.nearestOpen(this.pos.x, this.pos.z, 5, true, this.pos.y) < 0) || (this.onGround && (!!ledgeAt(this.pos) || onBalcony(this.pos)));
    this.outside = refuge && this.held < 0 ? this.outside + TICK : 0;
    if (this.outside > 5) { this.outside -= 0.5; this.damage(6, null); }
  }
}
