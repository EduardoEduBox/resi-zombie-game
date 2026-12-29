import { PROTOCOL, type ClientMessage, type ServerMessage } from './sim/protocol.ts';

const URL_ = import.meta.env.VITE_SERVER_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const WAKE_PATH = '/api/wake';       // exists only on AWS, where the server sleeps when unused
const WAKE_FOR = 150_000;            // ms to keep trying while the server starts
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'; // CloudFront signs requests to Lambda and needs the hash of the (empty) body

/** One function per message of the server, plus one for snapshots and one for the end of the connection. */
export type Handlers = { [M in ServerMessage as M['t']]: (message: M) => void } & {
  snapshot(data: ArrayBuffer): void;
  closed(): void;
};

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function dial() {
  return new Promise<WebSocket>((ok, no) => {
    const ws = new WebSocket(URL_);
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => { ws.close(); no(new Error('timeout')); }, 6000);
    ws.onopen = () => { clearTimeout(timer); ok(ws); };
    ws.onerror = () => { clearTimeout(timer); no(new Error('refused')); };
  });
}

/** Asks for the server to be started. Tells the state of its instance and what has started on it, or null when nothing is there to start it. */
async function wake(): Promise<{ state: string; log?: string[] } | null> {
  try {
    const res = await fetch(WAKE_PATH, { method: 'POST', headers: { 'x-amz-content-sha256': EMPTY_SHA256 } });
    const answer = res.ok ? await res.json() : null;
    return answer?.state ? answer : null;
  } catch { return null; }
}

/** Takes one line of what happens while the server starts, and who says so. */
export type Report = (from: 'ec2' | 'boot' | 'game', text: string) => void;
const INSTANCE: Record<string, string> = {
  stopped: 'desligado, porque ninguém estava jogando. Ligar leva cerca de um minuto',
  stopping: 'desligando. Só dá para ligar depois que terminar',
  pending: 'ligando',
  running: 'ligado',
};

/** The connection to the server. */
export class Net {
  handlers: Handlers;
  ws: WebSocket | null = null;
  dialing: Promise<boolean> | null = null;
  turn = 0; // goes up with close(), so that whatever was still waiting gives up

  constructor(handlers: Handlers) { this.handlers = handlers; }

  get open() { return this.ws?.readyState === WebSocket.OPEN; }

  /** Tries once, and never starts the server. */
  reach(): Promise<boolean> {
    if (this.open) return Promise.resolve(true);
    return this.dialing ??= this.#dial();
  }

  async #dial() {
    const { turn } = this;
    try {
      const ws = await dial();
      if (turn !== this.turn) { ws.close(); return false; }
      this.#attach(ws);
      return true;
    } catch { return false; }
    finally { if (turn === this.turn) this.dialing = null; }
  }

  /** Connects, starting the server first if it is asleep. False when close() came first. */
  async start(report: Report) {
    const { turn } = this, since = performance.now(), told = new Set<string>();
    const say: Report = (from, text) => { if (turn === this.turn && !told.has(from + text)) { told.add(from + text); report(from, text); } };
    for (let first = true; turn === this.turn; first = false) {
      // Asking every time also covers a server that was just shutting down the first time.
      const asked = wake().then((answer) => {
        if (answer) say('ec2', INSTANCE[answer.state] ?? answer.state);
        for (const line of answer?.log ?? []) say('boot', line);
        return answer;
      });
      if (await this.reach()) { say('game', 'conectado'); return true; }
      const answer = await asked;
      if (turn !== this.turn) break;
      if ((first && !answer) || performance.now() - since > WAKE_FOR) throw new Error('unreachable');
      if (answer?.state === 'running') say('game', 'ainda não respondeu');
      await wait(2500);
    }
    return false;
  }

  #attach(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return;
      if (typeof data !== 'string') { this.handlers.snapshot(data); return; }
      const m: ServerMessage = JSON.parse(data);
      // A newer server may send something this page has never heard of.
      (this.handlers[m.t] as ((message: ServerMessage) => void) | undefined)?.(m);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.handlers.closed(); } };
  }

  hello(name: string) { this.send({ t: 'hello', v: PROTOCOL, name }); }
  send(m: ClientMessage | ArrayBuffer) { if (this.open) this.ws!.send(m instanceof ArrayBuffer ? m : JSON.stringify(m)); }

  close() {
    this.turn++;
    this.dialing = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
