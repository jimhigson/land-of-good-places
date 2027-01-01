import { Group, InstancedMesh, Mesh, Object3D, PerspectiveCamera, Raycaster, SRGBColorSpace, Sprite, SpriteMaterial, TorusGeometry, Vector2, Vector3 } from 'three';
import { bucketShapes, fishShape } from '../../art/models/penguins';
import { notToon } from '../../art/style/notToon';
import { toonMaterial } from '../../art/style/materials';
import { iconImage, type IconName } from '../../core/icons';
import { angleDelta, clamp } from '../../core/mathUtils';
import { paintedTexture } from '../../core/paintedTexture';
import { playPurchaseChime, playSurpriseChime } from '../../ui/chime';
import { BUCKET, POOL, fenceZ } from './layout';
import { FeedingGame, MOST_FISH, landing, type ThrownFish } from './feedingGame';
import { FeedingHud } from './feedingHud';
import type { Penguin, Penguins } from './Penguins';
import { playMeep } from './sound';

/** Her eyes at feeding time, in the picture's frame: over the wall, a little up. */
const EYE = { x: -0.6, y: 2.35, z: fenceZ(-0.6) + 1.1 } as const;
/** Which way she looks to begin with, and how far she can look round from there, radians. */
const AHEAD = 0.42;
const ROUND = 1.05;
const DOWN = 0.4;
/** The hand the fish comes from, in front of her eyes. */
const HAND = { x: 0.24, y: -0.4, z: -1.05 } as const;
/** How fast the ring goes, metres a second. */
const RING_SPEED = 5.5;
const DANCE_SECONDS = 5;
/** How far over its head each one's sign is. */
const SIGN_UP = 0.34;
const SIGN = 0.42;

/**
 * **Feeding time as she sees it** (`feedingGame.ts` has its rules): through her
 * own eyes over the wall, a fish in her hand, and a sign over each penguin: a
 * fish while it is hungry, a heart once it has eaten.
 */
export class Feeding {
  readonly camera = new PerspectiveCamera(56, 1, 0.1, 120);
  readonly game: FeedingGame;
  private readonly root = new Group();
  private readonly fish: InstancedMesh;
  private readonly bucketFish: InstancedMesh;
  private readonly ring: Mesh;
  private readonly signs: Sprite[];
  private readonly hungrySign: SpriteMaterial;
  private readonly fedSign: SpriteMaterial;
  private hud: FeedingHud | null = null;
  private readonly leave: () => void;
  private readonly penguins: Penguins;
  private readonly aim = { x: -3, z: -1 };
  private ringShown = false;
  private yaw = AHEAD;
  private yawTo = AHEAD;
  private quiet = 0;
  private dancing = 0;
  private time = 0;
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly spot = new Object3D();
  private readonly hand = new Vector3();
  private readonly v = new Vector3();

  constructor(deps: { readonly picture: Group; readonly penguins: Penguins; readonly leave: () => void }) {
    const { penguins } = deps;
    this.penguins = penguins;
    this.leave = deps.leave;
    this.game = new FeedingGame(penguins);
    this.root.name = 'feeding-time';
    deps.picture.add(this.root);
    this.camera.name = 'feeding-time-eyes';
    this.root.add(this.camera);
    const scales = toonMaterial(0xffffff, { vertexColors: true });
    this.fish = new InstancedMesh(fishShape(), scales, MOST_FISH + 1);
    this.fish.name = 'thrown fish';
    this.fish.frustumCulled = false;
    this.bucketFish = new InstancedMesh(fishShape(), scales, 9);
    this.bucketFish.name = 'fish in the bucket';
    const { bucket, handle } = bucketShapes();
    const pail = new Mesh(bucket, toonMaterial(0x6fb7d6));
    const grip = new Mesh(handle, toonMaterial(0x5b6379));
    pail.name = 'fish bucket';
    grip.name = 'fish bucket handle';
    const stand = new Group();
    stand.name = 'the fish bucket';
    stand.position.set(BUCKET.x, 0, BUCKET.z);
    stand.add(pail, grip, this.bucketFish);
    deps.picture.add(stand);
    this.bucket = stand;
    this.pail = pail;
    this.ring = new Mesh(new TorusGeometry(0.42, 0.045, 6, 28).rotateX(Math.PI / 2), toonMaterial(0xff5fa2)); // flat-ok: the hall is its own flat space, off the sphere
    this.ring.name = 'where the fish will go';
    this.hungrySign = sign('fish');
    this.fedSign = sign('heart');
    this.signs = penguins.all.map(() => {
      const one = new Sprite(this.hungrySign);
      one.scale.setScalar(SIGN);
      one.renderOrder = 10;
      return one;
    });
    this.root.add(this.fish, this.ring, ...this.signs);
    this.fillBucket();
    this.showParts(false);
    penguins.onEat = (who) => this.eaten(who);
  }

  /** The bucket as it stands, for its solid and its rainbow; full when it is feeding time. */
  readonly bucket: Group;
  readonly pail: Mesh;

  setBucketFull(full: boolean): void {
    this.bucketFish.visible = full;
  }

  private fillBucket(): void {
    const { spot } = this;
    for (let i = 0; i < this.bucketFish.count; i += 1) {
      const turn = i * 2.4;
      const out = 0.05 + (i % 3) * 0.075;
      spot.position.set(Math.sin(turn) * out, 0.55 + (i % 3) * 0.035, Math.cos(turn) * out);
      // Head down, tails out of the top.
      spot.rotation.set(1.15 + (i % 2) * 0.3, turn, 0, 'YXZ');
      spot.scale.setScalar(1);
      spot.updateMatrix();
      this.bucketFish.setMatrixAt(i, spot.matrix);
    }
    this.bucketFish.instanceMatrix.needsUpdate = true;
  }

  mountUi(uiRoot: HTMLElement): void {
    this.hud ??= new FeedingHud(uiRoot, {
      throwAt: (x, y) => this.throwAt(x, y),
      pointAt: (x, y) => this.pointAt(x, y),
      turn: (by) => {
        this.yawTo = clamp(this.yawTo + by * this.acrossAngle(), AHEAD - ROUND, AHEAD + ROUND);
        this.yaw = this.yawTo;
        this.quiet = 0;
      },
      steer: (x, y, dt) => this.steer(x, y, dt),
      throwToRing: () => this.throwToRing(),
      leave: this.leave,
    });
  }

  /** A fish to where the ring is: the use button's throw, for whoever has the bucket. */
  throwToRing(): void {
    if (!this.playing || this.dancing !== 0) return;
    if (!this.ringShown) this.steer(0, 0, 0);
    this.throwTo(this.aim.x, this.aim.z);
  }

  /** The ring pushed about by a stick or the arrows: `y` is up the screen. */
  steerBy(x: number, y: number, dt: number): void {
    if (this.playing && this.dancing === 0) this.steer(x, y, dt);
  }

  /**
   * **Whose screen it is on.** `pane`: the half of the child who has the
   * bucket, with two playing: the words and the picture go into it and the
   * camera is shaped for it. A child who is not player one works it with her
   * own controls (`hall.ts`, `ownControls`); player one as every screen of hers.
   * Null: the whole screen, player one's alone.
   */
  ownedBy(pane: HTMLElement | null, ownControls = pane !== null): void {
    this.pane = pane;
    this.hud?.moveTo(pane, ownControls);
  }
  private pane: HTMLElement | null = null;

  get playing(): boolean {
    return this.game.playing;
  }

  start(): void {
    this.game.start();
    this.dancing = 0;
    this.quiet = 0;
    this.ringShown = false;
    this.yaw = this.yawTo = AHEAD;
    this.showParts(true);
    for (const one of this.penguins.all) this.hud?.fed(one.look.id, false);
    this.hud?.say('Give every penguin a fish!');
    this.look(0);
  }

  stop(): void {
    this.game.stop();
    this.penguins.dance(false);
    this.hud?.show(false);
    this.showParts(false);
  }

  /** The view has got there: the screen is hers. */
  arrived(there: boolean): void {
    if (this.playing) this.hud?.show(there);
  }

  /** False once the dance is over, and it is done. */
  update(dt: number): boolean {
    if (!this.playing) return true;
    this.time += dt;
    this.game.update(dt);
    this.look(dt);
    this.drawFish();
    this.drawSigns();
    const { ring } = this;
    ring.visible = this.ringShown && this.dancing === 0;
    ring.position.set(this.aim.x, landing(this.aim.x, this.aim.z).y + 0.05, this.aim.z);
    ring.scale.setScalar(1 + Math.sin(this.time * 6) * 0.06);
    if (this.dancing === 0) return true;
    this.dancing = Math.max(1e-6, this.dancing - dt);
    return this.dancing > 1e-6;
  }

  private showParts(on: boolean): void {
    this.fish.visible = on;
    this.ring.visible = false;
    for (const one of this.signs) one.visible = on;
  }

  // ------------------------------------------------------------- where she looks

  private acrossAngle(): number {
    return 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect);
  }

  private look(dt: number): void {
    const { camera } = this;
    const { pane } = this;
    const aspect = pane && pane.clientHeight > 0 ? pane.clientWidth / pane.clientHeight : typeof window === 'undefined' ? 1.6 : window.innerWidth / Math.max(1, window.innerHeight);
    if (Math.abs(aspect - camera.aspect) > 1e-3 || dt === 0) {
      camera.aspect = aspect;
      // Upright, taller: as much from side to side as there is room for.
      camera.fov = clamp(2 * Math.atan(Math.tan(0.62) / aspect) * (180 / Math.PI), 52, 74);
      camera.updateProjectionMatrix();
    }
    // Nothing thrown for a while: she looks round to whoever is still hungry.
    this.quiet += dt;
    if (this.quiet > 2.5 && !this.ringShown && this.dancing === 0) {
      const lost = this.game.hungry.map((one) => this.bearing(one.x, one.z)).sort((a, b) => Math.abs(angleDelta(this.yaw, a)) - Math.abs(angleDelta(this.yaw, b)))[0];
      if (lost !== undefined) this.turnToShow(lost);
    }
    this.yaw += (this.yawTo - this.yaw) * Math.min(1, dt * 3.5);
    camera.position.set(EYE.x, EYE.y, EYE.z);
    camera.rotation.set(-DOWN, this.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
  }

  /** The way from her eyes to a place: 0 straight ahead, left positive. */
  private bearing(x: number, z: number): number {
    return Math.atan2(EYE.x - x, EYE.z - z);
  }

  /** As far round as it takes for that way to be well in the picture. */
  private turnToShow(way: number): void {
    const room = this.acrossAngle() * 0.28;
    const off = angleDelta(this.yawTo, way);
    if (Math.abs(off) > room) this.yawTo = clamp(this.yawTo + off - Math.sign(off) * room, AHEAD - ROUND, AHEAD + ROUND);
  }

  // ------------------------------------------------------------------ throwing

  /** The place on the snow under a point of the picture: at a penguin's feet, if one is in the way. */
  private under(ndcX: number, ndcY: number): { x: number; z: number } | null {
    const { ray, v } = this;
    ray.setFromCamera(this.ndc.set(ndcX, ndcY), this.camera);
    // Into the picture's frame.
    this.root.worldToLocal(v.copy(ray.ray.origin).add(ray.ray.direction));
    const from = EYE;
    const way = v.sub(this.spot.position.set(from.x, from.y, from.z)).normalize();
    let near = Infinity;
    let hit: Penguin | null = null;
    for (const one of this.penguins.all) {
      const [x, y, z] = [one.x - from.x, one.y + one.look.tall * 0.55 - from.y, one.z - from.z];
      const along = x * way.x + y * way.y + z * way.z;
      const off = Math.hypot(x - way.x * along, y - way.y * along, z - way.z * along);
      if (along > 0 && along < near && off < one.look.tall * 0.42) [near, hit] = [along, one];
    }
    if (hit) return hit;
    // Over the far wall, or up in the roof: as far as there is snow that way.
    const far = way.y < -0.05 ? Math.min(20, (from.y + POOL.water) / -way.y) : 20; // flat-ok: the hall is its own flat space, off the sphere
    return { x: from.x + way.x * far, z: from.z + way.z * far };
  }

  private pointAt(ndcX: number, ndcY: number): void {
    const at = this.under(ndcX, ndcY);
    if (!at) return;
    const to = landing(at.x, at.z);
    this.aim.x = to.x;
    this.aim.z = to.z;
    this.ringShown = true;
  }

  private throwAt(ndcX: number, ndcY: number): void {
    const at = this.under(ndcX, ndcY);
    if (at) this.throwTo(at.x, at.z);
  }

  private throwTo(x: number, z: number): void {
    if (this.dancing > 0) return;
    this.hand.set(HAND.x, HAND.y, HAND.z).applyEuler(this.camera.rotation).add(this.camera.position);
    const to = this.game.throwTo(this.hand, x, z);
    if (!to) return;
    this.quiet = 0;
    this.turnToShow(this.bearing(to.x, to.z));
  }

  private steer(x: number, y: number, dt: number): void {
    this.ringShown = true;
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const to = landing(this.aim.x + (x * c - y * s) * RING_SPEED * dt, this.aim.z + (-x * s - y * c) * RING_SPEED * dt);
    this.aim.x = to.x;
    this.aim.z = to.z;
    this.turnToShow(this.bearing(to.x, to.z));
  }

  // -------------------------------------------------------------------- eaten

  private eaten(who: Penguin): void {
    if (!this.playing) return;
    playMeep(who.look.tall);
    this.hud?.fed(who.look.id, true);
    const { hungry } = this.game;
    if (hungry.length === 0) {
      this.dancing = DANCE_SECONDS;
      this.penguins.dance(true);
      this.hud?.say('Hooray! Everyone has a full tummy!');
      playSurpriseChime();
      return;
    }
    if (who.eaten === 1) playPurchaseChime();
    const last = hungry[0]!;
    if (hungry.length === 1) this.hud?.say(last.character.shy ? `${last.look.name} is shy. Find a quiet spot!` : `Only ${last.look.name} is hungry now!`);
    else this.hud?.say(who.eaten > 1 ? `${who.look.name} had ${who.eaten}! ${hungry.length} still hungry!` : `Yum, ${who.look.name}! ${hungry.length} still hungry!`);
  }

  // --------------------------------------------------------------------- drawn

  private drawFish(): void {
    const { spot, fish } = this;
    const put = (i: number, one: ThrownFish | null): void => {
      if (one) {
        spot.position.set(one.x, one.y + (one.landed ? 0.05 : 0), one.z);
        const flop = one.landed ? Math.max(0, 1 - (one.age - 0.8) / 1.5) * Math.sin(one.age * 22) * 0.35 : 0;
        spot.rotation.set(one.landed ? flop : one.age * -9, i * 1.9 + one.to.x * 7, one.landed ? Math.PI / 2 : 0, 'YXZ');
        spot.scale.setScalar(1.25);
      } else spot.scale.setScalar(0);
      spot.updateMatrix();
      fish.setMatrixAt(i, spot.matrix);
    };
    const thrown = this.game.fish;
    for (let i = 0; i < MOST_FISH; i += 1) put(i, thrown[i] ?? null);
    // The next one, in her hand.
    if (this.game.ready && this.dancing === 0) {
      spot.position.set(HAND.x, HAND.y + Math.sin(this.time * 3) * 0.012, HAND.z).applyEuler(this.camera.rotation).add(this.camera.position);
      // Side on, its head up and to the left.
      spot.rotation.set(-0.55, this.yaw - 1.9, 0, 'YXZ');
      spot.scale.setScalar(0.62);
    } else spot.scale.setScalar(0);
    spot.updateMatrix();
    fish.setMatrixAt(MOST_FISH, spot.matrix);
    fish.instanceMatrix.needsUpdate = true;
  }

  private drawSigns(): void {
    this.penguins.all.forEach((one, i) => {
      const at = this.signs[i]!;
      at.material = one.eaten > 0 ? this.fedSign : this.hungrySign;
      const swims = one.y < -0.2 ? 0.55 : one.look.tall; // flat-ok: the hall is its own flat space, off the sphere
      at.position.set(one.x, Math.max(one.y, -POOL.water) + swims + SIGN_UP + Math.sin(this.time * 3 + i) * 0.03, one.z);
    });
  }

  dispose(): void {
    this.hud?.dispose();
    this.fish.dispose();
    this.bucketFish.dispose();
  }
}

/** One of the game's drawings on a white disc, always facing her. */
function sign(name: IconName): SpriteMaterial {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = '#fffdf8';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    const drawing = iconImage(name, 128, () => (texture.needsUpdate = true));
    if (drawing) ctx.drawImage(drawing, 18, 18, 92, 92);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  return notToon('picture', new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
}
