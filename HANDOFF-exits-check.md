# check:exits on main, 30 Dec 2026

- Parts red on 7bfd1730f: source list (shard 3), rides (21), next day (22).
- Real fault fixed: stepping out of her wardrobe left her 0.25 m off, because its doors were still solid to queries.
- Pets "left behind" the next day were at the pets' wardrobe (#1281), on purpose. The check now waits for that one pet.
- Proof that it can fail: `EXITS_PROVE=pet-stays-choosing pnpm run check:exits-ends`.
