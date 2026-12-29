import { describe, expect, it } from 'vitest';
import { AT, CLOTH_FLIGHT, flights, MENUS } from '../src/minigames/keebStories/dinner/script.ts';

/** The dinner's timetable holds together, whatever is served: no three.js, no DOM. */
describe("dinner at Keeb-Kerb's", () => {
  it('happens in the order it is written', () => {
    const times = Object.values(AT);
    expect(times).toEqual([...times].sort((a, b) => a - b));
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
