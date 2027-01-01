import * as THREE from 'three';
import { Horde } from '../src/sim/zombies.ts';
import { Waves } from '../src/sim/waves.ts';
import { Pickups } from '../src/sim/pickups.ts';
import { Acid } from '../src/sim/acid.ts';
import { Rocks } from '../src/sim/rocks.ts';
import { BALL, Ball } from '../src/sim/ball.ts';
import { Doors } from '../src/sim/doors.ts';
import { Grenades } from '../src/sim/grenades.ts';
import { Fog } from '../src/sim/fog.ts';
import { Rain } from '../src/sim/rain.ts';
import { Storm } from '../src/sim/storm.ts';
import { Story, onMission } from '../src/sim/story.ts';
import { Snapshots } from '../src/sim/snapshots.ts';
import type { Collision } from '../src/sim/collision.ts';
import type { GameEvent, Host, HostPlayer } from '../src/sim/host.ts';
import { KNOCKOUT, besideFriend } from '../src/sim/knockout.ts';
import { hitTestStates } from '../src/sim/pose.ts';
import type { ZombiePose } from '../src/sim/types.ts';
import { KNIFE, SECONDARY, fireShot, landCut, type BlastKind, type HitTest, type KillerKind, type Wound } from '../src/sim/weapons.ts';
import { clamp, xyz, type Triple } from '../src/sim/util.ts';
import { MAX_PLAYERS, TICK, encodeSnapshot, type CutMessage, type HelpMessage, type RoomSummary, type Score, type SecondMessage, type ServerMessage, type ShotMessage, type TossMessage, type UseMessage } from '../src/sim/protocol.ts';
import { ServerPlayer, type Send, type Untrusted } from './player.ts';

const FIRST_BREAK = 20;    // seconds for friends to join before the first wave
const OVER = 12;           // seconds the final scores stay up before a new game
const FIELD_EVERY = 0.5;   // seconds between path updates, the costliest thing a room does
const FIELD_REACH = 90;    // metres; zombies further out are moved closer anyway
const STORY_EVERY = 0.2;   // seconds between messages about Diógenes while he walks or works
const REWIND = 0.6;        // furthest a shot may look into the past, in seconds
const LAG = 1.35;          // how much further away things may be than for the player, who sees everything a little late
const IDLE_LIMIT = 180;    // seconds without touching the mouse

/** One game: up to 16 players against the same horde. Runs whether or not anyone is ready. */
export class Room implements Host {
  code: string;
  world: Collision;
  time = 0;
  began = 0;               // the `time` at which the current game began
  players: ServerPlayer[] = [];
  events: GameEvent[] = [];
  past = new Snapshots<{ time: number; zombies: ZombiePose[] }>();
  strikeDelay = 0.12;      // players see a blow about this much after it happens here
  over = false;
  overT = 0;
  fieldT = 0;
  rosterT = 0;
  late = 0;                // ms the slowest recent step came too late, set by the loop in app.ts
  timer?: NodeJS.Timeout;  // the next step, also set there
  horde: Horde;
  waves: Waves;
  pickups: Pickups;
  acid: Acid;
  rocks: Rocks;
  grenades: Grenades;
  ball: Ball;
  story: Story;
  doors: Doors;
  storm: Storm;
  storyT = 0;              // seconds until everyone hears about the mission again
  fog = new Fog();
  rain = new Rain();

  constructor({ code, map }: { code: string; map: Collision }) {
    this.code = code;
    this.world = map.fork();
    this.horde = new Horde(this);
    this.waves = new Waves(this, { firstBreak: FIRST_BREAK });
    this.pickups = new Pickups(this);
    this.acid = new Acid(this);
    this.rocks = new Rocks(this);
    this.grenades = new Grenades(this);
    this.ball = new Ball(this);
    this.doors = new Doors(this);
    this.story = new Story(this, this);
    this.storm = new Storm(this, this.rain);
  }

  get clock() { return this.time - this.began; }
  get full() { return this.players.length >= MAX_PLAYERS; }
  get summary(): RoomSummary { return { code: this.code, players: this.players.length, wave: Math.max(1, this.waves.n) }; }
  get #roster(): Score[] { return this.players.map((p) => ({ id: p.id, name: p.name, score: p.score, kills: p.kills, heads: p.heads, downs: p.downs, acc: p.shots ? Math.round((p.hits / p.shots) * 100) : 0, ping: p.connection?.latency })); }

  emit(event: GameEvent) { this.events.push(event); }
  #all(data: string | ArrayBuffer) { for (const p of this.players) p.send(data); }

  /** Written out once, however many players there are. */
  #say(message: ServerMessage) { this.#all(JSON.stringify(message)); }

  join(name: string, send: Send) {
    let id = 1;
    while (this.players.some((p) => p.id === id)) id++;
    name = this.#unique(name);
    const player = new ServerPlayer(this, id, name, send);
    const at = this.#startFor(player);
    this.players.push(player);
    send({ t: 'joined', code: this.code, you: id, pickups: this.pickups.list.map(({ kind, ...p }) => ({ ...p, k: kind })) });
    send({ t: 'story', s: this.story.state });
    send({ t: 'doors', lots: this.doors.lots, list: this.doors.list });
    player.place(at, 'join');
    this.emit({ e: 'joined', name });
    this.rosterT = 0;
    return player;
  }

  leave(player: ServerPlayer) {
    this.#letGo(player);
    this.players = this.players.filter((p) => p !== player);
    for (const z of this.horde.list) if (z.target === player) z.target = null;
    this.emit({ e: 'left', name: player.name });
    this.rosterT = 0;
    if (this.players.length && !this.over && !this.players.some((p) => p.alive)) this.#end();
  }

  /** Two people may pick the same nickname; the kill feed still has to tell them apart. */
  #unique(name: string) {
    const taken = (n: string) => this.players.some((p) => p.name.toLowerCase() === n.toLowerCase());
    let n = name;
    for (let i = 2; taken(n); i++) n = `${name} (${i})`;
    return n;
  }

  /** Next to someone who is still fighting, or at the car park. */
  #startFor(player: ServerPlayer) {
    const { nav, home } = this.world;
    const friend = this.players.find((p) => p !== player && p.alive);
    const cx = friend ? friend.pos.x : nav.cellX(home), cz = friend ? friend.pos.z : nav.cellZ(home);
    const angle = player.id * 2.4, r = friend ? 2 : 1 + player.id * 0.3;
    let c = nav.nearestOpen(cx + Math.cos(angle) * r, cz + Math.sin(angle) * r, 30, false, friend?.pos.y);
    if (c < 0) c = home;
    const x = nav.cellX(c), z = nav.cellZ(c);
    return new THREE.Vector3(x, nav.heightAt(x, z, nav.ground[c]) + 0.05, z);
  }

  /** Judges an attack by where the zombies were on that player's screen. */
  #asSeen(then: number): HitTest {
    const at = clamp(then, this.time - REWIND, this.time), states = this.past.at(at, 'zombies');
    return (o, d, far) => hitTestStates(states.filter((z) => this.horde.get(z.id)?.alive), at, o, d, far);
  }

  shoot(player: ServerPlayer, m: Untrusted<ShotMessage>) {
    const shot = player.takeShot(m);
    if (!shot || this.over) return;
    const to: Triple[] = [];
    const result = fireShot(shot, this.world, this.#asSeen(shot.at), this.horde, player, (p) => { if (p.i % 2 === 0) to.push(xyz(p.end)); this.ball.struck(shot.origin, p.dir, p.dist, BALL.shot, player.id); });
    this.emit({ e: 'shot', by: player.id, w: shot.weapon, to, two: shot.two });
    if (!result) return;
    player.hits++;
    this.#credit(player, shot.weapon, result.kills);
    player.send({ t: 'mark', head: result.head, kill: result.kills.length > 0 });
  }

  cut(player: ServerPlayer, m: Untrusted<CutMessage>) {
    const cut = player.takeCut(m);
    if (!cut || this.over) return;
    this.emit({ e: 'cut', by: player.id, b: cut.blow });
    const result = landCut(cut, this.world, this.#asSeen(cut.at), this.horde, player);
    this.ball.struck(cut.origin, cut.dir, KNIFE[cut.blow].reach, BALL.cut, player.id, 0.25);
    if (!result) return;
    this.#credit(player, 'knife', result.kills);
    player.send({ t: 'mark', head: result.head, kill: result.kills.length > 0, knife: true });
  }

  toss(player: ServerPlayer, m: Untrusted<TossMessage>) {
    const thrown = !this.over && player.takeToss(m);
    if (thrown) this.grenades.toss(player, thrown.origin, thrown.dir);
  }

  second(player: ServerPlayer, m: Untrusted<SecondMessage>) {
    const pulled = !this.over && player.takeSecond(m);
    if (pulled) SECONDARY[pulled.kind].pull(this, player, pulled.origin, pulled.dir);
  }

  /** Whatever E is for where they stand. */
  use(player: ServerPlayer, { n, door }: Untrusted<UseMessage>) {
    if (this.over || player.helpless) return;
    player.idle = 0;
    if (typeof door === 'number') this.doors.use(player, LAG, door);
    else this.story.use(player, LAG, typeof n === 'number' ? n : -1);
  }

  /** E is held beside a friend who is knocked out, or let go. Only one can help at a time. */
  help(player: ServerPlayer, { id }: Untrusted<HelpMessage>) {
    player.idle = 0;
    if (id === player.helps) return; // a repetition must not begin anew
    this.#letGo(player);
    const friend = this.players.find((p) => p.id === id);
    if (this.over || !player.alive || player.helpless || player.roll > 0 || !friend?.down || this.#helperOf(friend) || !besideFriend(player.pos, friend.pos, LAG)) return;
    player.helps = friend.id;
  }
  #helperOf(friend: ServerPlayer) { return this.players.find((p) => p.helps === friend.id); }
  #letGo(player: ServerPlayer) {
    const friend = this.players.find((p) => p.id === player.helps);
    if (friend) friend.helped = 0; // whoever comes next has to begin again
    player.helps = 0;
  }

  /** Time runs out for whoever is knocked out, except while a friend helps them up. */
  #knockouts() {
    for (const p of this.players) {
      if (!p.helps) continue;
      const friend = this.players.find((q) => q.id === p.helps);
      if (!friend?.down || !p.alive || p.stunned || !besideFriend(p.pos, friend.pos, LAG)) this.#letGo(p);
    }
    for (const p of this.players) {
      if (!p.down) continue;
      const by = this.#helperOf(p);
      if (!by) {
        p.down = Math.max(0, p.down - TICK);
        if (!p.down) this.emit({ e: 'out', id: p.id, name: p.name });
      } else if ((p.helped += TICK) > KNOCKOUT.help + TICK / 2) { // one step more, as the first one was not a whole one
        this.#letGo(by);
        p.getUp(by.name);
        this.emit({ e: 'saved', id: p.id, name: p.name, by: by.id, who: by.name });
      }
    }
  }

  reward(to: HostPlayer, points: number) {
    const player = this.players.find((p) => p === to);
    if (player) player.score += points;
  }

  onBlast(by: HostPlayer, kills: Wound[], w: BlastKind) {
    const player = this.players.find((p) => p === by);
    if (!player) return; // left while it was in the air
    this.#credit(player, w, kills);
    player.send({ t: 'mark', head: false, kill: kills.length > 0 });
  }

  #credit(player: ServerPlayer, w: KillerKind, kills: Wound[]) {
    for (const { zombie, head } of kills) {
      player.kills++;
      if (head) player.heads++;
      player.score += Math.round(zombie.def.score * (head ? 1.5 : 1));
      this.emit({ e: 'kill', by: player.id, name: player.name, w, h: head ? 1 : 0, k: zombie.type });
      this.pickups.lootFrom(zombie, player);
    }
  }

  onDown(player: ServerPlayer) {
    player.downs++;
    this.emit({ e: 'down', id: player.id, name: player.name });
    if (this.players.some((p) => p.alive)) player.down = KNOCKOUT.lasts;
    else this.#end(); // nobody is left to help
  }

  onWaveCleared(n: number) {
    for (const p of this.players) {
      p.score += n * 250;
      if (p.alive) p.heal(25);
      else { p.restock(); p.place(this.#startFor(p), 'revive'); }
      p.collect('wave');
    }
  }

  #end() {
    this.over = true;
    for (const p of this.players) p.down = p.helped = p.helps = 0;
    this.overT = OVER;
    this.rosterT = 0;
    this.emit({ e: 'over', n: this.waves.n });
  }

  #restart() {
    this.over = false;
    this.began = this.time;
    this.fog.reset();
    this.rain.reset();
    this.horde.clear(); this.acid.clear(); this.rocks.clear(); this.grenades.clear(); this.ball.clear(); this.pickups.clear(); this.past.clear();
    this.doors.clear();
    this.story.clear();
    this.storm.clear();
    this.waves.reset();
    this.events = [];
    for (const p of this.players) { p.newGame(); p.hp = 0; }
    for (const p of this.players) p.place(this.#startFor(p), 'restart');
    this.rosterT = 0;
  }

  /** One step of the game, always TICK long. */
  tick() {
    this.time += TICK;
    for (const p of this.players) p.update();
    for (const p of this.players.filter((q) => q.idle > IDLE_LIMIT)) p.kick('idle');
    if (!this.players.length) return;

    this.fieldT -= TICK;
    if (this.fieldT <= 0) {
      this.fieldT = FIELD_EVERY;
      const alive = this.players.filter((p) => p.alive);
      const { bait } = this.story;
      if (alive.length) this.doors.lead([...alive, ...(bait ? [bait] : [])].map((p) => p.pos), FIELD_REACH);
    }
    if (this.over) { this.overT -= TICK; if (this.overT <= 0) this.#restart(); }
    else {
      this.waves.update(TICK);
      this.pickups.spread(TICK);
      if (this.story.update(TICK)) this.rosterT = 0;
      this.storm.update(TICK);
      if (!onMission(this.story.state)) {
        if (this.fog.update(this.clock)) { this.emit({ e: 'fog' }); this.rosterT = 0; }
        if (this.rain.update(this.clock)) this.rosterT = 0; // no message: the roster tells them
      }
    }
    this.#knockouts();
    this.horde.update(TICK);
    this.pickups.update(TICK);
    this.acid.update(TICK);
    this.rocks.update(TICK);
    this.grenades.update(TICK);
    this.ball.update(TICK);

    const { waves, horde, players, time } = this;
    this.past.push({ time, zombies: horde.list.map((z) => ({
      id: z.id, type: z.type, state: z.state, t: z.t, pos: z.pos.clone(), yaw: z.yaw, gait: z.gait, phase: z.phase, climb: z.climb, fall: z.fall, size: z.size, speed: z.speed,
    })) });
    if (this.events.length) { this.#say({ t: 'ev', at: time, ev: this.events }); this.events = []; }
    this.storyT -= TICK;
    if (this.story.dirty || (this.storyT <= 0 && this.story.lively)) { this.story.dirty = false; this.storyT = STORY_EVERY; this.#say({ t: 'story', s: this.story.state }); }
    if (this.doors.dirty) { this.doors.dirty = false; this.#say({ t: 'doors', lots: this.doors.lots, list: this.doors.list }); }
    this.rosterT -= TICK;
    if (this.rosterT <= 0) { this.rosterT = 1; this.#say({ t: 'roster', list: this.#roster, late: Math.round(this.late), began: this.began, fog: this.fog.event, rain: this.rain.event }); this.late = 0; }
    this.#all(encodeSnapshot({
      time, wave: waves.n, phase: this.over ? 'over' : waves.phase, timer: this.over ? this.overT : waves.timer, remaining: waves.remaining, players, zombies: horde.list, balls: [this.ball],
    }));
  }
}
