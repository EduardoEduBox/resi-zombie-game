import { Net, type Report } from './net.ts';
import { Online } from './online.ts';
import { $ } from './dom.ts';
import type { Game, Store } from './main.ts';
import { MAX_PLAYERS, NAME_LENGTH, type ClientMessage, type KickReason, type Refusal, type RoomSummary } from './sim/protocol.ts';

const REFRESH = 3000; // ms between looks at the list of rooms
const RETRY = 3;      // looks between two tries to reach a server that did not answer
const ERRORS: Record<Refusal | KickReason, string> = {
  missing: 'Essa sala já fechou.',
  full: `Essa sala já tem ${MAX_PLAYERS} jogadores.`,
  busy: 'O servidor está sem espaço para outra sala agora. Entre em uma aberta ou tente mais tarde.',
  version: 'O jogo foi atualizado. Recarregue a página para jogar online.',
  name: 'Escolha um apelido primeiro.',
  idle: 'Você saiu da sala por ficar 3 minutos sem se mexer.',
  crash: 'A sala parou por um erro no servidor. Crie uma nova.',
};

/** The multiplayer menu: nickname, rooms, and the way in and out of them. */
export class Lobby {
  game: Game;
  store: Store;
  name: HTMLInputElement;
  net: Net;
  /** Waiting for the server to answer a request. */
  waiting = false;
  /** Counts the seconds at the end of the log while the server starts. */
  clock = 0;

  constructor(game: Game, store: Store) {
    this.game = game;
    this.store = store;
    this.name = $<HTMLInputElement>('nick');
    this.name.maxLength = NAME_LENGTH;
    this.name.value = store.get('name', '');
    this.net = new Net({
      snapshot: (data) => game.online?.snapshot(data),
      ev: (m) => game.online?.ev(m),
      place: (m) => game.online?.place(m),
      hurt: (m) => game.online?.hurt(m),
      daze: (m) => game.online?.daze(m),
      up: (m) => game.online?.up(m),
      mark: (m) => game.online?.mark(m),
      got: (m) => game.online?.got(m),
      story: (m) => game.online?.tell(m),
      doors: (m) => game.online?.doors(m),
      roster: (m) => game.online?.scores(m),
      rooms: ({ list }) => this.#showRooms(list),
      joined: (m) => { this.#busy(false); this.status(''); this.#clearLog(); game.enterOnline(new Online(game, this.net, m)); },
      error: ({ why }) => { this.#busy(false); this.status(ERRORS[why] ?? 'O servidor recusou o pedido.', true); if (why === 'name') this.name.focus(); },
      kicked: ({ why }) => { game.exitOnline(); this.status(ERRORS[why] ?? 'Você foi removido da sala.', true); },
      closed: () => {
        const inRoom = !!game.online, { waiting } = this;
        if (inRoom) game.exitOnline();
        this.#busy(false);
        this.#showRooms([]);
        if (inRoom) this.status('A conexão com o servidor caiu. Se a sala ainda estiver aberta, ela aparece na lista.', true);
        else if (waiting) this.status('Desconectado do servidor. Tente de novo.', true);
        if (game.state === 'lobby') this.#look();
      },
    });

    this.#lockUntilNamed();
    this.name.oninput = () => this.#lockUntilNamed();
    this.name.onchange = () => store.set('name', this.name.value.trim());
    $('create').onclick = () => this.#create();
    $('lobbyBack').onclick = () => this.hide();
    let looks = 0;
    setInterval(() => { if (game.state === 'lobby' && (this.net.open || ++looks % RETRY === 0)) this.#look(); }, REFRESH);
  }

  get nickname() { return this.name.value.trim(); }

  show() {
    this.game.setState('lobby');
    this.status('');
    this.#clearLog();
    this.#showRooms([]);
    this.#lockUntilNamed();
    (this.nickname ? $('create') : this.name).focus();
    if (!this.net.open) $('noRooms').textContent = 'Procurando salas';
    this.#look();
  }

  hide() { this.net.close(); this.#busy(false); this.status(''); this.#clearLog(); this.game.setState('menu'); }

  status(text: string, bad = false) { $('lobbyStatus').textContent = text; $('lobbyStatus').classList.toggle('bad', bad); }

  /** Nobody gets into a room without a nickname. */
  #lockUntilNamed() {
    const named = !!this.nickname && !this.waiting;
    $<HTMLButtonElement>('create').disabled = !named;
    for (const b of $('rooms').querySelectorAll('button')) b.disabled = !named || b.dataset.full === '1';
  }
  #busy(on: boolean) { this.waiting = on; this.#lockUntilNamed(); }

  /** Asks for the open rooms. A server that is off stays off: only creating a room starts it. */
  async #look() {
    if (this.net.open) { this.net.send({ t: 'rooms' }); return; }
    if (this.waiting) return;
    if (await this.net.reach()) this.net.hello(this.nickname);
    else this.#showRooms([]);
  }

  /** False without a nickname. */
  #ready() {
    if (!this.nickname) { this.status(ERRORS.name, true); this.name.focus(); return false; }
    this.store.set('name', this.nickname);
    this.game.audio.unlock(); // browsers only allow sound after a click
    this.status('');
    this.#busy(true);
    return true;
  }
  #ask(message: ClientMessage) { this.net.hello(this.nickname); this.net.send(message); }

  #join(code: string) { if (this.#ready()) this.#ask({ t: 'join', code }); }

  async #create() {
    if (!this.#ready()) return;
    if (!this.net.open) {
      const log = this.#openLog();
      try { if (!(await this.net.start(log))) return; } // left the menu meanwhile
      catch {
        clearInterval(this.clock);
        this.#busy(false);
        this.status('Não foi possível falar com o servidor. Tente de novo daqui a pouco.', true);
        return;
      }
      clearInterval(this.clock);
    }
    this.#ask({ t: 'create' });
  }

  /** Shows what AWS and the server say while they start, with the seconds since the click. */
  #openLog(): Report {
    this.#clearLog();
    const el = $('serverLog'), now = document.createElement('li'), since = performance.now();
    const seconds = () => `${Math.floor((performance.now() - since) / 1000)} s`;
    const tick = () => { now.firstElementChild!.textContent = seconds(); };
    const cells = (...texts: string[]) => texts.map((text) => { const span = document.createElement('span'); span.textContent = text; return span; });
    now.className = 'now';
    now.ariaHidden = 'true'; // or it would be read out every second
    now.append(...cells(seconds(), '', '…'));
    el.append(now);
    el.hidden = false;
    this.clock = window.setInterval(tick, 1000);
    return (from, text) => {
      const li = document.createElement('li');
      li.append(...cells(seconds(), from, text));
      now.before(li);
      tick(); // never behind the line above it
      el.scrollTop = el.scrollHeight;
    };
  }
  #clearLog() { clearInterval(this.clock); $('serverLog').hidden = true; $('serverLog').replaceChildren(); }

  #showRooms(list: RoomSummary[]) {
    $('rooms').replaceChildren(...list.map((r) => {
      const li = document.createElement('li'), b = document.createElement('button'), info = document.createElement('span');
      info.textContent = `${r.code} · onda ${r.wave} · ${r.players}/${MAX_PLAYERS} jogadores`;
      b.type = 'button';
      b.textContent = r.players >= MAX_PLAYERS ? 'Cheia' : 'Entrar';
      b.dataset.full = r.players >= MAX_PLAYERS ? '1' : '';
      b.onclick = () => this.#join(r.code);
      li.append(info, b);
      return li;
    }));
    $('noRooms').textContent = 'Nenhuma ainda. Crie a primeira.';
    $('noRooms').hidden = list.length > 0;
    this.#lockUntilNamed();
  }
}
