import { clamp } from './util.ts';

export const FOG = { first: 300, cooldown: 180, min: 120, max: 240, meanWait: 180, sweep: 30, fade: 20 };

/** Times are seconds since the current game began. */
export interface FogEvent { start: number; duration: number; direction: 1 | -1 }

/** The host alone decides when an event begins; clients receive the resulting event. */
export class Fog {
  event: FogEvent | null = null;
  last = 0;

  reset() { this.event = null; this.last = 0; }

  start(now: number, random = Math.random) {
    this.event = { start: now, duration: FOG.min + random() * (FOG.max - FOG.min), direction: random() < 0.5 ? 1 : -1 };
    return this.event;
  }

  update(now: number, random = Math.random) {
    const allowed = this.event ? this.event.start + this.event.duration + FOG.cooldown : FOG.first;
    const eligible = Math.max(0, now - Math.max(this.last, allowed));
    this.last = now;
    if (eligible > 0 && random() < 1 - Math.exp(-eligible / FOG.meanWait)) return this.start(now, random);
    return null;
  }
}

/** A front crosses the map and dissipates at the end; slow eddies keep it moving. */
export function fogAt(event: FogEvent | null, now: number, x: number, z: number, x0: number, span: number) {
  if (!event) return 0;
  const age = now - event.start, left = event.duration - age;
  if (age <= 0 || left <= 0) return 0;
  const across = clamp((x - x0) / span, 0, 1);
  const position = event.direction === 1 ? across : 1 - across;
  const front = clamp((age / FOG.sweep * 1.4 - position) / 0.4, 0, 1);
  const fade = clamp(left / FOG.fade, 0, 1);
  const drift = 0.9 + 0.1 * Math.sin(x * 0.035 + z * 0.025 - age * 0.12);
  return front * fade * drift;
}
