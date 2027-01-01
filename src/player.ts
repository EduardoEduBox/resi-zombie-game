import * as THREE from 'three';
import type { Rig } from './characters.ts';
import { TOUCH } from './dom.ts';
import type { Game, Input } from './main.ts';
import type { Ragdoll } from './ragdoll.ts';
import { BESIDE, Posture, stanceOf } from './stance.ts';
import { TALL, makeSurvivor, poseSurvivor, type SurvivorPose } from './survivor.ts';
import type { Held } from './throw.ts';
import { LEDGE, ledgeAt, onBalcony, type Ledge } from './sim/building.ts';
import { onHorns } from './sim/bull.ts';
import type { HostPlayer } from './sim/host.ts';
import { KNOCKOUT } from './sim/knockout.ts';
import { BATTERY, VEST, charge, soak } from './sim/pickups.ts';
import { Drop } from './sim/fall.ts';
import { ROLL } from './sim/roll.ts';
import type { Point } from './sim/util.ts';
import { GRENADE, ORDER, WEAPONS, describeGrenades, describeSecondary, describeSupply, gunIn, isGunDrop, isSecondary, secondaryOf, type PickupKind, type SupplyKind } from './sim/weapons.ts';

const RADIUS = 0.38, EYE = 1.62;
const WALK = 4.7, SPRINT = 7.4, AIM = 2.9;
/** How high a jump goes, in metres. From 1 on one still gets onto the bonnet of a car, and from there onto its roof. */
const JUMP = 1;
const GRAVITY = 19;
const HEADROOM = 0.15;          // what a jump in the building leaves between the head and the ceiling
const LEAN = 0.3;
const LOW = 0.6;                // how much lower the eyes are on the ground, for the camera behind them
const TP = { back: 3.0, right: 0.62, up: 0.18 };
const FLY = { speed: 11, fast: 34 }; // of a spectator
const AIM_ZOOM = 0.69, SCOPE = 13; // share of the field of view that is left when aiming, and degrees through a scope

const _seg = new THREE.Line3(), _box = new THREE.Box3(), _tri = new THREE.Vector3(), _cap = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _wish = new THREE.Vector3(), _cam = new THREE.Vector3();
const _rollAxis = new THREE.Vector3(), _rollTurn = new THREE.Quaternion();
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Is a triangle to one side of an upright capsule, so that they cannot touch? */
function apart({ a, b, c }: THREE.Triangle, { start: { x, y, z }, end }: THREE.Line3) {
  return Math.min(a.x, b.x, c.x) > x + RADIUS || Math.max(a.x, b.x, c.x) < x - RADIUS || Math.min(a.z, b.z, c.z) > z + RADIUS || Math.max(a.z, b.z, c.z) < z - RADIUS
    || Math.min(a.y, b.y, c.y) > end.y + RADIUS || Math.max(a.y, b.y, c.y) < y - RADIUS;
}

export class Player implements HostPlayer, SurvivorPose {
  game: Game;
  rig: Rig;
  gunMount: THREE.Group;
  vest: THREE.Mesh;
  knife: THREE.Mesh;
  grenade: Held;
  doll?: Ragdoll;              // the body, once dead
  thirdPerson = false;

  pos = new THREE.Vector3();
  vel = new THREE.Vector3();   // actual horizontal velocity, read by zombies to lead their attacks
  knock = new THREE.Vector3();
  eye = new THREE.Vector3();
  safe = new THREE.Vector3();  // the last good place to stand, to return to after falling out of the map
  vy = 0;
  yaw = 0;
  pitch = 0;
  onGround = true;
  flung = false;               // knocked off the feet and still in the air
  air = 0;
  drop = new Drop();            // how far they are falling
  sprinting = false;
  moving = false;
  roll = 0;
  rollYaw = 0;
  rollFacing = 0;
  rollHeld = false;

  hp = 100;
  maxHp = 100;
  armor = 0;                   // what is left of the vest
  battery = BATTERY.cells;     // cells left for the flashlight
  torch = false;               // the flashlight is on
  stamina = 1;
  acidT = 0;
  held = -1;                   // the zombie that carries the player along
  dazed = 0;                   // seconds of being unable to do anything
  outside = 0;                 // seconds out of the horde's reach
  ledge: Ledge | undefined;    // what they stand on while coming down a wall
  stood = 0;                   // and for how many seconds
  deadT = 0;
  ghost = false;               // a spectator, see haunt()
  down = 0;                    // seconds left of being knocked out, as the server says
  saved = 0;                   // how far a friend has got with helping them up
  rise = 0;                    // seconds until they are on their feet again
  low = 0;
  posture: Posture;

  phase = 0;
  gait = 0;
  camY = 0;
  tp = 0;                      // 0 in first person, 1 in third
  tpDist = TP.back;
  aim = 0;
  recoil = 0;
  shakeAmt = 0;

  constructor(game: Game) {
    this.game = game;
    ({ rig: this.rig, gunMount: this.gunMount, vest: this.vest, knife: this.knife, grenade: this.grenade } = makeSurvivor());
    this.posture = new Posture(this.rig, this.gunMount);
    game.scene.add(this.rig.root);
  }

  reset(x: number, z: number) {
    this.doll?.dispose();
    this.doll = undefined;
    const y = this.game.world.nav.heightAt(x, z);
    this.pos.set(x, y + 0.05, z);
    this.safe.copy(this.pos);
    this.drop.reset();
    this.vel.set(0, 0, 0);
    this.knock.set(0, 0, 0);
    this.flung = false;
    this.vy = 0;
    this.yaw = Math.PI * 0.02;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.armor = 0;
    this.battery = BATTERY.cells;
    this.stamina = 1;
    this.onGround = true;
    this.air = 0;
    this.phase = 0;
    this.gait = 0;
    this.camY = this.pos.y;
    this.tp = this.thirdPerson ? 1 : 0;
    this.tpDist = TP.back;
    this.aim = 0;
    this.deadT = this.down = this.saved = this.rise = this.low = 0;
    this.posture.reset();
    this.held = -1;
    this.dazed = 0;
    this.outside = 0;
    this.recoil = 0;
    this.shakeAmt = 0;
    this.sprinting = false;
    this.moving = false;
    this.roll = this.rollYaw = this.rollFacing = 0;
    this.rollHeld = false;
    this.ghost = false;
  }

  /** A spectator is not there for the rules, like someone in a room who is out of the fight and watches. */
  get alive() { return this.hp > 0 && !this.ghost; }
  /** What the picture is about: the player, or where a spectator looks from. */
  get focus() { return this.ghost ? this.eye : this.pos; }
  /** On the horns of a bull, dazed, getting up or helping a friend to: neither moves nor fights. */
  get helpless() { return this.stunned || this.rise > 0 || !!this.helping; }
  get stunned() { return this.held >= 0 || this.dazed > 0; }
  /** The friend this player is helping up. */
  get helping() { return this.game.online?.helping ?? null; }
  /** Where that friend's chest is. */
  get patient() { const { helping } = this; return helping ? this.game.online!.chestOf(helping.id) : null; }
  get grenades() { return this.game.weapons.grenades; }
  get secondary() { return this.game.weapons.secondary; }
  get guns() { return this.game.weapons.guns; }
  get swing() { return this.game.weapons.swing; }
  get throwT() { return this.game.weapons.throwT; }

  look(dx: number, dy: number, sens: number) {
    const k = sens * lerp(1, this.game.weapons.scoped ? 0.2 : 0.6, this.aim) * (this.dazed > 0 ? 0.4 : 1);
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.45, 1.45);
  }

  damage(amount: number, from: Point | null, knock = 0, lift = 0) {
    if (!this.alive) return;
    if (from) amount = soak(this, amount); // a vest does not help against acid underfoot
    this.hp = Math.max(0, this.hp - amount);
    this.feel(amount, from, knock, lift);
    if (!this.alive) this.game.onPlayerDeath();
  }

  /** What a blow does besides costing health. */
  feel(amount: number, from: Point | null, knock: number, lift = 0) {
    if (lift) { this.knock.set(0, 0, 0); this.vy = lift; this.onGround = false; this.air = 1; this.flung = true; this.held = -1; } // online this comes before the page sees the bull stop
    if (from && knock) this.knock.add(_d.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(knock));
    this.shakeAmt = Math.min(1, this.shakeAmt + amount / 45);
    this.game.picture.hurt = Math.min(1, this.game.picture.hurt + 0.25 + amount / 40);
    this.game.audio.hurt();
    this.game.hud.hurt(from, amount);
  }

  /** Knocked out: from now on they only crawl, until a friend comes or the time is up. */
  fall(seconds: number) { this.down = seconds; this.saved = this.roll = this.dazed = this.rise = 0; this.held = -1; }
  /** A friend has helped them up. */
  getUp(hp: number) {
    if (this.doll) { this.doll.dispose(); this.doll = undefined; this.posture.reset(); }
    this.hp = hp;
    this.down = this.saved = this.deadT = 0;
    this.rise = KNOCKOUT.rise;
  }

  seize(by: number) { this.held = by; this.roll = this.rise = 0; }
  release() { this.held = -1; }
  daze(seconds: number) { this.dazed = Math.max(this.dazed, seconds); this.roll = 0; }

  heal(n: number) { this.hp = Math.min(this.maxHp, this.hp + n); }

  collect(kind: PickupKind | SupplyKind) {
    if (kind === 'med') this.heal(35);
    else if (kind === 'grenade') this.game.weapons.addGrenades(GRENADE.drop);
    else if (isSecondary(kind)) this.game.weapons.addSecondary(kind);
    else if (kind === 'vest') this.armor = Math.min(VEST.max, this.armor + VEST.gain);
    else if (kind === 'battery') this.battery = charge(this);
    else if (isGunDrop(kind)) this.game.weapons.take(gunIn(kind));
    else this.game.weapons.resupply(kind);
    if (kind === 'wave') return; // the banner tells
    this.game.hud.toast(kind === 'med' ? '+35 de vida' : kind === 'grenade' ? describeGrenades(GRENADE.drop) : kind === 'vest' ? 'Colete balístico' : kind === 'battery' ? `+${BATTERY.drop} de bateria` : isSecondary(kind) ? describeSecondary(kind)
      : isGunDrop(kind) ? `Encontrou: ${WEAPONS[gunIn(kind)].name}${TOUCH ? '' : ` (tecla ${ORDER.indexOf(gunIn(kind)) + 1})`}` : describeSupply(kind, this.guns));
    this.game.audio.pickup(kind === 'med' ? 'med' : kind === 'grenade' || kind === 'vest' || kind === 'battery' || isSecondary(kind) || isGunDrop(kind) ? 'gear' : 'ammo');
  }

  toggleTorch() {
    if (this.torch || this.battery > 0) { this.torch = !this.torch; return; }
    this.game.audio.click(0, 2600);
    this.game.hud.toast('Lanterna sem bateria');
  }

  /** The flashlight uses up its battery and goes out with it. */
  #drain(dt: number) {
    if (!this.torch || this.game.roaming) return; // nobody leaves batteries behind there
    this.battery = Math.max(0, this.battery - dt / BATTERY.lasts);
    if (this.battery > 0) return;
    this.torch = false;
    this.game.audio.click(0, 1400);
    this.game.hud.toast('A bateria da lanterna acabou');
  }

  /** Dead: the body falls by itself, and the camera stays with it. */
  #lie(dt: number) {
    if (!this.doll) {
      // What threw the player pushes the chest most, so the body goes over instead of sliding.
      const blow = this.knock.clone().multiplyScalar(0.5);
      this.doll = this.game.ragdolls.add(this.rig, { vel: _d.copy(this.vel).add(blow).setY(this.vy), blow }, this.gunMount);
      this.vel.set(0, 0, 0);
      this.knock.set(0, 0, 0);
      this.vy = 0;
      this.sprinting = this.moving = false;
      this.roll = this.dazed = 0;
      this.held = -1;
    }
    this.deadT += dt;
    this.aim = lerp(this.aim, 0, damp(14, dt));
    this.gait = 0;
    const hips = lerp(this.rig.dims.hip * this.rig.root.scale.y, 0.12, clamp(this.deadT / 0.7, 0, 1)); // their height above the ground
    this.pos.copy(this.doll.pos).setY(this.doll.pos.y - hips);
    this.#stayInWorld(dt);
  }

  /** On the horns of a bull: where it goes, the player goes. False once it has stopped. */
  #carried(dt: number) {
    const bull = this.game.live.zombies.find((z) => z.id === this.held);
    if (bull?.state !== 'charge') { this.held = -1; return false; }
    onHorns(bull, this.game.world.nav, this.pos);
    this.vel.set(0, 0, 0);
    this.onGround = this.sprinting = this.moving = false;
    this.drop.reset();
    this.air += dt;
    this.gait = 0;
    this.shakeAmt = Math.max(this.shakeAmt, 0.45);
    poseSurvivor(this.rig, this.gunMount, this);
    return true;
  }

  /** Leaves the body to fly through everything, unseen by the horde, or comes down where the spectator is. */
  haunt(on: boolean) {
    const { world: { nav }, world, camera } = this.game, p = this.pos;
    if (on === this.ghost) return;
    this.ghost = on;
    this.vel.set(0, 0, 0);
    this.knock.set(0, 0, 0);
    this.vy = this.roll = this.aim = this.dazed = this.recoil = this.shakeAmt = this.gait = 0;
    this.sprinting = this.moving = this.flung = false;
    this.held = -1;
    this.tp = !on && this.thirdPerson ? 1 : 0;
    if (on) { this.eye.copy(camera.position); return; }
    p.copy(this.eye).setY(this.eye.y - EYE);
    world.keepIn(p);
    const h = nav.heightAt(p.x, p.z, p.y);
    if (p.y < h) p.y = h + 0.05; // was under the ground
    this.drop.reset();
    this.onGround = false;
    this.air = 1;
    this.camY = p.y;
  }

  /** A spectator goes where they look; jumping goes up and rolling down. */
  #fly(dt: number, ctl: Input) {
    const flat = Math.cos(this.pitch);
    _fwd.set(-Math.sin(this.yaw) * flat, Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, (ctl.jump ? 1 : 0) - (ctl.roll ? 1 : 0), 0).addScaledVector(_fwd, -ctl.z).addScaledVector(_right, ctl.x);
    if (_wish.lengthSq() > 1) _wish.normalize();
    this.vel.lerp(_wish.multiplyScalar(ctl.sprint ? FLY.fast : FLY.speed), damp(9, dt));
    this.eye.addScaledVector(this.vel, dt);
  }

  update(dt: number, ctl: Input) {
    if (this.ghost) { this.#fly(dt, ctl); return; }
    if (!this.alive && !this.down) { this.#lie(dt); return; }
    if (this.alive) this.#drain(dt);
    this.rise = Math.max(0, this.rise - dt);
    const { patient } = this;
    this.posture.update(dt, stanceOf({ alive: this.alive, down: this.down, saved: this.saved, rise: this.rise, helps: !!patient }));
    this.dazed = Math.max(0, this.dazed - dt);
    if (this.held >= 0 && this.#carried(dt)) return;
    const { brace, stride } = this.game.weapons;
    this.aim = lerp(this.aim, ctl.aim ? 1 : brace, damp(14, dt));

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(-_fwd.z, 0, _fwd.x);
    _wish.set(0, 0, 0).addScaledVector(_fwd, -ctl.z).addScaledVector(_right, ctl.x);
    if (_wish.lengthSq() > 1) _wish.normalize();
    if (patient) { // up to where the hands reach the chest, or back from it
      _wish.set(patient.x - this.pos.x, 0, patient.z - this.pos.z);
      _wish.setLength(clamp((_wish.length() - BESIDE) * 1.5, -0.6, 0.6));
    }
    this.moving = _wish.lengthSq() > 0.01;

    if (ctl.roll && !this.rollHeld && !this.roll) {
      if (!this.onGround) this.game.hud.toast('Espere tocar o chão para rolar');
      else if (!this.moving) this.game.hud.toast('Ande para rolar');
      else if (this.stamina < ROLL.energy) this.game.hud.toast('Sem energia para rolar');
      else {
        this.stamina -= ROLL.energy;
        this.roll = Number.EPSILON;
        this.rollYaw = Math.atan2(-_wish.x, -_wish.z);
        this.rollFacing = this.yaw;
      }
    }
    this.rollHeld = !!ctl.roll;
    const rolling = this.roll > 0;
    const wantSprint = ctl.sprint && ctl.z < 0 && !ctl.aim && !ctl.fire && !ctl.second && !(ctl.xKey && secondaryOf(this.game.weapons.gun)) && !ctl.stab; // changing how a gun fires takes no time
    this.sprinting = !rolling && wantSprint && this.moving && (this.sprinting ? this.stamina > 0 : this.stamina > 0.2);
    if (!rolling) this.stamina = clamp(this.stamina + dt * (this.sprinting && !this.game.exploring ? -0.17 : 0.22), 0, 1);

    const speed = !this.alive ? KNOCKOUT.speed : (this.sprinting ? SPRINT : ctl.aim ? AIM : WALK) * stride;
    const k = damp(this.onGround ? 13 : 3.5, dt);
    this.vel.x = rolling ? -Math.sin(this.rollYaw) * ROLL.speed : lerp(this.vel.x, _wish.x * speed, k);
    this.vel.z = rolling ? -Math.cos(this.rollYaw) * ROLL.speed : lerp(this.vel.z, _wish.z * speed, k);
    this.knock.multiplyScalar(Math.exp(-dt * (this.flung ? 0.4 : 6)));

    if (!rolling && ctl.jump && this.air < 0.12 && this.vy <= 0.5) { this.vy = this.#spring(); this.air = 1; this.onGround = false; }

    const x0 = this.pos.x, z0 = this.pos.z, stood = this.onGround;
    const steps = Math.max(2, Math.ceil(dt / 0.006));
    for (let i = 0; i < steps; i++) this.#step(dt / steps);
    if (stood && !this.onGround && this.vy <= 0 && !this.flung) this.#keepFeet(Math.hypot(this.pos.x - x0, this.pos.z - z0));
    this.air = this.onGround ? 0 : this.air + dt;
    if (this.onGround) this.flung = false;
    // Standing still on a slope should not creep downhill.
    if (this.onGround && !rolling && !this.moving && this.knock.lengthSq() < 0.05 && this.vel.lengthSq() < 0.05
      && Math.hypot(this.pos.x - x0, this.pos.z - z0) < 0.03) { this.pos.x = x0; this.pos.z = z0; }

    this.#stayInWorld(dt);
    this.#land();
    if (!this.alive && !this.down) return;

    const moved = Math.hypot(this.pos.x - x0, this.pos.z - z0) / dt;
    this.gait = lerp(this.gait, this.onGround ? Math.min(moved, SPRINT) : 0, damp(10, dt));
    const before = Math.sin(this.phase);
    this.phase += dt * (2.6 + this.gait * 1.25) * Math.min(1, this.gait);
    if (!rolling && before * Math.sin(this.phase) < 0 && this.gait > 1) this.game.audio.step(this.sprinting);

    this.vest.visible = this.armor > 0;
    if (rolling) this.roll = this.roll + dt / ROLL.duration >= 1 ? 0 : this.roll + dt / ROLL.duration;
    poseSurvivor(this.rig, this.gunMount, this);
  }

  /** A fall from high up hurts. In a room that is up to the server, and only felt here. */
  #land() {
    const hurt = this.drop.update(this.pos.y, this.onGround);
    if (!hurt) return;
    this.game.audio.fell(hurt);
    this.shakeAmt = Math.max(this.shakeAmt, Math.min(1.6, 0.4 + hurt / 50));
    if (!this.game.online && !this.game.roaming) this.damage(hurt, null);
  }

  /** Speed of a jump. Nobody hits their head on the ceiling of a real hall, so in the building it is a lower one. */
  #spring() {
    const { nav } = this.game.world, p = this.pos, hit = nav.indoors(nav.index(p.x, p.z, p.y)) && this.game.world.raycast(_d.set(p.x, p.y + 1, p.z), UP, 4);
    return Math.sqrt(2 * GRAVITY * Math.max(0, hit ? Math.min(JUMP, hit.distance + 1 - TALL - HEADROOM) : JUMP));
  }

  /** Downhill the feet stay on the ground. Otherwise one would hop down a long slope, and that would count as a fall. */
  #keepFeet(moved: number) {
    const p = this.pos, hit = this.game.world.raycast(_d.set(p.x, p.y + 0.3, p.z), DOWN, 0.4 + moved), ny = Math.abs(hit?.face?.normal.y ?? 0);
    if (!hit || ny < 0.56) return;
    const gap = hit.distance - 0.3 - RADIUS * (1 / ny - 1); // the round end of the capsule does not reach down to a slope
    if (gap > moved * 0.9) return;
    p.y -= Math.max(0, gap);
    this.vy = 0;
    this.onGround = true;
  }

  #step(dt: number) {
    const p = this.pos;
    this.vy -= GRAVITY * dt;
    if (this.onGround && this.vy < -1.5) this.vy = -1.5;
    p.x += (this.vel.x + this.knock.x) * dt;
    p.z += (this.vel.z + this.knock.z) * dt;
    p.y += this.vy * dt;

    // Capsule against the triangles of the map.
    _seg.start.set(p.x, p.y + RADIUS, p.z);
    _seg.end.set(p.x, p.y + TALL - RADIUS, p.z);
    const y0 = _seg.start.y, x0 = _seg.start.x, z0 = _seg.start.z;
    _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end);
    _box.min.addScalar(-RADIUS);
    _box.max.addScalar(RADIUS);
    let floor = false as boolean; // set by the callback below
    this.game.world.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(_box),
      intersectsTriangle: (tri) => {
        if (apart(tri, _seg)) return; // most are, and the exact distance takes long
        const dist = tri.closestPointToSegment(_seg, _tri, _cap);
        if (dist >= RADIUS) return;
        const depth = RADIUS - dist;
        _d.subVectors(_cap, _tri).normalize();
        if (_d.y > 0.55) floor = true;
        _seg.start.addScaledVector(_d, depth);
        _seg.end.addScaledVector(_d, depth);
      },
    });
    p.x = _seg.start.x; p.y = _seg.start.y - RADIUS; p.z = _seg.start.z;
    this.game.world.keepOut(p, RADIUS);
    const lift = _seg.start.y - y0;
    for (const o of this.game.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, far = Math.hypot(dx, dz), room = o.r + RADIUS;
      if (far >= room || far < 0.01 || p.y > o.y + o.h || p.y < o.y - 1) continue;
      p.x = o.x + (dx / far) * room; p.z = o.z + (dz / far) * room;
    }
    if (lift < -0.002 && this.vy > 0) this.vy = 0;       // bumped the head
    this.onGround = floor && this.vy <= 0.01;
    if (this.onGround) this.vy = 0;
    // Bleed off speed pushed into a wall while airborne, so jumps do not stick to it.
    if (!floor && this.vy > 0) { this.vel.x += (p.x - x0) * 2; this.vel.z += (p.z - z0) * 2; }
  }

  #stayInWorld(dt: number) {
    const { world, hud } = this.game;
    const { nav } = world, p = this.pos;
    world.keepIn(p);

    const c = nav.index(p.x, p.z, p.y);
    const h = nav.heightAt(p.x, p.z, p.y);
    if (Number.isNaN(h) ? p.y < -8 : p.y < h - 1.2) { // slipped through a crack
      p.copy(this.safe);
      this.drop.reset();
      this.vy = 0;
      this.camY = p.y;
      return;
    }
    const inside = nav.playable(c);
    if (inside && this.onGround && Math.abs(p.y - h) < 0.4) this.safe.copy(p);

    // Other rooftops, the woods and the balconies cannot be reached by the horde, so they are not a refuge.
    const balcony = this.onGround && onBalcony(p), refuge = !this.game.roaming && (balcony || (!inside && nav.nearestOpen(p.x, p.z, 5, true, p.y) < 0));
    this.outside = refuge ? this.outside + dt : 0;
    if (this.#sag(dt)) return;
    hud.warn(this.outside > 0.5 ? `${balcony ? 'Desça da sacada' : 'Volte para o condomínio'}${this.outside < 5 ? ` · ${Math.ceil(5 - this.outside)}` : ''}` : '');
    if (this.outside > 5 && !this.game.online) { this.outside -= 0.5; this.damage(6, null); } // online, the server does this
  }

  /** What hangs on the walls holds nobody for long: the horde cannot get there. @returns whether it says so on the screen */
  #sag(dt: number) {
    if (!this.onGround || this.game.roaming) return false;
    const [ledge, nx, nz] = ledgeAt(this.pos) ?? [];
    this.stood = ledge && ledge === this.ledge ? this.stood + dt : 0;
    this.ledge = ledge;
    if (this.stood < 1) return false;
    this.game.hud.warn(`Não vai aguentar seu peso · ${Math.max(1, Math.ceil(LEDGE.holds - this.stood))}`);
    if (this.stood < LEDGE.holds) return true;
    this.knock.set(nx! * 7, 0, nz! * 7); // off it, and off again for whoever gets back on
    this.vy = 2;
    this.onGround = false;
    return true;
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number) {
    if (this.ghost) {
      this.rig.root.visible = false;
      camera.position.copy(this.eye);
      camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      camera.fov = this.game.settings.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    // Smooth the bumpy photogrammetry floor without lagging behind falls.
    const gap = this.pos.y - this.camY;
    this.camY = Math.abs(gap) > 1 ? this.pos.y - Math.sign(gap) : lerp(this.camY, this.pos.y, damp(this.onGround ? 16 : 40, dt));
    this.low = lerp(this.low, this.posture.now === 'stand' ? 0 : LOW, damp(5, dt));
    this.eye.set(this.pos.x, this.camY + EYE - this.low, this.pos.z);

    const { scoped } = this.game.weapons;
    const wantTP = (this.thirdPerson && !scoped) || !this.alive || this.posture.now !== 'stand' || this.rise > 0;
    this.tp = lerp(this.tp, wantTP ? 1 : 0, damp(13, dt));
    if (Math.abs(this.tp - (wantTP ? 1 : 0)) < 0.004) this.tp = wantTP ? 1 : 0;

    this.recoil *= Math.exp(-dt * 11);
    this.shakeAmt *= Math.exp(-dt * 5);
    const t = this.game.time, sh = this.shakeAmt * 0.05;
    const bob = Math.min(1, this.gait / WALK) * (1 - this.aim * 0.8) * (1 - this.tp);
    camera.rotation.set(this.pitch + this.recoil * 0.035 + Math.sin(t * 47) * sh, this.yaw + Math.sin(t * 39 + 1) * sh, Math.sin(t * 43 + 2) * sh, 'YXZ');
    camera.rotation.z += Math.sin(this.phase) * (this.sprinting ? 0.011 : 0.004) * bob; // from one foot to the other
    if (this.dazed > 0) { // the world sways
      const k = Math.min(1, this.dazed / 0.7);
      camera.rotation.x += Math.sin(t * 2.1) * 0.07 * k;
      camera.rotation.z += Math.sin(t * 2.8) * 0.14 * k;
    }
    camera.position.copy(this.eye);
    camera.position.y += Math.abs(Math.sin(this.phase)) * 0.045 * bob - 0.02 * bob;
    if (this.roll) {
      const dip = Math.sin(Math.PI * this.roll);
      camera.position.y -= 0.65 * dip * (1 - this.tp);
    }

    if (this.tp > 0) {
      _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _cam.set(0, TP.up, 0).addScaledVector(_right, TP.right).addScaledVector(_fwd, -lerp(TP.back, 1.55, this.aim));
      const want = _cam.length();
      _cam.multiplyScalar(1 / want);
      const hit = this.game.world.raycast(this.eye, _cam, want + 0.3);
      const free = hit ? Math.max(0.3, hit.distance - 0.3) : want;
      this.tpDist = free < this.tpDist ? free : lerp(this.tpDist, free, damp(7, dt));
      camera.position.addScaledVector(_cam, this.tpDist * this.tp);
    }
    if (this.roll && this.tp < 1) {
      const direction = this.rollYaw - this.yaw;
      _rollAxis.set(-Math.cos(direction), 0, Math.sin(direction));
      camera.quaternion.multiply(_rollTurn.setFromAxisAngle(_rollAxis, this.roll * Math.PI * 2 * (1 - this.tp)));
    }
    // In first person the body is there without its head and arms, to be seen when looking down.
    const { root, torso, hips, legL, legR, shinL, shinR, head, armL, armR } = this.rig, seen = this.tp * this.tpDist > 0.75, below = !seen && this.alive && this.held < 0 && this.tp < 0.05 && !this.roll;
    root.visible = seen || below;
    for (const part of [head, armL, armR, this.gunMount]) part.visible = !below; // the arms are those holding the gun
    for (const part of [torso, this.vest, hips, legL, legR, shinL, shinR]) part.castShadow = !below; // without a head it would throw an odd shadow
    if (below) {
      root.position.set(this.pos.x + Math.sin(this.yaw) * LEAN, this.camY, this.pos.z + Math.cos(this.yaw) * LEAN); // the eyes are further ahead than the hips
      legL.rotation.x -= 0.13; legR.rotation.x -= 0.13;
      torso.rotation.set(-0.1, 0, 0); // it does not bend along with the view, or the chest would be in the eyes
    }
    const { fov: wide } = this.game.settings, fov = lerp(wide, scoped ? SCOPE : wide * AIM_ZOOM, this.aim) + (this.sprinting ? 5 : 0);
    camera.fov = lerp(camera.fov, fov, damp(12, dt));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
