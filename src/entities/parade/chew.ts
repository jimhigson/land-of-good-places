/** How a pet's head goes as it eats, radians, down for more: at its bowl, and at Keeb-Kerb's (`minigames/keebStories/share.ts`). */
export function chewNod(seconds: number): number {
  return Math.sin(seconds * 6.1) * 0.09;
}
