# HANDOFF — thing icons everywhere (fix/thing-icons-everywhere)

Jim, 21 Dec 2026: icons must be pictures of the game's own models, not emoji
(rule of 19 Dec in `src/ui/thingIcon.ts`). Scope: everywhere **except**
`src/ui/DressUpScene.ts` and the `CharacterCreation.ts` tab strip (another
agent's). Keep `IconThing` additions additive; merge main often.

## State

- Worktree `.claude/worktrees/thing-icons`, dev server port 5937 (`--strictPort`).
- Survey scripts (not committed): scratchpad `thing-icons/zones.mts`,
  `thing-icons/shots.mts` (copy into `scripts/` to run so `playwright-core`
  resolves; `ANGLE=metal`; `?seed=1`). Before shots: scratchpad
  `thing-icons/before-*.png`.
- Seed 1 stand points: facePaint 14.8,-9.3 · ferris -37.1,-36 · dodgems
  76.3,43.5 · keychain 7.8,26.3 · waterFight -72.9,37.5 · balloon -32,-54.2 ·
  railRace platform 11.5,-2.1(y),69.2 (needs pos=x,y,z).

## Design

- New `IconThing` kind `model`: `{ kind: 'model', id, build, view? }`. The
  chip's owner (the ride, the room) passes the builder it already imports, so
  `thingIcon.ts` imports no model module and nothing joins the boot set.
- `check:thing-icons` (static, oxc AST): every emoji in `src` is either on the
  commented NOT-A-THING allowlist or in a fallback position (2nd arg of
  `thingIcon`/`thingIconHtml`; `pressAction`/`pressZone` given a thing; an
  object literal with a `thing`; a registered fallback table). Reads of
  `.icon`/`.glyph` must also be fallbacks, pass-throughs or allowlisted.

## Survey (seed 1 + grep of src, non-comment lines)

Thing glyphs to replace (place — glyph — depicts — model):

| place | glyph | depicts | model |
|---|---|---|---|
| Ferris wheel kiosk chip | 🎡 | the ride | its gondola (`createGondola`) |
| Dodgems kiosk chip | 🚗 | a car | dodgem car (`dodgems/car.ts createCar`) |
| Water Fight kiosk chip | 💦 | the ride | tbd: the fight's own model |
| Spooky House stall def | 👻 | the house | spooky candy (its prize) — door-only, no chip shown |
| Rail Race platform chip | 🎢 | the ride | its cart (`createCart`) |
| Face painting chip + hint pill | 🎨 ×2 | face paint | a face-paint design on her face (`facePaint` kind) |
| Keyring rack chip | 🔑 | keyrings | first keyring on the rack (catalogue item) |
| Keyring "Take off the X!" | 🎒 | that keyring | the keyring item |
| Hot-air balloon chip | 🎈 | the balloon | `createHotAirBalloon` |
| Skyride chip | 🚠 | the car | `createCruiserCar` |
| Tree climb chip | 🌳 | the tree | that tree's model |
| Reptile House tail chip | 🐍 | Sunny | the snake building's tail/snake |
| Reptile exhibits ×15 chips | 👋🌈🥚🐍🦎🪵🌳🐢🐊🐸 | each exhibit's animal | `art/models/reptiles.ts`, `snake.ts` |
| Reptile baby snakes ×3 | 🐍 | baby snake | `createSnake` |
| Noodle-o-meter chip | 📏 | the meter | its model |
| Tortoise ride chip | 🐢 | Grandpa Tock | `createTortoise` |
| Library owl / card / secret book / cat / dragon / read | 🦉🪪📕🐈🐉📖 | those | `libraryCreatures.ts`, card + book kinds |
| Arcade Keeb-Kerb "Play", claw "Play" | 🕹️ ×2 | cabinet / claw machine | their models |
| Castle toilets / lift / grown-up / feast ×3 | 🚽🛗🧑🍗🥧🍞 | those | castle assets, `createLiftCar`, kid, `createCastleFeastProp` |
| Hotel breakfast ×3 / TV / painting / toilet / key | 🥣🟫🍯📺🖼️🚽🔑 | those | `createBreakfastBowl`, `createHotelTv`, … |
| Keeb-Kerb HUD berry pill | 🍓 | berry | keeb-kerb berry model |
| Dodgems HUD tree bonks | 🌳 | arena tree | `createWobblyTree` |
| Cute-o-dex book parade | 📕📗📘📙 | each book | already `thing: book` (fallbacks only) |
| Cute-o-dex empty section header | 🧸🐾🎈🍬🍦👒🥚🔑🌷📚 | category | tbd |
| WhatsNew rows (whatsnew.json) | 🔑🚀🎒🎨… | features | tbd |

Kept (not a game thing): ✕ close, 🎮 controller, ◀▶⤴ arrows, ✨ sparkle,
👋 wave/say hi, 🫳 pat, 🦶 kick, 🧘 sit, 💤 sleep, ⬇️ drop, 🌀 inhale/loading,
🌅 next day, 🗺️ map button, 📖 Cute-o-dex pill (UI book), 💰 money, 🔄 retry,
🗑️ delete, 💖 keep, 👍 OK, 🎉, ⭐/☀️/🌙/📅/🕰️ time words, 🚫, 💧 wash off,
📱 real phone, secrets' icons (deeds, per thingIcon header), Keeb-Kerb ability
icons (powers), ⚡ reflex, 💥 bumps, claw prize ⭐ (placeholder until Jim picks
the prize, #825), lift floor discs 🛍️👑🌻 (floors are places).

## PAUSED 21 Dec ~15:00 (Jim: stop all work) — resume state

PR #1026, ready for review (not draft), visible → Jim approves the merge.

**Converted (all wired, committed):** every row of the survey above except the
four PENDING below — stalls/rides (ferris live wheel, dodgem car minus pole,
water gun, rail-race cart, skyride car, balloon), face paint chip + hint,
keyrings, trees, shop chips (pets showcase 🐰), Library (owl, cat, dragon,
secret book, card, books), Reptile House (exhibits picture the animal, babies,
Tock, meter, tail, adoptable), castle (lift doors chip + panel head, toilet,
feast dishes via CASTLE_INTERIOR body, grown-up), hotel (breakfasts, TV,
paintings, toilet, receptionist, suite door), arcade (Keeb-Kerb cabinet, claw
machine), HUDs (Keeb-Kerb berry, dodgems tree, jet-pack hop button). Dead
`AnchorDefinition.glyph` removed.

**Left (PENDING in the check, listed in the PR body as follow-ups):**
creator 🦽 wheelchair choice, creator 🚌/👗 go button, hotel 🪟 "See the view".
Creator `TAB_META` not measured (wardrobe rework owns it).

**Guard:** `scripts/check-thing-icons.mts`, `check:thing-icons` in
`check:shard-1` (step sets vs main: only that added). Proved red: scratchpad
`thing-icons/red.log` (3 fouls) and `red2.log` (2), exit 0 after restore.

**Local gates at 6435c84dc, all exit 0:** tsc, typecheck:test, thing-icons,
cycle-tdz, boot-chunk, hot-path-churn, test:procgen (78 files, 2664 passed).

**Shots:** scratchpad `thing-icons/{before,after}-{facePaint,ferris,dodgems,waterFight}-{portrait,landscape}.png`
(+ `-chip.png` crops); interior galleries `gal-*.png`.

**Not done: the preview.** CI was queued since 14:21 with nothing running
repo-wide. Next command on resume:

    cd .claude/worktrees/thing-icons && git fetch origin main && git merge --no-edit origin/main && git push
    gh pr checks 1026   # wait for CI; then take the newest workers.dev comment
    # load <preview>/spawn?pos=76.3,43.5&seed=1 (dodgems) yourself, then send it with the shots

Dev server killed; no jobs running; lock not held.

## 25 Dec: no emoji anywhere (this supersedes the PENDING/allowlist design above)

- `src/core/icons.ts`: one SVG icon set (78 drawings, palette + ink). `IconName` types every glyph/icon/fallback.
- `check:thing-icons` rewritten: any `\p{Extended_Pictographic}`/FE0F in any string, template, regex, CSS, JSON,
  index.html, whatsnew.json, vite.config.ts fails. No lists. Proved red with a `\u{1F4B0}` escape in Hud.ts.
- Saves keep `InventoryItem.icon` as stored (lossless test); `iconNameOr` maps old emoji when shown.
- Not run: no-WebGL screenshot (stopped on request), full `check`, `test:procgen`, check:brevity/castle (left to CI).
