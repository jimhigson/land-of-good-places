import { describe, expect, it } from 'vitest';
import { AT, CLOTH_FLIGHT, flights, LINES, MENUS } from '../src/minigames/keebDinner/script.ts';

/** The dinner's timetable holds together, whatever is served: no three.js, no DOM. */
describe("dinner at Keeb-Kerb's", () => {
  it('happens in the order it is written, in 20 to 35 seconds', () => {
    const times = Object.values(AT);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(AT.end).toBeGreaterThanOrEqual(20);
    expect(AT.end).toBeLessThanOrEqual(35);
  });

  it('gives her time to read each thing he says, one at a time', () => {
    LINES.forEach(({ from, to, says }, i) => {
      // Half a second to see it, and four words a second.
      expect(to - from, says).toBeGreaterThanOrEqual(0.5 + says.split(' ').length / 4);
      expect(from, says).toBeGreaterThanOrEqual(LINES[i - 1]?.to ?? 0);
    });
    expect(LINES.at(-1)!.to).toBeLessThanOrEqual(AT.end);
  });

  it.each(MENUS.map((menu, i) => [i, menu] as const))('eats all of menu %i, faster and faster, before the cloth', (_, menu) => {
    const dishes = [...menu.round, menu.middle];
    expect(new Set(dishes).size, 'the same dish twice').toBe(dishes.length);
    const going = flights(dishes.length + 1);
    const [taste, ...breath] = going;
    expect(taste!.to).toBeLessThanOrEqual(AT.mmm);
    const gaps = breath.slice(1).map((flight, i) => flight.from - breath[i]!.from);
    for (const [i, gap] of gaps.entries()) if (i > 0) expect(gap, `dish ${i + 3}`).toBeLessThan(gaps[i - 1]!);
    for (const { from, to } of breath) {
      expect(from).toBeGreaterThanOrEqual(AT.breathe);
      expect(to).toBeLessThan(CLOTH_FLIGHT.to);
    }
    expect(CLOTH_FLIGHT.to).toBeLessThanOrEqual(AT.full);
  });
});
