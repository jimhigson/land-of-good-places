/**
 * **What only two players need**, in one chunk of its own
 * (`twoPlayersPart.ts`), so that one child's start pays nothing for it:
 * the second child herself, her menus, her half of the screen, and the
 * picture that is one while they are close.
 *
 * Nothing here may be imported with its value from the game's first files:
 * a type is fine, anything else brings it all back to the start.
 */
export { PlayerHalves } from '../hud/PlayerHalves';
export { PlayerMenus } from '../menus/PlayerMenus';
export { Together } from '../views/Together';
export { controlsOptions, makeSecondPlayer, secondPlayerSave } from './secondPlayer';
export { SessionActions } from './SessionActions';
