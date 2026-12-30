import { describe, expect, it } from 'vitest';
import { Color, Vector3 } from 'three';
import { PALETTE } from '../../src/core/palette';
import { photoLight } from '../../src/selfie/phoneLight';
import { petPlace, inTheWay } from '../../src/selfie/Selfie';
import { saveWay, selfieFileName } from '../../src/selfie/savePhoto';

/** The parts of a selfie (#1072) that need no picture; `check:selfie` takes a real one. */
describe('saving a selfie', () => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

  it('is a download everywhere but on the home screen of an iPhone or iPad', () => {
    const way = (userAgent: string, touchPoints: number, installed: boolean) => saveWay({ userAgent, touchPoints, installed, sheetTakesFiles: true });
    expect(way(iPhone, 5, false)).toBe('download');
    expect(way(iPhone, 5, true)).toBe('sheet');
    expect(way(mac, 5, false)).toBe('download');
    expect(way(mac, 5, true)).toBe('sheet'); // an iPad
    expect(way(mac, 0, true)).toBe('download');
    expect(way(android, 5, true)).toBe('download');
    expect(saveWay({ userAgent: iPhone, touchPoints: 5, installed: true, sheetTakesFiles: false })).toBe('download');
  });

  it('names the file for the day, with nothing a file name may not have', () => {
    expect(selfieFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('Land of Good Places selfie 2026-01-02 03.04.05.jpg');
  });
});

describe('the photo', () => {
  it('has a place of its own for each of up to eight pets', () => {
    for (let count = 1; count <= 8; count += 1) {
      const places = Array.from({ length: count }, (_, index) => petPlace(index, count));
      expect(new Set(places.map(String)).size).toBe(count);
    }
  });

  it('has a flash by how dark the place is, never by the colour of her skin, and always outside by night', () => {
    // What each measured on the screen, 30 Dec 2026: by day in her own shade, and in a dim corner of the library.
    for (const [skin, shade, library] of [[PALETTE.skin, 0.1522, 0.0785], [0x5a3825, 0.0209, 0.0069]] as const) {
      const own = new Color(skin);
      expect(photoLight(shade, own, false).flash).toBe(false);
      expect(photoLight(shade, own, false).exposure).toBeGreaterThan(1);
      expect(photoLight(library, own, false)).toEqual({ flash: true, exposure: 1 });
      expect(photoLight(0.9, own, true)).toEqual({ flash: true, exposure: 1 });
      expect(photoLight(0.9, own, false)).toEqual({ flash: false, exposure: 1 });
    }
  });

  it('minds a child in front of her or close behind, and none off to the side or far away', () => {
    const way = new Vector3(0, 0, 1);
    const side = new Vector3(1, 0, 0);
    const minds = (x: number, z: number): number => inTheWay(new Vector3(x, 0, z), way, side, 2.1);
    expect(minds(0.2, 1)).toBeGreaterThan(minds(1, -0.8));
    expect(minds(1, -0.8)).toBeGreaterThan(minds(1, -2.5));
    expect(minds(1, -2.5)).toBeGreaterThan(0);
    expect(minds(4, -0.8)).toBe(0);
    expect(minds(1, -5)).toBe(0);
    expect(minds(0, 3)).toBe(0);
    // Where the phone would be, and just past it: it would be held out into her hair.
    expect(minds(0, 2.1)).toBe(minds(0.2, 1));
    expect(minds(0.3, 2.6)).toBe(minds(0.2, 1));
  });
});
