# Weapons and supplies

Everything that affects the rules is in `src/sim/weapons.ts`: `WEAPONS` (the guns: damage, magazine, fire rate,
spread and so on, with units in `WeaponDef`), `KNIFE`, `ORDER` and `SUPPLIES`. `src/weapons.ts` is the browser side:
input, reloading, and the weapon on screen. `src/reload.ts` moves the parts of a gun and the hands, `src/knife.ts`
has the looks and the motion of the knife.

The weapons are `knife`, `pistol`, `shotgun`, `smg`, `sniper`, `rifle` and `minigun` (`ORDER`). A `GunKind` is one that
takes ammo (`GUNS`), a `WeaponKind` also the knife. A game starts with the knife and the guns in `START`, which is the
pistol, and that is in hand (`FIRST`). The others have to be found, see below. `mag` is what a magazine holds; `loaded` and
`reserve` are what a gun comes with, at the start or when it is found. A `mag` of 0 could never be reloaded.

## Changing weapon

The weapons are at the bottom of the screen (`#slots`), always there: one slot for each weapon in `ORDER`, and its number key,
1 to 7: knife, pistol, shotgun, SMG, sniper, rifle and minigun. Every slot shows the rounds left for its gun, and a padlock over the ones
not found yet. The one in hand is lit. A touch screen has the same bar, with buttons instead of keys.

- A slot whose gun is not found yet is faded. Its number key only says that the player has no such gun.
- The wheel takes the next gun that is found at once (`cycle`), as on a touch screen.
- A number key only marks its weapon (`reach`, `picked`). The next left click takes it (`confirm`), is not a shot, and removes
  the frame. Without a click the frame goes away after `BROWSE` seconds. Until then the weapon in hand works as before, apart from that click.
- A touch button takes its weapon at once (`select`).
- Grenades are not among them: they have their own key, and a picture with their number right of health and armor (`#grenades`).
  A touch screen shows both on the button instead.

## Shooting

1. `Weapons.fire` aims along the crosshair, then shoots from the character's eye towards that point, so
   first and third person hit the same things.
2. `castShot` traces every pellet. The spread comes from a seed, so browser and server get the same pellets.
3. `fireShot` also deals the damage. It runs in the browser in single player and in `Room.shoot` on the server.

- Headshots multiply damage by the zombie's `headMult` and give 1.5 times the score.
- Only weapons with several pellets lose damage over distance.
- Moving, jumping and holding the trigger widen the spread. Aiming narrows it.
- Not every gun aims: `secondary` in `WEAPONS` says what the right button does, and `x` what X does, see [the right button and X](#the-right-button-and-x).
- Each gun waits for its own `rate`, also while another one is in hand (`Weapons.waits`, `ServerPlayer.readyAt`), so changing weapon
  neither shortens a slow shot nor holds up the next gun for longer than `CHANGE`.
- A weapon with `scope` is only accurate through its sight, which shows first person and zooms in (`Weapons.scoped`).
  Because of that the server accepts a shot without any spread from it.
- Nobody aims with such a weapon while drawing, reloading or working the bolt (`Weapons.aiming`). Whoever holds the
  button aims again afterwards.
- `telescope` in `src/guns.ts` is the sight itself, part of the gun in every view and on the ground. How high it sits is
  also in `SIGHT` in `src/weapons.ts`.
- Online, the shooter sees tracers and blood at once, but damage and kills count only when the server says so.
- Guns cannot fire while rolling, in either mode.

## The knife

`KNIFE` has its two blows: `slash` with the left button, quick and weak, and `stab` with the right one, slow and
strong. The right button does not aim meanwhile (`Weapons.aiming`). Holding a button goes on.

- A blow lands `lands` seconds after the click, where the player looks by then. Changing weapon before that calls it
  off, but the next one still has to wait for `rate`.
- `castCut` traces a few rays from the middle out to `arc` on both sides, as far as `reach`, and the first zombie takes
  it all. Only a head right under the crosshair counts as a headshot. Walls stop a blow.
- `landCut` also deals the damage, in the browser in single player and in `Room.cut` on the server.
- Online the page reports a blow when it lands (`cut`). `ServerPlayer.takeCut` works out when it began and keeps the pace.
- The knife takes no ammo and drops none, and does not count towards accuracy.
- `energy` is what a blow takes from the energy for sprinting (`Player.stamina`). A stab costs more than comes back
  until the next one, so nobody can go on stabbing at full pace or run away right after. Without enough of it there is no stab.
  Energy is the browser's business, like reloading: the server only keeps the pace.
- The motions in `src/knife.ts` go from 0 to 1 until the blow lands and on to 2 afterwards, so they follow `KNIFE`.
  `flow` moves through their keys without stopping at each, other than `around` for reloads. A slash goes from left to right.

## The right button and X

`secondary` in `WEAPONS` is what the right button does with a gun, and `x` what the X key does. **Changing either is that one word**,
and only a gun with `'aim'` aims; `SIGHT` in `src/weapons.ts` still says where each gun is held while aiming.

| Field | Gun | What it does |
| --- | --- | --- |
| `secondary: 'aim'` | pistol, SMG, rifle, sniper | aims along the sights |
| `secondary: 'double'` | shotgun | fires two shells at once (`DOUBLE`) |
| `secondary: 'spin'` | minigun | turns [the barrels](#the-minigun) without firing |
| `x: 'burst'` | pistol | turns bursts on or off (`SALVO`). While they are on, one left click fires several rounds |
| `x: 'launcher'` | SMG | pulls [the second trigger](#the-second-trigger) |

`'burst'`, `'double'` and `'spin'` are a `FireMode`. They fire the rounds the gun has anyway, so they need no drops. The right button is
`input.second` and X is `input.xKey`; a touch screen has a button for each.

- A burst is no faster than single shots in the long run: the pause after it is as long as its rounds would have taken one by one.
  Reloading, changing weapon, throwing a grenade and rolling end it. With fewer rounds in the magazine it fires those.
- The mode stays when the gun is put away, and is gone after a new game. The HUD shows it right of the ammo, and the X button of
  a touch screen has a ring around it.
- Two shells are one shot with twice the pellets, each as strong as ever. `costOf` says what a shot takes. With one shell in the gun it is a normal shot.
- Online, bursts are single `shot`s, and `takeShot` lets the pistol run `BURST` seconds further ahead of its pace. Two shells are one `shot`
  with `two`, which the server only takes from a gun with `'double'` that has both.

## The minigun

A gun with `spins` in `WEAPONS` only fires once its barrels turn at full speed. `SPIN` has the times, and `wind` is the one rule for
how fast they turn (`Weapons.spin`, from 0 to 1), for the player, the server and the guns of teammates.

- Either button turns them. The left one fires as soon as they are fast enough, the right one only keeps them ready, so that the left
  one then fires at once. On a touch screen the aim button turns that on and off.
- Whoever lets go loses it again over `SPIN.down`, and does not begin anew when pressing once more before that. Reloading, rolling, throwing a
  grenade and being caught let go as well; putting the gun away stops them at once.
- The spread closes with the speed, down to `SPIN.steady`, and the view comes a little closer (`BRACE` in `src/weapons.ts`). It is not
  aiming (`Weapons.aiming`), so the crosshair stays.
- `pace` in `WEAPONS` is what is left of the speed of whoever has the gun in hand, and `SPIN.pace` slows them further while the barrels turn
  (`Weapons.stride`). Any gun can have a `pace`.
- It is as strong as the rifle because both read `FULL_SIZE`.
- It hardly ever turns up: `RARE` has its share of all the guns that do, from zombies and on the map, also when it is the only one still missing.
- It comes with all it can hold, so ammo for it is only of use after some shots.
- In `src/guns.ts` the barrels are a part of their own, `spinner`, built around the z axis, and `axis` is how high that lies. `eject` is
  where the cartridges fall out. It has about 2100 triangles, 600 of them in the barrels.
- `Audio.whirl` follows the barrels at every frame: it begins the sound of the start or the end where the speed is at that moment, and plays it once.
  Nothing goes on while they turn at full speed. A shot fades out the one before it, so that only the last one rings out.
- Online the page sends `spinning` with every move. The server turns barrels of its own by it (`ServerPlayer.spin`) and refuses shots from a gun that
  has not turned for long enough, with the same allowance as for bunched shots.

## The second trigger

A `SecondaryKind` is a second trigger, under X, with rounds of its own. The SMG has the only one so far, `launcher`.

- `SECONDARY` has everything that is the same for all of them: how many rounds a drop gives, the most one can carry, the pace, and
  `pull`, which is what it does. Single player and the server call the same `pull`.
- One click is one round. Holding the button does not go on, and a button still held from another weapon does nothing
  (`secondLatch`). It works while the magazine is empty, but not while reloading, drawing or rolling.
- Rounds only come from drops of common zombies, never from clearing a wave. They are dropped as long as someone in the game has a gun for them
  (`Pickups.anySecondary`), and whoever lacks the gun or carries the most leaves them on the ground. They are kept after
  coming back from being down, and gone after a new game.
- Rounds count per kind and not per gun (`Weapons.secondary`, `ServerPlayer.secondary`), so two guns with the same second trigger share them.
- The HUD shows them right of the ammo while such a gun is in hand, also when none are left (`#second` in `index.html`).
- Online the page sends `second` with the gun it was; `ServerPlayer.takeSecond` checks it.
- On a touch screen the X button is this trigger, as it is for bursts. The aim button still aims (`Weapons.aims`).

The launcher (`LAUNCHER`) lets a round fly that goes off at the first zombie, wall or ground it touches. Flight and blast are in
`src/sim/grenades.ts` with those of the grenade, and the blast is the same: it follows `GRENADE`. It flies from the eye, so that it goes
where the crosshair is, but `GrenadeView.leaves` draws it as if it left the gun.

To add another kind, start with `SecondaryKind`, and the type checker finds the places marked with ✓:

1. `src/sim/weapons.ts`: `SecondaryKind`, `SECONDARY` ✓, `noRounds` ✓, and `KillerKind` if it can kill.
2. `src/sim/protocol.ts`: raise `PROTOCOL`, because old pages cannot draw the new drop.
3. `src/feed.ts`: its icon in `ICONS` ✓, which the HUD and the touch button use as well. `src/pickups.ts`: the model ✓ and `RING` ✓ of a round.
4. `src/guns.ts`: `second` in `PARTS`, where its rounds leave the gun; without it that is the muzzle. `src/audio.ts`: its sound in `second`.

## Reloading on screen

`src/reload.ts` only changes what is seen and heard, not the rules: `reload` and `rate` in `WEAPONS` set how long
a motion takes, and the ammo counts when the time is up.

- `RELOAD` has the motion of a reload (of one shell for the shotgun), `CYCLE` that of the pump or bolt after a shot.
  Their moments go from 0 to 1, so they stretch with the time in `WEAPONS`. Their `clicks` are the sounds.
- A hand is on something (`Hold`) and goes along with it, so it never lets go of a moving part. `GRIPS` says where, and with
  `right` where the right hand shoots from, for a gun whose grip is not where the others have it.
- A magazine leaves along the grip or well it sits in. If that is built at another angle, `mag` in `RELOAD` has to follow.
- `WORK` in `src/weapons.ts` is how the gun is held up meanwhile.
- After the last shell the shotgun runs the end of its `CYCLE`, without making the player wait for it.
- In third person only the parts of the gun move, not the arms. Teammates' guns do not move.

## Finding guns

Zombies rarely leave a gun behind (`gun-shotgun` and so on, a `GunDrop`; the bare name of a gun is ammo for it).

- `arms` in `TYPES` (`src/sim/types.ts`) is how likely each zombie is to do so. **It has to grow with the strength of the
  zombie**, going by `score`; a test checks that.
- `Pickups.anyGun` picks one that someone in the game still lacks and that is not on the ground already. When everyone
  has all of them, no more are dropped. Those in `RARE` have a small share of their own, see [the minigun](#the-minigun).
- Whoever has a gun leaves another one of its kind for the others. `lifeOf` gives guns more time than other drops.
- `guns` is what a player has: in `Weapons` in the browser, in `ServerPlayer` on the server. They are kept after coming back
  from being down, and gone after a new game.

## Ammo and drops

- `SUPPLIES` is the one place for ammo amounts: one entry per drop, plus `wave` for clearing a wave.
  Single player, the server and the messages on screen all read it.
- A drop is a medkit or ammo for **one** gun that someone in the game has (`anyAmmo`); in single player each is equally
  likely. Whoever lacks that gun leaves it on the ground. Clearing a wave gives everyone ammo for all the guns they have.
- `lootFrom` in `src/sim/pickups.ts` has the drop chances. Only `DROP_SHARE` of the zombies that are not bosses leave
  anything at all, so every chance there counts that much. Medkits get likelier when the killer is badly
  hurt. Bloaters that do drop something drop ammo, or a gun instead. Brutes drop one of each ammo in use, a medkit and a battery, and more
  ammo during the fight, see [ZOMBIES.md](ZOMBIES.md).
- `wants` in `src/sim/pickups.ts` says whether a drop is of use to a player. `src/pickups.ts` draws each kind with its own model and ring colour.

The browser counts magazine and reserve separately. The server counts only the total per weapon
(`ServerPlayer.ammo`) and does not follow reloading.

## Lying on the map

Apart from what zombies leave behind, supplies lie around on the map, now and then a gun (`Pickups.spread`, `#anyFind`
for how often each kind turns up). Both hosts call it; not in `npm run sandbox`.

- `SPREAD` in `src/sim/loot.ts` has how many lie around a player, how soon another turns up and how far is too far.
- They turn up anywhere one can walk to from the car park without climbing or jumping down, also in the halls
  (`groundSpots`), and only with room above them and nothing much lower around (`freeSpot`). So never on roofs, cars or trees.
- They do not run out of time (`Drop.stays`). One goes only when everyone alive is more than `forget` metres away.
- The minimap shows them only within its range, and does not pin them to its rim. Like zombies, they have to be in sight.

## Grenades

Everything about them is in `GRENADE` (`src/sim/weapons.ts`), the flight and the blast in `src/sim/grenades.ts`.

- This is about those thrown with G. The rounds of the launcher are apart from them, see [the second trigger](#the-second-trigger).
- **A game starts without any.** They come from drops of common zombies and from clearing a wave, up to `max`.
  Whoever carries `max` leaves the drop on the ground. They are kept after coming back from being down.
- G only begins a throw (`Weapons.toss`). The pin comes out at `PIN`, and `leaves` seconds after the key the grenade flies where the
  player looks by then. Only now is there one less. All of it takes `rate`.
- It takes both hands: until it is over nobody shoots, aims, strikes or reloads, and a reload or blow under way is called off.
- A roll holds the grenade back until it is over. Whoever is dazed, caught or down before it has left the hand keeps it.
- `src/throw.ts` has the motion, in first person (`HANDS`) and on a character (`BODY`). Its moments go as those of the knife do, so
  they follow `GRENADE`. The pin is on the grenade first and in the left hand afterwards; `makeThrower` works out how it lies in there.
- `reach` is how far the blast hurts zombies, also that of the launcher, and how large it looks (`Effects.explosion`). `danger` is
  the same for whoever threw it, and does not follow `reach`.
- The blast loses strength with distance, and walls and cars give cover. It hurts zombies and whoever threw it,
  never teammates.
- Online the page only asks for a throw (`toss`), once it leaves the hand. Teammates see the arm from just before that, without the pin.
  The server checks it, flies it and sets it off; the page flies the same grenade for the eye with `flyGrenade`, and `boom` says
  where it really went off.

## Ballistic vest

A vest (`VEST` in `src/sim/pickups.ts`) takes its share of every blow until it is worn out. A second one tops it
up, and whoever wears a full one leaves the next on the ground.

- Common zombies drop it now and then, Bloaters more often.
- `soak` runs wherever a player is damaged: `Player.damage` in single player, `ServerPlayer.damage` online.
- Blows without a direction, such as acid underfoot or leaving the condo, go past it.
- It is gone after a new game or after coming back from being down.
- Everyone sees it on the body: the snapshot says whether a player wears one, `hurt` how much is left.

## Flashlight battery

The flashlight (F) takes from its battery while it is on, and goes out when that is empty. `BATTERY` in
`src/sim/pickups.ts` has the number of cells, how long one lasts and how many a drop gives.

- Every kind of zombie can leave a battery behind, and a Brute always does. Whoever has all cells left leaves it on the ground.
- A new game and coming back from being down bring a full one. Nothing else recharges it, also not clearing a wave.
- The HUD shows the cells above health and armor, only while the light is on (`#torch` in `index.html`).
- The page keeps count (`Player.battery`) and reports it with every move, together with whether the light is on. The server uses
  the battery to tell whether a drop is wanted, and passes the light on to everyone in the snapshot (`torch`).
- `src/torches.ts` draws the flashlights of teammates: a lamp on the chest, its beam in the dark, and real light for the nearest few,
  whose number depends on the graphics (`LIGHTS`). They have no shadow, so the light ends a little behind the wall it points at.
- It uses up nothing while the map is explored or in `npm run sandbox`.

## Trying weapons

`npm run sandbox` starts a single player game without waves, with every gun, full magazines, as much in reserve as can be
carried, all grenades and all rounds for the second triggers. Ammo is used up as usual, and Enter fills everything again (`Weapons.fill`). A gun in `GUNS` is
there by itself. T to P call zombies to shoot at, and C freezes them, see [README.md](../README.md#the-sandbox).

## Adding a gun

The type checker finds the places marked with ✓ once `GunKind` has the new name.

1. `src/sim/weapons.ts`: `GunKind`, `WEAPONS` ✓ (with its `secondary` and `x`), `SUPPLIES` ✓, `ROUNDS` ✓, and the end of `GUNS`, which
   the type checker does **not** notice. `GUNS` decides, through `ORDER`, the slots of the bar. Also `FOUND` if zombies drop it,
   or `START` (and out of `FoundKind`) if everyone has it, and `RARE` if it should hardly ever turn up.
2. `src/sim/protocol.ts`: raise `PROTOCOL`. The weapon is sent as its place in `ORDER`, in a byte of its own.
3. `src/sim/weapons.ts`: its place in `ORDER` is its number key and slot. `src/main.ts`: `[1-7]` in the key handler. `src/style.css`: the width of `#slots li`, also on a touch screen, where the bar has no room to grow. `index.html`: the list of controls.
4. `src/guns.ts`: its shape in `PARTS` ✓, about as detailed as the others: 1000 to 1500 triangles. `slab` cuts a flat piece along its
   outline from the side, `hull` draws a cross-section out along the gun. The eye gets inside while aiming, so whatever is that far back
   is in pieces, each with an end to look at. `src/weapons.ts`: `HIP` ✓, `SIGHT` ✓ and `WORK` ✓.
   `src/reload.ts`: `RELOAD` ✓, `TRAVEL` ✓, `GRIPS` ✓, and `CYCLE` if it has a pump or bolt. Without one it
   throws its cartridges out at once.
5. `src/pickups.ts`: the model ✓ and `RING` ✓ of its ammo, and of the gun itself if it has to be found.
6. `src/feed.ts`: its icon in `ICONS` ✓.
7. `src/audio.ts`: `SHOTS` ✓, `SHOT_VOLUME` ✓ and the sound in `shot` ✓ for when a recording is missing.
   Recordings of shots are `.wav` files in `src/sons/`, found by the start of their name; note where they came from
   in `src/sons/LEIA-ME.md`. The noises of a reload are in `src/sons/efeitos/`, one per `Part` in `src/reload.ts`; `HEAVY` makes them deeper.
8. `server/player.ts`: `ammo` ✓, in two places.
9. Ammo from bosses is shared among all weapons, so check that boss waves still give enough.
