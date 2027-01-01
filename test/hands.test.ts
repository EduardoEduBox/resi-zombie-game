import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { Collision } from '../src/sim/collision.ts';
import { CHANGE, DOUBLE, GRENADE, GUNS, KNIFE, ORDER, SALVO, SECONDARY, SPIN, WEAPONS, rightOf, type Blow, type GunKind, type SecondaryKind, type WeaponKind } from '../src/sim/weapons.ts';
import { ROLL } from '../src/sim/roll.ts';

interface Body { stamina: number; aim: number; pitch: number; pos: THREE.Vector3; held: number; readonly helpless: boolean; seize(by: number): void; daze(seconds: number): void; feel(amount: number, from: null, knock: number, lift?: number): void; reset(x: number, z: number): void; update(dt: number, input: object): void; updateCamera(camera: THREE.Camera, dt: number): void }
interface Arms {
  ammo: Record<GunKind, { mag: number; reserve: number }>; reloading: number; rack: number;
  readonly aims: boolean; readonly bursts: boolean; readonly aiming: boolean; readonly scoped: boolean; readonly current: WeaponKind; readonly picked: WeaponKind | null;
  cycle(n: number): void; confirm(): boolean; reach(slot: number): void;
  secondary: Record<SecondaryKind, number>;
  spin: number; readonly spinning: boolean; readonly spread: number;
  grenades: number; readonly throwing: boolean; toss(): void; take(k: GunKind): void; fill(): void; select(k: WeaponKind): void; reload(): void; update(dt: number, input: object): void;
}
const files = ['../src/player.ts', '../src/weapons.ts']; // in variables, because the types behind them need a browser and these files are checked without
const [{ Player }, { Weapons }] = await Promise.all(files.map((f) => import(f))) as [{ Player: new (game: object) => Body }, { Weapons: new (game: object) => Arms }];

let map: Collision;
before(() => { map = loadMap(); });

const STEP = 1 / 60;
/** The player of the browser with a weapon in hand, stepped as `Game.step` does, without a browser and without zombies. */
function setup(weapon: WeaponKind) {
  const none = () => { }, blows: Blow[] = [], toasts: string[] = [], launched: THREE.Vector3[] = [], thrown: THREE.Vector3[] = [], pins: number[] = [], whirls: (string | null)[] = [], held = { fire: false, aim: false, sprint: false, roll: false, move: false, x: false };
  const camera = new THREE.PerspectiveCamera(75, 16 / 9);
  const game = {
    scene: new THREE.Scene(), camera, world: Object.assign(map, { surfaceAt: () => 'concrete' }), obstacles: [], air: { puff: none }, stains: { add: none }, picture: { hurt: 0 }, online: null, time: 0, settings: { fov: 75 }, input: held, stats: { shots: 0, hits: 0 },
    hud: { warn: none, hurt: none, hitmarker: none, toast: (s: string) => { toasts.push(s); } },
    audio: { step: none, click: none, reload: none, cycle: none, hush: none, shot: none, second: none, whirl: (_who: null, phase: string | null) => { if (phase !== (whirls.at(-1) ?? null)) whirls.push(phase); }, pin: () => { pins.push(thrown.length); }, toss: none, whoosh: (b: Blow) => { blows.push(b); } },
    fx: { burst: none, tracer: none, muzzleFlash: none }, zombieView: { hitTest: () => null }, horde: { get: none }, ball: { struck: none },
    grenades: { launch: (_by: object, _from: THREE.Vector3, dir: THREE.Vector3) => { launched.push(dir.clone()); }, toss: (_by: object, _from: THREE.Vector3, dir: THREE.Vector3) => { thrown.push(dir.clone()); } },
  };
  const player = new Player(game), weapons = new Weapons(Object.assign(game, { player }));
  Object.assign(game, { weapons });
  const { nav, home } = map;
  player.reset(nav.cellX(home), nav.cellZ(home));
  const run = (seconds: number, over: Partial<typeof held> = {}) => {
    Object.assign(held, { fire: false, aim: false, sprint: false, roll: false, move: false, x: false }, over);
    for (let t = 0; t < seconds - 1e-6; t += STEP) {
      const input = { x: 0, z: held.sprint || held.move ? -1 : 0, jump: false, roll: held.roll, sprint: held.sprint, fire: held.fire, aim: weapons.aiming, second: held.aim && weapons.current !== 'knife' && !weapons.aims, xKey: held.x, stab: held.aim && weapons.current === 'knife' };
      player.update(STEP, input);
      player.updateCamera(camera, STEP);
      weapons.update(STEP, input);
    }
  };
  if (weapon !== 'knife') weapons.take(weapon);
  weapons.select(weapon);
  run(1);
  return { game, player, camera, weapons, blows, toasts, launched, thrown, pins, whirls, run };
}

test('guns do not fire or use ammunition during a roll, but work afterwards', () => {
  for (const kind of GUNS) {
    const { weapons, run } = setup(kind), before = weapons.ammo[kind].mag;
    run(ROLL.duration / 2, { move: true, roll: true, fire: true });
    assert.equal(weapons.ammo[kind].mag, before, kind);
    run(ROLL.duration, { move: true });
    if (WEAPONS[kind].spins) run(SPIN.up + STEP, { aim: true });
    run(STEP, { fire: true });
    assert.equal(weapons.ammo[kind].mag, before - 1, kind);
  }
});

test('the minigun fires once its barrels turn at full speed, and ever more precisely until then', () => {
  const { weapons, player, whirls, run } = setup('minigun'), { mag, rate } = WEAPONS.minigun, wide = weapons.spread;
  let last = wide;
  for (let t = 0; t < SPIN.up - 0.2; t += 0.2) { run(0.2, { fire: true }); assert.ok(weapons.spread < last && !weapons.aiming); last = weapons.spread; }
  assert.equal(weapons.ammo.minigun.mag, mag, 'not a shot before');
  run(0.2 + STEP, { fire: true });
  assert.ok(weapons.ammo.minigun.mag < mag && weapons.spread < wide / 2 && player.aim > 0);
  const had = weapons.ammo.minigun.mag;
  run(1, { fire: true });
  assert.ok(had - weapons.ammo.minigun.mag > 0.8 / rate, 'then without a break');
  run(SPIN.down / 2);
  assert.ok(weapons.spin > 0 && weapons.spin < 1 && weapons.spread > last, 'whoever lets go loses it');
  const left = weapons.ammo.minigun.mag;
  run(SPIN.up / 4, { fire: true });
  assert.equal(weapons.ammo.minigun.mag, left);
  run(SPIN.up / 2, { fire: true });
  assert.ok(weapons.ammo.minigun.mag < left, 'but does not begin anew while they still turn');
  run(SPIN.down + STEP);
  assert.deepEqual([weapons.spin, whirls], [0, ['up', 'down', 'up', 'down', null]]);
});

test('the right button turns the barrels without a shot, and the left one then fires at once', () => {
  const { weapons, run } = setup('minigun'), { mag } = WEAPONS.minigun;
  run(SPIN.up + 1, { aim: true });
  assert.deepEqual([weapons.spin, weapons.ammo.minigun.mag], [1, mag]);
  run(STEP, { aim: true, fire: true });
  assert.equal(weapons.ammo.minigun.mag, mag - 1);
  run(1, { aim: true });
  assert.deepEqual([weapons.spin, weapons.ammo.minigun.mag], [1, mag - 1], 'and they go on turning after it');
  weapons.reload();
  run(STEP * 2, { aim: true, fire: true });
  assert.ok(weapons.reloading > 0 && !weapons.spinning, 'not with a hand on the drum');
  weapons.select('pistol');
  assert.equal(weapons.spin, 0);
});

test('the minigun slows down whoever carries it, and more so while its barrels turn', () => {
  const far = (weapon: GunKind, over: object) => { const { player, run } = setup(weapon), from = player.pos.clone(); run(0.7, { move: true, ...over }); return player.pos.distanceTo(from); };
  const pistol = far('pistol', {}), carried = far('minigun', {}), turning = far('minigun', { aim: true });
  assert.ok(carried < pistol * 0.8 && turning < carried * 0.8, `${pistol}, ${carried}, ${turning}`);
  assert.ok(far('minigun', { sprint: true }) < far('pistol', { sprint: true }) * 0.8);
});

test('the rifle hits harder than the SMG, and is harder to hold down', () => {
  const { rifle, smg } = WEAPONS, climb = (kind: GunKind, seconds: number) => { const { player, run } = setup(kind), from = player.pitch; run(seconds, { fire: true }); return player.pitch - from; };
  assert.ok(rifle.damage > smg.damage && rifle.auto);
  for (const seconds of [STEP, 1]) assert.ok(climb('rifle', seconds) > climb('smg', seconds) * 1.3, `after ${seconds} s`);
});

test('the sandbox gives every gun with all it can hold, also in the middle of a reload', () => {
  const { weapons, run } = setup('shotgun'), full = Object.fromEntries(GUNS.map((k) => [k, { mag: WEAPONS[k].mag, reserve: WEAPONS[k].max }]));
  weapons.ammo.shotgun.mag = 1;
  weapons.reload();
  run(WEAPONS.shotgun.reload / 2);
  weapons.fill();
  run(WEAPONS.shotgun.reload * 2);
  assert.deepEqual([weapons.ammo, weapons.grenades, weapons.secondary.launcher], [full, GRENADE.max, SECONDARY.launcher.max]);
});

test('without the energy there is no stab, but still a slash', () => {
  const { player, blows, toasts, run } = setup('knife');
  player.stamina = KNIFE.stab.energy / 2;
  run(STEP, { aim: true });
  assert.deepEqual([blows.length, toasts.length], [0, 1], 'and the player hears why');
  run(STEP, { aim: true, fire: true });
  assert.deepEqual(blows, ['slash']);
  run(3, { aim: true });
  assert.equal(blows[1], 'stab', 'holding the button stabs once there is enough');
  assert.equal(toasts.length, 1, 'told once per press');
});

test('whoever keeps stabbing gets slower and cannot run away', () => {
  const { player, blows, run } = setup('knife'), pace = (seconds: number) => { const had = blows.length; run(seconds, { aim: true }); return blows.length - had; };
  const fresh = pace(KNIFE.stab.rate * 3), later = (pace(20), pace(KNIFE.stab.rate * 6) / 2);
  assert.ok(fresh >= 3 && later < fresh, `${fresh} at first, ${later} later`);
  assert.ok(blows.every((b) => b === 'stab'));
  player.stamina = KNIFE.stab.energy;
  run(STEP, { aim: true });
  const { stamina } = player;
  run(STEP * 5, { sprint: true });
  assert.ok(player.stamina > stamina, 'too tired to sprint right after');
});

test('nobody aims with the sniper while reloading or working the bolt', () => {
  const { player, weapons, run } = setup('sniper'), { reload, rate, mag } = WEAPONS.sniper;
  run(1, { aim: true });
  assert.ok(weapons.scoped && player.aim > 0.99);

  run(STEP, { aim: true, fire: true });
  assert.equal(weapons.ammo.sniper.mag, mag - 1);
  assert.deepEqual([weapons.aiming, weapons.scoped], [false, false], 'out of the sight with the shot');
  run(rate - 0.1, { aim: true });
  assert.ok(!weapons.aiming && player.aim < 0.01, 'until the bolt is closed');
  run(0.6, { aim: true });
  assert.ok(weapons.scoped && player.aim > 0.99, 'holding the button aims again');

  weapons.reload();
  run(reload - 0.1, { aim: true });
  assert.ok(weapons.reloading > 0 && !weapons.aiming && !weapons.scoped && player.aim < 0.01, 'nor during a reload');
  run(0.6, { aim: true });
  assert.ok(weapons.scoped && weapons.ammo.sniper.mag === mag);
});

test('a gun without a telescopic sight still aims while it is reloaded', () => {
  for (const kind of GUNS.filter((k) => !WEAPONS[k].scope && rightOf(k) === 'aim')) {
    const { weapons, run } = setup(kind);
    weapons.ammo[kind].mag = 1;
    weapons.reload();
    run(STEP, { aim: true });
    assert.ok(weapons.reloading > 0 && weapons.aiming && !weapons.scoped, kind);
  }
});

test('X launches one SMG grenade for each press, where the player looks, and the right button aims', () => {
  const { player, camera, weapons, launched, toasts, run } = setup('smg'), { rate, max } = SECONDARY.launcher, { fov } = camera, full = weapons.ammo.smg.mag;
  run(STEP, { x: true });
  assert.deepEqual([launched.length, toasts.length], [0, 1], 'there is none to begin with, and the player hears so');
  weapons.secondary.launcher = max;
  run(rate * 3, { x: true });
  assert.equal(launched.length, 0, 'the button was held all along');
  run(STEP);
  run(rate * 3, { x: true });
  assert.deepEqual([launched.length, weapons.secondary.launcher], [1, max - 1], 'holding it launches no second one');
  assert.ok(launched[0].dot(camera.getWorldDirection(new THREE.Vector3())) > 0.99);
  assert.ok(!weapons.aiming && player.aim < 1e-6 && Math.abs(camera.fov - fov) < 0.01, 'the view does not move closer');
  assert.equal(weapons.ammo.smg.mag, full, 'the magazine has nothing to do with it');
  for (let i = 0; i < 6; i++) { run(STEP); run(STEP, { x: true }); }
  assert.equal(launched.length, 2, 'clicking faster does not help');
  run(rate, { fire: true });
  run(rate / 2, { fire: true, x: true });
  assert.equal(launched.length, 3, 'also while shooting');
  assert.equal(weapons.secondary.launcher, 0);
  run(1, { aim: true });
  assert.ok(weapons.aiming && camera.fov < fov - 1, 'the right button aims, as with the rifle');
  assert.equal(launched.length, 3, 'and launches nothing');
});

test('the right button aims the pistol and the SMG, and turns nothing on', () => {
  for (const kind of ['pistol', 'smg'] as const) {
    const { player, weapons, launched, run } = setup(kind);
    run(1, { aim: true });
    assert.ok(weapons.aiming && player.aim > 0.9, kind);
    assert.ok(!weapons.bursts && launched.length === 0, kind);
  }
});

test('X turns bursts on and off with the pistol, and one click then fires several rounds', () => {
  const { player, weapons, toasts, run } = setup('pistol'), { mag, rate } = WEAPONS.pistol, load = weapons.ammo.pistol;
  const spent = (seconds: number, over = {}) => { const had = load.mag; run(seconds, over); return had - load.mag; };
  assert.equal(spent(STEP, { fire: true }) + spent(1), 1, 'single shots to begin with');
  assert.equal(spent(1, { x: true }), 0);
  assert.ok(weapons.bursts && !weapons.aiming && player.aim < 1e-6, 'holding X neither aims nor turns it off again');
  assert.equal(toasts.length, 1);
  run(STEP);
  load.mag = mag;
  assert.equal(spent(STEP, { fire: true }), 1);
  assert.equal(spent(SALVO.gap * (SALVO.shots - 1) + STEP * 2), SALVO.shots - 1, 'the others follow by themselves');
  assert.equal(spent(1), 0);
  assert.equal(spent(2, { fire: true }), SALVO.shots, 'holding the trigger fires no second burst');
  run(1);
  load.mag = mag;
  let n = 0;
  for (let t = 0; t < rate * SALVO.shots * 2 - 0.05; t += STEP * 2) n += spent(STEP, { fire: true }) + spent(STEP);
  assert.equal(n, SALVO.shots * 2, 'clicking faster does not help');
  run(1);
  load.mag = SALVO.shots - 1;
  assert.equal(spent(STEP, { fire: true }) + spent(0.5), SALVO.shots - 1, 'whatever is left');
  load.mag = mag;
  assert.equal(spent(STEP, { fire: true }), 1);
  weapons.select('knife');
  assert.equal(spent(1), 0, 'putting the gun away ends a burst');
  weapons.select('pistol');
  run(1);
  assert.ok(weapons.bursts, 'but not the mode');
  run(STEP, { x: true });
  assert.ok(!weapons.bursts);
  assert.equal(spent(STEP, { fire: true }) + spent(1), 1);
});

test('changing how the pistol fires does not stop a sprint, but aiming and shooting do', () => {
  const { player, run } = setup('pistol'), left = (over: object) => { player.stamina = 1; run(0.5, { sprint: true, ...over }); return player.stamina; };
  assert.ok(left({ x: true }) < 0.95);
  assert.equal(left({ aim: true }), 1, 'aiming stops it, as with the rifle');
  assert.equal(left({ fire: true }), 1);
});

test('the right button of the shotgun fires two shells at once, and the next shot takes longer', () => {
  const { game, player, weapons, run } = setup('shotgun'), { mag, rate } = WEAPONS.shotgun, load = weapons.ammo.shotgun;
  const spent = (seconds: number, over = {}) => { const had = load.mag; run(seconds, over); return had - load.mag; };
  assert.ok(DOUBLE.rate > rate);
  load.mag = mag;
  assert.equal(spent(STEP, { aim: true }), DOUBLE.shells);
  assert.deepEqual([game.stats.shots, weapons.aiming, player.aim < 1e-6], [1, false, true], 'as one shot, without aiming');
  assert.equal(spent(DOUBLE.rate - 0.1, { fire: true, aim: true }), 0);
  assert.equal(spent(0.2, { fire: true }), 1);
  assert.equal(spent(rate + 0.1), 0);
  assert.equal(spent(DOUBLE.rate * 2, { aim: true }), DOUBLE.shells, 'one for each click');
  run(STEP);
  load.mag = DOUBLE.shells + 1;
  assert.equal(spent(STEP, { aim: true }), DOUBLE.shells);
  weapons.select('pistol');
  run(CHANGE + 0.05);
  const { pistol } = weapons.ammo, had = pistol.mag;
  run(STEP, { fire: true });
  assert.equal(had - pistol.mag, 1, 'another gun does not have to wait for it');
  weapons.select('shotgun');
  run(CHANGE + 0.05);
  assert.equal(spent(STEP, { fire: true }), 0, 'and does not shorten the wait either');
  run(DOUBLE.rate);
  assert.equal(spent(STEP, { aim: true }), 1, 'the last shell alone');
  run(rate + 0.1);
  run(STEP, { aim: true });
  assert.ok(weapons.reloading > 0, 'an empty gun is reloaded, as with the left button');
});

test('nothing is launched while reloading or rolling, nor by a button still held from another weapon', () => {
  const { weapons, launched, run } = setup('smg');
  weapons.secondary.launcher = 2;
  weapons.ammo.smg.mag = 1;
  weapons.reload();
  run(WEAPONS.smg.reload - 0.1, { x: true });
  assert.equal(launched.length, 0);
  run(0.2, { x: true });
  assert.equal(launched.length, 1, 'holding the button launches once the magazine is in');
  run(SECONDARY.launcher.rate);
  run(ROLL.duration / 2, { move: true, roll: true, x: true });
  assert.equal(launched.length, 1);
  run(ROLL.duration, { move: true });
  weapons.select('pistol');
  run(1);
  weapons.select('smg');
  run(1, { x: true });
  assert.equal(launched.length, 1, 'that click was meant for the pistol');
});

test('the pin is pulled first, and then the grenade flies where the player looks by now', () => {
  const { player, camera, weapons, thrown, pins, toasts, run } = setup('pistol');
  weapons.toss();
  assert.deepEqual([weapons.throwing, toasts.length], [false, 1], 'there is none to begin with, and the player hears so');
  weapons.grenades = 2;
  weapons.toss();
  run(GRENADE.leaves - 0.05);
  assert.deepEqual([pins, thrown.length, weapons.grenades], [[0], 0, 2], 'without its pin, but still in the hand');
  player.pitch = 0.5;
  run(0.1);
  assert.deepEqual([thrown.length, weapons.grenades], [1, 1]);
  assert.ok(thrown[0].dot(camera.getWorldDirection(new THREE.Vector3())) > 0.99);
  for (let t = 0; t < GRENADE.rate * 1.9; t += STEP) { weapons.toss(); run(STEP); }
  assert.deepEqual([thrown.length, weapons.grenades], [2, 0], 'pressing the key faster does not help');
});

test('both hands are needed for it: no shot, blow, aiming or reload until it is over', () => {
  const { player, weapons, thrown, run } = setup('rifle'), { mag } = WEAPONS.rifle;
  weapons.grenades = 2;
  weapons.ammo.rifle.mag = 5;
  weapons.reload();
  run(0.2);
  weapons.toss();
  assert.equal(weapons.reloading, 0, 'a reload is called off');
  run(GRENADE.rate - 0.1, { fire: true, aim: true });
  weapons.reload();
  assert.deepEqual([weapons.ammo.rifle.mag, weapons.reloading, weapons.aiming, thrown.length], [5, 0, false, 1]);
  assert.ok(player.aim < 0.01);
  run(0.3, { fire: true, aim: true });
  assert.ok(weapons.ammo.rifle.mag < 5 && weapons.aiming, 'the buttons are still held');
  weapons.reload();
  run(WEAPONS.rifle.reload + 0.1);
  assert.equal(weapons.ammo.rifle.mag, mag);

  const knife = setup('knife');
  knife.weapons.grenades = 1;
  knife.weapons.toss();
  run(0);
  knife.run(GRENADE.rate - 0.1, { fire: true });
  assert.equal(knife.blows.length, 0);
  knife.run(0.2, { fire: true });
  assert.equal(knife.blows.length, 1);
});

test('during a roll the grenade stays in the hand, and whoever is dazed keeps it', () => {
  const { player, weapons, thrown, run } = setup('pistol');
  weapons.grenades = 2;
  weapons.toss();
  run(GRENADE.leaves - 0.1);
  run(ROLL.duration - 0.1, { move: true, roll: true });
  assert.equal(thrown.length, 0);
  run(0.3);
  assert.equal(thrown.length, 1, 'thrown right after it');
  run(GRENADE.rate);
  weapons.toss();
  run(GRENADE.leaves / 2);
  player.daze(0.2);
  run(GRENADE.rate);
  assert.deepEqual([thrown.length, weapons.grenades, weapons.throwing], [1, 1, false]);
  weapons.toss();
  run(GRENADE.rate);
  assert.equal(weapons.grenades, 0);
});

test('on the horns of a bull, or dazed, the player goes where it goes and cannot fight', () => {
  const { game, player, weapons, run } = setup('pistol'), full = weapons.ammo.pistol.mag, from = player.pos.clone();
  const bull = { id: 7, state: 'charge', pos: from.clone(), yaw: 0 };
  Object.assign(game, { live: { zombies: [bull] }, audio: { ...(game as { audio: object }).audio, hurt() { } } });
  player.seize(bull.id);
  bull.pos.x += 1;
  run(0.2, { fire: true, move: true });
  assert.ok(Math.abs(player.pos.x - bull.pos.x) < 1e-6 && player.pos.z > from.z + 3, 'in front of it');
  player.feel(10, null, 0, 5);
  assert.equal(player.held, -1, 'thrown off, even before the page sees the bull stop');
  run(1.5);
  player.seize(bull.id);
  bull.state = 'recover';
  run(STEP);
  assert.ok(player.held === -1 && !player.helpless, 'let go when it stops');
  assert.equal(weapons.ammo.pistol.mag, full);

  player.daze(0.5);
  run(0.4, { fire: true });
  assert.equal(weapons.ammo.pistol.mag, full);
  run(0.3, { fire: true });
  assert.ok(weapons.ammo.pistol.mag < full);
});

test('the wheel takes the next weapon that is found, at once', () => {
  const { weapons, run } = setup('pistol');
  weapons.cycle(1);
  assert.deepEqual([weapons.picked, weapons.current], [null, 'knife'], 'round to the first one, past the guns that are missing');
  weapons.cycle(-1);
  assert.equal(weapons.current, 'pistol');

  weapons.fill();
  const seen = ORDER.map(() => { weapons.cycle(1); return weapons.current; });
  assert.deepEqual(seen, [...ORDER.slice(2), ORDER[0], ORDER[1]], 'slot by slot, round and round');
  weapons.cycle(-1);
  assert.equal(weapons.current, 'knife');
  run(5);
  assert.equal(weapons.current, 'knife', 'nothing to wait for');
});

test('the gun in hand is the one that fires, and the one left behind keeps its magazine', () => {
  const { weapons, run } = setup('smg');
  weapons.cycle(-1);
  assert.equal(weapons.current, 'pistol');
  run(1, { fire: true });
});

test('a number key marks the weapon of its slot, and a click takes it', () => {
  const { weapons } = setup('pistol');
  weapons.fill();
  ORDER.forEach((k, i) => { weapons.reach(i + 1); assert.equal(weapons.picked, k, k); });
  weapons.reach(ORDER.indexOf('knife') + 1);
  assert.ok(weapons.confirm());
  assert.equal(weapons.current, 'knife');
});

test('a weapon that is not found yet can only be told so by its number key', () => {
  const { weapons, toasts } = setup('pistol'), key = ORDER.indexOf('smg') + 1;
  weapons.reach(key);
  assert.deepEqual([weapons.picked, toasts.length], [null, 1]);
  weapons.take('smg');
  weapons.reach(key);
  assert.equal(weapons.picked, 'smg');
  assert.equal(toasts.length, 1, 'no more news once it is found');
});
