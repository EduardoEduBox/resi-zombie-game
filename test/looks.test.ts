import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { VARIANTS, template } from '../src/characters.ts';
import { placeProps } from '../src/props.ts';
import type { ZombieType } from '../src/sim/types.ts';

test('street lamps, barrels and manholes stand in the open, apart, and always in the same places', async () => {
  const { nav, home } = await loadMap('condo.glb'), start = { x: nav.cellX(home), z: nav.cellZ(home) }, props = placeProps(nav, start);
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
