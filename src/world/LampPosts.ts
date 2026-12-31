import { BufferAttribute, Color, type BufferGeometry, ConeGeometry, CylinderGeometry, Group, type InstancedMesh, type Material, Matrix4, MeshBasicMaterial, PlaneGeometry, PointLight, Quaternion, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../core/palette';
import { glowTexture } from '../core/textures';
import { BulbGlow } from './bulbGlow';
import { toonMaterial } from '../art/style/materials';
import { clamp01, smoothstep } from '../core/mathUtils';
import { terrainHeight, tiltToSphere, upAt } from './terrain';
import { bendGeometryOntoSphere, sphereGridSegments } from './geo/warp';
import type { FrameContext, GameSystem } from '../core/types';
import type { Physics } from '../physics/Physics';
import { LUMP, sphere, withLevels } from '../core/detail';
import { TiledInstances } from '../core/tiledInstances';
import { PARK_LIGHTS_ON_ABOVE } from '../core/constants';
import { notToon } from '../art/style/notToon';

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
 * Performance: 18 lamps would mean 18 real lights, which is exactly what
 * {@link FairyLights} avoids and so does this. Every lamp gets a cheap fake —
 * a baked ground-glow decal disc — and only a handful of real
 * {@link PointLight}s exist at all, reassigned every frame to whichever lamps
 * are nearest the player.
 *
 * There is no bulb mesh. There was one, from the first lamp (c081a582a): a
 * ball 0.135 m across, breathing with the fairy lights' formula — drawn wholly
 * inside the housing, an opaque prism at least 0.26 m from its axis to every
 * side, so it was never on any screen. It cost a draw a tile and a colour
 * write a lamp a frame (#946).
 */
/**
 * ## Why these four numbers are what they are
 *
 * The family asked for the lit area around every night light to be **about
 * three times greater in radius**. Tripling `distance` alone does not do that,
 * and this is the trap worth writing down: three.js's falloff is
 *
 * ```
 * E = intensity / d^decay  ×  (1 - (d/distance)^4)^2
 * ```
 *
 * so `distance` is only a *hard outer edge*. At the old decay of 1.8 the
 * `1/d^decay` term had already taken the light down to nothing well inside the
 * old edge, and moving the edge out just extends a curve that has already
 * died. Nothing visible would have changed, which is exactly what the family
 * would have reported.
 *
 * What actually trebles the pool is **lowering the decay**, and the reason is
 * worth understanding. Raising `intensity` at a fixed decay also works on
 * paper — the radius at which the light fades out goes as
 * `(intensity/threshold)^(1/decay)`, so trebling the radius at decay 1.8 needs
 * `3^1.8 ≈ 7.2×` the intensity — but that same 7.2× lands on the ground
 * directly under the lamp too, and blows it out to white. Flattening the
 * falloff instead spreads the light the lamp already has over a bigger area,
 * which is what a wider pool physically *is*.
 *
 * So: decay 1.8 → 1.0, and intensity solved (9 → 3.48) to hold the brightness
 * directly under the lamp exactly where it was. Verified numerically against
 * the formula above — the ground radius goes 6.9 m → 20.5 m, and the ratio
 * holds between 2.9× and 3.1× at every visibility threshold tested rather than
 * hitting 3× at one cherry-picked cut-off.
 *
 * Decay 1.0 is inverse-linear rather than the inverse-square of a bare bulb.
 * That is deliberate and it is not physical: it is the falloff of a long strip
 * light, and it gives the broad soft-edged wash a cosy park wants instead of a
 * spotlight with a hard rim.
 */
const LIGHT_INTENSITY = 3.48;
/**
 * The park's one pool-of-light falloff, exported so a room lit by lamps
 * (`library/lighting.ts`) dies the same way as the paths do by asking, not by
 * keeping a copy.
 */
export const LIGHT_DECAY = 1.0;
const LIGHT_DISTANCE = 30;

/** How far above the lamp's base the real light sits. */
const LIGHT_HEIGHT = 3.2;

/**
 * Size of the painted ground-glow plane, tripled with everything else
 * (was 4.2). This is the pool the family actually sees on **every** lamp —
 * only {@link REAL_LIGHTS} of the thirteen get a real light — so if it did not
 * grow with the rest, twelve lamps out of thirteen would look untouched.
 *
 * Kept at three times the radius rather than stretched out to meet the real
 * light's new 20.5 m: it was 2.1 m against a 6.9 m light pool before, and it
 * is 6.3 m against a 20.5 m one now, so the two stay in exactly the
 * relationship they have always had — a bright painted core inside a wider,
 * softer wash. Making it reach the full 20.5 m would mean thirteen 41-metre
 * transparent quads on a lawn that is only about 110 m across, which is
 * several screens of overdraw every night frame on a phone.
 */
const GLOW_SIZE = 12.6;

/**
 * How far the glow plane floats above its lamp's base (was 0.03).
 *
 * The plane is flat and the park is not. Measured across all thirteen lamps:
 * within the old 2.1 m radius the ground never rose more than 0.04 m above the
 * lamp's own base, so 0.03 very nearly held. Within the new 6.3 m it rises as
 * much as **0.13 m, at ten lamps out of thirteen** — the disc would be buried
 * on its uphill side and clip against the grass along a hard straight line,
 * which is the opposite of a soft pool of light.
 *
 * Lifting it clear is the cheap fix. Draping the glow over the terrain instead
 * would look better still, but each lamp would then need its own vertex data
 * and the whole thing stops being one instanced draw call. At 0.25 m under a
 * 12.6 m disc — 2% of its width — the parallax against the grass is about
 * 0.3 m at the camera's fixed 38°, which is nothing on a soft gradient.
 */
const GLOW_LIFT = 0.25;

/**
 * How many lamps hold a real {@link PointLight} at once.
 *
 * Three was plenty when the pool was 6.9 m: the hand-over between one lamp and
 * the next happened at a median 14.8 m, by which distance the old light had
 * been cut off entirely and contributed exactly nothing, so the swap was
 * invisible. At 20.5 m that is no longer true — a light being handed over at
 * 14.8 m is still worth 0.44 where it stands, and a distant pool would visibly
 * blink from one lamp to the next as the player walks.
 *
 * Five moves the median hand-over out to 26.7 m. **Paid for by giving two back
 * from `FairyLights`**, which drops 5 → 3 in the same change: with its own
 * pool trebled to about 40 m, three sources cover the plaza several times
 * over. The park's total point-light count is unchanged.
 */
const REAL_LIGHTS = 5;

/**
 * Where a real light starts fading out, as a fraction of the hand-over
 * distance — see {@link LampPosts.update}.
 *
 * Five lights alone would leave a worst case: where the lamps bunch up, the
 * hand-over can happen as close as 17.4 m, and there the light is still worth
 * 0.15. This closes it exactly rather than approximately. A light is faded on
 * how far *its own lamp* is from the player, reaching zero at the boundary —
 * and because the two lamps swapping places are by definition the same
 * distance away at the moment they swap, the outgoing light is always at
 * exactly zero when it goes. The hand-over cannot pop, whatever the lamp
 * spacing, and it costs no extra lights.
 */
const HANDOVER_FADE = 0.75;

export class LampPosts implements GameSystem {
  readonly name = 'lampPosts';
  readonly group = new Group();

  /** 0 = off (daytime), 1 = fully lit. Set by World from DayNight, same gating as FairyLights. */
  nightFactor = 0;
  /**
   * The same by the clock alone. The sky the ferris wheel flies into is dark at noon and the
   * lamps glow then as at night, but their real lights stay as they were: too far below her
   * to see, and more lights in the park is another program for everything in it.
   */
  clockNight = 0;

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
  private readonly groundGlow: Group;
  private readonly groundGlowMaterial: MeshBasicMaterial;
  private readonly lights: PointLight[] = [];
  /**
   * Working set for {@link assignNearestLights}, sized once to the number of
   * real lights. These used to be two array literals built fresh every frame —
   * named on ARCHITECTURE-REVIEW's list of allocation suspects behind the
   * family's GC-pause complaint. Same search, no garbage.
   */
  private readonly nearestIndex: Int32Array;
  private readonly nearestDistance: Float64Array;
  /** How many of {@link lights} `assignNearestLights` actually placed this frame. */
  private assigned = 0;

  /** Draws the lamps the world phase decided (`worldPhase.ts`, {@link lampBuilder}). */
  constructor(physics: Physics, positions: readonly (readonly [number, number])[], raised: readonly Vector3[] = []) {
    this.group.name = 'lamp-posts';

    for (const [x, z] of positions) {
      const ground = terrainHeight(x, z);
      this.lampPositions.push(new Vector3(x, ground, z));
    }
    this.raised = raised;
    this.feet = [...this.lampPositions, ...raised];
    const count = this.feet.length;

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

    // --- ground-glow pool: one shared material, fades with nightFactor at the
    // material level (no per-instance opacity in three.js), so it is fully
    // invisible all day rather than a faint disc sitting on the daylit grass. -
    this.groundGlowMaterial = notToon('light', new MeshBasicMaterial({
      map: glowTexture(PALETTE.fairyWarm),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }));
    // A pool 12.6 m across is big enough for Jim's 13 cm rule (`geo/warp.ts`):
    // built with a vertex every 2 m or so, then warped once onto the planet, so
    // its corners lie on the grass instead of standing 18 cm off it.
    const glowPlane = new PlaneGeometry(GLOW_SIZE, GLOW_SIZE, sphereGridSegments(GLOW_SIZE), sphereGridSegments(GLOW_SIZE));
    // Lifted *before* it is bent, so the pool lies GLOW_LIFT over the planet
    // all the way out — a shell round the planet's own centre. Bent first and
    // lifted after, its rim sat a fifth of a millimetre off that shell, and
    // read as never warped at all (the 13 cm rule, `bigThingsAreWarpedOntoThePlanet`).
    // flat-ok: laid and lifted in its own flat frame, then bent onto the planet whole by bendGeometryOntoSphere on the next line
    glowPlane.rotateX(-Math.PI / 2).translate(0, GLOW_LIFT, 0);
    const glowGeometry = bendGeometryOntoSphere(glowPlane);
    // None for a lamp on a platform: its pool would hang in the air past the platform's edges.
    this.groundGlow = tiled('lamp-ground-glow', glowGeometry, this.groundGlowMaterial, false, lamps.slice(0, this.lampPositions.length)).group;

    // --- the real lights: a small fixed pool, handed to whichever lamps are
    // nearest the player each frame (see `update`). -------------------------
    const realLightCount = Math.min(REAL_LIGHTS, count);
    for (let i = 0; i < realLightCount; i += 1) {
      const light = new PointLight(PALETTE.fairyWarm, 0, LIGHT_DISTANCE, LIGHT_DECAY);
      this.group.add(light);
      this.lights.push(light);
    }
    this.nearestIndex = new Int32Array(realLightCount);
    this.nearestDistance = new Float64Array(realLightCount);
  }

  update({ elapsed, playerPosition }: FrameContext): void {
    const lit = clamp01(this.nightFactor);
    const real = clamp01(this.clockNight);

    this.groundGlowMaterial.opacity = lit * 0.5;
    this.groundGlow.visible = !this.hiddenBehindView && lit > PARK_LIGHTS_ON_ABOVE;

    this.flare.update(this.hiddenBehindView ? 0 : lit);

    this.assignNearestLights(playerPosition);
    // The hand-over boundary: the distance to the furthest lamp currently
    // holding a real light. A light exactly at the boundary is the one about
    // to be taken away, so it is faded to nothing — see `HANDOVER_FADE`.
    let boundarySq = 0;
    for (let i = 0; i < this.assigned; i += 1) {
      const distSq = this.nearestDistance[i] as number;
      if (distSq > boundarySq) boundarySq = distSq;
    }
    const boundary = Math.sqrt(boundarySq);
    const fadeFrom = boundary * HANDOVER_FADE;

    for (let i = 0; i < this.lights.length; i += 1) {
      const light = this.lights[i];
      if (!light) continue;
      if (i >= this.assigned) {
        light.visible = false;
        continue;
      }
      // Keyed to the **lamp**, not to this light's slot in the pool. The pool
      // reshuffles which slot holds which lamp as the player walks, and point
      // lights are summed in the shader, so a pure permutation of the slots is
      // invisible — but only if nothing about a light depends on its slot.
      // Keying the flicker to `i` meant a lamp changing slots changed
      // brightness in one frame, worth up to 0.83 across the pool: a pop that
      // had nothing to do with the hand-over and survived every other fix.
      const lamp = this.nearestIndex[i] as number;
      const flicker = 0.86 + 0.14 * Math.sin(elapsed * 1.6 + lamp * 2.1);
      const distance = Math.sqrt(this.nearestDistance[i] as number);
      const handover = boundary > fadeFrom ? smoothstep(boundary, fadeFrom, distance) : 1;
      light.intensity = this.hiddenBehindView ? 0 : real * LIGHT_INTENSITY * flicker * handover;
      // **Dimmed to nothing, never hidden, as it is handed over.** Hiding the
      // light at the boundary changed how many lights the park has — nine or
      // ten as she walked — and every count is a shader program for every
      // material in sight: 60 programs linked mid-walk on one night's tour of
      // seed 5. One switch, the park's (`PARK_LIGHTS_ON_ABOVE`).
      light.visible = real > PARK_LIGHTS_ON_ABOVE;
    }
  }

  /**
   * The real lights this pool switches with the night — for the shader
   * warm-up, which compiles the park with them on and with them off
   * (`World.parkLightings`).
   */
  get switchedLights(): readonly PointLight[] {
    return this.lights;
  }

  /** Whether the posts are out of the keychain shop's shot — see {@link setHiddenBehindView}. */
  private hiddenBehindView = false;

  /**
   * **Out of the keychain shop's shot, without taking their lights out of the
   * park** (`World.update`, while the shop's view is open). Hiding the whole
   * group did both: three does not count a light under a hidden parent, so at
   * night opening the view dropped the park from fifteen lights to ten, and
   * every material in the shot linked a program for ten on the frame the
   * camera glided in. So the posts and glows are hidden one by one and
   * the lights stay, dimmed to nothing — the same picture, the same count
   * (`PARK_LIGHTS_ON_ABOVE`). Each child, not a new group round them: a new
   * ancestor would rename every lamp mesh's scene path, which the park's
   * acceptance is written against.
   */
  setHiddenBehindView(hidden: boolean): void {
    if (hidden === this.hiddenBehindView) return;
    this.hiddenBehindView = hidden;
    for (const child of this.group.children) {
      if (!(child as PointLight).isPointLight) child.visible = !hidden;
    }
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
    this.groundGlowMaterial.dispose();
    this.flare.dispose();
  }

  /** Hands the small pool of real lights to the lamps nearest the player. */
  private assignNearestLights(playerPosition: Vector3): void {
    const count = this.lights.length;
    if (count === 0) return;
    const bestIndex = this.nearestIndex;
    const bestDist = this.nearestDistance;
    let filled = 0;

    for (let i = 0; i < this.feet.length; i += 1) {
      const lamp = this.feet[i] as Vector3;
      const dx = lamp.x - playerPosition.x;
      const dz = lamp.z - playerPosition.z;
      const distSq = dx * dx + dz * dz;

      if (filled < count) {
        bestIndex[filled] = i;
        bestDist[filled] = distSq;
        filled += 1;
      } else {
        let worst = 0;
        for (let k = 1; k < count; k += 1) {
          if ((bestDist[k] as number) > (bestDist[worst] as number)) worst = k;
        }
        if (distSq < (bestDist[worst] as number)) {
          bestIndex[worst] = i;
          bestDist[worst] = distSq;
        }
      }
    }

    this.assigned = filled;
    for (let i = 0; i < filled; i += 1) {
      const light = this.lights[i];
      const lamp = this.feet[bestIndex[i] as number];
      if (!light || !lamp) continue;
      light.position.set(lamp.x, lamp.y + LIGHT_HEIGHT, lamp.z);
    }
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
