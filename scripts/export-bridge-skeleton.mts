/**
 * **A park's railway bridges, as the numbers Blender builds them from.**
 *
 *   LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
 *     scripts/export-bridge-skeleton.mts art/blend/bridge_shell/seed-5.skeleton.json
 *
 * Phase 1 of the one-shell bridge (`HANDOFF-bridge-blender.md`): Blender
 * authors the masonry, but **the game stays the one owner of every number a
 * child can stand on or bump into** — the road, the parapet tops the colliders
 * stop at, the tunnel's soffit and abutments, the footprint. So nothing here
 * re-derives a bridge. It builds the real park headlessly and *asks the built
 * bridge*:
 *
 * - the plan frame from the park file's own decision (`footprintFromDecision`,
 *   the one constructor `bridges.ts` uses);
 * - the walk surface from `Bridge.heightAt`, the soffit from `Bridge.soffitYAt`;
 * - the parapet top line and where the coping is laid **off the drawn meshes**
 *   (`wallTop`'s ring vertices, `coping`'s stones) — the line the colliders
 *   are cut from (`ShellGeometry.parapetLine`), measured rather than restated;
 * - the colliders themselves (`guardRails`, `vaults`), so the Blender side can
 *   prove its mesh agrees with them instead of promising it.
 *
 * World coordinates throughout: game `(x, y, z)`, `y` up.
 */
import './headless-canvas.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: export-bridge-skeleton.mts <out.json>');

const { buildHeadlessPark } = await import('./park-harness.mts');
const { terrainHeight } = await import('../src/world/terrain.ts');
const { offeredParkFile } = await import('../src/world/prebuilt/parkFileStore.ts');
const { readBridges } = await import('../src/world/prebuilt/parkFile.ts');
const { footprintFromDecision, parapetReachFor } = await import('../src/world/train/bridgeFootprint.ts');
const { buildBridges, bridgeGroupName, ARCH_SPAN_HALF, ARCH_CLEAR_HALF } = await import('../src/world/train/bridges.ts');
const { archCurve } = await import('../src/world/train/bridgeStonework.ts');
const { BRIDGE_ROAD_BED_DROP, BRIDGE_DECK_DEPTH } = await import('../src/world/train/clearance.ts');
const { Geo, altitude, scratchGeo } = await import('../src/world/geo/index.ts');
const { COPING_HEIGHT, COPING_SINK } = await import('../src/art/models/bridgeStones.ts');
const { PARK_SEED_ASKED } = await import('../src/world/parkManifest.ts');

const park = buildHeadlessPark();
const train = park.world.train as unknown as {
  route: Parameters<typeof buildBridges>[0];
  crossings: Parameters<typeof buildBridges>[1];
  group: Object3D;
};
const file = offeredParkFile();
if (!file) throw new Error('export-bridge-skeleton: no park file was offered — this tool reads a prebuilt park only');
const decisions = readBridges(file);
// The colliders exactly as `ParkTrain` registered them: rebuilt from the same
// park file, so the search never runs (the `real` query is never consulted).
// `decideBridgeFootprints` reads every decision from the file and never asks
// the real-world query, so an empty one is honest here (and would throw on use).
const rebuilt = buildBridges(train.route, train.crossings, {} as Parameters<typeof buildBridges>[2]);

const bridgesGroup = train.group.getObjectByName('railway-bridges');
if (!bridgesGroup) throw new Error('export-bridge-skeleton: no railway-bridges group in the built park');
bridgesGroup.updateMatrixWorld(true);

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

function worldPositions(mesh: Mesh): Vector3[] {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  const out: Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) out.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  return out;
}

const bridges = train.crossings.map((crossing, index) => {
  const decision = decisions[index];
  if (!decision) throw new Error(`export-bridge-skeleton: crossing ${index} has no bridge decision`);
  const footprint = footprintFromDecision(crossing, decision);
  const { frame, shift, halfAcross, roadHalf } = footprint;
  const lengthPos = parapetReachFor(footprint.rampRunPos);
  const lengthNeg = parapetReachFor(footprint.rampRunNeg);
  const bridge = rebuilt.bridges[index]!;
  const name = bridgeGroupName(crossing.railDistance);
  const group = bridgesGroup.getObjectByName(name);
  if (!group) throw new Error(`export-bridge-skeleton: no built group ${name}`);

  // --- the parapet line the shell drew, off `wallTop`'s ring vertices -------
  // `buildShellGeometry` writes four coping-strip vertices per ring: the outer
  // top on side +1 and -1, then the inner top on each. The outer pair is the
  // drawn wall top, which is what `parapetLine` (and so every collider) holds.
  const wallTop = group.getObjectByName('wallTop') as Mesh | undefined;
  if (!wallTop) throw new Error(`export-bridge-skeleton: ${name} has no wallTop`);
  const tops = worldPositions(wallTop);
  if (tops.length % 4 !== 0) throw new Error(`export-bridge-skeleton: ${name} wallTop has ${tops.length} vertices, not 4 per ring`);
  const parapetLine: { along: number; top: [number, number]; surface: number }[] = [];
  for (let k = 0; k < tops.length; k += 4) {
    const plus = tops[k]!;
    const minus = tops[k + 1]!;
    const along = (frame.project(plus.x, plus.z, shift).along + frame.project(minus.x, minus.z, shift).along) / 2;
    const centre = frame.worldAt(along, 0, shift);
    parapetLine.push({ along: r6(along), top: [r6(plus.y), r6(minus.y)], surface: r6(bridge.heightAt(centre.x, centre.z)) });
  }

  // --- which ring-to-ring stretches carry a coping stone, off `coping` -------
  // A stretch is coped when the drawn coping run has a stone on it; measured
  // from the stones themselves, so the test `buildCopingRun` makes is never
  // restated here.
  const copingMesh = group.getObjectByName('coping') as Mesh | undefined;
  const copingAlongs: [number[], number[]] = [[], []];
  if (copingMesh) {
    for (const p of worldPositions(copingMesh)) {
      const q = frame.project(p.x, p.z, shift);
      copingAlongs[q.across >= 0 ? 0 : 1].push(q.along);
    }
  }
  const coped: [boolean[], boolean[]] = [[], []];
  for (let k = 0; k + 1 < parapetLine.length; k += 1) {
    const a = parapetLine[k]!.along;
    const b = parapetLine[k + 1]!.along;
    // A stone is laid on exactly one stretch, inset from both rings by half a
    // joint; its neighbours' vertices lie past the rings.
    for (const side of [0, 1] as const) {
      coped[side].push(copingAlongs[side].some((u) => u > a + 0.01 && u < b - 0.01));
    }
  }

  // --- dense rings: everything Blender needs at one `along` ------------------
  // At every drawn ring (so the top line bends exactly where the collider's
  // does) and finely through the arch (so the soffit is the curve, not a
  // chord of it).
  const arch = archCurve(ARCH_CLEAR_HALF, ARCH_SPAN_HALF, 0);
  const alongSet = new Set<number>(parapetLine.map((r) => r.along));
  const ARCH_STEP = 0.05;
  for (let s = -arch.arcHalf; s <= arch.arcHalf + 1e-9; s += arch.arcHalf / Math.ceil(arch.arcHalf / ARCH_STEP)) {
    alongSet.add(r6(arch.at(s).along));
  }
  for (const a of [-ARCH_SPAN_HALF, ARCH_SPAN_HALF, -ARCH_CLEAR_HALF, ARCH_CLEAR_HALF, 0]) alongSet.add(a);
  const alongs = [...alongSet].filter((a) => a >= -lengthNeg - 1e-6 && a <= lengthPos + 1e-6).sort((p, q) => p - q);
  const deduped: number[] = [];
  for (const a of alongs) if (deduped.length === 0 || a - deduped[deduped.length - 1]! > 1e-4) deduped.push(a);

  const ACROSS = [-halfAcross, -roadHalf, 0, roadHalf, halfAcross];

  // --- the soffit, at the springing included ---------------------------------
  // `Bridge.soffitYAt` answers strictly inside the opening, through
  // `SpineFrame.project`, so it cannot be asked *at* the springing (where the
  // arch is vertical and a hair of `along` is centimetres of height). The arch
  // is rigid in the crossing's tangent plane (`bridges.ts`, `tangentY`), so the
  // same plane and the same `archCurve` are rebuilt here from exported pieces —
  // and then **checked against `soffitYAt` at every interior sample**, so this
  // is a measurement that fails loudly rather than a copy that can drift.
  const crownCentre = frame.worldAt(0, 0, shift);
  const crownGeo = Geo.fromWorld(crownCentre.x, terrainHeight(crownCentre.x, crownCentre.z), crownCentre.z);
  const crownUp = crownGeo.up(new Vector3());
  const crownOrigin = crownGeo.toWorld(new Vector3());
  const tangentY = (x: number, z: number, rise: number): number =>
    crownOrigin.y - ((x - crownOrigin.x) * crownUp.x + (z - crownOrigin.z) * crownUp.z) / crownUp.y + rise / crownUp.y;
  const crownAlt = altitude(scratchGeo().setFromWorld(crownCentre.x, bridge.deckY, crownCentre.z));
  const tunnelArch = archCurve(ARCH_CLEAR_HALF, ARCH_SPAN_HALF, crownAlt - BRIDGE_DECK_DEPTH);
  let soffitWorst = 0;

  const rings = deduped.map((along) => {
    const p = frame.pointAt(along);
    const at = (across: number): { x: number; z: number } => frame.worldAt(along, across, shift);
    const inTunnel = Math.abs(along) <= ARCH_SPAN_HALF + 1e-9;
    const soffit = inTunnel
      ? ACROSS.map((across) => {
          const q = at(across);
          const y = tangentY(q.x, q.z, tunnelArch.soffitAt(Math.abs(along)));
          if (Math.abs(along) < ARCH_SPAN_HALF - 0.01 && Math.abs(across) < halfAcross - 0.01) {
            const asked = bridge.soffitYAt(q.x, q.z);
            if (asked === null) throw new Error(`export-bridge-skeleton: ${name} has no soffit at along ${along}, across ${across}`);
            soffitWorst = Math.max(soffitWorst, Math.abs(asked - y));
          }
          return r6(y);
        })
      : null;
    return {
      along: r6(along),
      centre: [r6(at(0).x), r6(at(0).z)],
      acrossDir: [r6(p.acrossX), r6(p.acrossZ)],
      dir: [r6(p.dirX), r6(p.dirZ)],
      surface: ACROSS.map((across) => r6(bridge.heightAt(at(across).x, at(across).z))),
      ground: ACROSS.map((across) => r6(terrainHeight(at(across).x, at(across).z))),
      soffit,
    };
  });

  if (soffitWorst > 0.002) {
    throw new Error(`export-bridge-skeleton: ${name}'s rebuilt soffit is ${soffitWorst.toFixed(4)} m off Bridge.soffitYAt — bridges.ts's arch has moved`);
  }

  // --- the colliders, for the agreement check on the Blender side -----------
  const walls = rebuilt.guardRails.filter((w) => {
    const q = frame.project((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2, shift);
    return Math.abs(q.across) < halfAcross + 0.5 && q.along > -lengthNeg - 1 && q.along < lengthPos + 1;
  });
  const vaults = rebuilt.vaults.filter((v) => {
    const q = frame.project(v.cx, v.cz, shift);
    return Math.abs(q.across) < halfAcross + 0.5 && Math.abs(q.along) < ARCH_SPAN_HALF + 1;
  });

  return {
    name,
    index,
    railDistance: crossing.railDistance,
    roadHalf: r6(roadHalf),
    halfAcross: r6(halfAcross),
    lengthNeg: r6(lengthNeg),
    lengthPos: r6(lengthPos),
    shift: r6(shift),
    archSpanHalf: ARCH_SPAN_HALF,
    archClearHalf: ARCH_CLEAR_HALF,
    roadBedDrop: BRIDGE_ROAD_BED_DROP,
    /** How far a coping stone's top stands over the drawn wall top — what the
     * collider adds on a coped stretch (`bridges.ts`, `lift`). */
    copingLift: COPING_HEIGHT - COPING_SINK,
    deckY: r6(bridge.deckY),
    springY: r6(tangentY(crownCentre.x, crownCentre.z, tunnelArch.springY)),
    /**
     * The crossing's tangent plane the rigid arch is built in (`bridges.ts`,
     * `tangentY`): world `y` at a plan point and a rise above the plane is
     * `origin.y − ((x − origin.x)·up.x + (z − origin.z)·up.z) / up.y + rise / up.y`.
     */
    tangent: {
      origin: [r6(crownOrigin.x), r6(crownOrigin.y), r6(crownOrigin.z)],
      up: [r6(crownUp.x), r6(crownUp.y), r6(crownUp.z)],
    },
    /**
     * The arch in that plane — `archCurve`'s own `at(s)`, sampled finely, so the
     * Blender side lays voussoir joints on the curve the tunnel is cut to
     * without restating the curve. `rise` is above the tangent plane.
     */
    arch: {
      crownRise: r6(crownAlt - BRIDGE_DECK_DEPTH),
      springRise: r6(tunnelArch.springY),
      arcHalf: r6(tunnelArch.arcHalf),
      samples: (() => {
        const out: number[][] = [];
        const n = Math.ceil((2 * tunnelArch.arcHalf) / 0.01);
        for (let i = 0; i <= n; i += 1) {
          const s = -tunnelArch.arcHalf + (2 * tunnelArch.arcHalf * i) / n;
          const q = tunnelArch.at(s);
          out.push([r6(s), r6(q.along), r6(q.y), r6(q.normalAlong), r6(q.normalY)]);
        }
        return out;
      })(),
    },
    /** Worst disagreement between the soffit exported and `Bridge.soffitYAt`. */
    soffitCheck: r6(soffitWorst),
    across: ACROSS.map(r6),
    parapetLine,
    coped,
    rings,
    walls: walls.map((w) => ({
      a: [r6(w.x1), r6(w.z1)],
      b: [r6(w.x2), r6(w.z2)],
      top: [r6(w.topHeight), r6(w.topHeightEnd)],
      base: Number.isFinite(w.base) ? r6(w.base) : null,
    })),
    vaults: vaults.map((v) => ({
      kind: v.kind,
      c: [r6(v.cx), r6(v.cz)],
      half: [r6(v.halfX), r6(v.halfZ)],
      yaw: r6(v.yaw),
      top: r6(v.top),
      base: Number.isFinite(v.base) ? r6(v.base) : null,
    })),
  };
});

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({ seed: PARK_SEED_ASKED, bridges }, null, 1)}\n`);
console.log(
  `export-bridge-skeleton: seed ${PARK_SEED_ASKED}, ${bridges.length} bridge(s) → ${OUT}: ` +
    bridges.map((b) => `${b.name} ${b.rings.length} rings, ${b.walls.length} walls, ${b.vaults.length} vault boxes`).join('; '),
);
