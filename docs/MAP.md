# Map

The whole map is `condo.glb`: a scan of a real condo in which the car park and the sports court were
rebuilt in low poly. **Nothing about the place is written into the game code**, except for two parts that are
built in code: the blocks of flats, which can be entered (see [BUILDING.md](BUILDING.md)), and the entrance (see below). Collision, paths, spawn points and the minimap are computed from its
triangles at load time, so another export works as long as it keeps position and scale. The minimap follows the
player's horizontal camera field of view, clipping the map and its markers to a forward-facing sector. Of the zombies and
supplies in it, it only shows those in line of sight of the camera; teammates always show.

- `src/sim/collision.ts`: scale and origin (`MAP_SCALE`, `MAP_OFFSET`), rays and lines of sight.
- `src/sim/nav.ts`: a grid of half-metre cells with ground height, walls and walking costs.
- `src/world.ts` loads it for the browser, `server/map.ts` for the server, which reads only the triangles.

## What a new export needs

The server's reader is small on purpose and stops with an error when it meets something else:

- Binary `.glb`, not compressed (no Draco or meshopt), with indexed triangles.
- No rotated or nested nodes: apply transforms before exporting.
- Every material has a texture, since the browser draws the map from its textures only.

`npm test` loads the real map, so it catches the first two.

## The entrance

South-west of the car park, around x -61, z 66. It was rebuilt from photos, as the scan had only molten trees there.

- `GATE` in `src/sim/building.ts` says which ground is cut out of the scan, just like the lots of the buildings. `LITTER` lists
  bits of the scan that would be left hanging in the air.
- `src/sim/entrance.ts` holds every measure: the ground, which joins the scan and the lots of the buildings, walls, trunks, and
  all that is solid. `HOMES` are the houses on the street outside, with a letter for every door and window.
- The street is closed at both ends, as the map ends there. The gate is the only way to it.
- `src/entrance.ts` draws it from the same numbers, with the name on the wall as a texture made in the browser.
- `LAMPS` are its lit street lamps. `src/props.ts` puts them before all others.

## The sports court

Between the car park and the buildings west of it, around x -28, z -14. It belongs to the entrance: same axes, same ground.

- `YARD` in `src/sim/building.ts` is what is cut out of the scan for it: the old court, which floated, its frame and the hoops.
- `src/sim/court.ts` holds the measures: `COURT`, the pieces of `WALLS` with gaps between them, `GOALS`, and the trees, poles and
  motorbikes along the road. `src/court.ts` draws them, with the painted floor as a texture made in the browser.
- `FENCES` tells the paths where the wall is, which is too thin for the cells. `nav.ledges` are the places where the horde gets over it
  (state `vault`, each type with a motion of its own in `src/sim/pose.ts`), if that is shorter than through a gap. The Bull and Diógenes take the gaps.
- The nets are not solid. Only the ball bounces off them, and off the bar of a goal, in `src/sim/ball.ts`.
- `Ball` runs in the host like grenades do. `BALL` has its numbers. It lies still, and costs next to nothing, until something touches it.

## Walking

- `nav.playable(cell)`: can be reached on foot from the car park, where players start. Zombies spawn and walk
  only there.
- `nav.updateField(targets)` measures the way from every cell to the nearest player. Zombies follow it with
  `nav.steer`, so one update serves the whole horde. Each room has its own, through `world.fork()`.
- `world.wide` is the same grid for the Bull (`nav.roomy`): no way into the buildings, and narrow places cost extra. They
  are not closed, because that cuts the map apart: east of the wall there would be a refuge.
- Zombies climb ledges and cars up to `CLIMB` and fall up to `DROP`.
- The roofs of the blocks can be reached: by the stairs in the hall, by the steel stairs outside, and by zombies straight up the walls
  (`nav.wallAt`). Other rooftops, cars and the woods are out of their reach. Players who stay there lose health after 5 seconds, so that
  they are not a refuge.
- A fall of more than `FALL.free` hurts (`src/sim/fall.ts`): by the page alone, by the server in a room. While it rains, lightning strikes
  whoever stays on a roof, after a warning (`src/sim/storm.ts`).
- Place things with `nav.nearestOpen` and `nav.heightAt`, so that they do not end up in a wall or on a roof. Pass the
  height of whoever they belong to: in the building it tells the storey.

## Tools

`npm run bull` is like `npm run map` with a Bull in front of you (`bullOnly` in `src/main.ts`).
`npm run guns` is for trying weapons, see [WEAPONS.md](WEAPONS.md).

`npm run map` starts the game without zombies: single player has no waves, and rooftops and the woods cost no
health. It is night and there is no fog, so that the lamps and the map can be seen, and it rains from the start.
Buttons in the corner turn the rain and the fog on or off, and the night into day. Rooms on the server are not affected. It only exists
during development (`mapOnly` in `src/main.ts`).

`ferramentas/` has the scripts that rebuilt the map (`cenario.ts`, which needs the original file named in its
first lines) and that measure it (`medir.ts`, `perfil.ts`, `saidas.ts`). Run them with
`node ferramentas/<name>.ts` from the project folder.
