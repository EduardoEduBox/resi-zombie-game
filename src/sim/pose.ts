import * as THREE from 'three';
import { Rig } from '../characters.ts';
import { lasts, makePose, mix, offset, read, sample, wear, type Mover } from './moves.ts';
import { LAPS, TYPES, type ZombiePose, type ZombieType } from './types.ts';
import { clamp, lerp } from './util.ts';
import type { Hit } from './weapons.ts';

// A zombie's pose is a pure function of its state, so the server can rebuild exactly what a
// player saw when they pulled the trigger.

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), onRay = new THREE.Vector3(), ray = new THREE.Ray(), _q = new THREE.Quaternion();

/** Height of the middle of a body lying down, for those not as thin as a walker. */
const LYING: Partial<Record<ZombieType, number>> = { bloater: 0.5, brute: 0.6 };
/** How far from its middle anything of a zombie can be, squared and for a scale of 1. A bull rears up higher than others. */
const BROAD: Partial<Record<ZombieType, number>> = { bull: 11 };

/** From 0 to 1 while t goes from a to b, without a jolt at either end. */
const ease = (t: number, a: number, b: number) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** Up to 1 and down again. */
const span = (t: number, a: number, b: number, c: number, d: number) => ease(t, a, b) * (1 - ease(t, c, d));
/** How often the legs of each go round before its walk repeats, and how many walks of its own it has. */
const WALKS: Record<Mover, [laps: number, characters: number]> = { walker: [6, 4], runner: [6, 1], bloater: [3, 1], brute: [6, 1], bull: [1, 1] };
/** How deep in the ground one lies that is about to claw its way out, more than a thin one. */
const DEEP: Record<Mover, number> = { walker: 0.15, runner: 0.25, bloater: 0.85, brute: 0.8, bull: 2 };

/** Getting over the low wall of the court: how many seconds it takes each, and by how much the feet are lifted. */
export const VAULT: Record<ZombieType, { lasts: number; lift: number }> = {
  walker: { lasts: 1.7, lift: 0.36 }, runner: { lasts: 0.62, lift: 0.8 }, bloater: { lasts: 2.3, lift: 0.4 }, flyer: { lasts: 0.8, lift: 0.95 }, brute: { lasts: 1.15, lift: 0.42 }, bull: { lasts: 1, lift: 0 }, // the Bull walks around
};

const base = makePose(), other = makePose(), held = makePose();

/**
 * Most of what zombies do is recorded (`moves.ts`), and the pose is a mix of what it does and of how it walks or stands.
 * What is not recorded is worked out by `makeshift`, and so is everything harpies do.
 */
export function poseZombie(rig: Rig, z: ZombiePose, time: number) {
  const { type: kind, t, state } = z;
  if (kind === 'flyer' && state === 'vault') { poseZombie(rig, { ...z, state: 'chase' }, time); return; }
  if (kind === 'flyer') { makeshift(rig, z, time); if (state !== 'spawn' && state !== 'dead') flutter(rig, z, time); return; }
  if (state === 'dead') { straighten(rig); makeshift(rig, z, time); return; }

  // How it walks, or stands
  const amt = clamp(z.gait / z.speed, 0, 1), [laps, characters] = WALKS[kind], own = z.id % characters, lap = z.phase / (Math.PI * 2 * laps);
  const walk = `walk${own}` as 'walk0', idle = `idle${own}` as 'idle0', run = state === 'charge' ? 1 : amt;
  if (run < 1) { sample(base, kind, idle, time + z.id * 0.37); if (run > 0) mix(base, sample(other, kind, walk, lap * lasts(kind, walk)), run); }
  else sample(base, kind, walk, lap * lasts(kind, walk));

  let sunk = 0;
  /** Lets something else than walking show, by a share of k. */
  const act = (k: number) => mix(base, held, k);
  /** The same for what is not recorded. */
  const old = (k: number) => { straighten(rig); makeshift(rig, z, time); read(rig, held); straighten(rig); act(k); };
  if (state === 'spawn') {
    sunk = (1 - ease(t, 0, 0.45)) * DEEP[kind];
    if (kind !== 'bull') { sample(held, kind, 'rise', t); act(1 - ease(t, 0.85, 1.08)); }
  } else if (state === 'vault') {
    const s = t / VAULT[kind].lasts;
    straighten(rig); vault(rig, kind, s, z.id); read(rig, held); straighten(rig);
    act(span(s, 0, 0.14, 0.84, 1));
  } else if (kind === 'walker') {
    if (state === 'claw') { sample(held, kind, `claw${own}` as 'claw0', t); act(span(t, 0, 0.1, 0.72, 0.95)); }
  } else if (kind === 'runner') {
    if (state === 'crouch') { sample(held, kind, 'crouch', t); act(ease(t, 0, 0.1)); }
    else if (state === 'leap') { sample(held, kind, 'leap', t); act(1); }
    else if (state === 'recover') { sample(held, kind, 'recover', t); act(1 - ease(t, 0.42, 0.65)); }
    else if (state === 'scratch') old(span(t, 0, 0.1, 0.4, 0.55));
  } else if (kind === 'bloater') {
    if (state === 'vomit') { sample(held, kind, 'vomit', t < 1.1 ? t : 1.1 + (t - 1.1) * 1.8); act(span(t, 0, 0.14, 1.32, 1.5)); }
    else if (state === 'slam') old(span(t, 0, 0.15, 1.35, 1.6));
  } else if (kind === 'brute') {
    if (state === 'punch' || state === 'smash') { sample(held, kind, state, t); act(span(t, 0, 0.12, 0.85, 1.15)); }
    else if (state === 'throw') { sample(held, kind, 'throw', t); act(span(t, 0, 0.12, 1.25, 1.5)); }
    else if (state === 'taunt') { sample(held, kind, 'taunt', t); act(span(t, 0, 0.2, 3.1, 3.4)); }
  } else if (state === 'brace') { sample(held, kind, 'brace', t); act(ease(t, 0, 0.12)); }
  else if (state === 'charge') { sample(held, kind, 'brace', 2); act(1 - ease(t, 0, 0.18)); }
  else if (state === 'stomp') { sample(held, kind, 'stomp', t); act(span(t, 0, 0.12, 1.85, 2.1)); }
  else if (state === 'recover') old(span(t, 0, 0.15, 1.05, 1.3));
  wear(rig, base);

  const { root } = rig, s = TYPES[kind].scale * z.size, [up, ahead] = offset(base);
  root.scale.setScalar(s);
  root.rotation.set(0, z.yaw, 0);
  root.position.set(z.pos.x + Math.sin(z.yaw) * ahead * s, z.pos.y + (up - sunk) * s, z.pos.z + Math.cos(z.yaw) * ahead * s);
  if (z.climb && state === 'chase' && kind !== 'bull') {
    const sw = Math.sin(z.phase);
    rig.armL.rotation.set(-2.6 + sw * 0.4, 0, 0.1); rig.armR.rotation.set(-2.6 - sw * 0.4, 0, -0.1); rig.legL.rotation.set(-0.9, 0, 0); rig.shinL.rotation.set(1.2, 0, 0);
  }
  if (rig.rock) carry(rig, rig.rock, state === 'throw' ? t : 0);
}

/** Over a low wall. @param s how much of it is done, from 0 to 1 @param id gives everyone a side, and walkers one of two ways */
function vault(r: Rig, kind: Mover, s: number, id: number) {
  const side = id & 1 ? 1 : -1, own = (((id * 37) % 11) / 11 - 0.5) * 0.3, near = side > 0 ? 'L' : 'R', far = side > 0 ? 'R' : 'L';
  const arm = (w: 'L' | 'R', x: number, out: number, fore: number) => { r[`arm${w}`].rotation.set(x, 0, w === 'L' ? out : -out); r[`fore${w}`].rotation.set(fore, 0, 0); };
  const leg = (w: 'L' | 'R', x: number, out: number, shin: number) => { r[`leg${w}`].rotation.set(x, 0, w === 'L' ? out : -out); r[`shin${w}`].rotation.set(shin, 0, 0); };
  const plant = ease(s, 0, 0.2), on = span(s, 0.18, 0.42, 0.6, 0.86), past = ease(s, 0.5, 0.78), land = span(s, 0.68, 0.84, 0.88, 1), kick = Math.sin(s * 24 + id) * on;
  if (kind === 'runner') { // bounds over it like an animal, off both hands
    const tuck = span(s, 0.1, 0.35, 0.55, 0.85);
    r.hips.rotation.set(0.75 * tuck + 0.35 * land, 0, side * 0.38 * tuck);
    r.torso.rotation.set(0.5 + 0.3 * land, side * 0.25 * tuck, 0);
    r.head.rotation.set(-0.95 * tuck - 0.4, -side * 0.2 * tuck, 0);
    arm('L', -1.5 * plant + 1.9 * past, 0.25, -0.25); arm('R', -1.75 * plant + 1.5 * past, 0.4, -0.35);
    leg(near, -1.9 * tuck - 0.5 * land, 0.5 * tuck, 2.1 * tuck + 0.8 * land); leg(far, -1.35 * tuck - 0.7 * land, 0.25 * tuck, 1.7 * tuck + 1 * land);
  } else if (kind === 'brute') { // one fist on the wall, and the legs swing past it
    r.hips.rotation.set(0.35 * on, side * 0.35 * on, side * 0.75 * on);
    r.torso.rotation.set(0.6 + 0.2 * land, 0, -side * 0.3 * on);
    r.head.rotation.set(-0.5, -side * 0.3 * on, 0);
    arm(far, lerp(-0.7, 0.35, past) * plant - 0.2, 0.2, -0.08); arm(near, -0.7 - 0.9 * on, 0.55 + 0.5 * on, -0.6);
    leg(near, -1.45 * on - 0.5 * land, 0.35 * on, 1.1 * on + 0.8 * land); leg(far, -1.1 * on - 0.3 * land, -0.1 * on, 1.35 * on + 0.6 * land);
  } else if (kind === 'walker' && id % 3 === 0) { // one leg after the other, astride of it for a moment
    const first = span(s, 0.12, 0.36, 0.5, 0.72), second = span(s, 0.45, 0.62, 0.7, 0.9);
    r.hips.rotation.set(0.35 * on, side * 0.5 * on, -side * (0.25 + own) * on);
    r.torso.rotation.set(0.35 + 0.4 * on, -side * 0.35 * on, 0.1);
    r.head.rotation.set(-0.35 * on, 0, 0.25);
    arm(near, -1.15 * plant + 0.6 * past, 0.25, -0.3); arm(far, -1.4 * plant + 1.1 * past, 0.35, -0.15 - 0.3 * on);
    leg(near, -1.65 * first - 0.15 * land, 0.55 * first, 1.15 * first + 0.3 * land); leg(far, 0.45 * first - 0.9 * second, 0.35 * second, 0.35 * first + 1.75 * second);
  } else { // flops onto it, kicks, and topples down the other side
    const fat = kind === 'bloater', lean = fat ? 1.1 : 1.4;
    r.hips.rotation.set(lean * on + 0.25 * land, 0, side * (fat ? 0.45 : 0.2 + own) * on);
    r.torso.rotation.set(0.15 + 0.3 * past * on + 0.35 * land, side * 0.2 * on, 0);
    r.head.rotation.set(-0.55 * on * (1 - past) + 0.3 * land, side * 0.2 * on, 0.15);
    arm('L', -1.35 * plant - 0.75 * past * on + 0.5 * land, fat ? 0.5 : 0.2, -0.45 + 0.3 * past); arm('R', -1.1 * plant - 1.15 * past * on + 0.3 * land, fat ? 0.6 : 0.32, -0.25);
    leg('L', kick * 0.35 - 0.45 * land, 0.12 * on, 0.35 * on + Math.max(0, -kick) * 0.7 + 0.8 * land); leg('R', -kick * 0.4 - 0.75 * land, 0.2 * on, 0.25 * on + Math.max(0, kick) * 0.8 + 1.1 * land);
  }
  r.hips.position.y -= r.dims.hip * 0.2 * land;
}

/** Takes back all that a movement did. */
function straighten(r: Rig) {
  for (const o of [r.torso, r.mid, r.chest, r.belly, r.nape, r.head, r.jaw, r.claviL, r.claviR, r.armL, r.armR, r.foreL, r.foreR, r.handL, r.handR, r.legL, r.legR, r.shinL, r.shinR, r.footL, r.footR, r.neck, r.neck2, r.neck3, r.limb, r.claw, r.tail, r.tail2, r.tail3]) o?.quaternion.identity();
  r.hips.position.set(0, r.dims.hip, r.dims.joints?.hips?.[2] ?? 0);
  r.hips.quaternion.identity();
  r.torso.position.set(0, 0.06, 0);
  r.torso.scale.setScalar(1);
  const { belly } = r;
  if (belly) { belly.position.fromArray(belly.userData.home); belly.scale.setScalar(1); }
}

/** The rock is torn out between both hands, and then lies on the right one. */
function carry(r: Rig, rock: THREE.Object3D, t: number) {
  rock.visible = t > 0.22 && t < 1;
  if (!rock.visible) return;
  r.root.updateMatrixWorld(true);
  const palm = r.handR!.localToWorld(a.set(0, -0.15, 0)), between = r.handL!.localToWorld(b.set(0, -0.15, 0)).lerp(palm, 0.5);
  between.y -= 0.1;
  r.handR!.localToWorld(palm.set(0, -0.62, 0));
  rock.position.copy(r.torso.worldToLocal(between.lerp(palm, ease(t, 0.42, 0.75))));
  rock.rotation.set(t * 2, 0.4, t);
}

/** Numbers between -1 and 1 that hold for a while and then jump to the next: `steps` of them until they repeat. */
function jerks(share: number, steps: number, salt: number) {
  const u = share * steps, i = Math.floor(u), of = (n: number) => { const v = Math.sin((((n % steps) + steps) % steps) * 127.1 + salt * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  return lerp(of(i - 1), of(i), ease(u - i, 0, 0.12));
}
/** A nervous bird: its head jumps from one side to the other, the body rises with every beat, and it screams before it dives. */
function flutter(r: Rig, z: ZombiePose, time: number) {
  const { phase: s, t, state } = z, hov = state === 'chase' ? 1 : state === 'poise' ? 1 - ease(t, 0, 0.2) : 0, share = s / (Math.PI * 2 * LAPS);
  const scream = state === 'poise' ? span(t, 0.05, 0.2, 0.5, 0.62) : 0, dive = state === 'swoop' ? ease(t, 0, 0.15) : 0;
  const glance = jerks(share, 24, 7 + (z.id % 13)), tilt = jerks(share, 24, 8 + (z.id % 11)), sw = Math.sin(s), down = Math.max(0, Math.cos(s)), kick = 0.35 * Math.sin(time * 13 + z.id);
  r.hips.position.y -= hov * sw * 0.09;
  r.hips.rotation.x += hov * 0.1 * Math.cos(s) - scream * 0.35;
  r.torso.rotation.set(0.1 + hov * 0.1 * Math.cos(s + 0.6) - scream * 0.3, hov * glance * 0.1, dive * 0.25 * Math.sin(t * 4));
  r.head.rotation.x += -0.1 + hov * tilt * 0.18 + scream * (-0.35 + Math.sin(t * 70) * 0.06);
  r.head.rotation.y = hov * glance * 0.95; r.head.rotation.z = hov * tilt * 0.6 + scream * Math.sin(t * 70) * 0.08;
  for (const [arm, fore, m] of [[r.armL, r.foreL, 1], [r.armR, r.foreR, -1]] as const) {
    arm.rotation.z = lerp(arm.rotation.z, m * (1.6 + sw * 0.85), hov) + m * scream * (0.15 + Math.sin(t * 60) * 0.06);
    fore.rotation.z = lerp(fore.rotation.z, m * (-0.35 + Math.sin(s - 1.25) * 0.75), hov);
    arm.rotation.x -= hov * down * 0.3;
  }
  r.legL.rotation.x += hov * (-0.35 + kick * 0.6); r.legR.rotation.x += hov * (-0.15 - kick * 0.6);
  r.shinL.rotation.x += hov * kick; r.shinR.rotation.x -= hov * kick;
}

/** Poses worked out from sines alone: all that harpies do, and the few movements of others that are not recorded. */
function makeshift(rig: Rig, z: ZombiePose, time: number) {
  const r = rig, t = z.t, sw = Math.sin(z.phase), cw = Math.cos(z.phase);
  const amt = clamp(z.gait / z.speed, 0, 1);
  const root = r.root;
  root.position.copy(z.pos);
  root.rotation.set(0, z.yaw, 0);
  root.scale.setScalar(TYPES[z.type].scale * z.size);
  const idle = Math.sin(time * 1.7 + z.phase);
  const legs = (s: number, knee: number) => {
    r.legL.rotation.x = -sw * s * amt; r.legR.rotation.x = sw * s * amt;
    r.shinL.rotation.x = Math.max(0, cw) * knee * amt; r.shinR.rotation.x = Math.max(0, -cw) * knee * amt;
  };
  r.legL.rotation.z = r.legR.rotation.z = 0;
  r.hips.position.y = r.dims.hip;

  if (z.type === 'walker') {
    legs(0.5, 0.7);
    r.legR.rotation.x *= 0.6; r.shinR.rotation.x *= 0.4; // drags one foot
    r.hips.position.y -= Math.abs(cw) * 0.03 * amt;
    r.torso.rotation.set(0.16 + idle * 0.03, sw * 0.12, sw * 0.09);
    r.head.rotation.set(0.05, idle * 0.15, 0.22 + idle * 0.05);
    r.armL.rotation.set(-1.35 + sw * 0.12, 0, 0.08); r.armR.rotation.set(-1.1 - sw * 0.14, 0, -0.1);
    r.foreL.rotation.set(-0.2 + idle * 0.1, 0, 0); r.foreR.rotation.set(-0.35, 0, 0);
    if (z.state === 'claw') {
      const w = clamp(t / 0.45, 0, 1), s = clamp((t - 0.45) / 0.13, 0, 1), back = clamp((t - 0.65) / 0.3, 0, 1);
      const x = lerp(lerp(-1.3, -2.7, w), -0.5, s);
      r.armL.rotation.x = r.armR.rotation.x = lerp(x, -1.2, back);
      r.torso.rotation.x = lerp(lerp(0.16, -0.25, w), 0.6, s) * (1 - back) + 0.16 * back;
    }
  } else if (z.type === 'runner') {
    legs(1.05, 1.5);
    const hunch = 0.75;
    r.hips.position.y -= 0.1 + Math.abs(sw) * 0.08 * amt;
    r.torso.rotation.set(hunch + sw * 0.08, sw * 0.2, 0);
    r.head.rotation.set(-hunch + 0.05, -sw * 0.2, Math.sin(time * 9 + z.yaw) * 0.09);
    r.armL.rotation.set(-0.5 + sw * 1.1 * amt, 0, 0.35); r.armR.rotation.set(-0.5 - sw * 1.1 * amt, 0, -0.35);
    r.foreL.rotation.set(-0.7, 0, 0); r.foreR.rotation.set(-0.7, 0, 0);
    const crouch = (k: number) => {
      r.hips.position.y = r.dims.hip - 0.38 * k;
      r.legL.rotation.x = r.legR.rotation.x = -1.25 * k; r.shinL.rotation.x = r.shinR.rotation.x = 1.9 * k;
      r.torso.rotation.x = hunch + 0.3 * k; r.head.rotation.x = -hunch - 0.25 * k;
      r.armL.rotation.x = r.armR.rotation.x = 0.7 * k;
    };
    if (z.state === 'crouch') crouch(clamp(t / 0.25, 0, 1));
    else if (z.state === 'recover') crouch(1 - clamp((t - 0.25) / 0.4, 0, 1));
    else if (z.state === 'leap') {
      r.torso.rotation.x = 1.15; r.head.rotation.x = -1.05;
      r.armL.rotation.set(-2.5, 0, 0.25); r.armR.rotation.set(-2.5, 0, -0.25);
      r.foreL.rotation.x = r.foreR.rotation.x = -0.25;
      r.legL.rotation.x = 0.7; r.legR.rotation.x = 0.35; r.shinL.rotation.x = 0.5; r.shinR.rotation.x = 1;
    } else if (z.state === 'scratch') {
      const s = Math.sin(clamp(t / 0.5, 0, 1) * Math.PI);
      r.armR.rotation.x = -2.2 * s; r.armL.rotation.x = -1.2 * s; r.torso.rotation.y = 0.7 * s;
    }
  } else if (z.type === 'flyer') {
    poseFlyer(r, z, sw, cw, amt);
  } else if (z.type === 'brute') {
    legs(0.65, 0.8);
    poseBrute(r, z, sw, cw, amt, idle);
  } else if (z.type === 'bull') {
    poseBull(r, z, amt, time);
    if (z.state === 'dead') { // on its side; only for those who come too late to see it fall
      const e = clamp(t / 0.55, 0, 1) ** 2;
      root.rotation.z = 1.45 * e;
      root.position.y += 0.6 * e;
      return;
    }
  } else {
    legs(0.35, 0.45);
    r.hips.position.y -= Math.abs(cw) * 0.03 * amt;
    r.torso.rotation.set(0.05, sw * 0.1, sw * 0.1 * amt);
    const breathe = 1 + Math.sin(time * 2.4 + z.speed) * 0.018;
    r.torso.scale.set(breathe, 1, breathe);
    r.head.rotation.set(0.05, 0, idle * 0.08);
    r.armL.rotation.set(-0.15 - sw * 0.25 * amt, 0, 0.42); r.armR.rotation.set(-0.15 + sw * 0.25 * amt, 0, -0.42);
    r.foreL.rotation.set(-0.35, 0, -0.25); r.foreR.rotation.set(-0.35, 0, 0.25);
    if (z.state === 'vomit') {
      const w = clamp(t / 0.8, 0, 1), s = clamp((t - 0.85) / 0.12, 0, 1), back = clamp((t - 1.1) / 0.4, 0, 1);
      const x = lerp(-0.35 * w, 0.45, s) * (1 - back);
      r.torso.rotation.x = x; r.head.rotation.x = x * 1.2;
      r.torso.scale.multiplyScalar(1 + 0.1 * w * (1 - s));
      r.armL.rotation.set(0.5 * w * (1 - back), 0, 0.7); r.armR.rotation.set(0.5 * w * (1 - back), 0, -0.7);
    } else if (z.state === 'slam') {
      const w = clamp(t / 0.75, 0, 1), s = clamp((t - 0.77) / 0.1, 0, 1), back = clamp((t - 1.15) / 0.45, 0, 1);
      const x = lerp(lerp(-0.2, -2.9, w), -0.75, s);
      r.armL.rotation.set(lerp(x, -0.15, back), 0, 0.15); r.armR.rotation.set(lerp(x, -0.15, back), 0, -0.15);
      r.torso.rotation.x = lerp(lerp(0, -0.25, w), 0.75, s) * (1 - back);
      r.hips.position.y -= 0.16 * s * (1 - back);
    }
  }

  if (z.climb && z.state === 'chase' && z.type !== 'bull') { r.armL.rotation.x = -2.6 + sw * 0.4; r.armR.rotation.x = -2.6 - sw * 0.4; r.legL.rotation.x = -0.9; r.shinL.rotation.x = 1.2; }
  if (z.state === 'spawn') { // claws its way out of the ground
    const k = clamp(t / 1.05, 0, 1), e = 1 - (1 - k) ** 2;
    root.position.y -= (1 - e) * 1.9 * r.root.scale.x;
    if (z.type === 'flyer') { r.armL.rotation.z *= e; r.armR.rotation.z *= e; } // wings unfold as it gets up
    else { r.armL.rotation.x = lerp(-2.9, r.armL.rotation.x, e); r.armR.rotation.x = lerp(-2.7, r.armR.rotation.x, e); }
  } else if (z.state === 'dead') {
    const k = clamp(t / 0.55, 0, 1), e = k * k;
    root.rotation.x = z.fall * e * 1.5;
    root.position.y += Math.sin(k * Math.PI) * 0.08 + e * (LYING[z.type] ?? 0.14);
    r.armL.rotation.set(-0.6 * e, 0, 0.9 * e); r.armR.rotation.set(-1.4 * e, 0, -0.7 * e);
    r.legL.rotation.set(-0.3 * e, 0, 0.2 * e); r.legR.rotation.set(0.15 * e, 0, -0.15 * e);
    r.shinL.rotation.x = 0.6 * e;
    if (z.type === 'flyer') { // wings give way at once and end up spread on the ground
      r.hips.rotation.x *= 1 - e; r.torso.rotation.x *= 1 - e; r.head.rotation.x *= 1 - e;
      const flail = Math.sin(t * 26) * 0.35 * (1 - e);
      r.armL.rotation.set(0, 0, lerp(2.4, 1.35, e) + flail); r.armR.rotation.set(0, 0, -lerp(2.4, 1.6, e) + flail);
      r.foreL.rotation.set(0, 0, -0.5); r.foreR.rotation.set(0, 0, 0.2);
    }
  }
}

/** Walks on its knuckles: the arms hang straight down from a body that leans far forward. */
function poseBrute(r: Rig, z: ZombiePose, sw: number, cw: number, amt: number, idle: number) {
  const rock = r.rock!; // every brute has one
  const { t } = z, lean = 0.7 + idle * 0.02, hang = -lean;
  r.hips.position.y -= Math.abs(cw) * 0.05 * amt;
  r.torso.rotation.set(lean, sw * 0.14 * amt, sw * 0.05 * amt);
  r.head.rotation.set(-lean * 0.8, -sw * 0.14 * amt, idle * 0.06);
  r.armL.rotation.set(hang + sw * 0.6 * amt, 0, 0.16); r.armR.rotation.set(hang - sw * 0.6 * amt, 0, -0.16);
  r.foreL.rotation.set(-0.18, 0, -0.1); r.foreR.rotation.set(-0.18, 0, 0.1);
  rock.visible = false;
  if (z.state === 'punch') { // the whole body goes into it
    const w = clamp(t / 0.42, 0, 1), s = clamp((t - 0.42) / 0.12, 0, 1), back = clamp((t - 0.72) / 0.4, 0, 1);
    r.torso.rotation.y = lerp(lerp(0, -0.85, w), 0.8, s) * (1 - back);
    r.torso.rotation.x = lerp(lerp(lean, 0.35, w), 0.75, s);
    r.head.rotation.y = -r.torso.rotation.y * 0.8;
    r.armR.rotation.set(lerp(lerp(lerp(hang, 0.7, w), -1.95, s), hang, back), 0, lerp(-0.16, -0.5, w * (1 - s)));
    r.foreR.rotation.x = lerp(lerp(lerp(-0.18, -1.5, w), -0.05, s), -0.18, back);
    r.armL.rotation.x = lerp(hang, 0.1, s * (1 - back));
  } else if (z.state === 'throw') {
    const down = clamp(t / 0.3, 0, 1), up = clamp((t - 0.45) / 0.4, 0, 1), s = clamp((t - 0.95) / 0.13, 0, 1), back = clamp((t - 1.15) / 0.35, 0, 1);
    const e = up * up * (3 - 2 * up), mix = (...v: number[]) => v.reduce((x, y, i) => lerp(x, y, [down, e, s, back][i - 1]));
    const x = mix(hang, -1.15, -2.95, -1.3, hang);
    r.torso.rotation.set(mix(lean, 1.15, -0.05, 0.85, lean), 0, 0);
    r.head.rotation.set(-r.torso.rotation.x * 0.7, 0, 0);
    r.armL.rotation.set(x, 0, mix(0.16, -0.12, -0.12, 0.1, 0.16)); r.armR.rotation.set(x, 0, mix(-0.16, 0.12, 0.12, -0.1, -0.16));
    r.foreL.rotation.set(mix(-0.18, 0, 0, 0, -0.18), 0, 0); r.foreR.rotation.set(r.foreL.rotation.x, 0, 0);
    rock.visible = t > 0.3 && t < 1;
    const reach = r.dims.arm + 0.72;
    rock.position.set(0, r.dims.torso - 0.08 - Math.cos(x) * reach, -Math.sin(x) * reach);
    rock.rotation.set(x, 0.4, 0);
  }
}

/** A swing forward and back of a leg, whose lower half folds on the way forward. */
const gallop = (leg: THREE.Object3D, lower: THREE.Object3D, phase: number, reach: number, fold: number) => { leg.rotation.x -= Math.sin(phase) * reach; lower.rotation.x = Math.max(0, Math.cos(phase)) * fold; };

/** A leg of a bull: which way its joint bends, both lengths, and by how much it is bent and leans when it stands. */
const FRONT = { way: 1, upper: 0.5, lower: 0.57, bent: 0, lean: 0 }, HIND = { way: -1, upper: 0.514, lower: 0.532, bent: 0.33, lean: 0.168 };
/** Bends a leg whose upper end is only `height` above the ground. `pitch` is that of the hips. */
function crouch(leg: THREE.Object3D, shin: THREE.Object3D, height: number, { way, upper, lower, bent, lean }: typeof FRONT, pitch: number) {
  const fold = Math.PI - Math.acos(clamp((upper * upper + lower * lower - height * height) / (2 * upper * lower), -1, 1));
  if (fold <= bent || shin.rotation.x * way >= fold - bent) return; // straight, or lifted higher than that
  shin.rotation.x = (fold - bent) * way;
  leg.rotation.x = (lean - Math.asin(clamp((lower * Math.sin(fold)) / height, -1, 1))) * way - pitch;
}

/** On four legs. Turning the hips lifts or lowers its front, and the legs turn back by as much to stay upright. */
function poseBull(r: Rig, z: ZombiePose, amt: number, time: number) {
  const { t, phase, state } = z, neck = r.neck!, limb = r.limb!, claw = r.claw!, tail = r.tail!; // every bull has them
  const slow = Math.sin(time * 1.3 + z.id), twitch = Math.sin(time * 7 + z.id) * Math.max(0, Math.sin(time * 0.9 + z.id));
  const run = state === 'charge' ? 1 : amt, reach = state === 'charge' ? 0.85 : 0.6;
  let pitch = Math.sin(phase + 0.9) * 0.06 * run, drop = 0, back = 0; // of the hips: turned, lowered, and moved
  let bow = 0.42 + slow * 0.05 + Math.sin(phase) * 0.08 * run, face = 0.1 - 0.25 * run; // the neck lowered, and the head turned up: 0 is a head that hangs
  let raise = -0.95 + Math.sin(phase) * 0.12 * run, hang = 0.2 + slow * 0.1;             // the arm on its back
  let frontL = 0, frontR = 0, foldL = 0, foldR = 0, hind = 0;

  if (state === 'brace') {
    const k = clamp(t / 0.4, 0, 1), last = clamp((t - 1.6) / 0.3, 0, 1), paw = Math.sin(t * 8);
    pitch = 0.13 * k; drop = 0.03 * k + 0.05 * last; back = -0.1 * last;
    bow = lerp(bow, 0.72, k); face = lerp(face, -1.35, k);
    frontL = -0.25 * k; foldL = 0.3 * k;
    frontR = (-0.35 + 0.45 * paw) * k; foldR = Math.max(0, paw) * 0.9 * k; // scrapes the ground
    raise = lerp(raise, -0.25 + Math.sin(t * 23) * 0.08, k); hang = lerp(hang, -0.9, k); // the arm reaches out
    r.root.position.x += Math.sin(t * 61) * 0.02 * k * (1 + 2 * last);
  } else if (state === 'charge') {
    const k = clamp(t / 0.2, 0, 1);
    pitch += 0.1; bow = lerp(0.72, 0.66, k); face = -1.35; raise = lerp(-0.25, -1.25, k); hang = lerp(-0.9, 0.7, k);
  } else if (state === 'stomp') {
    const up = clamp(t / 0.5, 0, 1), down = clamp((t - 1.12) / 0.18, 0, 1), rest = clamp((t - 1.6) / 0.5, 0, 1);
    const k = up * up * (3 - 2 * up) * (1 - down * down), hit = down * (1 - rest), kick = Math.sin(t * 15) * k;
    pitch = -1.02 * k + 0.16 * hit; drop = 0.1 * k + 0.09 * hit; back = -0.12 * k;
    bow = lerp(bow, 0.05, k) + 0.35 * hit; face = lerp(face, -0.8, Math.max(k, hit));
    frontL = (-0.75 + 0.55 * kick) * k; frontR = (-0.75 - 0.55 * kick) * k; foldL = (0.95 + 0.6 * kick) * k; foldR = (0.95 - 0.6 * kick) * k;
    hind = -0.12 * k + 0.1 * hit;
    raise = lerp(raise, 0.15 + Math.sin(t * 19) * 0.25, k); hang = lerp(hang, -1.6, k);
  } else if (state === 'recover') { // comes to itself again
    const k = 1 - clamp((t - 0.5) / 0.8, 0, 1), shake = Math.sin(t * 17) * k;
    pitch = 0.1 * k; bow = lerp(bow, 0.75, k); face = lerp(face, -0.5, k);
    neck.rotation.y = shake * 0.25;
    frontL = -0.3 * k; frontR = 0.12 * k; foldL = 0.25 * k;
  }

  r.hips.position.set(0, r.dims.hip - drop - Math.abs(Math.cos(phase)) * 0.03 * run, r.dims.joints!.hips![2] + back);
  r.hips.rotation.set(pitch, 0, Math.sin(phase) * 0.03 * run);
  r.torso.rotation.set(Math.sin(phase + 2.4) * 0.05 * run, 0, 0);
  r.armL.rotation.set(frontL - pitch, 0, 0); r.armR.rotation.set(frontR - pitch, 0, 0);
  r.legL.rotation.set(hind - pitch, 0, 0); r.legR.rotation.set(hind - pitch, 0, 0);
  r.foreL.rotation.set(0, 0, 0); r.foreR.rotation.set(0, 0, 0); r.shinL.rotation.set(0, 0, 0); r.shinR.rotation.set(0, 0, 0);
  if (run > 0 && (state === 'chase' || state === 'charge')) {
    gallop(r.armL, r.foreL, phase, reach * run, 1.2 * run); gallop(r.armR, r.foreR, phase - 0.75, reach * run, 1.2 * run);
    gallop(r.legL, r.shinL, phase + 2.7, reach * run, -0.8 * run); gallop(r.legR, r.shinR, phase + 2.1, reach * run, -0.8 * run);
  } else {
    r.foreL.rotation.x = foldL; r.foreR.rotation.x = foldR;
    const front = r.hips.position.y + 0.02 - Math.sin(pitch) * 1.1, rear = r.hips.position.y - 0.02;
    crouch(r.armL, r.foreL, front, FRONT, pitch); crouch(r.armR, r.foreR, front, FRONT, pitch); crouch(r.legL, r.shinL, rear, HIND, pitch); crouch(r.legR, r.shinR, rear, HIND, pitch);
  }
  neck.rotation.set(bow - pitch, state === 'recover' ? neck.rotation.y : slow * 0.12 * (1 - run), 0);
  r.head.rotation.set(face - bow, twitch * 0.12, slow * 0.1 + twitch * 0.1);
  limb.rotation.set(raise, 0, -0.22 + twitch * 0.1);
  claw.rotation.set(hang - raise, 0, twitch * 0.3);
  tail.rotation.set(0.12 + 0.75 * run + Math.sin(phase * 2) * 0.12 * run - pitch * 0.5, 0, Math.sin(time * 1.9 + z.id) * 0.25);
}

/** The parts of a bull that can be hit: from where, to where, and how thick. The first one is its head. */
function bullShape(r: Rig): [THREE.Vector3, THREE.Vector3, number][] {
  const { headR, bodyR } = TYPES.bull, at = (part: THREE.Object3D, x = 0, y = 0, z = 0) => part.localToWorld(new THREE.Vector3(x, y, z));
  r.root.updateMatrixWorld(true);
  const shoulder = at(r.chest!, 0, -0.03, 0.34), chin = at(r.head), elbow = at(r.claw!);
  const legs = ([[r.armL, r.foreL], [r.armR, r.foreR], [r.legL, r.shinL], [r.legR, r.shinR]] as const).flatMap(([upper, lower]): [THREE.Vector3, THREE.Vector3, number][] => [[at(upper), at(lower), 0.09], [at(lower), at(lower, 0, -0.5, 0.04), 0.065]]);
  return [[at(r.head, 0, -0.06, 0.03), at(r.head, 0, -0.46, 0.02), headR], [at(r.hips, 0, 0.1, 0), shoulder, bodyR], [at(r.neck!), at(r.neck3!), 0.13], [at(r.neck3!), chin, 0.13], ...legs, [at(r.limb!), elbow, 0.08], [elbow, at(r.claw!, 0, -0.55, 0), 0.06]];
}

/** The arms are wings: rotation.z spreads and beats them, rotation.x twists them. */
function poseFlyer(r: Rig, z: ZombiePose, sw: number, cw: number, amt: number) {
  const { t } = z;
  let pitch = 0.4 + 0.3 * amt, spread = 1.55 + sw * 0.75, fold = -0.35 + cw * 0.45, legs = 0.15 + sw * 0.08, shins = 0.7;
  if (z.state === 'poise') {
    const k = clamp(t / 0.3, 0, 1);
    pitch = lerp(pitch, 0.05, k); spread = lerp(spread, 2.45 + Math.sin(t * 40) * 0.05, k); fold = lerp(fold, 0.1, k);
    legs = lerp(legs, -1.1, k); shins = lerp(shins, 1.5, k);
  } else if (z.state === 'swoop') {
    const k = clamp(t / 0.15, 0, 1);
    pitch = lerp(0.05, 0.85, k); spread = lerp(2.45, 1.95, k); fold = lerp(0.1, -0.75, k);
    legs = lerp(-1.1, -1.75, k); shins = lerp(1.5, 0.45, k); // talons first
  }
  r.hips.position.y = r.dims.hip - sw * 0.07;
  r.hips.rotation.x = pitch;
  r.torso.rotation.set(0.1, 0, 0);
  r.head.rotation.set(-pitch * 0.75, 0, Math.sin(z.phase * 0.5) * 0.12);
  const twist = -pitch - 0.35;
  r.armL.rotation.set(twist, 0, spread); r.armR.rotation.set(twist, 0, -spread);
  r.foreL.rotation.set(0, 0, fold); r.foreR.rotation.set(0, 0, -fold);
  r.legL.rotation.set(legs, 0, 0.1); r.legR.rotation.set(legs + 0.15, 0, -0.1);
  r.shinL.rotation.x = shins; r.shinR.rotation.x = shins * 0.8;
}

/** Nearest hit of a ray on an already posed zombie. @param girth half the thickness of what flies along the ray */
export function hitTestRig(rig: Rig, z: ZombiePose, origin: THREE.Vector3, dir: THREE.Vector3, far: number, girth = 0): Hit | null {
  const def = TYPES[z.type];
  ray.origin.copy(origin);
  ray.direction.copy(dir);
  const s = rig.root.scale.x;
  const capsule = (p0: THREE.Vector3, p1: THREE.Vector3, thick: number) => {
    const r = thick + girth;
    const d2 = ray.distanceSqToSegment(p0, p1, onRay);
    if (d2 > r * r) return Infinity;
    return Math.max(0, onRay.distanceTo(origin) - Math.sqrt(r * r - d2));
  };
  if (z.type === 'bull') {
    const [[p0, p1, r], ...rest] = bullShape(rig), skull = capsule(p0, p1, r * s), flesh = Math.min(...rest.map(([q0, q1, k]) => capsule(q0, q1, k * s))), dist = Math.min(skull, flesh);
    return dist > far || dist === Infinity ? null : { id: z.id, type: z.type, dist, head: skull <= flesh + 0.08 };
  }
  rig.head.getWorldPosition(b);
  // Broad phase around the middle of the body.
  a.copy(z.pos).lerp(b, 0.5);
  if (ray.distanceSqToPoint(a) > 3.2 * def.scale * def.scale) return null;

  const up = c.set(0, 0.14 * s, 0).applyQuaternion(rig.head.getWorldQuaternion(_q));
  const h0 = b.clone().add(up);
  const head = capsule(h0, h0.clone().add(up.multiplyScalar(0.5)), def.headR * s);
  rig.hips.getWorldPosition(a);
  const feet = def.flies ? rig.shinL.getWorldPosition(_feet) : _feet.copy(rig.root.position).setY(z.pos.y);
  // Thin ones carry their head bent forward, where a body that reached up to it would swallow it.
  const top = z.type === 'walker' || z.type === 'runner' ? rig.chest!.getWorldPosition(_top) : _top.copy(b);
  let body = Math.min(capsule(a, top, def.bodyR * s), capsule(feet, a, def.bodyR * 0.8 * s));
  if (def.flies) for (const [arm, fore] of [[rig.armL, rig.foreL], [rig.armR, rig.foreR]]) { // the inner half of each wing counts too
    body = Math.min(body, capsule(arm.getWorldPosition(a), fore.getWorldPosition(_feet), 0.14 * s));
  }
  if (z.type === 'brute') for (const fore of [rig.foreL, rig.foreR]) { // arms like tree trunks are hard to miss
    fore.parent!.getWorldPosition(_feet);
    fore.getWorldPosition(a);
    body = Math.min(body, capsule(_feet, a, 0.2 * s), capsule(a, fore.localToWorld(_feet.set(0, -0.6, 0)), 0.18 * s));
  }
  const dist = Math.min(head, body);
  if (dist > far || dist === Infinity) return null;
  return { id: z.id, type: z.type, dist, head: head <= body + 0.08 };
}
const _feet = new THREE.Vector3(), _top = new THREE.Vector3();

// One unseen rig per type is enough to answer questions about any zombie.
const spare: Partial<Record<ZombieType, Rig>> = {};
function posed(z: ZombiePose, time: number) {
  const rig = (spare[z.type] ??= new Rig(z.type));
  poseZombie(rig, z, time);
  return rig;
}

export const headPosition = (z: ZombiePose, time: number, out: THREE.Vector3) => posed(z, time).head.getWorldPosition(out);

/** Nearest zombie of a list that a ray hits, posed as it stood at `time`. */
export function hitTestStates(list: ZombiePose[], time: number, origin: THREE.Vector3, dir: THREE.Vector3, far: number, girth = 0): Hit | null {
  let best: Hit | null = null;
  ray.origin.copy(origin);
  ray.direction.copy(dir);
  for (const z of list) {
    if (z.state === 'dead') continue;
    a.copy(z.pos).setY(z.pos.y + 0.9);
    ray.origin.copy(origin);
    ray.direction.copy(dir);
    if (ray.distanceSqToPoint(a) > (BROAD[z.type] ?? 6) * TYPES[z.type].scale ** 2) continue; // not worth posing
    best = hitTestRig(posed(z, time), z, origin, dir, best ? best.dist : far, girth) ?? best;
  }
  return best;
}
