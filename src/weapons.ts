import * as THREE from 'three';
import { makeArm, makeGun, makeGunSet, type GunSet } from './guns.ts';
import type { Game, Input } from './main.ts';
import { makeFist, poseFist, type Swing } from './knife.ts';
import { CHAMBER, CYCLE, at, handle, type Hands } from './reload.ts';
import { CHANGE, DOUBLE, FIRST, GRENADE, GUNS, KNIFE, ORDER, SALVO, SECONDARY, SPIN, START, WEAPONS, castCut, castShot, costOf, fireShot, landCut, magOf, noRounds, rightOf, secondaryOf, suppliesOf, wind, xOf, type Blow, type Cut, type GunKind, type HitTest, type Outcome, type Pellet, type SecondaryKind, type Shot, type SupplyKind, type WeaponKind } from './sim/weapons.ts';
import { BALL } from './sim/ball.ts';
import { Shells } from './shells.ts';
import { PIN, handsFull, makeThrower, poseHands } from './throw.ts';
import { look } from './surfaces.ts';
import type { Triple } from './sim/util.ts';
import { BLOOD } from './blood.ts';

/** Where a weapon is held, seen from the eye: at the hip. */
const HIP: Record<WeaponKind, Triple> = {
  knife: [0.21, -0.2, -0.4],
  pistol: [0.2, -0.2, -0.42], shotgun: [0.19, -0.2, -0.36], smg: [0.19, -0.2, -0.38], sniper: [0.19, -0.21, -0.34], rifle: [0.19, -0.2, -0.36],
  minigun: [0.16, -0.25, -0.34],
};
/** And while aiming, which only guns do whose `secondary` in WEAPONS is 'aim'. One with barrels that turn gets part of the way there, see BRACE. */
const SIGHT: Record<GunKind, Triple> = { pistol: [0, -0.0905, -0.4], shotgun: [0, -0.1, -0.3], smg: [0, -0.137, -0.42], sniper: [0, -0.132, -0.3], rifle: [0, -0.095, -0.36], minigun: [0.08, -0.2, -0.4] };

/** How far from there a gun is held up, and turned, to be reloaded or cycled. */
const WORK: Record<GunKind, { p: Triple; r: Triple }> = {
  pistol: { p: [-0.08, 0.1, -0.16], r: [0.3, 0.85, -0.3] }, shotgun: { p: [-0.05, 0.08, -0.06], r: [0.3, 0.3, -0.5] },
  smg: { p: [-0.08, 0.1, -0.08], r: [0.3, 0.35, -0.45] }, sniper: { p: [-0.1, 0.06, -0.2], r: [0.18, 0.25, -0.25] },
  rifle: { p: [-0.08, 0.1, -0.1], r: [0.26, 0.35, -0.45] }, minigun: { p: [-0.02, 0.1, -0.16], r: [0.22, 0.3, -0.35] },
};

/** How far someone aims, from 0 to 1, whose barrels turn at full speed: the view comes closer and the gun is held still. */
const BRACE = 0.45;

const BROWSE = 2.5; // seconds that a chosen weapon waits for the click

const _o = new THREE.Vector3(), _dir = new THREE.Vector3(), _base = new THREE.Vector3(), _aim = new THREE.Vector3(),
  _muzzle = new THREE.Vector3(), _p = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp;

type Ammo = Record<GunKind, { mag: number; reserve: number }>;
const newLoad = (k: GunKind) => ({ mag: WEAPONS[k].loaded, reserve: WEAPONS[k].reserve });
const noWaits = (): Record<GunKind, number> => ({ pistol: 0, shotgun: 0, smg: 0, sniper: 0, rifle: 0, minigun: 0 });
const fullLoad = () => Object.fromEntries(GUNS.map((k) => [k, START.includes(k) ? newLoad(k) : { mag: 0, reserve: 0 }])) as Ammo;

export class Weapons {
  game: Game;
  view = new THREE.Group();
  /** The guns in first person, and the ones in the character's hands. */
  fp = {} as GunSet;
  hands = {} as Record<GunKind, Hands>;
  tp: GunSet;
  /** The knife in first person: held like a gun, with the fist moving inside. */
  knife = new THREE.Group();
  fist = makeFist();
  /** Both hands with a grenade, in first person. */
  thrower = makeThrower();
  shells: Shells;
  #turn = new THREE.Vector2(); // how far the gun lags behind the view, and how fast it catches up
  #spin = new THREE.Vector2();
  #look = new THREE.Vector2();

  guns: GunKind[] = [...START];
  ammo = fullLoad();
  grenades = 0;
  secondary = noRounds(); // for the second triggers
  extended = false; // the submachine gun has the long magazine
  burdened = false; // a fuse in one hand leaves only the pistol and the knife
  current: WeaponKind = FIRST;
  picked: WeaponKind | null = null; // chosen with the wheel or a number key, but not in hand before the click
  pickT = 0;      // seconds left for that click
  cool = 0;       // seconds until the hands are ready for a shot or a blow
  waits = noWaits(); // and until each gun is, also while another one is in hand
  pace = 1;       // seconds that the pump or bolt takes after the last shot
  burst = false;  // the pistol fires bursts, until X is pressed again
  due = 0;        // rounds of a burst still to come
  nextT = 0;      // seconds until the next one of them
  spin = 0;       // how fast the barrels of the minigun turn, from 0 to 1
  spinning = false; // and whether a button keeps them going
  turned = 0;     // how far they have turned, in radians
  throwT = Infinity; // seconds since a throw began, which is over after GRENADE.rate
  secondCool = 0; // seconds until the second trigger can be pulled again
  swing: Swing | null = null; // the blow with the knife that is under way
  struck = false; // and whether it has landed
  rest = 0;       // seconds until the next one, also while another weapon is in hand
  tired = false;  // the player has been told that there is no energy for a stab, until the button is released
  reloading = 0;  // seconds left of reloading
  stage = 0;      // 0 to 1 through the reload, kept after it for the hands to come back from
  work = 0;       // 0 to 1, how far the gun is held up for a reload
  rack = 1;       // 0 to 1 through pumping or working the bolt
  bloom = 0;      // extra spread from firing
  raise = 0;      // 0 to 1 while a gun is drawn
  kick = 0;
  flashT = 0;
  swayX = 0;
  swayY = 0;
  run = 0;        // 0 to 1, how far the gun is lowered for a sprint
  latch = false;  // the trigger has to be released before the next shot
  secondLatch = false; // and the second one, always

  constructor(game: Game) {
    this.game = game;
    this.shells = new Shells(game.scene, game.world.nav);
    // Built small and close to the eye: it looks the same, but does not poke through walls.
    this.view.scale.setScalar(0.35);
    game.camera.add(this.view);
    this.tp = makeGunSet(game.player.gunMount);
    this.view.add(this.knife.add(this.fist), this.thrower.group);
    for (const k of GUNS) {
      const g = makeGun(k);
      const right = makeArm(), left = makeArm();
      g.add(right, left);
      if (k === 'pistol') right.scale.setScalar(0.95);
      this.hands[k] = { left, right };
      this.view.add(g);
      this.fp[k] = g;
    }
  }

  reset() {
    this.guns = [...START];
    this.ammo = fullLoad();
    this.grenades = 0; this.throwT = Infinity;
    this.secondary = noRounds(); this.secondCool = 0;
    this.current = FIRST;
    this.picked = null;
    this.swing = null; this.rest = 0; this.tired = false;
    this.waits = noWaits(); this.burst = false; this.due = 0;
    this.game.audio.hush();
    this.#stop();
    this.cool = 0; this.reloading = 0; this.bloom = 0; this.raise = 0; this.kick = 0; this.flashT = 0; this.work = 0; this.rack = 1; this.swayX = this.swayY = 0;
    this.latch = this.secondLatch = false;
  }

  /** The gun in hand, or null for the knife. */
  get gun(): GunKind | null { return this.current === 'knife' ? null : this.current; }
  /** Has a telescopic sight. */
  get #scope() { return !!this.gun && !!WEAPONS[this.gun].scope; }
  /** What is in hand has to turn its barrels before it fires. */
  get #spins() { return !!this.gun && !!WEAPONS[this.gun].spins; }
  /** How far the player aims without the sights: the faster the barrels turn, the further. */
  get brace() { return this.spin * BRACE; }
  /** What is left of their speed to whoever carries this gun, and turns its barrels. */
  get stride() { return this.gun ? (WEAPONS[this.gun].pace ?? 1) * (this.spinning ? SPIN.pace : 1) : 1; }
  /** The right button aims what is in hand, instead of firing two shells or stabbing. */
  get aims() { return rightOf(this.gun) === 'aim'; }
  /** One click fires a burst with what is in hand. */
  get bursts() { return this.burst && xOf(this.gun) === 'burst'; }
  /** A telescopic sight is of no use while drawing, reloading or working the bolt. Holding the button aims again afterwards. */
  get aiming() { return this.aims && !this.throwing && !this.game.player.roll && !this.game.player.helpless && this.game.input.aim && (!this.#scope || (this.raise >= 1 && this.reloading <= 0 && this.rack >= 1)); }
  /** Both hands are needed for a grenade, so nothing else can be done with them. */
  get throwing() { return this.throwT < GRENADE.rate; }
  /** Looking through a telescopic sight. */
  get scoped() { return this.#scope && this.game.player.alive && this.aiming; }
  get spread() {
    if (!this.gun) return 0;
    const p = this.game.player, d = WEAPONS[this.gun];
    const move = Math.min(1, p.gait / 5) * 0.014 + (p.onGround ? 0 : 0.03);
    if (d.spins) return (d.spread + this.bloom + move) * lerp(1, SPIN.steady, this.spin);
    return (d.spread + this.bloom + (d.pellets > 1 ? move * 0.4 : move)) * lerp(1, d.pellets > 1 ? 0.75 : d.scope ? 0.01 : 0.35, p.aim);
  }

  has(k: WeaponKind) { return k === 'knife' || this.guns.includes(k); }
  /** A gun that a zombie dropped. */
  take(k: GunKind) {
    if (this.has(k)) return;
    this.guns.push(k);
    this.ammo[k] = newLoad(k);
  }

  select(k: WeaponKind) {
    this.picked = null;
    if (k === this.current) return;
    if (k !== 'knife' && !this.has(k)) { this.game.hud.toast(`Você ainda não tem: ${WEAPONS[k].name}`); return; }
    if (this.burdened && k !== 'knife' && k !== FIRST) { this.game.hud.toast('Com o fusível na mão, só dá para usar a pistola'); return; }
    this.current = k;
    this.swing = null;
    this.game.audio.hush();
    this.#stop();
    this.reloading = this.work = 0;
    this.rack = 1;
    this.raise = 0;
    this.cool = CHANGE;
    this.due = 0;
    this.latch = this.secondLatch = true;
    this.game.audio.click(0, 1500, 0.12);
  }
  /** The weapon that is `n` places after another one, among those of a list that the player has. */
  #after(list: WeaponKind[], from: WeaponKind, n: number): WeaponKind | undefined {
    const own = list.filter((k) => this.has(k));
    return own[(own.indexOf(from) + n + own.length) % own.length];
  }
  /** The wheel: the next weapon that is found, in hand at once. */
  cycle(n: number) { this.select(this.#after(ORDER, this.current, n)!); }
  /** Marks this one on the bar, without changing what is in hand. */
  #pick(k: WeaponKind) {
    this.picked = k;
    this.pickT = BROWSE;
    this.game.audio.click(0, 2600, 0.08);
  }
  /** A number key marks the weapon of its slot. One that is not found yet can only be told so. */
  reach(slot: number) {
    const k = ORDER[slot - 1];
    if (this.has(k)) this.#pick(k);
    else this.game.hud.toast(`Você ainda não tem: ${WEAPONS[k as GunKind].name}`); // the knife is always there
  }
  /** The click that takes what was chosen. False if there is nothing to take, so that it is a shot. */
  confirm() {
    if (!this.picked) return false;
    this.select(this.picked);
    return true;
  }

  reload() {
    const { gun } = this;
    if (!gun || this.throwing) return;
    const a = this.ammo[gun], d = WEAPONS[gun];
    if (this.reloading > 0 || a.mag >= magOf(gun, this.extended) || a.reserve <= 0) return;
    this.reloading = d.reload;
    this.due = 0;
    this.game.audio.reload(gun);
  }

  resupply(kind: SupplyKind) {
    for (const [k, n] of suppliesOf(kind, this.guns)) this.addAmmo(k, n);
    if (kind === 'wave') this.addGrenades(GRENADE.wave);
  }
  addGrenades(n: number) { this.grenades = Math.min(GRENADE.max, this.grenades + n); }
  addSecondary(k: SecondaryKind) { this.secondary[k] = Math.min(SECONDARY[k].max, this.secondary[k] + SECONDARY[k].drop); }
  /** At least a starting load, as the server grants after a respawn. */
  restock() {
    for (const k of START) {
      const a = this.ammo[k], short = WEAPONS[k].loaded + WEAPONS[k].reserve - a.mag - a.reserve;
      if (short > 0) a.reserve += short;
    }
    this.reloading = 0;
  }
  addAmmo(k: GunKind, n: number) { const a = this.ammo[k]; a.reserve = Math.min(WEAPONS[k].max, a.reserve + n); }

  /** Every gun and as much of everything as can be carried, for `npm run sandbox`. */
  fill() {
    for (const k of GUNS) { this.take(k); this.ammo[k] = { mag: WEAPONS[k].mag, reserve: WEAPONS[k].max }; }
    this.grenades = GRENADE.max;
    for (const k of Object.keys(SECONDARY) as SecondaryKind[]) this.secondary[k] = SECONDARY[k].max;
    this.reloading = 0; // or one more shell would go into a full shotgun
  }

  /** Takes out a grenade. First its pin is pulled, and a moment later it is thrown. Calls off a reload or a blow, as changing weapon does. */
  toss() {
    const { game } = this, { player } = game;
    if (!player.alive || player.helpless || this.throwing) return;
    if (this.grenades <= 0) { game.audio.click(0, 2600); game.hud.toast('Sem granadas'); return; }
    this.throwT = 0;
    this.reloading = this.due = 0;
    game.audio.hush();
    this.swing = null;
  }

  /** A throw goes on. The grenade flies where the player looks once it leaves the hand, and only then is one less. */
  #throw(dt: number) {
    const { game } = this, { player, camera } = game, before = this.throwT, reached = (t: number) => before < t && this.throwT >= t;
    if (before < GRENADE.leaves) {
      if (!player.alive || player.helpless) { this.throwT = Infinity; return; } // it is kept
      if (player.roll) return; // the view goes head over heels, so it waits
    }
    this.throwT += dt;
    if (reached(PIN)) game.audio.pin();
    if (!reached(GRENADE.leaves)) return;
    this.grenades--;
    _dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (game.online) game.online.toss(player.eye, _dir);
    else game.grenades.toss(player, player.eye, _dir);
    game.audio.toss();
  }

  update(dt: number, input: Input) {
    this.pickT -= dt;
    if (this.pickT <= 0 || !this.game.player.alive || this.game.player.helpless) this.picked = null;
    if (this.throwing) this.#throw(dt);
    this.secondCool -= dt;
    this.cool -= dt;
    this.nextT -= dt;
    for (const k of GUNS) this.waits[k] -= dt;
    this.rest -= dt;
    this.raise = THREE.MathUtils.clamp(this.raise + dt * (handsFull(this.throwT) ? -9 : 4.5), 0, 1);
    this.bloom *= Math.exp(-dt * 7);
    this.kick *= Math.exp(-dt * 13);
    this.flashT -= dt;
    if (!input.fire && !input.stab) this.latch = false;
    if (!input.second && !input.xKey) this.secondLatch = false;
    this.#wind(dt, input);
    if (this.gun) this.#handle(this.gun, dt, input);
    else this.#wield(dt, input);
    this.#pose(dt);
  }

  /** Knife in hand: a blow begins with the click and lands a moment later. Holding the button goes on. */
  #wield(dt: number, input: Input) {
    const { player, audio, hud } = this.game;
    if (this.swing) {
      const { blow } = this.swing, { lands, rate } = KNIFE[blow];
      this.swing.t += dt;
      if (!player.alive) this.swing = null;
      else if (!this.struck && this.swing.t >= lands) { this.struck = true; this.#cut(blow); }
      else if (this.swing.t >= rate) this.swing = null;
    }
    if (!input.stab) this.tired = false;
    if (!player.alive || player.roll || player.helpless || this.throwing || this.latch || this.cool > 0 || this.rest > 0 || !(input.fire || input.stab)) return;
    const weak = player.stamina < KNIFE.stab.energy, blow: Blow = input.stab && !(weak && input.fire) ? 'stab' : 'slash';
    if (blow === 'stab' && weak) { // holding the button stabs as soon as there is enough again
      if (!this.tired) { this.tired = true; audio.click(0, 2600); hud.toast('Cansado demais para a estocada'); }
      return;
    }
    this.swing = { blow, t: 0 };
    this.struck = false;
    this.rest = KNIFE[blow].rate;
    player.stamina -= KNIFE[blow].energy;
    audio.whoosh(blow);
  }

  /** Either button turns the barrels, which then run out by themselves. There has to be something to fire, and both hands for it. */
  #wind(dt: number, input: Input) {
    const { player: p, audio } = this.game, { gun } = this;
    this.spinning = this.#spins && p.alive && !p.roll && !p.helpless && !this.throwing && this.reloading <= 0 && this.raise >= 1 && this.ammo[gun!].mag > 0
      && (input.fire || (input.second && !this.secondLatch));
    this.spin = wind(this.spin, this.spinning, dt);
    if (!this.#spins) return;
    this.turned = (this.turned + this.spin * dt * Math.PI * 2 / (SPIN.barrels * WEAPONS[gun!].rate)) % (Math.PI * 2);
    audio.whirl(null, this.spinning ? 'up' : this.spin > 0 ? 'down' : null, this.spin);
  }
  /** At once and without a sound, when the gun is put away. */
  #stop() { this.spin = 0; this.spinning = false; this.game.audio.whirl(null, null, 0); }

  #handle(gun: GunKind, dt: number, input: Input) {
    const d = WEAPONS[gun], a = this.ammo[gun], p = this.game.player;
    this.rack = Math.min(1, this.rack + dt / this.pace);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        if (d.shells) {
          a.mag++; a.reserve--;
          if (a.mag < d.mag && a.reserve > 0) { this.reloading = d.reload; this.game.audio.reload(gun); }
          else { this.reloading = 0; this.rack = CHAMBER; this.pace = d.rate; this.game.audio.cycle(gun, d.rate, CHAMBER); }
        } else {
          const n = Math.min(magOf(gun, this.extended) - a.mag, a.reserve);
          a.mag += n; a.reserve -= n;
          this.reloading = 0;
        }
      }
    }
    if (this.throwing) return;
    if (!p.alive || p.roll || p.helpless) { this.due = 0; return; }
    const ready = () => this.cool <= 0 && this.waits[gun] <= 0, right = input.second && !this.secondLatch, x = input.xKey && !this.secondLatch, second = secondaryOf(gun);
    if (x && d.x === 'burst') this.#switch();
    if (x && second && ready() && this.secondCool <= 0 && this.reloading <= 0) this.#pull(gun, second); // first, or a held trigger would never leave it a turn
    if (this.due > 0 && this.nextT <= 0) { this.due--; this.nextT = SALVO.gap; this.#fire(gun); }

    const both = right && d.secondary === 'double', click = both || !this.latch;
    if (!ready() || !(both || (input.fire && (d.auto || click)))) return;
    if (a.mag > 0 && (this.reloading <= 0 || d.shells)) {
      if (d.spins && this.spin < 1) return;
      const two = both && a.mag >= DOUBLE.shells, shots = this.bursts ? Math.min(SALVO.shots, a.mag) : 1; // with less in the gun, whatever there is
      this.reloading = 0;
      this.game.audio.hush();
      this.due = shots - 1; this.nextT = SALVO.gap;
      this.pace = costOf(gun, two).rate;
      this.waits[gun] = this.pace * shots;
      this.#fire(gun, two);
    } else if (a.mag <= 0 && this.reloading <= 0) {
      if (a.reserve > 0) this.reload();
      else if (click) { this.game.audio.click(0, 2600); this.game.hud.toast('Sem munição'); }
    } else return;
    if (both) this.secondLatch = true; else this.latch = true;
  }

  /** From single shots to bursts, or back. */
  #switch() {
    this.secondLatch = true;
    this.burst = !this.burst;
    this.game.audio.click(0, this.burst ? 2400 : 1700, 0.16);
    this.game.hud.toast(this.burst ? 'Rajada' : 'Tiro único');
  }

  /** From the eye in `_o` towards what is under the crosshair in `_base`, up to `range` away. */
  #aim(range: number) {
    const { camera, player, world, zombieView } = this.game;
    // Aim along the crosshair, then shoot from the character towards that point. In third
    // person this ignores whatever lies between the camera and the character's back.
    _dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _o.copy(camera.position);
    const skip = Math.max(0, _p.subVectors(player.eye, _o).dot(_dir));
    _o.addScaledVector(_dir, skip);
    const wall = world.raycast(_o, _dir, range);
    const flesh = zombieView.hitTest(_o, _dir, wall ? wall.distance : range);
    _aim.copy(_o).addScaledVector(_dir, flesh ? flesh.dist : wall ? wall.distance : range);
    _o.copy(player.eye);
    _base.subVectors(_aim, _o).normalize();
    if (_base.dot(_dir) < 0.5) _base.copy(_dir); // target closer than the shoulder
  }

  /** The blow counts once the server says so, but should be felt now. */
  #blood({ hit, end, dir }: Pellet) {
    const { game } = this;
    if (!hit || !game.online) return;
    game.fx.burst(end, { n: hit.head ? 9 : 5, color: BLOOD[hit.type], speed: 2.6, size: 0.055, dir });
    game.zombieView.flash(hit.id);
  }
  /** Single player only: online, the server counts. */
  #count({ head, kills }: Outcome, knife = false) {
    for (const k of kills) this.game.onKill(k.zombie, k.head);
    this.landed(head, kills.length > 0, knife);
  }

  #cut(blow: Blow) {
    const { game } = this, { player, world, zombieView, fx, audio } = game, d = KNIFE[blow];
    this.#aim(d.reach);
    const cut: Cut = { blow, origin: _o, dir: _base }, hitTest: HitTest = (o, dir, far) => zombieView.hitTest(o, dir, far);
    const draw = (touch: Pellet) => {
      this.#blood(touch);
      if (touch.hit) this.kick = Math.min(2.4, this.kick + d.kick);
      else { fx.burst(touch.end, { n: 4, color: '#ffd9a0', speed: 2.2, size: 0.03, life: 0.3 }); audio.click(0, 3600, 0.22); }
    };
    if (game.online) {
      const touch = castCut(cut, world, hitTest);
      if (touch) draw(touch);
      game.online.cut(cut);
    } else {
      const result = landCut(cut, world, hitTest, game.horde, player, draw);
      game.ball.struck(_o, _base, d.reach, BALL.cut, undefined, 0.25);
      if (result) this.#count(result, true);
    }
    player.recoil += d.kick;
  }

  /** @param two shells at once */
  #fire(kind: GunKind, two = false) {
    const { game } = this, { player, world, zombieView, fx, audio } = game;
    const d = WEAPONS[kind], { rounds, kick } = costOf(kind, two);
    this.ammo[kind].mag -= rounds;
    this.rack = 0;
    game.stats.shots++;
    this.#aim(d.range);

    const gun = player.tp > 0.5 ? this.tp[kind] : this.fp[kind];
    gun.userData.muzzle.getWorldPosition(_muzzle);

    const shot: Shot = { weapon: kind, origin: _o, dir: _base, spread: this.spread, seed: Math.floor(Math.random() * 2 ** 32), two };
    const hitTest: HitTest = (o, dir, far) => zombieView.hitTest(o, dir, far);
    const draw = (pellet: Pellet) => {
      const { i, end, hit, wall } = pellet;
      if (i % 2 === 0) fx.tracer(gun.userData.muzzle, end);
      this.#blood(pellet);
      if (hit || !wall) return;
      if (look.plain) fx.burst(end, { n: d.pellets > 1 ? 2 : 4, color: '#cdbf9f', speed: 1.8, size: 0.04, life: 0.45 });
      else this.#strike(pellet, d.pellets > 1);
    };
    if (game.online) {
      castShot(shot, world, hitTest, draw);
      game.online.shoot(shot);
    } else {
      const result = fireShot(shot, world, hitTest, game.horde, player, (p) => { draw(p); game.ball.struck(_o, p.dir, p.dist, BALL.shot); });
      if (result) { game.stats.hits++; this.#count(result); }
    }

    fx.muzzleFlash(_muzzle, two ? 2.6 : d.pellets > 1 ? 1.7 : 1, !d.spins || this.ammo[kind].mag % 3 === 0);
    this.flashT = 0.045;
    _dir.set(0, 0, -1).applyQuaternion(game.camera.quaternion);
    for (let i = 0; i < (d.pellets > 1 ? 4 * rounds : d.spins ? 1 : 2); i++) game.air.puff(_p.copy(_muzzle).addScaledVector(_dir, 0.12 + i * 0.1), { dark: 0.25, thick: 0.2, size: 0.07, grow: 0.5, life: 0.9, up: 0.25, spread: 0.04 });
    // It throws the cartridge out by itself, or the pump or bolt does so a moment later.
    const { eject } = gun.userData;
    if (eject) this.shells.throw(eject.getWorldPosition(_p), game.camera, false, true);
    else if (!CYCLE[kind]) this.shells.throw(player.tp > 0.5 ? _muzzle : _p.copy(_muzzle).addScaledVector(_dir, -0.16), game.camera, false);
    else setTimeout(() => { for (let i = 0; i < rounds; i++) this.shells.throw(_p.copy(game.camera.position).addScaledVector(_dir.set(0.12, -0.1, -0.35).applyQuaternion(game.camera.quaternion), 1), game.camera, kind === 'shotgun'); }, 420 * this.pace / d.rate);
    this.bloom = Math.min(0.045, this.bloom + d.bloom);
    this.kick = Math.min(2.4, this.kick + kick);
    player.recoil += kick;
    player.pitch = Math.min(1.45, player.pitch + kick * 0.007);
    player.yaw += (Math.random() - 0.5) * kick * 0.008;
    audio.shot(kind, null, two);
  }

  /** The second trigger of a gun: one round for each click. */
  #pull(gun: GunKind, kind: SecondaryKind) {
    const { game } = this, { player, fx, audio } = game, d = SECONDARY[kind];
    this.secondLatch = true;
    if (this.secondary[kind] <= 0) { audio.click(0, 2600); game.hud.toast(`Sem ${d.plural}`); return; }
    this.secondary[kind]--;
    this.secondCool = d.rate;
    this.cool = Math.max(this.cool, 0.3);
    this.#aim(WEAPONS[gun].range);
    if (game.online) game.online.second(gun, _o, _base); // the server lets it fly
    else d.pull(game, player, _o, _base);

    fx.muzzleFlash(this.mouth(_muzzle), 0.8);
    _dir.set(0, 0, -1).applyQuaternion(game.camera.quaternion);
    for (let i = 0; i < 5; i++) game.air.puff(_p.copy(_muzzle).addScaledVector(_dir, 0.1 + i * 0.1), { dark: 0.2, thick: 0.3, size: 0.1, grow: 0.7, life: 1, up: 0.25, spread: 0.05 });
    this.kick = Math.min(2.4, this.kick + d.kick);
    player.recoil += d.kick;
    player.pitch = Math.min(1.45, player.pitch + d.kick * 0.007);
    audio.second(kind);
  }

  /** Where the rounds of the second trigger leave the gun in hand. */
  mouth(out: THREE.Vector3) {
    const { player } = this.game;
    if (!this.gun) return out.copy(player.eye);
    const { second, muzzle } = (player.tp > 0.5 ? this.tp : this.fp)[this.gun].userData;
    return (second ?? muzzle).getWorldPosition(out);
  }

  /** The grenade in the hand that throws it. */
  get held() { return this.game.player.tp > 0.5 ? this.game.player.grenade : this.thrower.grenade; }

  /** What a shot does to what it hits, by what that is made of. */
  #strike({ end, dir, wall }: Pellet, many: boolean) {
    const { fx, world, stains, air } = this.game, n = wall!.face!.normal.clone(), what = world.surfaceAt(end, dir), k = many ? 0.5 : 1, num = (x: number) => Math.ceil(x * k);
    if (n.dot(dir) > 0) n.negate();
    if (what === 'metal') {
      fx.burst(end, { n: num(9), color: '#ffb858', shine: 7, speed: 4, size: 0.013, life: 0.35, dir: n });
      stains.add('hole', end, n, 0.07, '#8d8f92');
    } else if (what === 'wood') {
      fx.burst(end, { n: num(8), color: '#8a5a30', speed: 2.6, size: 0.035, life: 0.7, dir: n });
      stains.add('chip', end, n, 0.13, '#a9753f', 1.7);
    } else if (what === 'leaf') fx.burst(end, { n: num(6), color: '#4f7a32', speed: 1.4, size: 0.05, life: 1, gravity: 4, dir: n });
    else {
      fx.burst(end, { n: num(5), color: '#cdbf9f', speed: 1.8, size: 0.03, life: 0.45, dir: n });
      air.puff(end, { dark: 0.1, thick: many ? 0.22 : 0.4, size: 0.14, grow: 0.9, life: 0.8, up: 0.2, spread: 0.05 });
      stains.add('hole', end, n, 0.12, '#5d574e');
    }
  }

  /** Feedback for an attack that hit. */
  landed(head: boolean, kill: boolean, knife = false) {
    this.game.hud.hitmarker(head, kill);
    this.game.audio.hit(head, knife);
  }

  #pose(dt: number) {
    const p = this.game.player, { gun } = this;
    const { exploring } = this.game;
    this.view.visible = !exploring && p.tp < 0.4 && p.alive && !this.game.storyView?.filming && !(this.#scope && p.aim > 0.8); // at the eye it would fill the picture, also on the way back
    for (const n of GUNS) this.fp[n].visible = this.tp[n].visible = n === gun && !exploring;
    this.knife.visible = !gun;
    p.knife.visible = !gun && !handsFull(this.throwT) && p.posture.now === 'stand';
    p.grenade.visible = this.throwT < GRENADE.leaves;
    p.grenade.userData.pin.visible = this.throwT < PIN;
    poseHands(this.thrower, this.throwT);
    if (gun && this.reloading > 0) this.stage = 1 - this.reloading / WEAPONS[gun].reload;
    this.work = THREE.MathUtils.clamp(this.work + (this.reloading > 0 ? dt : -dt) * 6, 0, 1);
    const work = THREE.MathUtils.smoothstep(this.work, 0, 1), held = gun ? Math.max(work, at(CYCLE[gun]?.tilt, this.rack) * 0.5) : 0;
    const g = gun ? this.fp[gun] : this.knife, aim = gun ? p.aim * (1 - work) : 0;
    const bob = Math.min(1, p.gait / 5) * (1 - aim * 0.85);
    const [hx, hy, hz] = HIP[this.current], [sx, sy, sz] = SIGHT[gun ?? 'pistol'], { p: [wx, wy, wz], r: [rx, ry, rz] } = WORK[gun ?? 'pistol']; // the knife uses neither
    const run = p.sprinting && this.reloading <= 0 ? 1 : 0;
    this.run = lerp(this.run, run, 1 - Math.exp(-dt * 10));

    const up = held * (1 - aim), lift = 1 - this.raise;
    g.position.set(
      lerp(hx, sx, aim) + wx * up + Math.sin(p.phase) * 0.012 * bob - this.run * 0.05 + this.swayX,
      lerp(hy, sy, aim) + wy * up - Math.abs(Math.cos(p.phase)) * 0.014 * bob - lift * lift * 0.35 - this.run * 0.05 + this.swayY + (p.onGround ? 0 : 0.012),
      lerp(hz, sz, aim) + wz * up + this.kick * 0.045,
    );
    g.rotation.set(this.kick * 0.075 + rx * up - lift * 0.8 - this.run * 0.3, this.run * 0.65 + ry * up, rz * up + this.run * 0.15);
    // The gun is heavy: it lags behind a turn, swings past, and settles.
    if (dt > 0) {
      const dx = THREE.MathUtils.clamp(p.yaw - this.#look.x, -0.3, 0.3), dy = THREE.MathUtils.clamp(p.pitch - this.#look.y, -0.3, 0.3), loose = 1 - aim * 0.75;
      this.#look.set(p.yaw, p.pitch);
      this.#turn.x = THREE.MathUtils.clamp(this.#turn.x - dx * 0.45, -0.16, 0.16); this.#turn.y = THREE.MathUtils.clamp(this.#turn.y - dy * 0.45, -0.12, 0.12);
      for (const axis of ['x', 'y'] as const) { this.#spin[axis] += (-this.#turn[axis] * 190 - this.#spin[axis] * 17) * dt; this.#turn[axis] += this.#spin[axis] * dt; }
      const t = this.game.time, breath = 1 - bob;
      g.rotation.y += this.#turn.x * loose + Math.sin(t * 0.9) * 0.006 * breath * loose;
      g.rotation.x += this.#turn.y * loose + Math.sin(t * 1.4) * 0.007 * breath * loose;
      g.rotation.z += (this.#turn.x * 0.7 + Math.sin(p.phase) * 0.022 * bob) * loose;
      g.position.x += this.#turn.x * 0.14 * loose; g.position.y += Math.sin(t * 1.4) * 0.0018 * breath;
      this.shells.update(dt);
    }
    this.thrower.group.position.set(Math.sin(p.phase) * 0.012 * bob + this.swayX, -Math.abs(Math.cos(p.phase)) * 0.014 * bob + this.swayY, 0);
    this.swayX *= Math.exp(-dt * 9); this.swayY *= Math.exp(-dt * 9);

    if (!gun) { poseFist(this.fist, this.swing); return; }
    const d = WEAPONS[gun];
    const state = { reload: this.stage, cycle: this.rack, work, loaded: this.ammo[gun].mag > 0 };
    for (const shape of [this.fp[gun], this.tp[gun]]) {
      handle(shape, gun, state, shape === g ? this.hands[gun] : undefined);
      const { slide, star, spinner } = shape.userData;
      if (spinner) spinner.rotation.z = this.turned;
      if (gun === 'pistol') slide.position.z = Math.max(slide.position.z, Math.min(0.045, this.kick * 0.09));
      star.visible = this.flashT > 0;
      if (star.visible) { star.rotation.z = Math.random() * 3; star.scale.setScalar((d.pellets > 1 ? 1.6 : 1) * (0.8 + Math.random() * 0.5)); }
    }
  }

  sway(dx: number, dy: number) {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00012, -0.03, 0.03);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00012, -0.03, 0.03);
  }
}
