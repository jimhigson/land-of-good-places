import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadModels, modelBytes, modelPart } from '../src/core/modelFile';

/** The browser's side of `modelFile`: the suite's own Node reader is put aside. */
const scope = globalThis as { __LGP_READ_MODEL__?: unknown };
let nodeReader: unknown;
let asked: string[] = [];
let answer: () => Response;

const glb = (): Response => new Response(new Uint32Array([0x46546c67, 2, 12]));

beforeEach(() => {
  nodeReader = scope.__LGP_READ_MODEL__;
  delete scope.__LGP_READ_MODEL__;
  asked = [];
  answer = glb;
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return Promise.resolve(answer());
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  scope.__LGP_READ_MODEL__ = nodeReader;
});

test('a late model is asked for by its plain name, which is what the worker keeps for offline', async () => {
  const part = modelPart('test part', '/assets/late.glb?later');
  await part.load();
  expect(asked).toEqual(['/assets/late.glb']);
  expect(part.loaded?.bytes().byteLength).toBe(12);
});

test('bytes are fetched once, handed over once and then let go of', async () => {
  await Promise.all([loadModels(['/assets/once.glb']), loadModels(['/assets/once.glb'])]);
  expect(asked).toHaveLength(1);
  expect(modelBytes('/assets/once.glb').byteLength).toBe(12);
  expect(() => modelBytes('/assets/once.glb')).toThrow(/read already/);
});

test('a page answered in place of a model is refused, and asking again tries again', async () => {
  vi.useFakeTimers();
  try {
    answer = () => new Response('<!doctype html><title>the park</title>');
    const refused = expect(loadModels(['/assets/gone.glb'])).rejects.toThrow(/not a \.glb/);
    await vi.runAllTimersAsync();
    await refused;
    expect(asked).toHaveLength(2);
    expect(() => modelBytes('/assets/gone.glb')).toThrow(/not here yet/);
    answer = glb;
    await loadModels(['/assets/gone.glb']);
    expect(modelBytes('/assets/gone.glb').byteLength).toBe(12);
  } finally {
    vi.useRealTimers();
  }
});
