import { DynamicDrawUsage, InstancedMesh, Matrix4, Vector3, type Object3D } from 'three';
import { disposeTree } from '../../art/style/materials';
import { createFaceLife, type FaceLife } from '../../art/style/faceLife';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES, PLAYER_RADIUS } from '../../core/constants';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { cameraFocusLift } from '../../core/IsoCamera';
import { smoothstep, turnTowards } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { faceOnGround, upFor } from '../up';
import type { InviteStage, PetGuest, StageFloor } from './invites';
import { nodFor, type Nod } from './nods';
import { gather, solve, type Actor, type Shot, type Surroundings } from './shot';

/**
 * **"Do you want to join my adventure?"** (#1085) — the one scene of a pet being asked,
 * wherever she met it:
 *
 * 1. **come**: she walks up to it, or it comes out to her; they turn to each
 *    other while the camera comes down beside them;
 * 2. **ask**: she says it;
 * 3. **nod**: it looks at her and nods, in its own way (`nods.ts`);
 * 4. **out**: from a place she cannot follow, the fountain, it hops out to her;
 * 5. **card**: the Cute-o-dex shows it, when it has one to show;
 * 6. **home**: the pet falls in with her line and the camera goes back to hers.
 *
 * About four seconds. It never says no, and nothing here can end without the
 * pet in her line: it is hers already (`PetInvites.ask`).
 */

type Phase = 'come' | 'ask' | 'nod' | 'out' | 'card' | 'home' | 'over';

/** What she says. */
export const ASKING = 'Do you want to join my adventure?';

/** The camera's way down, and its way back, seconds. */
const DOWN = 1;
const BACK = 0.9;
/** The longest she waits for her walk, the pet and a clear stage before she asks all the same, seconds. */
const COME_MOST = 2.6;
/** The longest she waits for the picture to be found. */
const FIND_MOST = 1;
const ASK = 1.45;
const NOD = 1.15;
const HOP = 0.65;
const HOP_HEIGHT = 1.1;
/** How long the Cute-o-dex has to open before the scene goes on without it. */
const CARD_WAIT = 0.6;
/** Between the two of them, over their two widths, metres. */
const GAP = 0.2;
/** Near enough already: she turns where she stands. */
const NEAR_BY = 0.7;
/** Half the width of her, with her hair, her backpack or her wheelchair, metres. */
const HER_HEAD = 1.12;
const HER_TURN = 9;
const PET_TURN = 9;
/** How fast a pet trots over to her. */
const TROT = 3.4;
/** Nobody else within this of the two of them, or of the camera's view, metres. */
const STAGE_RADIUS = 0.9;
/** And this far behind them, so nobody stands at their shoulders. */
const BEHIND = 3.6;
/** …nor this far past either, metres. */
const AT_THEIR_BACKS = 1.5;
/** Each opens this much towards the camera, as people do in a film, so both faces show. Radians. */
const OPEN = 0.42;
/** Grass this near them, or in front of the camera, lies down. */
const GRASS_ROUND = 1.5;
const GRASS_LYING = 0.12;
const GRASS_SECONDS = 0.35;

interface Pose {
  readonly focus: Vector3;
  readonly yawDegrees: number;
  readonly pitchDegrees: number;
  readonly distance: number;
  readonly zoom: number;
}

const _up = /* @__PURE__ */ new Vector3();
const _at = /* @__PURE__ */ new Vector3();
const _matrix = /* @__PURE__ */ new Matrix4();
const _flat = /* @__PURE__ */ new Matrix4();

const bearing = (from: Readonly<Vector3>, to: Readonly<Vector3>): number => Math.atan2(to.x - from.x, to.z - from.z);

export class InviteScene {
  private readonly stage: InviteStage;
  private readonly guest: PetGuest;
  private readonly uid: string;
  private readonly bubble = new SpeechBubble({ id: 'pet-invite', item: '', kind: 'actionFeedback' }, PALETTE.markerPink, { overScenery: true });
  private readonly nod: Nod;
  private readonly face: FaceLife;
  private readonly reach: number;

  private phaseNow: Phase = 'come';
  private age = 0;
  private total = 0;
  /** Where she will stand, and where it will. */
  private readonly herSpot = new Vector3();
  private readonly petSpot = new Vector3();
  private walking = false;
  private readonly petFrom = new Vector3();
  private petTravel = 0;
  private petAge = 0;
  private petYaw: number;
  /** The scene moves the animal; false while its home does. */
  private mine: boolean;

  private finding: Generator<void, Shot> | null = null;
  private shot: Shot | null = null;
  /** The middle of the two of them as the picture has them. */
  private readonly pictured = new Vector3();
  private lookedAgain = false;
  private poseFrom: Pose;
  /** Her own zoom, to give back. */
  private zoomBefore: number;
  private poseNow: Pose;
  private cameraAge = 0;
  private engaged = false;
  private readonly focus = new Vector3();
  private grass: LyingGrass[] = [];
  private grassLies = 0;
  private welcomed = false;
  private readonly baseBody: { x: number; z: number };
  private readonly baseHead: { x: number; z: number } | null;

  constructor(stage: InviteStage, guest: PetGuest, uid: string) {
    this.stage = stage;
    this.guest = guest;
    this.uid = uid;
    this.mine = !guest.home;
    const { handle } = guest;
    this.nod = nodFor(guest.spec.id);
    // A snake's head leans well out in front of it.
    this.reach = guest.spec.id.startsWith('pet.snake') ? 0.8 : Math.min(0.75, Math.max(0.45, handle.height * 0.42));
    this.face = createFaceLife((expression) => handle.setExpression(expression));
    this.baseBody = { x: handle.body.rotation.x, z: handle.body.rotation.z };
    this.baseHead = handle.head ? { x: handle.head.rotation.x, z: handle.head.rotation.z } : null;
    const { camera, player, scene, labels } = stage;
    const root = handle.root;
    if (this.mine) {
      if (root.parent) scene.attach(root);
      else {
        scene.add(root);
        root.position.copy(guest.from ?? player.position);
      }
    }
    this.petFrom.copy(this.mine ? root.position : guest.home!.at);
    this.petYaw = bearing(this.petFrom, player.position);
    this.zoomBefore = camera.targetZoom;
    this.poseFrom = { focus: camera.focusPoint.clone(), yawDegrees: CAMERA_YAW_DEGREES, pitchDegrees: CAMERA_PITCH_DEGREES, distance: CAMERA_DISTANCE, zoom: camera.zoom };
    this.poseNow = this.poseFrom;
    scene.add(this.bubble.sprite);
    labels.add(this.bubble);
    labels.solo = this.bubble;
    this.chooseSpots();
    this.clearStage(null);
    this.finding = this.find();
    player.beaming = true;
  }

  /** How it is going, for the checks. */
  get phase(): Phase {
    return this.phaseNow;
  }
  /** The picture it settled on, for the checks. */
  get picture(): Shot | null {
    return this.shot;
  }
  get pet(): Object3D {
    return this.guest.handle.root;
  }
  /** The Cute-o-dex has its turn. */
  get cardTime(): boolean {
    return this.phaseNow === 'card';
  }

  /** One frame, last of all that moves. False when it is over. */
  update(dt: number, elapsed: number): boolean {
    const { player } = this.stage;
    this.age += dt;
    this.total += dt;
    if (player.riding && this.phaseNow !== 'home') this.finish();
    if (this.finding) this.look();
    if (this.shot && (this.engaged || !this.stage.cameraTaken())) this.cameraAge += dt;
    this.layGrass(dt);

    switch (this.phaseNow) {
      case 'come':
        if (this.comeTogether()) this.next('ask');
        break;
      case 'ask':
        if (this.age >= ASK) this.next('nod');
        break;
      case 'nod':
        if (this.age >= NOD) this.next(this.guest.home ? 'out' : 'card');
        break;
      case 'out':
        if (this.hopOut()) this.next('card');
        break;
      case 'card': {
        const card = this.stage.card();
        if (card === 'none' || (card === 'waiting' && this.age > CARD_WAIT)) this.next('home');
        break;
      }
      case 'home':
        if (this.age >= BACK) this.finish();
        break;
      case 'over':
        break;
    }
    if (this.phaseNow === 'over') return false;
    if (!this.welcomed) this.act(dt, elapsed);
    if (!this.walking && !player.riding && this.phaseNow !== 'home') player.turnTo(this.looksAt(player.position, this.petSpot), HER_TURN * dt);
    this.speak();
    return true;
  }

  /** This frame's picture. Placed, not chased: the ease is this scene's own (`exhibitCamera.ts`). */
  applyCamera(): Readonly<Vector3> | null {
    if (this.phaseNow === 'over' || !this.shot) return null;
    const { camera, player } = this.stage;
    if (!this.engaged) {
      // Another shot is still giving it back: her own zoom is what is there after.
      if (this.stage.cameraTaken()) return null;
      this.zoomBefore = camera.targetZoom;
      this.poseFromHere();
    }
    if (this.phaseNow === 'home') {
      const lift = cameraFocusLift(this.zoomBefore);
      const rig: Pose = {
        focus: upFor(player.position.x, player.position.y, player.position.z, new Vector3()).multiplyScalar(lift).add(player.position),
        yawDegrees: CAMERA_YAW_DEGREES,
        pitchDegrees: CAMERA_PITCH_DEGREES,
        distance: CAMERA_DISTANCE,
        zoom: this.zoomBefore,
      };
      this.poseNow = blend(this.shot, rig, smoothstep(0, 1, this.age / BACK), this.focus);
    } else {
      this.poseNow = blend(this.poseFrom, this.shot, smoothstep(0, 1, this.cameraAge / DOWN), this.focus);
    }
    const pose = this.poseNow;
    camera.snapShotOverride(pose.yawDegrees, pose.pitchDegrees, pose.distance);
    camera.snapShotZoom(pose.zoom);
    camera.snapTo(pose.focus);
    this.engaged = true;
    return pose.focus;
  }

  dispose(): void {
    if (this.phaseNow !== 'over') this.finish();
  }

  // ------------------------------------------------------------- the two of them

  /** Where they will be: near enough already, or she walks to it. */
  private chooseSpots(): void {
    const { player, physics } = this.stage;
    const { home } = this.guest;
    const her = player.position;
    if (home) {
      this.petSpot.copy(home.at);
      this.herSpot.copy(home.stand);
      if (her.distanceTo(this.herSpot) < 0.35) this.herSpot.copy(her);
      else this.walk();
      return;
    }
    const apart = PLAYER_RADIUS + this.reach + GAP;
    const away = her.distanceTo(this.petFrom);
    const towards = bearing(her, this.petFrom);
    this.petSpot.copy(this.petFrom);
    this.herSpot.copy(her);
    if (this.guest.from === undefined && away > apart + NEAR_BY) {
      _at.set(this.petFrom.x - Math.sin(towards) * apart, this.petFrom.y, this.petFrom.z - Math.cos(towards) * apart);
      if (this.runsClear(her, _at)) {
        this.herSpot.copy(_at);
        this.walk();
        if (this.walking) return;
        this.herSpot.copy(her);
      }
    } else if (this.guest.from === undefined && away >= apart - 0.1) return;
    // It comes to her: straight in front of it if there is room, else round to one side.
    const shape = { radius: this.reach * 0.8, height: Math.max(this.guest.handle.height, this.reach * 1.6) };
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, Math.PI]) {
      const spot = physics.standingSpot(shape, her.x + Math.sin(towards + turn) * apart, her.y, her.z + Math.cos(towards + turn) * apart, 0);
      if (!spot) continue;
      this.petSpot.set(spot.x, spot.y, spot.z);
      return;
    }
    // No room anywhere: right beside her, as a pet squeezes in.
    this.petSpot.set(her.x + Math.sin(towards) * apart, her.y, her.z + Math.cos(towards) * apart);
  }

  private walk(): void {
    const { x, y, z } = this.herSpot;
    this.walking = true;
    if (!this.stage.walk(x, y, z, () => (this.walking = false))) this.walking = false;
  }

  /** Whether she can walk straight from one to the other. */
  private runsClear(from: Readonly<Vector3>, to: Readonly<Vector3>): boolean {
    const { physics } = this.stage;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.4);
    const shape = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      if (!physics.standingSpot(shape, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t, 0, { people: false })) return false; // flat-ok: a point along a straight line
    }
    return true;
  }

  /** True once they are face to face, the camera is there and nobody is about. */
  private comeTogether(): boolean {
    const { player } = this.stage;
    const { home } = this.guest;
    if (this.walking && (player.position.distanceTo(this.herSpot) < 0.12 || this.age > COME_MOST - 0.4)) this.stage.stopWalk();
    // Held up on the way: it comes the rest of the way to her.
    if (!this.walking && !home && player.position.distanceTo(this.petSpot) > PLAYER_RADIUS + this.reach + GAP + NEAR_BY) this.chooseSpots();
    if (!this.walking) this.herSpot.copy(player.position);
    // Not where the picture was made for: another is found from here.
    if (this.shot && !this.finding && !this.lookedAgain && !this.walking && this.pictured.distanceTo(MIDDLE.copy(this.herSpot).add(this.petSpot).multiplyScalar(0.5)) > 0.35) {
      this.lookedAgain = true;
      this.finding = this.find();
    }
    const facing = Math.abs(turn(player.facing, this.looksAt(player.position, this.petSpot))) < 0.12;
    const there = !this.walking && facing && (home ? home.ready() : this.petAge >= this.petTravel);
    const down = this.shot !== null && !this.finding && this.cameraAge >= DOWN;
    if (this.age >= COME_MOST + FIND_MOST) return true;
    return there && down && (this.stage.clear() || this.age >= COME_MOST);
  }

  /** Facing `to`, opened a little towards the camera. */
  private looksAt(from: Readonly<Vector3>, to: Readonly<Vector3>): number {
    const straight = bearing(from, to);
    if (!this.shot) return straight;
    return straight + Math.max(-OPEN, Math.min(OPEN, turn(straight, bearing(from, this.shot.eye))));
  }

  /** The animal itself, while the scene has it: where it is, which way it looks, and what it does. */
  private act(dt: number, elapsed: number): void {
    const { handle } = this.guest;
    const { player } = this.stage;
    const { root } = handle;
    if (this.mine && this.phaseNow !== 'out') this.trot(dt);
    if (this.mine) {
      const target = this.looksAt(root.position, player.position);
      this.petYaw = turnTowards(this.petYaw, target, PET_TURN * dt);
      faceOnGround(root, this.petYaw);
    }
    // Its own way of nodding, on top of however it stands.
    const t = this.phaseNow === 'nod' ? Math.min(1, this.age / NOD) : this.phaseNow === 'card' || this.phaseNow === 'out' ? 1 : 0;
    const listening = this.phaseNow === 'ask' ? Math.sin(Math.min(1, this.age / ASK) * Math.PI) : 0;
    this.nod(t, listening, NODDED);
    if (this.mine) handle.update?.(dt, elapsed);
    handle.body.rotation.x = this.baseBody.x + NODDED.bow;
    if (handle.head && this.baseHead) {
      handle.head.rotation.x = this.baseHead.x + NODDED.nod;
      handle.head.rotation.z = this.baseHead.z + NODDED.tilt;
    }
    if (this.mine) {
      root.scale.set(1 + NODDED.squash * 0.5, 1 - NODDED.squash, 1 + NODDED.squash * 0.5);
      if (NODDED.hop > 0) root.position.copy(this.petSpot).addScaledVector(upFor(root.position.x, root.position.y, root.position.z, _up), NODDED.hop);
    }
    this.face.update(dt, this.phaseNow === 'come' ? 'neutral' : 'happy');
  }

  /** Over to its spot: a trot, or a hop out over the counter it comes from. */
  private trot(dt: number): void {
    const { handle, from } = this.guest;
    const { root } = handle;
    if (root.position.distanceToSquared(this.petSpot) < 1e-6) return;
    if (this.petTravel === 0 || this.petAge >= this.petTravel) {
      this.petFrom.copy(root.position);
      this.petTravel = Math.max(0.25, Math.min(from ? 0.6 : 1.4, this.petFrom.distanceTo(this.petSpot) / TROT));
      this.petAge = 0;
    }
    this.petAge = Math.min(this.petTravel, this.petAge + dt);
    const t = this.petAge / this.petTravel;
    root.position.lerpVectors(this.petFrom, this.petSpot, t);
    const hops = from ? 1 : Math.max(1, Math.round(this.petTravel / 0.3));
    const height = from ? 0.8 : 0.16;
    root.position.addScaledVector(upFor(root.position.x, root.position.y, root.position.z, _up), Math.abs(Math.sin(t * Math.PI * hops)) * height);
    handle.setWalkPhase((t * hops) % 1, t < 1 ? 0.7 : 0);
  }

  /** Out of the water and over the rim, to the ground beside her. */
  private hopOut(): boolean {
    const { handle, home } = this.guest;
    const { root } = handle;
    const { player, physics, scene } = this.stage;
    if (!this.mine) {
      home!.leave();
      scene.attach(root);
      this.mine = true;
      this.petFrom.copy(root.position);
      this.petYaw = bearing(root.position, player.position);
      // Beside her, on the camera's far side, so it lands behind nobody.
      const line = bearing(player.position, this.petFrom);
      const eye = this.shot ? bearing(player.position, this.shot.eye) : line;
      const side = turn(line, eye) > 0 ? -1 : 1;
      const apart = PLAYER_RADIUS + this.reach + GAP;
      const shape = { radius: this.reach * 0.8, height: Math.max(handle.height, this.reach * 1.6) };
      for (const by of [1.35, 1.7, -1.35, -1.7, 2.4, Math.PI]) {
        const way = line + side * by;
        const spot = physics.standingSpot(shape, player.position.x + Math.sin(way) * apart, player.position.y, player.position.z + Math.cos(way) * apart, 0.5);
        if (!spot) continue;
        this.petSpot.set(spot.x, spot.y, spot.z);
        break;
      }
    }
    const t = Math.min(1, this.age / HOP);
    root.position.lerpVectors(this.petFrom, this.petSpot, t);
    root.position.addScaledVector(upFor(root.position.x, root.position.y, root.position.z, _up), 4 * HOP_HEIGHT * t * (1 - t));
    handle.setWalkPhase(0.25, t < 1 ? 1 : 0);
    return t >= 1;
  }

  /** "Do you want to join my adventure?", over her head, until it has nodded. */
  private speak(): void {
    const saying = this.phaseNow === 'ask' || this.phaseNow === 'nod';
    this.bubble.setText(saying ? ASKING : null);
    if (!saying) return;
    const { player, camera } = this.stage;
    upFor(player.position.x, player.position.y, player.position.z, _up);
    _at.copy(player.position).addScaledVector(_up, player.topHeight + 0.42);
    // Towards the pet, so that it is over the two of them and wholly in the picture.
    _at.lerp(MIDDLE.copy(this.petSpot).addScaledVector(_up, player.topHeight + 0.42), 0.32);
    this.bubble.anchorAt(_at.x, _at.y, _at.z);
    this.bubble.updateScreenSize(camera);
  }

  // ------------------------------------------------------------- the picture

  /** A little more of the search for the picture. */
  private look(): void {
    const until = performance.now() + 3;
    while (this.finding && performance.now() < until) {
      const step = this.finding.next();
      if (!step.done) continue;
      this.finding = null;
      this.shot = step.value;
      this.poseFromHere();
      this.clearStage(step.value.eye);
      this.grass = findGrass(this.stage.scene, this.petSpot, this.herSpot, step.value.eye);
    }
  }

  private poseFromHere(): void {
    const { camera } = this.stage;
    this.poseFrom = this.engaged ? { ...this.poseNow, focus: this.poseNow.focus.clone() } : { ...this.poseFrom, focus: camera.focusPoint.clone(), zoom: camera.zoom };
    this.cameraAge = 0;
  }

  private *find(): Generator<void, Shot> {
    const { scene, camera, player, physics, people, ignore } = this.stage;
    const middle = this.herSpot.clone().add(this.petSpot).multiplyScalar(0.5);
    this.pictured.copy(middle);
    const around: Surroundings = yield* gather(scene, middle, [...ignore, this.guest.handle.root, this.bubble.sprite]);
    const her: Actor = { at: this.herSpot.clone(), height: player.topHeight, radius: PLAYER_RADIUS, wide: HER_HEAD, sunk: 0 };
    const pet: Actor = { at: this.petSpot.clone(), height: this.guest.handle.height, radius: this.reach, wide: this.reach * (this.guest.spec.id.startsWith('pet.snake') ? 1.9 : 1.45), sunk: this.guest.sunk ?? 0 };
    const standing = [...people()].map(({ at, radius, height }) => ({ at: at.clone(), radius, height }));
    // Not inside anything solid that has no drawn side to it.
    const lens = { radius: 0.2, height: 0.4 };
    return yield* solve(camera, around, standing, her, pet, CAMERA_YAW_DEGREES, (eye) => {
      upFor(eye.x, eye.y, eye.z, _up);
      return physics.standsClear(lens, eye.x - _up.x * 0.2, eye.y - _up.y * 0.2, eye.z - _up.z * 0.2);
    });
  }

  /** Everybody else off the floor they stand on, and off the way the camera looks. */
  private clearStage(eye: Readonly<Vector3> | null): void {
    const { herSpot: her, petSpot: pet } = this;
    // On past each of them, so nobody is at their backs either.
    const apart = Math.max(0.1, Math.hypot(her.x - pet.x, her.z - pet.z));
    const x = ((her.x - pet.x) / apart) * AT_THEIR_BACKS;
    const z = ((her.z - pet.z) / apart) * AT_THEIR_BACKS;
    const points = [her.x + x, her.z + z, pet.x - x, pet.z - z];
    if (eye) {
      const x = (her.x + pet.x) / 2;
      const z = (her.z + pet.z) / 2;
      const off = BEHIND / Math.max(0.1, Math.hypot(x - eye.x, z - eye.z));
      points.unshift(x + (x - eye.x) * off, z + (z - eye.z) * off, eye.x, eye.z);
    }
    const floor: StageFloor = { points, radius: STAGE_RADIUS };
    this.stage.keepOff(floor);
  }

  private layGrass(dt: number): void {
    const to = this.phaseNow === 'home' ? 0 : 1;
    if (this.grass.length === 0 || this.grassLies === to) return;
    const step = dt / GRASS_SECONDS;
    this.grassLies = to > this.grassLies ? Math.min(1, this.grassLies + step) : Math.max(0, this.grassLies - step);
    for (const patch of this.grass) patch.lie(this.grassLies);
  }

  // ------------------------------------------------------------- on to the next

  private next(phase: Phase): void {
    this.phaseNow = phase;
    this.age = 0;
    if (phase === 'home') {
      this.stage.keepOff(null);
      this.welcome();
      this.stage.player.beaming = false;
    }
  }

  /** The animal of the scene goes, and hers stands where it stood. */
  private welcome(): void {
    if (this.welcomed) return;
    this.welcomed = true;
    const { handle, home } = this.guest;
    if (!this.mine) {
      home?.leave();
      this.petSpot.copy(this.stage.player.position);
    }
    handle.root.removeFromParent();
    if (handle.dispose) handle.dispose();
    else disposeTree(handle.root);
    this.stage.welcome(this.uid, this.petSpot, this.petYaw);
  }

  private finish(): void {
    if (this.phaseNow === 'over') return;
    const { stage } = this;
    if (this.walking) stage.stopWalk();
    this.welcome();
    this.phaseNow = 'over';
    stage.keepOff(null);
    stage.player.beaming = false;
    for (const patch of this.grass) patch.lie(0);
    stage.labels.solo = null;
    stage.labels.remove(this.bubble);
    this.bubble.sprite.removeFromParent();
    this.bubble.dispose();
    if (this.engaged) {
      stage.camera.setZoomTarget(this.zoomBefore);
      stage.camera.clearPoseOverride();
    }
  }
}

const MIDDLE = /* @__PURE__ */ new Vector3();
const NODDED = { nod: 0, tilt: 0, bow: 0, squash: 0, hop: 0 };

/** The short way round from one bearing to another. */
function turn(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Between two pictures. The tilt flattens late coming in and lifts early going
 * out, so the camera is high whenever it is far and passes over what is round
 * them; how far off it is and how close it frames go evenly to the eye.
 */
function blend(from: Pose, to: Pose, t: number, focus: Vector3): Pose {
  const round = turn((from.yawDegrees * Math.PI) / 180, (to.yawDegrees * Math.PI) / 180);
  const tilt = to.distance < from.distance ? t * t : 1 - (1 - t) * (1 - t);
  return {
    focus: focus.lerpVectors(from.focus, to.focus, t),
    yawDegrees: from.yawDegrees + ((round * 180) / Math.PI) * t,
    pitchDegrees: from.pitchDegrees + (to.pitchDegrees - from.pitchDegrees) * tilt,
    distance: from.distance * Math.pow(to.distance / from.distance, t),
    zoom: from.zoom * Math.pow(to.zoom / from.zoom, t),
  };
}

/** One mesh's long grass that is in the way: laid down for the scene, and up again after it. */
class LyingGrass {
  private readonly mesh: InstancedMesh;
  private readonly tufts: { readonly index: number; readonly stood: Matrix4 }[];

  constructor(mesh: InstancedMesh, tufts: { index: number; stood: Matrix4 }[]) {
    this.mesh = mesh;
    this.tufts = tufts;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }

  /** 0 as it grew, 1 lying. */
  lie(down: number): void {
    _flat.makeScale(1, 1 - (1 - GRASS_LYING) * down, 1);
    for (const { index, stood } of this.tufts) this.mesh.setMatrixAt(index, down === 0 ? stood : _matrix.multiplyMatrices(stood, _flat));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function findGrass(scene: Object3D, pet: Readonly<Vector3>, her: Readonly<Vector3>, eye: Readonly<Vector3>): LyingGrass[] {
  const found: LyingGrass[] = [];
  const near = (x: number, z: number, a: Readonly<Vector3>, b: Readonly<Vector3>): number => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  const visit = (object: Object3D): void => {
    if (!object.visible) return;
    if (object instanceof InstancedMesh && object.name.startsWith('castle-roof-grass')) {
      const tufts: { index: number; stood: Matrix4 }[] = [];
      for (let index = 0; index < object.count; index += 1) {
        object.getMatrixAt(index, _matrix);
        _at.setFromMatrixPosition(_matrix).applyMatrix4(object.matrixWorld);
        const { x, z } = _at;
        if (Math.min(near(x, z, her, pet), near(x, z, eye, her), near(x, z, eye, pet)) < GRASS_ROUND) tufts.push({ index, stood: _matrix.clone() });
      }
      if (tufts.length > 0) found.push(new LyingGrass(object, tufts));
    }
    for (const child of object.children) visit(child);
  };
  visit(scene);
  return found;
}
