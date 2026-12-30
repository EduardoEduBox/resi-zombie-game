// Which street lamps still work once the power has failed. Only what the lamps look like: the rules do not depend on it.

/** 'ok' works, 'flicker' goes dark for a few seconds at a time, 'out' is dark for good. */
export type Fault = 'ok' | 'flicker' | 'out';

/** Which of `n` street lamps work after that: a third each of 'ok', 'flicker' and 'out', picked at random every game. A broken one may spark. */
export function breakLamps(n: number, random = Math.random): { fault: Fault; sparks: boolean }[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const lamps: { fault: Fault; sparks: boolean }[] = new Array(n);
  order.forEach((k, rank) => {
    const fault: Fault = rank < n / 3 ? 'ok' : rank < (2 * n) / 3 ? 'flicker' : 'out';
    lamps[k] = { fault, sparks: fault !== 'ok' && random() < 0.35 };
  });
  return lamps;
}
