# Handoff: an update keeps her place (fix/update-keeps-place)

Jim: "when the game updates, it abruptly takes the player to a random starting
spot again" — must come back in the same space/room/deck.

## Root causes (measured, 20 Dec 2026)

1. **The park stamp gate** (`main.ts` `continueGame`, `samePark`). A saved
   place is restored only if `place.park === parkStamp()`; the stamp is
   `parkStampOf(layout digest, parkSourceHash)` — the source hash is the import
   closure of everything that builds or judges a park: 716 files, 629 of
   `src/`, plus lockfile. 27 of the last 30 commits on main touched that
   closure, so nearly every deploy drops the place -> DEFAULT_SPAWN (the gate).
   Since #891 every teleport goes through the put-down rule, so the stamp's
   reason ("an old spot may stand inside a new collider") is already covered.
2. **Castle decks never restore** (`Game.ts` `resolveSpawn` whitelist omits
   `castle.*`), and `interiorsToPreload` never loads the castle for a save.
3. **A space that no longer exists** -> DEFAULT_SPAWN, not its building's door.
4. Put-down reach is 4 m; past that she is put at the spot regardless.

## Plan
- SavedPlace gains `seed`; garden place restored when same seed (absent = old
  save = same park). Stamp no longer gates.
- resolveSpawn restores every known space; castle adoption in Building.
- Lost space -> building family's door (wayOut).
- Restore widens the put-down search, then the space's open-area points.
- Flush the save right before any update-driven reload (`updateReload.ts`).
- Proof: scripts/check-update-keeps-place.mts (two builds, B patched).
