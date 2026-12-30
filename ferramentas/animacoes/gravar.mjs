// Grava as animações dos zumbis em src/sim/moves-data.ts. Uso, na pasta do projeto:
//   node ferramentas/animacoes/gravar.mjs <pasta dos pacotes> [arquivo de saída]
// A pasta precisa ter, dos pacotes gratuitos (CC0) de https://quaternius.com:
//   ual1/AnimationLibrary_Godot_Standard.glb  (Universal Animation Library)
//   ual2/UAL2_Standard.glb                    (Universal Animation Library 2)
// movimentos.js diz o que cada zumbi faz com eles; corpo.js e bicho.js, como o esqueleto vira o corpo do jogo.
// Usa o Chrome; se ele estiver em outro lugar, diga onde na variável CHROME.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const [packs, out = 'src/sim/moves-data.ts'] = process.argv.slice(2), PORT = 5290, DEBUG = 9290;
if (!packs) { console.error('Diga a pasta dos pacotes de animação.'); process.exit(1); }
const FILES = ['/ual1/AnimationLibrary_Godot_Standard.glb', '/ual2/UAL2_Standard.glb'], tmp = mkdtempSync(join(tmpdir(), 'animacoes-'));
const server = await createServer({
  root: process.cwd(), configFile: false, cacheDir: join(tmp, 'vite'), logLevel: 'error',
  optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/utils/SkeletonUtils.js'], exclude: ['@dimforge/rapier3d'] },
  server: { port: PORT, strictPort: true, hmr: false },
  plugins: [{
    name: 'animacoes',
    configureServer(s) {
      s.middlewares.use('/bx', (q, r) => { if (FILES.includes(q.url)) r.end(readFileSync(join(resolve(packs), q.url))); else { r.statusCode = 404; r.end(); } });
      s.middlewares.use('/gravar', (_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta charset=utf-8><body><script type=module src="/ferramentas/animacoes/movimentos.js"></script>'); });
    },
  }],
});
await server.listen();

const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(tmp, 'chrome')}`, '--no-first-run', `http://localhost:${PORT}/gravar`]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 50 && !page; i++) { await wait(300); try { page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((x) => x.type === 'page'); } catch { /* ainda abrindo */ } }
const ws = new WebSocket(page.webSocketDebuggerUrl), asked = new Map(), errors = [];
await new Promise((r) => (ws.onopen = r));
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); asked.get(m.id)?.(m.result); };
let n = 0;
const ask = (method, params = {}) => new Promise((r) => { asked.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (expression) => (await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
await ask('Runtime.enable');
for (let i = 0; i < 100 && !(await run('!!window.pronto2')) && !errors.length; i++) await wait(300);
const json = errors.length ? null : await run('assar()');
if (json) {
  // Cada quadro: x, y e z de 22 juntas, e 8 medidas em metros
  const index = {}, all = [];
  let from = 0;
  for (const { kind, name, dur, loop, rows } of JSON.parse(json).out) {
    for (const row of rows) row.forEach((v, i) => all.push(Math.max(-32767, Math.min(32767, Math.round(v * (i < 66 ? 32767 : 8000))))));
    (index[kind] ??= []).push(`    ${name}: [${from}, ${rows.length}, ${+dur.toFixed(4)}, ${loop ? 1 : 0}],`);
    from += rows.length;
  }
  writeFileSync(out, `// Written by a program, ferramentas/animacoes: how the zombies move, frame by frame. Read by moves.ts, which says what the numbers mean.
// Made from the Universal Animation Library 1 and 2 by Quaternius (CC0), and what each kind of zombie does with them.

/** Of each movement: its first frame, how many it has, how many seconds it takes, and whether it starts over. */
export const CLIPS = {
${Object.entries(index).map(([kind, lines]) => `  ${kind}: {\n${lines.join('\n')}\n  },`).join('\n')}
} as const;
export const FRAMES = '${Buffer.from(new Int16Array(all).buffer).toString('base64')}';
`);
  console.log(`${from} quadros em ${out}`);
} else console.error('Não deu certo:', errors);
await ask('Browser.close');
await server.close();
process.exit(json ? 0 : 1);
