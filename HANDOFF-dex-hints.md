# HANDOFF dex-hints (issue #1066), branch feat/dex-hints

1. Repeats show nothing: `store.collect` tells `onCollect` only for a new id; the ×N badge, "Another one!" and
   "Eaten 3!" are gone. Proved by test/store/collect-repeat.test.ts and check:book-reader section 12.
   check:book-reader section 6 was red on main since #1051 (a click now brings a book up front): fixed here.
2. Hints: in progress.
