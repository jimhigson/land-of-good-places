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

## Done / next

- [ ] model kind in thingIcon
- [ ] wire park stalls → interiors → HUDs
- [ ] check:thing-icons + red proof
- [ ] after screenshots, draft PR, preview link
