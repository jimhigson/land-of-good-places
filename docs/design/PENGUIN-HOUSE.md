# The Penguin House

Jim, 30 December 2026: *"a penguin house with a spiraling slide made out of
ice. There should be feeding times where a first-person view allows throwing
fish to them by tapping the screen and a win is when they all get a fish, but
they run to the fish to make it tricker. It should be possible to buy a penguin
suit at a stall at the penguin house and also get penguin face paint. The
player should be able to jump into the enclosure and use the ice slide, which
is another secret."*

Numbers live in `src/world/penguinHouse/dimensions.ts` (building) and
`layout.ts` (room). Those here say what was meant.

## Outside

A big igloo with a tunnel for a door and a big penguin sitting on the roof.
Footprint 7.7 m radius, 10.2 m tall, the doorway 3 m wide and 3.2 m high,
turned to the camera. Nothing outside says there is a slide to ride. It comes just after
the start and is stood up then. On the map it is a penguin's head.

## Inside: its own space at (600, -1200)

A round snowy hall, 15 m in radius, the way out at the south.

- **South half**: where people walk. The fish bucket at the wall in the middle,
  the stall in the east.
- **North half**: the penguins' place, behind a low curved wall of ice, 0.85 m
  high: too high to step over, low enough to hop. Hopping is the only way in,
  and out again; snow is banked against its inner side, so out is a walk up.
- **The pool**, north west: a smooth bowl 0.6 m deep at the most. She can walk
  out of it anywhere.
- **The ice slide**, north east: one spiral trough, a turn and a half, cut in a
  hill of ice that goes solid to the ground, so there is no underneath to be
  caught in. From 4.5 m up it runs down into the pool. Steps of ice go up along
  the back wall to a landing.

## The penguins

One model, drawn as a crowd, six sizes and characters:

| who | looks | does |
| --- | --- | --- |
| Pip | a small grey fluffy chick | runs after everybody, always a bit behind |
| Waddles | big and round | slow, never full |
| Zoom | slim, a swept-back tuft | the quick one, first to every fish |
| Dot | small, pink cheeks | shy: stays back, waits for a quiet fish |
| Captain | tall, yellow brows | steady, walks straight |
| Bubbles | round, blue | mostly in the pool |

Between feeds each waddles about, climbs the steps, goes down the slide on its
belly, splashes, swims, hops out and shakes.

## Feeding time

- It opens 12 s after she first comes in, and **stays open until they are fed**;
  the next comes 60 s later. A bell and the zoo keeper say so. She presses at
  the bucket or the keeper and looks out over the wall.
- Tap or click: a fish flies there. Keys or stick move a ring, and the button
  throws. As many fish as she likes.
- Every hungry penguin runs to it. The first one there eats it. **It is fair to
  a six-year-old because a fed penguin slows down**, and after three it sits
  down, full; so greedy ones drop out by themselves. Dot hangs back while the
  others crowd in: throw one way, then the other, and she gets hers.
- Over each head: a fish while it is hungry, a heart when it has eaten; and the
  six faces along the top of the screen.
- Won when all six have eaten, and only then: they dance. Nothing can be lost;
  the round X leaves at any time.

## The secret

Hop the wall, climb the steps, and her feet go from under her: the slide is
real physics, as the flume's is, and ends in the pool. Down from the top counts
as the secret *Penguin slide*. Nothing in the house mentions it.

## The stall

By the east wall (`stall.ts`, `stallPlan.ts`; `/penguin-house?at=stall`): ice and snow
under a striped awning, a keeper in a penguin hat and a pink coat.

- The **penguin suit** (`PENGUIN_SUIT_ITEM`, 40 coins) is a whole outfit worn in place of
  her clothes. Its hood goes where a hat does, so it is bought, saved and chosen in the
  wardrobe as one (`ShopItem.outfit`), but it goes over every hair style: her hair and ears
  are put away inside it. She waddles in it. A file of its own, `PENGUIN_SUIT`.
- **Penguin face paint** is painted by the garden stall's own panel (`FacePaintStall.paintAt`),
  offered only here; its artwork comes late too (`facePaintToCome`).
- While `PENGUIN_HOUSE_IN_PARK` is off the Cute-o-dex has no space for the suit.
- **A fish for her** (`fishForHer.ts`): with the suit and the face paint both on
  (`dressedAsPenguin`), near the zoo keeper and in front of them, she is called and thrown a
  fish out of their bucket: the first straight to her, later ones up to a step or two off, 15 to
  28 s apart, sooner when she comes back. She eats it (`Eating.have`) and hops. It is no
  part of feeding time, and none comes while she slides, sits, feeds the penguins, shops
  or takes a selfie. A surprise: no sign tells of it. `/penguin-house?at=keeper&penguin`.
- `check:penguin-suit`: nothing of hers shows through the suit. `check:penguin-house`: the
  stall is solid, and what it sells goes on and off.

## Budgets

Nothing in the first download. Room under 40 draws and 60,000 triangles;
penguins one instanced crowd; three model files under 500 KB together. No light
casts a shadow in here.

## Added 31 December 2026

- The igloo's wall is of snow blocks 0.62 m thick, in level courses, one joined mesh: whole
  blocks, ends and tops and all, wherever an edge of it shows (the stepped cutaway, the row
  round the front, the way out), and only their faces in the broad middle (`SnowBlock.inside`).
  Its far side is left out. Drips fall from its icicles.
- One winding sheet of mirror water (`SHEET`) covers about 45 % of the floor, at least a third of each side; it and the pool
  mirror what is over them (the park's one mirror, `parkWater/`, here four times as sharp, and deeper in colour than what it shows). The rest
  is snow-white ice, and takes footprints from the lawn's own system (`Footprints.ts`, `prints.ts`).
- The sheet has frost on it, in two steps (`rime.ts`): thick at the rim and by the walls, thinner in patches, about 60 % clear mirror.
- Three of the park's street lamps stand in it (`HALL_LAMPS`, `lamps.ts`), always lit and steady, orange on the blue. Their light is a picture the materials read already (`BulbLight.ts`), not lights of three's.
- Only the door (`PenguinHouse.ts`) is in the first download; all that goes on inside is `hall.ts`, fetched behind the iris or quietly after the start.
  Drawn once as the hall is furnished; the pool has none.
- Two snow machines (`SNOW_MACHINES`) between them bring a flake down on nearly every square of
  the hall in each round of puffs; four ice chairs to sit on.
- Between feeds the penguins are always up to something; one or two at a time come to look at her.
  Her pets go down the slide by themselves now and then (`petSlides.ts`).
- The zoo keeper, in a penguin hat and a warm coat, says when it is feeding time and hands
  over the bucket.
- Down the slide is under four seconds, about 10 m/s all the way. Its height gives that only at the
  very end, so a steady push along the ice does the rest (`SLIDE_ICE`); its outer side is banked up. The floor grips
  `FLOOR_GRIP` of what the ground does elsewhere (`Player.grip`), but not on steps,
  in water or by the door.
- `PENGUIN_HOUSE_IN_PARK` (`dimensions.ts`) is off until the park has its plot: the
