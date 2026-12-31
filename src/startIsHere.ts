/**
 * **Everything the start waits for has come**, and what is wanted soon after it
 * (`world/laterParts.ts`). On a first visit the service worker only then begins
 * to store the game (`updateGateSetup.ts`): it asks for every file there is,
 * and on a slow line that was taken from the ones she was waiting for.
 *
 * A leaf: `bootstrap.ts` imports it, before the park's file is here.
 */
let say: () => void;

export const startIsHere = new Promise<void>((resolve) => {
  say = resolve;
});

export function sayStartIsHere(): void {
  say();
}
