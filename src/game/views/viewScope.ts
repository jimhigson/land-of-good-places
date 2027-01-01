import type { RenderView } from './RenderView';

/**
 * **Something that is one view's, put right for each picture in turn.** With
 * more than one picture of the park on the screen (`game/render/ParkRender.ts`),
 * whatever is written into the one scene for one camera has to be written
 * again before each picture is drawn, and put back after the last.
 *
 * - `enter(index, view)`: just before anything is chosen or drawn for that
 *   view. `index` is `view.index`: 0 is player one's.
 * - `leave()`: once, after the last view of the frame (or of a warm-up), and
 *   only if a view was entered. It puts everything back as a frame with one
 *   picture finds it: player one's.
 *
 * **Only the split path reaches these.** One picture over the whole canvas
 * never calls `enter` or `leave`, so with one player a scope costs nothing
 * and changes nothing. Whatever a scope flips per view must therefore be
 * right for one player without it.
 */
export interface ViewScope {
  enter(index: number, view: RenderView): void;
  leave(): void;
}

const scopes: ViewScope[] = [];
/** A view has been entered since the last {@link leaveViewScopes}. */
let entered = false;

/**
 * Adds a scope, run after those already added (and left before them). The
 * answer takes it away again: for whatever is built with a second player and
 * dropped with her, and for a test.
 */
export function addViewScope(scope: ViewScope): () => void {
  scopes.push(scope);
  return () => {
    const at = scopes.indexOf(scope);
    if (at >= 0) scopes.splice(at, 1);
  };
}

/** Every scope's `enter` for `view`, in the order they were added. The end of `ParkRender.enter`. */
export function enterViewScopes(view: RenderView): void {
  entered = true;
  for (let i = 0; i < scopes.length; i += 1) scopes[i]!.enter(view.index, view);
}

/**
 * Every scope's `leave`, the last added first, if any view was entered since
 * the last one. The start of `ParkRender.leave`. Every scope is left even if
 * one of them throws, and the first such error is thrown on afterwards.
 */
export function leaveViewScopes(): void {
  if (!entered) return;
  entered = false;
  let failed = false;
  let error: unknown;
  for (let i = scopes.length - 1; i >= 0; i -= 1) {
    try {
      scopes[i]!.leave();
    } catch (thrown) {
      if (!failed) error = thrown;
      failed = true;
    }
  }
  if (failed) throw error;
}
