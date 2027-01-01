/**
 * **The names of the children playing after player one**, for the crowd.
 *
 * Jim, 4 August 2026: *"if the player makes their name any of the canned
 * names, that NPC isn't in the game."* With two children that is either of
 * them: a second child called Eli would otherwise meet the park's own Eli.
 * The crowd is made with the park, before a second child is (`World`, then
 * `Game`), so whoever knows her name says it here first (`Game.ts`, as it
 * starts the park). Nobody, as with one player, until then.
 */
let names: readonly string[] = [];

/** Said once, before the park is built: every child playing but player one, by name. */
export function alsoPlaying(others: readonly (string | null | undefined)[]): void {
  names = others.filter((name): name is string => !!name);
}

/** Whether `name` is the name of a child playing after player one. */
export function isAlsoPlaying(name: string): boolean {
  return names.includes(name);
}
