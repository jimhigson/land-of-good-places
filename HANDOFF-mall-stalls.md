# Mall stalls work like the key ring stand (feat/mall-stalls)

- `src/world/StallView.ts`: the shared piece (shot, lit thing, holding her, her turn, sparkles, ways out). `KeychainShop.ts` and the mall both use it.
- `src/world/building/shops/MallStall.ts`: where each good stands (`ROWS`), its way to her hand, the egg's hatch. Goods come from the catalogue; a shop with more things than places throws at build.
- `goods.ts`: a good joined into a mesh or two and thinned (hoods are not: their two skins would meet). `fitouts.ts`: only what is not for sale.
- `Shopping.stallActions`: what a press does. `ui/ShopPanel.ts` stays for the Reptile House stall and nursery.
- `/castle?stall=<id>` opens looking into a stall.
- Found: `Shops.setVisibleDeck` had no caller since the floors were split, so all seven counters were bare.

- `StallViewSpec.closeUp`: the goods fill the picture, she is at its edge, and the camera draws back for the hand-over. Her pets are not drawn meanwhile (`Game.tick`).
- `pnpm run check:mall-stalls`: every catalogue item seen, pressed and had, without the panel. `MALL_STALLS_BREAK=lost|off|dead` turns it red.
