import * as THREE from 'three';
import { Faces, ball, box, madeOf, merge, tube, type Space } from './lowpoly.ts';
import { floorOf, PLAN } from './sim/building.ts';
import { DOOR, FAR_V, NEAR, PARTY_WALL, SPOTS, doorAt, isFront, planOf, shellOf, sideOf, storeyOf, type Piece, type Slab, type Thing } from './sim/flats.ts';
import { seeded, type Triple } from './sim/util.ts';

// The inside of the flats that can be entered in this game, drawn from the plans in src/sim/flats.ts, which also decide what
// is solid. A flat is built when its door opens, never before: most of them stay shut. No two have the same colours.
// The drawers and doors that are searched are shapes of their own, so that they can open.

const { room: HIGH } = PLAN;
const plain: Space = (u, y, v) => [u, y, v];

const WALLS = [ // by what a room is: what its walls may be painted, and how high its tiles go
  { paints: ['#c9b98c', '#b9c0a0', '#c8a58c', '#a9b7bd'], band: 0, tiles: '' }, { paints: ['#d8d2c0', '#cfc7a6', '#d3d8d4', '#d9c9b4'], band: 1.45, tiles: '#dfe3dc' },
  { paints: ['#93a5b8', '#b59a9c', '#a8b091', '#c2ae93'], band: 0, tiles: '' }, { paints: ['#dcdcd4', '#cddad8', '#d9d3c4', '#d2d6de'], band: 1.9, tiles: '#c3d3d4' }, { paints: ['#c79f8f', '#8fa9a4', '#b8a6c0', '#cdb98a'], band: 0, tiles: '' },
];
const WOODS = [['#7b5a3c', '#5f432c', '#94704b'], ['#a27c52', '#7e5c38', '#b8936a'], ['#5a4334', '#433024', '#6f5542'], ['#c8bda6', '#a89c84', '#d8cfbc']], FLOORS = ['#7a583a', '#8a6a48', '#644833', '#94754f'];
const SOFAS = ['#7a3b34', '#4a5a6b', '#6a6348', '#4f6b5c'], COVERS = ['#3f5f86', '#8c4a45', '#5d7a55', '#7a6796'], CURTAINS = ['#a59a80', '#7d8b99', '#9b6f62', '#8d9874'];
const SKIRTING = '#6e6a62', CEILING = '#cfcec7', DOOR_WHITE = '#e2dcc9', STEEL = '#b9bec2', DARK = '#1d2024', WHITE = '#ecebe5', STONE = '#8c8a85', LEAVES = '#456b35', LINEN = '#ddd6c8', PAPER = '#d9d2bd', BASIN = '#f0eee8', IRON = '#4a4f54', SCREEN = '#15191d';
const BOOKS = ['#8c3b32', '#33566e', '#c2a24a', '#4d6a44', '#6b4a6e', '#b7663a'];
const MADE = {
  wood: [...WOODS.flat(), ...FLOORS, DOOR_WHITE], cloth: [...SOFAS, ...COVERS, ...CURTAINS, LINEN, PAPER, ...BOOKS], tile: [...WALLS.map((w) => w.tiles).filter(Boolean), BASIN, '#b9b2a0', '#a9bcc0'],
  metal: [STEEL, IRON], paint: [WHITE, DARK], glass: [SCREEN], concrete: [STONE, SKIRTING, '#77726a'], leaf: [LEAVES],
};

type Shapes = THREE.BufferGeometry[];
/** What moves when something is searched: a drawer that slides out, or a door that swings around its edge. */
interface Front { shapes: Shapes; x: number; slide?: number; swing?: number }
interface Look { wood: string[]; sofa: string; cover: string; random: () => number }

/** Furniture in its own axes: x along its front, from the middle, and z out of it. It reaches back from 0. */
function furnish(kind: Thing, w: number, h: number, d: number, { wood: [body, dark, light], sofa, cover, random }: Look): { still: Shapes; fronts: Front[] } {
  const still: Shapes = [], fronts: Front[] = [];
  const b = (list: Shapes, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, o = {}) => { list.push(box(x1 - x0, y1 - y0, z1 - z0, color, { p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], ...o })); };
  /** Sides, back, bottom and top around something hollow. */
  const shell = (y0: number, y1: number, color = body, x0 = -w / 2, x1 = w / 2, t = 0.03) => { b(still, x0, x0 + t, y0, y1, -d, 0, color); b(still, x1 - t, x1, y0, y1, -d, 0, color); b(still, x0, x1, y0, y1, -d, -d + t, dark); b(still, x0, x1, y0, y0 + t, -d, 0, color); b(still, x0, x1, y1 - t, y1, -d, 0, color); };
  const drawer = (x0: number, x1: number, y0: number, y1: number, opens: boolean) => {
    const list: Shapes = opens ? [] : still;
    b(list, x0 + 0.01, x1 - 0.01, y0 + 0.01, y1 - 0.01, 0, 0.025, light);
    b(list, (x0 + x1) / 2 - 0.06, (x0 + x1) / 2 + 0.06, (y0 + y1) / 2 - 0.01, (y0 + y1) / 2 + 0.01, 0.025, 0.05, STEEL);
    if (!opens) return;
    b(list, x0 + 0.03, x1 - 0.03, y0 + 0.02, y0 + 0.035, -0.32, 0, dark);
    for (const x of [x0 + 0.03, x1 - 0.045]) b(list, x, x + 0.015, y0 + 0.02, y1 - 0.04, -0.32, 0, body);
    b(list, x0 + 0.03, x1 - 0.03, y0 + 0.02, y1 - 0.04, -0.33, -0.315, body);
    fronts.push({ shapes: list, x: 0, slide: Math.min(0.29, d * 0.72) });
  };
  /** A door between two edges. It hangs on the left one if `left`. */
  const door = (x0: number, x1: number, y0: number, y1: number, left: boolean, color: string, swing = 1.75, knob = STEEL) => {
    const list: Shapes = [], wide = x1 - x0, [p, q] = left ? [0, wide] : [-wide, 0], k = left ? q - 0.05 : p + 0.05;
    b(list, p + 0.006, q - 0.006, y0 + 0.006, y1 - 0.006, 0, 0.025, color);
    b(list, k - 0.01, k + 0.01, (y0 + y1) / 2 - 0.08, (y0 + y1) / 2 + 0.08, 0.025, 0.05, knob);
    fronts.push({ shapes: list, x: left ? x0 : x1, swing: left ? -swing : swing });
  };
  const x0 = -w / 2, x1 = w / 2;
  switch (kind) {
    case 'rack': {
      shell(0.06, h);
      b(still, x0 + 0.05, x1 - 0.05, 0, 0.06, -d + 0.05, -0.05, dark);
      drawer(x0, 0, 0.08, h - 0.02, true); drawer(0, x1, 0.08, h - 0.02, false);
      const s = 0.03 + random() * 0.2; // an old set, not quite in the middle
      b(still, -0.42 + s, 0.42 + s, h + 0.05, h + 0.56, -d * 0.6, -d * 0.6 + 0.05, DARK); b(still, -0.39 + s, 0.39 + s, h + 0.08, h + 0.53, -d * 0.6 + 0.05, -d * 0.6 + 0.056, SCREEN); b(still, s - 0.12, s + 0.12, h, h + 0.05, -d * 0.75, -d * 0.4, DARK);
      break;
    }
    case 'shelf': {
      shell(0, h);
      for (const y of [0.72, 1.08, 1.42]) b(still, x0, x1, y, y + 0.025, -d, 0, body);
      for (const y of [0.745, 1.105, 1.445]) for (let x = x0 + 0.05; x < x1 - 0.09;) { // books, with gaps where some are gone
        const t = 0.025 + random() * 0.035, tall = 0.17 + random() * 0.09;
        if (random() < 0.78) b(still, x, x + t, y, y + tall, -d + 0.05, -0.05 - random() * 0.05, BOOKS[Math.floor(random() * BOOKS.length)], { r: random() < 0.14 ? [0, 0, 0.16] as Triple : undefined });
        x += t + (random() < 0.12 ? 0.16 : 0.006);
      }
      door(x0, 0, 0.03, 0.71, true, light); door(0, x1, 0.03, 0.71, false, light, 1.1);
      break;
    }
    case 'drawers': shell(0.08, h - 0.04); for (const [i, y] of [0.1, 0.39, 0.64].entries()) drawer(x0, x1, y, [0.38, 0.63, h - 0.05][i], i === 2); b(still, x0, x1, h - 0.04, h, -d, 0.03, STONE); break;
    case 'dresser': {
      shell(0.05, h);
      for (const [i, y] of [0.07, 0.33, 0.59].entries()) for (const s of [-1, 1]) drawer(s < 0 ? x0 : 0, s < 0 ? 0 : x1, y, y + 0.25, i === 2 && s > 0);
      b(still, x0 + 0.08, x1 - 0.08, h + 0.05, h + 0.75, -d + 0.01, -d + 0.04, dark); b(still, x0 + 0.12, x1 - 0.12, h + 0.09, h + 0.71, -d + 0.04, -d + 0.045, SCREEN);
      for (let i = 0; i < 4; i++) still.push(tube(0.02, 0.025, 0.08 + random() * 0.08, BOOKS[i], { p: [x0 + 0.12 + random() * (w - 0.24), h + 0.05, -d * 0.5 + random() * 0.1], seg: 7 }));
      break;
    }
    case 'nightstand': shell(0.05, h); drawer(x0, x1, 0.07, 0.28, false); drawer(x0, x1, 0.29, h - 0.02, true); still.push(tube(0.05, 0.06, 0.03, IRON, { p: [-0.05, h + 0.015, -d * 0.6], seg: 8 }), tube(0.012, 0.012, 0.2, IRON, { p: [-0.05, h + 0.12, -d * 0.6] }), tube(0.06, 0.1, 0.13, LINEN, { p: [-0.05, h + 0.27, -d * 0.6], seg: 9 })); break;
    case 'fridge': {
      shell(0.04, h, WHITE);
      b(still, x0, x1, 1.2, 1.23, -d, 0, WHITE);
      for (const y of [0.35, 0.65, 0.93]) b(still, x0 + 0.03, x1 - 0.03, y, y + 0.012, -d + 0.04, -0.06, '#a9bcc0');
      for (let i = 0; i < 5; i++) still.push(tube(0.03, 0.035, 0.12 + random() * 0.1, BOOKS[i], { p: [x0 + 0.12 + random() * (w - 0.24), [0.45, 0.75, 1.03][i % 3], -d * 0.5 + random() * 0.15], seg: 7 }));
      door(x0, x1, 0.06, 1.2, true, WHITE, 1.9); b(still, x0 + 0.006, x1 - 0.006, 1.23, h - 0.01, 0, 0.03, WHITE); b(still, x1 - 0.06, x1 - 0.04, 1.28, 1.5, 0.03, 0.06, STEEL);
      break;
    }
    case 'wardrobe': case 'closet': {
      shell(0.04, h);
      still.push(tube(0.012, 0.012, w - 0.06, STEEL, { p: [0, h - 0.18, -d / 2], r: [0, 0, Math.PI / 2] }));
      for (let x = x0 + 0.12; x < x1 - 0.1; x += 0.09 + random() * 0.14) { const tall = 0.55 + random() * 0.4; b(still, x, x + 0.045, h - 0.24 - tall, h - 0.22, -d + 0.08, -0.08, [...SOFAS, ...COVERS, ...CURTAINS][Math.floor(random() * 12)]); }
      b(still, x0 + 0.03, x1 - 0.03, 0.3, 0.32, -d, -0.02, body);
      if (w > 1.2) { const e = x1 - w / 3; b(still, e - 0.012, e + 0.012, 0.04, h, -d, 0, body); door(x0, x0 + w / 3, 0.06, h - 0.02, true, light); door(x0 + w / 3, e, 0.06, h - 0.02, false, light, 1.35); b(still, e + 0.006, x1 - 0.006, 0.066, h - 0.026, 0, 0.025, light); b(still, e + 0.04, e + 0.06, 0.95, 1.15, 0.025, 0.05, STEEL); }
      else { door(x0, 0, 0.06, h - 0.02, true, light, 1.4); door(0, x1, 0.06, h - 0.02, false, light, 1.7); }
      if (random() < 0.7) b(still, x0 + 0.15, x0 + 0.62, h, h + 0.2, -d + 0.06, -0.08, BOOKS[1]); // a suitcase on top
      break;
    }
    case 'sink': {
      shell(0.04, h - 0.12, WHITE); b(still, x0 - 0.02, x1 + 0.02, h - 0.12, h - 0.06, -d, 0.03, BASIN);
      for (const [p, q, r, s] of [[x0, x0 + 0.05, -d, 0.03], [x1 - 0.05, x1, -d, 0.03], [x0, x1, -d, -d + 0.1], [x0, x1, -0.02, 0.03]]) b(still, p, q, h - 0.06, h, r, s, BASIN);
      still.push(tube(0.013, 0.016, 0.16, STEEL, { p: [0, h + 0.07, -d + 0.06] }), box(0.02, 0.02, 0.12, STEEL, { p: [0, h + 0.14, -d + 0.11] }));
      b(still, x0 + 0.04, x1 - 0.04, 1.3, 1.95, -d - 0.01, -d + 0.015, SCREEN); b(still, x0, x1, 1.26, 1.3, -d - 0.01, -d + 0.09, WHITE);
      door(x0, 0, 0.06, h - 0.13, true, WHITE, 1.6); door(0, x1, 0.06, h - 0.13, false, WHITE, 1.2);
      break;
    }
    case 'sofa': {
      b(still, x0, x1, 0.08, 0.3, -d, 0, sofa); b(still, x0, x1, 0.3, h, -d, -d + 0.2, sofa, { tz: 0.75 });
      for (const s of [-1, 1]) b(still, s < 0 ? x0 : x1 - 0.18, s < 0 ? x0 + 0.18 : x1, 0.08, 0.58, -d, 0.02, sofa);
      const n = w > 1.8 ? 3 : 2, step = (w - 0.36) / n;
      for (let i = 0; i < n; i++) b(still, x0 + 0.185 + i * step, x0 + 0.175 + (i + 1) * step, 0.3, 0.43 + random() * 0.02, -d + 0.18, 0.03 + (random() < 0.3 ? 0.06 : 0), sofa);
      still.push(box(0.4, 0.36, 0.12, cover, { p: [x0 + 0.42, 0.6, -d + 0.3], r: [-0.3, 0.25, 0.1] }));
      break;
    }
    case 'coffee': b(still, x0, x1, h - 0.04, h, -d, 0, body); for (const sx of [x0 + 0.05, x1 - 0.05]) for (const z of [-d + 0.05, -0.05]) b(still, sx - 0.025, sx + 0.025, 0, h - 0.04, z - 0.025, z + 0.025, dark); b(still, x0 + 0.1, x1 - 0.1, 0.12, 0.14, -d + 0.05, -0.05, dark); still.push(box(0.2, 0.012, 0.27, PAPER, { p: [x0 + 0.25, h + 0.006, -d / 2], r: [0, 0.5, 0] }), tube(0.035, 0.03, 0.09, BOOKS[0], { p: [x1 - 0.2, h + 0.045, -d * 0.4], seg: 8 })); break;
    case 'counter': {
      b(still, x0, x1, 0.08, h - 0.04, -d, -0.03, body); b(still, x0, x1, h - 0.04, h, -d, 0, STONE); b(still, x0, x1, 0, 0.08, -d, -0.08, dark);
      const n = Math.max(3, Math.round(w / 0.45)), step = w / n;
      for (let i = 0; i < n; i++) { const p = x0 + i * step; if (i === n - 2) { b(still, p + 0.02, p + step - 0.02, 0.1, h - 0.06, -0.03, 0, WHITE); b(still, p + 0.06, p + step - 0.06, 0.28, 0.62, 0, 0.004, SCREEN); b(still, p, p + step, h, h + 0.012, -d + 0.05, -0.05, IRON); for (const [x, z] of [[0.13, -0.2], [step - 0.13, -0.2], [0.13, -d + 0.17], [step - 0.13, -d + 0.17]]) still.push(tube(0.06, 0.06, 0.02, DARK, { p: [p + x, h + 0.02, z], seg: 8 })); }
        else { b(still, p + 0.01, p + step - 0.01, 0.1, h - 0.06, -0.03, -0.005, light); b(still, p + step - 0.07, p + step - 0.05, 0.55, 0.7, -0.005, 0.02, STEEL); } }
      still.push(box(0.46, 0.012, 0.36, STEEL, { p: [x0 + step, h + 0.006, -d / 2] }), box(0.38, 0.006, 0.28, IRON, { p: [x0 + step, h + 0.014, -d / 2] }), tube(0.012, 0.012, 0.24, STEEL, { p: [x0 + step, h + 0.12, -d + 0.07] }), box(0.02, 0.02, 0.15, STEEL, { p: [x0 + step, h + 0.24, -d + 0.14] }));
      b(still, x0, x1, 1.5, 2.12, -d - 0.005, -d + 0.3, body); // cupboards on the wall
      for (let i = 0; i < n; i++) b(still, x0 + i * step + 0.01, x0 + (i + 1) * step - 0.01, 1.52, 2.1, -d + 0.3, -d + 0.32, light);
      for (let i = 0; i < 4; i++) still.push(tube(0.06, 0.05, 0.02 + random() * 0.09, i % 2 ? LINEN : BOOKS[i], { p: [x0 + w * (0.42 + random() * 0.12) + i * 0.02, h + 0.05, -0.12 - random() * 0.25], seg: 8 }));
      break;
    }
    case 'table': {
      b(still, x0, x1, h - 0.045, h, -d, 0, body); for (const sx of [x0 + 0.06, x1 - 0.06]) for (const z of [-d + 0.06, -0.06]) b(still, sx - 0.03, sx + 0.03, 0, h - 0.045, z - 0.03, z + 0.03, dark);
      for (const [x, z, r] of [[x0 + w * 0.3, 0.02, 0.15 + random() * 0.3], [x0 + w * 0.72, -d - 0.02, Math.PI - 0.3 + random() * 0.5]]) { // chairs, half under it
        const part = (g: THREE.BufferGeometry) => still.push(g.rotateY(r).translate(x, 0, z));
        part(box(0.4, 0.04, 0.4, light, { p: [0, 0.45, 0] })); part(box(0.4, 0.42, 0.035, light, { p: [0, 0.72, 0.18] }));
        for (const p of [-0.17, 0.17]) for (const q of [-0.17, 0.17]) part(box(0.035, 0.45, 0.035, dark, { p: [p, 0.225, q] }));
      }
      still.push(tube(0.11, 0.07, 0.05, LINEN, { p: [x0 + w * 0.4, h + 0.025, -d * 0.5], seg: 9 }), ball(0.045, BOOKS[2], { p: [x0 + w * 0.4, h + 0.07, -d * 0.5], detail: 0 }));
      break;
    }
    case 'bed': { // its head is at the back
      b(still, x0, x1, 0.12, 0.26, -d, 0, body); b(still, x0, x1, 0.1, 1, -d, -d + 0.05, dark); b(still, x0 + 0.03, x1 - 0.03, 0.26, h - 0.04, -d + 0.06, -0.03, LINEN);
      for (const sx of [x0 + 0.05, x1 - 0.05]) b(still, sx - 0.03, sx + 0.03, 0, 0.12, -0.1, -0.04, dark);
      b(still, x0 + 0.01, x1 - 0.01, h - 0.1, h, -d * 0.62, -0.01, cover, { r: [0, 0.02 + random() * 0.04, 0] as Triple });
      const n = w > 1.35 ? 2 : 1; for (let i = 0; i < n; i++) still.push(box(0.52, 0.12, 0.34, LINEN, { p: [n > 1 ? (i ? 0.33 : -0.33) : 0, h + 0.02, -d + 0.3], r: [0.12, random() * 0.5 - 0.25, 0], tx: 0.9, tz: 0.85 }));
      break;
    }
    case 'toilet': b(still, x0 + 0.02, x1 - 0.02, 0.38, h, -d, -d + 0.18, BASIN); b(still, -0.1, 0.1, 0, 0.3, -d + 0.1, -0.12, BASIN); b(still, x0 + 0.03, x1 - 0.03, 0.28, 0.4, -d + 0.16, 0, BASIN, { tx: 1.05 }); b(still, x0 + 0.03, x1 - 0.03, 0.4, 0.425, -d + 0.18, 0, WHITE); break;
  }
  return { still, fronts };
}

interface Moving { mesh: THREE.Mesh; from: THREE.Vector3; way: THREE.Vector3; turn: number; front: Front; spot: number }
/** Where light comes from in a room: under the ceiling, or from a candle when the power is out. */
export interface RoomLight { room: [a0: number, a1: number, v0: number, v1: number]; bulb: Triple; candle: Triple }

/** One flat with everything in it. */
class Flat {
  group = new THREE.Group();
  lights: RoomLight[] = [];
  moving: Moving[] = [];
  candles: THREE.Mesh;
  bulbs: THREE.Mesh;

  constructor(flat: number, { inside, panes, flames, glow }: Materials) {
    const s = sideOf(flat), front = isFront(flat), y0 = floorOf(storeyOf(flat)), plan = planOf(flat), random = seeded(flat * 131 + 7), pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const look: Look = { wood: pick(WOODS), sofa: pick(SOFAS), cover: pick(COVERS), random }, paints = WALLS.map((w) => pick(w.paints)), planks = pick(FLOORS), curtain = pick(CURTAINS);
    const faces = new Faces(), solid: Shapes = [], glass = new Faces(), fire: Shapes = [], lit: Shapes = [];
    const cube = (a0: number, a1: number, l: number, h: number, v0: number, v1: number, color: string, out = faces) => out.box(plain, Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), y0 + l, y0 + h, v0, v1, color, true);
    /** Lies flat, seen from above or from below. */
    const level = (a0: number, a1: number, v0: number, v1: number, h: number, color: string, shade = 1, up = true) => { const [p, q] = [Math.min(s * a0, s * a1), Math.max(s * a0, s * a1)], y = y0 + h; if (up) faces.quad([p, y, v1], [q, y, v1], [q, y, v0], [p, y, v0], color, shade); else faces.quad([p, y, v0], [q, y, v0], [q, y, v1], [p, y, v1], color, shade); };
    const roomAt = (a: number, v: number) => plan.rooms.find((r) => a > r.u0 && a < r.u1 && v > r.v0 && v < r.v1);
    /** One side of a wall, in the paint of each room it looks into. Where there is no room it is not drawn. */
    const side = (at: number, way: 1 | -1, across: boolean, from: number, to: number, l: number, h: number) => {
      const cuts = [from, ...new Set(plan.rooms.flatMap((r) => (across ? [r.u0, r.u1] : [r.v0, r.v1])).filter((c) => c > from && c < to)), to].sort((p, q) => p - q);
      for (let i = 1; i < cuts.length; i++) {
        const [p, q] = [cuts[i - 1], cuts[i]], m = (p + q) / 2, r = across ? roomAt(m, at + way * 0.08) : roomAt(at + way * 0.08, m);
        if (!r) continue;
        const { band, tiles } = WALLS[r.paint], bits: [number, number, string][] = [[0, 0.08, SKIRTING], [0.08, band, tiles], [Math.max(band, 0.08), HIGH, paints[r.paint]]];
        for (const [b0, b1, color] of bits) {
          const e = Math.max(b0, l), f = Math.min(b1, h);
          if (f <= e) continue;
          const c = (t: number, y: number): Triple => (across ? [s * t, y0 + y, at] : [s * at, y0 + y, t]), flip = across ? s === way : s !== way;
          if (flip) faces.quad(c(p, e), c(q, e), c(q, f), c(p, f), color); else faces.quad(c(q, e), c(p, e), c(p, f), c(q, f), color);
        }
      }
    };
    for (const w of [...plan.walls, ...shellOf(front), PARTY_WALL] as Slab[]) {
      const { a0, a1, v0, v1, y0: l = 0, y1: h = HIGH } = w;
      side(v0, -1, true, a0, a1, l, h); side(v1, 1, true, a0, a1, l, h); side(a0, -1, false, v0, v1, l, h); side(a1, 1, false, v0, v1, l, h);
      if (!l) continue;
      // A door or a way through: its frame, and in the narrow ones a leaf that someone left open.
      level(a0, a1, v0, v1, l, DOOR_WHITE, 0.8, false);
      if (a0 < NEAR) continue; // the front door has a frame of its own
      const long = a1 - a0 > v1 - v0, t = 0.03, e = 0.015;
      if (long) { cube(a0 - e, a0 + t, 0, l, v0 - e, v1 + e, DOOR_WHITE); cube(a1 - t, a1 + e, 0, l, v0 - e, v1 + e, DOOR_WHITE); cube(a0, a1, l - t, l + 0.02, v0 - e, v1 + e, DOOR_WHITE); continue; }
      cube(a0 - e, a1 + e, 0, l, v0 - e, v0 + t, DOOR_WHITE); cube(a0 - e, a1 + e, 0, l, v1 - t, v1 + e, DOOR_WHITE); cube(a0 - e, a1 + e, l - t, l + 0.02, v0, v1, DOOR_WHITE);
      const into = !front && a0 < 5 ? -1 : 1, hinge: Triple = [s * (into > 0 ? a1 + 0.03 : a0 - 0.03), 0, front ? v0 + 0.02 : v1 - 0.02], ajar = (random() * 0.35 + 0.02) * (front ? 1 : -1);
      const leaf = [box(0.84, l - 0.06, 0.035, DOOR_WHITE, { p: [0.42, l / 2, 0] }), box(0.6, 0.7, 0.045, DOOR_WHITE, { p: [0.42, 0.55, 0] }), box(0.6, 0.75, 0.045, DOOR_WHITE, { p: [0.42, 1.45, 0] }), box(0.09, 0.02, 0.11, STEEL, { p: [0.75, 1, 0] })];
      const turn = s * into > 0 ? -ajar : Math.PI + ajar;
      solid.push(merge(leaf).rotateY(turn).translate(hinge[0], y0, hinge[2]));
    }
    // Floors and ceilings.
    level(1.44, NEAR, doorAt(flat) - DOOR.half, doorAt(flat) + DOOR.half, 0.003, STONE);
    for (const r of plan.rooms) {
      level(r.u0, r.u1, r.v0, r.v1, HIGH - 0.002, CEILING, 1, false);
      if (r.floor === 'wood') {
        level(r.u0, r.u1, r.v0, r.v1, 0.002, '#77726a', 0.4);
        for (let v = r.v0; v < r.v1 - 0.01; v += 0.16) for (let a = r.u0 - random() * 1.2; a < r.u1;) { const n = a + 1 + random() * 0.9; if (n > r.u0) level(Math.max(a, r.u0) + 0.002, Math.min(n, r.u1) - 0.002, v + 0.002, Math.min(v + 0.158, r.v1), 0.005, planks, 0.82 + random() * 0.3); a = n; }
      } else {
        const color = r.floor === 'bath' ? '#a9bcc0' : '#b9b2a0', t = r.floor === 'bath' ? 0.3 : 0.45;
        level(r.u0, r.u1, r.v0, r.v1, 0.002, '#77726a', 0.7);
        for (let a = r.u0; a < r.u1 - 0.01; a += t) for (let v = r.v0; v < r.v1 - 0.01; v += t) level(a + 0.004, Math.min(a + t, r.u1) - 0.004, v + 0.004, Math.min(v + t, r.v1) - 0.004, 0.005, color, 0.9 + random() * 0.13);
      }
      const m: [number, number] = [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2];
      const stand = [...plan.pieces, ...plan.spots].filter((p) => p.y1 < 1 && !['bed', 'sofa', 'toilet', 'rack'].includes(p.kind) && (p.a0 + p.a1) / 2 > r.u0 && (p.a0 + p.a1) / 2 < r.u1 && (p.v0 + p.v1) / 2 > r.v0 && (p.v0 + p.v1) / 2 < r.v1).at(0);
      const candle: Triple = stand ? [s * (stand.a0 + (stand.a1 - stand.a0) * 0.75), y0 + stand.y1, stand.v0 + (stand.v1 - stand.v0) * 0.5] : [s * (r.u0 + 0.3), y0, r.v0 + 0.3];
      solid.push(tube(0.05, 0.055, 0.02, IRON, { p: [candle[0], candle[1] + 0.01, candle[2]], seg: 8 }), tube(0.02, 0.023, 0.1, LINEN, { p: [candle[0], candle[1] + 0.07, candle[2]], seg: 7 }));
      fire.push(ball(0.017, '#ffffff', { p: [candle[0], candle[1] + 0.15, candle[2]], s: [1, 1.9, 1], jitter: 0, detail: 0 }));
      solid.push(tube(0.055, 0.07, 0.035, WHITE, { p: [s * m[0], y0 + HIGH - 0.018, m[1]], seg: 8 }));
      lit.push(ball(0.052, '#ffffff', { p: [s * m[0], y0 + HIGH - 0.09, m[1]], jitter: 0 }));
      this.lights.push({ room: [r.u0, r.u1, r.v0, r.v1], bulb: [s * m[0], y0 + HIGH - 0.3, m[1]], candle: [candle[0], candle[1] + 0.3, candle[2]] });
      if (r.paint === 0 && r.u1 - r.u0 > 3) { const [a, v] = front ? [4.25, 3.5] : [4.4, -0.55]; level(a - 0.95, a + 0.95, v - 0.7, v + 0.7, 0.012, look.sofa, 0.8); level(a - 0.82, a + 0.82, v - 0.57, v + 0.57, 0.014, curtain, 0.9); }
    }
    // Windows: they show how bright it is outside, and nothing else.
    const end = front ? FAR_V : -FAR_V, back = front ? -1 : 1;
    for (const [a, w, l, h] of front ? [[3.28, 1.1, 1.05, 1.46], [7.63, 1.3, 0.95, 2.05]] : [[3.9, 1.1, 1.05, 2.05], [7.63, 1.3, 0.95, 2.05]]) {
      const z = end + back * 0.012, [z0, z1] = [Math.min(end, end + back * 0.05), Math.max(end, end + back * 0.05)];
      glass.box(plain, s * a - w / 2, s * a + w / 2, y0 + l, y0 + h, Math.min(end, z), Math.max(end, z), '#ffffff', true);
      for (const [p, q, e, f] of [[a - w / 2 - 0.05, a - w / 2, l - 0.05, h + 0.05], [a + w / 2, a + w / 2 + 0.05, l - 0.05, h + 0.05], [a - 0.02, a + 0.02, l, h], [a - w / 2, a + w / 2, l - 0.05, l], [a - w / 2, a + w / 2, h, h + 0.05]]) cube(p, q, e, f, z0, z1, WHITE);
      if (h < 2) continue;
      for (const e of [-1, 1]) for (let i = 0; i < 5; i++) { // curtains in folds, drawn a different way everywhere
        const wide = 0.075, shut = e < 0 ? 0.1 + (flat % 3) * 0.02 : 0.04, x = a + e * (w / 2 + 0.16 - i * (wide + shut * 0.3)), v = end + back * (0.09 + (i % 2) * 0.03);
        cube(x - wide / 2, x + wide / 2, 0.55 + (i % 2) * 0.02, h + 0.14, Math.min(v, v + 0.02), Math.max(v, v + 0.02), curtain);
      }
      cube(a - w / 2 - 0.25, a + w / 2 + 0.25, h + 0.13, h + 0.155, Math.min(end, end + back * 0.13), Math.max(end, end + back * 0.13), IRON);
    }
    // Pictures, and what fell to the floor.
    const pictures: [number, number, number][] = front ? [[2.6, 1.6, PARTY_WALL.v1], [4.4, 1.7, PARTY_WALL.v1]] : [[5.3, 1.6, PARTY_WALL.v0]];
    for (const [a, h, v] of pictures) { const w = 0.2 + random() * 0.14, t = 0.16 + random() * 0.12, d = front ? 0.03 : -0.03; cube(a - w - 0.03, a + w + 0.03, h - t - 0.03, h + t + 0.03, Math.min(v, v + d), Math.max(v, v + d), look.wood[1]); cube(a - w, a + w, h - t, h + t, Math.min(v, v + d * 1.2), Math.max(v, v + d * 1.2), pick(BOOKS)); }
    for (let i = 0; i < 11; i++) { const r = pick(plan.rooms), a = r.u0 + 0.5 + random() * (r.u1 - r.u0 - 1), v = r.v0 + 0.4 + random() * Math.max(0.1, r.v1 - r.v0 - 0.8); solid.push(box(0.15 + random() * 0.1, 0.006, 0.2, random() < 0.75 ? PAPER : pick(BOOKS), { p: [s * a, y0 + 0.02, v], r: [0, random() * 6, 0] })); }

    const place = (p: Piece, spot: number) => {
      const side = p.face[0] === 'a', w = side ? p.v1 - p.v0 : p.a1 - p.a0, d = side ? p.a1 - p.a0 : p.v1 - p.v0, plus = p.face[1] === '+' ? 1 : -1;
      const at = side ? new THREE.Vector3(s * (plus > 0 ? p.a1 : p.a0), y0, (p.v0 + p.v1) / 2) : new THREE.Vector3(s * (p.a0 + p.a1) / 2, y0, plus > 0 ? p.v1 : p.v0), way = side ? new THREE.Vector3(s * plus, 0, 0) : new THREE.Vector3(0, 0, plus), turn = Math.atan2(way.x, way.z);
      const { still, fronts } = furnish(p.kind, w, p.y1, d, look);
      solid.push(merge(still).rotateY(turn).translate(at.x, at.y, at.z));
      for (const f of fronts) {
        const mesh = new THREE.Mesh(merge(f.shapes), inside), from = new THREE.Vector3(f.x, 0, 0.002).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn).add(at);
        mesh.receiveShadow = true;
        mesh.position.copy(from); mesh.rotation.y = turn;
        this.moving.push({ mesh, from, way, turn, front: f, spot });
        this.group.add(mesh);
      }
    };
    plan.pieces.forEach((p) => place(p, -1));
    plan.spots.forEach((p, i) => place(p, flat * SPOTS + i));

    // The front door, pushed open against the wall, with its number on it.
    const hinge = doorAt(flat) + (front ? -0.41 : 0.41), leaf = merge([box(0.8, DOOR.height - 0.06, 0.04, look.wood[2], { p: [0.4, DOOR.height / 2, 0] }), box(0.55, 0.75, 0.055, look.wood[0], { p: [0.4, 0.55, 0] }), box(0.55, 0.8, 0.055, look.wood[0], { p: [0.4, 1.45, 0] }), box(0.09, 0.02, 0.12, STEEL, { p: [0.72, 1, 0] })]);
    solid.push(leaf.rotateY(s > 0 ? (front ? 0.12 : -0.12) : Math.PI + (front ? -0.12 : 0.12)).translate(s * (NEAR + 0.02), y0, hinge));

    const mesh = new THREE.Mesh(merge([faces.geometry(), ...solid]), inside);
    mesh.receiveShadow = true;
    this.candles = new THREE.Mesh(merge(fire), flames);
    this.bulbs = new THREE.Mesh(merge(lit), glow);
    this.group.add(mesh, new THREE.Mesh(glass.geometry(), panes), this.candles, this.bulbs);
  }

  dispose() { this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.group.removeFromParent(); }
}

interface Materials { inside: THREE.Material; panes: THREE.MeshBasicMaterial; flames: THREE.MeshBasicMaterial; glow: THREE.MeshBasicMaterial }

/** All flats that can be entered now, as they are seen. */
export class FlatView {
  flats = new Map<number, Flat>();
  place: THREE.Group;
  #materials: Materials;

  /** @param place the axes of the building  @param glow what the bulbs in the hall are made of */
  constructor(place: THREE.Group, inside: THREE.Material, glow: THREE.MeshBasicMaterial) {
    this.place = place;
    this.#materials = { inside, glow, panes: new THREE.MeshBasicMaterial({ color: '#223' }), flames: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb054').multiplyScalar(4) }) };
  }

  /** The lights of a flat, if it is there. */
  lights(flat: number) { return this.flats.get(flat)?.lights ?? []; }

  /**
   * @param open for every flat whether its door is open  @param searched numbers of the spots that are
   * @param eye where one looks from, in the axes of the building  @param outside how bright it is there  @param power 0 while it is out
   */
  update(dt: number, open: ArrayLike<number>, searched: readonly number[], eye: Triple, outside: THREE.Color, power: number) {
    for (const [n, f] of this.flats) if (!open[n]) { f.dispose(); this.flats.delete(n); }
    for (let n = 0; n < open.length; n++) if (open[n] && !this.flats.has(n)) { // one in a frame: it takes a few milliseconds
      const f = madeOf('plaster', MADE, () => new Flat(n, this.#materials));
      this.flats.set(n, f);
      this.place.add(f.group);
      f.group.updateMatrixWorld(true);
      break;
    }
    this.#materials.panes.color.copy(outside).multiplyScalar(0.5);
    const near = Math.hypot(eye[0], eye[2]) < 16;
    for (const [n, { group, moving, candles, bulbs }] of this.flats) {
      const y = floorOf(storeyOf(n));
      group.visible = near && eye[1] > y - PLAN.storey && eye[1] < y + PLAN.storey * 1.4;
      candles.visible = power < 0.5; bulbs.visible = !candles.visible;
      for (const m of moving) {
        const { mesh, front, from, way, turn } = m, to = searched.includes(m.spot) ? 1 : 0, was = mesh.userData.open ?? 0;
        if (Math.abs(to - was) < 0.001) continue;
        const now = (mesh.userData.open = was + (to - was) * (1 - Math.exp(-dt * 7)));
        if (front.slide) mesh.position.copy(from).addScaledVector(way, front.slide * now);
        else mesh.rotation.y = turn + (front.swing ?? 0) * now;
      }
    }
  }
}
