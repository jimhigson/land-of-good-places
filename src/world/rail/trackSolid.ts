import { Vector3 } from 'three';
import type { ColliderDesc, Physics } from '../../physics/Physics';
import { railFrameAt, type RailFrame, type RailSampler } from './sweptRail';

/**
 * **A high track as one solid**, for her to land on and walk along with her jet pack — Jim, 31 December 2026: *"can fly
 * through the skyride track - should be able to land on it"*.
 *
 * One joined strip along the very curve the rails are swept and the sleepers laid from ({@link railFrameAt}), so it is
 * wherever the track is drawn: the sleepers' depth and width, closed over the gaps between them, which are narrower than
 * she is, and a ridge along each rail. One collider for the whole track.
 */

export interface TrackSection {
  /** Half a sleeper's length, and its top and underside over the rails' own middle line, metres. */
  readonly halfWidth: number;
  readonly top: number;
  readonly bottom: number;
  /** From one rail's middle to the other's, and a rail's radius. */
  readonly gauge: number;
  readonly railRadius: number;
  /** Metres along the track from one cross-section to the next: short enough that a chord keeps to its tightest bend. */
  readonly step: number;
  /** The stretch of it, metres along: the whole of the closed track without. `to` may be past its end. */
  readonly stretch?: { readonly from: number; readonly to: number };
}

/** The strip along the closed track `sampler` runs. */
export function trackSolid(R: Physics['R'], sampler: RailSampler, section: TrackSection): ColliderDesc {
  const { halfWidth, top, bottom, gauge, railRadius, step } = section;
  const ridge = (side: number): (readonly [number, number])[] =>
    [-1, -0.5, 0.5, 1].map((across) => [(side * gauge) / 2 + across * railRadius, Math.abs(across) === 1 ? top : railRadius] as const);
  // Once round it, side and up: along the top one way, and back underneath.
  const ring = [[-halfWidth, top] as const, ...ridge(-1), ...ridge(1), [halfWidth, top] as const, [halfWidth, bottom] as const, [-halfWidth, bottom] as const];
  const round = ring.length;
  const { from, to } = section.stretch ?? { from: 0, to: sampler.length };
  const links = Math.ceil((to - from) / step);
  // Closed, its last link joins its first.
  const along = section.stretch ? links + 1 : links;
  const vertices = new Float32Array(along * round * 3);
  const index = new Uint32Array(links * round * 6);
  const frame: RailFrame = { position: new Vector3(), forward: new Vector3(), side: new Vector3(), up: new Vector3() };
  const point = new Vector3();
  for (let i = 0; i < along; i += 1) {
    railFrameAt(sampler, (from + (i / links) * (to - from)) % sampler.length, frame);
    ring.forEach(([side, up], k) => {
      point.copy(frame.position).addScaledVector(frame.side, side).addScaledVector(frame.up, up).toArray(vertices, (i * round + k) * 3);
      if (i === links) return;
      const a = i * round + k;
      const b = i * round + ((k + 1) % round);
      const c = ((i + 1) % along) * round + k;
      const d = ((i + 1) % along) * round + ((k + 1) % round);
      // Facing out: `side × up` is forward (`RailFrame`), and the ring goes round it from up to side.
      index.set([a, c, b, b, c, d], a * 6);
    });
  }
  return R.ColliderDesc.trimesh(vertices, index, R.TriMeshFlags.FIX_INTERNAL_EDGES);
}
