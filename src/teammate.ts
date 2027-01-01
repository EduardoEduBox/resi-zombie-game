import * as THREE from 'three';
import { JACKETS, type Rig } from './characters.ts';
import type { Game } from './main.ts';
import type { Ragdoll } from './ragdoll.ts';
import { makeGunSet, type GunSet } from './guns.ts';
import type { Swing } from './knife.ts';
import { makeLamp } from './torches.ts';
import { makeSurvivor, poseSurvivor, type SurvivorPose } from './survivor.ts';
import { Posture, stanceOf } from './stance.ts';
import { KNOCKOUT } from './sim/knockout.ts';
import type { PlayerState } from './sim/protocol.ts';
import { GRENADE, GUNS, KNIFE, SECONDARY, SPIN, WEAPONS, costOf, wind, type Blow, type GunKind } from './sim/weapons.ts';
import { lerp } from './sim/util.ts';
import type { Held } from './throw.ts';

const FASTEST = 16; // metres per second a body may keep; more was a teleport or a hiccup
const _to = new THREE.Vector3();
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

function nameTag(name: string, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 80;
  const g = canvas.getContext('2d')!;
  g.font = '600 46px "Bahnschrift", "DIN Alternate", "Roboto Condensed", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.strokeStyle = '#0b1018'; g.lineJoin = 'round';
  g.strokeText(name, 256, 40, 500);
  g.fillStyle = color;
  g.fillText(name, 256, 40, 500);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // Drawn over walls, so friends can find each other.
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }));
  tag.renderOrder = 10;
  return tag;
}

export const colorOf = (id: number) => JACKETS[id % JACKETS.length];
/** Jacket colours are dark for text, so names use a lighter shade of them. */
export const textColorOf = (id: number) => `#${new THREE.Color(colorOf(id)).lerp(new THREE.Color('#ffffff'), 0.45).getHexString()}`;

/** Another player, drawn from what the server says about them. */
export class Teammate implements SurvivorPose {
  id: number;
  name?: string;
  game: Game;
  rig: Rig;
  doll?: Ragdoll;
  gunMount: THREE.Group;
  vest: THREE.Mesh;
  knife: THREE.Mesh;
  grenade: Held; // never seen in the hand: word of a throw comes when it is out of it
  swing: Swing | null = null;
  throwT = Infinity;
  guns: GunSet;
  lamp: THREE.Mesh; // on the strap at the left, away from the gun
  torch = false;    // the flashlight is on
  tag?: THREE.Sprite;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  camY = 0;
  yaw = 0;
  pitch = 0;
  phase = 0;
  gait = 0;
  air = 0;
  recoil = 0;
  deadT = 0;
  flashT = 0;
  spin = 0;         // how fast the barrels of a minigun turn, from 0 to 1
  turned = 0;       // and how far they have
  onGround = true;
  sprinting = false;
  roll = 0;
  rollYaw = 0;
  rollFacing = 0;
  alive = true;
  hp = 100;
  down = 0;         // seconds left of being knocked out
  saved = 0;        // how far a friend has got with helping them up
  helps = 0;        // the friend they are helping up
  rise = 0;         // seconds until they are on their feet again
  posture: Posture;
  patient: THREE.Vector3 | null = null;
  #placed = false;

  constructor(game: Game, id: number, name: string) {
    this.id = id;
    ({ rig: this.rig, gunMount: this.gunMount, vest: this.vest, knife: this.knife, grenade: this.grenade } = makeSurvivor(id));
    this.posture = new Posture(this.rig, this.gunMount);
    this.guns = makeGunSet(this.gunMount);
    this.lamp = makeLamp();
    this.lamp.position.set(0.15, 0.5, 0.2);
    this.rig.torso.add(this.lamp);
    game.scene.add(this.rig.root);
    this.game = game;
    this.rename(name);
  }

  rename(name: string) {
    if (this.name === name) return;
    this.name = name;
    this.#dropTag();
    this.tag = nameTag(name, textColorOf(this.id));
    this.game.scene.add(this.tag);
  }

  update(s: PlayerState, dt: number, camera: THREE.Camera) {
    const limp = !s.alive && !s.down, died = this.#placed && (this.alive || this.down > 0) && limp;
    // Helped up, unless they came back somewhere else because the wave is over.
    this.rise = s.alive && this.#placed && this.down > 0 && this.pos.distanceTo(_to.copy(s.pos)) < 1 ? KNOCKOUT.rise : Math.max(0, this.rise - dt);
    if (!this.#placed) { this.#placed = true; this.pos.copy(s.pos); this.camY = s.pos.y; if (limp) this.deadT = 1; }
    if (!limp && dt > 0) this.vel.subVectors(_to.copy(s.pos), this.pos).divideScalar(dt);
    const speed = !limp ? Math.hypot(this.vel.x, this.vel.z) : 0;
    this.pos.copy(s.pos);
    const gap = s.pos.y - this.camY;
    this.camY = Math.abs(gap) > 1 ? s.pos.y : lerp(this.camY, s.pos.y, damp(18, dt));
    this.yaw = s.yaw; this.pitch = s.pitch; this.onGround = s.onGround; this.sprinting = s.sprinting; this.alive = s.alive; this.hp = s.hp;
    this.down = s.down; this.saved = s.saved; this.helps = s.helps;
    this.roll = s.roll; this.rollYaw = s.rollYaw; this.rollFacing = s.rollFacing;
    this.air = s.onGround ? 0 : this.air + dt;
    this.gait = lerp(this.gait, s.onGround && !limp ? Math.min(speed, 7.4) : 0, damp(10, dt));
    this.phase += dt * (2.6 + this.gait * 1.25) * Math.min(1, this.gait);
    this.recoil *= Math.exp(-dt * 11);
    this.deadT = !limp ? 0 : this.deadT + dt;
    this.vest.visible = s.vest;
    this.lamp.visible = this.torch = s.torch && s.alive;
    this.flashT -= dt;
    this.throwT = s.alive ? this.throwT + dt : Infinity;
    if (!limp) this.posture.update(dt, stanceOf({ alive: s.alive, down: s.down, saved: s.saved, rise: this.rise, helps: s.helps > 0 }));
    this.patient = s.helps ? this.game.online?.chestOf(s.helps) ?? null : null;
    this.knife.visible = s.weapon === 'knife' && this.posture.now === 'stand';
    if (this.swing && (!this.knife.visible || (this.swing.t += dt) > KNIFE[this.swing.blow].rate)) this.swing = null;
    const { spinner } = this.guns.minigun.userData, held = s.weapon === 'minigun' && s.alive;
    this.spin = held ? wind(this.spin, s.spinning, dt) : 0;
    this.turned = (this.turned + this.spin * dt * Math.PI * 2 / (SPIN.barrels * WEAPONS.minigun.rate)) % (Math.PI * 2);
    spinner!.rotation.z = this.turned;
    this.game.audio.whirl(this.id, held && s.spinning ? 'up' : this.spin > 0 ? 'down' : null, this.spin, this.pos);
    for (const k of GUNS) { this.guns[k].visible = k === s.weapon; this.guns[k].userData.star.visible = this.flashT > 0; }
    if (!limp) { if (this.doll) { this.doll.dispose(); this.posture.reset(); } this.doll = undefined; }
    else if (died) this.doll = this.game.ragdolls.add(this.rig, { vel: this.vel.clampLength(0, FASTEST) }, this.gunMount);
    if (!this.doll) poseSurvivor(this.rig, this.gunMount, this); // also those who were down before this page saw them

    const tag = this.tag!;
    if (this.doll) tag.position.copy(this.doll.pos).setY(this.doll.pos.y + 0.7);
    else tag.position.set(this.pos.x, this.camY + (s.alive ? 2.12 : s.down ? 1.15 : 0.8), this.pos.z);
    const size = Math.max(0.22, camera.position.distanceTo(tag.position) * 0.026); // readable from afar
    tag.scale.set(size * 6.4, size, 1);
    tag.material.opacity = limp ? 0.5 : 0.95;
  }

  /** Shows a shot; returns the muzzle. */
  fire(weapon: GunKind, two = false) {
    this.recoil += costOf(weapon, two).kick;
    this.flashT = 0.05;
    return this.guns[weapon].userData.muzzle;
  }

  /** Shows a round leaving the launcher; returns where that is. */
  launch(out: THREE.Vector3) {
    const { second, muzzle } = this.guns[GUNS.find((k) => this.guns[k].visible) ?? 'smg'].userData;
    this.recoil += SECONDARY.launcher.kick;
    return (second ?? muzzle).getWorldPosition(out);
  }

  /** Shows a blow with the knife. Word of it comes when it lands, so most of the wind-up is left out. */
  cut(blow: Blow) { this.swing = { blow, t: KNIFE[blow].lands * 0.6 }; }

  /** Shows a grenade being thrown, also from just before it leaves the hand; returns where that is. */
  toss() {
    this.throwT = GRENADE.leaves * 0.85;
    poseSurvivor(this.rig, this.gunMount, this);
    return this.grenade;
  }

  #dropTag() {
    if (!this.tag) return;
    this.tag.removeFromParent();
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
  }
  dispose() { this.game.audio.whirl(this.id, null, 0); this.#dropTag(); this.doll?.freeze(); this.rig.dispose(); }
}
