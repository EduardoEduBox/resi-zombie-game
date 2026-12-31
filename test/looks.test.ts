import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { VARIANTS, template } from '../src/characters.ts';
import { placeProps } from '../src/props.ts';
import { look, shared, surfaceMaterial } from '../src/surfaces.ts';
import type { ZombieType } from '../src/sim/types.ts';

test('street lamps, barrels and manholes stand in the open, apart, and always in the same places', async () => {
  const { nav, home } = loadMap(), start = { x: nav.cellX(home), z: nav.cellZ(home) }, props = placeProps(nav, start);
  assert.deepEqual(placeProps(nav, start), props);
  for (const [list, apart] of [[props.lamps, 17], [props.barrels, 24], [props.manholes, 22]] as const) {
    assert.ok(list.length > 8);
    list.forEach((p, i) => {
      assert.ok(nav.playable(nav.index(p.x, p.z)));
      assert.ok(Math.hypot(p.x - start.x, p.z - start.z) >= 4, 'not on top of whoever starts there');
      for (const q of list.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= apart);
    });
  }
  assert.deepEqual(new Set(props.floods.map((f) => f.kind)), new Set(['grid', 'blinds', 'fan']));
});

test('every part of every zombie says what it is made of', () => {
  for (const kind of Object.keys(VARIANTS) as ZombieType[]) for (let v = 0; v < VARIANTS[kind]; v++) for (const g of Object.values(template(kind, v).geo)) {
    for (const name of ['position', 'normal', 'color', 'surf', 'edge']) assert.equal(g.attributes[name]?.count, g.attributes.position.count, `${kind} ${name}`);
  }
});

test('very low graphics use the simple shader, and going back finds the textures again', () => {
  const { standard, lambert } = THREE.ShaderLib, material = surfaceMaterial();
  const build = (plain: boolean) => {
    look.plain = plain;
    const s = { uniforms: {}, vertexShader: standard.vertexShader, fragmentShader: standard.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    return { ...s, key: material.customProgramCacheKey() };
  };
  try {
    const rich = build(false), plain = build(true);
    assert.notEqual(rich.key, plain.key, 'or three.js would take one for the other');
    assert.ok(rich.fragmentShader.includes('surfColor') && !plain.fragmentShader.includes('surfColor'));
    assert.ok(plain.fragmentShader.endsWith(lambert.fragmentShader.slice(lambert.fragmentShader.indexOf('#include <color_fragment>') + 25)) && plain.fragmentShader.startsWith('#undef STANDARD'));
    for (const s of [rich, plain]) assert.equal(s.uniforms.surfColor, shared.surfColor);
  } finally { look.plain = false; }
});
