# The buildings one can enter

All 22 blocks of flats of the condo are the same low-poly building, with a hall and stairs on all four storeys,
modelled on a real one. They stand where a scan of the condo had the blocks. This file is a handover: what was built, why it
is the way it is, and what is still open.

| Phase | What | State |
| --- | --- | --- |
| 1 | Outside, ground floor, first floor, placed on the map | done |
| 2 | Second and third floor, all stairs | done |
| 3 | The same building in place of every block of the scan | done |
| 4 | A way onto the roof, a way down the walls outside, and walls that zombies climb | done |
| 5 | Two flats to enter on every storey of every building, with doors, windows and furniture that differ | done |
| 6 | Finishing: see [What is left](#what-is-left) | open |

## The blocks of the condo

`BLOCKS` in `src/sim/building.ts` lists them, first those east of the car park, then those west of it, each from north to
south. There are 2 single buildings, 4 pairs and 4 rows of three.

- Every building has the letter of the real condo, D to Z, from a picture from the air that the owner labelled: `names` in `BLOCKS`, and `name` in `SITES`.
  Players read it only in texts: the owner did not want signs on the buildings.
- In a row every building stands exactly behind the one before (`BEHIND`) and half a building to its side (`BESIDE`). The
  owner joined them by eye in two models, and the roofs of the scan gave the same numbers.
- `side` is 1 where the next one stands out to the right, as in those models, and -1 where the scan has it mirrored: the
  two northern rows west of the car park.
- All fronts look at the car park. The scan is too blurred to tell the front from the back, but the owner confirmed it.
- All buildings of a row stand on one level, which is `y`. The ground below them differs by about half a metre.

## Where things are

| File | What |
| --- | --- |
| `src/sim/building.ts` | Every measure, what is solid and where one can walk. No drawing |
| `src/sim/flats.ts` | The flats: which can be entered, rooms, furniture, windows, and what can be searched |
| `src/sim/doors.ts` | Their front doors: E opens and shuts them, zombies beat them down (`DOORS`) |
| `src/facade.ts` | Draws the outside, the balcony and the ground around it, and holds its colours |
| `src/weathering.ts` | The stains, cracks and peeling plaster of the outside: one texture, made while the game loads |
| `src/fittings.ts` | Awnings, air conditioners, window bars and pots on the outside, other ones on every building |
| `src/hall.ts` | Draws the halls from reusable pieces, and holds the light of all of them (`Halls`) |
| `src/flats.ts`, `src/doors.ts` | Draw the flats around the player, and the doors |
| `src/afar.ts` | The same flats and halls from further away, in few shapes, and what takes the place of what (`Behind`) |
| `src/belongings.ts` | What people left in the halls: plants, bicycles, gas bottles, shoes, pictures |
| `src/windows.ts` | The light in the windows as seen from outside |
| `src/sim/nav.ts` | The navigation grid, with cells of their own for each storey |
| `src/sim/collision.ts`, `src/world.ts` | Put the building into the map, for the rules and for the eye |
| `src/survivor.ts`, `src/player.ts` | `TALL`, and the lower jump indoors (`#spring`) |
| `test/building.test.ts`, `flats.test.ts`, `inside.test.ts` | Walk, jump, look for holes and send every zombie up and down, visit all buildings, and beat down doors |

Change a number in `PLAN` or above it, and walls, stairs, collision, paths and most objects follow.

## Rules from the owner

- **The outside is approved. Do not change it without asking.** Compared with the approved model only the wall at
  the end of the front slot differs, where the gate and the balcony are. Later the owner asked for a door in the tower
  on the roof, and for things on the walls to climb down on. The only way up is inside: steel stairs outside were taken away again.
- Inside the flats may be a little larger than in reality, or zombies make them feel cramped. The outside keeps its size: the walls are thinner instead.
- No two buildings, halls or flats may look alike, and nothing may be symmetrical.
- The photos and scans in `referencias/` are a model to build from. The game never loads them, and they are
  **not in the repository and must not be added**: it is public, and they are private. `.gitignore` has them.
  What matters about them is written down below.
- Low poly, flat colours, shapes built in code. Form and proportion come from the scans, colours from the photos. Only the
  outside has a texture: its colours and its wear follow a picture of the same model that the owner chose. It is not in
  the repository either.
- Two flats on every storey can be entered (`enterable`). The others are locked, with a grille in front of the door, and are kept for missions to come. The
  door of the store room never opens. The gate always stands open.
- One can look out of the windows of a flat, and into them. While it rains, the rain is seen out there and never inside (`DRY` in `src/rain.ts`).
- Nothing of the inside may come through the outside.
- At the end of each phase: run the game, take pictures, compare them with the photos, show them, and wait.

## Measures

In the game one unit is one metre. Taken with a tape in the real building:

| | Real | In the game |
| --- | --- | --- |
| Floor to ceiling, all storeys | 2.64 m | the same |
| Width of the hall, all storeys | 2.5 m | 15 % more (`WIDER`) |
| Length of the ground floor, gate to stairs | 6.06 m | the same |
| Length of the halls upstairs | about 2.7 m in the scan, "a little longer" | 3 m |
| Steps in each flight | 8 | the same |

**The steps** are 0.18 m high (`RISER`) and 0.27 m deep (`TREAD`), a little more than in reality. Working out where the
camera stood in three photos gives 0.17 by 0.26 m, and the scan agrees. The scale came from the ceiling, and as a check
the hall came out 2.46 m wide, where the tape says 2.5 m. 0.17 m looked small in the game, 0.25 m far too high. With 0.18
and 0.27 m a flight ends just below the top of the store room door, as in the photos, and the rule of Blondel for
comfortable stairs fits: twice the height and the depth make 63 cm. Two flights of eight steps lead from floor to floor.
So higher steps make thicker floors and a taller building, and the outside follows (`lift`).

From the scans: from floor to floor it is 2.72 to 2.76 m, a landing is 1.2 m deep, a door 0.86 by 2.1 m, the windows
of the hall 2.05 by 0.5 m with the sill at 1.66 m, the parapet on the third floor about 1 m high.

Why some numbers are not the real ones:

- **15 % wider:** a Bloater is 1.32 m wide and a real flight 1.16 m. It would walk through the walls.
- **Gate 1.6 m wide:** the real one is 2.55 m, but the slot in the approved outside is only 1.8 m.
- **The ground floor is longer** because it reaches further to the front. Its roof is a balcony under the window of
  the first floor, open to the slot. The owner called the balcony perfect.
- **Players are 1.73 m tall**, the average in Brazil, and jump about 0.75 m in the building instead of 1.5 m:
  nobody hits their head on the ceiling of a real hall. Outside the jump is unchanged, or cars could not be climbed.

## Layout

A building has its own axes: `u` across, to the right of someone who walks in; `y` up; `v` towards the front. Each entry
of `SITES` is one building: where it stands, how it is turned, and `toWorld` and `toLocal` to convert.

Someone who walks in has four doors, two on each side, and the stairs at the back. The way up begins on the
**right**, turns on the landing, and arrives on the **left** of the next storey. On the ground floor the store room
is under the stairs, on the left. From the third floor two longer flights lead on into the tower
on the roof, where a parapet closes the right side and follows the last flight down, in place of a wall.

The ways down outside are in `LEDGES`: air conditioners, slabs and awnings, drawn by lot for each building and drawn on the walls by
`src/fittings.ts` exactly where they are solid. From one to the next is less than a fall that hurts and more than a jump, and yellow
paint on the parapet shows where they begin. After `LEDGE.holds` seconds one falls off, as the horde cannot get there. Three water tanks (`TANKS`) and the tower
(`TOWER`) stand up there.

What the photos show, as seen by someone who walks in:

| Storey | Walls | Doors and objects |
| --- | --- | --- |
| Ground | Beige plaster, grey beside the first flight | Left: brown door with a strip of glass, white door, white meter box. Right: two white doors, two pictures, extinguisher. White store room door with a black notice board. Plants, green mats, red mat at the gate, stockings on the doors |
| First | White tiles with dark joints, ochre from the landing above on | Left: two dark red doors, black mat. Right: grey door with a dark frame, mustard door, teal mat. Window with bars and a pot of red flowers, small dark vent low on the wall |
| Second | Yellow plaster | White doors. Right: wreath and red tinsel, red mat, teal mat with a maroon edge. Extinguisher under an open window. **The doors on the left are a guess**, no photo shows them |
| Third | Yellow plaster, window wall in tiles that look like wood | White doors. Left: two wreaths, orange and striped mats. Right: a dark pouch on the front door, red mat. Two tilting panes, round lamp, broken hatch in the ceiling, blue towel on the parapet, bare plaster over the landing |

Flats are numbered by storey (`numberOf`): 001 to 004 on the ground floor, 101 to 104 on the first, up to 304.

All doors have a barred gate in front. Floors and steps are dark grey granite with light risers.

## How it works

- **Solid is not what is drawn.** Collision is made of a few flat shapes. Under the feet the steps are a slope.
- **Storeys in the navigation.** Outdoors a point has one ground. In a building every storey has cells of its own
  (0.25 m, in line with the walls), appended to the same arrays, building after building. `joints` connect them at the top of each staircase
  and at the gate.
  - **Pass the height.** `index`, `heightAt`, `canStand`, `steer`, `nearestOpen` and `pathDistance` take a `y` that
    tells which storey is meant. Without it they mean the lowest one, which is wrong for anything that may be upstairs.
  - `floorBelow(point)` is for something in the air or on a wall, such as a hit.
  - `canWalk` is `canStand` without stepping over an edge.
- **The roofs** are houses of their own in `HOUSES`, with `part` set. `nav.onTop` tells them from the inside.
  Hall and roof overlap by one cell at the door of the tower, or there was a gap between them. The roof has no cells
  under the tower: they hid the last steps from zombies that came down.
- **Walls to climb** (`CLIMBS`) connect a cell on the ground with one on the roof, at a high cost, so that stairs are taken when they
  are near. They are left out of the field (`nav.roofs`) while nobody is up there. The Bull has none.
- **Light:** one point light for the lamps of all buildings. It moves to the lamp nearest to the player, as every light
  costs time in every pixel of the game.
- **The outside is paint and wear.** A face has its colour, as everywhere, and `FINISH` in `src/facade.ts` says what a
  colour is made of. The texture only says how much lighter or darker that paint has become, in one band for each finish
  that runs from the foot of the wall to its top. So a colour can change without touching the texture. All buildings share
  both, and each begins somewhere else on the texture, or all would have the same stains.
- The colours are not those of the picture: the light of the game makes dark ones darker and red ones redder. They were
  chosen so that a sunny afternoon in the game shows what the picture shows. Compare pictures, not numbers.
- **What is drawn when.** From far away one sees simple rooms through the windows and the gate: `insideAfar` in `src/afar.ts` makes them for each building while
  the game loads, in one shape. Closer than `Halls.sight`, and only from where one can see in, the hall is cut out of that (`Cuts`) and drawn in full. Flats are
  made in full one at a time, when the player gets closer than `reach`, and forgotten later. Both distances depend on the graphics.
  Windows of the flats that stay locked are dark glass or curtains.
- **The simple rooms have to match.** They take walls, colours and places from the same code as the full ones (`tasteOf`, `placeOf`, `lookOfHall`), or one would see
  them change. New furniture needs its blocks in `blocksFor`. The sun is kept out of them in the shader (`sunless`), as its shadows do not reach that far.
  Low and very low graphics have no shadows, so there the sun shines into all rooms, simple or full.
- **Doors.** `Collision.doors` says how each one is, for walking, shots and looks alike. A shut one costs a zombie `BEATEN` on its way, so it goes around if that is
  shorter, and beats the door down if somebody is behind it. In a room the server sends the doors that are not shut.
- **Everything about a flat follows from its number:** `planOf` gives the rooms and the furniture, always the same ones, so that nothing has to be sent.
- Zombies are born only outside. Being in the building or on its roof is not a refuge, so it costs no health.
- `PROTOCOL` went up once for this branch, as old pages would not have the building.

## Mistakes already made

- **The two grids have to overlap at the entrance.** With a gap of a few centimetres some zombies stood still there.
- Outdoor cells are not in line with the building. Close to its walls `atHouse` decides for the exact point, not for
  the cell, and `steer` looks for the best cell next to a zombie. Otherwise they get stuck at the corners.
- Harpies had no room to dive in the hall and never hit anyone. Indoors they dive from close up.
- Leapers could jump through a ceiling: `bump` stops them.
- Bloaters and Brutes struck people through walls and floors. In the building zombies attack only whom they see.
- Loot could land behind a wall or in the street.
- In tests that move a player by hand, `player.eye` has to move as well, or nobody sees them.
- Walls in several pieces need to overlap a little, or dots of light show along the seams.

## Looking at it

`npm run sandbox` starts without zombies, and N flies through the walls. In the console of the browser:

    __game.player.reset(22.4, -72.1)              // in front of the gate
    __game.player.pos.set(30.3, 5.2, -73.4)       // first floor
    __game.player.pos.set(30.3, 8.1, -73.4)       // second floor
    __game.player.pos.set(30.3, 11.0, -73.4)      // third floor

Numbers are better checked in a simulation than by playing: make a `Room`, put a player on a storey, spawn zombies
and call `room.tick()`, as the test does. When paths change, try hundreds of random starting points. Both times
zombies got stuck, a handful of fixed ones had not shown it.

## What is left

- **Kitchen and bathroom windows** on both sides of the slot. The real building has them. A first try from the photos
  was taken out because it did not look right. The owner will measure them first.
- **A real multiplayer game** in the buildings, with several players on different storeys.
- The foot of a Brute may show in the ceiling of the storey below.
