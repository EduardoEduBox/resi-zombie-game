import { Collision } from '../src/sim/collision.ts';

/** The map as the rules know it. It is all made of numbers, so nothing has to be read. */
export function loadMap() {
  const map = new Collision();
  map.build();
  return map;
}
