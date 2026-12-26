import type { InstancedBufferAttribute, TypedArray } from 'three';

/** Runs of instances to draw together: instances `start[r]` to `start[r] + count[r]`, at `level[r]`. */
export interface InstanceRuns {
  readonly n: number;
  readonly start: Int32Array;
  readonly count: Int32Array;
  readonly level: Uint8Array;
}

/** One attribute's packed copy, and what it was copied from. */
interface Copy {
  readonly array: Float32Array;
  readonly buffer: WebGLBuffer;
  stamp: number;
  version: number;
}

const GL_ARRAY_BUFFER = 0x8892;
const GL_DYNAMIC_DRAW = 0x88e8;

/**
 * **The instances of one mesh that are in the picture, one after another in a
 * buffer of their own**, so that all of them at one level of detail are one
 * draw however many squares of the park they stand in.
 *
 * Copied again only when what is in view changes, or the mesh's own instances
 * do (a bush she brushes against is moved in the mesh's own buffer). The mesh's
 * own buffers are never touched: the sun's shadows are drawn from those.
 */
export class InstancePack {
  /** One run a level, of the packed instances. */
  readonly runs = { n: 0, start: new Int32Array(8), count: new Int32Array(8), level: new Uint8Array(8) };
  private readonly copies = new Map<InstancedBufferAttribute, Copy>();
  /** The runs of the mesh's own that are packed, in the order they are packed in: start and count, two numbers a run. */
  private order: number[] = [];
  private before: number[] = [];
  private stamp = 0;

  /** Lays out `runs`. */
  lay(runs: InstanceRuns): void {
    const last = this.order;
    this.order = this.before;
    this.before = last;
    const out = this.runs;
    out.n = 0;
    this.order.length = 0;
    let at = 0;
    let most = 0;
    for (let r = 0; r < runs.n; r += 1) most = Math.max(most, runs.level[r]!);
    for (let level = 0; level <= most; level += 1) {
      const start = at;
      for (let r = 0; r < runs.n; r += 1) {
        if (runs.level[r] !== level) continue;
        this.order.push(runs.start[r]!, runs.count[r]!);
        at += runs.count[r]!;
      }
      if (at === start) continue;
      out.start[out.n] = start;
      out.count[out.n] = at - start;
      out.level[out.n] = level;
      out.n += 1;
    }
    if (last.length !== this.order.length || this.order.some((v, k) => v !== last[k])) this.stamp += 1;
  }

  /** The card's buffer holding `attribute` packed, brought up to date. */
  buffer(gl: WebGL2RenderingContext, attribute: InstancedBufferAttribute): WebGLBuffer {
    let copy = this.copies.get(attribute);
    const size = attribute.itemSize;
    if (copy === undefined) {
      copy = { array: new Float32Array(attribute.count * size), buffer: gl.createBuffer()!, stamp: -1, version: -1 };
      gl.bindBuffer(GL_ARRAY_BUFFER, copy.buffer);
      gl.bufferData(GL_ARRAY_BUFFER, copy.array.byteLength, GL_DYNAMIC_DRAW);
      this.copies.set(attribute, copy);
    }
    if (copy.stamp !== this.stamp || copy.version !== attribute.version) {
      const from = attribute.array as TypedArray;
      let at = 0;
      for (let k = 0; k < this.order.length; k += 2) {
        const start = this.order[k]! * size;
        const many = this.order[k + 1]! * size;
        copy.array.set(from.subarray(start, start + many), at);
        at += many;
      }
      gl.bindBuffer(GL_ARRAY_BUFFER, copy.buffer);
      gl.bufferSubData(GL_ARRAY_BUFFER, 0, copy.array, 0, at);
      copy.stamp = this.stamp;
      copy.version = attribute.version;
    }
    return copy.buffer;
  }

  dispose(gl: WebGL2RenderingContext | null): void {
    for (const copy of this.copies.values()) gl?.deleteBuffer(copy.buffer);
    this.copies.clear();
  }
}
