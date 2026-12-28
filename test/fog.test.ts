import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Daylight } from '../src/daylight.ts';
import { Fog, FOG, fogAt } from '../src/sim/fog.ts';
import * as THREE from 'three';

test('fog waits five minutes, lasts two to four, and has a three-minute cooldown', () => {
  const fog = new Fog(), always = () => 0;
  assert.equal(fog.update(FOG.first, always), null);
  const first = fog.update(FOG.first + 1, always)!;
  assert.equal(first.duration, FOG.min);
  assert.equal(fog.update(first.start + first.duration + FOG.cooldown, always), null);
  assert.ok(fog.update(first.start + first.duration + FOG.cooldown + 1, always));
  fog.reset();
  assert.equal(fog.event, null);
  assert.equal(fog.update(FOG.first, always), null);
  assert.ok(fog.start(FOG.first, () => 0.999).duration < FOG.max);
});

test('the fog front crosses the map and dissipates before its end', () => {
  const event = { start: 10, duration: FOG.min, direction: 1 as const };
  const at = (age: number, x: number) => fogAt(event, event.start + age, x, 0, 0, 100);
  assert.equal(at(0, 0), 0);
  assert.ok(at(FOG.sweep / 2, 0) > 0.7);
  assert.equal(at(FOG.sweep / 2, 100), 0);
  assert.ok(at(FOG.sweep, 100) > 0.7);
  assert.ok(at(event.duration - 1, 0) < at(event.duration - FOG.fade, 0));
  assert.equal(at(event.duration, 0), 0);
  assert.equal(fogAt({ ...event, direction: -1 }, 10 + FOG.sweep / 2, 0, 0, 0, 100), 0);
});

test('the fog substantially reduces viewing distance without changing clear weather', () => {
  const daylight = new Daylight(new THREE.Scene()), focus = { x: 0, y: 0, z: 0 };
  daylight.update({ part: 'day', share: 0.5 }, focus);
  const clear = daylight.fog.density;
  daylight.update({ part: 'day', share: 0.5 }, focus, 1);
  assert.ok(daylight.fog.density > clear * 10);
  daylight.update({ part: 'day', share: 0.5 }, focus);
  assert.equal(daylight.fog.density, clear);
});
