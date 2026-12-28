import assert from 'node:assert/strict';
import { test } from 'node:test';

const file = '../src/credits.ts'; // in a variable, because the types behind it need a browser and this file is checked without
interface Contributor { login: string; type: string; contributions: number }
const { people } = await import(file) as { people(list: Contributor[]): Contributor[] };

test('the credits name people, in the order of GitHub, and no bots or AI agents', () => {
  const of = (login: string, type = 'User') => ({ login, type, contributions: 1 });
  const list = [of('almeidiano'), of('claude'), of('Copilot'), of('dependabot[bot]', 'Bot'), of('some-app', 'Bot'), of('leehcode')];
  assert.deepEqual(people(list).map((c) => c.login), ['almeidiano', 'leehcode']);
});
