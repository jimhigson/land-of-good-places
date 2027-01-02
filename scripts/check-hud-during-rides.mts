/**
 * **Is the HUD's top row — and the map button in it — actually off the screen
 * while an attraction has her?** (issue #404)
 *
 * Jim, 30 August 2026: *"There are times when the menu button is not
 * appropriate, nor the map. The menu button should only show during normal
 * gameplay. It should hide during attractions."* The ☰ button itself went on
 * 19 December 2026 (its three things now show all the time as icons); the
 * row it became hides by the same rule.
 *
 * ## What this measures, and what it deliberately does not
 *
 * It builds the **real `ui/Hud.ts`** — not a copy of its rules, not a re-stated
 * assertion about what it ought to do — under `scripts/headless-dom.mjs`, the
 * same stub `check:slide-rider`, `check:bus-journey` and `check:ride-camera`
 * already run their own UI against, then asks the one question a player asks:
 * *walking up the tree from each button, is anything hiding it?* The answer is
 * computed by walking the actual parent chain the `Hud` built with `append`,
 * so an implementation that hides the wrong element, or hides one button but
 * leaves the others showing, fails here — the assertion is about **where the
 * buttons ended up**, not about which setter was called.
 *
 * The map button is the same question one step out. `ui/ParkMap.ts` does not
 * own a button in the HUD's markup; it *finds* the row by name at boot —
 * `container.querySelector('.hud-menu').append(this.button)` — and so does
 * anything added there later. This check mounts a stand-in button by that
 * exact query and asserts it is hidden too, which is the property that makes a
 * *future* button covered without its author knowing this rule exists. If
 * somebody renames the row, or hides the HUD's own buttons one by one instead
 * of the row, that stand-in stays visible and this goes red.
 *
 * **It does not prove `Game` calls the setter.** That wiring is one line in
 * `Game.tick`, and proving it needs a real browser with a real park in it,
 * which the `build` chain has no server to talk to. It is proved instead by
 * `qa:hud-during-rides` (giant slide, helter-skelter and the glass lift,
 * boarded, at phone and desktop widths). That gap is printed on every run
 * below rather than left for somebody to discover, because a green line
 * implying cover it does not give is how the next agent inherits a false
 * belief.
 *
 * **Nor does it prove CSS.** It cannot: there is no layout engine here. That
 * is survivable only because the mechanism chosen is `style.display`, set
 * straight onto the element by `Hud` itself, exactly as the money pill
 * already hides — no stylesheet participates, so there is no rule a later
 * edit could out-specify. If the hide ever moves into a class, this check
 * stops being able to see it and must be replaced by a browser one.
 *
 * ## Proved red
 *
 * `Hud.setMenuAvailable`'s body replaced with `return;` (the shape of "a ride
 * forgot to hide it"): the top row and the stand-in map button both report
 * visible mid-ride, and the two selfie clauses fail with them — 4 assertions,
 * exit 1 (run again on 1 Jan 2027, with no "Next day" pill left in the row).
 */
import { installHeadlessDom, overlayElement } from './headless-dom.mjs';
import { attractionOwnsTheScreen } from '../src/core/attraction.ts';

installHeadlessDom();

// After the DOM, always: `ui/Hud.ts` builds elements in its constructor, and
// `scripts/headless-dom.mjs` is what there is to build them out of. It is the
// same stub `check:slide-rider`, `check:bus-journey` and `check:ride-camera`
// already run their UI against — one owner, extended (element listeners, a
// one-class `querySelector`, `contains`) rather than a second document of this
// file's own, which is exactly the two-definitions trap this repo keeps paying
// for.
const { Hud } = await import('../src/ui/Hud.ts');

/**
 * The player's question, answered off the tree the `Hud` actually built: from
 * this element up to the root, is anything set to `display: none`?
 *
 * Deliberately **not** "did `setMenuAvailable` set a flag". An implementation
 * that hides the wrong element, or hides the button and leaves the drawer's
 * pills up, fails here.
 */
function hiddenByAnAncestor(element: any): boolean {
  for (let at = element; at; at = at.parent) {
    if (at.style?.display === 'none') return true;
  }
  return false;
}

// ------------------------------------------------------------- the assertions

let failures = 0;
function assert(ok: boolean, what: string, detail: string): void {
  if (ok) {
    console.log(`  ok   ${what} — ${detail}`);
    return;
  }
  failures += 1;
  console.log(`  FAIL ${what} — ${detail}`);
}

console.log('check:hud-during-rides — the HUD row and map during attractions (#404)');

// 1. The predicate everything hangs off, both terms and both directions.
console.log('\nthe one owner (core/attraction.ts):');
for (const [riding, miniGameFrozen, expected] of [
  [false, false, false],
  [true, false, true],
  [false, true, true],
  [true, true, true],
] as const) {
  const got = attractionOwnsTheScreen({ riding, miniGameFrozen });
  assert(
    got === expected,
    `riding=${riding} miniGameFrozen=${miniGameFrozen}`,
    `attractionOwnsTheScreen → ${got}, wanted ${expected}`,
  );
}

// 2. The real HUD, with a pill mounted the way `ParkMap` mounts its own.
const root = overlayElement();
const hud = new Hud(root as unknown as HTMLElement);

const row = root.querySelector('.hud-menu');
if (!row) {
  console.error(
    'check:hud-during-rides: no `.hud-menu` in the HUD — `ParkMap` finds its button a home\n' +
      'by that exact class name, so this check cannot stand in for it.',
  );
  process.exit(1);
}
const mapPill = document.createElement('button') as any;
mapPill.className = 'pill pill--icon pill--map';
row.append(mapPill);

// The row itself is what the HUD hides, so the row is what is asked: the purse
// hides itself while it is empty, so it cannot stand in for it.
const purse = row;

console.log('\nwalking about the park (nothing has her):');
assert(!hiddenByAnAncestor(purse), 'top row', 'visible, all the time');
assert(!hiddenByAnAncestor(mapPill), 'map button', 'visible in the row');

// 3. On a ride. This is the assertion the issue asks for.
hud.setMenuAvailable(false);
console.log('\non a ride (an attraction has her):');
assert(
  hiddenByAnAncestor(purse),
  'top row',
  hiddenByAnAncestor(purse)
    ? 'hidden by an ancestor, walking the real parent chain'
    : 'STILL VISIBLE mid-ride — nothing between it and the root is display:none',
);
assert(
  hiddenByAnAncestor(mapPill),
  'map button',
  hiddenByAnAncestor(mapPill)
    ? 'hidden with the row it was mounted into'
    : 'STILL VISIBLE mid-ride — the row it was mounted into is still up',
);

// 4. …and it all comes back. A HUD that hides and never returns is worse than
//    the bug it was fixing.
hud.setMenuAvailable(true);
console.log('\nback on her own two feet:');
assert(!hiddenByAnAncestor(purse), 'top row', 'visible again');
assert(!hiddenByAnAncestor(mapPill), 'map button', 'visible again');

// 5. Where she may take a selfie, on a ride, that button is there by itself (Jim, 30 Dec 2026). What hides the
//    others is one CSS rule on the bar's class, so that is what is asked for here.
hud.mountSelfiePill(() => {});
const selfiePill = root.querySelector('.pill--selfie');
const alone = (): boolean => root.querySelector('.hud-bar--selfie') !== null;
hud.setMenuAvailable(false);
console.log('\non a ride, with a selfie to be had:');
assert(!hiddenByAnAncestor(selfiePill) && alone(), 'selfie button', 'there, and the row marked as for it alone');
hud.setSelfieAvailable(false);
assert(hiddenByAnAncestor(selfiePill) && hiddenByAnAncestor(mapPill) && !alone(), 'with none to be had', 'the whole row is hidden');
hud.setSelfieAvailable(true);
hud.setMenuAvailable(true);
assert(!hiddenByAnAncestor(mapPill) && !alone(), 'back on her feet', 'the whole row is back');

// What this run did not look at — printed every time, pass or fail, and to
// stderr so it is not swallowed by a reporter that only shows failures.
process.stderr.write(
  'check:hud-during-rides coverage note: this drives `ui/Hud.ts` directly. It does NOT prove\n' +
    "that `Game.tick` calls `setMenuAvailable`, and it does NOT prove any CSS — there is no\n" +
    'layout engine here. Those are covered by `qa:hud-during-rides`, a real browser.\n',
);

console.log(`\n${failures === 0 ? 'PASS' : `FAIL — ${failures} assertion(s)`}`);
process.exit(failures === 0 ? 0 : 1);
