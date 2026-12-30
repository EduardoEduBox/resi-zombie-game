import { clamp } from './util.ts';

export const RAIN = { first: 180, cooldown: 240, min: 60, max: 150, meanWait: 300, rise: 10, fade: 15 };

/** Times are seconds since the current game began. */
export interface RainEvent { start: number; duration: number; /** How long it takes to come on, if not RAIN.rise. */ rise?: number }

/** Rain starts without a message. The host alone decides when, and clients receive the resulting event. */
export class Rain {
  event: RainEvent | null = null;
  last = 0;

  reset() { this.event = null; this.last = 0; }

  start(now: number, random = Math.random) {
    this.event = { start: now, duration: RAIN.min + random() * (RAIN.max - RAIN.min) };
    return this.event;
  }

  update(now: number, random = Math.random) {
    const allowed = this.event ? this.event.start + this.event.duration + RAIN.cooldown : RAIN.first;
    const eligible = Math.max(0, now - Math.max(this.last, allowed));
    this.last = now;
    if (eligible > 0 && random() < 1 - Math.exp(-eligible / RAIN.meanWait)) return this.start(now, random);
    return null;
  }
}

/** How hard it rains, from 0 to 1: it comes on gradually, comes and goes in gusts, and eases off before its end. */
export function rainAt(event: RainEvent | null, now: number) {
  if (!event) return 0;
  const age = now - event.start, left = event.duration - age;
  if (age <= 0 || left <= 0) return 0;
  const k = clamp(Math.min(age / (event.rise ?? RAIN.rise), left / RAIN.fade), 0, 1);
  return k * k * (3 - 2 * k) * (0.85 + 0.15 * Math.sin(age * 0.05));
}
