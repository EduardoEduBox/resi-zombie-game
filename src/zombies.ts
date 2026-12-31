import { Rig } from './characters.ts';
import { Color, Vector3, type Camera, type Scene } from 'three';
import { HordeView, MOST_WOUNDS, landed, type Drawn } from './horde.ts';
import { VARIANTS } from './characters.ts';
import { BLOOD } from './blood.ts';
import type { Ragdoll, Ragdolls } from './ragdoll.ts';
import type { Collision } from './sim/collision.ts';
import { hitTestRig, poseZombie } from './sim/pose.ts';
import { TYPES, type ZombieState } from './sim/types.ts';
import type { Triple } from './sim/util.ts';
import type { Hit } from './sim/weapons.ts';

const SINK = 3;         // seconds a body lies before it sinks into the ground
const BLOW = 1.1;       // speed a bullet or pellet gives a body of normal weight
const HARDEST = 6;      // and what a whole shotgun blast gives at most
const REST = [4, 2, 1];  // one out of so many pictures moves the limbs of one that is not drawn, casts only a shadow, or is in sight
const TELEPORT = 20;    // metres per second; whatever is faster did not walk there

type Kind = ZombieState['type'];
/** What a zombie can be heard by as it moves. */
export type Moving = 'claws' | 'wings' | 'gallop' | 'snort' | 'tread' | 'belly' | 'joint' | 'dig' | 'chest' | 'huff' | 'crack' | 'snarl' | 'tear' | 'retch';
/** When in a round of its movement each paw or foot comes down, or the wings do, and what that sounds like. A gallop is one recording a round. */
const BEATS: Partial<Record<Kind, { at: number[]; what: Moving }>> = {
  runner: { at: [0, 0.16, 0.5, 0.68], what: 'claws' }, flyer: { at: [0.375], what: 'wings' }, brute: { at: [0.45, 0.95], what: 'tread' },
  bull: { at: [0.33], what: 'gallop' }, bloater: { at: [0, 0.5], what: 'belly' }, walker: { at: [0.48, 0.98], what: 'joint' },
};
/** Noises at certain moments of what it does, in seconds since it began. */
const CUES: Partial<Record<`${Kind} ${ZombieState['state']}`, [at: number, what: Moving][]>> = {
  'brute taunt': [[0.35, 'huff'], ...Array.from({ length: 7 }, (_, i): [number, Moving] => [0.767 + 0.147 * i, 'chest'])],
  'brute throw': [[0.5, 'tear']],
  'bull brace': [[0.6, 'snarl'], [0.75, 'crack'], [1, 'crack'], [1.25, 'crack'], [1.5, 'crack']],
  'bloater vomit': [[0.2, 'retch']],
  'walker vault': [[0.4, 'claws'], [0.75, 'joint'], [1.4, 'tread']], 'runner vault': [[0.05, 'claws'], [0.5, 'claws']], 'bloater vault': [[0.5, 'belly'], [1.95, 'tread']], 'brute vault': [[0.25, 'tread'], [0.95, 'tread']],
};
const DIG: [number, Moving][] = [[0.12, 'dig']];
const beats = ({ type, phase }: ZombieState) => BEATS[type]?.at.reduce((n, at) => n + Math.floor(phase / (Math.PI * 2) - at), 0) ?? 0;

interface Shown extends Drawn {
  /** How many of its BEATS have been. */
  beat: number;
  /** What it was doing, and for how long. */
  did: ZombieState['state'];
  since: number;
  z: ZombieState;
  /** Was it standing when last drawn? In single player `z` itself has changed by then. */
  stood: boolean;
  vel: Vector3;
  /** What is left of the push of recent hits, and where the last one landed. */
  blow: Vector3;
  at: Vector3;
  doll?: Ragdoll;
  /** How far below its place the body is drawn. */
  low: number;
  /** Something solid is in front of it. */
  behind: boolean;
}

/** What makes it look different from others of its kind follows from its id, like its size and speed. */
function lookOf({ id, type, look }: ZombieState) {
  const r = (n: number) => { const h = Math.sin(id * 12.9898 + look * 0.37 + n * 78.233) * 43758.5453; return h - Math.floor(h); };
  const grey = 0.72 + r(1) * 0.5, warm = (r(2) - 0.5) * 0.3, dye = new Color().setHSL(r(3), 0.35 * r(4), 0.5).multiplyScalar(1.6 + r(5) * 1.2);
  return {
    skin: new Color(grey * (1 + warm), grey * (1 - Math.abs(warm) * 0.3), grey * (1 - warm)), cloth: dye, blood: new Color(BLOOD[type]).multiplyScalar(0.55),
    offset: r(6) * 9, dirt: 0.25 + r(7) * 0.65, bulk: 0.93 + r(8) * 0.16,
  };
}

/** Draws whatever zombies it is given, be they simulated here or received from the server. */
export class ZombieView {
  scene: Scene;
  ragdolls: Ragdolls;
  nav: Collision['nav'];
  /** Called for every noise that goes with a movement. */
  heard?: (what: Moving, z: ZombieState) => void;
  shown = new Map<number, Shown>();
  view = new HordeView();
  #checked = 0;
  #frame = 0;

  constructor(scene: Scene, ragdolls: Ragdolls, nav: Collision['nav']) {
    this.scene = scene;
    this.ragdolls = ragdolls;
    this.nav = nav;
    this.view.prepare();
    scene.add(this.view.group);
  }

  sync(list: ZombieState[], time: number, dt: number) {
    const gone = new Set(this.shown.keys());
    this.#frame++;
    for (const z of list) {
      gone.delete(z.id);
      let s = this.shown.get(z.id);
      const known = !!s;
      if (!s) {
        s = { rig: new Rig(z.type, { look: z.look, ownMaterial: false, bare: true }), type: z.type, variant: z.look % VARIANTS[z.type], look: lookOf(z), scars: [], dead: 0, behind: false, heat: 0, beat: beats(z), did: z.state, since: z.state === 'spawn' ? 0 : z.t, z, stood: false, vel: new Vector3(), blow: new Vector3(), at: new Vector3(), low: 0 };
        this.shown.set(z.id, s);
      }
      this.#listen(s, z);
      const died = s.stood && z.state === 'dead';
      s.stood = z.state !== 'dead';
      s.z = z;
      s.heat = Math.max(0, s.heat - dt * 7);
      s.dead = z.state === 'dead' ? z.t + 0.001 : 0;
      if (died) this.#drop(s);
      if (s.doll) this.#lie(s, s.doll, dt);
      else if (known && s.stood && !s.doll && (this.#frame + z.id) % REST[s.shows ?? 2]) s.rig.root.position.copy(z.pos); // nobody sees how it moves
      else { // also those that were dead before this page saw them
        _was.copy(s.rig.root.position);
        poseZombie(s.rig, z, time);
        if (known && dt > 0) s.vel.subVectors(s.rig.root.position, _was).divideScalar(dt);
        if (s.vel.length() > TELEPORT) s.vel.set(0, 0, 0);
      }
      s.blow.multiplyScalar(Math.exp(-dt * 12));
    }
    for (const id of gone) this.#remove(id);
  }

  /** Finds out what is to be heard of it since the last picture. */
  #listen(s: Shown, z: ZombieState) {
    const beat = beats(z), what = BEATS[z.type]?.what, from = s.did === z.state ? s.since : 0;
    if (what && beat !== s.beat && (z.state === 'chase' || z.state === 'charge') && (z.type === 'flyer' || z.gait > 0.6)) {
      if (what !== 'joint' || Math.random() < (z.id % 4 === 3 ? 0.35 : 0.1)) this.heard?.(what, z); // some have worse joints than others
      if (what === 'gallop' && Math.random() < 0.3) this.heard?.('snort', z);
    }
    const cues = z.state === 'spawn' ? DIG : CUES[`${z.type} ${z.state}`];
    if (cues) for (const [at, noise] of cues) if (from < at && z.t >= at && z.t < at + 0.4) this.heard?.(noise, z);
    s.beat = beat; s.did = z.state; s.since = z.t;
  }

  /** Goes limp in the pose it was last seen in. */
  #drop(s: Shown) {
    const { rig: { root }, z, vel, blow, at } = s;
    // One that was still in the ground or halfway up a ledge would fall through the map.
    const y = Math.max(root.position.y, z.pos.y, this.nav.heightAt(z.pos.x, z.pos.z, z.pos.y) || -Infinity);
    s.low = y - root.position.y;
    if (s.low > 0) vel.y = 0;
    root.position.y = y;
    blow.clampLength(0, HARDEST).divideScalar(Math.sqrt(TYPES[z.type].weight ?? 1));
    s.doll = this.ragdolls.add(s.rig, blow.lengthSq() > 0 ? { vel, blow, at } : { vel });
  }

  #lie(s: Shown, doll: Ragdoll, dt: number) {
    const { root } = s.rig, sunk = Math.max(0, s.z.t - SINK), y = root.position.y + s.low;
    if (sunk > 0) doll.freeze();
    s.low = sunk > 0 ? sunk * sunk * 0.45 : s.low * Math.exp(-dt * 15);
    root.position.y = y - s.low;
  }

  /** Lights a zombie up for a moment when it is hit. */
  flash(id: number) { const s = this.shown.get(id); if (s) s.heat = 1; }

  /** Remembers a hit, for the way the body falls if it was the last one. */
  struck(id: number, at: Triple, dir: Triple) {
    const s = this.shown.get(id);
    if (!s) return;
    s.blow.addScaledVector(_dir.fromArray(dir), BLOW);
    s.at.fromArray(at);
    this.#scar(s);
  }

  /** Leaves a wound where the shot landed, on the limb nearest to there. */
  #scar(s: Shown) {
    if (s.scars.length >= MOST_WOUNDS) s.scars.shift();
    s.scars.push(landed(s, s.at));
  }

  /** Hands all of them to the graphics card. */
  draw(camera: Camera, map: Pick<Collision, 'hasLineOfSight'>) {
    // Whether something hides one is looked up for a few of them per frame, and only for those far enough away.
    const list = [...this.shown.values()], n = Math.min(6, list.length);
    for (let i = 0; i < n; i++) {
      const s = list[this.#checked++ % list.length], p = s.rig.root.position, h = 1.7 * s.rig.root.scale.y;
      s.behind = p.distanceTo(camera.position) > 14 && !s.doll && [[0, h], [0.7, h * 0.5], [-0.7, h * 0.5]].every(([side, up]) =>
        !map.hasLineOfSight(camera.position, _was.set(p.x + side * Math.cos(s.z.yaw), p.y + up, p.z + side)));
    }
    this.view.draw(list, camera, (d) => (d as Shown).behind);
  }

  /** Nearest zombie on a ray, as drawn. */
  hitTest(origin: Vector3, dir: Vector3, far: number) {
    let best: Hit | null = null;
    for (const { rig, z } of this.shown.values()) {
      if (z.state === 'dead') continue;
      best = hitTestRig(rig, z, origin, dir, best ? best.dist : far) ?? best;
    }
    return best;
  }

  #remove(id: number) {
    const s = this.shown.get(id);
    s?.doll?.freeze();
    s?.rig.dispose();
    this.shown.delete(id);
  }
  clear() { for (const id of [...this.shown.keys()]) this.#remove(id); }
}
const _was = new Vector3(), _dir = new Vector3();
