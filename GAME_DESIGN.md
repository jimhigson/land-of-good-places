# Land of Good Places — Game Design

**By Eleri age 6, and Jim age 44** — July 2026. This credit line appears in
the game itself (title screen / credits / welcome panel).

A cute, cosy theme-park game you play in a web browser. You can't lose and you
can't die — you just explore, ride rides, and collect lots of cute things.
Unless the grown-ups turn on **Mayhem mode**…

## The basics

- **Name:** Land of Good Places. The park inside the game is also called
  "Land of Good Places" by default, but when you start you can rename it to
  anything you like — "RiPika's Park" is offered as a suggestion.
- **Tech:** Runs in a web browser. Built with Vite 8.1 and three.js.
- **Look:** Inspired by *Theme Park* — pseudo-isometric camera, but really
  rendered in 3D. Very cute, Pokémon-inspired style: bright colours, big
  eyes, chunky shapes, soft shadows.
- **Art approach (decided):** true 3D models with canvas-painted faces — not
  sprites — because the camera moves (space wheel, slides) and lighting is
  dynamic. Billboard sprites are used only for particles (confetti, splashes,
  hearts). Chunky procedural primitives are the **preferred** way to build a
  model, not just the default — but organic forms that genuinely fight
  primitive composition (hair is the paradigm case) are modeled in Blender
  instead (31 July 2026 ruling), still held to the house look. Full rule in
  ART_DIRECTION.md §7. The **world layout**
  staying procedurally generated is a separate rule (Decision 5,
  ARCHITECTURE-DECISIONS.md) and is unaffected by this. The Artist agent's
  ART_DIRECTION.md is the style bible all builders must follow.
- **Art style APPROVED by Eleri** (26 July 2026): the full sample set —
  RiPika, Biscuit, the player kid, all three balloons, the Mini, and the
  props — was reviewed and she really likes all of it.
- **HIGHLIGHT RULE — absolute, applies everywhere (27 July 2026):**
  **Everything you can interact with is outlined in a rainbow effect when
  it is about to be used, and the cursor becomes a pointer.**
  - **Mouse:** anything clickable is outlined **on hover**, and the cursor
    turns into a **pointer** at the same moment.
  - **Keyboard/controller:** anything that pressing **E** would use right
    now is outlined while E is primed — so you can always see what the key
    is pointing at before you press it. No cursor changes: there is no
    cursor involved. The same goes for whatever the UI has **focus** on.
  - **This covers the interface as well as the park.** Not only the
    interactables in the 3D world: every button, swatch, tile and tappable
    row in the UI too — HUD pills, the map, the backpack, shop panels, the
    Cute-o-dex, character creation, what's-new, mini-game HUDs. Anything a
    child can click. In the DOM it applies on `:hover` **and**
    `:focus-visible`, so a child driving the UI from a keyboard or a
    controller sees the same highlight on whatever is focused.
  - **When something is actually used — tapped, clicked or activated by key
    — it flashes the same outline for about half a second afterwards**,
    radiating outward with a few particles. On a phone there is no hover at
    all, so this is what tells a child her tap registered; it is the version
    of this rule that matters most on the device she mostly plays on. It
    fires on every input method, not just pointers. Hover is quiet and
    steady ("you can touch this"); the flash expands and fades ("you touched
    it").

  The outline is a **rainbow**, matching the game's existing rainbow motifs
  (the hop ring, the water-fight rainbow). Build it **once** as a shared
  highlight system that every interactable registers with, so anything added
  later is outlined automatically and nobody has to remember the rule — and
  for the DOM half, one global CSS rule over "things you can press" rather
  than a class each panel has to remember. The two halves must **look like
  the same thing**: same six rainbow bands, same sweep speed. A child should
  learn one thing — rainbow means you can press it.
  *Note: an inverted-hull outline already exists for characters in
  ART_DIRECTION (ink-tinted, never black); this is a different, brighter,
  animated thing for interaction feedback — decide whether to extend that
  machinery or build alongside it, and say which.*
  **As built (27 July 2026):** it extends that machinery rather than
  replacing it — same inverted hull, in rainbow, on a shared shell built once
  per object. `src/world/highlight.ts` is the registration API,
  `src/world/Highlights.ts` the system, `src/art/effects/rainbowOutline.ts`
  the drawing, and the DOM half is one global rule at the top of
  `src/style.css`. The activation flash reuses the hop ring's own pool
  (`art/effects/rainbowRing.ts`) rather than a second rainbow.
  **Since 26 December 2026** it is drawn as the ink lines are
  (`src/core/rainbowBand.ts`), Jim: *"it should also benefit, but only be around
  the item's silhouette"*. One even band round the outside of the whole thing:
  none on its inner edges, between its parts or round a gap closed all round.
  What stands in front of the thing hides the band too.
- **SELECTION RULE — absolute, applies everywhere (28 July 2026):** actions
  happen in two steps so nothing happens by mistake.
  1. **Tapping a world item — or standing close to it — SELECTS it**, shown
     by the rainbow outline (the HIGHLIGHT rule's outline is the selection).
  2. **Once selected, its possible actions appear over the item itself** —
     "Get on", "Read", "Ride", "Pick" — as tappable chips.
  3. **Press the key or tap the action chip to do it.** So a distant thing
     takes two taps (select, then act) and a nearby thing takes one, because
     proximity already selected it.
  The train is the motivating case: **"Get on" appears when standing at a
  platform with the train stopped; "Get off" when riding and it is stopped.**
  No more boarding by accidentally standing in the wrong place, no more
  alighting by accidentally walking.
  **Superseded for getting on (17 December 2026), for the train and the sky
  ride:** *"just entering the platform should be enough to enter a waiting
  mode, and when the vehicle arrives, riding it should be automatic, but
  walking away cancels this mode"*, and *"no explicit ride button to press
  now"*. Walking onto the platform is the whole interaction; a bubble over
  her says "Waiting for the train…" (a status, not a button). "Get off" is
  still a chip. One owner: `src/world/platformWait.ts`. The Rail Race opens a
  level select, has no arriving vehicle, and keeps its chip.
  Also: **move the "?" help button under the Menu button** — where it floats
  now it is too easy to press by mistake.
  **As built (28 July 2026):** `src/world/Selection.ts` is the coordinator —
  proximity, mouse hover and taps all feed one `selected` zone, and everything
  downstream reads it rather than re-deriving it. `InteractZone.actions` is a
  *function*, evaluated every frame, which is what lets "Get on" become "Get
  off"; a zone with no actions is not selectable, so **outlined = selected =
  actions showing** is one fact rather than three. `src/ui/ActionChips.ts`
  draws the chips as real `<button>`s projected over the item (so the rainbow
  outline, the pointer cursor and the tap flash come free), through whichever
  camera the frame is drawn with — which is why they still work from the
  train's first-person seat. `Highlights` became a renderer with one slot.
  The old one-word action pill, the "Read" pill and the press-E prompts in
  `Shopping` and `TreeClimbing` are all deleted: one system, not five. The
  train's auto-boarding and alighting-by-walking are gone.
  *Two consequences worth knowing:* things you use by **arriving** rather than
  by pressing — the trampoline, the slides, the front door — have
  no actions and so are no longer outlined at all; and a tap that lands on a
  thing no longer walks you to it, so tapping a stall selects it and tapping
  its chip is what sets off the walk.
  **A mouse does it in one (27 December 2026):** *"hovering over any item in
  park or elsewhere that has an action associated should show the rainbow
  outline and also the name of the action, and show the hand cursor, and
  clicking then should perform the action. Touch and controller interactions
  not impacted by that change."* A click on something far off walks her there
  and does it. At a stall the mouse and the arrows move one choice, and a mouse
  lying still never takes it back.
  **One box, not two — the chip carries the whole call to action (10 August
  2026).** The 28 July build put a *sign card* above the chips naming the thing
  ("The Rail Race!", "Reception", the hotel floor you were on) with a line under
  it. Playing it, the family found it *"a bit excessive… roll it into just the
  action"*: two boxes, a heading and a button, saying much the same thing over a
  child's head. So the sign card is gone, and the chip's own label grew from a
  one-word verb into a short **call to action that implies the thing by naming
  what you do to it** — "Race the carts!", "See the view", "Pick the flower!" —
  still one very short phrase, never a heading and never a sentence. **The market
  stalls are the one exception, and by request:** they used to say "Go shopping!"
  every one, and Jim (29 August 2026) asked for *"just what they sell, such as
  'Pets' or 'Toys'"* — with seven stalls side by side the useful word is which
  stall this is, not what pressing it does. **And the hotel floor read-out (the little top-middle pill from issue
  #236) is removed entirely:** it is one more thing to read for something a child
  can already see out of the window, and the family asked for it gone.
  *As built:* `ui/SignCard.ts` and `ui/FloorPill.ts` are deleted, `InteractZone`
  has no `sign` any more, and every zone spells its chip's call to action where
  it is registered.
- **PRIORITY RULE (25 December 2026):** *"low priority actions can be shown,
  which don't override higher priority ones"*. Every action has a priority
  (`ACTION_PRIORITY`), ordinary unless it says otherwise, and only the highest on
  offer shows. The first low one: facing one of her companions from up to 4 m,
  with nothing else on offer, the button puts it in her backpack. It says
  "RiPika return!" (his words), with that companion's own name.
- **The pets in her backpack have a button of their own** (Jim, 25 Dec 2026:
  *"a third icon in the top-left menu that's a representation of any pets in the
  backpack, shown as the head of one of them. Then, this opens a drop-down menu
  of all pets with their heads and clicking one brings it out."*). It is there
  only while somebody is in the backpack, and always last in the row. B on a
  keyboard, the right stick pressed in (R3) on a controller. The list stays open
  so several can be called out, and closes when the backpack is empty.
- **A model shown as an icon is outlined like the drawn icons** (Jim, 25 Dec
  2026: *"When showing renders as icons, make them outlined in black only to
  match the icons, with the outline at the same line thickness"*). One line in
  the icons' ink round the outside, no other edge, as thick as a drawn icon's at
  that size: tabs, menus, chips, shops, the map's places and children, and the
  Cute-o-dex. Things not found yet have none. `ui/inkOutline.ts` draws it, and
  `ui/inkHull.ts` round the Cute-o-dex's live models.
- **PREVIEW RULE — absolute, applies everywhere (28 July 2026):** **every
  screen that changes how the character looks is the character-creation
  screen, with fewer choices.** Face painting, hats, and anything else that
  alters her appearance must be **the same component and the same code** —
  the same preview, the same framing behaviour, the same layout — showing
  only the one choice that screen is for. Do not write a second picker with
  its own look.
  Each such screen should be **framed for what it changes**: face painting
  zooms right in on the face; a hat frames the head; a pet frames the pet.
  The camera-follows-what-changed behaviour already exists in character
  creation — it is the thing to reuse, not to reimplement.
  **Face painting is her face, nearly full screen (19 December 2026).** Jim:
  *"their face should be >50% of the screen, showing their body doesn't
  matter and the buttons don't need to be very large."* So that screen's
  picture is everything but one small tray of glyph buttons, the tray never
  sits on her face, and her face covers more than half the screen on a phone
  either way up and on a laptop.
  *Why it is a rule: a child learns one screen and then knows them all, and
  we stop maintaining four pickers that drift apart. This codebase has
  already been bitten repeatedly by copy-adapted twins.*
- **BREVITY RULE — absolute, applies everywhere (28 July 2026):** **write
  about half as much as feels natural.** This is a game for a six-year-old
  who is still learning to read; a wall of text is a wall, however friendly
  the words. Concretely, and these are limits rather than targets:
  - a what's-new line, a shop blurb, a sign or a tip: **one sentence, at most
    ~50 characters.** "One press collects anything in a shop!" not "Every
    thing in a shop now has its own big Collect button — press it once and it
    is yours!"
  - a title: **at most ~24 characters.**
  - never two sentences where one will do, and never explain the mechanism
    when the child can simply see it happen.
  If a panel needs scrolling to read its words, the words are too long — cut
  them rather than growing the panel. **Enforce this with a check** so it
  cannot creep back: a rule nothing measures is a rule that rots, and this
  codebase has been bitten four times by exactly that.

  *The check exists: `pnpm run check:brevity`
  (`scripts/check-copy-brevity.mts`), run inside `pnpm run build`. It measures
  `whatsnew.json`, the shop catalogue's `displayName` and `blurb`, and the
  anchor signs' `signTitle` and `signSubtitle` — 102 pieces of copy, walked
  from the modules the game itself imports, so a new shop item is covered the
  day it is added. Seven two-sentence shop blurbs where the second sentence is
  the joke ("One scoop. It wobbles when you walk.") are written down in its
  `KNOWN_LONG` table as a ratchet: recorded, not accepted, may not grow, and
  shortening one means deleting its entry. Sign text written inline at a
  builder call site is the one blind spot; if a future one grows, move it into
  a table the script already walks.*

  **The one written exception: the library's chapter books (14 October
  2026).** Jim, asking for them: *"we also need some more grown-up books,
  these are ok for a 3 year old, so keep them, but add more that have ~30
  words per page and more involved story lines with jokes, adventure,
  adversaries, conflict, but resolve well. A 6 year old advanced reader needs
  a bit more."* So a page of a **chapter book** (`LibraryBook.kind`
  `'chapter'`, `world/library/chapterBooks/`) is a paragraph: **20 to 40
  words, each sentence at most 120 characters**, its title still at most 24.
  Everything else keeps the rule above, the twelve picture books' pages
  included. *`check:brevity` holds chapter pages to these limits, choosing the
  page's shape by the book's kind and nothing else, and its CONTROL proves a
  two-sentence picture-book page still goes red, so the exception cannot
  leak. `check:book-reader` then holds every chapter page to the TEXT RULE as
  painted: on a laptop's open spread and on a phone held upright each page
  fits, a picture and its paragraph, never below the floor; a phone held on
  its side, too short for a paragraph at the floor, shows a "Turn your phone
  upright to read!" card instead of smaller words.*
- **TEXT RULE — absolute, applies everywhere (27 July 2026):** set a
  **minimum font size and apply it throughout the whole game**, with no
  exceptions. It should be **generously large** — this is a game for a
  six-year-old, and some text is currently too small even for an adult
  reading an ordinary web page. Nothing may be smaller than the minimum:
  not HUD pills, not shop panels, not the Cute-o-dex, not the map, not
  labels, not the what's-new panel, not captions on portraits, not
  canvas-painted text on in-world signs. Define it once as a shared value
  (a CSS custom property for DOM text, and a matching constant for
  canvas-drawn text) and use it everywhere, so a future addition cannot
  quietly reintroduce small text. Large, friendly and easy to read is the
  house style.

  **The whole UI scales with the screen (27 July 2026 — part of this same
  rule).** A lot of the dialogs are simply too small. The minimum size is a
  floor, not the whole answer: **every UI element must be reactive to screen
  size**, so on a very large screen everything scales *up* in proportion —
  text, panels, buttons, icons, portraits, padding, the lot. A dialog that
  sits as a small box in the middle of a big monitor is a bug. Nothing may
  be a fixed pixel size that ignores the screen it is on.

  *How, so this is done once rather than argued about per panel: derive one
  root scale from the viewport, and express every size in the UI as a
  multiple of it, rather than sprinkling media queries. Sizes should grow
  smoothly with the screen — but **clamped at both ends**, so a phone stays
  usable and a very large monitor does not end up with a comically enormous
  dialog. This is the same underlying fix as the character-creation screen
  scrolling when it has plenty of room, so whoever does one should do both.*
- **PLAYER RULE — absolute, applies everywhere (17 December 2026):**
  **No hint or action button may cover the character.** Jim: *"we also need
  a new rule that the hints/buttons can't overlap the playable. "Kick balls"
  often does."* A child has to see herself to play, and a button sitting on
  her hides the very thing she is steering. When the place a chip would
  float puts it over her, it moves to the nearest side of her that is clear
  — above, below, left or right — every frame, wherever she walks.
  *Where this lives in the code:* `ActionChips.place`
  (`src/ui/ActionChips.ts`), the one place that puts any action chip on
  screen, so every hint obeys it — not only "Kick balls". It measures her
  on screen each frame through the camera the frame is drawn with, and
  `keepClearOfHer` moves the row off her.
- **CONTROL RULE — absolute, applies everywhere (27 July 2026):**
  **Never tank controls.** Pressing a direction means "go that way", not
  "rotate towards that way". A six-year-old presses left because they want
  to go left, and should go left immediately.
  **Rotation controls are permitted ONLY in first person** — the ferris
  wheel look-around, the coaster, the first-person train. Nowhere else, in
  any ride or mode, now or in future. Any existing control scheme that turns
  a vehicle by holding a direction must be converted to "press a direction,
  travel that way".

  *Where this lives in the code (27 July 2026):* `src/core/screenBasis.ts` —
  the one place that answers "which way is up the screen, on the ground",
  and where the rule and its reasoning are written down for whoever builds
  the next steerable thing. Every camera rig (the park, the dodgems rink,
  the water-fight garden) reads its ground axes from it, so a direction
  means the same thing in every scene and in the castle interior, which
  sits six hundred metres away in world space but under the same camera.
- **EXIT RULE — absolute, applies everywhere (28 July 2026):** **Every ride
  has a designated exit, and it is a node in the walking-paths graph.**
  Riding is not allowed to end anywhere else: a coaster's exit stands
  beside its station, clear of the booth and everything else in the park; a
  train station's platform stand is its own exit; the ferris wheel's exit
  sits a couple of metres to the side of its entrance. Riders and NPCs
  always dismount there, never at wherever the booth happens to be — the
  family found a child could ride any coaster and be put down inside its
  booth's own walls, with no way out at all.

  *Where this lives in the code (28 July 2026):* the exit points are solved
  as data, before any scene object exists — `src/world/coaster/plan.ts`,
  `src/minigames/ferrisWheel/exit.ts` — the same "plan" pattern
  `src/world/train/plan.ts` set. `src/world/paths.ts` gives each one a node.
  `src/world/dismount.ts` is the universal safety net underneath all of it:
  every dismount checks the exit point is genuinely clear right now and
  slides to the nearest clear spot if it is not, so no ride can strand a
  rider inside geometry, whatever else about the park changes later.
- **Controls:** Keyboard (WASD/arrows), game controller via the Gamepad
  API, **and touch on phones/tablets: tap a spot and the character walks
  there** (tap-to-move), with tap-on-things to interact. **Double-tap a
  spot → the character RUNS there.**
- **PWA:** Installable as a Progressive Web App so it can play full-screen
  on phones.
- **Day & night:** The time of day changes. At night, fairy lights come on
  and the ferris wheel lights up.

## Saving and coming back (27 July 2026 — queued, not started)

- **Auto-save to local storage every 5 seconds**, and again when the window
  is unloading, so nothing is ever lost.
- **Reloading the page — or coming back later — offers a choice:**
  **continue from the last save**, or **start again** and run character
  creation afresh.
- What must be saved: the character (name, hair, skin, eyes, clothes, worn
  hat), everything owned, the Cute-o-dex, the parade and what is stowed,
  splash-point bests, where the player was standing, the time of day, and
  which one-time things have already been seen (the what's-new panel and
  the cat-bus arrival both already persist flags — fold them in rather than
  keeping three separate schemes).
- *Note: this needs a **versioned** save format from day one. The game is
  changing fast; a save written today must not break the game next week —
  on an unreadable or older save, fall back to offering a fresh start
  rather than crashing.*

## The player

At the start you choose to play as either:

1. **A kid you customise** — pick hair colour, clothes, and a name, or
   **More hair styles needed (27 July 2026 — queued):** a **long ponytail
   with physics** that swings and reaches the ground (like Rumi in KPop
   Demon Hunters), **long hair hanging naturally**, a **regular ponytail**,
   a **bowl cut**, **spiky hair** (Bart Simpson-ish), and **messy hair**.
   *The physics ponytail is the only hard one — a springy chain like the
   balloon strings, not a rigid mesh. Everything else is modelling. Applies
   to NPCs too, so the crowd varies.*
   **Your backpack too (31 July 2026 — done):** the bag on her back is a
   choice, not a fixture — a plain backpack, a bubble, a heart, a **RiPika
   head** or a **Trilla head** — in any colour, from the same swatch row and
   the same colour wheel as her hair. *It is the thing every cute thing she
   owns climbs out of, so it is on screen behind her all game.* The park's
   children roll their own (shapes and colour both), so no two of them are
   carrying the same bag.
2. **A cute animal** — e.g. a bunny, kitten, or little mouse.

The default character name is **Eleri**.

## The Land Hotel (6 August 2026 — Eleri's own spec, issue #236; first cut built 7 August)

**Written by Eleri.** A crystal hotel, close to the castle, called **"The
Land Hotel"**. Fifty levels; breakfast in the middle (level 25) and at the
ground floor; a giant RiPika statue in the lobby with a disco ball above it;
grown-ups who work there in **red jacket and pink clothes**, serving
breakfast — loveheart-shaped cheerios, shreddies (for Ethan), and yoghurt
and honey. When you enter they give you a key that works for your room. Your
suite is on the top floor: it says **"yours"** on the door and on the lift
button for your floor, there's an arrow showing the way, the room is rainbow
coloured (only the top room) with a disco ball, and there are several beds
to sleep in — sleep on them, jump on them, or go jumpy jumpy between the
beds. In the corridors, smaller life-sized statues of all the cute pets.
The HUD shows which floor you are on. Party rooms with free sweeties and a
birthday party, and grown-ups and children walking around the hotel, are
still to come.

*Amended in play (7 August, Jim):* breakfast is served on **Floor 1** (the
floor above ground, British), in a big sunny buffet room — Eleri's level-25
breakfast lives on in the lift's fiction, which still counts fifty storeys.
Each floor has its own theme: grand crystal lobby, sunny-morning Floor 1,
up-among-the-clouds Floor 50, and the suite is the rainbow one.

*As built (7 August 2026):* the tower is generator-placed `near` the castle
(and an invariant holds it close on every seed); every room inside is **its
own disjoint space** joined only by doors and the lift (Jim's ruling — the
castle's bigger-on-the-inside trick, once per room). The lift is the first
**portal lift** (Decision 3's `floors()`/`go(n)` seam with no car at all)
and its indicator counts the fictional storeys past. All new hotel art is
Blender-authored (`art/blend/hotel_build.py`); the statues are deliberately
the live models — the fountain's own stone RiPika and `createPet` — so they
can never go stale. *Deferred, tracked in issue #236: party rooms and
sweeties, NPC guests walking the hotel (blocked on the NPC portal problem),
eating as a real inventory acquisition.*

## The world

A **big tall building with lots of floors**, next to a **big garden** with
rides in it.

### Getting between floors — every way imaginable

- A **glass lift** you can see the park through as you ride
- **Escalators** like a real shopping centre
- **Stairs**
- **Silly ways:** a trampoline that bounces you up, a slide to whoosh down,
  and a floating bubble that carries you up

**Superseded, 29-30 August 2026 — the lift is the only way between floors.**
Jim, having played it: *"there are too many ways between the floors right
now. Let's reduce it to just the lift"*, and then, of the bubble
specifically: *"Yeah I think remove it and keep only the lift. It's the only
one that works very well. Remove from docs too."* The original ask above is
left standing because it is what the family asked for and this file is that
record — but it is no longer what is being built. **The floating bubble is
removed** (issue #377): it carried you up through the middle of the castle
with no control to find, which is exactly what "works very well" is
measuring against. The trampoline and the helter-skelter survive as *rides
that put you back where you started*, not as transport. See
ARCHITECTURE-DECISIONS.md, Decision 3's addendum, correction 5.

### Riding the lift (27 July 2026 — BUG/usability, queued)

**The elevator is too difficult to ride.** It should work like this:

- **Walk near it** and a **call button appears, styled like a real elevator
  control panel** — a lovely toy version of one, in the house style.
- **Press it** and the lift **comes quickly**. Never make a child wait.
- **The character gets on automatically** — no walking in and lining up.
- **The panel then shows all the floors.** Press one and you go **straight
  there** — no holding, no stopping on the way, no fiddling.

*Note: keep the panel and its "take me to floor N" contract decoupled from
the lift's internals, because the castle floor-split decision may re-conceive
every traversal device underneath it. The UX above must survive either
ruling.*

### It is "collect", not "buy" (27 July 2026 — built)

Money is meaningless in normal play, so the word is wrong. **Change "Buy" to
"Collect" everywhere** — buttons, labels, shop copy, the Cute-o-dex, anywhere
the game talks about acquiring a thing. **Only in the grown-ups-only Mayhem
mode** (not yet implemented, where money is finite) should it say "Buy".

*Note: build it so the word is chosen in one place from whether Mayhem is on,
rather than hard-coding "Collect" everywhere and having to find them all again
when Mayhem arrives. The coin/price display probably wants the same treatment
— a price a child can always afford is decoration, not information.*

*Built: `src/state/wording.ts` is the one place. It keys off `moneyIsFinite`
rather than the mode name, so `setMode('mayhem')` flips every label back at
once. The price display is routed through the same switch
(`ShopWords.showPrice`) but deliberately left **on** — the family asked to be
consulted on whether prices should show at all rather than have it decided for
them. **Open question for the family:** the shop rows still show a bare number
(40, 8, 22…) in a yellow lozenge. Money is invisible in the HUD, nothing can
ever be unaffordable, and the number names no currency — so it teaches a child
that some cuties are "worth more" than others without that meaning anything.
The recommendation is to hide it in normal mode and keep it for Mayhem, which
is a one-line change to `showPrice`.*

### Buying things (27 July 2026 — BUG/usability, queued)

**Buying is too fiddly** — selecting an item and then clicking Buy is two
steps too many. Replace it with **a list of items and their descriptions,
each with a Buy button next to it. One click buys.** No selection state, no
confirmation. Money is infinite in normal play, so buying should feel
generous. Give immediate, obvious feedback that the thing is now yours, and
make the button big enough for a small finger.

### Getting where you tapped (27 July 2026 — HIGH PRIORITY, queued)

**Route finding needs to be much better.** A young player expects to **click
once and go there** — but the character gets **stuck on scenery** on the way.
The playable character must **work out a route around obstacles** rather than
walking into them and stopping.

*This is a core-feel item, not a polish item: tap-to-move is the main way a
six-year-old plays this game, and every time it fails she has to work out why
and steer manually, which is exactly the fiddliness we keep removing
elsewhere. It ranks above most of the queued features.*

*Notes: the NPCs already navigate a validated waypoint graph (`poiGraph`,
whose every edge is walked against the finished collision world at build
time), while the player's tap-to-move steers more or less straight at the
target — so the game already contains a working solution the player cannot
use. Making the player a consumer of real pathfinding is the obvious move.
Whatever is built must cope with: the auto-jump over small walls (an existing
feature — a wall the player can hop is not an obstacle); the castle interior,
which is about to become one space per floor (Decision 3); and the park
replan (Decision 4), which moves everything and adds a railway the player
must never route across. It must also handle "no route exists" gracefully —
walk as close as possible and stop, never freeze or jitter.*

### Updates are not optional (27 July 2026 — built)

**A new version must be unskippable.** The notification becomes **full
screen**, with **only one option: go to the new version**. No dismiss, no
"later", no way to keep playing the old one.

*Note: this replaces the small toast that currently sits over the character
creation controls (which was separately reported as obstructing them — this
supersedes that fix). Practically: `vite-plugin-pwa` is configured with
`registerType: 'prompt'` and `injectRegister: false`, so the prompt is ours to
render. Make the single button reload into the new version, and make sure a
child cannot get behind it — no Escape, no click-outside, no focus escape. It
should look like a friendly part of the game, not a browser error.*

*Built: `ui/UpdateGate.ts` replaces `ui/UpdateToast.ts`. The toast-covering-
the-character-creation-controls bug is superseded and closed with it.*

*15 Nov 2026: the gate now also comes up as soon as a newer version is known
to exist, before the park starts, saying "Getting it…" while it downloads —
so she can no longer start playing the old park in those seconds (Jim's
iPhone: "refreshed the page a few times and eventually we have it"). If the
download takes more than 20 s, the card says "It is still on its way — here
is your park for now!" and gets out of the way; when the new park has
arrived, the gate comes back as above, unskippable. That stand-down is not a
dismiss: nothing she can press does it, and an update that is ready is still
never optional.*

### The top bar takes too much space (27 July 2026 — queued)

The row of pills across the top of the screen takes up too much room. **Hide
them all behind a single menu button** that expands to show them. The game is
the thing worth looking at; the controls should get out of its way.

**The clock is to be removed entirely** — the family's words: *"the clock icon
isn't even useful so remove it entirely."* Not moved into the menu, removed.

*Notes: the pills are the title, the clock, the backpack, the Cute-o-dex and
the map. The menu button must be big enough for a small finger, must obey the
minimum text size and the root UI scale, and must pick up the rainbow
highlight and pointer cursor for free by being an ordinary button. Opening and
closing it must not leave the game unresponsive — there is prior history of a
panel doing exactly that (the backpack input-lock bug), so the pause/input
state has to be re-derived rather than toggled. The day/night cycle stays; only
its readout goes. If the day counter is judged worth keeping later it can
return inside the menu, but the default is gone.*

### Night is still too dark (27 July 2026 — queued)

Lamp posts helped but **night is still too dark**. Three things, together:

- **More lights** generally, so the park stays readable and cosy after dark
  rather than gloomy. This is a game with no losing in it; night should feel
  magical, not frightening.
- **Strings of lights between the trees.** These must be **procedurally
  generated from wherever the trees actually are**, not hand-placed — the
  park is about to be replanned around a real railway (Decision 4) and the
  trees will move. A hand-authored set of light strings would be thrown away;
  a generated one simply re-strings itself.
- **Fireflies** drifting about at night.

*Notes: the lights should be pooled and instanced — a park full of bulbs is
exactly the sort of thing that lands on the GC-pause suspect list. Fireflies
want a small pool of drifting points that fade in as `nightFactor` rises and
are gone by morning. The string-hanging routine should pick tree pairs by
proximity with a maximum span so it cannot draw a wire across the whole park,
and must keep clear of the railway and of anywhere a child walks.*

### Toilets

The building has cute toilets. When you use one, a **flushing sound** plays,
then a **tap/faucet sound** as you wash your hands at the basin. (Good
manners are part of the game!)

**Privacy, and the roof that covers it (27 July 2026 — built):** you do not
use the toilet from the doorway. **The character walks into the room and
goes in**, and once they are inside **a roof slides over the room so you
cannot see them**. You hear the **flush**. Then, as they move to the basin to
**wash their hands, the roof vanishes again** and you can see them once more.

*Note: this is the game's one moment of deliberate privacy, and it is funny
precisely because the roof is doing the discretion — so the timing carries
it. Roof on before the character is out of sight, not after. The sequence is
walk in > roof covers > flush > roof lifts > wash hands > leave, and the
existing flush and tap sounds slot straight into it.*

*Implementation note: the toilets already have a room region
(`TOILET_ROOM`/`TOILET_DECK` in `world/building/layout.ts`), so the roof is a
lid over that rectangle rather than anything new to place. Fade it rather
than snapping it — the cutaway that hides the floors above already fades, so
match that. Two things must hold: the camera must not end up inside the lid,
and **the player must never be stuck under it** if they walk out early or the
game is saved mid-visit — the roof follows the character's state, so if they
leave the room it lifts, whatever point the sequence had reached. Worth
letting NPCs use it too; a queue outside a covered toilet is funnier than
anything we could script.*

*Built: `world/building/Toilets.ts`. The stand spot moved inside the room —
it used to be a metre outside the front edge, which is why she was using it
from the doorway — and the interact press is now gated on the room rectangle
rather than a radius. The camera is orthographic and 90 units out at 38°, so
it is always far above the lid. NPCs queueing outside is still to do.*

### TWO coasters (28 July 2026 — the family's ruling, in progress)

1. **The Skyride** (the Sky Cruiser, in code and in older notes) — the
   existing solver-grown coaster stays a **passive, serene ride, first
   person**. It gets its own entry stall.

   **Its name is Skyride, everywhere a child can read it** (Jim, 18 Dec
   2026: *"yes, always call it Skyride"*): the station's roof sign, the
   "Ride Skyride" prompt, the map, the loading line, and anything added
   later. Code identifiers and file names (`skyCruiser`, `cruiser*`) keep
   the old name, and `/sky-cruiser` still works, with `/skyride` as a second
   deep link to the same ride.
2. **The Rail Race** — a **second, separate solver-grown coaster** carrying
   the old racer's soul: **hold to accelerate, release to DUCK under
   barriers** strung over the track. Played **third person, camera just
   behind the player's head, so you can see her ducking.** A rival park
   child races the parallel track; not holding while passing under a
   barrier is enough to clear it (the old rule); a bonk is a cosy wobble
   and lost speed, never harm. First home gets confetti; losing costs
   nothing; going again is instant; **winning is a Cute-o-dex deed.** The
   old Rail Racer stall is its entry — the name finally tells the truth.

### The space ferris wheel — leaving it (28 July 2026 — queued)

**Drop "hold still to go home".** The **X button already does the same thing
and is more intuitive.** One obvious way out, not two — and a hold-to-act
gesture is the least discoverable kind for a six-year-old.

*Check whether the same hold-still-to-leave gesture exists on other rides; if
it does, the X button should be the single way out of all of them.*

### The space ferris wheel — remade (28 December 2026)

Jim: *"remodel the ferris wheel around a space theme - cars styled as rockets,
flying saucers, etc, also make them not overlap the circular stricture, and hang
down with realistic physics … when in a car it should still have a transparent
bottom and large windows"*.

- **Eight cars of four kinds** — rocket, flying saucer, ringed planet, moon —
  and she chooses hers. They hang from their bars and swing by real physics.
- **The cars fly.** Near the top hers lets go of the wheel and goes up to space
  by itself, on boosters with fire of particles; part of the way she sees it from
  outside. *"The other cars should also fly up as they get to the top while
  riding the ride"*: so they do, one after another, and each comes back to its
  own bar. Only during the ride; the wheel in the park stays a wheel.
- **Dust** goes past her as she flies, to give *"a sense of speed and movement"*.
- **The sights are large.** Space RiPika, the alien, the nebula of sweets and the
  turtles come one by one up to her front window, *"large enough to see clearly
  and take up a lot of the screen"*, and no words cover them.
- **The pet sits beside her, on one bench.** *"the pet should be sat beside you on
  the bench, not on a funny square platform"* — this takes the place of the low
  chair of 27 July 2026. She sees it with a small turn of the head. The rest of
  her pets ride in her backpack.
- *The look-around directions are confirmed CORRECT; do not disturb them.*

**Its way in, and its keeper (29 December 2026).** Jim: *"The ferris wheel's booth
now is a bit hard to find. Move it out a bit and make it bigger. Also check where
the player comes out after riding"*, and *"The entrance should be integrated with
the ride, but also obvious"*.

- **A gate out on the path**: a rocket ticket booth, a small rocket, and the
  ride's name between them, on the launch pad itself. She walks under the name to
  the target the cars come down to, and gets off right in front of the gate. The
  path that led to nothing beside it is gone.
- **The keeper talks to her.** *"On tapping the new entrance booth. Zoom in on the
  ride keeper talking, introducing it like "welcome to my space ferris wheel, the
  only ferris wheel in the world that goes into SPACE". Over several messages.
  Then they ask "which car style would you like?""*, and *"the player should run
  up to the booth first so the camera can show them both talking"*.
- **After the first time, only the question.** *"Yes shorter version after the
  first time"*: kept in her save, for each character. She has heard it once she
  gets to the question; closed before that, she hears it all next time.
- Then the keeper waves her in, and she walks to the target while her car comes.

*Built: `minigames/ferrisWheel/` and `world/ferrisWheel/`; held by
`check:ferris-cars`, `check:ferris-sights`, `check:gondola-sightline` and
`check:ferris-choice`.*

### The ginormous slide

A **ginormous slide** runs from the very top floor all the way down into the
garden, where you land in a pit of **squishy balls**. If you're too scared to
go alone, a **grown-up can ride down with you**.

**Ball pit physics (family spec, 26 July 2026):** real simple physics —
**AABB-only collision detection, simple forces, MTV-based collision
resolution** — and **at least 4× the original ball count** (190 → 800+).
Balls shove each other aside, pile up, and scatter properly when you land.

### Scenery

- **Wooden walls at various heights** to run around and hide behind
- **Cute pink stone walls**
- **Trees and bushes** dotted everywhere (fewer in Mayhem mode)
- A **wishing fountain** in the garden — toss in a coin and something cute
  happens

## The shops

Money **never runs out** in normal mode. Seven shops:

1. **Toy shop** — cute toys including **RiPika**, the electric yellow mouse,
   and **Biscuit**, a teddy bear wearing a red jumper top with two hearts on
   it (Biscuit joins your parade like any cute thing)
2. **Balloon shop** — three special balloons:
   - A **fire-fighting dalmatian pup**
   - A **small flying corgi** with pink flying glasses — holding it lets you
     jump high and float down slowly!
   - **"Chicken-looter"**, a white and red chicken
3. **Candy floss stand** — pink, blue, and a rare rainbow one that only
   appears sometimes
4. **Ice cream parlour** — silly flavours, triple-decker rainbow cones.
   **Food is eaten, not carried (27 July 2026 — queued, not started):**
   keeping an ice cream in a backpack makes no sense. Buying one should
   **play an eating sound**, **show the 3D ice cream** held for a few
   seconds while the character enjoys it, then it is **gone** — the player
   does not carry it around. It is recorded in the Cute-o-dex as **eaten**,
   so it still counts towards the collection.
   *Applies to the other food too — candy floss and the spooky house's
   candy are the same case. Sits naturally alongside the change making
   rides count towards the dex: the dex becomes a record of what you have
   done and tasted, not only what you own.*
5. **Hat shop** — hats your character actually wears around the park.
   One of them is the **RiPika hat**: a large RiPika head worn on top of
   the wearer's own head.
   *Amended 31 July 2026, at the family's request: built literally — the
   creature's own head model, shrunk — it read as uncanny, "a tiny live
   animal on your head", rather than cute. Both animal hats are now
   **critter caps**: a hat shaped like the animal (ears, a face on the
   front, a peak) rather than a copy of the animal. The original ask is
   left standing above because it is what was asked for and it is what the
   hat still has to say from across the park.*
6. **Sticker & pet shop** — cute stickers and a little pet that follows you.
   Among the pets: a **jiggly ball-shaped puff creature in pastel pink that
   likes to sing** (bursts into little songs with musical notes floating
   up). Available BOTH as a pet (follows you, sings) and as a hat in the
   hat shop (sits on your head, jiggles, occasionally sings). More
   pet-and-hat characters may follow this pattern.
7. **Surprise egg shop** — mystery eggs with a random cute toy inside

### The jet pack (31 July 2026 — Eleri's own ask, built)

In her words: *"add a shop that sells a jet pack, and when you use it your
pet gets one too. Button to use it next to the jump button and then you fly
and control where you fly instead of walking."*

- It is **sold in the toy shop**, and buying one puts it **straight on her
  back** — there is one jet pack, it is the most exciting thing in the shop,
  and she should not have to open a menu to use it.
- **Up and down buttons sit next to the hop button**, and only appear once she
  owns a jet pack and is somewhere she can fly.
- **Tap up to take off, hold up to go up, hold down to come down**, let go of
  both and she floats gently down, touch the ground and she is walking again.
- *Added 31 July 2026 after Jim played it on a desktop and found there was no
  way to see or use flight at all beyond knowing to press a key blind. The
  buttons are on every device now, not only on a phone — and "down" is a real
  button rather than the absence of pressing up, which is the least
  discoverable instruction there is.*
- **The jet pack is an outdoors thing.** It does nothing inside the castle,
  where a floor is 3.6 m below the one above and there is no ceiling to stop
  her going through it. (The roof garden is outdoors, so it works there.)
- **Fly onto the castle's roof and she is on the roof garden**, at the same spot
  of it and still flying if she was; fly out over its battlements and she is back
  in the air beside the castle (Jim, 28 Dec 2026). Without a jet pack the
  battlements still hold her in.
- **Flying works by touch alone**: one finger holds the fly button and another
  on the park steers her, the way it is from her; or tap where to go first, a
  roof or past a battlement too, then hold the button. A mouse does the second.
- **Her whole parade takes off with her**, each one wearing its own jet pack.
- *Jim, 31 December 2026: "allow flying about 3x as high", then "double again":*
  outdoors she flies up to 72 m over whatever is beneath her (over the roof
  garden, 12 m; the flying visitors keep to 12 m).
- *"falling is too fast with the jetpack, make it always on so that it lets down
  gently":* while she wears it and is off the ground it burns: hold hop to climb,
  let go and it lets her down, 2.5 m/s near the ground and faster high up.
  Walking off a roof, a track or a platform lights it too, with nothing pressed;
  a kerb or a stair does not. Rides, slides and the trampoline are as they were.
- *"can fly through the skyride track - should be able to land on it":* what she
  can fly up to is solid: the Skyride's, the Rollercoaster's and the Rail Race's
  tracks, their cars, the big wheel and its cars. A car that comes along moves
  her aside.
- *"moving with jetpack should mean leaning into the direction of travel, not away
  from it and not bobbing about, also, use real physics":* she leans the way she
  flies, up to 30°, the pack pushes her along that lean against her weight and the
  air (`entities/jetpackFlight.ts`), and she drifts to a stop; nothing of the walk
  shows. Her pets and the flying visitors lean too, a wheelchair with its child.
- High up the camera comes in close behind and above her, the park spread below.

*This is squarely a CONTROL RULE feature and it obeys it: steering in the air
is the same code as steering on the ground, so pressing left goes left in the
air exactly as on foot, and nothing anywhere rotates to turn. It obeys the
EXIT RULE's spirit too — letting go always lands her on whatever is really
under her feet, and collision keeps running while she flies (with her height
as the wall clearance the hop already uses), so the spot she comes down on is
always a spot she was allowed to be. Indoors it is a hover rather than a
flight: a castle floor is 3.6 m below the one above and there is no ceiling up
there to stop her.*

*Where it lives: `art/models/jetpack.ts`, `entities/WornJetpack.ts`, the
flight in `entities/Player.ts`, the followers in
`entities/parade/ParadeMember.ts`.*

## The rides

### Space ferris wheel

The ferris wheel goes **all the way up to space**. On the way up you see the
park getting tiny, then the whole **Earth below**. At the top:

- **Twinkling stars, the Moon, and colourful planets**
- A **friendly alien** waves from their flying saucer
- **Space RiPika** floats past the window in a tiny astronaut helmet

At night the wheel lights up before it climbs.

**Jim, 28 December 2026:** *"remodel the ferris wheel around a space theme -
cars styled as rockets, flying saucers, etc, also make them not overlap the
circular stricture, and hang down with realistic physics - free reign to remodel
it from scratch here, when in a car it should still have a transparent bottom
and large windows"*. The hub is a sun, its rays the spokes, the rims two orbits
of stars, the deck a launch pad. The cars are rockets, flying saucers, ringed
planets and crescent moons; each hangs from its bar and swings as a weight does,
and none may touch the wheel, the legs or its neighbours (`check:ferris-cars`).
The wheel stops for each car in turn. **The car she gets into is the one she
rides in**, all windows from her seat, with a glass floor.
And, once he had seen it: *"the cars are a bit small. The look needs to be a bit
less spindly, more substantial, and chunkier on this one"*; then *"The wheel
should be larger and also 2 more cars"*: eight big cars, two of each kind, on
thick rims, rays and legs, under 23 m to the top.

**Her car goes to space, not the wheel** (Jim, the same day): *"I think it needs
to be the car that goes into space, not the whole wheel, it is much more
difficult now than in the old wheel to see the various items in space there's
more obscured"*, and *"the ascent should initially be normal rotation of the
wheel"*. The wheel carries her round to its top at its own pace; there her car
lets go and flies up alone, each kind in its own manner, and the wheel stays in
the park with the other children on it. It comes down onto the same bar and is
carried round to the launch pad (`flight.ts`). In space nothing is round her but
her own car. Every sight must be seen at least as well as before the remodelling,
looking straight ahead, and is named only when it is in front of her
(`check:ferris-sights`).

**She picks her car**: *"When getting on you should be able to choose which kind
of car"*. Four big pictures; the wheel turns to the nearer one of that kind and
she gets into it (`check:ferris-choice`).

## Replan the whole park around a real railway (27 July 2026 — queued;
## ARCHITECT DECISION REQUIRED before any of it is built)

The train currently runs a plain circle around the park edge. Replace it
with a **genuinely interesting route**: it should wind, it should **dive
into tunnels beneath the park's paths** rather than everything politely
avoiding everything else, and it should feel like a railway laid through a
park rather than a ring drawn around one.

**This means redrawing the park map, and that is fine** — every existing
attraction, path, wall and plot may be moved to a new location to make a
good route possible. Treat the current layout as provisional.

Also:

- **The player can no longer walk onto the track.** Use a mix of **visible
  barriers** (fences, hedges, embankments — things that read as "not for
  you") and **invisible walls** where a visible one would spoil the view.
- **The track stays interesting to look at**: statues and items of interest
  dotted along it, per the first-person train ride note below.
- **This ties directly into the rollercoaster rework** (item 30g): that ride
  is also becoming a railed ride running through the real park. The two
  rail systems should be planned **together, once**, not laid out
  independently and then reconciled.

### Why this needs the architect first

ARCHITECTURE-DECISIONS.md Decision 1 already rules on train-versus-coaster:
the train owns the outer band (r ≈ 48–58) at ground level, the coaster the
middle band (r ≈ 15–45) elevated, crossing exactly twice. **This request
supersedes the premise of that decision** — a winding, tunnelled route is
not a band. Decision 1's routing section, its "legible at a glance" argument
(height, territory, speed) and its PR plan all need revisiting.

**The visibility problem is already answered (27 July 2026).** The concern
was that a fixed 38° isometric camera cannot see into a tunnel, so a player
inside one would simply vanish. The family's answer resolves it:

- **The train ride is FIRST PERSON with look-around**, exactly like the
  space ferris wheel — so while you are on the train you *are* the camera.
  Being underground is a feature, not a blackout. Reuse the same
  `RideCamera` mechanism.
- **Where a path crosses the railway, a small bridge carries the path over
  the track** — and a small bridge does not obscure a player walking on it.
  So the crossings work in both directions: the rider sees the bridge pass
  overhead, the walker stays visible.

The architect should still rule on: the new park layout as a whole; both
rail routes together; what happens to the anchor-plot system that every ride
currently registers against; and how much of the existing world generation
survives. It should also fold in the already-queued items that
touch placement: paths to the stations, the spooky house moving to the edge,
and the trackside statues.

## The train needs paths to its stations (27 July 2026 — queued, not started)

The two stations (Sunny Side and Bluebell Halt) sit out at the park edge
with **no paths leading to them** — you have to walk across open grass to
catch the train. Add proper paved paths from the park's existing path
network out to both platforms, in the same style as the rest of the park's
paths, so the stations read as places you are meant to go.

*Engineering note:* the path network is generated in `src/world/paths.ts`
from control points, and other systems read it — the NPC waypoint graph
validates its edges against the finished collision world, and stalls are
placed relative to path spurs. So adding these spurs is not purely
decorative: it should also give NPCs a sensible route to the platforms,
which the train's own NPC-riding behaviour currently has to improvise
(`wanderDriver` steers off-graph to reach the platforms and has stuck
detection precisely because there is no paving to walk).

## The train ride, first person (27 July 2026 — queued, not started)

- **Riding the train switches to FIRST PERSON** for the duration of the
  ride, then back to the normal fixed camera when you get off.
- **Alongside the track**: a range of **statues** and **real-life characters
  from the game** — RiPika, Biscuit, the balloons, the puff, the minis and
  the rest — in various poses, **dancing**, waving, mid-leap. The point is
  that the train ride becomes a little parade of everything you have
  collected or might still find, seen up close as you glide past.

*Engineering note:* the first-person switch should reuse the `RideCamera` +
`Game.cameraOverride` mechanism specified in ARCHITECTURE-DECISIONS.md
Decision 1 for the rollercoaster — one camera abstraction serving both rides
rather than two. Decision 1 also already rules that the park keeps updating
during an in-world ride (unlike a stall mini-game, which freezes it), which
is exactly what this needs: the statues and dancers are part of the living
park, not a separate scene.

## Ride queues (27 July 2026)

Every ride has a **queue area** with NPCs waiting in line — it's what makes
a theme park feel like a theme park.

- **NPCs join the queue as they walk past**, shuffle forward as it moves,
  board when they reach the front, ride, and get off — all at a natural,
  unhurried cadence, so the park always looks busy and alive.
- **The player joins the queue like everyone else** to get on a ride.
- **A fast-forward button** lets the player skip the waiting: press it and
  time speeds up until it's their turn (the same fast-forward idea as the
  tap-stairs climb).

### Space ferris wheel — upgrade (27 July 2026)

- **Gondolas are mostly window**: a light frame with big windows all round,
  so you can see out in every direction rather than through one pane.
- **Look around** while riding: drag to turn the view (like the dodgems
  on-screen joystick), or keys on a keyboard.
- **Events happen in ALL directions**, not just out of one window — turning
  to look around is how you find more of them.
- **New sights**: a **nebula made of sweeties**, and a group of **space
  Bulba-squirt** — a turtle with a plant growing on its back — flying past.
  (Original design, like RiPika: our own creature, not a copy.)

**Queued follow-up (27 July 2026) — after the look-around lands:**

- **Off-screen pointers.** When something is happening outside the current
  view, show a **labelled arrow at the edge of the screen** pointing the way,
  so the player knows which way to turn to see more. (e.g. an arrow reading
  "Alien!" or "Space RiPika" at the screen edge.)
- **A companion rides with you.** Another NPC child joins the ride and sits
  **opposite the player** in the gondola, looking around at the attractions
  in space too — turning their head towards whatever is happening, so the
  ride feels shared rather than solitary.

### Dodgems

Crash the cars into each other and into the **fake wooden tree**. When you
bonk the tree, all at once:

- It **wobbles** about
- **Apples** bonk down and bounce off the cars
- **Leaves** rain down over everyone
- A surprised little **bird** pops out of the top going "TWEET!?"

Other dodgems have cute drivers — sometimes RiPika drives one.

**Steering is wrong in two ways (27 July 2026 — BUG, queued).**

1. **Left and right are inverted.** Confirmed by play: **the ferris wheel
   now reads correctly, the dodgems do not** — so the two rides disagree
   with each other. The ferris wheel was fixed by negating its yaw input
   (three.js turns an object *left* as `rotation.y` increases, so feeding
   screen-space "right" straight into yaw reverses it); the dodgems still
   has the unfixed version of that same mistake. `dodgems/steering.ts` is
   the file the ferris wheel's look control was originally modelled on,
   which is exactly how the error propagated. That control is now
   `core/input/rideLook.ts`, read by `core/RideCamera.ts` — the corrected signs
   are there, in one place, gated by `pnpm run check:ride-camera`. Apply the same correction there, and
   check nothing else copied `steering.ts` before it was fixed.
2. **The car cannot keep turning** — with the keyboard it sticks at a
   minimum and maximum angle instead of rotating freely, so you cannot
   simply drive in a circle.

**Both are superseded by the control rule** at the top of this document:
the dodgems should not be steered by rotation at all. Press a direction and
the car drives that way. Fixing the inversion and the clamp is worth doing
only if the rework is delayed — otherwise go straight to direction-pressing,
which removes both bugs by construction.

**Feedback (27 July 2026) — same fix as the water fight.** The labels in
the middle of the screen cover up too much of the ride. Replace them with
**portraits of the other drivers showing their mood** at the edge of the
HUD, and **do not annotate apple bonks with text** — the wobble, the
falling apples, the leaves and the startled bird already show it in-game.

*Built: the dodgems use the shared `minigames/portraitStrip.ts`, the same
component the water fight uses. `shout()` is gone from `dodgems/hud.ts`
entirely: "Apple bonk!" is deleted outright, "TWEET!? 🐦" is the bonker's
portrait jumping, and "GO!" is the last frame of the 3-2-1 rather than a
banner over it. The one line that is not a reaction — how to drive — is a
quiet pill under the counters. What is left in the middle is the countdown
and the finish card.*

### Water fight garden

A place in the garden for water fights with the other children, using **very
big water guns**. When you splash someone:

- They **giggle and splash back** — the fight gets bigger
- You earn **splash points** and try to beat your best score
- Splashed kids get funny **drippy soaked hair** for a moment
- When lots of water flies, a little **rainbow** appears

**Feedback (27 July 2026) — replace the pop-up messages.** The messages
that pop up during a water fight obscure too much of the game. Instead:

- Show each character's **head at the edge of the HUD** (a row of little
  portraits — the player and every child in the fight).
- When someone gets **splashed, show water on their portrait** (dripping,
  soaked hair) so you can see at a glance who just got got.
- When someone **scores a point, their portrait smiles**.

**Layout feedback (27 July 2026):** the heads and names on the portraits
need to be **bigger**. Place the portraits **down the left and right sides,
half on each side, in landscape**, and **along the top and bottom in
portrait** — never bunched in one corner, and never over the middle of the
play area.

No more pop-ups over the play area.

*Built: `minigames/portraitStrip.ts` (shared with the dodgems) plus the
`.mg-portrait-*` rules in `style.css`. Heads 3rem → 4.25rem, names 1rem →
1.1875rem, and the list split down the middle into two banks — a column down
each side in landscape (name beside the head, inboard), a row top and bottom
in portrait (name underneath). The swap is one
`@media (orientation: portrait)` block and no JavaScript, so turning the
phone rearranges them live. The strip also stopped painting five canvases per
character per game — the expressions are painted once and shared, and the
skin and hair are a CSS gradient — which took it from sixty canvases to five
and is what paid for the bigger heads.*

## The spooky house — it looks like a stall (27 July 2026 — queued, not started)

From the outside the spooky house currently reads as **just another stall**,
which undersells it. Two changes:

1. **Make the building a giant GHOST HEAD** — a big friendly-spooky ghost
   face you walk into, with **a spider sitting on top**. It should be
   unmistakable from across the park, the way the ferris wheel is, not a
   striped booth you could confuse with the rail racer or the dodgems
   kiosk.
2. **Move it further towards the EDGE of the park.** It currently stands on
   the lawn a short walk north-east of the fountain plaza, in the middle of
   everything. Out at the edge suits it better — a spooky house should feel
   slightly set apart.

*Engineering note:* it is registered through the mini-game stall framework
(`src/minigames/stalls.ts`), which builds a standard striped booth prop for
every entry — that is exactly why it looks like a stall. It needs its own
prop, the way the ferris wheel got one, rather than a re-skin of the booth.
When re-placing it, check clearance against the anchor plots, the wall runs
and the seeded tree/bush scatter (an earlier stall placement *looked* clear
on paper and had a bush planted on top of it once the scatter ran), and
against the train's track loop, which now occupies the park edge.

## The spooky house

A **spooky house** attraction (fun-spooky, not scary-scary): inside, a big
scary face appears. **Tap its eye → the eye pops out** (boing!). **Tap its
mouth → water squirts out at YOU** (splashes the screen/player). **Tap the
mouth twice very quickly → CANDY comes pouring out** (collectible sweets).

## The snake room → the Reptile House

Inside the castle there is a **room full of friendly snakes** — smiley,
colourful, wiggly. You can adopt a snake as a **pet** and it appears in
the Cute-o-dex like any cute thing.

**Built as its own building, 2 October 2026.** The castle floor this was
planned for no longer exists (#377/#380 split the castle into three
floors), and Jim asked for a whole reptile house instead: *"many animals,
in a zoo-like format both behind glass and in enclosures without glass
but with walls … snakes, including baby snakes of various sizes and a
stall where you can buy snake-themed things inside. The outside of the
building should be snake-themed too. Inside just one floor but make it
expansive with forking and meandering paths, and lots of cultivated
tropical and otherwise snake-appropriate vegetation."* That is
`src/world/reptileHouse/` (design: `docs/design/REPTILE-HOUSE.md`):
fifteen exhibits, Noodle the python whose tail comes up in the nursery
fourteen metres from her head, twelve baby snakes to adopt from, a stall
called Scales & Tails, and "Sunny", the snake who is the building.
Reached by `/reptile-house` (and `/reptile-house-door` for the outside)
until the park gives the building a plot.

## The Cute-o-dex is where her things are (16 December 2026)

Jim: *"enhance the cute-o-dex - it should be a 3d display of every item you've
collected on a shelf with square spaces, and replacing the backpack icon in the
menu, this should allow use such as wearing the item, ie there is no separate
concept of having an item in backpack vs being in the c-o-d."*

So: the Cute-o-dex is a shelf of square spaces, each thing standing in its own
as its real 3D model (not found yet: its shadow). It takes the backpack's place
in the menu, and `I` opens it. Choose a space and its uses come up — *Wear it!*,
*Come along!*, *Hold it*, *Read it again!*. A thing is either out with her
(worn, held, following) or on her shelf; there is no "in the backpack".
The bag she wears in the park, the things peeking out of it, and her pets
hopping into it on rides (19 Oct ruling) stay. Supersedes the section below.

## You cannot wear things from the backpack (27 July 2026 — BUG, queued; superseded 16 Dec 2026, above)

There is currently **no way to put on a hat, or wear anything, from the
backpack**. Items go in and stay there. Whatever you happen to be wearing
when you buy it is what you wear.

Needed: tapping an item in the backpack should **wear it** (hats, hair
flowers, face paint if it belongs there), and tapping a worn item should
**take it off**. Same for pets and parade members where relevant — the
parade already supports stow/recall by tapping, so the backpack should feel
the same way rather than being a dead end.

*Note for whoever picks this up:* the wearing machinery already exists —
`WornHat`, `WornFlower` and `CarriedItem` all attach things to the player,
and character creation writes a starting hat straight into the worn state.
What is missing is the **UI route from the backpack to those systems**. The
backpack panel is `src/ui/InventoryDrawer.ts`. Mind the close-path
discipline in QA-PLAYBOOK.md — that panel is where the original
input-freeze bug lived.

## Rides count towards the Cute-o-dex (27 July 2026 — queued, not started)

**And things you DO, not only things you ride (27 July 2026).**
**"Climb a tree" should be an aim in the Cute-o-dex** — a thing to
discover and tick off, alongside the rides. That opens the door to a whole
category of little achievements the park already supports but never
rewards: jump in the fountain, get your face painted, ride the ginormous
slide, wear a hat, have a chat with another child, eat an ice cream, pick
a flower, land in the ball pit, wave at RiPika. Each is a `???` until you
manage it.

*Design note: this is the third thing widening what the dex is — owned
objects, then rides, now deeds. It should probably be organised in
sections (Cute Things · Rides · Things To Do) rather than one flat list,
and the completion prize must count all three or it becomes unachievable.*


Riding a ride should **fill in an entry in the Cute-o-dex**, the same way
buying a cute thing does. Ride the dodgems, the space ferris wheel, the
water fight, the ginormous slide, the train, the spooky house, the rail
racer — each one you have ridden gets ticked off; ones you have not are
adorable `???` silhouettes like everything else.

*Design note:* this changes what the Cute-o-dex IS — no longer only a
collection of owned objects, but a record of everything you have *done*.
The completion prize below must therefore count rides too, or it becomes
unachievable by collecting alone. Whoever implements this needs to check
how the dex derives its catalogue (it currently reads the shop catalogue,
with flowers added as a separate section) and give rides their own section
rather than pretending a ride is an inventory item.

## Cute-o-dex completion prize

If the player collects **ALL the items in the Cute-o-dex**, the game shows
a special celebration screen that tells their **mummy or daddy to give
them sweeties in real life**. 🍬

## The park is full of children (NPCs)

**Chatting (27 July 2026):** if the player **stands still**, nearby NPCs
should come over and **chat with them** — approach, turn to face, say
something cute in a little speech bubble, maybe wave or bounce, then
wander off again. Standing still should feel like being noticed, not
like being ignored.

The park should feel **alive and busy**: lots of other children wander it
doing everything the player can do — riding the rides (dodgem drivers,
ferris wheel passengers, slide riders), browsing and buying in shops,
carrying balloons and candy floss, walking pets, splashing in water fights,
hopping about. They're generated cute kids (same character system as the
player, varied colours/hair/hats).

**Jet packs, and going about together (30 December 2026 — built).** Jim:
*"Make some of the NPCs randomly get jet packs, like about 5% and they fly
quickly around the park instead of walking. Secondarily, make the NPCs walk
together, side by side sometimes, and also fly together in their jet packs."*

- About one child in twenty wears the same jet pack she can buy, instead of a
  backpack, and there are always at least two of them (Jim: *"Yes two flying
  around is fine"*). They fly wherever it is far enough to be worth it, over or
  round whatever stands there, and land in the open and walk the last of it.
  Outdoors only.
- Two or three children near each other sometimes go somewhere side by side.
  They wait for each other, go in single file where there is no room, and stop
  for a moment together before they part.
- The ones with jet packs go up together too, one flying over to the other
  first if she is not near.
- `/jetpacks` and `/together` show each straight away.

**Design note for the future:** these NPCs may later be replaced by real
networked players, so their control layer should be cleanly separated
(an NPC is "a character driven by a behaviour script"; a networked player
would be "a character driven by a remote input stream"). Build characters
so the driver is swappable.

## Fairground stalls: mini-games

Dotted around the park are **fun-fair stalls** that open interactive
sub-games. Each mini-game lives in **its own little world** — not the
global park space — usually a 2D-style playfield rendered with the 3D
engine (side-on or similar), so each game can look and play however it
likes. Walk up / tap a stall to play; leaving returns you to the park.

### Mini-game 1: the rail racer

- You ride along a **rail**, racing others.
- **Hold one button to accelerate; let go to coast** — you must release
  at the right moments to get safely past hazards.
- It's a race, but **not too difficult** — cheerful, forgiving, fun.
- Side-view 2D-style world, rendered in 3D, own colours and scenery.

(More stall games to come — the stall system should make adding new
mini-games easy.)

## Collecting cute things

Every cute thing you buy or find:

- **Walks behind you in a little parade** — and they can go on rides with you!
- Or goes in your **backpack**, where they **stick their heads out of the top
  from time to time** to peek around
- Is recorded in the **Cute-o-dex**, a collection book showing what you've
  found and what's still missing. *The book's **Secrets** page holds things
  you have **done** rather than things you own (27 July 2026 — built): they
  are listed in `state/secrets.ts`, count towards the total and the
  completion prize, and show only a silhouette until you happen upon them.*
  *Its **Selfies** page (31 December 2026, Jim: "let's make selfies its own category in the
  cute-o-dex, for selfies taken at different locations and with different things, not as
  secrets") says from the start what each photo is to be of: greyed until taken, in colour
  after. `state/selfies.ts` is the list; "with" something counts only when it can be seen in
  the photo.*
- Can be displayed in **your own bedroom** in the building, arranged on shelves
- You can **carry your favourite** in your hands as you walk

### The axolotl in the fountain (25 December 2026, #1070)

Jim: *"Let's put an axolotl that lives in the fountain in the middle of the lake
and be captured as your pet!"* It swims round the plaza fountain, comes to the
side she is on and peeps over the edge at her. "Invite to join" is offered, as
for the pets on the castle roof. There is only one, so once it is hers the
fountain is empty.

### Sauce on her chips (28 December 2026)

Jim: *"make sauce like ketchup, mayo, spicy sauce 3 bottles to choose from. After
choosing the chips (only option) you can choose one of the three or press "done"
button. Can choose more than one sauce and as many times as you like, adding more.
Then you get the chips with the sauce added on top to eat."*

A squeeze is never refused and never has to be waited for. The later sauce lies on
the earlier, and from the fifth squeeze some runs down the carton. Leaving before she
takes them takes nothing. Every visit opens straight on the carton, bare, with the sauces
beside it.

*"At the chip stall, it can have the sauces on the counter all the time, not only popping
up when needed"* (29 December 2026). Each of the three and the salt has its own place there,
seen from the path too. It is picked up from it, used, and put back.

*"Why is the model of chips with sauce on them that she eats not the same one as was on
the counter?"* It is now: what she eats is the carton she made, every drip and grain where
it landed, and each goes with the chip it lies on. Her chips are one entry in the Cute-o-dex, "Chips", whatever
is on them.

Then, the same day: *"pressing the chips when alongside the sauces should be the option
to take them, with whatever sauce they have on already. If using keyboard, show M for
mayo, K for ketchup, and S for spicy, hitting return takes the chips as they are - also
allow salt to be added, which can be the key A."* So there is no Done: the carton is the
fifth thing on the counter. One press squeezes, shakes or takes, by finger too. The four
letters and Return are the stall's only there; the arrows choose. On a controller X
takes the chips.

*"If they have spicy on them, after eating the character's face should go red, no matter
if anything else is also on them."* Then: *"make the red face effect fill up on the face
per-bite, not at the end of the eating animation"*, and *"add a secret for eating spicy,
aldo make steam come out of her ears as well as the red face"*. Each bite lifts the red
from her chin by its share, and the last one fills it, wherever she
goes (`src/entities/SpicyFace.ts`). Then steam bursts out of both ears
(`src/entities/EarSteam.ts`), and only after that the book opens. Left half way, the red
stays where it had got to, with no steam.

Then: *"change the spicy secret to having to take a selfie with a red face"*. So the red
stays a minute of play, and a photo taken while it is over her mouth or higher finds "Hot
stuff" (on the Selfies page since 31 December: `state/selfies.ts`). Steam lasts as long as before.

### Troublemaker (28 December 2026)

Jim: *"remove all balls from the ballpit is the secret"*. All 1,100, kicked out by her with
the kick she has always had: about three minutes. One squeezed in under the end of the slide
now comes out along the floor, and the grass stops a rolling ball, so what is out lies
still (`src/world/building/BallPit.ts`). The pit is full again once she has gone.

### One thing a visit, at every stall (28 December 2026)

Jim: *"after eating or collecting any item, it should go direct to the cute-o-dex and the
stall experience should be done, the user has to use the stall again if they want more"*.
She has it, wears it, eats it to the end or sees it hatch, and is then let go of before
the counter; taking a thing off is a visit too. What she got sends its small picture to the
book's button, as everywhere ("A find flies to the Cute-o-dex", below). The
counter takes no press until she has let go of the last one (`src/world/StallView.ts`).
The Reptile House's stall is still the older list, which she closes herself.

### A find flies to the Cute-o-dex (31 December 2026)

Jim: *"putting an item into cute-o-dex holds up gameplay a bit too much - let's make it
more like the repeated item entries, where it just animates an icon onto the cute-o-dex
item without a modal, then later the player can go to it to see the item in the cod -
this means we no longer have to show the large 'ta-da' screen"*. (That screen, big over
the whole page until a press, was his of 16 December.)

Whatever she finds, buys, eats or does for the first time flies to the Cute-o-dex's
button as a small picture. The button hops and sparkles and its number goes up as it
lands. Play never stops for it and nothing opens. On a ride or in a game with no such
button on the screen, it flies as soon as the button is back. The book opens at what is
new, and says "New!" over each new thing until she has looked at it. The prize for the
whole book, for every picture book and the arcade's keychain still have their own screens.

### Pets are invited, not caught (25 December 2026, #1085)

Jim: *"Now let's make all pets collected non-forcefully - the player asks them
'do you want to be my pet?' Then they nod. In this the camera should move down to
show them both from the side, and be non-interactive while this is playing.
Change 'collect' to 'invite to join'."*

Every pet is asked the same way, wherever it is: the castle roof, the arcade, the
fountain, the castle's stalls and the Reptile House Nursery. She walks up, they
face each other, she asks, and it always nods yes. What she asks is Jim's second
wording, the same day: *"Do you want to join my adventure?"* Nothing runs away and nothing
is grabbed or trapped. It takes about four seconds, and nothing she presses does
anything until it is over. Toys, keychains and eggs are still collected.

### Other cute features

- **RiPika roams the park** — spot it running around; wave and it bursts into
  confetti sparks
- **Save a selfie** (25 December 2026 — built, #1072) — a photo button at the
  top left: her face, smiling, with her pets jumping into the picture; save it
  to the device or skip
  *She holds the phone that takes it* (28 December 2026): she takes a phone out
  and holds it up at arm's length, the view goes into it and becomes it, and her
  arm is in the picture. Afterwards the view comes back out and she puts it away.
  On a screen of another shape than the photo, black bands come in as the view
  goes in, from the top and bottom or from the sides, so what is seen is the photo
  and her arm never looks long.
- **Rainbow hop** — a rainbow effect radiates out from the player whenever
  they jump
- **Dust cloud when running** (27 July 2026 — built) — little puffs of
  dust kick up behind the player while they run, fading as they settle.
  Only while running, not walking, so running feels different rather than
  just faster. *Note: the pooled, no-allocation particle pattern already
  used by the hop's rainbow ring and the water-fight spray is the one to
  follow — see the GC work, this must not allocate per puff.* *Built:
  `art/effects/dustPuff.ts`, a pool of twelve. Puffs are timed off
  `walkPhase`, so one lands per footfall; "running" is a speed rather than
  the sprint key, so wading with sprint held does not count. It was a Cute-o-dex secret too until Jim
  dropped that on 25 December 2026 ("too easy to collect right away and a bit
  confusing when you get it"); the dust itself stays.*
- **Picking a flower is a little animation** (27 July 2026 — queued, not
  started): the character **bends down** to pick it, then **lifts it up and
  smells it**, with a happy expression, before it goes into the collection.
  Not an instant pop — a small moment worth watching. *Note: the character
  already has an expression system (happy/blink/surprised via face-texture
  swaps) and a limb animator that carries lean, roll and head-lag, so this
  is a pose sequence rather than new machinery. Picking currently fires a
  sparkle and shrinks the flower to the player; the animation should own
  that timing instead, and tap-to-move should not fight it mid-bend.*
- **Flowers grow and can be picked** — flowers on the ground grow
  constantly, slowly but noticeably, up to a limit of objects; new ones
  sprout as others are picked. Tap/walk up to pick a flower, and picked
  flowers can be **worn in your hair**.

## Mayhem mode (for grown-ups)

A difficult mode where you **can die** and **money runs out**.

- **Fewer shops** are open
- **Fewer trees and bushes** — the park feels barer and more serious
- Dangers:
  - **Rough dodgems** — crashes do real damage, drivers get aggressive
  - **Stinging water guns** — the water fight has health at stake
  - **Wobbly space wheel** — the ferris wheel malfunctions; survive the ride
  - **Chicken-looter comes alive** and tries to steal your money
  - **Minis** — small creatures that run up shouting **"MINI ATTACK!"**, grab
    your legs and make it hard to walk
- **When you die:** you respawn, but you drop coins and **Chicken-looter
  steals them** — chase it down to get them back

## Music & sound

- **Happy park music** that changes between the building, garden, and rides
- **Cute creature sounds** — RiPika squeaks, minis chatter, Chicken-looter clucks
- **Ride sounds** — dodgem bumps, water splashes, ferris wheel whooshes
- Rides play **"Entrance of the Gladiators"** (the clown music — public
  domain, we synthesise our own version) and other ride-appropriate tunes

## Build plan (technical)

Rough order of construction, each step playable:

1. **Skeleton** — Vite 8.1 + three.js project, isometric-style camera,
   keyboard + gamepad movement, a walkable test floor
2. **The garden** — terrain, paths, trees/bushes, wooden and pink stone
   walls, wishing fountain, day/night cycle
3. **The building** — floors, glass lift, escalators, stairs, trampoline,
   slide; the ginormous slide + ball pit
4. **Shops & money** — all seven shops, buying, the infinite purse
5. **Collection** — the parade of cute things, backpack peeking, Cute-o-dex,
   bedroom shelves
6. **Rides** — space ferris wheel (with the full space show), dodgems (with
   the tree), water fight garden (with splash points)
7. **Character select** — customisable kid or cute animal, park renaming
8. **Cute extras** — roaming RiPika, balloon powers, photo mode, candy floss
   rarities, surprise eggs
9. **Sound & music** — WebAudio-synthesised tunes and effects
10. **Mayhem mode** — health, finite money, dangers, minis, Chicken-looter
    coin chase
11. **Mobile & PWA** — **PRIORITISED: built immediately after step 3**, as
    the family plays on phones during the day. Tap-to-move touch controls
    (tap a spot to walk there, tap objects to interact) and PWA
    manifest/service worker for full-screen play on phones
12. **Fairground stalls & mini-games** — the stall framework (enter/leave a
    self-contained mini-game world) plus the first game: the one-button
    rail racer

## Design feedback from the family (26 July 2026) — to implement

1. **Bigger heads:** character heads should be roughly **double** their
   current size — more cartoonish. (Updates the ART_DIRECTION proportion
   rules; applies to all characters.)
2. **The world should feel closer:** characters currently read too small
   against the space. Make most items larger / bring the camera closer so
   the scene feels full and near, not a tiny figure in a big empty park.
   Tune by eye against screenshots.
3. **Stairs are a ride, not a challenge:** tapping stairs opens a small
   menu — "Climb" or "Descend". Choosing one auto-walks the character up or
   down while the game speeds up (fast-forward) so they arrive quickly. No
   precise stair movement ever needed.
4. **The building is bigger on the inside** (like many classic games —
   strict physics need not apply): the interior is its OWN space, not
   continuous with the outside world. Enter through the door → transition
   to a roomy interior that can be far larger than the exterior shell.
5. **The top floor is the roof** — actually outdoors, open to the sky.
   Its long grass grows on **one brown patch of earth** and **bends round whoever
   goes through it**: her, her pets, the wild ones. It springs back, sways in the
   wind and rustles, so a pet hidden in it can be seen and heard moving (Jim,
   28 December 2026). It never slows her.
6. **Double-tap to run** — a double-tap sends the character running to the
   destination (single tap walks).
7. **Controls hint hidden by default** — behind a small circular "?"
   button; tap to show/hide. Never permanently on screen.
8. **Tap a sign to read it** — tapping any sign zooms and aligns the camera
   to the sign so it fills the screen; tapping anywhere returns to play.
9. **Name labels: larger and screen-constant** — character name text is too
   small and must NOT shrink when zooming out; size is relative to the
   screen, not the world.
10. **Jump over walls** — the player can jump over walls up to a moderate
    maximum height (clears garden walls when airborne high enough; tall
    walls still block).
11. **Stairs and escalators get side rails** — solid walls you cannot go
    over, so you can't accidentally walk off the sides and fall.
12. **The fountain is jumpable** — you can jump into the middle of the
    fountain, with basic particle splash effects.
13. **The big rides are mini-games** — dodgems, the space ferris wheel and
    the water fight are implemented as mini-games like the Rail Racer
    (own self-contained worlds, entered from their plots in the park).
14. **"What's new" welcome** — on opening the game, a cute welcome panel
    lists what's new in the park since your last visit (kid-friendly
    lines, from a curated whatsnew file shipped with each release).
    **Too much text (28 July 2026, from a photo of the real phone — FIXED):**
    *"This screen needs less text by about half, and clear guidelines to not
    write this much"*, and *"that also doesn't need to repeat the ages yet
    again"*. Every line was rewritten to the BREVITY RULE (1296 characters of
    line text down to 496), the first-visit subtitle lost the credit line and
    now just reads "A few things to try:" — the credit is already on the
    splash, in `index.html` and in the PWA manifest — and `check:brevity`
    stops it growing back. Two overlaps in the same photo went with it: the
    rows were being squashed by flex so their text spilled out of the rounded
    boxes onto the row above (`.whatsnew-row` now has `flex: none`, so the
    list scrolls instead), and the floating "hop" button sat on top of "OK,
    let's go!" — the touch controls now hide whenever anything owns the
    screen, not only while riding.
15. **Upgrade notice** — if a new version deploys while you're playing, a
    gentle in-game notice appears ("A new version of the park is ready!")
    with a tap-to-refresh.
16. **Static camera, no rotation** — replace camera rotation entirely with
    one fixed primary viewing angle; instead, everything in the world must
    be rotated/authored to read clearly from that angle (signs, shops,
    stalls face the camera). Remove Q/R keys and rotate buttons.
17b. **Jumping over a wall sometimes flings the player (27 July 2026 —
    BUG, queued).** Clearing a wall occasionally produces a burst of
    extreme speed. The player should simply land, at ordinary walking or
    running speed, every time.
    *Almost certainly the same root cause as item 17, and the fix for that
    is already in the codebase and known to work: `Collision.resolve()`
    used to correct any overlap in a single frame, and `Player.update()`
    derives velocity from how far `resolve()` just moved the position — so
    a deep correction read back as an enormous velocity, which then got
    integrated forward. The fix was a capped, gentle escort plus a flag
    telling `Player` **not** to re-derive velocity while escorting. The
    likely gap: the airborne / jump-clearance path added later (colliders
    carrying `topHeight`, `resolve()` taking a `clearance` argument) does
    not go through that same escorting guard, so a mid-air correction still
    banks itself as momentum. Check that path specifically rather than
    re-capping speed at the end — clamping the symptom would also clamp
    legitimate movement.*

17. **Fix the "teleport" ejection** — the out-of-bounds/collider push-out
    is far too sensitive and flings the player somewhere else seemingly
    for no reason (e.g. near the fountain). Depenetration must be gentle
    and capped, never a fling.
18. **Day/night only outside** — interiors keep constant cosy lighting;
    the day/night cycle applies only when outdoors. This includes the
    **sun-shadow effect**: no moving sun shadows indoors — interior
    shadows come from fixed interior lights only.
19. **Analogue clock** — replace the time text with a cute analogue clock
    at the top of the screen; tapping it says the time OUT LOUD (speech).
20a. **Novelty shopfronts, concretely (27 July 2026 — queued, not started).**
    The **ice cream parlour** should look like a **giant ice cream** and the
    **balloon shop** like a **giant balloon** — the whole building is the
    thing it sells. Each has **an opening cut into it for the attendant to
    stand in**, so a shopkeeper is framed by a doorway in the cone or the
    balloon rather than standing beside a normal counter. Same treatment for
    the rest as item 20 describes: giant hat on the hat shop, giant egg for
    the surprise eggs, and so on.
    *Note:* the interior work already left a named `getTopperHook()` anchor
    per shop for exactly this, but a topper sitting on a kiosk is not what
    is being asked for here — the **building itself** should be the shape,
    with the counter inside its opening. Whoever takes this should also
    check the interior has the ceiling height for it (the interior PR flagged
    that a tall topper would need more headroom).
20. **Shops are the main feature of their space** — not small side
    attractions. Novelty architecture: each shop is a little building
    shaped like what it sells — the hat shop has a GIANT HAT on top, the
    ice cream parlour is a giant ice-cream-shaped building, the balloon
    shop bulges like balloons, the surprise egg shop is a giant egg, and
    so on. They should dominate their rooms.
21. **Starting pet + pet conversations** — the player starts with a
    RiPika pet (chosen/confirmed at character creation). Tapping a pet
    (or facing it and pressing E) shows a FULL-SCREEN picture of the
    pet's current mood (their face, big) and the pet tells the player
    where they'd like to go next (e.g. "Let's ride the ferris wheel!").
22. **Tree climbing** — go near a tree and you're offered the option to
    climb it; your character's head pops out of the leaves at the top.
    NPCs also climb trees and peek out of the leaves.
23. **No money display when infinite** — in normal mode (money never runs
    out) the HUD simply doesn't show a money pill. It appears only in
    Mayhem, where money is real.
24. **The map** — the player has a map. Outdoors: a full-screen overlay
    of the whole outdoor area over the gameplay. Indoors: shows the
    current building floor-by-floor, up/down changes floor, starting on
    the player's current floor and location.
    Two tabs, Map and List (30 December 2026): each attraction glides from
    its place on the map to its row in one list, A to Z, and back again,
    while the map fades out and in.
25. **The train** — a train rides around the edge of the park with a
    couple of stations. Player AND NPCs can ride it.
26. **DEV badge** — dev-server builds show a large red "DEV" text in the
    bottom-right corner so dev and production are never confused.
27. **Character creation screen** — at the start: choose name (default
    Eleri), hair colour and style, clothes, starting hat, and starting
    pet (RiPika featured as the suggested starter).
    **Two phone bugs (28 July 2026, from a photo of the real device — both
    FIXED):**
    (a) **The name is shown twice** — as a caption under the preview *and* in
    the name input right below it. **Keep the input, drop the caption.**
    *Done: `.charcreate-name-preview` is gone.*
    (b) **The scrolling controls pass behind and around the preview square.**
    The preview is sticky, so as the controls scroll they slide underneath it
    and reappear around its edges, which looks broken. The scrolling pane
    should sit **adjacent to** the preview, not beneath it — the preview needs
    its own column or band that the controls never travel through.
    *Done, and worth recording why it looked so bad: the cream background did
    hide the controls' own pixels, but iOS paints a text field's caret and
    selection handles above all page content, so the name input's handles poked
    out either side of the picture. On a phone the card body is now two
    regions — the preview is a static band across the top and the controls are
    the scroll container below it — so nothing scrolls through the preview's
    space at all. The wide-screen sticky side column is unchanged, because
    there the controls are already a sibling column beside it.*

    **Scrolling is fine; overlap is not (27 July 2026 — the settled rule).**
    The family, seeing controls overlap each other: *"It's ok to scroll, just
    don't scroll while there's screen space available."* So: **use the space
    genuinely available first** — wrap rows, reflow columns — and once the
    screen honestly cannot fit the content, **scrolling is the correct
    answer**. Never contort a layout, shrink text below the minimum, or drop
    content merely to avoid a scrollbar. **Controls overlapping or covering
    each other is always a bug**, at any screen size.

    **It scrolls when it does not need to (27 July 2026 — BUG, queued):**
    the chooser scrolls even when there is plenty of screen to show the
    whole thing at once. **Use the space that is actually available** — on a
    roomy screen everything should be visible without scrolling at all, and
    scrolling should only appear when the screen genuinely cannot fit it.
    *Note: the card is currently capped at `min(760px, 96vw)` wide and
    `min(680px, 92vh)` tall with the body set to `overflow-y: auto`, so it
    refuses to grow into a large window and scrolls instead. Let it use the
    room: widen the card on wide screens and lay the controls out in
    columns rather than one tall stack. Ties into the sticky-preview fix
    (already landed) and the preview framing below — if nothing scrolls,
    stickiness stops mattering on desktop and only earns its keep on a
    phone.*

    **Preview framing (27 July 2026 — BUG + feature, queued):** the hat you
    are choosing is currently **cropped out of the preview** — you cannot
    see the thing you are picking. The preview camera should **follow
    whatever you last changed**:
    - changed a **hat** → zoom in on the **head** and hold there until
      something else changes
    - changed the **pet** → zoom in on the **pet**
    - changed **eye colour** → zoom in on the **face**
    - changed clothes, or nothing recently → pull back to the whole
      character
    Move between framings smoothly rather than snapping, and make sure the
    chosen thing is fully in frame — a tall hat must not clip the top.
    *Note: the preview has its own small scene and camera (disposed on
    close), so this is a camera-target change local to
    `src/ui/CharacterCreation.ts`, not anything to do with the park camera.*

    **Also (27 July 2026):** choose **skin tone** and **eye colour**. The
    preview character should be alive — **blinking and cycling through
    expressions** while you customise them, not a frozen doll.
    *Engine note: the face system already provides eye styles (open,
    closedHappy, archHappy, worried, wide, sly), mouth styles (smile,
    bigSmile, grin, oh, cat, wobble, none) and composed expressions
    (neutral, blink, happy, surprised, sad); `KidOptions` already accepts
    `skin` and `eyeColour`. This is a matter of exposing and using what
    exists, not building a new face system.*
    **NPCs get the same treatment**: varied skin tones and eye colours
    across the crowd, and the same blinking/expression range.
28. **NPCs have names** — every NPC child has a name shown above their
    head exactly like the player's. There is ALWAYS a boy with blonde
    hair and blue eyes called **Ethan** somewhere in the park.
29. **Lamp posts** — night is currently too dark outside. Cute lamp posts
    around paths light up after dark and stay off in the day.
30a. **Signs: REPLACE the zoom entirely (supersedes item 30).** Tapping a
    sign must not trigger anything. Instead: when the player is CLOSE TO
    and FACING a sign, an action button appears labelled **"Read"**.
    Choosing it shows the sign **overlaid full screen with NO transition
    animation** at all. Any dismiss returns instantly.
30b. **Arrive by cat bus** — the game starts with the player arriving on a
    bus themed like a CAT (face on the front, ears, tail), stepping off,
    and walking into the park through an entrance.
    On the way the game says what it is, in six short messages one after
    another, ending "Now go explore!" as the bus reaches the park. Each stays
    up long enough for somebody just learning to read, and the ride is as
    long as they need, about 45 seconds; "Go to the park!" leaves at any
    moment (Jim, 28 December 2026: `src/world/entrance/journeyWords.ts`).
30c. **The castle interior is a separate continuum** — from outside the
    castle, NOTHING of the interior renders at all (the roof is the
    exception: it is genuinely outdoors). Interior and exterior are two
    disconnected worlds, not one building.
30d. **Map tap-to-travel** — pressing any location on the map makes the
    character automatically walk there.
30g. **Rail Racer becomes a REAL in-park ride** (major change): the rails
    are visible all around the park, twisting around the attractions —
    around the castle, around the ferris wheel. NPCs ride it. The ride
    itself switches to FIRST PERSON and takes place on those real rails,
    not in a separate mini-game world.
    **FAMILY DECISION (27 July 2026):** it is a **TWO-TRACK coaster —
    two rails running alongside each other the whole way** — so racing
    is a genuine side-by-side race with no passing loops needed. And
    **first person only**: no bird's-eye escape button, keep it simple.
30i. **Empty backpack looks broken** — with zero items the middle of the
    backpack dialog is invisible/see-through. It must always render as a
    complete panel with no gaps, even when empty (add a friendly empty
    state: "Your backpack is empty — go and find some cute things!").
30h. **Pet stroking** — when viewing a pet's mood, you can pet and stroke
    it to improve its mood.
30f. **Action buttons at rides and shops** — standing next to a ride or
    shop shows a button saying what it does ("Ride", "Enter", "Shop"),
    so it's obvious how to use the place. In keyboard mode the button
    shows the key to press. (Same pattern as the sign "Read" button.)
30e. **Auto-hop small walls** — when walking (especially tap-to-move) the
    character automatically jumps over a low wall if that's the shortest
    path; no need to press jump. Manual jump still works.
30. **Sign tapping is too sensitive and the zoom is jarring** — make sign
    taps harder to trigger by accident (tighter hit target and/or require
    the player to be nearby), and the camera move should be a simple
    LINEAR zoom. With the static camera (item 16), nothing ever faces
    away from the camera, so the sign transition can be greatly
    simplified: straight zoom in, no swooping rotation.
31a. **Escalator steps at least TWICE as big** — current steps are too
    fine and hard to see on smaller screens.
31b. **Arrows on the floor** near escalator tops and bottoms, so it's
    obvious what they are and which way they go.
31c-BUG. **Using the face painting stall CRASHES the game (27 July 2026 —
    P0, live).** It freezes completely at the moment of use. Merged today
    **build-verified only** — the browser was locked, so it was never seen
    running, and this is exactly what the QA sweep exists to catch.
    *First places to look: `createFacePaintOverlay` is called with a 512px
    canvas for the player and 256px per NPC, and the crowd bakes a shared
    face-texture set — a freeze at the moment of use smells like synchronous
    canvas work, or a per-NPC overlay being built for the whole crowd at
    once. The texture budget is already ~4x over, so an allocation storm is
    plausible. Confirm by profiling rather than guessing.*
31c. **Face painting stall** outside in the garden — the player AND NPCs
    visit and get their faces painted in various cute designs.
31d. **Player–NPC collision** — the player and NPCs cannot walk through
    each other.
31h. **Stairs and escalators become a route to discover (27 July 2026 —
    queued, with 31f).** Three changes, all pulling the same way:
    - **Tapping stairs simply ascends or descends** — no Climb/Descend menu
      to choose from, just tap and go the way the stairs lead. (Same
      tap-and-go spirit as the trampolines in 31g.)
    - **On keyboard, simply WALKING ONTO the stairs is enough** to
      transition to the next floor — no tap, no prompt, no button. You walk
      at the stairs and you end up on the floor above (or below). Since each
      floor is its own space (31f), this is a transition between two models
      rather than a climb up a physical ramp.
    - **All stairs are STRAIGHT.** No switchbacks, no turning a corner
      halfway up — a single straight flight, to keep it simple to read and
      simple to walk into.
    - **Never both between the same two floors.** Between any given pair of
      floors there are stairs *or* an escalator, never both. Each connection
      is one thing.
    - **Spread them around the floor, not stacked.** At the moment the
      stairwell and the escalator well sit in the same place on every deck,
      so going up is a matter of standing still and repeating. Scatter the
      connections so the way up from floor two is somewhere else entirely
      from the way up from floor one — **the point is to make finding the
      route up an act of exploration**, which is most of what makes a big
      building fun to be inside.
    *Note:* this depends on 31f. While the floors are one continuous stacked
    space, a stairwell has to be a hole punched through a slab in a fixed
    place; once each floor is its own space, a connection can be anywhere on
    each side and need not line up at all. Do 31f first, or this fights the
    deck-hole invariant in `layout.ts`.

31f. **Each castle floor becomes its OWN space (27 July 2026 — queued;
    needs an architect decision first).** The floors should stop existing
    in one continuous 3D space stacked on top of each other. Each floor is
    its own separate space, the way the interior as a whole is already
    separate from the park. **They do not have to line up with each other** —
    a floor can be any shape or size regardless of the one below it. This is
    the same "bigger on the inside" idea applied one level down.
31g. **Trampolines become tap-and-go (27 July 2026 — queued).** No manual
    fine control: **tap a trampoline and the character walks there and
    bounces up one floor automatically.** One tap, one floor. The current
    version needs you to walk onto the pad and time repeated bounces, which
    is fiddly for a six-year-old. Same spirit as the tap-stairs Climb /
    Descend menu.
    *Note:* this becomes much simpler once 31f lands — with floors as
    separate spaces, "go up one floor" is a transition rather than a
    physical arc that has to clear a hole in a slab.

    **Why 31f needs the architect first** *(historical — this was done as
    Decision 3 / #377 / #380; the floors are now separate spaces and the
    escalators and helter-skelter are gone)*: a great deal at the time assumed
    one continuous interior — the old ground sampler samples the highest walkable
    surface within a step of your feet across all decks, the floor-fader
    hides decks above you for the cutaway view, and the lift, escalators,
    stairs, helter-skelter, ginormous slide and ball pit are all
    built as things that physically span between deck heights. Splitting the
    floors changes what every one of those *is*. It also interacts with the
    just-landed shaft guards and the deck-hole invariant in `layout.ts`. The
    architect should rule on how floors connect, what happens to each
    traversal device, and whether this is one refactor or a staged one,
    before any of it is built.

31i. **From inside, the castle's outer wall still looks like a shopping
    mall (27 July 2026 — queued, not started).** The exterior was rebuilt as
    a palace, but **only the facade** — the interior shell was deliberately
    left untouched, so standing inside you are still surrounded by the old
    mall-style wall. It must use the **new castle appearance**: the same
    stonework, arches, battlements and rose windows, seen from within.
    **Sliced to the current floor plus the floors below it** — you should
    see the castle wall as it exists at your height and beneath you, not the
    whole tower stacked above your head. Goes hand in hand with 31e (the
    interior rooms) and 31f (floors as separate spaces): once a floor is its
    own space, its perimeter wall can be built as exactly the slice of
    castle that belongs at that height.

31e. **The castle INTERIOR must be fairy-tale themed too.** Checked
    27 July 2026: it is not. Inside is a shopping centre — flat deck
    floors with alternating cream/blossom storeys, a floor roundel,
    planter rings and benches. No castle architecture at all. Needed:
    stone-block walls, vaulted or beamed ceilings, arched doorways and
    windows, chandeliers or torch sconces, hanging banners and
    tapestries, a grand staircase, patterned tiled floors, and
    stained-glass windows. The shops stay as they are (their novelty
    fronts are item 20) — this is about the rooms around them.
31. **The building is THE CASTLE** — renamed everywhere user-visible.
    From the outside it must NOT look like stacked floors: continuous
    decorated sides, a palace/castle look (towers, battlement bits,
    flags), since the inside is its own space and need not match the
    outside shape at all.

## Deployment

- **Aim:** the game deploys autonomously and is viewable on Jim's phone
  throughout the day as features are added. The Deploy Manager agent is
  responsible for this end-to-end — there must always be a working live URL.
- Code lives in a **public GitHub repo** (created with `gh`)
- Deploys automatically on merge to `main`, to **Cloudflare Workers**
  (static assets) — or GitHub Pages if that turns out simpler
- After each build milestone, the latest game is deployed to the live URL
