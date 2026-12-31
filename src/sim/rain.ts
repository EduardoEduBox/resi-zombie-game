import { clamp } from './util.ts';

/** rise, fade: from the first cloud to the heaviest rain, and from there to a clear sky. */
export const RAIN = { first: 180, cooldown: 240, min: 75, max: 165, meanWait: 300, rise: 26, fade: 25 };
/** The clouds have come after this share of the rise, and drops fall from there: before the last clouds are here, and until the first ones go. */
const CLOUDS = { there: 0.75, drops: 0.4 };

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

const ease = (k: number) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** How far a rain has come, and how much of it is left before it goes, each from 0 to 1. */
function phases(event: RainEvent | null, now: number) {
  if (!event) return null;
  const age = now - event.start, left = event.duration - age;
  return age <= 0 || left <= 0 ? null : { age, come: age / (event.rise ?? RAIN.rise), left: left / RAIN.fade };
}

/** How hard it rains, from 0 to 1: it comes on gradually, comes and goes in gusts, and eases off before its end. */
export function rainAt(event: RainEvent | null, now: number) {
  const p = phases(event, now), { drops } = CLOUDS;
  return p ? ease((Math.min(p.come, p.left) - drops) / (1 - drops)) * (0.85 + 0.15 * Math.sin(p.age * 0.05)) : 0;
}

/** How far the clouds have moved in, from 0 to 1: they are here before the rain and leave after it. */
export function cloudsAt(event: RainEvent | null, now: number) {
  const p = phases(event, now);
  return p ? ease(Math.min(p.come, p.left) / CLOUDS.there) : 0;
}
