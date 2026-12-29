import * as THREE from 'three';
import type { Collision } from './collision.ts';
import type { Host, HostPlayer } from './host.ts';
import { clamp, xyz } from './util.ts';
import { hitTestStates } from './pose.ts';
import { GRENADE, LAUNCHER, type BlastKind, type HitTest, type Wound } from './weapons.ts';

/** A grenade in the air or on the ground, or a round from the launcher; `t` is its age in seconds. */
export interface Grenade { id: number; kind: BlastKind; pos: THREE.Vector3; v: THREE.Vector3; t: number }
const CLEAR = 0.3; // metres between a wall and a round that goes off at it, or the wall would give cover on both sides

const _dir = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(), _mid = new THREE.Vector3();

/**
 * Moves a grenade one step. One that was thrown bounces off the map; a round from the launcher ends at the first wall or
 * zombie, and only then this returns true. The page uses it as well, to draw what the server lets fly.
 */
export function flyGrenade(g: Grenade, dt: number, world: Pick<Collision, 'raycast'>, hitTest?: HitTest) {
  const fired = g.kind === 'launcher';
  g.t += dt;
  g.v.y -= (fired ? LAUNCHER : GRENADE).gravity * dt;
  const step = g.v.length() * dt;
  if (step < 1e-5) return false;
  _dir.copy(g.v).normalize();
  const hit = world.raycast(g.pos, _dir, step + 0.08);
  if (fired) {
    const flesh = hitTest?.(g.pos, _dir, hit ? hit.distance : step);
    if (flesh) { g.pos.addScaledVector(_dir, flesh.dist); return true; }
  }
  if (!hit?.face) { g.pos.addScaledVector(g.v, dt); return false; }
  _n.copy(hit.face.normal);
  if (_n.dot(_dir) > 0) _n.negate();
  g.pos.copy(hit.point).addScaledVector(_n, fired ? CLEAR : 0.09);
  if (fired) return true;
  const into = g.v.dot(_n);
  g.v.addScaledVector(_n, -into).multiplyScalar(0.7).addScaledVector(_n, -into * 0.38);
  return false;
}

/** Grenades that were thrown or fired, and what they do when they go off. */
export class Grenades {
  host: Host;
  list: (Grenade & { by: HostPlayer })[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  /** By hand. @param dir normalised */
  toss(by: HostPlayer, origin: THREE.Vector3, dir: THREE.Vector3) { this.#send('grenade', by, origin, dir); }
  /** From the launcher. @param dir normalised */
  launch(by: HostPlayer, origin: THREE.Vector3, dir: THREE.Vector3) { this.#send('launcher', by, origin, dir); }

  #send(kind: BlastKind, by: HostPlayer, origin: THREE.Vector3, dir: THREE.Vector3) {
    const { speed, lift } = kind === 'launcher' ? LAUNCHER : GRENADE, v = dir.clone().multiplyScalar(speed);
    v.y += lift;
    const g = { id: ++this.nextId, kind, by, pos: origin.clone(), v, t: 0 };
    this.list.push(g);
    this.host.emit({ e: 'toss', id: g.id, k: kind, p: xyz(g.pos), v: xyz(g.v), by: by.id });
  }

  update(dt: number) {
    const { world, horde, time } = this.host, due: typeof this.list = [];
    const hitTest: HitTest = (o, dir, far) => hitTestStates(horde.list, time, o, dir, far, LAUNCHER.girth);
    this.list = this.list.filter((g) => {
      const met = flyGrenade(g, dt, world, hitTest);
      if (!met && g.t < (g.kind === 'launcher' ? LAUNCHER : GRENADE).fuse) return true;
      due.push(g);
      return false;
    });
    for (const g of due) this.#explode(g);
  }

  #explode({ id, kind, by, pos }: (typeof this.list)[number]) {
    const { world, horde, players } = this.host, kills: Wound[] = [];
    this.host.emit({ e: 'boom', id, p: xyz(pos) });
    _c.copy(pos).setY(pos.y + 0.25);
    this.host.ball.blast(pos, GRENADE.reach, by.id);
    let hits = 0;
    for (const zombie of [...horde.list]) {
      if (!zombie.alive) continue;
      _mid.copy(zombie.pos).setY(zombie.pos.y + 0.9);
      const d = _c.distanceTo(_mid);
      if (d >= GRENADE.reach || (d > 1 && !world.hasLineOfSight(_c, _mid))) continue; // walls and cars give cover
      const away = _mid.clone().sub(_c).setY(0);
      if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
      const power = clamp(1.2 - d / GRENADE.reach, 0, 1);
      hits++;
      if (zombie.damage(GRENADE.damage * power, false, away.normalize(), 9 * power, _mid)) kills.push({ zombie, head: false, killed: true });
    }
    // Only the thrower can hurt themselves, unless they have left the room by now.
    const own = _c.distanceTo(_mid.copy(by.pos).setY(by.pos.y + 0.9));
    if (own < GRENADE.danger && by.alive && players.includes(by) && world.hasLineOfSight(_c, _mid)) by.damage(Math.round(GRENADE.own * (1 - own / GRENADE.danger)) + 5, _c.clone(), 7);
    if (hits) this.host.onBlast(by, kills, kind);
  }

  clear() { this.list = []; }
}
