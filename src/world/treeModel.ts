import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { roundFrom, withLevels } from '../core/detail';
import { PALETTE } from '../core/palette';
import { Rng, TAU } from '../core/mathUtils';
import { groundLook, toonMaterial, type ToonOptions } from '../art/style/materials';
import { LEAF_EDGE, NEEDLE_EDGE, raggedEdges } from '../art/style/raggedEdges';
import { placeOnSphere } from './terrain';
import type { AssetHandle } from '../art/style/asset';

/**
 * **What a tree in this game is.** One owner, for every tree anybody plants.
 *
 * The park's lawn (`world/Scenery.ts`) and the lane the cat bus drives up
 * (`world/entrance/BusJourney.ts`) both build their trees from here, and that
 * is the whole point of the module existing.
 *
 * Jim, playing the deployed game, 9 August 2026: *"Use the actual tree models
 * same as the game uses by the side of the road but not on it."* The lane had
 * been growing its own — a cylinder and an `IcosahedronGeometry(1, 1)` blob,
 * scattered by its own loop — which is a lookalike, not the park's tree, and a
 * lookalike drifts. It already had: the park's trees are four kinds with
 * layered canopies and per-instance colour, and the lane's were one green ball
 * on a stick, so the last thing a child saw before arriving disagreed with the
 * first thing she saw after.
 *
 * **A tree kind added here appears on the lane for free**, and cannot be
 * forgotten there. `theLanesGreeneryIsThePark'sOwnTrees` in
 * `test/procgen/invariants.ts` holds that door shut by checking geometry
 * *identity*, not shape: a new lookalike built in the lane goes red even if it
 * is pixel-identical, because the guard asks whether it is the **same
 * `BufferGeometry` object** the park draws.
 *
 * This is `CLAUDE.md`'s "two definitions of one thing, kept in step by hand"
 * rule applied to the thing there are most of.
 */
export type TreeKind = 'lollipop' | 'stack' | 'pine' | 'blossom';

/**
 * One instance to be drawn — a position, a size, a spin about Y and a colour.
 *
 * Deliberately plain data rather than an `Object3D`: a park's worth of trees is
 * a few thousand of these, they are composed into `InstancedMesh` matrices by
 * {@link makeInstanced}, and nothing ever needs to address one as a node.
 */
export interface InstanceItem {
  readonly position: Vector3;
  readonly scale: Vector3;
  readonly rotationY: number;
  readonly colour: number;
  /** Optional per-instance brightness multiplier, 1 = unchanged. */
  readonly shade: number;
}

/**
 * The three unit shapes every tree is built from — a `1`-scaled cylinder,
 * icosahedron and cone, stretched per-instance by the matrices composed from
 * the {@link InstanceItem}s {@link rollTree} returns.
 *
 * Module scope, and shared by identity rather than by construction, for three
 * separate reasons that all want the same thing:
 *
 * - `world/FoliageFade.ts` builds a stand-in `Mesh` for a fading tree out of
 *   the exact same geometry the instanced original uses, which is what
 *   guarantees the stand-in is pixel-identical rather than a hand-tuned
 *   approximation.
 * - The lane draws the same trees as the lawn, so a child arriving does not
 *   watch the scenery change species at the cut.
 * - Sharing one `BufferGeometry` across many meshes is what makes the identity
 *   check in the invariant above meaningful. Rebuild it per caller and the
 *   guard has nothing left to compare.
 */
/**
 * A leafy ball with a level of detail for each icosahedron subdivision in
 * `details`, finest first: 180, 80 and 20 triangles for 2, 1 and 0. A
 * subdivision is as round as about `5 × (detail + 1)` sides, and is drawn from
 * where that is out by `error` pixels: more for a lumpy thing than a smooth one.
 */
export function icosahedronLevels(make: (detail: number) => BufferGeometry, details: readonly number[], error = 1): BufferGeometry {
  const [full, ...cheaper] = details;
  return withLevels(make(full!), cheaper.map((detail) => ({ shape: make(detail), below: roundFrom(5 * (detail + 1), error) })));
}

export const FOLIAGE_GEOMETRY = {
  trunk: new CylinderGeometry(0.19, 0.3, 1, 8),
  // Two pixels out at most: leaves are lumpy, and there are a thousand of these.
  round: icosahedronLevels((detail) => new IcosahedronGeometry(1, detail), [2, 1, 0], 2),
  cone: new ConeGeometry(1, 1, 10),
};

/**
 * **The treeline's tree** — the dense woodland outside the boundary wall
 * (`Scenery.buildTreeline`) and the countryside past it, out to the horizon
 * (`farTrees.ts`). Jim, 21 December 2026: the planet past the park gets trees,
 * *"the same kinds as the park's outer trees"*. One owner of what such a tree
 * is, so the far woods cannot drift from the near ones: a trunk and one
 * facetted blob, the rolls below, and the two part shapes.
 *
 * The treeline reads its rolls from here in exactly the order it always drew
 * them, so its woodland is the one it was.
 */
export const TREELINE_TREE = {
  /** Bare trunk height, metres: `range(min, max)`, plus `rim` times how far out the tree stands in its band. */
  height: { min: 2.8, max: 4.0, rim: 1.1 },
  /** Canopy radius, metres, likewise. */
  radius: { min: 1.7, max: 2.6, rim: 0.5 },
  /** The canopy's centre stands this many of its radii above the trunk's top. */
  canopyLift: 0.35,
  /** The canopy's height as a share of its radius: `range(min, max)`. */
  canopyStretch: { min: 0.85, max: 1.15 },
  /** The trunk's width, on the unit part. */
  trunkWidth: 1.1,
  trunkColour: PALETTE.barkDark,
  trunkShade: { min: 0.8, max: 1 },
  canopyColours: [PALETTE.leafDeep, PALETTE.leafMid, PALETTE.leafBlue, PALETTE.leafLight] as const,
  canopyShade: { min: 0.82, max: 1.02 },
} as const;

/**
 * The tallest a {@link TREELINE_TREE} can stand above its ground, metres: the
 * trunk's ceiling, the canopy lifted on it, and the canopy's own half-height
 * at its most stretched — from the rolls above, never measured off one tree.
 */
export const TREELINE_TREE_TOP =
  TREELINE_TREE.height.max + TREELINE_TREE.height.rim +
  (TREELINE_TREE.radius.max + TREELINE_TREE.radius.rim) * (TREELINE_TREE.canopyLift + TREELINE_TREE.canopyStretch.max);

/** The widest a {@link TREELINE_TREE}'s canopy can reach round its centre, metres, on any axis. */
export const TREELINE_TREE_REACH =
  (TREELINE_TREE.radius.max + TREELINE_TREE.radius.rim) * Math.max(1, TREELINE_TREE.canopyStretch.max);

/**
 * `geometry` unindexed, with its positions and normals only: one vertex layout
 * for every part merged into one tree.
 */
export function bareGeometry(geometry: BufferGeometry): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const bare = new BufferGeometry();
  bare.setAttribute('position', flat.getAttribute('position'));
  bare.setAttribute('normal', flat.getAttribute('normal'));
  return bare;
}

/**
 * Recomputes flat, per-face normals so a blob reads as hand-carved.
 *
 * `MeshToonMaterial` has no `flatShading` flag, so the facets have to come from
 * the geometry. These are non-indexed polyhedra, which means
 * `computeVertexNormals()` gives exactly the face normals we want — and it works
 * for every material, not just the ones that happen to expose the flag.
 */
export function facetted<T extends BufferGeometry>(geometry: T): T {
  geometry.computeVertexNormals();
  return geometry;
}

let treelineParts: { readonly trunk: BufferGeometry; readonly canopy: BufferGeometry } | null = null;

/**
 * The two unit parts of a {@link TREELINE_TREE}: a six-sided trunk a metre
 * tall about its centre, and a facetted blob a metre in radius. Shared, so the
 * far woods draw the treeline's very shapes.
 */
export function treelineTreeParts(): { readonly trunk: BufferGeometry; readonly canopy: BufferGeometry } {
  treelineParts ??= {
    trunk: bareGeometry(new CylinderGeometry(0.2, 0.32, 1, 6)),
    canopy: bareGeometry(facetted(new IcosahedronGeometry(1, 1))),
  };
  return treelineParts;
}

/**
 * **The top of one part**, as a `y` in the frame its tree was rolled in — read
 * off {@link FOLIAGE_GEOMETRY}'s own unit shapes: a trunk or a cone is one unit
 * tall about its centre, a ball one unit in radius. The highest of a tree's is
 * how tall its solid stands (`Scenery`'s foliage).
 */
export function partTopY(part: TreePart): number {
  return part.position.y + (part.kind === 'round' ? part.scale.y : part.scale.y / 2);
}

/** The greens a canopy (or a bush) may be, picked per part. */
export const CANOPY_GREENS = [
  PALETTE.leafMid,
  PALETTE.leafLight,
  PALETTE.leafDeep,
  PALETTE.leafBlue,
];

/**
 * One trunk, canopy blob or cone layer belonging to a tree — everything a
 * stand-in needs to look exactly like the instanced original it is briefly
 * replacing. See `world/FoliageFade.ts`.
 */
export interface TreePart extends InstanceItem {
  readonly kind: 'trunk' | 'round' | 'cone';
}

/**
 * How far each kind of tree can possibly reach sideways from its trunk.
 *
 * These are the **ceilings of the rolls in {@link rollTree}**, not tuned
 * spacing numbers, and they have to be read off those rolls whenever they
 * change:
 *
 * - `pine` — cone widths roll `rng.range(1.7, 2.3)`, narrowing with height, all
 *   centred on the trunk. Ceiling 2.3.
 * - `stack` — canopy radii roll `rng.range(1.6, 2.05)`, narrowing per layer,
 *   centred. Ceiling 2.05.
 * - `lollipop` / `blossom` — a main ball of up to 2.5, plus the optional small
 *   ball tucked beside it at `radius * 0.7` carrying its own `radius * 0.72`.
 *   Ceiling `2.5 * (0.7 + 0.72)` = 3.55, and it is the side ball that makes
 *   these the widest thing on the lawn.
 *
 * Reserved before a tree is rolled in detail, so a candidate is refused for
 * the space it *could* take rather than the space it happens to take. That
 * over-reserves a little; two canopies growing through each other is the thing
 * being prevented, and 53 pairs of them were doing exactly that.
 *
 * The lane uses the same table for a different question — not "may two trees
 * overlap" but "how far out from the kerb must this one stand" — and that is
 * the right reuse: both are asking how wide a tree of this kind can get.
 */
export const TREE_REACH: Record<TreeKind, number> = {
  pine: 2.3,
  stack: 2.05,
  lollipop: 3.55,
  blossom: 3.55,
};

/**
 * How high each kind of tree can reach above its own ground, in metres.
 *
 * {@link TREE_REACH}'s vertical twin, reserved the same way and for the same
 * reason: a candidate is refused for the height it *could* take rather than the
 * height it happens to roll, because `clearOfCruiser` is asked before the
 * tree is rolled in detail. Ceilings, from the same literals {@link rollTree}
 * draws from — trunk `rng.range(2.3, 3.7)`, so 3.7 of trunk in every case,
 * plus:
 *
 * - `pine` — the top cone sits at most `1.5 * 2/3 - 0.6` above the trunk and is
 *   at most `2.2` tall on a `ConeGeometry(1, 1)`, so half of it clears the
 *   centre. Ceiling 3.7 + 1.36, rounded to 5.2.
 * - `stack` — the third blob rides `2 * radius * 0.92` up and adds its own
 *   radius on an `IcosahedronGeometry(1, …)`, which spans ±1. Ceiling 6.6.
 * - `lollipop` / `blossom` — a ball of up to 2.5 centred `radius * 0.42` above
 *   the trunk and standing `radius * 1.0` above that: `2.5 * 1.42` = 3.55, so
 *   7.25. These are the tallest thing on the lawn as well as the widest, and
 *   they are the reason this is a table rather than one number.
 *
 * The measured tallest canopy in the canonical park is 6.68 m, which sits
 * between the `stack` and `lollipop` ceilings exactly as it should.
 */
export const TREE_TOP: Record<TreeKind, number> = {
  pine: 5.2,
  stack: 6.6,
  lollipop: 7.25,
  blossom: 7.25,
};

/** The mix of kinds on the lawn — lollipops commonest, pines rarest. */
export function pickTreeKind(rng: Rng): TreeKind {
  const roll = rng.unit();
  if (roll < 0.44) return 'lollipop';
  if (roll < 0.68) return 'stack';
  if (roll < 0.86) return 'blossom';
  return 'pine';
}

/** A tree, rolled: its parts, and the facts a caller needs about the result. */
export interface RolledTree {
  /**
   * Every part, in build order — trunk first, then canopy. Order matters: the
   * caller files these into per-geometry instance arrays and remembers the
   * index of each, and `world/FoliageFade.ts` reads them back by that index.
   */
  readonly parts: readonly TreePart[];
  /** The widest blob's radius, for a cheap bounding sphere. */
  readonly wideRadius: number;
  /** …and that blob's centre height. */
  readonly wideCentreY: number;
  /** World-space top of the highest *ball* on this tree, or `-Infinity`. */
  readonly topBallTopY: number;
  /** …and that ball's radius, which is what decides whether it is climbable. */
  readonly topBallRadius: number;
  /** The trunk's horizontal scale, which its collider is taken from. */
  readonly lean: number;
  /** Bare trunk height, below the canopy. */
  readonly height: number;
  /** The stream's {@link Rng.state} this tree was rolled from — `rollTree(new Rng(rollState), …)` rolls it again. */
  readonly rollState: number;
}

/**
 * Rolls one tree of `kind`, standing on the ground at `(x, y, z)`.
 *
 * **The RNG draw order here is load-bearing.** The park's scatter gives every
 * candidate its own stream (`candidateRng`) and the parks it produces are
 * checked byte-for-byte, so reordering, adding or removing a single draw
 * re-rolls the tree — and a park that changes shape is not a refactor. This
 * function was lifted out of `Scenery.buildFoliage` draw-for-draw, including
 * the order the object literals below evaluate their properties in, which is
 * the order those `rng` calls happen in.
 */
export function rollTree(rng: Rng, kind: TreeKind, x: number, y: number, z: number): RolledTree {
  const rollState = rng.state;
  const height = rng.range(2.3, 3.7);
  const rotationY = rng.range(0, TAU);
  const lean = rng.range(0.92, 1.1);

  const parts: TreePart[] = [];
  let wideRadius = 0;
  let wideCentreY = y + height;
  // The highest *ball* on this tree, and how big it is — what decides whether
  // a child can climb it. Tracked across all three canopy branches, rather
  // than asked inside one of them: see `climbableTrees` in `Scenery.ts`.
  let topBallTopY = -Infinity;
  let topBallRadius = 0;
  const noteBall = (centreY: number, radius: number, halfHeight: number): void => {
    const top = centreY + halfHeight;
    if (top > topBallTopY) {
      topBallTopY = top;
      topBallRadius = radius;
    }
  };

  const trunkColour = rng.chance(0.4) ? PALETTE.barkDark : PALETTE.bark;
  const trunkShade = rng.range(0.92, 1.08);
  parts.push({
    kind: 'trunk',
    position: new Vector3(x, y + height / 2, z),
    scale: new Vector3(lean, height, lean),
    rotationY,
    colour: trunkColour,
    shade: trunkShade,
  });

  const canopyBase = y + height;
  if (kind === 'pine') {
    const layers = rng.int(2, 3);
    for (let i = 0; i < layers; i += 1) {
      const t = i / layers;
      const width = rng.range(1.7, 2.3) * (1 - t * 0.42);
      const coneItem: TreePart = {
        kind: 'cone',
        position: new Vector3(x, canopyBase - 0.6 + t * 1.5, z),
        scale: new Vector3(width, rng.range(1.6, 2.2) * (1 - t * 0.2), width),
        rotationY,
        colour: rng.chance(0.5) ? PALETTE.leafDeep : PALETTE.leafMid,
        shade: rng.range(0.94, 1.06),
      };
      if (width > wideRadius) {
        wideRadius = width;
        wideCentreY = coneItem.position.y;
      }
      parts.push(coneItem);
    }
  } else if (kind === 'stack') {
    const layers = 3;
    for (let i = 0; i < layers; i += 1) {
      const radius = rng.range(1.6, 2.05) * (1 - i * 0.22);
      const canopyItem: TreePart = {
        kind: 'round',
        position: new Vector3(x, canopyBase - 0.3 + i * radius * 0.92, z),
        scale: new Vector3(radius, radius * rng.range(0.8, 0.95), radius),
        rotationY: rotationY + i,
        colour: rng.pick(CANOPY_GREENS),
        shade: rng.range(0.95, 1.08),
      };
      if (radius > wideRadius) {
        wideRadius = radius;
        wideCentreY = canopyItem.position.y;
      }
      noteBall(canopyItem.position.y, radius, canopyItem.scale.y);
      parts.push(canopyItem);
    }
  } else {
    // Lollipop and blossom: one big friendly ball, sometimes with a smaller
    // one tucked beside it so the silhouette isn't a perfect circle.
    const radius = rng.range(1.75, 2.5);
    const colour = kind === 'blossom' ? PALETTE.blossomPink : rng.pick(CANOPY_GREENS);
    const canopyVScale = rng.range(0.82, 1.0);
    const canopyCentreY = canopyBase + radius * 0.42;
    const canopyItem: TreePart = {
      kind: 'round',
      position: new Vector3(x, canopyCentreY, z),
      scale: new Vector3(radius, radius * canopyVScale, radius),
      rotationY,
      colour,
      shade: rng.range(0.95, 1.06),
    };
    wideRadius = radius;
    wideCentreY = canopyCentreY;
    noteBall(canopyCentreY, radius, canopyItem.scale.y);
    parts.push(canopyItem);
    if (rng.chance(0.55)) {
      const small = radius * rng.range(0.5, 0.72);
      const offset = rng.range(0, TAU);
      const smallItem: TreePart = {
        kind: 'round',
        position: new Vector3(
          x + Math.cos(offset) * radius * 0.7,
          canopyBase + radius * rng.range(0.1, 0.5),
          z + Math.sin(offset) * radius * 0.7,
        ),
        scale: new Vector3(small, small * 0.9, small),
        rotationY: rotationY + 1.3,
        colour: kind === 'blossom' ? PALETTE.blossomWhite : colour,
        shade: rng.range(0.92, 1.04),
      };
      noteBall(smallItem.position.y, small, smallItem.scale.y);
      parts.push(smallItem);
    }
  }

  return { parts, wideRadius, wideCentreY, topBallTopY, topBallRadius, lean, height, rollState };
}

/**
 * Files a rolled tree's parts into the three per-geometry instance arrays that
 * {@link FOLIAGE_GEOMETRY} needs, and reports where each one landed.
 *
 * The returned refs are what lets a caller find an individual part again in the
 * finished `InstancedMesh` — `world/FoliageFade.ts` swaps single instances out
 * for translucent stand-ins and needs the index to do it.
 */
export function fileTreeParts(
  parts: readonly TreePart[],
  into: { trunk: InstanceItem[]; round: InstanceItem[]; cone: InstanceItem[] },
): { kind: 'trunk' | 'round' | 'cone'; index: number }[] {
  return parts.map((part) => {
    const bucket = into[part.kind];
    const index = bucket.length;
    bucket.push(part);
    return { kind: part.kind, index };
  });
}

/**
 * Foliage is toon-shaded like every other toy object in the park. `of` is what its shades end in: whole leaves, or needles
 * (`art/style/raggedEdges.ts`). `ball` for a lumpy ball that is to be lit as a smooth one: a flat facet has one shade all
 * over, and so nowhere for a leaf to show.
 */
export function foliageMaterial(of: 'bark' | 'leaves' | 'needles', { ball = false, ...options }: ToonOptions & { readonly ball?: boolean } = {}): MeshToonMaterial {
  const material = toonMaterial(0xffffff, options);
  if (of === 'bark' || groundLook !== 'grass') return material;
  if (ball) {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(position);');
    };
    material.customProgramCacheKey = () => 'ball';
  }
  raggedEdges(material, { on: 'crowns', kind: of === 'leaves' ? LEAF_EDGE : NEEDLE_EDGE, rows: 0.2 });
  return material;
}

/** Composes a list of {@link InstanceItem}s into one `InstancedMesh`. */
export function makeInstanced(
  name: string,
  geometry: BufferGeometry,
  material: Material,
  items: readonly InstanceItem[],
  shadows: boolean,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.name = name;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.count = items.length;

  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const position = new Vector3();
  const colour = new Color();

  items.forEach((item, index) => {
    // Every part is authored as "a height above the ground at its own (x, z)",
    // which is still what it means — `placeOnSphere` only re-measures that
    // height along the local up, so the tree leans away from the park's centre
    // instead of standing stubbornly along world Y. Doing it here rather than
    // at each caller is deliberate: this one function composes every trunk,
    // canopy, cone and bush in the park *and* the treeline outside it, so the
    // whole of the foliage leans or none of it does. See `world/terrain.ts`.
    placeOnSphere(item.position, item.rotationY, position, quaternion);
    matrix.compose(position, quaternion, item.scale);
    mesh.setMatrixAt(index, matrix);
    colour.setHex(item.colour).multiplyScalar(item.shade);
    mesh.setColorAt(index, colour);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/**
 * **One tree, as plain meshes, to be pictured** (`ui/thingIcon.ts`): a
 * climbable tree's chip is a picture of that very tree. The same unit shapes
 * ({@link FOLIAGE_GEOMETRY}, shared, so never disposed here), stretched and
 * coloured exactly as {@link makeInstanced} composes them, with the tree's
 * foot at the origin and standing straight up.
 */
export function createTreeModel(parts: readonly TreePart[], footX: number, footZ: number): AssetHandle {
  const root = new Group();
  root.name = 'tree';
  const materials: Material[] = [];
  let top = 0;
  for (const part of parts) {
    const material = toonMaterial(new Color(part.colour).multiplyScalar(part.shade).getHex());
    materials.push(material);
    const mesh = new Mesh(FOLIAGE_GEOMETRY[part.kind], material);
    mesh.position.set(part.position.x - footX, part.position.y, part.position.z - footZ);
    mesh.scale.copy(part.scale);
    mesh.rotation.y = part.rotationY;
    root.add(mesh);
    top = Math.max(top, partTopY(part));
  }
  return {
    root,
    height: top,
    dispose: () => {
      for (const material of materials) material.dispose();
    },
  };
}
