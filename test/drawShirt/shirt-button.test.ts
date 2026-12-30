import { afterEach, describe, expect, it, vi } from 'vitest';
import { FLAT } from '../../src/art/models/shirtCut.ts';
import { shirtFront } from '../../src/art/models/shirts.ts';

/** A shirt's button once showed the top left quarter of it: the picture was drawn as large as {@link FLAT}, whatever its size. */
describe("the picture on a shirt's button", () => {
  afterEach(() => void vi.unstubAllGlobals());
  it.each([96, 192, 256])('is all of the shirt, %d pixels wide', (px) => {
    const scales: number[][] = [];
    const size = { width: 0, height: 0 };
    const ctx = new Proxy({}, { get: (_, key) => (key === 'scale' ? (...by: number[]) => scales.push(by) : () => {}), set: () => true });
    vi.stubGlobal('Path2D', class { addPath(): void {} });
    vi.stubGlobal('document', { createElement: () => Object.assign(size, { getContext: () => ctx }) });
    shirtFront({ shirt: 'plain', kit: 'redWhite' }, 0xff88aa, 0xff88aa, px);
    expect(size.width).toBe(px);
    expect(scales).toEqual([[px / FLAT.wide, px / FLAT.wide]]);
    expect(size.height / px).toBeCloseTo(FLAT.high / FLAT.wide, 1);
  });
});
