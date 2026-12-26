# Mall stalls work like the key ring stand (feat/mall-stalls)

- `src/world/StallView.ts`: the shared piece (shot, lit thing, holding her, her turn, sparkles, ways out). `KeychainShop.ts` and the mall both use it.
- `src/world/building/shops/MallStall.ts`: where each good stands (`ROWS`), its way to her hand, the egg's hatch. Goods come from the catalogue; a shop with more things than places throws at build.
- `goods.ts`: a good joined into a mesh or two. `fitouts.ts`: only what is not for sale.
- `Shopping.stallActions`: what a press does. `ui/ShopPanel.ts` stays for the Reptile House stall and nursery.
- `/castle?stall=<id>` opens looking into a stall.
- Found: `Shops.setVisibleDeck` had no caller since the floors were split, so all seven counters were bare.

To do: look at the other six, stands for the hats, a check that every catalogue item can be taken, draws, checks.
