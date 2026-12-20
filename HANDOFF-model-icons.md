# HANDOFF — model icons (every in-game icon is a picture of our real 3D model)

Branch `feat/model-icons`. Jim, 19 Dec 2026: *"many, many of the icons in the
game do not look like what they represent — from face paint, to ice cream, all
over — use our actual 3d models for all of these."*

## Shared renderer

Branched from **7b527f4d3** on `feat/map-real-icons` (`src/ui/modelIcon.ts`,
`renderModelIcon(renderer, model, { view, size })`). Rebase onto origin/main
once the map PR merges.

`src/ui/thingIcon.ts` is the DOM layer: `thingIcon(thing, fallbackEmoji, size)`
/ `thingIconHtml(...)`. One render per thing per page, kept as a PNG data URL.
Renderer: the game's (`useRendererForIcons` in main.ts after `new Engine`),
or a small own one before the park exists (character creator, welcome back).

## State

- [x] thingIcon.ts + CSS `.thing-icon` (1.25em box, sized by font-size like the emoji)
- [x] ShopPanel rows, shop sign, surprise egg + prize
- [x] FacePaintPanel rows + painting moment (kid head wearing the design)
- [x] CharacterCreation hats, pets, hair styles, glasses, shoes, backpacks
- [x] DexPrize parade (items, flowers, books; Keeb-Kerb prize)
- [x] ContinueOrRestart hat
- [x] Action chips: castle shop counters, keyring stall, Scales & Tails, flowers
- [x] Cute-o-dex section headings (first found thing), spooky candy pill
- [x] `/face-paint` deep link (stand at the stall, picker open)
- [x] PR #968
- [x] CI fixes after de1200e: flat-ok markers in modelIcon.ts, check:exits
      NOT_DRIVEN for the `/face-paint` teleport, chips cache-only while
      walking + chip pictures warmed behind the bus / boot cover
      (`queueIconWarm` in Game.ts, `warmIcons` in the main.ts bus loop)
- [x] run 1 (c777780b7): tsc 2 errors (fixed in 7909509a0), labels 0, build 0,
      shots fine for shop rows, face paint, creator; chip still emoji, dex
      timed out behind the 100% prize popup (script fixed)
- [x] 7909509a0: hair includes the ponytail (root-hung tail gathered with the
      head), face paint open-eyed + 2.5em rows, glasses three-quarter view,
      chip signature includes `hasPicture` so it redraws when a picture lands
- [x] run 2 verify on 7909509a0: tsc 0, check:flat-primitives 0,
      check:labels 0, vite build 0, shots 0. Chip now shows the ice cream,
      face paint rows show painted faces, Swishy Pony shows its tail, the
      100% parade marches models (120 of 120 pictures). Cute-o-dex section
      signs: 11 of 12 are models; the 12th is the secrets 🌟 (no model).
- [x] CI on e475d3c32: all 54 checks pass. Preview:
      https://pr-968-e475d3c-land-of-good-places.blockstack.workers.dev
- [ ] rebase onto main once `feat/map-real-icons` merges (no PR for it yet)

Ice cream stall link: `/castle?deck=0&at=0,-4.76` (stand spot of the
`iceCream` unit, computed with shopLocalToBuilding + SHOP_STAND_Z).
Shots script: `/private/tmp/claude-501/s/721454580087/scratchpad/model-icons/shots.mjs`.

## Survey (where each icon lives → what real model it should come from)

Models that already exist and can be reused:
- every catalogue `ShopItem.model()` (`world/building/shops/catalogue.ts`)
- `shelfModel(ShelfThing)` in `ui/dexShelfModels.ts`: catalogue items, flowers,
  books, the library card (a secret has no model)
- face paint: the kid (`art/models/kid.ts` + `attachFacePaint`) wearing a design

| Surface | Current | Model |
|---|---|---|
| ShopPanel rows (`ui/ShopPanel.ts` `.row-icon`) | emoji `item.icon` | catalogue item model |
| ShopPanel surprise egg + prize | 🥚 + prize emoji | egg item / prize item model |
| FacePaintPanel rows + painting moment | emoji `FACE_PAINT_INFO.glyph` | kid head wearing the design |
| CharacterCreation hat/pet card grid | emoji `item.icon` | catalogue item model |
| DexPrize parade (`PrizeParadeItem`) | emoji | catalogue / flower / book model |
| ContinueOrRestart hat fact | emoji `hat.icon` | hat model |
| Action chips: keychain shop "Buy the X" | `item.icon` | catalogue item model |
| Action chips: castle shop units (🛍️) | emoji | a representative item of what it sells |
| Cute-o-dex section headings | emoji | representative model of the section |
| Spooky house candy pill | 🍬 | `candy.spookyHouse` model |

No model yet (left as emoji): secrets (deeds), money 💰, Keeb-Kerb powers,
verbs on chips (👋 say hi, 🦶 kick, 💤 sleep…), hotel breakfast foods,
banquet foods, CharacterCreation tab glyphs (Skin, Eyes…).

Pure UI controls left alone: ✕, map, next day 🌅, settings, ⭐ replay.
