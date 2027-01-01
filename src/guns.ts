import * as THREE from 'three';
import { bent, box, cone, tube, pipe, hull, slab, madeOf, merge, type Outline, type Ring } from './lowpoly.ts';
import { surfaceMaterial } from './surfaces.ts';
import type { Triple } from './sim/util.ts';
import { GUNS, type GunKind } from './sim/weapons.ts';

export interface Gun extends THREE.Group {
  userData: {
    /** The part that is pulled back: pistol slide, shotgun pump, SMG or rifle cocking handle, sniper bolt. */
    slide: THREE.Mesh;
    /** The part that is replaced: the magazine, or the shell going into the shotgun. */
    mag: THREE.Mesh;
    /** The cartridges at the top of the magazine. */
    rounds: THREE.Mesh;
    muzzle: THREE.Object3D;
    /** Where the rounds of the second trigger leave, for guns that have one. */
    second?: THREE.Object3D;
    /** Barrels that turn around their own axis, for guns in which they do. */
    spinner?: THREE.Mesh;
    /** Where empty cartridges fall out, if that is far from the muzzle. */
    eject?: THREE.Object3D;
    /** Where the other hand goes. */
    support: Triple;
    /** The burst of light at the muzzle, hidden until the gun fires. */
    star: THREE.Mesh;
  };
}
export type GunSet = Record<GunKind, Gun>;
type Shape = 'body' | 'slide' | 'mag' | 'rounds';
/** `spinner` is built around the z axis, and `axis` is how high that lies in the gun. */
interface GunParts extends Record<Shape, THREE.BufferGeometry[]> { muzzle: Triple; support: Triple; second?: Triple; eject?: Triple; spinner?: THREE.BufferGeometry[]; axis?: number }

// Guns point down -Z with the grip near the origin.
const STEEL = '#3b4048', DARK = '#1e2126', WOOD = '#7a4a26', LIGHT = '#6a727c', GUNMETAL = '#363b43', GREY = '#555d68', BRASS = '#d8b24a';
const X90: Triple = [Math.PI / 2, 0, 0], Z90: Triple = [0, 0, Math.PI / 2];
// The rifle: steel with a dull brown finish that does not rust, bare where it is worn, black plastic, and rubber at the shoulder.
const IRON = '#4b463f', WORN = '#6b645a', SOOT = '#2b2925', PLASTIC = '#1b1d1f', PAD = '#131415';

/** The telescopic sight, this high above the grip. The glass lies inside the rims, bright enough to be seen from the hip and on the ground. */
const SCOPE = 0.132, GLASS = '#5fb4ea', GLINT = '#dcf3ff';
const lens = (r: number, z: number, side: 1 | -1) => [
  tube(r, r, 0.004, GLASS, { p: [0, SCOPE, z], r: X90, seg: 10, jitter: 0.16 }),
  box(r * 0.3, r * 1.1, 0.002, GLINT, { p: [-r * 0.34, SCOPE + r * 0.22, z + side * 0.003], r: [0, 0, -0.6] }),
];
const telescope = () => [
  tube(0.019, 0.019, 0.21, GUNMETAL, { p: [0, SCOPE, -0.125], r: X90, seg: 10 }),
  // The front, wider to catch the light, and the end at the eye.
  tube(0.019, 0.037, 0.05, GUNMETAL, { p: [0, SCOPE, -0.25], r: X90, seg: 10 }), pipe(0.037, 0.03, 0.075, GUNMETAL, { p: [0, SCOPE, -0.31], r: X90, seg: 10 }),
  pipe(0.039, 0.03, 0.012, LIGHT, { p: [0, SCOPE, -0.345], r: X90, seg: 10 }), ...lens(0.031, -0.327, -1),
  tube(0.033, 0.019, 0.04, GUNMETAL, { p: [0, SCOPE, -0.005], r: X90, seg: 10 }), pipe(0.033, 0.027, 0.045, GUNMETAL, { p: [0, SCOPE, 0.036], r: X90, seg: 10 }),
  pipe(0.035, 0.027, 0.01, LIGHT, { p: [0, SCOPE, 0.057], r: X90, seg: 10 }), ...lens(0.028, 0.046, 1),
  // Turrets on top and at the right, and the rings it is mounted with.
  tube(0.013, 0.015, 0.024, GREY, { p: [0, SCOPE + 0.027, -0.12] }), tube(0.011, 0.011, 0.006, LIGHT, { p: [0, SCOPE + 0.041, -0.12] }),
  tube(0.012, 0.014, 0.02, GREY, { p: [0.026, SCOPE, -0.12], r: [0, 0, -Math.PI / 2] }),
  ...[-0.065, -0.185].flatMap((z) => [tube(0.024, 0.024, 0.02, GREY, { p: [0, SCOPE, z], r: X90, seg: 10 }), box(0.022, 0.034, 0.02, GREY, { p: [0, 0.098, z] })]),
];

// Cross-sections of the rifle, from front to back.
const GUARD: Ring[] = [[0.0465, -0.45, 0.027, 0.029], [0.0465, -0.2, 0.029, 0.03], [0.0465, -0.187, 0.026, 0.028]];
const STOCK: Ring[] = [[0.037, 0.078, 0.023, 0.036], [0.029, 0.112, 0.02, 0.029], [0.022, 0.145, 0.02, 0.026], [0.008, 0.21, 0.023, 0.04], [-0.0115, 0.318, 0.026, 0.0635]];
const BUTT: Ring[] = [[-0.0125, 0.318, 0.0275, 0.0665], [-0.0125, 0.34, 0.0275, 0.0665], [-0.0125, 0.349, 0.021, 0.059]];
const BEADS: Ring[] = [-0.174, -0.155, -0.136, -0.117, -0.098].flatMap((z): Ring[] => [[0, z - 0.0085, 0.006, 0.006], [0, z, 0.0095, 0.0095], [0, z + 0.0085, 0.006, 0.006]]);

// The pistol and the shotgun: blackened steel in two shades, dark where one looks into it, bare where parts rub, and walnut.
const BLACK = '#34363a', FRAME = '#4b4e52', PIT = '#17181a', BARE = '#85888c', GRIPS = '#5a4030', WALNUT = '#74432b', GROOVE = '#4f2d1d', RED = '#7c2624', HOOD = '#66686b';
/** An outline in metres goes through `hull` as it is. */
const beam = (outline: Outline, front: number, back: number, color: string, lean = 0) => hull([[0, front, 1, 1], [0, back, 1, 1, lean]], color, { outline, jitter: 0 });

// The slide of the pistol from behind: whole, higher at the bottom in front, and open at the upper right where cartridges leave. There the chamber of the barrel shows.
const slideFrom = (bottom: number): Outline => [[0.017, bottom], [0.017, 0.064], [0.0135, 0.0745], [0.007, 0.08], [-0.007, 0.08], [-0.0135, 0.0745], [-0.017, 0.064], [-0.017, bottom]];
const PORT: Outline = [[0.004, 0.0535], [0.004, 0.08], [-0.007, 0.08], [-0.0135, 0.0745], [-0.017, 0.064], [-0.017, 0.0325], [0.017, 0.0325], [0.017, 0.0535]];
const CHAMBER: Outline = [[0.0156, 0.05], [0.0156, 0.0635], [0.0124, 0.0733], [0.0065, 0.0785], [-0.006, 0.0785], [-0.006, 0.05]];

/** The stock of the shotgun and the wood of its pump, for a width and height of 1. */
const STOCKY: Outline = [[1, -0.6], [1, 0.55], [0.55, 1], [-0.55, 1], [-1, 0.55], [-1, -0.6], [-0.6, -1], [0.6, -1]];
const TROUGH: Outline = [[1, -0.15], [1, 0.75], [0.8, 1], [-0.8, 1], [-1, 0.75], [-1, -0.15], [-0.5, -1], [0.5, -1]];
const RIB: Outline = [[1.06, -0.18], [1.06, 0.12], [-1.06, 0.12], [-1.06, -0.18], [-0.54, -1.07], [0.54, -1.07]];
const BUTTSTOCK: Ring[] = [[0.033, 0.08, 0.0185, 0.028], [0.0135, 0.118, 0.0185, 0.0325], [0.014, 0.15, 0.0195, 0.034], [0.019, 0.172, 0.0205, 0.037], [0.014, 0.21, 0.021, 0.0415], [0.007, 0.26, 0.022, 0.0475], [-0.003, 0.335, 0.023, 0.0565]];
/** A cartridge of the shotgun standing upright, brass at the bottom. */
const upright = (x: number, y: number, z: number) => [tube(0.0112, 0.0112, 0.052, RED, { p: [x, y + 0.039, z], seg: 8 }), tube(0.0118, 0.0118, 0.013, BRASS, { p: [x, y + 0.0065, z], seg: 8 })];

// The minigun: everything lies around the axis of its barrels, which is this far below the hand on the grip. Then the colours of what feeds it, its drum and its lamp.
const AXIS = -0.1, FEEDER = '#8d8375', FEEDER_DARK = '#6c645a', DRUM = '#4d5a3c', LAMP = '#8dff6a';
const SIX = [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 3);
/** Parts built around the axis, where they are in the gun. */
const around = (parts: THREE.BufferGeometry[]) => parts.map((g) => g.translate(0, AXIS, 0));
/** One cartridge of its belt, lying along the gun. */
const linked = (x: number, y: number) => [tube(0.0064, 0.0064, 0.046, BRASS, { p: [x, y, -0.15], r: X90, seg: 5 }), cone(0.005, 0.022, '#b8683a', { p: [x, y, -0.184], r: [-Math.PI / 2, 0, 0], seg: 4 })];

const PARTS = madeOf('metal', { wood: [WOOD, GRIPS, WALNUT, GROOVE], paint: [FEEDER, FEEDER_DARK, DRUM, LAMP, '#56613f', '#4a5437', RED, IRON, SOOT, PLASTIC, BLACK, FRAME, PIT, BARE, HOOD], rubber: [PAD], glass: [GLASS, GLINT] }, (): Record<GunKind, GunParts> => ({
  // A 1911, measured from a picture of one.
  pistol: {
    body: [
      // Frame with the tail over the hand, the grip with its wooden sides, and their screws.
      slab([[0.038, 0.0325], [0.038, 0.0405], [0.046, 0.04], [0.0515, 0.033], [0.051, 0.0285], [0.0373, 0.0205], [0.032, 0.013], [-0.0665, 0.013], [-0.07, 0.0204], [-0.13, 0.0205], [-0.1325, 0.0236], [-0.177, 0.0236], [-0.177, 0.038], [-0.131, 0.038], [-0.131, 0.0325]], 0.03, FRAME, { bevel: 0.0014 }),
      slab([[0.036, 0.021], [0.032, 0.0078], [0.042, -0.066], [-0.0225, -0.069], [-0.0336, 0.014], [-0.031, 0.021]], 0.031, FRAME, { bevel: 0.005 }),
      slab([[0.0195, 0.0262], [-0.0143, 0.0262], [-0.0216, 0.018], [-0.0128, -0.0635], [0.0318, -0.0605]], 0.041, GRIPS, { bevel: 0.0028 }),
      ...[[0.0157, 0.001], [-0.0534, 0.0085]].map(([y, z]) => box(0.0422, 0.0075, 0.0075, FRAME, { p: [0, y, z], r: [0.9, 0, 0] })),
      // Trigger, its guard, and the hammer.
      slab([[-0.03, 0.017], [-0.0325, -0.006], [-0.037, -0.014], [-0.046, -0.0185], [-0.064, -0.0185], [-0.073, -0.014], [-0.078, -0.004], [-0.0775, 0.0215]], 0.01, FRAME,
        { hole: [[-0.0335, 0.0125], [-0.0365, -0.004], [-0.04, -0.0105], [-0.0475, -0.0145], [-0.0625, -0.0145], [-0.0695, -0.011], [-0.074, -0.002], [-0.0735, 0.0125]] }),
      slab([[-0.0395, 0.0145], [-0.0475, 0.0145], [-0.0505, 0.004], [-0.0525, -0.008], [-0.0485, -0.0085], [-0.0445, 0.002]], 0.008, BARE),
      slab([[0.028, 0.047], [0.039, 0.0475], [0.0465, 0.054], [0.0465, 0.062], [0.0415, 0.068], [0.034, 0.0675], [0.028, 0.06]], 0.009, FRAME, { bevel: 0.0018 }), box(0.0096, 0.005, 0.005, PIT, { p: [0, 0.059, 0.0405], r: [0.6, 0, 0] }),
      // On the left what holds the slide back, the safety, and the button that lets the magazine go. Pins go through to the right.
      slab([[-0.0625, 0.0215], [-0.0625, 0.0275], [-0.036, 0.029], [-0.024, 0.0325], [-0.024, 0.0265], [-0.034, 0.0235]], 0.004, BLACK, { p: [-0.0165, 0, 0] }), slab([[0.034, 0.03], [0.034, 0.0355], [0.022, 0.0378], [0.011, 0.0368], [0.011, 0.0335], [0.024, 0.0305]], 0.005, BLACK, { p: [-0.0186, 0, 0] }),
      tube(0.0042, 0.0042, 0.005, BARE, { p: [-0.0165, 0.008, -0.0268], r: Z90, seg: 8 }), tube(0.0032, 0.0032, 0.0325, BARE, { p: [0, 0.0245, -0.0585], r: Z90, seg: 8 }),
      // Barrel and spring, which stay where they are when the slide goes back.
      beam(CHAMBER, -0.0745, -0.03, HOOD), pipe(0.0086, 0.006, 0.12, BARE, { p: [0, 0.0592, -0.1325], r: X90, seg: 8 }), tube(0.0062, 0.0062, 0.1, PIT, { p: [0, 0.0592, -0.134], r: X90 }),
      tube(0.0052, 0.0052, 0.1, BARE, { p: [0, 0.037, -0.085], r: X90 }),
    ],
    slide: [
      // In pieces that reach into each other, so that no seam shows.
      beam(slideFrom(0.038), -0.182, -0.128, BLACK), beam(slideFrom(0.0325), -0.13, -0.0735, BLACK), beam(PORT, -0.076, -0.029, BLACK), beam(slideFrom(0.0325), -0.0315, 0.0449, BLACK, 0.242),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => box(0.0349, 0.027, 0.0031, PIT, { p: [0, 0.0474, 0.0218 - i * 0.0061], r: [-0.2, 0, 0] })),
      // Sights: a notch at the back, a post in front with a bright spot.
      box(0.023, 0.006, 0.026, FRAME, { p: [0, 0.0815, 0.004], tx: 0.9 }), ...[-0.0068, 0.0068].map((x) => box(0.0076, 0.006, 0.01, FRAME, { p: [x, 0.0862, 0.0105] })),
      box(0.0046, 0.0095, 0.014, FRAME, { p: [0, 0.0833, -0.171], tz: 0.6 }), box(0.0028, 0.0028, 0.002, '#d9dcdf', { p: [0, 0.0858, -0.1667] }),
      // What the barrel comes out of, and the plug of the spring below.
      pipe(0.0128, 0.0087, 0.012, FRAME, { p: [0, 0.0592, -0.1865], r: [Math.PI / 2, Math.PI / 8, 0], seg: 8 }), tube(0.0072, 0.0072, 0.02, FRAME, { p: [0, 0.0352, -0.1755], r: X90, seg: 8 }),
    ],
    mag: [
      slab([[0.0325, -0.067], [0.0195, 0.026], [-0.0265, 0.028], [-0.0165, -0.068]], 0.021, BARE, { bevel: 0.002 }), slab([[0.0405, -0.0662], [0.0415, -0.0745], [-0.017, -0.0795], [-0.0235, -0.0755], [-0.0225, -0.0692]], 0.029, BARE, { bevel: 0.0022 }),
      ...[0.008, -0.01, -0.028, -0.046].map((y) => box(0.0214, 0.0045, 0.0045, PIT, { p: [0, y, 0.0185 - y * 0.13], r: [0.9, 0, 0] })),
    ],
    rounds: [tube(0.0062, 0.0062, 0.024, BRASS, { p: [0, 0.031, 0], r: X90, seg: 8 }), tube(0.0025, 0.006, 0.011, '#b8683a', { p: [0, 0.031, -0.0175], r: [-Math.PI / 2, 0, 0], seg: 8 })],
    muzzle: [0, 0.059, -0.205], support: [0.01, -0.03, -0.012],
  },
  // Pump action, with walnut furniture and spare shells at the left of the receiver.
  shotgun: {
    body: [
      // Receiver: where shells leave at the right with the bolt behind, where they go in below, and its pins.
      slab([[-0.145, -0.008], [-0.145, 0.078], [0.045, 0.078], [0.074, 0.067], [0.09, 0.05], [0.09, 0.01], [0.062, -0.008]], 0.046, BLACK, { bevel: 0.004 }),
      ...[0.026, 0.042].map((z) => box(0.042, 0.078, 0.004, BLACK, { p: [0, 0.035, z] })), // inside, to look at when the recoil brings the eye in there while aiming
      box(0.003, 0.031, 0.088, PIT, { p: [0.0221, 0.0535, -0.081] }), box(0.0034, 0.017, 0.056, BARE, { p: [0.0223, 0.0545, -0.074] }), box(0.028, 0.003, 0.088, PIT, { p: [0, -0.0074, -0.086] }),
      ...[[0.018, 0.012], [0.052, 0.008]].map(([z, y]) => tube(0.0038, 0.0038, 0.0472, BARE, { p: [0, y, z], r: Z90, seg: 8 })),
      // Trigger, its guard, and the safety behind.
      slab([[-0.03, -0.005], [-0.027, -0.022], [-0.016, -0.034], [0.002, -0.0385], [0.03, -0.0385], [0.046, -0.033], [0.058, -0.018], [0.066, -0.005]], 0.012, FRAME,
        { hole: [[-0.024, -0.0095], [-0.0215, -0.021], [-0.0125, -0.0295], [0.003, -0.0335], [0.0285, -0.0335], [0.0425, -0.029], [0.0515, -0.0175], [0.056, -0.0095]] }),
      slab([[0.012, -0.006], [0.021, -0.006], [0.0205, -0.016], [0.015, -0.028], [0.0105, -0.027], [0.013, -0.016]], 0.009, BARE),
      // Stock, in pieces as that of the rifle, with a swell for the hand, and the rubber at the shoulder.
      ...BUTTSTOCK.slice(1).map((ring, i) => hull([BUTTSTOCK[i], ring], WALNUT, { outline: STOCKY, jitter: 0.03 })), slab([[0.082, 0.016], [0.094, -0.032], [0.13, -0.043], [0.15, -0.018], [0.14, 0.016]], 0.036, WALNUT, { bevel: 0.006 }),
      hull([[-0.003, 0.335, 0.0238, 0.0578], [-0.003, 0.355, 0.0238, 0.0578], [-0.003, 0.363, 0.018, 0.05]], PAD, { outline: STOCKY }),
      // Barrel with its bead, and the collar it sits in.
      hull([[0.055, -0.69, 0.019, 0.019], [0.055, -0.14, 0.019, 0.019]], BLACK, { jitter: 0.03 }), pipe(0.019, 0.0135, 0.02, FRAME, { p: [0, 0.055, -0.7], r: [Math.PI / 2, Math.PI / 8, 0], seg: 8 }), tube(0.0137, 0.0137, 0.004, PIT, { p: [0, 0.055, -0.6935], r: X90, seg: 8 }),
      hull([[0.055, -0.163, 0.0215, 0.0215], [0.055, -0.143, 0.0225, 0.0225]], FRAME), box(0.007, 0.006, 0.016, FRAME, { p: [0, 0.0745, -0.688] }), box(0.0045, 0.011, 0.0055, '#c9ccd0', { p: [0, 0.082, -0.688], r: [-0.15, 0, 0] }),
      // Magazine below: thin where the pump runs, a sleeve in front of it, and a cap with teeth to turn it by.
      hull([[0.013, -0.5, 0.0155, 0.0155], [0.013, -0.14, 0.0155, 0.0155]], BLACK, { jitter: 0.03 }), hull([[0.013, -0.655, 0.0185, 0.0185], [0.013, -0.5, 0.0185, 0.0185], [0.013, -0.485, 0.0165, 0.0165]], BLACK, { jitter: 0.03 }),
      hull([[0.013, -0.5015, 0.0202, 0.0202], [0.013, -0.4915, 0.0202, 0.0202]], FRAME), box(0.012, 0.014, 0.022, FRAME, { p: [0, 0.034, -0.61] }),
      hull([[0.013, -0.669, 0.0145, 0.0145], [0.013, -0.655, 0.0165, 0.0165]], FRAME), hull([[0.013, -0.678, 0.007, 0.007], [0.013, -0.668, 0.0095, 0.0095]], PIT),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => box(0.0058, 0.005, 0.011, BLACK, { p: [Math.sin(k * Math.PI / 4) * 0.0155, 0.013 + Math.cos(k * Math.PI / 4) * 0.0155, -0.6625], r: [0, 0, -k * Math.PI / 4] })),
      // Three spare shells in a carrier.
      box(0.005, 0.04, 0.088, PLASTIC, { p: [-0.0245, 0.045, -0.084] }), box(0.0245, 0.012, 0.086, PLASTIC, { p: [-0.0275, 0.05, -0.084] }), ...[-0.111, -0.084, -0.057].flatMap((z) => upright(-0.0376, 0.0195, z)),
    ],
    slide: [
      // Pump with ribs along its lower half, and the two bars that work the bolt.
      hull([[0.0095, -0.475, 0.0235, 0.024], [0.0095, -0.468, 0.0265, 0.0268], [0.0095, -0.292, 0.0265, 0.0268], [0.0095, -0.285, 0.0235, 0.024]], GROOVE, { outline: TROUGH, jitter: 0.03 }),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => hull([[0.0095, -0.4635 + i * 0.0247, 0.0265, 0.0268], [0.0095, -0.4445 + i * 0.0247, 0.0265, 0.0268]], WALNUT, { outline: RIB })),
      ...[-1, 1].map((side) => box(0.0025, 0.007, 0.17, WALNUT, { p: [side * 0.0258, 0.0235, -0.38] })), ...[-1, 1].map((side) => box(0.003, 0.01, 0.155, BARE, { p: [side * 0.0165, 0.022, -0.212] })),
    ],
    mag: [tube(0.0135, 0.0135, 0.052, RED, { p: [0, 0.02, -0.108], r: X90, seg: 8 })],
    rounds: [tube(0.0138, 0.0138, 0.012, BRASS, { p: [0, 0.02, -0.077], r: X90, seg: 8 }), tube(0.0152, 0.0152, 0.003, BRASS, { p: [0, 0.02, -0.0695], r: X90, seg: 8 })],
    muzzle: [0, 0.055, -0.725], support: [0.01, -0.02, -0.38],
  },
  // A compact submachine gun: fat ribbed handguard, hooded front sight, curved magazine, sliding stock, and a grenade launcher under the barrel.
  smg: {
    body: [
      box(0.046, 0.05, 0.3, GREY, { p: [0, 0.05, -0.08], tx: 0.8 }), tube(0.023, 0.023, 0.3, GUNMETAL, { p: [0, 0.076, -0.08], r: X90, seg: 8 }),
      box(0.04, 0.045, 0.17, GUNMETAL, { p: [0, 0.008, -0.005] }), box(0.042, 0.05, 0.062, GUNMETAL, { p: [0, 0.01, -0.125] }),
      box(0.038, 0.12, 0.052, GUNMETAL, { p: [0, -0.06, 0.05], r: [0.3, 0, 0] }),
      box(0.012, 0.006, 0.08, GREY, { p: [0, -0.045, -0.03] }), box(0.01, 0.03, 0.008, GREY, { p: [0, -0.03, -0.068] }), box(0.008, 0.026, 0.01, LIGHT, { p: [0, -0.024, -0.025], r: [-0.3, 0, 0] }),
      box(0.058, 0.062, 0.17, GUNMETAL, { p: [0, 0.048, -0.315], tx: 0.75 }),
      ...[-0.26, -0.3, -0.34, -0.38].map((z) => box(0.061, 0.05, 0.012, GREY, { p: [0, 0.042, z], tx: 0.8 })),
      tube(0.012, 0.012, 0.19, GREY, { p: [0, 0.092, -0.315], r: X90 }),
      tube(0.011, 0.011, 0.09, LIGHT, { p: [0, 0.055, -0.435], r: X90 }), tube(0.018, 0.018, 0.04, GUNMETAL, { p: [0, 0.055, -0.47], r: X90, seg: 8 }),
      ...[0, 1, 2, 3, 4, 5].map((k) => box(0.016, 0.006, 0.02, GREY, { p: [Math.sin(k * Math.PI / 3) * 0.017, 0.118 + Math.cos(k * Math.PI / 3) * 0.017, -0.395], r: [0, 0, -k * Math.PI / 3] })),
      box(0.004, 0.02, 0.006, LIGHT, { p: [0, 0.108, -0.395] }),
      tube(0.011, 0.011, 0.022, GREY, { p: [0, 0.102, 0.045], r: X90, seg: 8 }), box(0.018, 0.012, 0.03, GUNMETAL, { p: [0, 0.096, 0.045] }),
      box(0.05, 0.06, 0.022, GUNMETAL, { p: [0, 0.05, 0.08] }),
      box(0.009, 0.012, 0.2, LIGHT, { p: [0.021, 0.062, 0.18] }), box(0.009, 0.012, 0.2, LIGHT, { p: [-0.021, 0.062, 0.18] }),
      box(0.05, 0.05, 0.022, GUNMETAL, { p: [0, 0.055, 0.285] }), box(0.034, 0.1, 0.02, GUNMETAL, { p: [0, 0.0, 0.292], r: [-0.12, 0, 0] }),
      // The launcher: a short wide barrel with rings to hold it by, its breech, and what it hangs from.
      pipe(0.027, 0.021, 0.2, STEEL, { p: [0, -0.014, -0.36], r: X90, seg: 10 }), pipe(0.031, 0.021, 0.018, GREY, { p: [0, -0.014, -0.462], r: X90, seg: 10 }),
      ...[-0.3, -0.33, -0.36, -0.39].map((z) => pipe(0.0295, 0.022, 0.01, DARK, { p: [0, -0.014, z], r: X90, seg: 10 })),
      tube(0.0205, 0.0205, 0.01, DARK, { p: [0, -0.014, -0.3], r: X90, seg: 10 }), box(0.05, 0.056, 0.056, GUNMETAL, { p: [0, -0.012, -0.237] }),
      box(0.03, 0.02, 0.03, GREY, { p: [0, 0.015, -0.43] }), box(0.008, 0.028, 0.008, LIGHT, { p: [0, -0.05, -0.222], r: [-0.3, 0, 0] }),
    ],
    slide: [box(0.036, 0.012, 0.014, LIGHT, { p: [-0.024, 0.094, -0.3] })],
    mag: [
      box(0.028, 0.075, 0.05, GREY, { p: [0, -0.045, -0.128], r: [0.05, 0, 0] }), box(0.028, 0.07, 0.05, GREY, { p: [0, -0.107, -0.14], r: [0.22, 0, 0] }),
      box(0.028, 0.065, 0.05, GREY, { p: [0, -0.163, -0.16], r: [0.4, 0, 0] }), box(0.032, 0.012, 0.056, GUNMETAL, { p: [0, -0.194, -0.173], r: [0.4, 0, 0] }),
    ],
    rounds: [tube(0.009, 0.009, 0.04, BRASS, { p: [0, -0.006, -0.126], r: X90 })],
    muzzle: [0, 0.055, -0.5], support: [0.01, -0.035, -0.33], second: [0, -0.014, -0.48],
  },
  // Bolt action with a long barrel and a telescopic sight.
  sniper: {
    body: [
      tube(0.013, 0.017, 0.62, GREY, { p: [0, 0.062, -0.58], r: [-Math.PI / 2, 0, 0] }), tube(0.024, 0.024, 0.08, GUNMETAL, { p: [0, 0.062, -0.92], r: X90, seg: 8 }),
      box(0.042, 0.05, 0.28, GUNMETAL, { p: [0, 0.058, -0.14] }), box(0.054, 0.052, 0.4, '#56613f', { p: [0, 0.018, -0.33], tx: 0.9 }),
      box(0.05, 0.055, 0.2, '#56613f', { p: [0, 0.01, -0.04] }), box(0.042, 0.115, 0.055, '#4a5437', { p: [0, -0.055, 0.065], r: [0.42, 0, 0] }),
      box(0.045, 0.085, 0.24, '#56613f', { p: [0, -0.005, 0.2], r: [0.1, 0, 0] }), box(0.04, 0.03, 0.14, '#4a5437', { p: [0, 0.05, 0.21] }), box(0.047, 0.125, 0.025, GUNMETAL, { p: [0, -0.015, 0.325] }),
      box(0.012, 0.006, 0.08, GREY, { p: [0, -0.04, -0.03] }),
      ...telescope(),
      tube(0.007, 0.007, 0.24, LIGHT, { p: [0.022, -0.005, -0.42], r: X90 }), tube(0.007, 0.007, 0.24, LIGHT, { p: [-0.022, -0.005, -0.42], r: X90 }),
    ],
    slide: [tube(0.009, 0.009, 0.1, LIGHT, { p: [0, 0.065, 0.0], r: X90 }), tube(0.006, 0.006, 0.06, LIGHT, { p: [0.038, 0.052, 0.01], r: [0, 0, 1.2] }), box(0.02, 0.02, 0.02, GUNMETAL, { p: [0.068, 0.042, 0.01] })],
    mag: [box(0.034, 0.06, 0.085, GREY, { p: [0, -0.035, -0.14] })],
    rounds: [tube(0.009, 0.009, 0.075, BRASS, { p: [0, -0.002, -0.14], r: X90 })],
    muzzle: [0, 0.062, -0.97], support: [0.01, -0.01, -0.36],
  },
  // The Brazilian 7.62 rifle, measured from a model of a real one: as long as that, but a third wider, like all guns here.
  rifle: {
    body: [
      // Receiver: the upper part with its rounded cover, the lower part, and the well that the magazine goes into.
      box(0.042, 0.05, 0.275, IRON, { p: [0, 0.04, -0.0575] }), box(0.036, 0.014, 0.27, IRON, { p: [0, 0.066, -0.06], tx: 0.5 }),
      box(0.04, 0.03, 0.145, IRON, { p: [0, 0.013, 0.0075] }), box(0.041, 0.034, 0.108, IRON, { p: [0, 0.009, -0.122], r: [-0.17, 0, 0] }),
      box(0.045, 0.02, 0.078, WORN, { p: [0, 0.052, -0.133] }), box(0.0445, 0.006, 0.14, SOOT, { p: [0, 0.043, -0.113] }), // where cartridges leave, and the slot of the handle
      tube(0.009, 0.009, 0.046, WORN, { p: [0, 0.01, -0.067], r: Z90, seg: 8 }), tube(0.006, 0.006, 0.047, WORN, { p: [0, 0.008, -0.002], r: Z90 }), tube(0.005, 0.005, 0.046, WORN, { p: [0, 0.012, 0.062], r: Z90 }),
      box(0.006, 0.008, 0.03, WORN, { p: [-0.024, 0.009, -0.014], r: [-0.3, 0, 0] }), box(0.016, 0.026, 0.012, SOOT, { p: [0, -0.011, -0.077] }),
      // Trigger and its guard.
      box(0.01, 0.004, 0.073, IRON, { p: [0, -0.036, -0.023] }), box(0.01, 0.04, 0.004, IRON, { p: [0, -0.018, -0.058], r: [0.08, 0, 0] }), box(0.008, 0.026, 0.008, WORN, { p: [0, -0.014, -0.03], r: [0.25, 0, 0] }),
      // Grip and stock, one behind the other.
      box(0.042, 0.105, 0.05, PLASTIC, { p: [0, -0.043, 0.044], r: [-0.52, 0, 0], tx: 0.85, tz: 0.9 }),
      ...STOCK.slice(1).map((ring, i) => hull([STOCK[i], ring], PLASTIC)), hull(BUTT, PAD), // in pieces, because the eye is inside while aiming: each has an end to look at
      // Handguard with its vents, the ring behind it, and the block with the front sight.
      hull(GUARD, PLASTIC), ...[-0.345, -0.384, -0.423].map((z) => box(0.0535, 0.006, 0.026, SOOT, { p: [0, 0.055, z] })),
      box(0.036, 0.05, 0.02, SOOT, { p: [0, 0.045, -0.19] }), box(0.034, 0.05, 0.042, IRON, { p: [0, 0.047, -0.471], tx: 0.7 }), tube(0.009, 0.009, 0.024, WORN, { p: [0, 0.066, -0.5], r: X90, seg: 8 }),
      ...[-0.009, 0.009].map((x) => box(0.004, 0.02, 0.018, IRON, { p: [x, 0.081, -0.474] })), box(0.0035, 0.02, 0.004, WORN, { p: [0, 0.078, -0.474] }),
      // Barrel, flash hider, and the loop for a sling.
      tube(0.0085, 0.0085, 0.18, WORN, { p: [0, 0.039, -0.58], r: X90, seg: 8 }), tube(0.0135, 0.0135, 0.085, IRON, { p: [0, 0.039, -0.7075], r: X90, seg: 8 }),
      tube(0.0142, 0.0142, 0.006, SOOT, { p: [0, 0.039, -0.728], r: X90, seg: 8 }), tube(0.0142, 0.0142, 0.006, SOOT, { p: [0, 0.039, -0.714], r: X90, seg: 8 }),
      box(0.012, 0.026, 0.01, IRON, { p: [0, 0.03, -0.526] }), pipe(0.013, 0.0095, 0.004, WORN, { p: [0, 0.007, -0.526], r: X90, s: [1.35, 1, 0.8], seg: 8 }),
      // Rear sight: a ring to look through, between two ears.
      box(0.03, 0.014, 0.034, IRON, { p: [0, 0.069, 0.073] }), box(0.01, 0.012, 0.006, IRON, { p: [0, 0.076, 0.08] }), pipe(0.0105, 0.0072, 0.005, IRON, { p: [0, 0.0895, 0.08], r: X90, seg: 10 }),
      ...[-0.0135, 0.0135].map((x) => box(0.003, 0.02, 0.014, IRON, { p: [x, 0.082, 0.078] })),
      // The handle to carry it by, folded down on the right.
      hull(BEADS, PLASTIC, { p: [0.031, 0.0265, 0], seg: 6 }), box(0.004, 0.05, 0.005, WORN, { p: [0.0245, 0.048, -0.183], r: [0, 0, 0.2] }),
    ],
    slide: [tube(0.0075, 0.0055, 0.022, PLASTIC, { p: [-0.034, 0.043, -0.183], r: Z90, seg: 8 }), box(0.006, 0.01, 0.03, WORN, { p: [-0.022, 0.043, -0.176] })],
    mag: [
      box(0.028, 0.125, 0.078, IRON, { p: [0, -0.049, -0.1275] }), box(0.031, 0.012, 0.083, SOOT, { p: [0, -0.113, -0.1275], r: [-0.18, 0, 0] }),
      ...[-0.148, -0.107].map((z) => box(0.0305, 0.1, 0.006, WORN, { p: [0, -0.052, z] })),
    ],
    rounds: [tube(0.007, 0.007, 0.05, BRASS, { p: [0, 0.018, -0.115], r: X90 }), tube(0.002, 0.006, 0.02, '#b8683a', { p: [0, 0.018, -0.15], r: [-Math.PI / 2, 0, 0] })],
    muzzle: [0, 0.039, -0.76], support: [0.01, 0.008, -0.32],
  },
  // An M134, measured from a model of one: six barrels, a motor and a drum of cartridges at the right, what feeds them in at the left, and both grips on top.
  minigun: {
    body: around([
      // What the barrels turn in: a wide ring in front, the housing behind it, and its end.
      tube(0.053, 0.053, 0.032, SOOT, { p: [0, 0, -0.323], r: X90, seg: 12 }), tube(0.046, 0.048, 0.15, BLACK, { p: [0, 0, -0.232], r: X90, seg: 12 }), tube(0.049, 0.049, 0.1, FRAME, { p: [0, 0, -0.11], r: X90, seg: 12 }),
      tube(0.03, 0.044, 0.02, SOOT, { p: [0, 0, -0.05], r: X90, seg: 12 }), tube(0.011, 0.011, 0.07, GREY, { p: [0, 0, -0.008], r: X90, seg: 8 }),
      ...[-0.072, -0.148].flatMap((z) => [tube(0.0515, 0.0515, 0.008, SOOT, { p: [0, 0, z], r: X90, seg: 12 })]),
      // Plate on top, wide in front, with a handle to carry it by, and a longer knob at the left for the hand that holds it while firing: on the handle the arm would hide the barrels.
      slab([[-0.342, 0.056], [-0.342, 0.08], [-0.33, 0.088], [-0.066, 0.088], [-0.052, 0.074], [-0.052, 0.046], [-0.068, 0.046], [-0.076, 0.066], [-0.3, 0.07], [-0.312, 0.056]], 0.038, GUNMETAL, { bevel: 0.003 }),
      box(0.17, 0.026, 0.034, GUNMETAL, { p: [0, 0.07, -0.327], tx: 0.86 }), tube(0.013, 0.013, 0.085, PLASTIC, { p: [-0.125, 0.066, -0.327], r: Z90, seg: 8 }), tube(0.017, 0.017, 0.01, SOOT, { p: [-0.168, 0.066, -0.327], r: Z90, seg: 8 }), ...[-1, 1].flatMap((side) => [tube(0.014, 0.014, 0.012, SOOT, { p: [side * 0.088, 0.066, -0.327], r: Z90, seg: 8 }), box(0.013, 0.05, 0.016, BLACK, { p: [side * 0.05, 0.104, -0.343] }), box(0.013, 0.024, 0.016, BLACK, { p: [side * 0.0435, 0.1345, -0.343], r: [0, 0, side * 0.62] })]),
      box(0.078, 0.014, 0.018, PLASTIC, { p: [0, 0.142, -0.343] }),
      // Arm at the back, and the grip for the right hand with its trigger, bent forward at the top.
      box(0.026, 0.02, 0.12, GUNMETAL, { p: [0, 0.028, 0.006] }), box(0.034, 0.008, 0.11, BLACK, { p: [0, 0.041, 0.03] }),
      slab([[0.076, 0.039], [0.072, 0.078], [0.058, 0.116], [0.041, 0.143], [0.037, 0.159], [0.022, 0.169], [0.003, 0.171], [-0.01, 0.163], [-0.02, 0.143], [-0.008, 0.135], [0.01, 0.122], [0.02, 0.1], [0.03, 0.07], [0.036, 0.039]], 0.026, PLASTIC, { bevel: 0.005 }),
      ...[0.062, 0.08, 0.098].map((y, i) => box(0.02, 0.006, 0.01, SOOT, { p: [0, y, 0.0305 - i * 0.0055], r: [0.3, 0, 0] })), slab([[0.014, 0.128], [-0.002, 0.13], [-0.006, 0.117], [0.002, 0.106], [0.006, 0.108], [0.004, 0.117]], 0.01, BARE),
      // Motor at the right, and the box with its switch and lamp behind it.
      tube(0.037, 0.037, 0.15, FRAME, { p: [0.071, 0.044, -0.125], r: X90, seg: 10 }), tube(0.031, 0.037, 0.014, SOOT, { p: [0.071, 0.044, -0.043], r: X90, seg: 10 }), tube(0.022, 0.022, 0.05, SOOT, { p: [0.071, 0.044, -0.224], r: X90, seg: 8 }),
      box(0.03, 0.03, 0.11, GUNMETAL, { p: [0.042, 0.022, -0.13] }), box(0.044, 0.036, 0.07, GUNMETAL, { p: [0.05, 0.008, 0.012] }), box(0.03, 0.016, 0.05, GUNMETAL, { p: [0.024, 0.008, 0.01] }),
      box(0.012, 0.022, 0.01, RED, { p: [0.046, 0.008, 0.05] }), box(0.006, 0.006, 0.004, LAMP, { p: [0.063, 0.014, 0.048] }),
      ...bent([[0.071, 0.044, -0.036, 0.006], [0.082, 0.03, -0.01, 0.005], [0.078, 0.01, 0.006, 0.005]], PLASTIC, { seg: 5 }),
      // At the left, what takes the cartridges off their belt, and the chute they fall out of when empty.
      tube(0.053, 0.053, 0.088, FEEDER, { p: [-0.072, -0.05, -0.244], r: X90, seg: 11 }), tube(0.043, 0.043, 0.092, FEEDER, { p: [-0.066, -0.044, -0.154], r: X90, seg: 11 }), tube(0.045, 0.045, 0.01, FEEDER_DARK, { p: [-0.066, -0.044, -0.109], r: X90, seg: 11 }),
      tube(0.02, 0.022, 0.014, SOOT, { p: [-0.066, -0.044, -0.098], r: X90, seg: 8 }), box(0.05, 0.05, 0.1, FEEDER_DARK, { p: [-0.045, -0.02, -0.21] }),
      pipe(0.029, 0.024, 0.07, FEEDER, { p: [-0.07, -0.104, -0.278], r: [-0.62, 0, 0], seg: 8 }), box(0.06, 0.03, 0.08, FEEDER_DARK, { p: [-0.05, -0.082, -0.152] }), box(0.012, 0.012, 0.085, SOOT, { p: [-0.118, -0.03, -0.244], r: [0, 0, 0.4] }),
    ]),
    spinner: [
      // Each barrel is thicker at the back. Rings hold them together, and the last one is slotted to hide the fire.
      ...SIX.flatMap((a) => { const x = Math.sin(a) * 0.0305, y = Math.cos(a) * 0.0305; return [tube(0.0094, 0.0094, 0.36, LIGHT, { p: [x, y, -0.77], r: X90, seg: 5 }), tube(0.0125, 0.0096, 0.27, GREY, { p: [x, y, -0.462], r: X90, seg: 5 })]; }),
      tube(0.0445, 0.0445, 0.024, GUNMETAL, { p: [0, 0, -0.577], r: X90, seg: 12 }), ...[-0.814, -0.856].map((z) => tube(0.0425, 0.0425, 0.005, GUNMETAL, { p: [0, 0, z], r: X90, seg: 12 })),
      tube(0.041, 0.041, 0.012, GUNMETAL, { p: [0, 0, -0.895], r: X90, seg: 12 }), pipe(0.0445, 0.037, 0.09, STEEL, { p: [0, 0, -0.941], r: X90, seg: 12 }),
      ...SIX.map((a) => box(0.011, 0.004, 0.056, PIT, { p: [Math.sin(a) * 0.0425, Math.cos(a) * 0.0425, -0.938], r: [0, 0, -a] })),
    ],
    axis: AXIS,
    slide: around([tube(0.008, 0.007, 0.032, PLASTIC, { p: [-0.139, -0.03, -0.268], r: Z90, seg: 8 }), box(0.012, 0.012, 0.034, WORN, { p: [-0.123, -0.03, -0.262] })]),
    mag: around([
      // The drum with its lid, a handle to carry it by, and the neck that the belt comes out of.
      tube(0.048, 0.048, 0.125, DRUM, { p: [0.046, -0.092, -0.147], r: X90, seg: 11 }), ...[-0.205, -0.09].map((z) => tube(0.05, 0.05, 0.008, '#4a5437', { p: [0.046, -0.092, z], r: X90, seg: 11 })), tube(0.036, 0.041, 0.016, SOOT, { p: [0.046, -0.092, -0.077], r: X90, seg: 10 }),
      box(0.05, 0.034, 0.07, DRUM, { p: [0.008, -0.084, -0.15] }), box(0.01, 0.01, 0.05, PLASTIC, { p: [0.046, -0.147, -0.147] }),
    ]),
    rounds: around([[-0.02, -0.09], [-0.032, -0.1], [-0.046, -0.105], [-0.06, -0.106], [-0.073, -0.101]].flatMap(([x, y]) => linked(x, y))),
    muzzle: [0, AXIS + 0.0305, -1], support: [-0.13, AXIS + 0.07, -0.327], eject: [-0.07, AXIS - 0.14, -0.3],
  },
}));
const geo: Partial<Record<GunKind, Record<Shape, THREE.BufferGeometry>>> = {}, spinners: Partial<Record<GunKind, THREE.BufferGeometry>> = {};
const starGeo = new THREE.OctahedronGeometry(0.07, 0), starMat = new THREE.MeshBasicMaterial();
/** The fire at the muzzle: brighter than white where the picture has bloom. */
export const setStar = (plain: boolean) => { if (plain) starMat.color.set('#ffdf9a'); else starMat.color.set('#ffc878').multiplyScalar(9); };
setStar(false);

const material = surfaceMaterial({ detail: 2.6, wear: 0.8, held: true });
export function makeGun(kind: GunKind) {
  const p = PARTS[kind], shape = (geo[kind] ??= { body: merge(p.body), slide: merge(p.slide), mag: merge(p.mag), rounds: merge(p.rounds) });
  const g = new THREE.Group() as Gun;
  const [body, slide, mag, rounds] = [shape.body, shape.slide, shape.mag, shape.rounds].map((s) => new THREE.Mesh(s, material));
  body.castShadow = slide.castShadow = mag.castShadow = true;
  mag.add(rounds);
  mag.visible = kind !== 'shotgun'; // a shell only shows on its way into the gun
  const muzzle = new THREE.Object3D();
  muzzle.position.set(...p.muzzle);
  const star = new THREE.Mesh(starGeo, starMat);
  star.scale.set(1, 1, 2.2);
  star.visible = false;
  muzzle.add(star);
  g.add(body, slide, mag, muzzle);
  g.userData = { slide, mag, rounds, muzzle, support: p.support, star };
  const { userData } = g, spot = (at: Triple) => { const o = new THREE.Object3D(); o.position.set(...at); g.add(o); return o; };
  if (p.second) userData.second = spot(p.second);
  if (p.eject) userData.eject = spot(p.eject);
  if (p.spinner) {
    const spinner = (userData.spinner = new THREE.Mesh(spinners[kind] ??= merge(p.spinner), material));
    spinner.position.y = p.axis ?? 0;
    spinner.castShadow = true;
    g.add(spinner);
  }
  return g;
}

/** All of a gun in one piece around its middle, for one on the ground. */
export const gunShape = (kind: GunKind) => { const { body, slide, mag, spinner = [], axis = 0 } = PARTS[kind]; return merge([...body, ...slide, ...mag, ...spinner.map((g) => g.clone().translate(0, axis, 0))]).center(); };

let armGeo: THREE.BufferGeometry | undefined;
/** Gloved forearm for the first-person view; the hand is at the origin, elbow towards +Z. */
export function makeArm() {
  armGeo ??= madeOf('cloth', { rubber: ['#26292e', '#17191c'] }, () => merge([
    box(0.075, 0.08, 0.1, '#26292e', { p: [0, 0, 0.0] }), box(0.082, 0.085, 0.05, '#17191c', { p: [0, 0, 0.07] }),
    box(0.1, 0.1, 0.62, '#b5452f', { p: [0, -0.005, 0.39] }),
  ]));
  return new THREE.Mesh(armGeo, material);
}


/** Every gun at once in a character's hands, to be shown one at a time. */
export function makeGunSet(mount: THREE.Object3D) {
  const set = {} as GunSet;
  for (const k of GUNS) { set[k] = makeGun(k); mount.add(set[k]); }
  set.shotgun.position.set(0, -0.08, -0.07); // held by its stock, where the others have a grip below
  return set;
}
