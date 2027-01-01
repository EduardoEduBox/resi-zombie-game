import * as THREE from 'three';
import { THINGS_MADE, pot, spot } from './belongings.ts';
import { lookOf } from './doors.ts';
import { panesIn } from './facade.ts';
import { Faces, ball, box, lean, madeOf, merge, see, sparse, tube, type Cuts, type Space } from './lowpoly.ts';
import { DOORWAYS, PLAN, SHELL, SITES, floorOf } from './sim/building.ts';
import { SHUT } from './sim/doors.ts';
import { DOOR, FLATS, FLAT_SITE, HALL, NEAR, PARTY_WALL, SPOTS, buildingOf, doorAt, flatAt, inFlat, isFront, planOf, shellOf, sideOf, storeyOf, toSlot, windowsOf, type Opening, type Piece, type Slab, type Thing } from './sim/flats.ts';
import { seeded, type Point, type Triple } from './sim/util.ts';
import { INDOORS, look as plainLook, surfaceMaterial } from './surfaces.ts';
import { litFlat, type Windows } from './windows.ts';

// The inside of the flats that can be entered, drawn from the plans in src/sim/flats.ts, which also decide what is solid. A
// flat is built when one gets so close that one could see into it, through its door or its windows, and thrown away again
// later: there are 176 of them. Colours, tiles, curtains and what hangs on the walls are drawn by lot, always the same.
// In the building of the mission the drawers and doors that are searched are shapes of their own, so that they can open.

const { room: HIGH } = PLAN;
const plain: Space = (u, y, v) => [u, y, v];

const WALLS = [ // by what a room is: what its walls may be painted, and how high its tiles go
  { paints: ['#c9b98c', '#b9c0a0', '#c8a58c', '#a9b7bd', '#d6cdb8', '#b8a48e', '#9fb0a4'], band: 0 }, { paints: ['#d8d2c0', '#cfc7a6', '#d3d8d4', '#d9c9b4', '#c2cdbb'], band: 1.45 },
  { paints: ['#93a5b8', '#b59a9c', '#a8b091', '#c2ae93', '#a598b0', '#c9c1ae'], band: 0 }, { paints: ['#dcdcd4', '#cddad8', '#d9d3c4', '#d2d6de'], band: 1.9 }, { paints: ['#c79f8f', '#8fa9a4', '#b8a6c0', '#cdb98a', '#a7b8c6'], band: 0 },
];
const TILES = ['#dfe3dc', '#c3d3d4', '#d9c6a8', '#a9c2b4', '#d3b8b0', '#b7c0cf'], GROUNDS = ['#b9b2a0', '#a9bcc0', '#9c8a78', '#c4bfb4', '#8f9a94'];
const WOODS = [['#7b5a3c', '#5f432c', '#94704b'], ['#a27c52', '#7e5c38', '#b8936a'], ['#5a4334', '#433024', '#6f5542'], ['#c8bda6', '#a89c84', '#d8cfbc'], ['#8c4f35', '#693a27', '#a5664a']], FLOORS = ['#7a583a', '#8a6a48', '#644833', '#94754f', '#a5835c', '#5c4638'];
const SOFAS = ['#7a3b34', '#4a5a6b', '#6a6348', '#4f6b5c', '#8a7a62', '#5b4a63', '#3f4448', '#a06a42'], COVERS = ['#3f5f86', '#8c4a45', '#5d7a55', '#7a6796', '#b08a4a', '#9a9a92', '#386a6a'], CURTAINS = ['#a59a80', '#7d8b99', '#9b6f62', '#8d9874', '#c4b9a2', '#6f5f78', '#5f7a80'];
const SKIRTING = '#6e6a62', CEILING = '#cfcec7', DOOR_WHITE = '#e2dcc9', STEEL = '#b9bec2', DARK = '#1d2024', WHITE = '#ecebe5', STONE = '#8c8a85', LINEN = '#ddd6c8', PAPER = '#d9d2bd', BASIN = '#f0eee8', IRON = '#4a4f54', SCREEN = '#15191d', CARD = '#a58458', BLOOD = '#451411', POT = THINGS_MADE.tile[0], LEAF = THINGS_MADE.leaf[0];
const BOOKS = ['#8c3b32', '#33566e', '#c2a24a', '#4d6a44', '#6b4a6e', '#b7663a'];
const MADE: Record<string, string[]> = {
  wood: [...WOODS.flat(), ...FLOORS, DOOR_WHITE, CARD], cloth: [...SOFAS, ...COVERS, ...CURTAINS, LINEN, PAPER, ...BOOKS], tile: [...TILES, ...GROUNDS, BASIN, '#c9ccca'],
  metal: [STEEL, IRON], paint: [WHITE, DARK], glass: [SCREEN], concrete: [STONE, SKIRTING, '#77726a'], leaf: [...THINGS_MADE.leaf], earth: [...THINGS_MADE.earth],
};
MADE.tile.push(...THINGS_MADE.tile);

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
    case 'armchair': {
      b(still, x0 + 0.08, x1 - 0.08, 0.1, 0.42, -d + 0.1, 0.02, sofa); b(still, x0, x1, 0.1, h, -d, -d + 0.2, sofa, { tz: 0.75 });
      for (const s of [-1, 1]) b(still, s < 0 ? x0 : x1 - 0.14, s < 0 ? x0 + 0.14 : x1, 0.1, 0.6, -d, 0, sofa);
      if (random() < 0.6) still.push(box(0.36, 0.32, 0.1, cover, { p: [0.03, 0.58, -d + 0.27], r: [-0.3, 0.2, 0.08] }));
      break;
    }
    case 'desk': {
      b(still, x0, x1, h - 0.035, h, -d, 0, body); b(still, x0, x0 + 0.03, 0, h - 0.035, -d, 0, dark); b(still, x1 - 0.36, x1, 0.06, h - 0.035, -d + 0.02, -0.02, body);
      for (const y of [0.08, 0.3, 0.52]) { b(still, x1 - 0.35, x1 - 0.01, y, y + 0.19, -0.02, 0, light); b(still, x1 - 0.22, x1 - 0.14, y + 0.09, y + 0.105, 0, 0.02, STEEL); }
      const m = x0 + (w - 0.36) * 0.5 + 0.02;
      if (random() < 0.6) { b(still, m - 0.24, m + 0.24, h + 0.08, h + 0.4, -d + 0.12, -d + 0.15, DARK); b(still, m - 0.22, m + 0.22, h + 0.1, h + 0.38, -d + 0.15, -d + 0.155, SCREEN); b(still, m - 0.09, m + 0.09, h, h + 0.012, -d + 0.06, -d + 0.2, DARK); b(still, m - 0.2, m + 0.2, h, h + 0.015, -0.2, -0.06, DARK); } // an old computer
      else for (let i = 0; i < 4; i++) still.push(box(0.2, 0.03, 0.27, BOOKS[Math.floor(random() * BOOKS.length)], { p: [m + (random() - 0.5) * 0.1, h + 0.016 + i * 0.031, -d * 0.55], r: [0, random() * 0.6 - 0.3, 0] }));
      still.push(tube(0.06, 0.07, 0.02, IRON, { p: [x1 - 0.14, h + 0.01, -d + 0.12], seg: 8 }), tube(0.01, 0.01, 0.3, IRON, { p: [x1 - 0.14, h + 0.16, -d + 0.12] }), tube(0.03, 0.08, 0.09, cover, { p: [x1 - 0.16, h + 0.33, -d + 0.14], r: [0.35, 0, 0], seg: 8 }));
      const r = random() * 1.2 - 0.6, part = (g: THREE.BufferGeometry) => still.push(g.rotateY(r).translate(m, 0, 0.12)); // its chair
      part(box(0.4, 0.05, 0.4, cover, { p: [0, 0.45, 0] })); part(box(0.38, 0.36, 0.04, cover, { p: [0, 0.75, 0.19] })); part(tube(0.03, 0.03, 0.4, IRON, { p: [0, 0.24, 0] })); part(box(0.46, 0.03, 0.05, IRON, { p: [0, 0.04, 0] })); part(box(0.05, 0.03, 0.46, IRON, { p: [0, 0.04, 0] }));
      break;
    }
    case 'washer': {
      b(still, x0, x1, 0.02, h, -d, 0, WHITE); b(still, x0 + 0.03, x1 - 0.03, h - 0.13, h - 0.03, 0, 0.006, STEEL);
      still.push(tube(0.2, 0.2, 0.03, STEEL, { p: [0, 0.4, 0.012], r: [Math.PI / 2, 0, 0], seg: 12 }), tube(0.15, 0.15, 0.03, SCREEN, { p: [0, 0.4, 0.02], r: [Math.PI / 2, 0, 0], seg: 12 }));
      if (random() < 0.7) { still.push(tube(0.2, 0.15, 0.2, COVERS[Math.floor(random() * COVERS.length)], { p: [0, h + 0.1, -d / 2], seg: 9 })); for (let i = 0; i < 3; i++) still.push(ball(0.1, i % 2 ? LINEN : cover, { p: [(random() - 0.5) * 0.16, h + 0.2, -d / 2 + (random() - 0.5) * 0.14], s: [1, 0.6, 1], detail: 0 })); }
      break;
    }
    case 'boxes': {
      let y = 0;
      for (let i = 0; i < 3 && y < h - 0.2; i++) { const e = Math.min(w / 2, 0.2 + random() * 0.12), t = 0.2 + random() * 0.1, x = (random() - 0.5) * (w - 2 * e); still.push(box(2 * e, t, d - 0.1, CARD, { p: [x, y + t / 2, -d / 2], r: [0, random() * 0.3 - 0.15, 0] }), box(0.05, t + 0.004, d - 0.09, PAPER, { p: [x, y + t / 2, -d / 2] })); y += t; }
      if (w > 0.75) still.push(box(0.3, 0.26, 0.34, CARD, { p: [x1 - 0.17, 0.13, -d / 2], r: [0, 0.4, 0] }));
      break;
    }
    case 'pot': { const f = new Faces(); pot(f, plain, 0, 0, -d / 2, 1.5 + random() * 0.8, random); still.push(f.geometry()); break; }
    case 'shower': {
      b(still, x0, x1, 0, 0.12, -d, 0, BASIN); b(still, x0 + 0.05, x1 - 0.05, 0.12, 0.124, -d + 0.05, -0.05, '#c9ccca');
      still.push(tube(0.012, 0.012, w, STEEL, { p: [0, h, -0.03], r: [0, 0, Math.PI / 2] }), tube(0.014, 0.014, 0.9, STEEL, { p: [0, 1.5, -d + 0.03] }), tube(0.02, 0.07, 0.05, STEEL, { p: [0, 1.93, -d + 0.2], seg: 8 }), box(0.02, 0.02, 0.2, STEEL, { p: [0, 1.95, -d + 0.12] }));
      const c = random() < 0.5 ? LINEN : COVERS[Math.floor(random() * COVERS.length)], n = 6, share = 0.35 + random() * 0.4, left = random() < 0.5; // a curtain, pushed to one side
      for (let i = 0; i < n; i++) { const p = (left ? x0 : x1 - w * share) + (i * w * share) / n; b(still, p, p + (w * share) / n, 0.16, h - 0.02, -0.05 + (i % 2) * 0.03, -0.035 + (i % 2) * 0.03, c); }
      break;
    }
    case 'toilet': b(still, x0 + 0.02, x1 - 0.02, 0.38, h, -d, -d + 0.18, BASIN); b(still, -0.1, 0.1, 0, 0.3, -d + 0.1, -0.12, BASIN); b(still, x0 + 0.03, x1 - 0.03, 0.28, 0.4, -d + 0.16, 0, BASIN, { tx: 1.05 }); b(still, x0 + 0.03, x1 - 0.03, 0.4, 0.425, -d + 0.18, 0, WHITE); break;
  }
  return { still, fronts };
}

interface Moving { mesh: THREE.Mesh; from: THREE.Vector3; way: THREE.Vector3; turn: number; front: Front; spot: number }
/** Where light comes from in a room: under the ceiling, or from a candle when the power is out. */
export interface RoomLight { room: [a0: number, a1: number, v0: number, v1: number]; bulb: Triple; candle: Triple }
interface Materials { /** Of flats where the light is on, and of the others. */ lit: THREE.Material; dark: THREE.Material; panes: THREE.Material; flames: THREE.MeshBasicMaterial; glow: THREE.MeshBasicMaterial }

const over = (p: Slab, q: Slab, by = 0) => p.a0 < q.a1 + by && p.a1 > q.a0 - by && p.v0 < q.v1 + by && p.v1 > q.v0 - by;

/** What is drawn by lot for a flat before all else, and is the same from close by and from afar. `random` goes on from there. */
function tasteOf(door: number) {
  const random = seeded(door * 131 + 7), pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const taste: Look = { wood: pick(WOODS), sofa: pick(SOFAS), cover: pick(COVERS), random };
  return { random, pick, taste, paints: WALLS.map((w) => pick(w.paints)), tiles: [pick(TILES), pick(TILES)], grounds: [pick(GROUNDS), pick(GROUNDS)], planks: pick(FLOORS), curtain: pick(CURTAINS), rug: pick([...CURTAINS, ...COVERS]), wrecked: random() < 0.35 };
}

/** To build in a flat: its axes and rooms, and what is flat about them. */
function placeOf(door: number, faces: Faces) {
  const s = sideOf(door), y0 = floorOf(storeyOf(door)), plan = planOf(door), slabs: Slab[] = [...plan.walls, ...shellOf(isFront(door)), PARTY_WALL], windows = windowsOf(door);
  /** Lies flat, seen from above or from below. */
  const level = (a0: number, a1: number, v0: number, v1: number, h: number, color: string, shade = 1, up = true) => { const [p, q] = [Math.min(s * a0, s * a1), Math.max(s * a0, s * a1)], y = y0 + h; if (up) faces.quad([p, y, v1], [q, y, v1], [q, y, v0], [p, y, v0], color, shade); else faces.quad([p, y, v0], [q, y, v0], [q, y, v1], [p, y, v1], color, shade); };
  /** A wall that looks into the room: a runs to the right along it, y from the floor, d out of it. */
  const facing = (at: number, way: 1 | -1, across: boolean): Space => (across ? (a, y, d) => [way * a, y0 + y, at + way * d] : (a, y, d) => [s * (at + way * d), y0 + y, -s * way * a]);
  const roomAt = (a: number, v: number) => plan.rooms.find((r) => a > r.u0 && a < r.u1 && v > r.v0 && v < r.v1);
  /** All walls, in the paint of each room they look into. Where there is no room they are not drawn. `afar`: without the skirting and the ends of walls, in as few pieces as possible. */
  const walls = ({ paints, tiles }: Pick<ReturnType<typeof tasteOf>, 'paints' | 'tiles'>, afar = false) => {
    const side = (at: number, way: 1 | -1, across: boolean, from: number, to: number, l: number, h: number) => {
      if (afar && to - from < 0.15) return;
      const cuts = [from, ...new Set(plan.rooms.flatMap((r) => (across ? [r.u0, r.u1] : [r.v0, r.v1])).filter((c) => c > from && c < to)), to].sort((p, q) => p - q), m = facing(at, way, across), beside = (i: number) => { const mid = (cuts[i - 1] + cuts[i]) / 2; return across ? roomAt(mid, at + way * 0.08) : roomAt(at + way * 0.08, mid); };
      for (let i = 1; i < cuts.length; i++) {
        const p = cuts[i - 1], r = beside(i);
        if (afar) while (i < cuts.length - 1 && beside(i + 1) === r) i++;
        const q = cuts[i];
        if (!r) continue;
        const { band } = WALLS[r.paint], low = afar ? 0 : 0.08, bits: [number, number, string][] = [[0, low, SKIRTING], [low, band, tiles[+(r.use === 'bath')]], [Math.max(band, low), HIGH, paints[r.paint]]];
        const [a, b] = across ? [way * s * p, way * s * q] : [-s * way * p, -s * way * q];
        for (const [b0, b1, color] of bits) { const e = Math.max(b0, l), f = Math.min(b1, h); if (f > e) faces.plate(m, Math.min(a, b), Math.max(a, b), e, f, 0, color); }
      }
    };
    for (const { a0, a1, v0, v1, y0: l = 0, y1: h = HIGH } of slabs) {
      side(v0, -1, true, a0, a1, l, h); side(v1, 1, true, a0, a1, l, h);
      for (const [face, way] of [[a0, -1], [a1, 1]] as const) {
        let at = v0;
        for (const { v, w, sill, tall } of windows.filter((o) => o.in === face && o.v > v0 && o.v < v1).sort((p, q) => p.v - q.v)) { const [p, q] = [v - w / 2, v + w / 2]; side(face, way, false, at, p, l, h); side(face, way, false, p, q, l, sill); side(face, way, false, p, q, sill + tall, h); at = q; }
        side(face, way, false, at, v1, l, h);
      }
    }
  };
  /** The way through the outer wall at a window. */
  const through = (o: Opening) => {
    const { in: at, out: outer, sill } = o, top = sill + o.tall, [v0, v1] = [o.v - o.w / 2, o.v + o.w / 2];
    level(at, outer, v0, v1, sill, STONE, 1.15); level(at, outer, v0, v1, top, WHITE, 0.8, false);
    faces.plate((u, y, d) => [u, y0 + y, v0 + d], Math.min(s * at, s * outer), Math.max(s * at, s * outer), sill, top, 0, WHITE, 0.92); faces.plate((u, y, d) => [-u, y0 + y, v1 - d], Math.min(-s * at, -s * outer), Math.max(-s * at, -s * outer), sill, top, 0, WHITE, 0.92);
  };
  return { s, y0, plan, slabs, windows, level, facing, roomAt, walls, through };
}

/** Where a piece of furniture stands: the middle of its front, the way that looks, and how wide and deep it is. */
function standing(p: Piece, s: number) {
  const along = p.face[0] === 'a', plus = p.face[1] === '+' ? 1 : -1;
  return {
    w: along ? p.v1 - p.v0 : p.a1 - p.a0, d: along ? p.a1 - p.a0 : p.v1 - p.v0,
    at: along ? [s * (plus > 0 ? p.a1 : p.a0), (p.v0 + p.v1) / 2] : [s * (p.a0 + p.a1) / 2, plus > 0 ? p.v1 : p.v0], way: along ? [s * plus, 0] : [0, plus],
  };
}

/** From where to where a block goes, in the axes of furnish(), and its colours: in front, at the sides and on top. */
type Block = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, front: string, side?: string, top?: string];
/** The same furniture in one or two blocks: what is left of it from across the car park. */
function blocksFor(kind: Thing, w: number, h: number, d: number, { wood: [body, dark, light], sofa, cover }: Look): Block[] {
  const x0 = -w / 2, x1 = w / 2, whole = (front: string, side = front, top = side, y1 = h): Block => [x0, x1, 0, y1, -d, 0, front, side, top];
  switch (kind) {
    case 'rack': return [whole(light, body), [-0.42, 0.42, h + 0.05, h + 0.56, -d * 0.6, -d * 0.6 + 0.05, SCREEN, DARK]];
    case 'shelf': return [whole(light, body, body, 0.72), [x0, x1, 0.72, h, -d, -0.02, dark, body]];
    case 'drawers': return [whole(light, body, STONE)];
    case 'dresser': return [whole(light, body), [x0 + 0.08, x1 - 0.08, h + 0.05, h + 0.75, -d + 0.01, -d + 0.04, SCREEN, dark]];
    case 'nightstand': case 'wardrobe': case 'closet': return [whole(light, body)];
    case 'fridge': case 'washer': return [whole(WHITE)];
    case 'sink': return [whole(WHITE, WHITE, BASIN), [x0, x1, 1.26, 1.95, -d - 0.01, -d + 0.03, SCREEN, WHITE]];
    case 'sofa': case 'armchair': return [whole(sofa, sofa, sofa, 0.43), [x0, x1, 0.43, h, -d, -d + 0.2, sofa]];
    case 'coffee': case 'table': case 'desk': return [whole(dark, dark, body)];
    case 'counter': return [whole(light, body, STONE), [x0, x1, 1.5, 2.12, -d, -d + 0.32, light, body]];
    case 'bed': return [whole(body, LINEN, cover), [x0, x1, h, 1, -d, -d + 0.05, dark]];
    case 'boxes': return [whole(CARD, CARD, CARD, Math.min(h, 0.5))];
    case 'pot': return [[-0.13, 0.13, 0, 0.3, -d / 2 - 0.13, -d / 2 + 0.13, POT], [-0.24, 0.24, 0.42, 1, -d / 2 - 0.2, -d / 2 + 0.2, LEAF]];
    case 'shower': return [whole(BASIN, BASIN, BASIN, 0.12)];
    case 'toilet': return [whole(BASIN, BASIN, WHITE, 0.42), [x0, x1, 0.42, h, -d, -d + 0.18, BASIN]];
  }
}

/** A flat as one sees it from further away, in the same colours: walls, floors and ceilings, and the furniture. */
export const flatAfar = (door: number) => madeOf('plaster', MADE, () => {
  const rooms = new Faces(), things = new Faces(), look = tasteOf(door), { s, y0, plan, windows, level, facing, walls, through } = placeOf(door, rooms);
  walls(look, true);
  windows.forEach(through);
  const [v0, v1] = [-1, 1].map((e) => -s * doorAt(door) + e * DOOR.half);
  rooms.plate(facing(NEAR - 0.06, 1, false), v0, v1, 0, DOOR.height, 0, lookOf(door).leaf); // the front door, or one would look into the hall
  for (const r of plan.rooms) { // the shades are what those of planks and tiles come to
    level(r.u0, r.u1, r.v0, r.v1, HIGH, CEILING, 1, false);
    level(r.u0, r.u1, r.v0, r.v1, 0, r.floor === 'wood' ? look.planks : look.grounds[+(r.floor === 'bath')], 0.96);
  }
  for (const p of [...plan.pieces, ...plan.spots]) {
    const { w, d, at: [u, v], way: [x, z] } = standing(p, s), m: Space = (a, y, e) => [u + a * z + e * x, y0 + y, v - a * x + e * z];
    for (const [a0, a1, l, h, d0, d1, front, side = front, top = side] of blocksFor(p.kind, w, p.y1, d, look.taste)) {
      things.plate(m, a0, a1, l, h, d1, front);
      things.quad(m(a0, l, d0), m(a0, l, d1), m(a0, h, d1), m(a0, h, d0), side);
      things.quad(m(a1, l, d1), m(a1, l, d0), m(a1, h, d0), m(a1, h, d1), side);
      things.quad(m(a0, h, d1), m(a1, h, d1), m(a1, h, d0), m(a0, h, d0), top);
    }
  }
  return { rooms, things };
});

/** One flat with everything in it. */
class Flat {
  group = new THREE.Group();
  lights: RoomLight[] = [];
  moving: Moving[] = [];
  lit: boolean;
  candles: THREE.Mesh;
  bulbs: THREE.Mesh;
  glass: THREE.Mesh;
  /** All of it that never moves, and what can be opened: in one piece until something is. */
  body: THREE.Mesh;
  fronts?: THREE.Mesh;
  loose = new THREE.Group();
  /** When it was last seen, and from how far outside its windows: 0 from within the building. */
  seen = 0;
  away = 0;

  constructor(door: number, materials: Materials) {
    const { random, pick, taste, paints, tiles, grounds, planks, curtain, rug, wrecked } = tasteOf(door), searchable = buildingOf(door) === FLAT_SITE;
    const faces = new Faces(), solid: Shapes = [], glass = new Faces(), fire: Shapes = [], light: Shapes = [], inside = (this.lit = litFlat(door)) ? materials.lit : materials.dark;
    const { s, y0, plan, slabs, windows, level, facing, roomAt, walls, through } = placeOf(door, faces), things = [...plan.pieces, ...plan.spots];
    const cube = (a0: number, a1: number, l: number, h: number, v0: number, v1: number, color: string) => faces.box(plain, Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), y0 + l, y0 + h, v0, v1, color, true);
    walls({ paints, tiles });
    const leaves: Slab[] = [];
    for (const w of slabs) {
      const { a0, a1, v0, v1, y0: l = 0 } = w;
      if (!l) continue;
      // A door or a way through, which goes up higher. Doors have a frame, and a leaf that someone left open if there is room for it.
      const long = a1 - a0 > v1 - v0, wide = long ? a1 - a0 : v1 - v0, t = 0.04, e = 0.015;
      level(a0, a1, v0, v1, l, l > 2.2 ? paints[0] : DOOR_WHITE, 0.8, false);
      if (a0 < NEAR || l > 2.2) continue; // the front door has a frame of its own
      if (long) { cube(a0 - e, a0 + t, 0, l, v0 - e, v1 + e, DOOR_WHITE); cube(a1 - t, a1 + e, 0, l, v0 - e, v1 + e, DOOR_WHITE); cube(a0, a1, l - t, l + 0.02, v0 - e, v1 + e, DOOR_WHITE); }
      else { cube(a0 - e, a1 + e, 0, l, v0 - e, v0 + t, DOOR_WHITE); cube(a0 - e, a1 + e, 0, l, v1 - t, v1 + e, DOOR_WHITE); cube(a0 - e, a1 + e, l - t, l + 0.02, v0, v1, DOOR_WHITE); }
      // It lies on the wall beside the door, or stands out from it where that is in nobody's way: one walks right through a leaf.
      const n = wide - 2 * t - 0.01, first = Math.floor(random() * 4);
      for (let i = 0; i < 8; i++) {
        const k = (first + i) % 4, flat = i < 4, near = k < 2, plus = k % 2 === 0, [c, d] = long ? [near ? a0 : a1, plus ? v1 + e : v0 - e] : [near ? v0 : v1, plus ? a1 + e : a0 - e];
        const [p, q] = flat === near ? [c - (flat ? n : 0.04 - t), c + (flat ? 0 : t)] : flat ? [c, c + n] : [c - t, c + 0.04 - t], [f, g] = plus ? [d, d + (flat ? 0.04 : n)] : [d - (flat ? 0.04 : n), d]; // along the wall, and out of it
        const lies: Slab = long ? { a0: p, a1: q, v0: f, v1: g } : { a0: f, a1: g, v0: p, v1: q }, r = roomAt((lies.a0 + lies.a1) / 2, (lies.v0 + lies.v1) / 2), thin = lies.a1 - lies.a0 < 0.1;
        if (!r || (!flat && r.use !== 'bed' && r.use !== 'living') || things.some((o) => over(lies, o, 0.02)) || slabs.some((o) => o !== w && over(lies, o, o.y0 ? 0.03 : -0.01))) continue;
        if (flat && !slabs.some((o) => !o.y0 && (long ? o.v0 === v0 && o.a0 < p + 0.01 && o.a1 > q - 0.01 : o.a0 === a0 && o.v0 < p + 0.01 && o.v1 > q - 0.01))) continue; // the wall ends before it does
        cube(lies.a0, lies.a1, 0.02, l - t - 0.01, lies.v0, lies.v1, DOOR_WHITE);
        const [u, v] = thin ? [0.012, -0.1] : [-0.1, 0.012], far = flat ? (near ? p + 0.09 : q - 0.09) : plus ? g - 0.09 : f + 0.09;
        for (const [b, h1] of [[0.16, 0.9], [1.05, l - 0.2]]) cube(lies.a0 - u, lies.a1 + u, b, h1, lies.v0 - v, lies.v1 + v, DOOR_WHITE);
        if (thin) cube(lies.a0 - 0.05, lies.a1 + 0.05, 1, 1.02, far - 0.05, far + 0.05, STEEL); else cube(far - 0.05, far + 0.05, 1, 1.02, lies.v0 - 0.05, lies.v1 + 0.05, STEEL);
        leaves.push(lies);
        break;
      }
    }
    // Windows one can look out of: the way through the wall, the frame, curtains and glass.
    for (const o of windows) {
      const { in: at, out: outer, sill, tall } = o, top = sill + tall, way = toSlot(o) ? 1 : -1, [v0, v1] = [o.v - o.w / 2, o.v + o.w / 2], r = roomAt(at + way * 0.1, o.v)!, frame = facing(outer, way, false), wall = facing(at, way, false), k = -s * way, a = k * o.v, l = a - o.w / 2, e = a + o.w / 2;
      through(o);
      cube(Math.min(at, at + way * 0.05), Math.max(at, at + way * 0.05), sill - 0.03, sill, v0 - 0.05, v1 + 0.05, STONE);
      const list = panesIn({ a, y: sill + tall / 2, w: o.w, tall, panes: o.panes }), g = list[0][0] - l;
      for (const [p, q, b, h] of [[l, l + g, sill, top], [e - g, e, sill, top], [l + g, e - g, sill, sill + g], [l + g, e - g, top - g, top], ...list.slice(1).map(([x]) => [x - g, x, sill + g, top - g])]) faces.box(frame, p, q, b, h, -0.02, 0.035, WHITE);
      for (const [p, q, b, h] of list) glass.plate(frame, p, q, b, h, -0.05, WHITE);
      if (r.use === 'bath' || r.use === 'kitchen') { if (random() < 0.5) { const low = top - 0.1 - random() * tall * 0.6; for (let y = low; y < top; y += 0.07) faces.plate(wall, l - 0.04, e + 0.04, y, y + 0.055, 0.03 + (Math.round(y / 0.07) % 2) * 0.008, CURTAINS[4]); faces.box(wall, l - 0.05, e + 0.05, top, top + 0.06, 0, 0.06, WHITE); } continue; } // a blind
      if (random() < 0.15) continue;
      const [lo, hi] = [Math.min(k * (r.v0 + 0.05), k * (r.v1 - 0.05)), Math.max(k * (r.v0 + 0.05), k * (r.v1 - 0.05))], down = random() < 0.4 ? 0.75 : 0.12;
      for (const t of [-1, 1]) { // in folds, drawn a different way everywhere
        const start = t < 0 ? l - 0.24 : e + 0.24, span = 0.24 + random() * 0.3, n = 6;
        for (let i = 0; i < n; i++) { const p = start - t * (i / n) * span, q = start - t * ((i + 1) / n) * span, x0 = Math.max(lo, Math.min(p, q)), x1 = Math.min(hi, Math.max(p, q)); if (x1 - x0 > 0.01) { faces.quad(wall(x0, down, i % 2 ? 0.06 : 0.12), wall(x1, down, i % 2 ? 0.12 : 0.06), wall(x1, top + 0.16, i % 2 ? 0.12 : 0.06), wall(x0, top + 0.16, i % 2 ? 0.06 : 0.12), curtain, i % 2 ? 0.84 : 1); } }
      }
      faces.box(wall, Math.max(lo, l - 0.3), Math.min(hi, e + 0.3), top + 0.15, top + 0.175, 0.07, 0.1, IRON);
    }
    // Floors, ceilings and what lights each room.
    level(HALL - 0.02, NEAR, doorAt(door) - DOOR.half, doorAt(door) + DOOR.half, 0.003, STONE);
    for (const r of plan.rooms) {
      level(r.u0, r.u1, r.v0, r.v1, HIGH - 0.002, CEILING, 1, false);
      if (r.floor === 'wood') {
        level(r.u0, r.u1, r.v0, r.v1, 0.002, '#77726a', 0.4);
        for (let v = r.v0; v < r.v1 - 0.01; v += 0.2) for (let a = r.u0 - random() * 1.6; a < r.u1;) { const n = a + 1.4 + random() * 1.2; if (n > r.u0) level(Math.max(a, r.u0) + 0.002, Math.min(n, r.u1) - 0.002, v + 0.002, Math.min(v + 0.198, r.v1), 0.005, planks, 0.82 + random() * 0.3); a = n; }
      } else {
        const color = grounds[+(r.floor === 'bath')], t = r.floor === 'bath' ? 0.33 : 0.5;
        level(r.u0, r.u1, r.v0, r.v1, 0.002, '#77726a', 0.7);
        for (let a = r.u0; a < r.u1 - 0.01; a += t) for (let v = r.v0; v < r.v1 - 0.01; v += t) level(a + 0.004, Math.min(a + t, r.u1) - 0.004, v + 0.004, Math.min(v + t, r.v1) - 0.004, 0.005, color, 0.9 + random() * 0.13);
      }
      const m: [number, number] = [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2], room: RoomLight['room'] = [r.u0, r.u1, r.v0, r.v1];
      const main = plan.rooms.filter((q) => q.use === r.use && (r.use !== 'bed' || (q.u0 < r.u1 + 0.1 && q.u1 > r.u0 - 0.1 && q.v0 < r.v1 + 0.1 && q.v1 > r.v0 - 0.1))).sort((p, q) => (q.u1 - q.u0) * (q.v1 - q.v0) - (p.u1 - p.u0) * (p.v1 - p.v0))[0];
      if (main !== r) { this.lights.push({ room, bulb: [0, 0, 0], candle: [plan.rooms.indexOf(main), 0, 0] }); continue; } // it gets the lamp of the larger part of the room, below
      const stand = things.find((p) => p.y1 < 1 && !['bed', 'sofa', 'armchair', 'toilet', 'rack', 'boxes', 'shower', 'washer', 'desk'].includes(p.kind) && (p.a0 + p.a1) / 2 > r.u0 && (p.a0 + p.a1) / 2 < r.u1 && (p.v0 + p.v1) / 2 > r.v0 && (p.v0 + p.v1) / 2 < r.v1);
      const candle: Triple = stand ? [s * (stand.a0 + (stand.a1 - stand.a0) * 0.75), y0 + stand.y1, stand.v0 + (stand.v1 - stand.v0) * 0.5] : [s * (r.u0 + 0.3), y0, r.v0 + 0.3];
      solid.push(tube(0.05, 0.055, 0.02, IRON, { p: [candle[0], candle[1] + 0.01, candle[2]], seg: 8 }), tube(0.02, 0.023, 0.1, LINEN, { p: [candle[0], candle[1] + 0.07, candle[2]], seg: 7 }));
      fire.push(ball(0.017, '#ffffff', { p: [candle[0], candle[1] + 0.15, candle[2]], s: [1, 1.9, 1], jitter: 0, detail: 0 }));
      const hung = r.use !== 'bath' && r.use !== 'kitchen' && random() < 0.5 ? 0.35 : 0; // a lampshade on a cord, or just a bulb
      if (hung) solid.push(tube(0.006, 0.006, hung, IRON, { p: [s * m[0], y0 + HIGH - hung / 2, m[1]], seg: 4 }), tube(0.05, 0.2, 0.16, rug, { p: [s * m[0], y0 + HIGH - hung, m[1]], seg: 9 }));
      else solid.push(tube(0.055, 0.07, 0.035, WHITE, { p: [s * m[0], y0 + HIGH - 0.018, m[1]], seg: 8 }));
      light.push(ball(0.052, '#ffffff', { p: [s * m[0], y0 + HIGH - 0.09 - hung, m[1]], jitter: 0 }));
      this.lights.push({ room, bulb: [s * m[0], y0 + HIGH - 0.3 - hung, m[1]], candle: [candle[0], candle[1] + 0.3, candle[2]] });
    }
    for (const l of this.lights) if (!l.bulb[1]) { const from = this.lights[l.candle[0]]; l.bulb = from.bulb; l.candle = from.candle; }
    /** A rug, as far as the room goes. */
    const spread = (p: Slab, color: string, line: string) => { const r = roomAt((p.a0 + p.a1) / 2, (p.v0 + p.v1) / 2); if (!r) return; const a0 = Math.max(p.a0, r.u0 + 0.1), a1 = Math.min(p.a1, r.u1 - 0.1), v0 = Math.max(p.v0, r.v0 + 0.1), v1 = Math.min(p.v1, r.v1 - 0.1); if (a1 - a0 < 0.4 || v1 - v0 < 0.4) return; level(a0, a1, v0, v1, 0.012, color, 0.85); level(a0 + 0.1, a1 - 0.1, v0 + 0.1, v1 - 0.1, 0.014, line, 0.9); level(a0 + 0.14, a1 - 0.14, v0 + 0.14, v1 - 0.14, 0.016, color); };
    const grown = (p: Slab, e: number): Slab => ({ a0: p.a0 - e, a1: p.a1 + e, v0: p.v0 - e, v1: p.v1 + e });
    for (const p of things) if (p.kind === 'coffee' || (p.kind === 'table' && random() < 0.3)) spread(grown(p, 0.45 + random() * 0.25), rug, curtain); else if (p.kind === 'bed' && random() < 0.5) spread(grown(p, 0.35), taste.cover, LINEN);
    // Pictures, clocks and mirrors, where nothing tall stands in front of the wall.
    for (let i = 0, hung = 0; i < 26 && hung < 5; i++) {
      const w = pick(slabs.filter((q) => !q.y0)), across = w.a1 - w.a0 > w.v1 - w.v0, way = random() < 0.5 ? 1 : -1, at = across ? (way > 0 ? w.v1 : w.v0) : way > 0 ? w.a1 : w.a0, [p, q] = across ? [w.a0, w.a1] : [w.v0, w.v1], e = 0.16 + random() * 0.18, h = 0.15 + random() * 0.17, c = p + e + 0.1 + random() * (q - p - 2 * e - 0.2), high = 1.6 + random() * 0.15;
      const r = across ? roomAt(c, at + way * 0.1) : roomAt(at + way * 0.1, c), room: Slab = across ? { a0: c - e, a1: c + e, v0: Math.min(at, at + way * 0.7), v1: Math.max(at, at + way * 0.7) } : { a0: Math.min(at, at + way * 0.7), a1: Math.max(at, at + way * 0.7), v0: c - e, v1: c + e };
      if (q - p < 2 * e + 0.25 || !r || r.use === 'bath' || leaves.some((o) => over(room, o, 0.05)) || things.some((o) => o.y1 > 1.1 && over(room, o, 0.05)) || windows.some((o) => !across && Math.abs(o.v - c) < o.w / 2 + e + 0.35)) continue;
      if (![-e, e].every((t) => (across ? roomAt(c + t, at + way * 0.1) : roomAt(at + way * 0.1, c + t)) === r)) continue;
      const m = facing(at, way, across), a = across ? way * s * c : -s * way * c, kind = random();
      hung++;
      if (kind < 0.12) { solid.push(tube(0.15, 0.15, 0.03, WHITE, { p: m(a, high + 0.2, 0.016), r: across ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], seg: 12 })); faces.plate(m, a - 0.006, a + 0.006, high + 0.2, high + 0.3, 0.034, DARK); faces.plate(m, a, a + 0.07, high + 0.194, high + 0.206, 0.034, DARK); continue; }
      const f = pick([taste.wood[1], taste.wood[0], WHITE, DARK]), art = pick([...COVERS, ...BOOKS]), sky = pick([...CURTAINS, LINEN]), cut = high + (random() - 0.4) * h;
      faces.box(m, a - e - 0.03, a + e + 0.03, high - h - 0.03, high + h + 0.03, 0, 0.025, f);
      if (kind < 0.25) { faces.plate(m, a - e, a + e, high - h, high + h, 0.027, SCREEN); continue; } // a mirror
      faces.plate(m, a - e, a + e, high - h, cut, 0.027, art); faces.plate(m, a - e, a + e, cut, high + h, 0.027, sky);
      const x = a + (random() - 0.5) * e; faces.tri(m(x - e * 0.4, cut - 0.01, 0.029), m(x + e * 0.5, cut - 0.01, 0.029), m(x + e * 0.1, cut + (high + h - cut) * 0.7, 0.029), pick(BOOKS));
    }
    // What fell to the floor.
    for (let i = 0; i < (wrecked ? 14 : 4); i++) { const r = pick(plan.rooms), a = r.u0 + 0.4 + random() * Math.max(0.1, r.u1 - r.u0 - 0.8), v = r.v0 + 0.4 + random() * Math.max(0.1, r.v1 - r.v0 - 0.8); if (!things.some((o) => over({ a0: a, a1: a, v0: v, v1: v }, o, 0.1))) solid.push(box(0.15 + random() * 0.1, 0.006, 0.2, random() < 0.7 ? PAPER : pick(BOOKS), { p: [s * a, y0 + 0.02, v], r: [0, random() * 6, 0] })); }
    if (random() < 0.22) { const r = pick(plan.rooms), a = (r.u0 + r.u1) / 2 + random() - 0.5, v = (r.v0 + r.v1) / 2 + random() - 0.5, lies: Space = (p, q, d) => [s * a + p, y0 + 0.018 + d, v - q]; spot(faces, lies, 0, 0, 0, BLOOD, 0.25 + random() * 0.25, random, 0.7); for (let i = 0; i < 6; i++) spot(faces, lies, (random() - 0.5) * 1.2, (random() - 0.5) * 1.2, 0.001, BLOOD, 0.03 + random() * 0.07, random); }

    const closed: Shapes = [], place = (p: Piece, number: number) => {
      const { w, d, at: [u, v], way: [x, z] } = standing(p, s), at = new THREE.Vector3(u, y0, v), way = new THREE.Vector3(x, 0, z), turn = Math.atan2(x, z);
      const { still, fronts } = furnish(p.kind, w, p.y1, d, taste);
      solid.push(merge(still).rotateY(turn).translate(at.x, at.y, at.z));
      for (const f of fronts) {
        const shape = merge(f.shapes), from = new THREE.Vector3(f.x, 0, 0.002).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn).add(at);
        if (number < 0) { // nobody opens it, but someone may have left it open
          const now = random() < (wrecked ? 0.5 : 0.08) ? 0.3 + random() * 0.7 : 0;
          if (f.slide) from.addScaledVector(way, f.slide * now);
          solid.push(shape.rotateY(turn + (f.swing ?? 0) * now).translate(from.x, from.y, from.z));
          continue;
        }
        const mesh = new THREE.Mesh(shape, inside);
        mesh.receiveShadow = true;
        mesh.position.copy(from); mesh.rotation.y = turn;
        this.moving.push({ mesh, from, way, turn, front: f, spot: number });
        this.loose.add(mesh);
        closed.push(shape.clone().rotateY(turn).translate(from.x, from.y, from.z));
      }
    };
    plan.pieces.forEach((p) => place(p, -1));
    plan.spots.forEach((p, i) => place(p, searchable ? (door % FLATS) * SPOTS + i : -1));

    this.body = sparse(new THREE.Mesh(lean(merge([faces.geometry(), ...solid])), inside));
    this.body.receiveShadow = true;
    if (closed.length) { this.fronts = new THREE.Mesh(lean(merge(closed)), inside); this.fronts.receiveShadow = true; this.group.add(this.fronts, this.loose); this.loose.visible = false; }
    this.candles = new THREE.Mesh(merge(fire), materials.flames);
    this.bulbs = new THREE.Mesh(merge(light), materials.glow);
    this.glass = new THREE.Mesh(glass.geometry(), materials.panes);
    this.group.add(this.body, this.glass, this.candles, this.bulbs);
  }

  dispose() { this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.group.removeFromParent(); }
}

/** Can one see a window in a slot from here, or is the other side of the slot in the way? a: how far to the side of the window one is, seen from the middle. */
function throughSlot(a: number, v: number, o: Opening) {
  const front = Math.sign(o.v), far = v * front, at = o.v * front;
  if (far < SHELL.hl - SHELL.slotDepth || Math.abs(far - at) > 8 * (o.out - a)) return false; // from behind, or along the wall
  return a > -SHELL.slot || far + ((at - far) * (-SHELL.slot - a)) / (o.out - a) > SHELL.hl;
}

const LAMP = new THREE.Color('#ffc98a'), KEPT = 14, CLOSE = 9; // how many flats stay built when nobody sees them, and from how many metres the glass and the bulbs in one can be made out
/** All flats that can be seen into now. */
export class FlatView {
  /** By the number of their door. */
  flats = new Map<number, Flat>();
  /** From how far away one can see into a window: less costs less. */
  reach = 20;
  /** The light in the windows, which gives way to what is behind it. */
  windows?: Windows;
  lamp = { value: new THREE.Color(0) };
  /** What comes in through the windows where no light is on. */
  day = { value: new THREE.Color(0) };
  #materials: Materials;
  #places: THREE.Group[];
  #panes: Pick<Cuts, 'out'>[];
  #time = 0;
  /** How far the windows were that #wanted() was last asked for. */
  #away = 0;

  /** @param places the axes of each building  @param panes what is behind the windows of each where no flat is drawn  @param glow what the bulbs in the halls are made of */
  constructor(places: THREE.Group[], panes: Pick<Cuts, 'out'>[], glow: THREE.MeshBasicMaterial) {
    this.#places = places; this.#panes = panes;
    this.#materials = {
      glow, lit: surfaceMaterial({ fixed: true, reflect: 0.15, wear: INDOORS, lamp: this.lamp }), dark: surfaceMaterial({ fixed: true, reflect: 0.15, wear: INDOORS, lamp: this.day }), flames: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb054').multiplyScalar(4) }),
      panes: new THREE.MeshBasicMaterial({ color: '#9fb0ba', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }),
    };
  }

  /** The flats of a building that are there, with their lights. */
  *in(building: number) { for (const [door, flat] of this.flats) if (buildingOf(door) === building && flat.group.visible) yield { door, lit: flat.lit, lights: flat.lights }; }

  /**
   * How much a flat has to be there: 0 not at all, 1 it should be ready, 2 it can be seen.
   * @param eye where one looks from, in the axes of its building
   */
  #wanted(door: number, [u, y, v]: Triple, shut: boolean) {
    this.#away = 0;
    const s = sideOf(door), low = floorOf(storeyOf(door)), here = inFlat(u, v), hall = Math.abs(u) < NEAR && v > PLAN.back && v < PLAN.gateWall;
    if (y > -0.5 && y < SHELL.roof && (here || hall)) {
      if (y < low - 1.4 || y > low + PLAN.storey + 0.6) return 0;
      if (here && y > low && y < low + HIGH + 0.2 && flatAt(u, v) === door % 4) return 2;
      if (!shut) return 2;
      return hall && Math.hypot(Math.abs(u) - NEAR, v - doorAt(door)) < 2.6 ? 1 : 0;
    }
    let far = Infinity;
    for (const o of windowsOf(door)) {
      const small = toSlot(o), a = small ? o.out - s * u : s * u - o.out, h = low + o.sill + o.tall / 2 - y;
      if (a > 0 && (!small || throughSlot(s * u, v, o))) { const d = Math.hypot(a, v - o.v); if (Math.abs(h) < d * 1.1 + 1.5) far = Math.min(far, Math.hypot(d, h)); }
    }
    this.#away = far;
    return far < this.reach ? 2 : far < this.reach + 3 ? 1 : 0;
  }

  /**
   * @param doors for every door what it is  @param searched numbers of the spots that are
   * @param eye where one looks from  @param outside how bright it is there  @param power 0 while it is out  @param dark how dark it is outside, from 0 to 1
   */
  update(dt: number, doors: ArrayLike<number>, searched: readonly number[], eye: Point, outside: THREE.Color, power: number, dark: number) {
    this.#time += dt;
    this.day.value.copy(outside).multiplyScalar(0.12 * (1 - dark));
    this.lamp.value.copy(LAMP).multiplyScalar(power * (0.1 + 0.4 * dark)).add(this.day.value);
    (this.#materials.panes as THREE.MeshBasicMaterial).color.copy(outside).lerp(LAMP, 0.1);
    const near = SITES.map(({ x, y, z, toLocal }) => { if (Math.hypot(x - eye.x, z - eye.z) > this.reach + 14) return null; const [u, v] = toLocal(eye.x, eye.z); return [u, eye.y - y, v] as Triple; });
    let next = -1, best = 0;
    for (const door of DOORWAYS) {
      const local = near[buildingOf(door)], flat = this.flats.get(door), want = local ? this.#wanted(door, local, doors[door] === SHUT) : 0;
      if (flat) { if (want) flat.seen = this.#time; this.#show(door, flat, want > 1); if (want > 1) { see(flat.body, this.#away); flat.away = this.#away; flat.group.renderOrder = this.#away ? 1 : -1; } }
      else if (want > best) { best = want; next = door; }
    }
    if (next >= 0) { // one in a frame: it takes a few milliseconds
      const f = madeOf('plaster', MADE, () => new Flat(next, this.#materials));
      f.seen = this.#time; f.group.visible = false;
      this.flats.set(next, f);
      this.#places[buildingOf(next)].add(f.group);
      f.group.updateMatrixWorld(true);
      this.#show(next, f, best > 1);
    }
    if (this.flats.size > KEPT) for (const [door, f] of this.flats) if (!f.group.visible && this.#time - f.seen > 6) { f.dispose(); this.flats.delete(door); break; }
    for (const { group, moving, candles, bulbs, glass, lit, away, fronts, loose } of this.flats.values()) {
      if (!group.visible) continue;
      const close = away < CLOSE; // each of these would cost as much as the whole flat
      candles.visible = close && power < 0.5; bulbs.visible = close && power >= 0.5 && lit; glass.visible = close && !plainLook.plain;
      if (fronts) { loose.visible = moving.some((m) => searched.includes(m.spot)) || (loose.visible && moving.some((m) => (m.mesh.userData.open ?? 0) > 0.001)); fronts.visible = !loose.visible; if (fronts.visible) continue; }
      for (const m of moving) {
        const { mesh, front, from, way, turn } = m, to = searched.includes(m.spot) ? 1 : 0, was = mesh.userData.open ?? 0;
        if (Math.abs(to - was) < 0.001) continue;
        const now = (mesh.userData.open = was + (to - was) * (1 - Math.exp(-dt * 7)));
        if (front.slide) mesh.position.copy(from).addScaledVector(way, front.slide * now);
        else mesh.rotation.y = turn + (front.swing ?? 0) * now;
        mesh.updateMatrixWorld();
      }
    }
  }
  /** What is behind its windows otherwise goes while it is shown. */
  #show(door: number, { group }: Flat, seen: boolean) {
    if (group.visible === seen) return;
    group.visible = seen;
    this.#panes[buildingOf(door)].out(door % FLATS, seen);
    this.windows?.open(door, seen);
  }
}
