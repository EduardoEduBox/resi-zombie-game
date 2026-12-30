import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CALM, Daylight } from '../src/daylight.ts';
import { RainView } from '../src/rain.ts';
import { Rain, RAIN, cloudsAt, rainAt } from '../src/sim/rain.ts';
import { shared } from '../src/surfaces.ts';

test('rain comes after a while, lasts a few minutes, and rests before the next', () => {
  const rain = new Rain(), always = () => 0;
  assert.equal(rain.update(RAIN.first, always), null);
  const first = rain.update(RAIN.first + 1, always)!;
  assert.equal(first.duration, RAIN.min);
  assert.equal(rain.update(first.start + first.duration + RAIN.cooldown, always), null);
  assert.ok(rain.update(first.start + first.duration + RAIN.cooldown + 1, always));
  rain.reset();
  assert.equal(rain.event, null);
  assert.ok(rain.start(RAIN.first, () => 0.999).duration < RAIN.max);
});

test('rain comes on gradually, goes on in gusts, and eases off before its end', () => {
  const event = { start: 10, duration: RAIN.min };
  const at = (age: number) => rainAt(event, event.start + age);
  assert.equal(at(0), 0);
  assert.ok(at(RAIN.rise / 2) > 0 && at(RAIN.rise / 2) < 1);
  assert.ok(at(event.duration / 2) > 0.8);
  assert.ok(at(event.duration - 1) < at(event.duration - RAIN.fade));
  assert.equal(at(event.duration), 0);
  assert.equal(rainAt(null, 10), 0);
});

test('rain darkens the sky, brings clouds and wets the ground, and clear weather changes none of it', () => {
  const daylight = new Daylight(new THREE.Scene()), focus = { x: 0, y: 0, z: 0 }, day = { part: 'day' as const, share: 0.5 };
  const brightness = () => daylight.uniforms.sky.value.reduce((sum, c) => sum + c.r + c.g + c.b, 0);
  daylight.update(day, focus);
  const clear = { sky: brightness(), fog: daylight.fog.density, sun: daylight.light.color.r };
  daylight.update(day, focus, 0, { rain: 1, clouds: 1, flash: 0, clock: 0 });
  assert.ok(brightness() < clear.sky * 0.8);
  assert.ok(daylight.fog.density > clear.fog);
  assert.ok(daylight.light.color.r < clear.sun);
  assert.equal(daylight.uniforms.cover.value, 1);
  assert.equal(shared.wet.value, 1);
  daylight.update(day, focus, 0, CALM);
  assert.equal(brightness(), clear.sky);
  assert.equal(daylight.fog.density, clear.fog);
  assert.equal(daylight.uniforms.cover.value, 0);
  assert.equal(shared.wet.value, 0);
});

test('lightning lights the sky, and its thunder comes after the flash, only while it rains hard', () => {
  const thunder: [after: number, far: number][] = [];
  const view = new RainView({ rain: () => {}, thunder: (after, far) => { thunder.push([after, far]); }, hushThunder: () => {} });
  const eye = new THREE.Vector3(), bright = new THREE.Color();
  const frame = (dt: number, amount: number, indoors = false) => view.update(dt, 0, eye, amount, bright, 100, indoors);
  for (let t = 0; t < 60; t += 0.1) frame(0.1, 0.2);
  assert.equal(thunder.length, 0, 'light rain does not strike');
  for (let t = 0; t < 60 && !thunder.length; t += 0.1) frame(0.1, 1);
  assert.equal(thunder.length, 1);
  assert.ok(view.flash > 0.6);
  assert.ok(thunder[0][0] > 0 && thunder[0][0] <= 4);
  for (let t = 0; t < 2; t += 0.1) frame(0.1, 1);
  assert.ok(view.flash < 0.05);
  for (let t = 0; t < 3; t += 0.1) frame(0.1, 1, true);
  assert.ok(view.flash < 0.001, 'the sky is not seen from inside');
});

test('very low graphics show blocks instead of streaks and splashes, and only while it rains', () => {
  const view = new RainView({ rain: () => {}, thunder: () => {}, hushThunder: () => {} });
  const seen = (plain: boolean, amount: number) => {
    view.plain = plain;
    view.update(0.1, 0, new THREE.Vector3(), amount, new THREE.Color(), 100, false);
    return view.group.children.filter((o) => o.visible).map((o) => o.type);
  };
  assert.deepEqual(seen(true, 1), ['Points']);
  assert.deepEqual(seen(false, 1), ['LineSegments', 'Mesh']);
  for (const plain of [true, false]) assert.deepEqual(seen(plain, 0), []);
});

test('a pause holds the storm, and a new game calls off what is left of it', () => {
  let strikes = 0, heard = 0, hushed = 0;
  const view = new RainView({ rain: () => { heard++; }, thunder: () => { strikes++; }, hushThunder: () => { hushed++; } });
  const frame = (dt: number) => view.update(dt, 0, new THREE.Vector3(), 1, new THREE.Color(), 100, false);
  for (let t = 0; t < 600; t++) frame(0);
  assert.equal(strikes, 0, 'no lightning while paused, however long');
  assert.equal(heard, 0);
  for (let t = 0; t < 60 && !strikes; t += 0.1) frame(0.1);
  const flash = view.flash;
  for (let t = 0; t < 600; t++) frame(0);
  assert.equal(strikes, 1);
  assert.equal(view.flash, flash);
  view.reset();
  assert.equal(view.flash, 0);
  assert.equal(hushed, 1);
});

test('clouds move in before the rain, bit by bit, and stay until it is over', () => {
  const event = { start: 10, duration: RAIN.max };
  let before = 0;
  for (let age = 0; age <= event.duration; age += 0.25) {
    const clouds = cloudsAt(event, event.start + age), rain = rainAt(event, event.start + age);
    assert.ok(Math.abs(clouds - before) < 0.03, `no jump after ${age} s`);
    assert.ok(rain <= clouds, `no rain without clouds after ${age} s`);
    before = clouds;
  }
  assert.ok(cloudsAt(event, event.start + RAIN.rise * 0.3) > 0.2);
  assert.equal(rainAt(event, event.start + RAIN.rise * 0.3), 0);
});
