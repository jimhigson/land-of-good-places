import { InstancedBufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { InstancePack } from '../../src/world/instancePack';

/** What is in the picture is laid end to end, a level at a time, and sent to the card only when it changes. */
describe('instance pack', () => {
  let sent: number[][] = [];
  const gl = {
    createBuffer: () => ({}),
    deleteBuffer: () => undefined,
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    bufferSubData: (_target: number, _at: number, from: Float32Array, start: number, many: number) => void sent.push([...from.subarray(start, start + many)]),
  } as unknown as WebGL2RenderingContext;
  const runs = (list: readonly (readonly [number, number, number])[]) => ({
    n: list.length,
    start: Int32Array.from(list, (r) => r[0]),
    count: Int32Array.from(list, (r) => r[1]),
    level: Uint8Array.from(list, (r) => r[2]),
  });
  const attribute = new InstancedBufferAttribute(Float32Array.from({ length: 20 }, (_, k) => k), 2);
  const pack = new InstancePack();
  const drawn = (): number[][] => Array.from({ length: pack.runs.n }, (_, r) => [pack.runs.start[r]!, pack.runs.count[r]!, pack.runs.level[r]!]);
  const see = (list: readonly (readonly [number, number, number])[]): number[][] => {
    sent = [];
    pack.lay(runs(list));
    pack.buffer(gl, attribute);
    return sent;
  };

  it('joins the runs of one level into one', () => {
    expect(see([[0, 1, 2], [3, 2, 0], [7, 1, 2]])).toEqual([[6, 7, 8, 9, 0, 1, 14, 15]]);
    expect(drawn()).toEqual([[0, 2, 0], [2, 2, 2]]);
  });

  it('sends nothing while nothing changes', () => {
    expect(see([[0, 1, 2], [3, 2, 0], [7, 1, 2]])).toEqual([]);
  });

  it('sends again when other instances are in view, or one of them is moved', () => {
    expect(see([[1, 1, 0], [4, 1, 0]])).toEqual([[2, 3, 8, 9]]);
    expect(drawn()).toEqual([[0, 2, 0]]);
    attribute.setXY(4, 90, 91);
    attribute.needsUpdate = true;
    expect(see([[1, 1, 0], [4, 1, 0]])).toEqual([[2, 3, 90, 91]]);
  });
});
