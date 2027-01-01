import * as THREE from 'three';
import { $, TOUCH } from './dom.ts';
import type { Game, Tool } from './main.ts';
import { BULL } from './sim/bull.ts';
import type { Collision } from './sim/collision.ts';
import { TYPES, type ZombieType } from './sim/types.ts';
import type { Point } from './sim/util.ts';

/** The key that calls one of each kind. */
const CALLS: Record<ZombieType, string> = { walker: 'KeyT', runner: 'KeyY', bloater: 'KeyU', flyer: 'KeyI', brute: 'KeyO', bull: 'KeyP' };
const SIGHT = 120; // metres from which a spectator can still point at a place

const _way = new THREE.Vector3(), _at = new THREE.Vector3();

/** Who asks for a zombie: a player, or a spectator, who points at the place. */
interface Caller { eye: THREE.Vector3; focus: Point; yaw: number; pitch: number; ghost: boolean }
interface Standing { pos: Point; type: ZombieType; alive: boolean }

/** Where one of a kind has room and can be seen: ahead of a player, or around what a spectator looks at. */
export function spotFor(type: ZombieType, { eye, focus, yaw, pitch, ghost }: Caller, world: Collision, others: Standing[]): THREE.Vector3 | null {
  const { nav, wide } = world, { radius, boss } = TYPES[type], bull = type === 'bull', room = bull ? BULL.room : radius, grid = bull ? wide : nav;
  const aim = ghost && world.raycast(eye, _way.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), SIGHT), from = aim ? aim.point : focus;
  for (let i = 0; i < 24; i++) for (const far of aim ? [0, 2, 4, 7, 11, 16] : boss ? [18, 14, 22, 11] : [9, 7, 12, 5]) { // straight ahead first, then further and further to the sides
    const way = yaw + Math.PI + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 12), x = from.x + Math.sin(way) * far, z = from.z + Math.cos(way) * far, c = grid.index(x, z, from.y);
    if (!grid.playable(c) || grid.blocked[c] || ![0, 1, 2, 3, 4, 5, 6, 7].every((k) => nav.canStand(x + Math.cos(k * Math.PI / 4) * room, z + Math.sin(k * Math.PI / 4) * room, from.y))) continue;
    if (others.some((o) => o.alive && Math.hypot(o.pos.x - x, o.pos.z - z) < TYPES[o.type].radius + radius + 0.2)) continue;
    const y = nav.heightAt(x, z, from.y);
    if (world.hasLineOfSight(eye, _at.set(x, y + (bull ? 2 : 1), z))) return _at.setY(y);
  }
  return null;
}

/** `npm run sandbox`: no main menu and no waves, but everything there is to try. Only main.ts asks for this file, and never in a build. */
export class Sandbox {
  game: Game;
  /** The rows of buttons it adds to the pause menu. */
  rows: Tool[][];
  #froze = 0;

  constructor(game: Game) {
    this.game = game;
    $('quit').textContent = 'Recomeçar';
    $('quit').onclick = () => game.play(true);
    $('toMenu').hidden = true;
    $('tools').classList.add('many');
    const many = (type: ZombieType) => game.horde.list.filter((z) => z.alive && z.type === type).length;
    this.rows = [
      (Object.keys(CALLS) as ZombieType[]).map((type) => ({ key: CALLS[type], text: () => `Chamar ${TYPES[type].name}${many(type) ? ` (${many(type)})` : ''}`, press: () => this.call(type) })),
      [
        { key: 'KeyC', text: () => `Congelar zumbis: ${game.horde.frozen ? 'sim' : 'não'}`, press: () => this.freeze() },
        { key: 'KeyN', text: () => `Espectador: ${game.player.ghost ? 'sim' : 'não'}`, press: () => this.spectate() },
        { key: 'Enter', text: () => 'Encher a munição', press: () => game.weapons.fill() },
      ],
    ];
  }

  /** A new game: every weapon, and no zombies yet. */
  begin() {
    this.game.weapons.fill();
    this.game.hud.banner('Sandbox', TOUCH ? 'Pause para chamar zumbis' : 'Clique para olhar em volta. Esc mostra os botões e suas teclas');
  }

  /** The time by which zombies are drawn: frozen ones do not even breathe. */
  get still() { return this.game.horde.frozen ? this.#froze : this.game.time; }

  /** One zombie, right now. */
  call(type: ZombieType) {
    const { horde, waves, world, player, hud } = this.game, spot = spotFor(type, player, world, horde.list) ?? waves.findSpawn();
    if (spot) horde.spawn(type, spot.x, spot.z, 1, spot.y); else hud.toast(`Sem lugar para: ${TYPES[type].name}`);
  }

  freeze() {
    const { horde, time, hud } = this.game;
    this.#froze = time;
    horde.freeze(!horde.frozen);
    hud.toast(horde.frozen ? 'Zumbis congelados' : 'Zumbis soltos');
  }

  spectate() {
    const { player, hud } = this.game;
    player.haunt(!player.ghost);
    hud.toast(player.ghost ? 'Modo espectador' : 'De volta ao jogo');
  }
}
