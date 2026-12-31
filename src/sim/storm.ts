import * as THREE from 'three';
import type { Host, HostPlayer } from './host.ts';
import { rainAt, type Rain } from './rain.ts';
import { rand, xyz, type Point } from './util.ts';

/**
 * Lightning strikes whoever stands on a roof while it rains. from: how hard it has to rain for that; wait: seconds under
 * the open sky up there until it is about to, at least and at most; warn: from the first crackle to the strike; reach: how
 * close to it one gets hurt; zombies: what it does to those.
 */
export const BOLT = { from: 0.35, wait: [7, 16], warn: 1.7, reach: 2.6, damage: 55, zombies: 400 } as const;

const OUT = new THREE.Vector3();

export class Storm {
  host: Host;
  rain: Rain;
  /** Where it will strike, and when. */
  marks: { at: Point; t: number }[] = [];
  #left = new WeakMap<HostPlayer, number>();

  constructor(host: Host, rain: Rain) { this.host = host; this.rain = rain; }

  clear() { this.marks = []; this.#left = new WeakMap(); }

  /** Under the open sky on one of the roofs? */
  exposed({ pos }: HostPlayer) { const { nav } = this.host.world, c = nav.index(pos.x, pos.z, pos.y); return nav.onTop(c) && nav.houseOf(c).part === 'roof'; }

  update(dt: number) {
    const { host } = this;
    if (rainAt(this.rain.event, host.clock) >= BOLT.from) for (const p of host.players) {
      if (!p.alive || !this.exposed(p)) { this.#left.delete(p); continue; }
      const left = (this.#left.get(p) ?? rand(...BOLT.wait)) - dt;
      this.#left.set(p, left > 0 ? left : rand(...BOLT.wait));
      if (left > 0) continue;
      const at = xyz(p.pos);
      this.marks.push({ at: { x: at[0], y: at[1], z: at[2] }, t: BOLT.warn });
      host.emit({ e: 'static', p: at });
    }
    this.marks = this.marks.filter((m) => {
      if ((m.t -= dt) > 0) return true;
      const near = ({ x, y, z }: Point) => Math.hypot(x - m.at.x, z - m.at.z) < BOLT.reach && Math.abs(y - m.at.y) < 3;
      host.emit({ e: 'bolt', p: [m.at.x, m.at.y, m.at.z] });
      for (const p of host.players) if (p.alive && near(p.pos)) p.damage(BOLT.damage, null);
      for (const z of [...host.horde.list]) if (z.alive && near(z.pos)) z.damage(BOLT.zombies, false, OUT, 0, z.pos);
      return false;
    });
  }
}
