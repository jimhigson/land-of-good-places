import { describe, expect, it, vi } from 'vitest';
import { Mesh } from 'three';
import { armSeen, fakePage, standingSelfie } from './selfieOnScreen';

vi.mock('../../src/art/models/selfiePhone', () => ({ createSelfiePhone: () => new Mesh() }));
fakePage();
const { Selfie } = await import('../../src/selfie/Selfie');
const { PHOTO_ASPECT } = await import('../../src/selfie/photoShape');

const UPRIGHT = [[390, 844], [360, 740], [768, 1024]] as const;
const WIDE = [[844, 390], [1280, 800]] as const;
const FRAME = 1 / 40;
/** No longer than her own head is tall, anywhere on the way: 2.4 of it on an upright phone before the bands. */
const LONGEST = 1;

describe('a selfie on an upright phone', () => {
  it("ends as the photo's own shape between black bands, and starts with none", () => {
    for (const [width, height] of UPRIGHT) {
      const { selfie } = standingSelfie(Selfie, { wheelchair: false, facing: 30, aspect: width / height });
      expect(selfie.between).toBe(1);
      let last = 1;
      for (let t = 0; t < 1.5; t += FRAME) {
        selfie.update(FRAME);
        expect(selfie.between).toBeLessThanOrEqual(last);
        last = selfie.between;
      }
      expect(width / (height * selfie.between)).toBeCloseTo(PHOTO_ASPECT, 6);
      // What the lens has between them is what the photo has.
      const { photoLens: lens } = selfie;
      expect(1 / lens.projectionMatrix.elements[0]! / (selfie.between / lens.projectionMatrix.elements[5]!)).toBeCloseTo(PHOTO_ASPECT, 6);
    }
  });

  it('has none on a screen no taller than the photo', () => {
    for (const [width, height] of WIDE) {
      const { selfie } = standingSelfie(Selfie, { wheelchair: false, facing: 30, aspect: width / height });
      for (let t = 0; t < 1.5; t += FRAME) {
        selfie.update(FRAME);
        expect(selfie.between).toBe(1);
      }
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
