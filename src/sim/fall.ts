/** What a fall costs: nothing up to `free` metres, which is more than any jump, then this much health for every metre. */
export const FALL = { free: 3.2, perMetre: 10 };

export const hurtOf = (metres: number) => Math.round(Math.max(0, metres - FALL.free) * FALL.perMetre);

/** Follows how far someone falls, from the highest point since they last stood on something. */
export class Drop {
  #top = -Infinity;

  /** Being put somewhere, or carried, is no fall. */
  reset() { this.#top = -Infinity; }

  /** @returns what landing costs right now, which is 0 most of the time */
  update(y: number, onGround: boolean) {
    const fell = this.#top - y;
    this.#top = onGround ? y : Math.max(this.#top, y);
    return onGround ? hurtOf(fell) : 0;
  }
}
