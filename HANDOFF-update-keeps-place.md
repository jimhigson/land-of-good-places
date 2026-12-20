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

## State (checkpoint)
- Fix committed and pushed: main.ts placeIsInThisPark, Game.restorePlace +
  resolveSpawn, Building.adoptRestoredPlayer, World.doorOfLostSpace,
  interiorsToPreload (castle), updateReload.ts + SaveSystem/updateGateSetup,
  dismount putDown searchReach, check:exits NOT_DRIVEN keys for restorePlace.
- Before-run: KEEP_BUILDS=<scratchpad>/before, builds from commit ba3fefdc5
  (pre-fix game code). Stamps A 31a166488fda58d0, B 4e4d5548bac38a4a.
- After builds: KEEP_BUILDS=<scratchpad>/after-builds (fix code).
- Proof flow is the RELOAD update path (deploy, she reloads, boot gate takes
  B). The mid-play gate cannot be used: `Hud` does `#ui-root.innerHTML = ''`
  and the gate lives in `#ui-root`, so once a game runs the gate is detached —
  and `show()` still swallows the keyboard. Side-found: file an issue, do not fix.
- Machine load ~200: harness timeouts are generous (minutes). Run ONE proof at
  a time.
- Unit test test/store/save-place-carries-forward.test.ts: red on main's
  save.ts (seed dropped), green here.
- PR #995 open. Gate bug filed as #993 (not fixed here).
- Before (scratchpad/before, pre-fix builds): garden, hotel, castle all red, exit 1.
- After (scratchpad/after-head, fresh builds of the rebased head): all green, exit 0.
- CI: `Coplanar faces` is red on main (the same kitten seam and hotel
  BASELINE LOOSE appear on #991 and #992); not from this diff.
- check:exits: left to CI (the local run was stopped; it is a check:* and
  must go through lockf on the shared scratchpad check.lock).
- The shared scratchpad is shared between agents: keep files under
  scratchpad/update-keeps-place/, never at its top level.
