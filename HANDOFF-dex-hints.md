# HANDOFF dex-hints (issue #1066)

1. Repeats show nothing: merged as #1074. Proved by test/store/collect-repeat.test.ts and check:book-reader section 12.
2. Hints (branch feat/dex-hints-2): `hint` is a required field on `ShopItem`, `LibraryBook`, `Secret` and `FLOWER_HINT`.
   `CuteODex.view` brings up an unfound thing too; `DexReveal` greys it with `GreyedOut` (dexCubby.ts), whose shaders
   compile as the book opens. Proved by test/ui/dexHints.test.ts, check:brevity and check:book-reader section 13.
   Deep link: `/cute-o-dex?show=pet.kitten`.
