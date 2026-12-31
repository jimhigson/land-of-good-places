import { afterEach, describe, expect, it, vi } from 'vitest';

const REFUSED = 'lgp-tilt-refused';
const OLD = 'lgp-tilt-look';
type Answer = 'granted' | 'denied' | 'throws' | 'none needed' | 'no sensors';

/** One visit to the park on a phone (or, with `mouse`, a computer) whose own box would be given `answer`. */
async function visit(answer: Answer, { kept = {}, mouse = false }: { kept?: Record<string, string>; mouse?: boolean } = {}) {
  vi.resetModules();
  const stored = new Map(Object.entries(kept));
  const page = new EventTarget();
  let asked = 0;
  let now: Answer = answer;
  const requestPermission = async (): Promise<string> => {
    asked += 1;
    if (now === 'throws') throw new DOMException('not a tap', 'NotAllowedError');
    return now;
  };
  vi.stubGlobal(
    'window',
    Object.assign(page, {
      ...(answer === 'no sensors' ? {} : { DeviceOrientationEvent: answer === 'none needed' ? {} : { requestPermission } }),
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
        removeItem: (key: string) => void stored.delete(key),
      },
      matchMedia: () => ({ matches: !mouse }),
    }),
  );
  const { askForOrientationOnFirstGesture, createOrientationLook } = await import('../../src/core/input/deviceOrientationLook');
  askForOrientationOnFirstGesture();
  const look = createOrientationLook();
  return {
    stored,
    asked: () => asked,
    answerNow: (next: Answer) => (now = next),
    async touch(type: string, on: string | null = null) {
      const event = new Event(type);
      Object.defineProperty(event, 'target', { value: { closest: (selector: string) => (on && selector.split(', ').includes(on) ? {} : null) } });
      page.dispatchEvent(event);
      await new Promise((done) => setTimeout(done));
    },
    /** Whether a ride turns with the phone. */
    tilts() {
      for (let i = 0; i < 5; i += 1) page.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 10, beta: 80, gamma: 0 }));
      return look.read(1 / 60) !== null;
    },
  };
}

describe("the phone's own question about its sensors", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is asked once, on the first tap, and yes tilts', async () => {
    const phone = await visit('granted');
    expect(phone.asked()).toBe(0);
    await phone.touch('touchend');
    await phone.touch('click');
    await phone.touch('touchend');
    expect(phone.asked()).toBe(1);
    expect(phone.tilts()).toBe(true);
  });

  it('is asked again next visit after a yes, which an iPhone forgets', async () => {
    const first = await visit('granted');
    await first.touch('click');
    const second = await visit('granted', { kept: Object.fromEntries(first.stored) });
    await second.touch('click');
    expect(second.asked()).toBe(1);
  });

  it('is never asked again after a no', async () => {
    const first = await visit('denied');
    await first.touch('click');
    await first.touch('click');
    expect(first.asked()).toBe(1);
    expect(first.tilts()).toBe(false);
    const second = await visit('granted', { kept: Object.fromEntries(first.stored) });
    await second.touch('click');
    expect(second.asked()).toBe(0);
    expect(second.tilts()).toBe(false);
  });

  it("is asked of somebody who said no to the park's old question", async () => {
    const phone = await visit('granted', { kept: { [OLD]: 'no' } });
    await phone.touch('click');
    expect(phone.asked()).toBe(1);
    expect(phone.stored.has(OLD)).toBe(false);
  });

  it('is not refused by an ask the phone did not count as a tap: the next tap asks', async () => {
    const phone = await visit('throws');
    await phone.touch('touchend');
    expect(phone.stored.has(REFUSED)).toBe(false);
    phone.answerNow('granted');
    await phone.touch('touchend');
    expect(phone.asked()).toBe(2);
    expect(phone.tilts()).toBe(true);
  });

  it('waits for the click on a button, which the box could otherwise swallow', async () => {
    const phone = await visit('granted');
    await phone.touch('touchend', 'button');
    expect(phone.asked()).toBe(0);
    await phone.touch('click', 'button');
    expect(phone.asked()).toBe(1);
  });

  it('does not come up as she goes to type her name', async () => {
    const phone = await visit('granted');
    for (const type of ['touchend', 'click', 'keydown']) await phone.touch(type, 'input');
    expect(phone.asked()).toBe(0);
  });

  it('is not asked on a computer, though Chrome there has one too', async () => {
    const computer = await visit('granted', { mouse: true });
    await computer.touch('click');
    expect(computer.asked()).toBe(0);
  });

  it('is not needed everywhere: those tilt at once, and no sensors is no tilt', async () => {
    expect((await visit('none needed')).tilts()).toBe(true);
    const bare = await visit('no sensors');
    await bare.touch('click');
    expect(bare.tilts()).toBe(false);
  });
});
