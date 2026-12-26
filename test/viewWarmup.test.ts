import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, PerspectiveCamera, Scene, type Material, type WebGLRenderer } from 'three';
import { ViewWarmup } from '../src/core/viewWarmup';

/** A program as three builds it, as far as the warm-up asks: linked or not, used or not, released or not. */
class FakeProgram {
  program: object | undefined = {};
  linked = false;
  firstUses = 0;
  /** three asks the GL; a released program's GL object is gone, and the answer is null for ever. */
  isReady(): boolean | null {
    return this.program === undefined ? null : this.linked;
  }
  getUniforms(): object {
    this.firstUses += 1;
    return {};
  }
  getAttributes(): object {
    return {};
  }
}

/** A renderer that compiles the given materials and keeps each one's programs, by key, as three does. */
function fakeRenderer(materials: readonly Material[], programs: Map<Material, Map<string, FakeProgram>>): WebGLRenderer {
  return {
    compile: () => new Set(materials),
    properties: { get: (material: Material) => (programs.has(material) ? { programs: programs.get(material) } : {}) },
    info: { programs: [] },
    initTexture: () => undefined,
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
  } as unknown as WebGLRenderer;
}

/** A view of two materials, one drawn under two lightings: three programs. */
function view(): { warmup: ViewWarmup; materials: Material[]; programs: Map<Material, Map<string, FakeProgram>>; all: FakeProgram[] } {
  const a: Material = new MeshBasicMaterial();
  const b: Material = new MeshBasicMaterial();
  const materials = [a, b];
  const programs = new Map<Material, Map<string, FakeProgram>>([
    [a, new Map([['park', new FakeProgram()], ['room', new FakeProgram()]])],
    [b, new Map([['room', new FakeProgram()]])],
  ]);
  const warmup = new ViewWarmup(fakeRenderer(materials, programs));
  warmup.begin();
  warmup.addRoots([], new Scene(), new PerspectiveCamera());
  return { warmup, materials, programs, all: [...programs.values()].flatMap((byKey) => [...byKey.values()]) };
}

describe('a cover gives every program of its view its first use, behind it (#861)', () => {
  it('waits for every link, then uses each program once before the view is ready', () => {
    const { warmup, all } = view();
    expect(warmup.step(6)).toBe(false);
    expect(all.map((program) => program.firstUses)).toEqual([0, 0, 0]);
    // Two linked, one not: still nothing used, as a first use before the link would wait for it.
    all[0]!.linked = true;
    all[2]!.linked = true;
    expect(warmup.step(6)).toBe(false);
    expect(all.map((program) => program.firstUses)).toEqual([0, 0, 0]);
    all[1]!.linked = true;
    expect(warmup.step(6)).toBe(true);
    // Every program of each material, the lighting it was not compiled under this time included.
    expect(all.map((program) => program.firstUses)).toEqual([1, 1, 1]);
  });

  it('does not wait out the hold for a material disposed mid-hold', () => {
    const { warmup, materials, programs, all } = view();
    expect(warmup.step(6)).toBe(false);
    // The second material is disposed: three releases its program and forgets its state.
    const gone = all[2]!;
    gone.program = undefined;
    programs.delete(materials[1]!);
    all[0]!.linked = true;
    all[1]!.linked = true;
    expect(warmup.step(6)).toBe(true);
    expect(gone.firstUses).toBe(0);
    expect([all[0]!.firstUses, all[1]!.firstUses]).toEqual([1, 1]);
  });
});
