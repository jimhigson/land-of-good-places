import { CanvasTexture, type Texture } from 'three';

/**
 * **A painted texture keeps its painter, not its canvas.**
 *
 * A canvas texture used to hold two copies of its picture for the life of the
 * park: the one on the GPU, which is the one drawn, and the canvas it was
 * uploaded from, which nothing reads again. On a phone the second copy costs as
 * much as the first and it is not only the shown ones: every character paints
 * six expressions and shows one. Measured in WebKit at iPhone size on 25
 * December 2026: 277 live canvases, 172 MB, against 50 MB of them on the GPU.
 *
 * So the texture's image is painted when the renderer first asks for it, which
 * is when it uploads it, and the canvas is let go straight afterwards. Asked
 * again — the texture was marked `needsUpdate`, a second renderer draws it, the
 * phone took the GPU away in the background and gave it back — it is painted
 * again. **So a painter must paint the same picture every time**: from fixed
 * numbers, a seeded `Rng`, or state whose every change sets `needsUpdate`.
 *
 * Not for a canvas somebody draws on by hand between uploads (a speech bubble,
 * the claw machine's prize): those own their canvas.
 */
export function paintOnDemand<T extends Texture>(texture: T, paint: () => HTMLCanvasElement, painted: HTMLCanvasElement | null = null): T {
  let canvas = painted;
  Object.defineProperty(texture.source, 'data', {
    configurable: true,
    enumerable: true,
    get: () => (canvas ??= paint()),
    set: (next: HTMLCanvasElement | null) => {
      canvas = next;
    },
  });
  texture.onUpdate = () => {
    // Emptied as well as dropped: its pixels go now rather than at some later
    // garbage collection. The upload has already read them.
    if (canvas) canvas.width = canvas.height = 0;
    canvas = null;
  };
  return texture;
}

/** A {@link paintOnDemand} canvas texture that has not been painted yet. */
export function paintedTexture(paint: () => HTMLCanvasElement): CanvasTexture {
  return paintOnDemand(new CanvasTexture(null as unknown as HTMLCanvasElement), paint);
}
