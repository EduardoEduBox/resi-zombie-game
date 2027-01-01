# Map

The whole map is built in code, from photos of a real condo. There is no model to download. The heights of the ground, and where
the blocks, the trees and the cars stand, were measured on a scan that the game used to load. What the photos do not
show was left out rather than guessed.

- `src/sim/land.ts`: the land, for the rules. `src/land.ts` draws it from the same numbers.
- `src/sim/upper.ts`: what stands on the hill with the blocks A, B and C, drawn by `src/upper.ts`, see below.
- `src/sim/entrance.ts` and `src/sim/court.ts`: the entrance and the sports court, see below.
- `src/sim/building.ts`: the blocks of flats, see [BUILDING.md](BUILDING.md).
- `src/sim/collision.ts` puts together the triangles of all of these, for rays and lines of sight. The browser and the server
  get the same ones. `src/sim/nav.ts` works out a grid of half-metre cells from them, with ground height, walls and walking costs.
- `src/world.ts` puts what is seen into the scene, `server/map.ts` makes the map for the server.

Collision, paths, spawn points and the minimap all come from the triangles, so whatever is added to `landTriangles` or `upperTriangles` counts at once.
The minimap follows the player's horizontal camera field of view, clipping the map and its markers to a forward-facing sector. Of
the zombies and supplies in it, it only shows those in line of sight of the camera; teammates always show.

## The land

It uses the axes of the entrance (`GATE`): `u` to the east, `v` to the south.

- `BORDER` is how far one gets. An invisible wall stands on it, over which nobody gets, not even off a roof. Behind it are walls,
  houses (`LAND_HOMES`) and woods, and mist hides where the ground ends.
- `landAt` is the height of the ground: the car park, the terrace east of it (`TERRACE`) with its wall of stones (`RETAINING`), `RAMPS`
  and `STAIRS`, and the `HILL` behind the terrace, a table of heights from the scan.
- `LOWER` is the border without the hill. The plants below are drawn by lot inside of it, so that they stay where they are whatever happens up there.
- `CARS`, `PLANTS`, `SHADES` (the large trees), `LAND_POLES` with their `CABLES` and `BENCHES` are lists. Plants stay out of the way of the
  `PATHS` between the doors.
- Trees are a few round clumps of leaves, with a simpler shape for far away.
- `test/entrance.test.ts` walks to every building, and looks for holes in the ground and in the border.

## The upper part

The hill east of the terrace, with the blocks A, B and C, about 6 m higher. The ground goes on rising to the corner in the south.

- Two ways lead up from the terrace: the stairs of stone (`FLIGHTS`), without a rail, and the `RAMP`, a road of concrete at the northern wall.
- `TOWER_TANK` is the old water tower. One can walk below it. `SHEDS` are garages; the one in the bank can be climbed by the horde as well (`bank`),
  and nobody gets onto the others.
- `OLD_GATE` is the old gate of the condo in the south-west, at the end of `OLD_ROAD`. It stays locked, as in reality, and is as solid as the wall.
- The wall of the condo is in `LAND_BARS`, in `src/sim/land.ts`, like all that closes the map.
- `UPPER_TREES`, `UPPER_PLANTS` and `TUFTS` (tall grass) are drawn by lot, each with a seed of its own, and keep off roads, stairs and doors.
- `UPPER_LAMPS` and `UPPER_BARRELS` are its lights. `src/props.ts` puts them after all others, whose places do not change.
- The blocks stand up to 1.5 m from their real places, as those of the game are wider than the real ones and would otherwise touch.
- Players keep their feet on the ground downhill (`#keepFeet` in `src/player.ts`): on a slope this long, hopping down would count as a fall.
- `test/upper.test.ts` walks up both ways and back, and looks for gaps in the wall and the gate.

## The entrance

South-west of the car park, around x -61, z 66.

- `src/sim/entrance.ts` holds every measure: the ground, walls, trunks, and all that is solid. `HOMES` are the houses on the street
  outside, with a letter for every door and window.
- The street is closed at both ends, as the map ends there. The gate is the only way to it.
- `src/entrance.ts` draws it from the same numbers, with the name on the wall as a texture made in the browser.
- `LAMPS` are its lit street lamps. `src/props.ts` puts them before all others.

## The sports court

Between the car park and the buildings west of it, around x -28, z -14. It belongs to the entrance: same axes, same ground.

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
- The roofs of the blocks can be reached: by the stairs in the hall, and by zombies straight up the walls
  (`nav.wallAt`). Other rooftops and cars are out of their reach. Players who stay there lose health after 5 seconds, so that
  they are not a refuge.
- A fall of more than `FALL.free` hurts (`src/sim/fall.ts`): by the page alone, by the server in a room. While it rains, lightning strikes
  whoever stays on a roof, after a warning (`src/sim/storm.ts`).
- Place things with `nav.nearestOpen` and `nav.heightAt`, so that they do not end up in a wall or on a roof. Pass the
  height of whoever they belong to: in the building it tells the storey.

## What makes it quick

Weak computers draw this map without a graphics card of their own, so the time for a frame decides what may be in it.

- **Few and lean shapes.** Everything that stands still is merged into blocks of 22 to 60 m. `lean` in `src/lowpoly.ts` packs their
  numbers into bytes, and sorts the triangles by size: `see` then draws only as many as are worth it from this far away
  (`detail`). So a rail or a window bar costs nothing across the car park.
- **`Cuts`** take parts out of a merged shape, such as the closed doors and windows of a building that one gets close to.
- **Never add or remove a light**, and never make a material during the game: every shader is built again, which stops the game
  for a moment. Lights that are off cost next to nothing (`src/lighting.ts`). `src/effects.ts` keeps one hidden shape of each of its
  materials in the scene for the same reason, and `Picture.prepare` draws everything once while the game loads.
- **`look.lean`**: low graphics have a shader of their own in `src/surfaces.ts` that works out much less. `look.plain` is that of very low
  graphics, without any texture.
- **Textures** are drawn by the graphics card while the game loads (`src/bake.ts`). The highest graphics have finer ones (`RICH`), which take
  memory but no time.

Measure on the weakest graphics card at hand, with 50 zombies in view, and step the game by hand: see "Checking changes" in `CLAUDE.md`.

## Tools

"Explorar o mapa" in the menu is for everyone: the map without zombies, waves and weapons (`exploring` in `src/main.ts`). A button turns
the night into day.

`npm run sandbox` starts single player without the menu and without waves. Its buttons in the pause menu, and their keys, are in
[README.md](../README.md#the-sandbox): the weather and the time of day, any zombie, freezing them all, and a spectator who flies through
everything. It only exists during development: `src/main.ts` asks for `src/sandbox.ts` only there, so no build has it, and rooms on the
server are not affected. To add a button, add a `Tool` to its `rows`.

- `roaming` in `src/main.ts` is both of these: no waves, no story, and nothing that keeps anyone from any place. Roofs, falls and the
  flashlight cost nothing there.
- A spectator (`Player.haunt`) is not `alive` for the rules, like someone in a room who is out of the fight. So everything that asks for that leaves
  them alone, and the horde goes to where they left off. `Player.focus` is what the picture is about, wherever that is.

`ferramentas/medir.ts` and `perfil.ts` print the heights of the map as text. Run them with
`node ferramentas/<name>.ts` from the project folder.
