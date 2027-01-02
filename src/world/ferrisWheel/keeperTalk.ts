import { Vector3 } from 'three';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES, cameraViewHalfHeight, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../core/constants';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { FERRIS_KIOSK_SILL, FERRIS_KIOSK_WINDOW_WIDTH } from '../../minigames/ferrisWheel/wheelPlan';
import { cameraFocusLift } from '../../core/IsoCamera';
import { screens } from '../../core/input/Screens';
import { clamp, smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { saveFlags } from '../../state/flags';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { solve, type Actor, type Shot } from '../petInvite/shot';
import { blendPose, turnBetween, type ShotPose } from '../shotPose';
import { gather } from '../surroundings';
import { terrainHeight } from '../terrain';
import { upFor } from '../up';
import { QUESTION, type AskCar, type TalkStage } from './boothTalk';

/**
 * **The talk at the Space Ferris Wheel's booth** (Jim, 29 Dec 2026):
 *
 * 1. **run**: she runs up to the window by the park's own routes. A tap
 *    somewhere else or a push of the stick, and it is off;
 * 2. **turn**: she faces the keeper and the camera comes in beside them;
 * 3. **talk**: {@link LINES}, each moved on by a tap, a key or a button;
 * 4. **choose**: the cars, with the two of them still in the picture;
 * 5. **in**: the car comes round, and she walks in under the name and along the
 *    arrows to it, the keeper waving her on; the ride takes her from there;
 * 6. **home**: with no car chosen, the camera goes back and she has her controls.
 *
 * Once she has heard it as far as the cars, 3 is left out (Jim: *"shorter
 * version after the first time"*).
 *
 * The cross, Escape or B is the way out at any point, and leaves her standing
 * at the booth. Nothing here waits on something that may never come.
 */

type Phase = 'run' | 'turn' | 'talk' | 'choose' | 'in' | 'home' | 'over';

interface Line {
  readonly who: 'keeper' | 'her';
  readonly words: string;
  /** What goes with it: a wave, a hand held out, or a happy hop. */
  readonly does?: 'wave' | 'hand' | 'hop';
}
/** All that is said. Hers can be taken out, and the rest still follows on. */
export const LINES: readonly Line[] = [
  { who: 'keeper', words: 'Welcome to my space ferris wheel!', does: 'wave' },
  { who: 'keeper', words: 'The only ferris wheel in the world that goes into SPACE!', does: 'hand' },
  { who: 'her', words: 'Wow! Real space?', does: 'hop' },
  { who: 'keeper', words: 'Yes! Up past the clouds, to the stars!', does: 'wave' },
];

const DOWN = 0.9;
const BACK = 0.8;
/** The run takes no longer than twice a clear one, and this, seconds: then they talk from where she has got to. */
const RUN_SPARE = 1.5;
/** Turning, and the picture being found, seconds. */
const TURN_MOST = 1.6;
/** A cover that has let go fades for this long, seconds. */
const COVER_GOES = 0.6;
/** Near enough already. */
const NEAR = 0.3;
const HER_TURN = 9;
/** Each opens this much towards the camera, so both faces show. Radians. */
const OPEN = 0.5;
/** Nobody else within this of them or of the camera's view, metres. */
const STAGE_RADIUS = 0.9;
/** The cars, coming up: how long the two of them take to move over for them. */
const ASIDE = 0.45;
/** Waiting for her car: the view is close on her by this long, and holds this much round her, metres. */
const CLOSE_IN = 2.6;
const CLOSE_HALF_WIDTH = 3;
const CLOSE_HALF_HEIGHT = 3;
/** The longest her walk in may take before she is put in from where she is, seconds. */
const IN_MOST = 5;
/** The edge left round them there, as a share of their part of the screen. */
const ASIDE_EDGE = 0.1;

const _up = /* @__PURE__ */ new Vector3();
const _at = /* @__PURE__ */ new Vector3();
const bearing = (from: Readonly<Vector3>, to: Readonly<Vector3>): number => Math.atan2(to.x - from.x, to.z - from.z);

/** A picture moved over: how much closer, and how far to the right and up, in half screens. */
interface Aside {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

export class KeeperTalk {
  private readonly stage: TalkStage;
  private readonly ask: AskCar;
  /** She has heard it all before: straight to the question. */
  private readonly short: boolean;
  private readonly bubble = new SpeechBubble({ id: 'keeper-talk', item: '', kind: 'actionFeedback' }, PALETTE.markerSky, { overScenery: true });

  private phaseNow: Phase = 'run';
  private age = 0;
  private lineNow = 0;
  private runMost = 0;
  /** She has set off. */
  private off = false;
  /** Seconds until what covers the park is gone. */
  private unseen = 0;
  private readonly spot = new Vector3();
  private readonly keeperAt = new Vector3();
  private readonly keeperFacing: number;

  private finding: Generator<void, Shot> | null = null;
  private shot: Shot | null = null;
  /** Where she stood in the picture. */
  private readonly pictured = new Vector3();
  private lookedAgain = false;
  private poseFrom: ShotPose;
  private poseNow: ShotPose;
  private zoomBefore: number;
  private cameraAge = 0;
  private engaged = false;
  private readonly focus = new Vector3();

  private layer: HTMLElement | null = null;
  private leaveScreens: (() => void) | null = null;
  private putCarsAway: (() => void) | null = null;
  private aside: Aside | null = null;
  private asideAge = 0;
  private waved = 0;
  /** She has not got to the target yet. */
  private inside = false;
  /** The zoom close on her and her car. */
  private closer = 1;

  constructor(stage: TalkStage, ask: AskCar, short: boolean) {
    this.stage = stage;
    this.short = short;
    this.ask = ask;
    const { camera, player, scene, labels, talker, spot } = stage;
    const { root } = talker.keeper;
    root.getWorldPosition(this.keeperAt);
    root.getWorldDirection(_at);
    this.keeperFacing = Math.atan2(_at.x, _at.z);
    this.zoomBefore = camera.targetZoom;
    this.poseFrom = { focus: camera.focusPoint.clone(), yawDegrees: CAMERA_YAW_DEGREES, pitchDegrees: CAMERA_PITCH_DEGREES, distance: CAMERA_DISTANCE, zoom: camera.zoom };
    this.poseNow = this.poseFrom;
    scene.add(this.bubble.sprite);
    labels.add(this.bubble);

    const found = stage.physics.standingSpot({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, spot.x, terrainHeight(spot.x, spot.z), spot.z, 0.6);
    this.spot.copy(found ?? player.position);
    const away = player.position.distanceTo(this.spot);
    this.runMost = RUN_SPARE + (2 * away) / PLAYER_MAX_SPEED;
    this.finding = this.find(this.spot);
    this.clearStage(null);
    if (away < NEAR) this.next('turn');
  }

  /** How it is going, for the checks. */
  get phase(): Phase {
    return this.phaseNow;
  }
  /** Which of {@link LINES} is up, for the checks. */
  get line(): number {
    return this.lineNow;
  }
  get picture(): Shot | null {
    return this.shot;
  }
  /** Her presses are the talk's: not while she runs, nor once the camera is going home. */
  get holds(): boolean {
    return this.phaseNow === 'turn' || this.phaseNow === 'talk' || this.phaseNow === 'choose' || this.phaseNow === 'in';
  }
  /** Still walking to her car. */
  get walkingIn(): boolean {
    return this.phaseNow === 'in' && this.inside;
  }

  /** One frame, last of all that moves. False when it is over. */
  update(dt: number): boolean {
    const { stage } = this;
    const { player, talker } = stage;
    if (this.phaseNow === 'over') return false;
    if (player.riding) {
      this.finish();
      return false;
    }
    if (this.finding) this.look();
    if (this.phaseNow === 'run' && !this.off) {
      // Off she goes once there is somebody to see it.
      this.unseen = this.stage.covered() ? COVER_GOES : this.unseen - dt;
      if (this.unseen > 0) return true;
      this.off = true;
      this.stage.runTo(this.spot.x, this.spot.y, this.spot.z);
    }
    this.age += dt;
    if (this.engaged) this.cameraAge += dt;
    if (this.aside) this.asideAge += dt;

    switch (this.phaseNow) {
      case 'run': {
        const going = this.stage.running();
        if (going === 'off') {
          this.finish();
          return false;
        }
        if (going === 'done' || this.age > this.runMost || player.position.distanceTo(this.spot) < 0.15) this.next('turn');
        break;
      }
      case 'turn': {
        const facing = Math.abs(turnBetween(player.facing, this.sheLooks())) < 0.15;
        // Not where the picture was made for: another, from here.
        if (this.shot && !this.lookedAgain && this.pictured.distanceTo(player.position) > 0.35) {
          this.lookedAgain = true;
          this.shot = null;
          this.finding = this.find(player.position);
        }
        if ((facing && this.shot && this.cameraAge >= DOWN * 0.7) || this.age > TURN_MOST) this.next(this.short ? 'choose' : 'talk');
        break;
      }
      case 'home':
        if (this.age >= BACK) {
          this.finish();
          return false;
        }
        break;
      case 'in':
        if (this.age > IN_MOST) {
          stage.stopWalk();
          this.inside = false;
        }
        // The car did not come for her after all.
        if (!this.inside && !stage.boarding()) {
          this.finish();
          return false;
        }
        break;
      case 'talk':
      case 'choose':
        break;
    }
    if (this.holds && this.phaseNow !== 'in') player.turnTo(this.sheLooks(), HER_TURN * dt);
    const line = this.phaseNow === 'talk' ? LINES[this.lineNow]! : null;
    talker.serving = this.holds;
    talker.towardsCamera = this.shot ? turnBetween(this.keeperFacing, bearing(this.keeperAt, this.shot.eye)) : 0;
    talker.saying = line?.who === 'keeper' ? line.words : this.phaseNow === 'choose' ? QUESTION : null;
    talker.handing = line?.does === 'hand' || this.phaseNow === 'choose';
    this.act(line, dt);
    this.speak(line);
    return true;
  }

  /** This frame's picture: placed, not chased. */
  applyCamera(): Readonly<Vector3> | null {
    if (this.phaseNow === 'over' || this.phaseNow === 'run') return null;
    const { camera, player } = this.stage;
    if (this.phaseNow === 'home' || this.phaseNow === 'in') {
      if (!this.engaged) return null;
      const t = smoothstep(0, 1, this.age / BACK);
      const near = this.phaseNow === 'in' ? smoothstep(BACK / 2, CLOSE_IN, this.age) : 0;
      const rig: ShotPose = {
        focus: upFor(player.position.x, player.position.y, player.position.z, new Vector3()).multiplyScalar(cameraFocusLift(this.zoomBefore)).add(player.position),
        yawDegrees: CAMERA_YAW_DEGREES,
        pitchDegrees: CAMERA_PITCH_DEGREES,
        distance: CAMERA_DISTANCE,
        zoom: this.zoomBefore * Math.pow(this.closer / this.zoomBefore, near),
      };
      this.poseNow = blendPose(this.poseFrom, rig, t, this.focus);
      const { x, y } = this.asideNow();
      camera.shiftFrame(x * (1 - t), y * (1 - t));
    } else {
      if (!this.shot) return this.engaged ? this.poseNow.focus : null;
      if (!this.engaged) {
        if (this.stage.cameraTaken()) return null;
        this.zoomBefore = camera.targetZoom;
        this.poseFrom = { ...this.poseFrom, focus: camera.focusPoint.clone(), zoom: camera.zoom };
        this.cameraAge = 0;
        this.engaged = true;
      }
      const pose = blendPose(this.poseFrom, this.shot, smoothstep(0, 1, this.cameraAge / DOWN), this.focus);
      const { x, y, zoom } = this.asideNow();
      this.poseNow = zoom === 1 ? pose : { ...pose, zoom: pose.zoom * zoom };
      camera.shiftFrame(x, y);
    }
    const pose = this.poseNow;
    camera.snapShotOverride(pose.yawDegrees, pose.pitchDegrees, pose.distance);
    camera.snapShotZoom(pose.zoom);
    camera.snapTo(pose.focus);
    return pose.focus;
  }

  /** On to the next thing said; after the last, the cars. */
  onwards(): void {
    if (this.phaseNow !== 'talk') return;
    this.age = 0;
    this.lineNow += 1;
    if (this.lineNow >= LINES.length) this.next('choose');
    else if (LINES[this.lineNow]!.does === 'hop') this.stage.hop();
  }

  /** The cross, Escape, B: she is at the booth, with her controls. */
  leave(): void {
    if (this.holds && this.phaseNow !== 'in') this.next('home');
  }

  dispose(): void {
    this.finish();
  }

  // ------------------------------------------------------------- the two of them

  /** She faces the keeper, opened a little towards the camera. */
  private sheLooks(): number {
    const from = this.stage.player.position;
    const straight = bearing(from, this.keeperAt);
    if (!this.shot) return straight;
    return straight + clamp(turnBetween(straight, bearing(from, this.shot.eye)), -OPEN, OPEN);
  }

  /** What each does with the words: on top of however they stand. */
  private act(line: Line | null, dt: number): void {
    const { player, talker } = this.stage;
    const waving = (line?.who === 'keeper' && line.does === 'wave' && this.age < 2.2) || this.phaseNow === 'in';
    this.waved += ((waving ? 1 : 0) - this.waved) * (1 - Math.exp(-9 * dt));
    if (this.waved > 0.002 || waving) talker.keeper.wave(this.waved, Math.sin(this.age * 9));
    if (!this.holds) return;
    player.beaming = true;
    if (this.phaseNow === 'in') return;
    // Looking up at them, and nodding as they come to the end of it.
    const { head } = player.model;
    head.rotation.x -= 0.2 * Math.min(1, this.age / 0.4);
    const nod = line?.who === 'keeper' ? this.age - 1.3 : -1;
    if (nod > 0 && nod < 0.8) head.rotation.x += Math.abs(Math.sin((nod / 0.8) * Math.PI * 2)) * 0.24;
  }

  private speak(line: Line | null): void {
    this.bubble.setText(line?.words ?? null);
    if (!line) return;
    const { player, camera, talker } = this.stage;
    const at = line.who === 'her' ? player.position : this.keeperAt;
    upFor(at.x, at.y, at.z, _up);
    _at.copy(at).addScaledVector(_up, (line.who === 'her' ? player.topHeight + 0.18 : talker.keeper.height + 0.48));
    this.bubble.anchorAt(_at.x, _at.y, _at.z);
    this.bubble.updateScreenSize(camera);
  }

  // ------------------------------------------------------------- the picture

  private look(): void {
    const until = performance.now() + 3;
    while (this.finding && performance.now() < until) {
      const step = this.finding.next();
      if (!step.done) continue;
      this.finding = null;
      this.shot = step.value;
      this.clearStage(step.value.eye);
    }
  }

  private actors(her: Readonly<Vector3>): [Actor, Actor] {
    const { player, talker } = this.stage;
    const { height } = talker.keeper;
    return [
      { at: new Vector3().copy(her), height: player.topHeight, radius: PLAYER_RADIUS, wide: 0.8, sunk: 0 },
      // Seen from the window's sill up.
      { at: this.keeperAt.clone(), height, radius: FERRIS_KIOSK_WINDOW_WIDTH / 3, wide: 0.6, sunk: clamp((terrainSill(this.keeperAt) - 0.02) / height, 0, 0.8) },
    ];
  }

  private *find(her: Readonly<Vector3>): Generator<void, Shot> {
    const { scene, camera, physics, people, ignore, talker } = this.stage;
    this.pictured.copy(her);
    const [she, keeper] = this.actors(her);
    const around = yield* gather(scene, she.at.clone().add(keeper.at).multiplyScalar(0.5), [...ignore, talker.keeper.root, this.bubble.sprite]);
    const standing = [...people()].map(({ at, radius, height }) => ({ at: at.clone(), radius, height }));
    const lens = { radius: 0.2, height: 0.4 };
    return yield* solve(camera, around, standing, she, keeper, CAMERA_YAW_DEGREES, (eye) => {
      upFor(eye.x, eye.y, eye.z, _up);
      return physics.standsClear(lens, eye.x - _up.x * 0.2, eye.y - _up.y * 0.2, eye.z - _up.z * 0.2);
    });
  }

  /** Everybody else off where she stands and off the way the camera looks. */
  private clearStage(eye: Readonly<Vector3> | null): void {
    const { spot, keeperAt } = this;
    const points = [spot.x, spot.z, keeperAt.x, keeperAt.z];
    if (eye) points.push(eye.x, eye.z, spot.x, spot.z);
    this.stage.keepOff({ points, radius: STAGE_RADIUS });
  }

  /** The two of them in the part of the screen the cars leave: beside the card, or over it. */
  private makeWay(): void {
    const card = this.stage.uiRoot.querySelector('.picture-choice-card')?.getBoundingClientRect();
    const whole = this.stage.uiRoot.getBoundingClientRect();
    if (!card || !this.shot || whole.width === 0) return;
    const [left, over] = [(card.left - whole.left) / whole.width, (card.top - whole.top) / whole.height];
    const beside = left > over;
    const wide = beside ? left : 1;
    const tall = beside ? 1 : over;
    // Nowhere worth speaking of: the picture stays as it was, behind the card.
    if (Math.min(wide, tall) < 0.15) return;
    const { eye, focus, zoom } = this.shot;
    const aspect = this.stage.camera.camera.aspect;
    const forward = focus.clone().sub(eye);
    const distance = forward.length();
    forward.divideScalar(distance);
    const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize(); // flat-ok: as the camera itself stands
    const up = new Vector3().crossVectors(right, forward);
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    // Where she stood, not where she is: her last words have her hop, and a quick press comes while she is in the air.
    for (const actor of this.actors(this.pictured)) {
      upFor(actor.at.x, actor.at.y, actor.at.z, _up);
      for (const share of [actor.sunk, 1.08]) {
        _at.copy(actor.at).addScaledVector(_up, actor.height * share).sub(eye);
        const depth = _at.dot(forward);
        const [x, y] = [(_at.dot(right) / depth) * distance, (_at.dot(up) / depth) * distance];
        x0 = Math.min(x0, x - actor.wide);
        x1 = Math.max(x1, x + actor.wide);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    const base = cameraViewHalfHeight(aspect);
    const room = 1 - ASIDE_EDGE;
    const next = Math.min((tall * room * base) / ((y1 - y0) / 2), (wide * room * base * aspect) / ((x1 - x0) / 2));
    const half = base / next;
    this.aside = {
      zoom: next / zoom,
      x: wide - 1 - (x0 + x1) / 2 / (half * aspect),
      y: 1 - tall - (y0 + y1) / 2 / half,
    };
  }

  private asideNow(): Aside {
    if (!this.aside) return NOT_ASIDE;
    const t = smoothstep(0, 1, this.asideAge / ASIDE);
    return { zoom: Math.pow(this.aside.zoom, t), x: this.aside.x * t, y: this.aside.y * t };
  }

  // ------------------------------------------------------------- on to the next

  private next(phase: Phase): void {
    const from = this.phaseNow;
    this.phaseNow = phase;
    this.age = 0;
    const { stage } = this;
    if (from === 'run') {
      stage.stopWalk();
      stage.labels.solo = this.bubble;
      this.showLayer();
    }
    if (phase === 'choose') {
      this.hideLayer();
      const flags = stage.flags ?? saveFlags;
      if (!flags.ferrisTalkHeard) {
        flags.markFerrisTalkHeard();
        stage.save();
      }
      this.putCarsAway = this.ask((chose) => this.next(chose ? 'in' : 'home'));
      this.makeWay();
    }
    if (phase === 'in') {
      // A press is for nothing now: a second touch used to walk her off, and the car went up without her.
      this.showLayer(true);
      stage.keepOff({ points: stage.wayIn.flatMap(({ x, z }) => [x, z]), radius: STAGE_RADIUS });
      this.inside = true;
      this.closer = Math.max(this.zoomBefore, stage.camera.zoomToFit(CLOSE_HALF_WIDTH, CLOSE_HALF_HEIGHT, 0));
      const { y } = stage.player.position;
      stage.walkWay(stage.wayIn.map(({ x, z }) => ({ x, y: stage.player.standingAt(x, z, y), z })), () => (this.inside = false));
    }
    if (phase === 'home' || phase === 'in') {
      this.putCarsAway = null;
      if (phase === 'home') {
        this.hideLayer();
        this.letGo();
      }
      // From wherever the picture had got to.
      this.poseFrom = { ...this.poseNow, focus: this.poseNow.focus.clone() };
    }
  }

  /** The whole screen is one button, with one to look at and a way out. */
  private showLayer(bare = false): void {
    this.hideLayer();
    const layer = document.createElement('div');
    layer.className = 'keeper-talk';
    const on = document.createElement('button');
    on.type = 'button';
    on.className = 'keeper-talk-next';
    on.textContent = 'Next';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'shop-close keeper-talk-close';
    close.setAttribute('aria-label', 'Never mind');
    close.textContent = '✕';
    if (!this.short && !bare) layer.append(on);
    if (!bare) layer.append(close);
    layer.addEventListener('click', (event) => {
      if (event.target === close) this.leave();
      else this.onwards();
    });
    this.stage.uiRoot.append(layer);
    this.layer = layer;
    this.leaveScreens = (this.stage.buttons ?? screens).add({
      name: 'keeperTalk',
      root: layer,
      isOpen: () => layer.isConnected,
      back: () => this.leave(),
      press: () => this.onwards(),
      move: () => {},
    });
  }

  private hideLayer(): void {
    this.leaveScreens?.();
    this.leaveScreens = null;
    this.layer?.remove();
    this.layer = null;
  }

  /** Her, the keeper and everybody round them are their own again. */
  private letGo(): void {
    const { stage } = this;
    stage.keepOff(null);
    stage.player.beaming = false;
    stage.talker.saying = null;
    stage.talker.serving = false;
    stage.talker.handing = false;
    stage.talker.keeper.wave(0, 0);
    if (stage.labels.solo === this.bubble) stage.labels.solo = null;
    this.bubble.setText(null);
  }

  private finish(): void {
    if (this.phaseNow === 'over') return;
    const { stage } = this;
    this.phaseNow = 'over';
    this.putCarsAway?.();
    this.putCarsAway = null;
    this.hideLayer();
    this.letGo();
    stage.labels.remove(this.bubble);
    this.bubble.sprite.removeFromParent();
    this.bubble.dispose();
    if (!this.engaged) return;
    stage.camera.shiftFrame(0, 0);
    stage.camera.setZoomTarget(this.zoomBefore);
    stage.camera.clearPoseOverride();
  }
}

const NOT_ASIDE: Aside = { zoom: 1, x: 0, y: 0 };

/** The window's sill over the keeper's feet. */
const terrainSill = (feet: Readonly<Vector3>): number => FERRIS_KIOSK_SILL - (feet.y - terrainHeight(feet.x, feet.z)); // flat-ok: up the booth's own wall
