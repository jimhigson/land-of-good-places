import { BufferAttribute, Color, type BufferGeometry, ConeGeometry, CylinderGeometry, Group, type InstancedMesh, type Material, Matrix4, Quaternion, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../core/palette';
import { BulbGlow } from './bulbGlow';
import { toonMaterial } from '../art/style/materials';
import { clamp01 } from '../core/mathUtils';
import { terrainHeight, tiltToSphere, upAt } from './terrain';
import type { GameSystem } from '../core/types';
import type { Physics } from '../physics/Physics';
import { LUMP, sphere, withLevels } from '../core/detail';
import { TiledInstances } from '../core/tiledInstances';

/**
 * Cute curly cast-iron-style lamp posts, standing just off the paths.
 *
 * Design feedback from the family: the park at night is too dark. Fairy
 * lights (see {@link FairyLights}) only ring the fountain plaza — everywhere
 * else along the paths stays gloomy after dusk. Lamp posts fill that gap.
 *
 * Placement walks the **real** path network — `paths.ts`'s exported
 * {@link ROUTES} — at a regular {@link LAMP_SPACING}, alternating verges, each
 * lamp standing just past the kerb and each one subject to {@link lampFits}.
 *
 * It used to re-author two of `paths.ts`'s route control-point lists by hand,
 * with a comment asking whoever moved a route to remember to come back and
 * nudge them. Decision 5 then made the routes *generated*, and those tables
 * quietly stopped describing any park that exists on any seed: the lamps were
 * being laid out along a ring road that had moved. That is why the lit
 * stretches read as sparse and arbitrary. Walking `ROUTES` cannot drift,
 * because it is the same object the paving is built from.
 *
 * None is a light of three's: `BulbLight` has all their pools in one picture of
 * the park, and `core/oneLight.ts` lights everything by it.
 *
 * There is no bulb mesh. There was one, from the first lamp (c081a582a): a
 * ball 0.135 m across, breathing with the fairy lights' formula — drawn wholly
 * inside the housing, an opaque prism at least 0.26 m from its axis to every
 * side, so it was never on any screen. It cost a draw a tile and a colour
 * write a lamp a frame (#946).
 */
/**
 * How the light of a lamp that stands in a room dies with distance
 * (`library/lighting.ts`): nearly evenly, for a broad soft wash.
 */
export const LIGHT_DECAY = 1.0;

export class LampPosts implements GameSystem {
  readonly name = 'lampPosts';
  readonly group = new Group();

  /** 0 = off (daytime), 1 = fully lit. Set by World from DayNight, same gating as FairyLights. */
  nightFactor = 0;

  private readonly lampPositions: Vector3[] = [];
  /** Every lamp's foot: {@link lampPositions}, then {@link raised}. */
  private readonly feet: readonly Vector3[];
  /**
   * Where every lamp actually stands.
   *
   * Exposed so a check can measure the lighting plan off the built object
   * rather than off the placement rules that produced it — the same reason
   * `Scenery` publishes its `foliageOccluders`. `test/procgen` asserts the
   * park has no dark stretch using this.
   */
  get positions(): readonly Vector3[] {
    return this.lampPositions;
  }

  /** The middle of every lantern: where its light comes from. */
  readonly lanterns: Vector3[] = [];
  /** The feet of the lamps up on the rides' platforms: they come after the park's own in every list of lamps here. */
  readonly raised: readonly Vector3[];
  private readonly posts: TiledInstances;
  private readonly standing: Matrix4[];

  private readonly flare: BulbGlow;

  /** Draws the lamps the world phase decided (`worldPhase.ts`, {@link lampBuilder}). */
  constructor(physics: Physics, positions: readonly (readonly [number, number])[], raised: readonly Vector3[] = []) {
    this.group.name = 'lamp-posts';

    for (const [x, z] of positions) {
      const ground = terrainHeight(x, z);
      this.lampPositions.push(new Vector3(x, ground, z));
    }
    this.raised = raised;
    this.feet = [...this.lampPositions, ...raised];

    // --- the lamp: its body and its glow -------------------------------------
    //
    // **The whole post is one geometry** — base, shaft, curls, housing, cap
    // and finial, each part laid in the lamp's own frame at its height up the
    // post, its colour in its vertices, drawn by one white toon material that
    // multiplies by them (as `staticBatch.ts` folds a booth's creams) — and
    // every lamp is an instance of it, **a tile of the park at a time**
    // (`core/tiledInstances.ts`). It was one instanced mesh per part across
    // the whole park: ten draws whenever any lamp was on the screen, with
    // every lamp drawn — on the Sky Cruiser 113 of 114 off the screen, 82 k
    // triangles a frame (`check:cull-audit`, #946). Now three draws a tile
    // (its body) by day, and a tile off the screen is not drawn.
    //
    // A part at its height in the lamp's frame is where it stood placed by
    // its own height on the sphere: `placeOnSphere` measures from the foot,
    // along the one local up, so the post leans as one piece either way.
    //
    // 316 triangles beside her, where the shaft is as wide as a finger on the
    // screen; the curls thinned and then dropped as it shrinks (`core/detail.ts`).
    const near = lampParts(NEAR);
    const far = lampParts({ round: 6, curl: [3, 6] });
    const tiny = lampParts({ round: 4, curl: null });
    const body = withLevels(near.body, [
      { shape: far.body, below: 110 },
      { shape: tiny.body, below: 32 },
    ], 2);

    for (const foot of this.feet) this.lanterns.push(upAt(foot.x, foot.y, foot.z, new Vector3()).multiplyScalar(LAMP_LANTERN_Y).add(foot));
    const lamps = this.feet.map((foot) => new Matrix4().compose(foot, tiltToSphere(foot.x, foot.y, foot.z, scratchQuaternion), UNIT_SCALE));
    this.standing = lamps;
    const tiled = (name: string, geometry: BufferGeometry, material: Material, shadows: boolean, matrices = lamps): TiledInstances => {
      const tiles = new TiledInstances({
        name,
        geometry,
        material,
        matrices,
        castShadow: shadows,
        receiveShadow: shadows,
      });
      this.group.add(tiles.group);
      return tiles;
    };
    this.posts = tiled('lamp-post', body, toonMaterial(0xffffff, { vertexColors: true }), true);
    // The lantern, lit from inside: its bright middle covers the housing's panes, and its flare runs out past them.
    this.flare = lampFlare('lamp-flare', this.posts.tiles[0]!);
    this.group.add(this.flare.mesh);
    // Solid as drawn: each part of every lamp a hull of its own (a hull of
    // the whole lamp would fill the air round the thin shaft between its
    // foot and its head). The curls are trimming, inside the shaft's reach.
    // Solid to the top of its finial, a ball too round to stand on: far over
    // her reach, and never the first step of a chain of tops she could hop
    // along across the park.
    for (const tile of this.posts.tiles) physics.solidInstanceParts(tile, near.solid, 'hull', 'lamp post');

  }

  update(): void {
    this.flare.update(this.hiddenBehindView ? 0 : clamp01(this.nightFactor));
  }

  /** Whether the posts are out of the keychain shop's shot — see {@link setHiddenBehindView}. */
  private hiddenBehindView = false;

  /** Out of the keychain shop's shot (`World.update`, while the shop's view is open). */
  setHiddenBehindView(hidden: boolean): void {
    if (hidden === this.hiddenBehindView) return;
    this.hiddenBehindView = hidden;
    for (const child of this.group.children) child.visible = !hidden;
  }

  /** Takes raised lamp `index` out of the park, or puts it back: the platform it is on comes and goes (`RailRace.platformShown`). */
  setRaisedShown(index: number, shown: boolean): void {
    if (this.away.has(index) !== shown) return;
    if (shown) this.away.delete(index);
    else this.away.add(index);
    const lamp = this.lampPositions.length + index;
    this.posts.setMatrixAt(lamp, shown ? this.standing[lamp]! : NOT_THERE);
    this.posts.commit();
    this.flare.setShown(this.posts.locate(lamp).row, shown);
  }
  private readonly away = new Set<number>();

  dispose(): void {
    this.flare.dispose();
  }
}

/** How much ground a lamp's foot claims, for the planner's spacing (its solid is its drawing). */
export const LAMP_RADIUS = 0.22;

/** A lamp's parts, foot to finial: the base, the shaft, the lantern's housing and its cap, and the ball on top. */
const BASE_HEIGHT = 0.28;
const SHAFT_LENGTH = 2.35;
export const HOUSING_HEIGHT = 0.55;
/** The middle of the lantern, up the post. */
export const LAMP_LANTERN_Y = BASE_HEIGHT + SHAFT_LENGTH + HOUSING_HEIGHT / 2;
const CAP_HEIGHT = 0.34;
const FINIAL_RADIUS = 0.09;
const FINIAL_Y = BASE_HEIGHT + SHAFT_LENGTH + HOUSING_HEIGHT + CAP_HEIGHT + FINIAL_RADIUS;
/** The top of the finial: the lamp's real height, which its solid stands to. */
export const LAMP_TOP = FINIAL_Y + FINIAL_RADIUS;

/**
 * Every lamp in the park, walked off the **real** path network.
 *
 * This used to re-author `paths.ts`'s control points as two hand-copied
 * tables, with a comment asking whoever moved a route to remember to come and
 * nudge them. Decision 5 made the routes generated, so those tables described a
 * park that no longer existed on any seed — the lamps were laid along a ring
 * road that had moved, which is why the lit stretches looked arbitrary and
 * sparse. {@link ROUTES} is the network as drawn, so walking it cannot drift.
 *
 * Every route is walked at {@link LAMP_SPACING}, alternating sides so the light
 * comes from both hands as you go, and each candidate must clear everything
 * around it (see {@link lampFits}). **A lamp that does not fit is skipped, never
 * shoved** — a forced lamp is a lamp inside a bench.
 *
 * Deterministic: no rng at all, just the solved routes, so one seed is one
 * lighting plan.
 */
/** One lamp slot the world phase decided: where it stands, or that it was left out. */
export type LampDecision = { readonly x: number; readonly z: number } | 'forgone';

// ------------------------------------------------------------------ helpers

const UNIT_SCALE = new Vector3(1, 1, 1);
const NOT_THERE = new Matrix4().makeScale(0, 0, 0);
const scratchQuaternion = new Quaternion();

const CURL_QUATERNION = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

/** How finely a lamp is drawn: sides round its post, and round and along each curl's tube. */
interface LampDetail {
  readonly round: number;
  readonly curl: readonly [tube: number, ring: number] | null;
}

/** A lamp's body in its own frame, and the parts of the body that are solid. */
const NEAR: LampDetail = { round: 10, curl: [5, 10] };

/** The park's street lamp as it is beside her, for a lamp that is not one of the park's (the Penguin House's hall): its foot at 0; what of it is solid; and how high the foot of its cap is. `pane`: its lantern's own colour. */
export const lampPostShape = (pane: Color): { body: BufferGeometry; solid: BufferGeometry[]; capY: number } => ({ ...lampParts(NEAR, pane), capY: BASE_HEIGHT + SHAFT_LENGTH + HOUSING_HEIGHT });

/** A street lamp's flare, for the lamps of `posts`. */
export const lampFlare = (name: string, posts: InstancedMesh): BulbGlow => new BulbGlow(name, posts, { reach: 1.9, middle: 0.42, front: 0.62, up: LAMP_LANTERN_Y, strength: 0.95 }, PALETTE.fairyWarm);

function lampParts(detail: LampDetail, pane = new Color(PALETTE.stonePinkLight)): { body: BufferGeometry; solid: BufferGeometry[] } {
  // The shaft's ends are buried in its foot and its housing, so it has none.
  const shaftGeometry = new CylinderGeometry(0.09, 0.13, SHAFT_LENGTH, detail.round, 1, true);
  const housingGeometry = new CylinderGeometry(0.3, 0.34, HOUSING_HEIGHT, 6);
  const shaftY = BASE_HEIGHT + SHAFT_LENGTH / 2;
  const capY = BASE_HEIGHT + SHAFT_LENGTH + HOUSING_HEIGHT + CAP_HEIGHT / 2;

  const base = painted(upThePost(new CylinderGeometry(0.16, 0.23, BASE_HEIGHT, detail.round), BASE_HEIGHT / 2), PALETTE.stonePinkDark);
  const shaft = painted(upThePost(shaftGeometry, shaftY), PALETTE.stonePinkDark);
  const housing = painted(upThePost(housingGeometry, LAMP_LANTERN_Y), pane);
  const cap = painted(upThePost(new ConeGeometry(0.38, CAP_HEIGHT, 6), capY), PALETTE.stonePinkDark);
  const finial = painted(upThePost(sphere(FINIAL_RADIUS, LUMP), FINIAL_Y), PALETTE.stonePink);
  // The decorative curl rings lie flat by default: stood upright round the pole.
  const curls = detail.curl
    ? [0.38, 0.78].map((up) =>
        painted(
          upThePost(new TorusGeometry(0.15, 0.045, detail.curl![0], detail.curl![1]), BASE_HEIGHT + SHAFT_LENGTH * up, CURL_QUATERNION),
          PALETTE.stonePink,
        ),
      )
    : [];
  const body = merged([base, shaft, ...curls, housing, cap, finial], 'body');
  return { body, solid: [base, shaft, housing, cap, finial] };
}

/** A copy of `geometry` turned by `turn`, then lifted `y` up the post: one of a lamp's parts in the lamp's own frame. */
function upThePost(geometry: BufferGeometry, y: number, turn?: Quaternion): BufferGeometry {
  const part = geometry.clone();
  if (turn) part.applyQuaternion(turn);
  part.translate(0, y, 0);
  return part;
}

/** `geometry` with every vertex coloured `colour` (linear, as a material's colour is held), for a white material to multiply by. */
function painted(geometry: BufferGeometry, colour: number | Color): BufferGeometry {
  const { r, g, b } = new Color(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([r, g, b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

/** Parts merged into one geometry, or a clear failure naming what would not merge. */
function merged(parts: BufferGeometry[], what: string): BufferGeometry {
  const geometry = mergeGeometries(parts);
  if (!geometry) throw new Error(`LampPosts: the lamp's ${what} parts would not merge`);
  return geometry;
}
