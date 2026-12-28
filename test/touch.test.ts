import assert from 'node:assert/strict';
import { test } from 'node:test';

const file = '../src/touch.ts'; // in a variable, because the types behind it need a browser and this file is checked without
const { tilt } = await import(file) as { tilt(dx: number, dy: number, reach: number): { x: number; z: number } };

test('a thumb that rests on the stick does not walk', () => {
  assert.deepEqual(tilt(0, 0, 40), { x: 0, z: 0 });
  assert.deepEqual(tilt(3, -3, 40), { x: 0, z: 0 });
});

test('the stick points where the thumb is, up being forward', () => {
  const up = tilt(0, -40, 40), right = tilt(40, 0, 40);
  assert.ok(up.x === 0 && Math.abs(up.z + 1) < 1e-9);
  assert.ok(Math.abs(right.x - 1) < 1e-9 && right.z === 0);
});

test('pushing further walks faster, but never faster than a key', () => {
  const speed = (d: number) => { const { x, z } = tilt(d, d, 40); return Math.hypot(x, z); };
  assert.ok(speed(10) > 0 && speed(10) < speed(20));
  assert.ok(Math.abs(speed(500) - 1) < 1e-9);
});
