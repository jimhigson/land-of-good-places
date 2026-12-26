import { afterEach, describe, expect, it, vi } from 'vitest';

/** Boards a ride on a machine that has a tilt permission to ask for, and says whether she is asked. */
async function askedOn(mainPointer: 'finger' | 'mouse'): Promise<boolean> {
  vi.resetModules();
  const DeviceOrientationEvent = { requestPermission: async () => 'granted' };
  vi.stubGlobal('window', {
    DeviceOrientationEvent,
    localStorage: { getItem: () => null, setItem: () => undefined },
    matchMedia: () => ({ matches: mainPointer === 'finger' }),
  });
  const { noteTiltRide, tiltQuestionDue } = await import('../../src/core/input/deviceOrientationLook');
  noteTiltRide();
  return tiltQuestionDue();
}

describe('"Look around by moving your phone?"', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is asked on a phone', async () => {
    expect(await askedOn('finger')).toBe(true);
  });

  it('is not asked on a computer, though Chrome there has the permission too', async () => {
    expect(await askedOn('mouse')).toBe(false);
  });
});
