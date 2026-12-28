import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import { SHELL } from '../src/sim/building.ts';

const file = '../src/facade.ts'; // in a variable, because this file is checked without a browser
const { facadeShape } = await import(file) as { facadeShape: () => THREE.BufferGeometry };

test('every corner of the outside has its place on the texture', () => {
  const { position, color, uv } = facadeShape().attributes;
  assert.equal(uv.count, position.count);
  assert.equal(color.count, position.count);
  for (let i = 0; i < uv.count; i++) {
    assert.ok(Number.isFinite(uv.getX(i)) && uv.getY(i) > 0 && uv.getY(i) < 1, `corner ${i}`);
    for (const c of [color.getX(i), color.getY(i), color.getZ(i)]) assert.ok(c > 0, `corner ${i} has a colour`);
  }
});

test('stains of the front wall follow its height, so that rain runs from the roof and plaster peels at the foot', () => {
  const { position, normal, uv } = facadeShape().attributes, rows = new Map<string, Set<string>>();
  for (let i = 0; i < position.count; i++) {
    if (normal.getZ(i) < 0.99 || Math.abs(position.getZ(i) - SHELL.hl) > 1e-4) continue;
    const y = position.getY(i).toFixed(3);
    rows.set(y, (rows.get(y) ?? new Set()).add(uv.getY(i).toFixed(5)));
  }
  const heights = [...rows].map(([y, at]) => { assert.equal(at.size, 1, `one row at ${y} m`); return [Number(y), Number([...at][0])]; }).sort((a, b) => a[0] - b[0]);
  assert.ok(heights.length >= 2);
  for (let i = 1; i < heights.length; i++) assert.ok(heights[i][1] > heights[i - 1][1]);
});
