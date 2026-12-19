# HANDOFF — model icons (every in-game icon is a picture of our real 3D model)

Branch `feat/model-icons`. Jim, 19 Dec 2026: *"many, many of the icons in the
game do not look like what they represent — from face paint, to ice cream, all
over — use our actual 3d models for all of these."*

## Shared renderer

Must reuse the map engineer's model-to-picture renderer (branch
`feat/map-real-icons`, probably `src/ui/modelIcon.ts`, named in its
`HANDOFF-map-icons.md`). Do not write a second one. Status: not pushed as of
first survey.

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
