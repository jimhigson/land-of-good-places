import { Vector3 } from 'three';
import { CAMERA_ZOOM_MAX, CAMERA_ZOOM_MIN } from '../../core/constants';
import type { FramePath } from '../../entities/framePath';
import { SplitLine } from '../../ui/SplitLine';
import { touchAlone } from '../session/deviceSplit';
import type { PlayerSession } from '../session/PlayerSession';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { GameViews } from './GameViews';
import { TURN_APART } from './angledRule';
import { splitAxis, type ViewRect } from './ViewLayout';
import { COMFORT_ZOOM, decide, decideAfresh, eased, fitZoom, metresPerPixel, pictureHalf, sharedZoom, type TogetherState } from './togetherRule';

/** How long the change between one picture and two takes, seconds. `ui/splitLine.css` moves the line in the same time. */
export const BLEND_SECONDS = 0.45;
/** A shared picture that finds its camera further than this from the point between the children is put straight on it, metres. */
const LOST = 12;

/** What player one's follow camera is given to follow while it is the shared picture's: what it reads of a `Player`. */
export interface SharedSubject {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly framePath: FramePath | undefined;
  topHeight: number;
  flightHeight: number;
}

type Mode = 'whole' | 'joined' | 'split';
const NONE = 0;
const JOINING = 1;
const SPLITTING = 2;

const _half = { across: 1, up: 1 };
const _between = /* @__PURE__ */ new Vector3();
const _focus = /* @__PURE__ */ new Vector3();
const _aim = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();
const _at = /* @__PURE__ */ new Vector3();
const _part = { x: 0, y: 0 };

/**
 * **Two children on foot: one picture while they are close, a half each
 * when they are not.** Jim, 1 Jan 2027: *"One picture when close. Whenever
 * the two children are near enough to fit in one view, the screen is one full
 * picture showing both. It splits when they walk apart and joins again when
 * they come back together."* `togetherRule.ts` is the rule and its numbers;
 * this moves the cameras and says what the screen shows.
 *
 * - **Joined**: one picture through player one's follow camera, which
 *   follows the point between them, as far out as holds them both and no
 *   closer than the ordinary framing. A child who zooms (either of them)
 *   fixes it until the next split or join; it then gives way only as far as
 *   is needed to keep both in the picture. Nobody looks about the park by
 *   dragging: it would take the other child out of the picture.
 * - **Split**: each her own half, through her own camera at her own zoom.
 * - **Between the two** ({@link BLEND_SECONDS}): the screen is two halves
 *   whose cameras are put, each frame, on the way between "my half of the
 *   shared picture" and "my own child", so nothing jumps, while the line
 *   between the halves grows from the edge or shrinks back to it. "My half
 *   of the shared picture" is the shared camera itself with its frame moved
 *   over (`IsoCamera.shiftFrame`), so the two halves are exactly the one
 *   picture cut in two.
 *
 * Different spaces are never one picture, nor is a shot that has player
 * one's camera (a stall, a story): then the split is at once. Whatever has
 * the whole screen (a ride's camera, a photo, the cat bus) is left to it, and
 * the answer is asked afresh when it gives the screen back.
 *
 * Made only with two players. Nothing is allocated in a frame.
 */
export class Together {
  private readonly sessions: PlayerSessions;
  private readonly views: GameViews;
  private readonly screen: { readonly width: number; readonly height: number };
  private readonly line: SplitLine;
  /** Player two plays by touch alone, where the screen is always split (Jim: *"share the screen by touch, and then it is always split"*). */
  private readonly alwaysSplit: boolean;
  private mode: Mode = 'whole';
  private blend = NONE;
  private blendT = 0;
  /** Which cameras the change is moving: not one a shot has, nor one whose child has just gone through a door. */
  private readonly blends: [boolean, boolean] = [false, false];
  private readonly rule: TogetherState = { joined: false, held: 0 };
  /** The shared picture comes in no closer than this: the ordinary framing, or what a child chose. */
  private closest = COMFORT_ZOOM;
  private chosen = false;
  /** Each child's own zoom, kept while the picture is shared and given back when it is not. */
  private readonly own: [number, number] = [1, 1];
  /** Player one's own zoom is still to be given back: a shot had her camera when the picture split. */
  private owed = false;
  /** The zoom this last asked of the shared camera: anything else there is a child's own hand. */
  private written = 1;
  /** Player two's camera's zoom as last left: it is not drawn while joined, and what she does to it is done to the shared one. */
  private meter = 1;
  /** Where each moving camera looked, and at what zoom, when the change began. */
  private readonly from: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  private readonly fromZoom: [number, number] = [1, 1];
  /** Splitting: how far each camera's frame was moved over to show its half of the shared picture, half screens right and up. */
  private readonly fromShift: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  /** Which space each child was in a frame ago. */
  private readonly spaces: [string, string] = ['', ''];
  /** The closest zoom at which one picture would hold them both, as of this frame. */
  private fit = 0;
  /** How far player two is from player one along the screen's own right and up, metres, as of this frame. */
  private across = 0;
  private up = 0;
  private readonly subject: SharedSubject = { position: new Vector3(), velocity: new Vector3(), framePath: undefined, topHeight: 0, flightHeight: 0 };

  constructor(sessions: PlayerSessions, views: GameViews, screen: { readonly width: number; readonly height: number }, uiRoot: HTMLElement) {
    this.sessions = sessions;
    this.views = views;
    this.screen = screen;
    this.line = new SplitLine(uiRoot);
    const hers = sessions.at(1)?.devices;
    this.alwaysSplit = hers !== undefined && touchAlone(hers);
  }

  /**
   * **Each frame, after everybody has walked and before any camera moves.**
   * `whole`: something has the whole screen. `dt` is the frame's real
   * length. Says what the screen shows (`GameViews.arrange`), and answers
   * with what player one's follow camera is to follow in place of her: the
   * point between the children while they share a picture, else null.
   */
  frame(whole: boolean, dt: number): SharedSubject | null {
    const a = this.sessions.at(0);
    const b = this.sessions.at(1);
    const { views, line, rule } = this;
    if (!a || !b) {
      views.arrange(whole);
      return null;
    }
    if (whole) {
      if (this.mode !== 'whole') this.giveUp(a, b);
      views.arrange(true);
      line.set(null, false, false);
      return null;
    }
    const spaceA = a.space;
    const spaceB = b.space;
    const claimed = a.camera.claimed;
    // A camera claimed for one child's own picture (a ride, a card of hers) is not the shared one either.
    // Nor while a child's picture is her own for another reason (`SessionScreen.ownShot`: a stall a second child is looking into, a curtain game in her half). Not `b.camera.claimed`: joining and splitting claim it themselves.
    // Nor while either child has her map open: it is in her own half, divided again.
    // Nor while either has her book open over her own half: the other must not be under it.
    // Any of those but the first needs her part of the screen to be a rectangle: the angled line turns straight for it.
    const rect = claimed || a.screen.ownShot || b.screen.ownShot || a.screen.claim !== null || b.screen.claim !== null || a.screen.controlsTaken || b.screen.controlsTaken || views.at(0).ownCamera !== null || views.at(1).ownCamera !== null;
    const apart = this.alwaysSplit || spaceA !== spaceB || claimed || a.screen.ownShot || b.screen.ownShot || a.screen.claim !== null || b.screen.claim !== null || views.mapOpen || views.panelOpen;
    this.measure(a, b);
    const fresh = this.mode === 'whole';
    // The line between their parts lies across the way from one to the other (Jim, 1 Jan 2027), where that way is worth turning to.
    views.turn(this.across, -this.up, spaceA === spaceB && Math.hypot(this.across, this.up) > TURN_APART, rect, this.mode === 'split' || this.blend !== NONE, this.alwaysSplit, dt); // flat-ok: metres on the screen's own axes
    if (fresh) {
      if (decideAfresh(rule, this.fit, apart)) this.join(a, b);
      else {
        this.mode = 'split';
        // About to be given a picture of her own.
        b.camera.snapToPlayer(b.player.position);
      }
    } else {
      const was = rule.joined;
      const now = decide(rule, this.fit, apart, dt);
      if (now && !was) this.startJoining(a, b);
      else if (!now && was) {
        if (this.mode === 'joined') this.startSplitting(a, b, spaceA, spaceB);
        else this.stopJoining(a, b);
      }
    }
    this.spaces[0] = spaceA;
    this.spaces[1] = spaceB;
    if (this.owed && !claimed && this.mode === 'split' && this.blend === NONE) {
      a.camera.setZoomTarget(this.own[0]);
      this.owed = false;
    }
    if (this.blend !== NONE) this.stepBlend(a, b, dt);
    const joined = this.mode === 'joined';
    views.arrange(false, joined);
    line.set(splitAxis(this.screen.width, this.screen.height), !joined && this.blend !== JOINING, !fresh);
    line.turn(views.angle ? views.angle.angle : null);
    return joined ? this.share(a, b) : null;
  }

  /** What a developer's `?perf=1` reads: what the screen is doing, and the shared picture's zoom. */
  report(): Record<string, unknown> {
    const round = (n: number): number => Math.round(n * 1000) / 1000;
    return {
      mode: this.blend === JOINING ? 'joining' : this.blend === SPLITTING ? 'splitting' : this.mode,
      fit: round(this.fit),
      zoom: round(this.sessions.first.camera.zoom),
      chosen: this.chosen,
      closest: round(this.closest),
      // The angled split's line: its normal, radians, and whether it is lying straight for something.
      angle: this.views.angle ? round(this.views.angle.angle) : null,
      straight: this.views.angle?.straight ?? null,
    };
  }

  dispose(): void {
    const a = this.sessions.at(0);
    const b = this.sessions.at(1);
    if (a && b && this.mode !== 'whole') this.giveUp(a, b);
    this.line.dispose();
  }

  // --- the shared picture ---------------------------------------------------

  /** How far apart they are on the screen's own axes, the point between them, and the zoom that would hold both. */
  private measure(a: PlayerSession, b: PlayerSession): void {
    const from = a.player.position;
    const to = b.player.position;
    _between.copy(to).sub(from);
    const across = _between.dot(a.camera.screenRightAxis);
    const up = _between.dot(a.camera.screenUpAxis);
    this.across = across;
    this.up = up;
    pictureHalf(this.screen.width, this.screen.height, _half);
    this.fit = fitZoom(across, up, _half.across, _half.up);
    this.subject.position.copy(from).add(to).multiplyScalar(0.5);
    this.subject.topHeight = Math.max(a.player.topHeight, b.player.topHeight);
  }

  /** One picture from now on, with no change to show: at the start, and after whatever had the whole screen. The follow eases to them. */
  private join(a: PlayerSession, b: PlayerSession): void {
    this.keepOwnZooms(a, b);
    this.mode = 'joined';
    this.views.arrange(false, true);
    if (a.camera.focusPoint.distanceTo(this.subject.position) > LOST) a.camera.snapToPlayer(this.subject.position);
    this.beginShared(a, b);
  }

  private keepOwnZooms(a: PlayerSession, b: PlayerSession): void {
    if (!this.owed) this.own[0] = a.camera.targetZoom;
    this.owed = false;
    this.own[1] = b.camera.targetZoom;
  }

  private beginShared(a: PlayerSession, b: PlayerSession): void {
    this.closest = COMFORT_ZOOM;
    this.chosen = false;
    this.written = a.camera.targetZoom;
    // In the middle of her camera's range, so that her zoom either way is seen.
    b.camera.snapZoomTarget(1);
    this.meter = b.camera.targetZoom;
  }

  /** A frame of the shared picture: the zoom, and what player one's camera follows. */
  private share(a: PlayerSession, b: PlayerSession): SharedSubject {
    const camera = a.camera;
    // A child's own hand on the zoom: player one's is on this camera, player two's on her own.
    let asked = camera.targetZoom;
    const hers = b.camera.targetZoom;
    if (hers !== this.meter) {
      asked *= hers / this.meter;
      b.camera.snapZoomTarget(1);
      this.meter = b.camera.targetZoom;
    }
    if (asked !== this.written) {
      // Out: that far out. In: no further out than she had it, and as close as she asks once they are near enough.
      const wanted = Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, asked));
      this.closest = asked < this.written ? wanted : Math.max(this.closest, wanted);
      this.chosen = true;
    }
    camera.setZoomTarget(sharedZoom(this.fit, this.closest));
    this.written = camera.targetZoom;
    camera.cancelLook();
    return this.subject;
  }

  // --- the change between one picture and two -------------------------------

  /** Split, and near enough again: each half's camera sets off for its part of the picture they will share. */
  private startJoining(a: PlayerSession, b: PlayerSession): void {
    if (this.blend === NONE) this.keepOwnZooms(a, b);
    for (let i = 0; i < 2; i += 1) {
      const { camera } = i === 0 ? a : b;
      this.from[i]!.copy(camera.focusPoint);
      this.fromZoom[i] = camera.zoom;
      this.blends[i] = true;
    }
    this.blend = JOINING;
    this.blendT = 0;
  }

  /** On the way to one picture, and they cannot be one after all: each camera is its own child's again. */
  private stopJoining(a: PlayerSession, b: PlayerSession): void {
    if (this.blend !== JOINING) return;
    this.blend = NONE;
    this.weigh(1, 1);
    a.camera.shiftFrame(0, 0);
    b.camera.shiftFrame(0, 0);
    b.camera.clearFocusOverride();
    b.camera.setZoomTarget(this.own[1]);
    if (a.camera.claimed) this.owed = true;
    else a.camera.setZoomTarget(this.own[0]);
  }

  /**
   * One picture, and no longer: two halves from this frame, each camera
   * starting on its own half of the picture there was. A camera a shot has
   * is left to the shot, and a child who has gone through a door is simply
   * looked at.
   */
  private startSplitting(a: PlayerSession, b: PlayerSession, spaceA: string, spaceB: string): void {
    const { width, height } = this.screen;
    const shared = a.camera;
    _focus.copy(shared.focusPoint);
    const scale = metresPerPixel(shared.zoom, width, height);
    const claimed = shared.claimed;
    // No child in the shared picture is further from where it looks than its corner is, and the follow's own slack.
    const reach = (Math.hypot(width, height) / 2) * scale + LOST; // flat-ok: screen pixels
    this.mode = 'split';
    this.views.arrange(false, false);
    let any = false;
    this.weigh(1, 1);
    for (let i = 0; i < 2; i += 1) {
      const session = i === 0 ? a : b;
      const { camera } = session;
      this.blends[i] = false;
      if (i === 0 && claimed) {
        this.owed = true;
        continue;
      }
      // Gone through a door; or the shared camera has: it went with the other child (the castle's slide takes
      // her from the roof to the park behind her iris), and this one was left out of its picture. Her half would
      // be cut from a picture of somewhere she is not, and be blank until its camera had come all the way back.
      if ((i === 0 ? spaceA : spaceB) !== this.spaces[i] || _focus.distanceTo(session.player.position) > reach) {
        camera.snapToPlayer(session.player.position);
        camera.snapZoomTarget(this.own[i]!);
        continue;
      }
      // The shared camera's own place and scale, with the frame moved over to this half of its picture.
      const view = this.views.at(i);
      this.from[i]!.copy(_focus);
      this.fromZoom[i] = view.zoomFor(scale);
      const shift = partOf(view.rect, width, height);
      this.fromShift[i]!.x = shift.x;
      this.fromShift[i]!.y = shift.y;
      // An angled screen's picture is laid over the whole screen: it starts as the shared one, her own part's middle still to come.
      if (this.views.angle) this.views.angle.weights[i] = 0;
      this.blends[i] = true;
      any = true;
    }
    this.blend = any ? SPLITTING : NONE;
    this.blendT = 0;
  }

  /** A frame of the change: each moving camera put where it is on its way, and the change finished when it is there. */
  private stepBlend(a: PlayerSession, b: PlayerSession, dt: number): void {
    const { width, height } = this.screen;
    const joining = this.blend === JOINING;
    this.blendT = Math.min(1, this.blendT + dt / BLEND_SECONDS);
    const s = eased(this.blendT);
    let zoom = 1;
    let scale = 1;
    if (joining) {
      // Where the shared picture will look, and how far out: the cameras end on their halves of exactly that.
      a.camera.aimFor(this.subject.position, _aim);
      zoom = sharedZoom(this.fit, COMFORT_ZOOM);
      scale = metresPerPixel(zoom, width, height);
    }
    for (let i = 0; i < 2; i += 1) {
      if (!this.blends[i]) continue;
      const session = i === 0 ? a : b;
      const { camera } = session;
      let zoomTo = this.own[i]!;
      if (joining) {
        // To the shared picture's own place and scale, the frame moving over to this half of it.
        const view = this.views.at(i);
        const shift = partOf(view.rect, width, height);
        _to.copy(_aim);
        zoomTo = view.zoomFor(scale);
        camera.shiftFrame(shift.x * s, shift.y * s);
        if (this.views.angle) this.views.angle.weights[i] = 1 - s;
      } else {
        if (this.views.angle) this.views.angle.weights[i] = s;
        camera.aimFor(session.player.position, _to);
        camera.shiftFrame(this.fromShift[i]!.x * (1 - s), this.fromShift[i]!.y * (1 - s));
      }
      const zoomFrom = this.fromZoom[i]!;
      _at.copy(this.from[i]!).lerp(_to, s);
      // Held there for this frame: the follow and its bands are for a child in the middle of her own picture.
      camera.setFocusOverride(_at);
      camera.snapTo(_at);
      camera.snapShotZoom(zoomFrom * Math.pow(zoomTo / zoomFrom, s));
    }
    if (this.blendT < 1) return;
    // There. Each camera is let go this frame, so its own follow takes it from exactly here.
    for (let i = 0; i < 2; i += 1) {
      if (!this.blends[i]) continue;
      const { camera } = i === 0 ? a : b;
      camera.clearFocusOverride();
      camera.shiftFrame(0, 0);
      if (!joining) camera.setZoomTarget(this.own[i]!);
    }
    this.weigh(1, 1);
    this.blend = NONE;
    if (!joining) return;
    this.mode = 'joined';
    this.views.arrange(false, true);
    a.camera.snapTo(_aim);
    a.camera.snapZoomTarget(zoom);
    b.camera.setZoomTarget(this.own[1]);
    this.beginShared(a, b);
  }

  /** Something has the whole screen: every camera is its own child's again, at her own zoom. */
  private giveUp(a: PlayerSession, b: PlayerSession): void {
    if (this.blend !== NONE) {
      if (this.blends[0]) a.camera.shiftFrame(0, 0);
      if (this.blends[1]) {
        b.camera.shiftFrame(0, 0);
        b.camera.clearFocusOverride();
      }
    }
    if (this.mode === 'joined' || this.blend !== NONE) {
      b.camera.setZoomTarget(this.own[1]);
      if (a.camera.claimed) this.owed = true;
      else a.camera.setZoomTarget(this.own[0]);
    }
    this.blend = NONE;
    this.mode = 'whole';
    this.weigh(1, 1);
  }

  /** How far each child's camera has her in the middle of her own part of an angled screen (`AngledSplit.weights`). */
  private weigh(first: number, second: number): void {
    const angle = this.views.angle;
    if (!angle) return;
    angle.weights[0] = first;
    angle.weights[1] = second;
  }
}

/**
 * How far a camera with `rect` of the screen to itself must move its frame
 * over (`IsoCamera.shiftFrame`: half screens of its own, right and up) to
 * show exactly that part of a picture of the whole screen, `width` by
 * `height`, taken from where it stands. Into one object, written over at
 * each call.
 */
function partOf(rect: ViewRect, width: number, height: number): { x: number; y: number } {
  _part.x = (width / 2 - rect.x - rect.width / 2) / (rect.width / 2);
  _part.y = (rect.y + rect.height / 2 - height / 2) / (rect.height / 2);
  return _part;
}
