import { Group, Mesh, MeshToonMaterial, Vector3, type Camera, type Object3D } from 'three';
import type { WarmVariant } from '../boot/shaderWarmup';
import { besideLine } from '../core/besideLine';
import { fadeInk, outlineStays } from '../core/inkLook';
import { damp } from '../core/mathUtils';
import {
  CAPSULE_SAMPLES,
  MAX_LINE_T,
  NEAR_PLAYER_RADIUS,
  SIGHTLINE_MARGIN,
} from './foliageFadeTuning';
import type { FrameContext, GameSystem } from '../core/types';
import { type FoliageOccluder, type Scenery } from './Scenery';
// The geometry itself comes from the tree model both the park and the cat bus's
// lane build from — sharing the object is what makes a stand-in pixel-identical.
import { FOLIAGE_GEOMETRY, foliageMaterial } from './treeModel';
import { placeOnSphere } from './terrain';

/**
 * Fades out any tree standing between the camera and the player.
 *
 * The camera is fixed now (design feedback #16 — no more rotating round a
 * tree that's in the way), so a trunk or canopy that happens to line up with
 * the player used to hide them completely, for as long as they stood there —
 * observed live, repeatedly, once the camera stopped moving. This is the
 * standard isometric-game fix: nothing here is a real occlusion query (no
 * raycast against the actual meshes, no render-to-texture silhouette test),
 * just a cheap distance check against the camera→player line, because that is
 * all a tree in the way actually needs.
 *
 * ### How a tree fades
 *
 * `Scenery`'s foliage is instanced — one draw call for every trunk in the
 * park, another for every round canopy, another for every cone — and an
 * `InstancedMesh` has no per-instance opacity to animate. So instead of
 * trying to fade the instance itself, the moment a tree starts occluding:
 *
 *  1. Its instance(s) are hidden (`Scenery.setTreeHidden`) — a degenerate
 *     matrix, not a removal, so this costs nothing per frame.
 *  2. A translucent look-alike — built from the exact same unit geometry,
 *     positioned, scaled and coloured to match — takes its place from a small
 *     fixed pool of standâ€‘ins (see `FADE_POOL_SIZE`).
 *  3. The stand-in starts at full opacity, identical to how the instanced
 *     original just looked, so the swap itself is invisible, then eases down
 *     to `MIN_ALPHA`, while its ink line stays whole, with her in plain sight
 *     through it.
 *
 * When the tree stops occluding the process runs in reverse, and once the
 * stand-in is back to full opacity the original instance is restored and the
 * stand-in is freed — the swap the other way is just as invisible, because it
 * only ever happens once the two look identical again.
 *
 * ### Trees are not the only things in the way
 *
 * They were, for a while, and this file used to say so. The RiPika fountain
 * statue (#121) ended that: at 4x it hides a standing child anywhere within
 * 10.6 m of the fountain — 32.8 m² of walkable plaza, measured on the built
 * park — which is precisely the complaint above, arriving by a different route.
 *
 * So there are two kinds of occluder now, and the split is about **how a thing
 * fades**, not about what it is:
 *
 *  - **Instanced foliage** (`Scenery.foliageOccluders`) needs the stand-in
 *    machinery above, because an `InstancedMesh` has no per-instance opacity.
 *  - **{@link SightlineOccluder}** — anything that owns its own meshes and can
 *    therefore just turn its own materials down. It registers itself with
 *    {@link FoliageFade.addOccluder} and is handed an alpha; nothing here needs
 *    to know what it is.
 *
 * Registering a category rather than special-casing the statue matters: the
 * next tall thing in the park is one `setFade` away from getting out of the
 * way, instead of being one more patch to this file.
 *
 * The next tall things were the big buildings — the Land Hotel, the castle,
 * the library, the reptile house and the arcade (Jim, 16 Dec 2026). Each joins
 * as one more occluder, measured from what it draws (`buildingOccluder.ts`),
 * and fades through the statue's own `art/style/glassFade.ts`.
 *
 * Bushes still do not participate — they are short enough that they rarely
 * fully hide a standing child, and one she is pushing through is pressed down
 * below her face (`SoftBushes.ts`) — and the building's interior is a separate
 * space entirely (design feedback #30c), so nothing about it can ever occlude
 * the player in the park.
 */

/**
 * Something that can hide the player and can fade itself out of the way.
 *
 * Modelled as an upright **capsule** rather than the sphere a tree gets,
 * because the things that need this are tall: one sphere round an 8 m statue
 * has to be ~4.4 m across to contain it, and would then start fading whenever
 * the player walked anywhere near the fountain rather than only when the statue
 * was actually in front of them. A capsule tracks a tall silhouette closely for
 * two extra numbers.
 *
 * A tree is the degenerate case (`halfHeight` 0) and takes the same path.
 */
export interface SightlineOccluder {
  readonly x: number;
  readonly z: number;
  /** Vertical centre of the occluding volume, in world space. */
  readonly centreY: number;
  /** Half the occluder's height. 0 makes this a plain sphere, as a tree is. */
  readonly halfHeight: number;
  /** Horizontal radius of the capsule. */
  readonly radius: number;
  /** 1 = fully solid; {@link MIN_ALPHA} = faded as far as this system ever goes. */
  setFade(alpha: number): void;
  /**
   * What it fades. A faded material is a different shader program from the
   * solid one (`transparent` is in the key), so the warm-up compiles this
   * faded as well as solid — see {@link FoliageFade.fadedVariant}.
   */
  readonly root?: Object3D;
  /**
   * Optional: does what it draws really stand between the camera and her?
   * **Given, this answers instead of the capsule**, not after it. A capsule is
   * as wide as the widest thing it covers, at every height, so round a building
   * it also covers the air beside a tower and above a low wing — a station
   * tower faded with her 10 m away in plain view. And asked first, it also
   * vetoed real hits: a building's capsule stands set back from its front wall
   * and runs from the ground up, so with her standing *under* part of it — on
   * the Rail Race station's third landing, the top landing 3.4 m over her head
   * (17 Dec 2026) — it said "no" while the triangles said "yes", and the
   * landing stayed solid across her. `buildingOccluder` answers from its drawn
   * triangles. Omitted, the capsule's answer stands, as for the statue.
   */
  hides?(camera: Vector3, player: Vector3): boolean;
  /**
   * True while she is standing on it, at her feet: then it never fades,
   * whatever is in the way (the Rail Race station's flights, landings and
   * decks — `world/railRace/station.ts`'s `railRaceStationCarries`). Something
   * she stands on going see-through under her looks broken.
   */
  readonly carries?: (x: number, y: number, z: number) => boolean;
}

/** How many trees may be mid-fade at once. Generous for a fixed isometric view — normally 0 or 1. */
const FADE_POOL_SIZE = 6;

/** Largest number of parts (trunk + canopy/cone blobs) any tree has. See `Scenery.buildFoliage`. */
const MAX_PARTS = 4;

/**
 * How much of the body of what hides her is left, under its ink line, which
 * stays whole (`outlineStays`). Jim, 1 Jan 2027, having seen it with no body at
 * all: *"About 25% opacity for the non-outline drawing is about right"*.
 */
const MIN_ALPHA = 0.25;

/** Seconds for the opacity to close half the remaining distance to its target. */
const FADE_HALF_LIFE = 0.16;

// The four numbers tuning the sightline test live in `foliageFadeTuning.ts`, so
// that `scripts/check-statue-occlusion.mts` can import the same definitions
// instead of keeping copies that go stale silently. That module's header has the
// full reasoning, including why they cannot simply be exported from this file.
const NEAR_PLAYER_RADIUS_SQ = NEAR_PLAYER_RADIUS * NEAR_PLAYER_RADIUS;

/**
 * **Another picture of the park** (two players): the child it is of, and
 * what it is drawn through. A tree or a building between *her* camera and
 * her fades in *her* picture, as player one's does in hers
 * ({@link FoliageFade.watch}).
 */
export interface FadeWatcher {
  /** Where she is, or null while nothing in the park can be in her way (she is indoors). */
  position(): Readonly<Vector3> | null;
  /** The lens her picture is drawn through this frame. */
  lens(): Camera;
  /** Her picture is player one's too: one picture of them both, in which what hides either fades. */
  shares(): boolean;
}

interface FadeSlot {
  /** Index into `Scenery.foliageOccluders`, or -1 while this slot is free. */
  occluderIndex: number;
  /** How solid it is for player one, and, in {@link others}, for each {@link FadeWatcher} in turn. */
  alpha: number;
  readonly others: number[];
  /** Who has it in her way this frame, a bit each: 1 for player one, then the watchers in turn. It is a stand-in until nobody has. */
  wanting: number;
  readonly meshes: readonly Mesh[];
  readonly materials: readonly MeshToonMaterial[];
}

/** Where a child is who is not in the park: nothing is near her, and what she had faded comes back. */
const NOWHERE: Readonly<Vector3> = /* @__PURE__ */ new Vector3(1e7, 0, 1e7);

/** Nobody else has it faded (`FadeSlot.others`). */
function solid(others: readonly number[]): boolean {
  for (let k = 0; k < others.length; k += 1) if (others[k]! <= 0.995) return false;
  return true;
}

/** How far round her face leaves are in a close-up's way, metres: half her head. */
const CLOSE_UP_MARGIN = 0.4;

export class FoliageFade implements GameSystem {
  readonly name = 'foliageFade';
  readonly group = new Group();

  private readonly slots: FadeSlot[] = [];
  /** Which slot (if any) each occluder currently occupies. -1 = not fading. */
  private readonly occluderSlot: Int32Array;

  /**
   * Self-fading occluders, with the alpha each is currently eased to.
   *
   * No pool and no stand-ins: these own their meshes, so they are simply told
   * an alpha. That is the whole reason the two lists are separate — the pool
   * above exists only because instanced foliage cannot be faded in place.
   */
  private readonly selfFading: { readonly occluder: SightlineOccluder; alpha: number; readonly others: number[]; shown: number }[] = [];

  /** The other pictures of the park, with two players; none with one. */
  private watchers: readonly FadeWatcher[] = [];

  private readonly scenery: Scenery;
  /**
   * **The lens that draws the frame**, asked every frame — the park's own
   * isometric camera, or a ride's while one has the view (`Game`'s
   * `cameraOverride`). "Between the camera and her" means *this* camera: the
   * isometric rig keeps following her mid-ride, unseen, so asking it faded
   * whatever stood between her and a camera nobody was looking through. On
   * the Skyride, whose track runs through the castle on every seed (#113),
   * that was the castle, turned to glass round her as she rode through it —
   * Jim, 19 Dec 2026: *"the castle goes transparent if you go on the sky ride
   * and it goes through the castle"*. From a first-person seat the lens is at
   * her head, so nothing stands between them and nothing fades.
   */
  private readonly lens: () => Camera;
  /** Where {@link lens} is this frame, in world space. */
  private readonly leaves = new Vector3();
  private readonly lensAt = new Vector3();

  constructor(
    scenery: Scenery,
    lens: () => Camera,
  ) {
    this.scenery = scenery;
    this.lens = lens;
    this.group.name = 'foliage-fade';
    this.occluderSlot = new Int32Array(scenery.foliageOccluders.length).fill(-1);

    for (let s = 0; s < FADE_POOL_SIZE; s += 1) {
      const meshes: Mesh[] = [];
      const materials: MeshToonMaterial[] = [];
      for (let p = 0; p < MAX_PARTS; p += 1) {
        // A tree's first part is its trunk.
        const material = foliageMaterial(p === 0 ? 'bark' : 'leaves', { transparent: true, depthWrite: false, opacity: 1 });
        outlineStays(material, true);
        const mesh = new Mesh(FOLIAGE_GEOMETRY.trunk, material);
        mesh.visible = false;
        mesh.castShadow = true;
        this.group.add(mesh);
        meshes.push(mesh);
        materials.push(material);
      }
      this.slots.push({ occluderIndex: -1, alpha: 1, others: [], wanting: 0, meshes, materials });
    }
  }

  /** Nothing fades while this is set: the shot is not about her (the fireworks' drones fly over the castle). */
  resting = false;

  /** A picture taken from close up of this: leaves round it, or round the lens, are in the way as well as those between, and go altogether. */
  closeUp: Readonly<Vector3> | null = null;

  /**
   * **Two players: the other pictures of the park.** Each child's own
   * picture fades what is between her own camera and her, so one fade per
   * thing is kept for each of them ({@link fade}), and {@link scope} puts
   * each picture's in the scene just before it is drawn. In one picture of
   * both, what hides either child fades. An empty list is one player again.
   */
  watch(watchers: readonly FadeWatcher[]): void {
    this.watchers = watchers;
    for (const slot of this.slots) {
      slot.others.length = 0;
      for (let k = 0; k < watchers.length; k += 1) slot.others.push(1);
    }
    for (const entry of this.selfFading) {
      entry.others.length = 0;
      for (let k = 0; k < watchers.length; k += 1) entry.others.push(1);
    }
    this.show(null);
  }

  /** Each picture's own fades, put in the scene as that picture is drawn, and the frame's put back after the last (`game/views/viewScope.ts`). */
  readonly scope = {
    enter: (index: number): void => {
      if (this.watchers.length > 0) this.show(index);
    },
    leave: (): void => {
      if (this.watchers.length > 0) this.show(null);
    },
  };

  update(context: FrameContext): void {
    const { dt, playerPosition } = context;
    // World space: a ride's camera is mounted on its car, so its `position` is local.
    this.fade(0, dt, playerPosition, this.lens().getWorldPosition(this.lensAt));
    const { watchers } = this;
    if (watchers.length === 0) return;
    for (let k = 0; k < watchers.length; k += 1) {
      const watcher = watchers[k]!;
      this.fade(k + 1, dt, watcher.position() ?? NOWHERE, watcher.lens().getWorldPosition(this.lensAt));
    }
    this.show(null);
  }

  /**
   * How solid a fade with player one's `alpha` and the watchers' `others` is
   * drawn in picture `index`: its own child's. `null` is the frame's own,
   * between pictures and in one picture of everybody: player one's, and the
   * least of hers and of each child who shares her picture.
   */
  private shownIn(index: number | null, alpha: number, others: readonly number[]): number {
    if (index === 0) return alpha;
    if (index !== null) return others[index - 1] ?? alpha;
    let least = alpha;
    const { watchers } = this;
    for (let k = 0; k < watchers.length; k += 1) if (watchers[k]!.shares()) least = Math.min(least, others[k] ?? 1);
    return least;
  }

  /** Puts picture `index`'s fades in the scene ({@link shownIn}). Two players only. */
  private show(index: number | null): void {
    for (const slot of this.slots) {
      if (slot.occluderIndex === -1) continue;
      const alpha = this.shownIn(index, slot.alpha, slot.others);
      for (let p = 0; p < MAX_PARTS; p += 1) {
        if (!slot.meshes[p]?.visible) continue;
        const material = slot.materials[p];
        if (material) material.opacity = alpha;
      }
    }
    for (const entry of this.selfFading) {
      const alpha = this.shownIn(index, entry.alpha, entry.others);
      // Only when it is another picture's: a building's fade is written into every one of its materials.
      if (alpha === entry.shown) continue;
      entry.shown = alpha;
      entry.occluder.setFade(alpha);
    }
  }

  /**
   * One child's fades, eased a frame on: `who` 0 is player one (exactly what
   * {@link update} always did for her, written into the scene as it goes),
   * `who` k + 1 is watcher k, whose fades are only kept ({@link show} draws
   * them). `playerPosition` and `cameraPosition` are hers and her lens's.
   */
  private fade(who: number, dt: number, playerPosition: Readonly<Vector3>, cameraPosition: Vector3): void {
    const occluders = this.scenery.foliageOccluders;
    const closeUp = who === 0 ? this.closeUp : null;

    for (let i = 0; i < occluders.length; i += 1) {
      const occluder = occluders[i];
      if (!occluder) continue;

      const slotIndex = this.occluderSlot[i] ?? -1;
      const dxPlayer = occluder.x - playerPosition.x;
      const dzPlayer = occluder.z - playerPosition.z;
      const nearPlayer = dxPlayer * dxPlayer + dzPlayer * dzPlayer < NEAR_PLAYER_RADIUS_SQ;

      // Fast path: almost every tree, almost every frame — not currently
      // fading and nowhere near the player, so it cannot possibly be hiding
      // them. Skips the sightline maths entirely.
      if (slotIndex === -1 && !nearPlayer) continue;

      const wantsFade = nearPlayer && !this.resting && this.onSightline(cameraPosition, playerPosition, occluder, closeUp);

      if (slotIndex === -1) {
        if (wantsFade) this.beginFade(i, occluder, who);
        continue;
      }

      const slot = this.slots[slotIndex];
      if (!slot) continue;
      slot.wanting = wantsFade ? slot.wanting | (1 << who) : slot.wanting & ~(1 << who);
      if (who > 0) {
        // Another child's: kept, and drawn in her own picture (`show`).
        const alpha = damp(slot.others[who - 1] ?? 1, wantsFade ? MIN_ALPHA : 1, FADE_HALF_LIFE, dt);
        slot.others[who - 1] = alpha;
        if (slot.wanting === 0 && slot.alpha > 0.995 && solid(slot.others)) this.endFade(i);
        continue;
      }
      slot.alpha = damp(slot.alpha, wantsFade ? (closeUp ? 0 : MIN_ALPHA) : 1, FADE_HALF_LIFE, dt);
      for (let p = 0; p < MAX_PARTS; p += 1) {
        if (slot.meshes[p]?.visible) {
          const material = slot.materials[p];
          if (!material) continue;
          material.opacity = slot.alpha;
          // In a close-up the line goes with the leaves.
          fadeInk(material, this.closeUp ? slot.alpha : 1);
        }
      }

      // Still a stand-in while it is faded in another child's picture.
      if (slot.wanting === 0 && slot.alpha > 0.995 && solid(slot.others)) this.endFade(i);
    }

    // Self-fading occluders. Same sightline rule, no pool — see `selfFading`.
    for (const entry of this.selfFading) {
      const { occluder } = entry;
      const dx = occluder.x - playerPosition.x;
      const dz = occluder.z - playerPosition.z;
      // The cheap reject has to allow for the occluder's own size, and
      // **height matters more than girth** — which is the one thing the tree
      // path's flat 9 m gets away with only because trees are short.
      //
      // The camera looks down at 38°, so a point H above the player's head
      // occludes them from about H/tan(38°) ≈ 1.28·H further away
      // horizontally. The statue's top is ~8.3 m over a child's head, which is
      // ~10.6 m of horizontal reach — nowhere near the 9 m a trunk needs.
      //
      // Measured, not reasoned: with a flat 9 m + radius this left 1.5 m² of
      // ground where the child was still hidden and the statue never faded, at
      // 11.7–12.7 m out. `2 * halfHeight` covers the 38° case with room to
      // spare, and costs nothing — the reject still discards the whole park
      // bar one object, and there is no pool to exhaust.
      const reach = NEAR_PLAYER_RADIUS + occluder.radius + 2 * occluder.halfHeight;
      const nearPlayer = dx * dx + dz * dz < reach * reach;

      const carried = nearPlayer && (occluder.carries?.(playerPosition.x, playerPosition.y, playerPosition.z) ?? false);
      const wantsFade =
        nearPlayer &&
        !this.resting &&
        !carried &&
        (occluder.hides
          ? occluder.hides(cameraPosition, playerPosition)
          : this.capsuleOnSightline(cameraPosition, playerPosition, occluder));
      const target = wantsFade ? MIN_ALPHA : 1;

      if (who > 0) {
        // Another child's: kept, and drawn in her own picture (`show`).
        const now = entry.others[who - 1] ?? 1;
        if (now === target) continue;
        const next = carried ? target : damp(now, target, FADE_HALF_LIFE, dt);
        entry.others[who - 1] = Math.abs(next - target) < 0.002 ? target : next;
        continue;
      }

      // `damp` approaches its target asymptotically and never quite arrives, so
      // without the snap below this would keep writing materials every frame
      // for the whole life of the park. Snap, then skip once settled.
      if (entry.alpha === target) continue;
      // **What she is standing on is solid at once, not eased back.** Climbing
      // the Rail Race station, the next level up is faded while she is under
      // it, and carries her from the landing where its flight starts: eased
      // back, its first steps were see-through under her feet for 0.4 s
      // (measured from 0.48, 17 Dec 2026).
      entry.alpha = carried ? target : damp(entry.alpha, target, FADE_HALF_LIFE, dt);
      if (Math.abs(entry.alpha - target) < 0.002) entry.alpha = target;
      entry.shown = entry.alpha;
      occluder.setFade(entry.alpha);
    }
  }

  /**
   * Registers something that fades itself — see {@link SightlineOccluder}.
   *
   * Call once at construction. There is no pool to exhaust and no per-frame
   * cost beyond one distance check, so anything tall enough to hide a child is
   * welcome here.
   */
  addOccluder(occluder: SightlineOccluder): void {
    this.selfFading.push({ occluder, alpha: 1, others: this.watchers.map(() => 1), shown: 1 });
    occluder.setFade(1);
  }

  /**
   * **Everything that fades itself, faded — for the shader warm-up**
   * (`boot/shaderWarmup.ts`). Fading switches a material to `transparent`,
   * which is a different program (and a double-sided one is drawn as two), so
   * the first walk behind the fountain statue linked them on the frame she
   * could see: measured on seed 5 in WebKit, two on her first step behind it.
   * The warm-up compiles these roots with every occluder faded, then puts
   * each back to the fade it was at.
   */
  fadedVariant(): WarmVariant {
    const fading = this.selfFading.filter((entry) => entry.occluder.root !== undefined);
    return {
      name: 'faded',
      roots: fading.map((entry) => entry.occluder.root!),
      during: (fn) => {
        for (const entry of fading) entry.occluder.setFade(MIN_ALPHA);
        try {
          fn();
        } finally {
          for (const entry of fading) entry.occluder.setFade(entry.shown);
        }
      },
    };
  }

  dispose(): void {
    for (const slot of this.slots) {
      for (const material of slot.materials) material.dispose();
    }
    // `FOLIAGE_GEOMETRY` is shared with `Scenery`'s own instanced meshes and
    // outlives this system — nothing here owns it, so nothing here disposes it.
  }

  // -------------------------------------------------------------- internals

  /**
   * The cheap "camera→player line" test the file doc promises: closest point
   * on the segment from the camera to the player to this tree's bounding
   * sphere, in full 3D (not flattened to the ground plane) so the camera's
   * pitch is honoured for free. `t` outside (0, {@link MAX_LINE_T}) means the
   * tree is not between the two at all — behind the camera, or at (or past)
   * the player.
   */
  private onSightline(camera: Vector3, player: Readonly<Vector3>, occluder: FoliageOccluder, closeUp: Readonly<Vector3> | null): boolean {
    const { x, centreY, z, radius } = occluder;
    if (closeUp) return besideLine(this.leaves.set(x, centreY, z), camera, closeUp) < radius + CLOSE_UP_MARGIN;
    return this.pointOnSightline(camera, player, x, centreY, z, radius);
  }

  /** {@link onSightline} for one point and radius, so a capsule can reuse it. */
  private pointOnSightline(
    camera: Vector3,
    player: Vector3,
    x: number,
    y: number,
    z: number,
    radius: number,
  ): boolean {
    const abx = player.x - camera.x;
    const aby = player.y - camera.y;
    const abz = player.z - camera.z;
    const lengthSquared = abx * abx + aby * aby + abz * abz;
    if (lengthSquared < 1e-6) return false;

    const apx = x - camera.x;
    const apy = y - camera.y;
    const apz = z - camera.z;
    const t = (apx * abx + apy * aby + apz * abz) / lengthSquared;
    if (t <= 0 || t >= MAX_LINE_T) return false;

    const dx = x - (camera.x + abx * t);
    const dy = y - (camera.y + aby * t);
    const dz = z - (camera.z + abz * t);
    const limit = radius + SIGHTLINE_MARGIN;
    return dx * dx + dy * dy + dz * dz < limit * limit;
  }

  /**
   * The capsule version: samples the occluder's own vertical axis and asks the
   * point test at each height.
   *
   * Sampling rather than solving segment-to-segment distance in closed form,
   * deliberately. This is a fade *trigger*, not a physics query — the file doc
   * is explicit that none of this is a real occlusion test — and the existing
   * `SIGHTLINE_MARGIN` already blurs the edge by more than the sampling error.
   * {@link CAPSULE_SAMPLES} at 9 puts a sample every 1.03 m up an 8.24 m
   * statue, comfortably finer than its 2.4 m radius, so the line cannot thread
   * between two samples.
   */
  private capsuleOnSightline(
    camera: Vector3,
    player: Vector3,
    occluder: SightlineOccluder,
  ): boolean {
    if (occluder.halfHeight <= 0) {
      return this.pointOnSightline(
        camera,
        player,
        occluder.x,
        occluder.centreY,
        occluder.z,
        occluder.radius,
      );
    }
    for (let i = 0; i < CAPSULE_SAMPLES; i += 1) {
      const f = (i / (CAPSULE_SAMPLES - 1)) * 2 - 1;
      const y = occluder.centreY + f * occluder.halfHeight;
      if (this.pointOnSightline(camera, player, occluder.x, y, occluder.z, occluder.radius)) {
        return true;
      }
    }
    return false;
  }

  private beginFade(occluderIndex: number, occluder: FoliageOccluder, who: number): void {
    const slotIndex = this.slots.findIndex((slot) => slot.occluderIndex === -1);
    if (slotIndex === -1) return; // pool exhausted — vanishingly rare; that tree just stays solid

    const slot = this.slots[slotIndex];
    if (!slot) return;
    slot.occluderIndex = occluderIndex;
    slot.alpha = 1; // matches how the instanced original looked a moment ago — nothing pops
    slot.others.fill(1);
    slot.wanting = 1 << who;
    this.occluderSlot[occluderIndex] = slotIndex;

    for (let p = 0; p < MAX_PARTS; p += 1) {
      const mesh = slot.meshes[p];
      const material = slot.materials[p];
      const part = occluder.parts[p];
      if (!mesh || !material) continue;
      if (!part) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.geometry = FOLIAGE_GEOMETRY[part.kind];
      // **The stand-in has to be composed exactly the way the instance it
      // replaces was**, and `treeModel.ts` composes every trunk, canopy and
      // cone through `placeOnSphere` — a `part.position` is a height above the
      // ground under its own (x, z), not a world point. Copying it straight in
      // and setting `rotation.y` would put the look-alike upright beside a
      // leaning tree, and the whole design of this system is that the swap is
      // invisible: it happens at full opacity, so any mismatch reads as the
      // tree jumping.
      placeOnSphere(part.position, part.rotationY, mesh.position, mesh.quaternion);
      mesh.scale.copy(part.scale);
      material.color.setHex(part.colour).multiplyScalar(part.shade);
      material.opacity = slot.alpha;
      fadeInk(material, 1);
    }

    this.scenery.setTreeHidden(occluderIndex, true);
  }

  private endFade(occluderIndex: number): void {
    const slotIndex = this.occluderSlot[occluderIndex] ?? -1;
    if (slotIndex === -1) return;
    const slot = this.slots[slotIndex];
    if (slot) {
      slot.occluderIndex = -1;
      for (const mesh of slot.meshes) mesh.visible = false;
    }
    this.occluderSlot[occluderIndex] = -1;
    this.scenery.setTreeHidden(occluderIndex, false);
  }
}
