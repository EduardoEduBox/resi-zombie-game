import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakLamps } from '../src/sim/lamps.ts';

test('a third of the street lamps work, a third flicker and a third are dark, and other ones each game', () => {
  const games = Array.from({ length: 20 }, () => breakLamps(30));
  for (const game of games) for (const fault of ['ok', 'flicker', 'out'] as const) assert.equal(game.filter((l) => l.fault === fault).length, 10);
  assert.ok(new Set(games.map((game) => game.flatMap((l, i) => (l.fault === 'ok' ? [i] : [])).join())).size > 1);
});

test('some broken lamps spark; working lamps never do', () => {
  const lamps = Array.from({ length: 20 }, () => breakLamps(30)).flat();
  assert.ok(lamps.some((l) => l.sparks));
  assert.ok(lamps.every((l) => l.fault !== 'ok' || !l.sparks));
});
