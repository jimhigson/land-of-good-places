import { describe, expect, it, vi } from 'vitest';
import { MathUtils, Mesh } from 'three';
import { armSeen, fakePage, standingSelfie } from './selfieOnScreen';

vi.mock('../../src/art/models/selfiePhone', () => ({ createSelfiePhone: () => new Mesh() }));
fakePage();
const { Selfie } = await import('../../src/selfie/Selfie');
const { PHOTO_ASPECT } = await import('../../src/selfie/photoShape');

const UPRIGHT = [[390, 844], [360, 740], [768, 1024]] as const;
const WIDE = [[844, 390], [740, 360], [1440, 900], [1280, 800]] as const;
const FRAME = 1 / 40;
/** The photo's own lens, top to bottom, degrees: 1.36 m each way of what it looks at, 1.25 m off. */
const PHOTO_LENS = 94.8;
/** No longer than her own head is tall, anywhere on the way: 2.4 of it on an upright phone before the bands. */
const LONGEST = 1;

describe('a selfie on a screen of another shape than the photo', () => {
  it("ends as the photo's own shape between black bands, and starts with none", () => {
    for (const [width, height] of [...UPRIGHT, ...WIDE]) {
      const { selfie } = standingSelfie(Selfie, { wheelchair: false, facing: 30, aspect: width / height });
      expect(selfie.between).toEqual({ wide: 1, tall: 1 });
      let last = 1;
      for (let t = 0; t < 1.5; t += FRAME) {
        selfie.update(FRAME);
        const { wide, tall } = selfie.between;
        // From the sides on a wide screen, from top and bottom on a tall one, never both.
        expect(width > height ? tall : wide).toBe(1);
        expect(wide * tall).toBeLessThanOrEqual(last);
        last = wide * tall;
      }
      const { wide, tall } = selfie.between;
      expect((width * wide) / (height * tall)).toBeCloseTo(PHOTO_ASPECT, 6);
      // What the lens has between them is the photo: as wide, and as tall.
      const [across, up] = [selfie.photoLens.projectionMatrix.elements[0]!, selfie.photoLens.projectionMatrix.elements[5]!];
      expect(wide / across / (tall / up)).toBeCloseTo(PHOTO_ASPECT, 6);
      expect(MathUtils.radToDeg(2 * Math.atan(tall / up))).toBeCloseTo(PHOTO_LENS, 1);
    }
  });

  it('has none on one of the same shape', () => {
    const { selfie } = standingSelfie(Selfie, { wheelchair: false, facing: 30, aspect: PHOTO_ASPECT });
    for (let t = 0; t < 1.5; t += FRAME) {
      selfie.update(FRAME);
      expect(selfie.between).toEqual({ wide: 1, tall: 1 });
    }
  });

  for (const wheelchair of [false, true]) {
    it(`never has an arm longer than her head is tall${wheelchair ? ', in the wheelchair' : ''}`, () => {
      for (const [width, height] of [...UPRIGHT, ...WIDE]) {
        for (let facing = 0; facing < 360; facing += 45) {
          const { selfie, arm, head } = standingSelfie(Selfie, { wheelchair, facing, aspect: width / height });
          let longest = 0;
          for (let t = 0; t < 1.5; t += FRAME) {
            selfie.update(FRAME);
            longest = Math.max(longest, armSeen(selfie, arm(), head, selfie.between));
          }
          // An arm that was never found would be as short as could be.
          expect(longest).toBeGreaterThan(0.3);
          expect(longest, `${width}x${height}, facing ${facing}`).toBeLessThan(LONGEST);
        }
      }
    });
  }
});
