/**
 * The canonical bridge as the JSON skeleton `art/blend/bridge_shell_build.py`
 * reads — and its hash, which the built model carries so a stale model is
 * refused (`check:bridge-shell`). See `src/world/train/bridgeCanonical.ts`.
 */
import { createHash } from 'node:crypto';
// First, for its own sake: the train's bridge modules import each other in a
// cycle the game enters from the park layout, and so must a script.
import '../../src/world/parkLayout.ts';
import {
  CANONICAL_FRAME,
  CANONICAL_HALF_ACROSS,
  CANONICAL_LENGTH,
  CANONICAL_ROAD_HALF,
  COPING_LIFT,
  TUNNEL_WALL_OFFSET,
  canonicalAlongs,
  canonicalParapetLine,
  canonicalShape,
  canonicalWallArc,
} from '../../src/world/train/bridgeCanonical.ts';
import { ARCH_CLEAR_HALF, BRIDGE_FOUNDATION } from '../../src/world/train/bridgeShape.ts';
import { bendSeams } from '../../src/world/train/bridgeDeform.ts';
import { BRIDGE_ROAD_BED_DROP } from '../../src/world/train/clearance.ts';

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

/** The skeleton, in the shape the build script reads (one bridge, game coordinates, `y` up). */
export function canonicalSkeleton(): Record<string, unknown> & { rings: unknown[]; sha256: string } {
  const shape = canonicalShape();
  const alongs = canonicalAlongs();
  const line = canonicalParapetLine();
  const H = CANONICAL_HALF_ACROSS;
  const R = CANONICAL_ROAD_HALF;
  const across = [-H, -R, 0, R, H];
  const wallArc = canonicalWallArc();
  const { arch } = shape;

  const rings = alongs.map((along) => {
    const p = CANONICAL_FRAME.pointAt(along);
    const at = (c: number): { x: number; z: number } => CANONICAL_FRAME.worldAt(along, c, 0);
    const inTunnel = Math.abs(along) <= TUNNEL_WALL_OFFSET + 1e-9;
    return {
      along: r6(along),
      centre: [r6(at(0).x), r6(at(0).z)],
      acrossDir: [r6(p.acrossX), r6(p.acrossZ)],
      dir: [r6(p.dirX), r6(p.dirZ)],
      surface: across.map((c) => r6(shape.surfaceY(at(c).x, at(c).z, along))),
      ground: across.map(() => 0),
      soffit: inTunnel ? across.map((c) => r6(shape.soffitY(at(c).x, at(c).z, along))) : null,
    };
  });

  // The arch, finely sampled from wall to wall — the part of it that is
  // drawn: the tunnel's side walls stand inside its springing (#813), so the
  // arch springs from the walls' tops.
  const samples: number[][] = [];
  const n = Math.ceil((2 * wallArc) / 0.01);
  for (let i = 0; i <= n; i += 1) {
    const s = -wallArc + (2 * wallArc * i) / n;
    const q = arch.at(s);
    samples.push([r6(s), r6(q.along), r6(q.y), r6(q.normalAlong), r6(q.normalY)]);
  }

  const body = {
    name: 'bridge',
    halfAcross: r6(H),
    roadHalf: r6(R),
    lengthNeg: r6(CANONICAL_LENGTH),
    lengthPos: r6(CANONICAL_LENGTH),
    shift: 0,
    /** Where the opening's sides stand: the tunnel walls, on the fence line. */
    archSpanHalf: r6(TUNNEL_WALL_OFFSET),
    archClearHalf: r6(ARCH_CLEAR_HALF),
    roadBedDrop: BRIDGE_ROAD_BED_DROP,
    foundation: BRIDGE_FOUNDATION,
    copingLift: COPING_LIFT,
    /** Where the model carries extra edges for the bend (`bridgeDeform.ts`'s `bendSeams`). */
    bendSeams: { along: bendSeams().along.map(r6), footingAcross: bendSeams().footingAcross.map(r6) },
    crownY: r6(shape.crownY),
    tangent: { origin: [0, 0, 0], up: [0, 1, 0] },
    arch: {
      crownRise: r6(arch.soffitAt(0)),
      springRise: r6(arch.soffitAt(TUNNEL_WALL_OFFSET)),
      arcHalf: r6(wallArc),
      samples,
    },
    across: across.map(r6),
    parapetLine: alongs.map((along, i) => ({
      along: r6(along),
      top: (line.top[i] as readonly number[]).map(r6),
      surface: r6(shape.surfaceY(along, 0, along)),
    })),
    coped: [line.coped.map((c) => c[0]), line.coped.map((c) => c[1])],
    rings,
  };
  return { ...body, sha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}
