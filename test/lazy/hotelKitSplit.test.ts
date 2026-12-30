import { modelBytes } from '../../src/core/modelFile';
import { describe, expect, it } from 'vitest';
import { readGlbParts } from '../../src/art/style/glb';
import hotelOutsideUrl from '../../src/art/assets/hotelOutside.glb?url';
import hotelSharedUrl from '../../src/art/assets/hotelShared.glb?later&url';
import hotelInsideUrl from '../../src/art/assets/hotelInside.glb?url';
import { isHotelBootPart, isHotelSharedPart } from '../../src/art/models/hotelKitSplit';

/**
 * `pnpm run models` cuts `hotel.glb` into a boot kit, an inside kit and one other
 * rooms borrow. The three together must be the authored file, part for part and byte for byte — a part
 * lost, duplicated or garbled by the cut would be furniture missing, doubled or
 * wrong in the hotel, and nothing else reads the cut against its source.
 */
// Node's `fs`, typed by hand: this project deliberately has no Node types
// (`tsconfig.test.json`), the same way `parkChangingSwitches.test.ts` reads files.
const FS = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS)) as { readFileSync(path: string): Uint8Array };

describe('the hotel kit split', () => {
  const whole = readGlbParts(new Uint8Array(fs.readFileSync('src/art/assets/hotel.glb')).buffer);
  const boot = readGlbParts(modelBytes(hotelOutsideUrl));
  const inside = readGlbParts(modelBytes(hotelInsideUrl));
  const shared = readGlbParts(modelBytes(hotelSharedUrl));

  it('puts every authored part in exactly one kit, the one hotelKitSplit names', () => {
    expect(whole.size).toBeGreaterThan(80);
    for (const name of whole.keys()) {
      const inBoot = boot.has(name);
      const kits = [boot, inside, shared].filter((kit) => kit.has(name)).length;
      expect(kits, `${name} is in ${kits} kits`).toBe(1);
      expect(shared.has(name), name).toBe(isHotelSharedPart(name));
      expect(inBoot, name).toBe(isHotelBootPart(name));
    }
    expect(boot.size + inside.size + shared.size).toBe(whole.size);
  });

  it('carries every part over unchanged', () => {
    for (const [name, part] of whole) {
      const cut = boot.get(name) ?? inside.get(name) ?? shared.get(name);
      expect(cut, name).toBeDefined();
      if (!cut) continue;
      expect(cut.position.toArray(), name).toEqual(part.position.toArray());
      expect(cut.quaternion.toArray(), name).toEqual(part.quaternion.toArray());
      expect(Object.keys(cut.geometry.attributes).sort(), name).toEqual(Object.keys(part.geometry.attributes).sort());
      for (const [attribute, value] of Object.entries(part.geometry.attributes)) {
        const other = cut.geometry.getAttribute(attribute);
        expect(Array.from(other.array as ArrayLike<number>), `${name}.${attribute}`).toEqual(Array.from(value.array as ArrayLike<number>));
      }
      expect(Array.from((cut.geometry.index?.array ?? []) as ArrayLike<number>), `${name} index`).toEqual(
        Array.from((part.geometry.index?.array ?? []) as ArrayLike<number>),
      );
    }
  });
});
