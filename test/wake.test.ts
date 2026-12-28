import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// The function that wakes the server lives inside the template. Anybody may call it, so what it tells matters.
const template = await readFile(new URL('../infra/template.yaml', import.meta.url), 'utf8');
const source = /ZipFile: \|\n((?: {10}.*\n)+)/.exec(template)![1].replace(/^ {10}/gm, '');
const LAUNCHED = new Date('2026-01-01T12:00:00Z');

interface Answer { state: string | null; log: string[] }
/** Calls it with an instance in this state and with this on its console. */
async function wake(state: string, { console: text = '', at = new Date(+LAUNCHED + 20_000), fails = false, method = 'POST' } = {}) {
  const sent: string[] = [], exports: { handler?(event: unknown): Promise<{ statusCode: number; body: string }> } = {};
  const command = (name: string) => class { name = name; };
  const sdk = {
    DescribeInstancesCommand: command('describe'), StartInstancesCommand: command('start'), GetConsoleOutputCommand: command('console'),
    EC2Client: class {
      async send({ name }: { name: string }) {
        sent.push(name);
        if (name === 'describe') return { Reservations: [{ Instances: [{ State: { Name: state }, LaunchTime: LAUNCHED }] }] };
        if (name === 'console' && fails) throw new Error('denied');
        return { Output: Buffer.from(text).toString('base64'), Timestamp: at };
      }
    },
  };
  new Function('require', 'exports', 'process', 'console', source)(() => sdk, exports, { env: { INSTANCE_ID: 'i-0123456789abcdef0' } }, { warn() {} });
  const { statusCode, body } = await exports.handler!({ requestContext: { http: { method } } });
  return { statusCode, sent, ...JSON.parse(body) as Answer };
}

const ok = (text: string) => `[\x1b[0;32m  OK  \x1b[0m] ${text}\r\n`;

test('only a server that is off is started', async () => {
  assert.ok(source.length < 4096, 'CloudFormation takes no more than this inside a template');
  assert.deepEqual((await wake('stopped')).sent, ['describe', 'start']);
  for (const state of ['pending', 'running', 'stopping']) assert.ok(!(await wake(state)).sent.includes('start'), state);
  const get = await wake('stopped', { method: 'GET' });
  assert.equal(get.statusCode, 405);
  assert.deepEqual(get.sent, []);
});

test('the boot log tells what started and nothing private', async () => {
  const { state, log } = await wake('running', { console: [
    ok('Started old.service - From the last time.'),
    '[    0.000000] Booting Linux on physical CPU 0x0000000000 [0x413fd0c1]\r\n',
    ok('Reached target \x1b[0;1;39mnetwork-online.target\x1b[0m - Network is Online.'),
    'ci-info: | ens5 | True | 10.20.0.17 | 255.255.255.128 | global |\r\n',
    'ec2: 256 SHA256:abcdef root@ip-10-20-0-17.sa-east-1.compute.internal (ED25519)\r\n',
    ok('Started something for 10.20.0.17.'), ok('Started something on ip-10-20-0-17.'), ok('Started agent of i-0123456789abcdef0.'),
    ok('Found device dev-disk-by.device.'), ok('Started <b>html</b>.'),
    ok('Started \x1b[0;1;39mresi.service\x1b[0m - Resi Game server.'),
  ].join('') });
  assert.equal(state, 'running');
  assert.deepEqual(log, ['Reached target network-online.target - Network is Online.', 'Started resi.service - Resi Game server.']);
});

test('without a log of this start the answer still comes', async () => {
  assert.deepEqual((await wake('running', { console: ok('Started old.service.'), at: new Date(+LAUNCHED - 1) })).log, []);
  const denied = await wake('running', { fails: true });
  assert.deepEqual([denied.statusCode, denied.state, denied.log], [200, 'running', []]);
});
