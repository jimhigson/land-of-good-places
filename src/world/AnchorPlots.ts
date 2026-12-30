import {
  BoxGeometry,
  ConeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  RingGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three';
import { TAU } from '../core/mathUtils';
import type { Frame } from './geo';
import { placeOnSphere, standOnSphere, terrainHeight, tiltToSphere, upAt } from './terrain';
import { bendOntoSphere, sphereGridSegments, unwarpFromSphere } from './geo/warp';
import { ANCHORS, anchorGroupName, type AnchorDefinition, type AnchorId } from './anchors';
import type { CarKind } from '../minigames/ferrisWheel/carPlan';
import { createFerrisWheelProp, type FerrisWheelProp } from '../minigames/ferrisWheel/wheelProp';
import type { FrameContext, GameSystem } from '../core/types';
import type { Physics } from '../physics/Physics';
import { toonMaterial, GLOW } from '../art/style/materials';

/**
 * The reserved building plots.
 *
 * Each anchor gets an empty `Group` (named `anchor:<id>`) that later steps fill
 * with the real ride or building, plus a placeholder: a marked-out area of
 * ground, a dashed outline of pegs and a hoop at the centre.
 *
 * There *was* a "coming soon" board on two posts at each plot's entrance. It
 * went with every other sign in the park on 28 July 2026 (the family found them
 * hard to read), and with it went the collision circle that stood on the exact
 * spot each plot's path spur arrives at — invisible for as long as the
 * placeholder had been hidden, and the thing `scripts/check-park.mts` has been
 * routing around ever since. What each plot is *for* is said by the ride's own
 * interact zone now, on the sign card.
 *
 * To build a feature here:
 * ```ts
 * const plot = anchorPlots.getGroup('ferrisWheel');
 * plot.add(myFerrisWheel);            // local space, origin at the plot centre
 * anchorPlots.setPlaceholderVisible('ferrisWheel', false);
 * ```
 * The group sits at the plot centre with its origin on the ground, so children
 * can be authored around (0, 0, 0).
 */
const _standWorld = /* @__PURE__ */ new Vector3();
const _standQuat = /* @__PURE__ */ new Quaternion();
const _plotQuat = /* @__PURE__ */ new Quaternion();
const _standFlat = /* @__PURE__ */ new Vector3();

/**
 * Stand a building's own root **on the ground at a world coordinate**, inside a
 * plot group that is already positioned and already leaning.
 *
 * The obvious line — `root.position.set(worldX - plot.position.x, someY -
 * plot.position.y, worldZ - plot.position.z)` — is wrong twice over now, and
 * both mistakes shipped:
 *
 * - **A local offset is read in the plot's rotated frame.** Subtracting world
 *   positions gives a world-space vector, and handing that to a tilted parent
 *   turns it by the tilt. The castle's facade is nudged 3.54 m off its anchor,
 *   and at the park's edge that leaked about half a metre straight into its
 *   height.
 * - **Cancelling the plot's own `y` pins the thing to world zero.** That is the
 *   old flat park's ground plane and nothing at all on a sphere. It is exactly
 *   how the hotel came to be hanging 1.75 m over the grass.
 *
 * So the world transform is solved first — `placeOnSphere` at the building's
 * real (x, z), which is the same map every tree and lamp post goes through —
 * and then carried back through the plot's inverse. Same pattern as the plot
 * pegs above, and for the same reason.
 *
 * Then everything under `root` is bent onto the planet about its origin
 * (`geo/warp.ts`'s `bendOntoSphere`), so a building wider than a bench stands
 * on the local up under each of its parts rather than its centre's alone.
 * Only what is already under `root` is bent: assemble it, then stand it.
 */
export function standInPlot(
  plot: Object3D,
  root: Object3D,
  worldX: number,
  worldZ: number,
  heightAboveGround: number,
  yaw = 0,
): void {
  _standFlat.set(worldX, terrainHeight(worldX, worldZ) + heightAboveGround, worldZ);
  placeOnSphere(_standFlat, yaw, _standWorld, _standQuat);
  plot.updateMatrixWorld(true);
  root.position.copy(plot.worldToLocal(_standWorld));
  root.quaternion.copy(plot.getWorldQuaternion(_plotQuat).invert().multiply(_standQuat));
  // Bent about its own origin onto the planet (`geo/warp.ts`): assembled first, stood last.
  bendOntoSphere(root);
}

/**
 * {@link standInPlot}, for something whose world transform is already owned by a
 * {@link Frame} — the castle's `CASTLE_FRAME`. The frame is the placement, so
 * nothing else can describe where the thing stands differently from where it is
 * drawn.
 */
export function standFrameInPlot(plot: Object3D, root: Object3D, frame: Readonly<Frame>): void {
  frame.at.toWorld(_standWorld);
  plot.updateMatrixWorld(true);
  root.position.copy(plot.worldToLocal(_standWorld));
  root.quaternion.copy(plot.getWorldQuaternion(_plotQuat).invert().multiply(frame.q));
  // Bent about the frame's origin (`geo/warp.ts`), as `castleToWorld` reads it.
  bendOntoSphere(root);
}

const _plotUp = /* @__PURE__ */ new Vector3();

/**
 * How high the real ground stands under a point in a plot, **in that plot's own
 * leaning frame** — the number a prop authored around the plot's origin wants
 * for its local `y`.
 *
 * The obvious `terrainHeight(world) - terrainHeight(centre)` is wrong now, and
 * wrong by a lot. A plot group's `+Y` is already the local up, so the sphere's
 * fall across the plot has been taken out by the parent's rotation; subtracting
 * two world heights hands it back, and the prop is pushed into the ground by
 * twice the cap's drop. Measured on the bare cap by the agent that found this
 * on the plot pegs: a point 9 m out from a centre 50 m from the origin wants
 * local `y` **+0.18** and the old expression asks for **−0.73**.
 *
 * What is left after the tilt is the part that is genuinely bumpy — the rolling
 * waves — which is exactly what a prop should be following. On a bare cap this
 * returns zero everywhere, and that is the control to check it against.
 */
export function groundInPlot(
  centreX: number,
  centreZ: number,
  localX: number,
  localZ: number,
): number {
  const centre = terrainHeight(centreX, centreZ);
  upAt(centreX, centre, centreZ, _plotUp);
  const rise = terrainHeight(centreX + localX, centreZ + localZ) - centre;
  return _plotUp.x * localX + _plotUp.y * rise + _plotUp.z * localZ;
}

/**
 * {@link groundInPlot} for a plot whose dressing is **warped onto the planet**
 * (`geo/warp.ts`): the height to author a prop at, in the plot's flat frame, so
 * that once warped it stands on the real ground. The sphere's fall across the
 * plot is the warp's to put in, so it is taken back out here
 * (`unwarpFromSphere`), leaving the rolling waves — which, like
 * {@link groundInPlot}'s, is what a prop should follow.
 */
export function groundInWarpedPlot(centreX: number, centreZ: number, localX: number, localZ: number): number {
  return unwarpFromSphere(_groundInPlot.set(localX, groundInPlot(centreX, centreZ, localX, localZ), localZ), _groundInPlot).y;
}
const _groundInPlot = /* @__PURE__ */ new Vector3();

export class AnchorPlots implements GameSystem {
  readonly name = 'anchorPlots';
  readonly group = new Group();

  private readonly contentGroups = new Map<AnchorId, Group>();
  private readonly placeholders = new Map<AnchorId, Group>();
  /** The one plot that has been built on. Null until the wheel goes up. */
  private ferrisWheel: FerrisWheelProp | null = null;

  constructor(physics: Physics) {
    this.group.name = 'anchor-plots';

    for (const anchor of ANCHORS) {
      const [x, z] = anchor.position;
      const ground = terrainHeight(x, z);

      // The group later steps build into.
      const content = new Group();
      content.name = anchorGroupName(anchor.id);
      content.position.set(x, ground, z);
      // **The plot's whole frame leans, not the things standing in it.** The
      // group's origin is already on the ground at the plot centre, so tilting
      // it there keeps that point put and takes everything built into it — the
      // placeholder, and the ferris wheel below — with it as one rigid piece.
      // It also means a ride authored around (0, 0, 0) needs to know nothing
      // about the sphere: local `+Y` in here *is* the local up.
      standOnSphere(content);
      content.userData.anchor = anchor;
      this.group.add(content);
      this.contentGroups.set(anchor.id, content);

      // The temporary decoration, kept separate so it can be hidden in one call.
      const placeholder = buildPlaceholder(anchor);
      content.add(placeholder);
      placeholder.updateWorldMatrix(true, true);
      bendOntoSphere(placeholder);
      this.placeholders.set(anchor.id, placeholder);

      // The Space Ferris Wheel is built. The wheel goes up on its plot, the
      // "coming soon" dressing comes down, and the plot's entrance is taken
      // over by the ride's own ticket kiosk — which the mini-game framework
      // builds from the row in `minigames/stalls.ts`, at this same entrance
      // point. See `minigames/ferrisWheel/`.
      if (anchor.id === 'ferrisWheel') {
        this.ferrisWheel = createFerrisWheelProp(anchor, physics);
        content.add(this.ferrisWheel.root);
        placeholder.visible = false;
      }
    }
  }

  /** The group to add real content to. Origin is the plot centre, on the ground. */
  getGroup(id: AnchorId): Group {
    const group = this.contentGroups.get(id);
    if (!group) throw new Error(`Unknown anchor: ${id}`);
    return group;
  }

  /** Hide the "coming soon" dressing once the real thing exists. */
  /**
   * Shows or hides the park's ferris wheel.
   *
   * Hidden for the length of a ride: `world/ferrisWheel/FerrisWheelRide.ts`
   * draws the same wheel round her, so this one as well would be a second.
   */
  setFerrisWheelVisible(visible: boolean): void {
    this.ferrisWheel?.setVisible(visible);
  }

  /** What of the ferris wheel a camera cannot see past now, in the world. */
  ferrisWheelHides(): { readonly at: Vector3; readonly radius: number }[] {
    return this.ferrisWheel?.hides() ?? [];
  }

  /** The wheel's car at the launch pad now, and the wheel stood with a car there. */
  /** Stands `target` in the ferris wheel's hub, for the ride to hang its wheel there. */
  standAtFerrisHub(target: Object3D): void {
    this.ferrisWheel?.poseAtHub(target);
  }

  /** Turns the ferris wheel to the nearer car of this kind. */
  bringFerrisCar(kind: CarKind): void {
    this.ferrisWheel?.bringCar(kind);
  }

  get bringingFerrisCar(): boolean {
    return this.ferrisWheel?.bringing ?? false;
  }

  get ferrisCarAtThePad(): number {
    return this.ferrisWheel?.carAtThePad ?? 0;
  }
  standFerrisWheelAt(car: number): void {
    this.ferrisWheel?.standAt(car);
  }

  setPlaceholderVisible(id: AnchorId, visible: boolean): void {
    const placeholder = this.placeholders.get(id);
    if (placeholder) placeholder.visible = visible;
  }

  update({ dt, elapsed }: FrameContext): void {
    this.ferrisWheel?.update(dt, elapsed);
  }
}

/** Builds the whole "coming soon" dressing for one plot, in plot-local space. */
function buildPlaceholder(anchor: AnchorDefinition): Group {
  const placeholder = new Group();
  placeholder.name = 'placeholder';

  const [cx, cz] = anchor.position;
  const ground = terrainHeight(cx, cz);

  // --- marked-out ground ---------------------------------------------------
  // It glows: lit by the park alone the plot is a dark slab at dusk,
  // when it most needs to read as "something is coming here".
  const patchMaterial = toonMaterial(anchor.accent, { transparent: true, opacity: 0.17, glow: GLOW, polygonOffset: -3 });

  const patch =
    anchor.footprint.kind === 'circle'
      // flat-ok: bent onto the planet with the rest of the placeholder, by its caller.
      ? new Mesh(new RingGeometry(0, anchor.footprint.radius, 44, sphereGridSegments(anchor.footprint.radius)).rotateX(-Math.PI / 2), patchMaterial)
      : new Mesh(
          new BoxGeometry(anchor.footprint.halfX * 2, 0.02, anchor.footprint.halfZ * 2),
          patchMaterial,
        );
  patch.position.y = 0.07;
  placeholder.add(patch);

  // A dashed outline of little pegs so the plot edge is legible from above.
  // Instanced: there are ~30 per plot across five plots, and as individual
  // meshes they alone accounted for well over a third of the frame's draw calls.
  const outline = outlinePoints(anchor);
  const pegs = new InstancedMesh(
    new ConeGeometry(0.16, 0.55, 7),
    toonMaterial(anchor.accent),
    outline.length,
  );
  pegs.name = 'plot-pegs';
  pegs.castShadow = true;

  const pegMatrix = new Matrix4();
  const pegPosition = new Vector3();
  const pegRotation = new Quaternion();
  const pegScale = new Vector3(1, 1, 1);
  // **A peg is placed in the world and then carried back into the plot's own
  // frame — it is not offset in world Y.** The old line added
  // `terrainHeight(peg) − terrainHeight(centre)`, which on a sphere is mostly
  // the plot's *own* tilt: the parent group now applies that tilt, so adding
  // it again would count it twice and bury the far pegs: measured on the bare
  // cap, a peg 9 m out from a plot centre 50 m from the park's origin wants
  // local y +0.18 and the old line asks for −0.73. Asking
  // {@link placeOnSphere} where the peg really stands and undoing the parent's
  // rotation leaves only the bumps, which is all this line ever meant.
  const plotCentre = new Vector3(cx, ground, cz);
  const intoPlot = tiltToSphere(cx, ground, cz).invert();
  const pegFlat = new Vector3();
  const pegWorld = new Vector3();
  const pegLean = new Quaternion();
  outline.forEach((point, index) => {
    const worldX = cx + point.x;
    const worldZ = cz + point.z;
    pegFlat.set(worldX, terrainHeight(worldX, worldZ) + 0.28, worldZ);
    placeOnSphere(pegFlat, 0, pegWorld, pegLean);
    pegPosition.copy(pegWorld).sub(plotCentre).applyQuaternion(intoPlot);
    pegRotation.copy(intoPlot).multiply(pegLean);
    pegMatrix.compose(pegPosition, pegRotation, pegScale);
    pegs.setMatrixAt(index, pegMatrix);
  });
  pegs.instanceMatrix.needsUpdate = true;
  placeholder.add(pegs);

  // A ring of bunting-ish hoops at the plot centre so it reads as "reserved"
  // from right across the park.
  const hoop = new Mesh(
    new TorusGeometry(1.6, 0.09, 6, 24),
    toonMaterial(anchor.accent, { emissive: anchor.accent, emissiveIntensity: 0.15 }),
  );
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = 0.5;
  hoop.castShadow = true;
  placeholder.add(hoop);

  // Nothing here is solid. The plot is walkable so kids can run about in the
  // space before the ride exists, and the one collider that used to stand on it
  // held up the sign post that no longer exists.
  return placeholder;
}

/** Points around the plot edge, in plot-local space, for the marker pegs. */
function outlinePoints(anchor: AnchorDefinition): Vector3[] {
  const points: Vector3[] = [];
  if (anchor.footprint.kind === 'circle') {
    const count = Math.max(10, Math.round(anchor.footprint.radius * 2.4));
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU;
      points.push(
        new Vector3(
          Math.cos(angle) * anchor.footprint.radius,
          0,
          Math.sin(angle) * anchor.footprint.radius,
        ),
      );
    }
  } else {
    const { halfX, halfZ } = anchor.footprint;
    const step = 2.6;
    for (let x = -halfX; x <= halfX; x += step) {
      points.push(new Vector3(x, 0, -halfZ), new Vector3(x, 0, halfZ));
    }
    for (let z = -halfZ + step; z < halfZ; z += step) {
      points.push(new Vector3(-halfX, 0, z), new Vector3(halfX, 0, z));
    }
  }
  return points;
}
