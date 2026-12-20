import {
  Color,
  LinearMipmapLinearFilter,
  PerspectiveCamera,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type Group,
  type WebGLRenderer,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { KID_HEAD_HEIGHT, KID_HIP_HEIGHT } from '../../../art/models/kid';
import type { CompanionSeat, Player, RideHolder } from '../../../entities/Player';
import type { InputSystem } from '../../../core/input/InputSystem';
import { highlightObject } from '../../highlight';
import type { InteractZone } from '../../interact';
import type { ScreenBox, TvRemoteModel } from '../../../ui/TvRemote';
import { rug, sofa, sofaPlan, SOFA_SEAT_TOP } from '../dressing';
import type { HotelProps } from '../place';
import { SUITE, SUITE_PARTITION_HALF } from '../layout';
import { createAxolotlShow } from './axolotlShow';
import { createKeebKerbShow } from './keebKerbShow';
import { createParkTourShow } from './parkTourShow';
import type { ParkView, TvShow, TvShowId } from './shows';
import { createBigTv, OFF_SCREEN, TV_HALF_X, TV_HALF_Z, TV_OUTLINE, TV_SCREEN_HEIGHT, TV_SCREEN_WIDTH, TV_SCREEN_Y, TV_SCREEN_Z, TV_TOP } from './tvSet';

/**
 * **Sitting down to watch telly in the suite** — Jim, 20 Dec 2026: *"In the
 * hotel room, you should be able to sit down and watch a large TV."*
 *
 * The lounge's east half has been bare floor since the suite grew half as big
 * again (19 Dec 2026), so that is where this goes: the big telly
 * (`tvSet.ts`) on its bench against the hall wall, which is the lounge wall
 * the park's camera looks straight at, and a sofa across the rug facing it.
 * Tap the sofa and "Watch TV": she climbs on, sits with her feet dangling
 * (it is a grown-up's sofa) and her companion hops up beside her, the view
 * sweeps into her eyes (`Game.sweepView`, the RideGlide), the telly comes on
 * and the remote's picture buttons come up. The ×, a tap anywhere, a step or
 * a hop gets her up again and the view sweeps back out to her.
 *
 * Everything here is one owner for one thing: where the telly and the sofa
 * stand (the constants below, which the solids, the zone, the seat and the
 * camera all read), how she sits, and what is on.
 *
 * ## What is on, and how it gets on the glass
 *
 * Each show (`shows.ts`) draws itself into one render target on the game's
 * own renderer, a couple of dozen times a second, and the screen shows that
 * target. The target is flagged as the kind three draws **exactly as it
 * draws the screen** (`isXRRenderTarget`, sRGB, tone mapped) — so a show
 * drawn with the park's own materials (the park tour) needs no second set of
 * shader programs, and what is on the telly is the same colour as the world
 * round it. Its storage is plain RGBA8, so the bytes the shader writes are
 * the bytes the screen shows: {@link screenMaterial} passes them straight
 * through, unlit and untouched.
 */

/** Where the telly stands, the suite's local metres: mid-way along the lounge's east half, backed on the hall wall. */
export const SUITE_TV_X = 14.5;
/**
 * How far the bench's ink hull stands off the wall behind it. Clear air, not a
 * whisker: a hull a few millimetres off the wall's face is one plane with it
 * as far as the depth buffer can tell, and flickers (ART_DIRECTION, "two
 * surfaces in the same plane"). At 0.02 m with no {@link TV_OUTLINE} in the
 * sum, the hull sat exactly in the wall's face — `check:coplanar` caught it.
 */
const TV_WALL_GAP = 0.03;
/** The hall partition's lounge face, the gap, the bench's ink, then half the bench. */
export const SUITE_TV_Z = 1.7 + SUITE_PARTITION_HALF + TV_WALL_GAP + TV_OUTLINE + TV_HALF_Z;
/** The sofa, facing it across the rug — a comfy telly distance for a 2.9 m screen. */
export const SUITE_TV_SOFA_X = SUITE_TV_X;
export const SUITE_TV_SOFA_Z = SUITE_TV_Z + 4.4;
const SOFA_WIDTH = 3.2;
/** The sofa faces −Z, at the telly. */
const SOFA_SPIN = Math.PI;
/** Her facing on it: the same way, as `Player.facing` reads a yaw. */
const SEATED_FACING = Math.PI;

/**
 * Where on the seat she sits, forward of the sofa's middle, metres — so her
 * backpack meets the backrest rather than going through it.
 */
const SEAT_FORWARD = 0.18;

/**
 * Her root's height sat on the sofa: her hips (`KID_HIP_HEIGHT` above her
 * root, in the `'listening'` posture) on the cushion. The seat is higher than
 * her hips, so her feet dangle — a small child on a grown-up's sofa.
 */
const SEATED_ROOT_Y = SOFA_SEAT_TOP - KID_HIP_HEIGHT;
/** Her companion sits this far along the sofa from her. */
const COMPANION_ALONG = 1.0;
const UP = new Vector3(0, 1, 0); // flat-ok: room-local yaw in the hotel, its own flat space far off the sphere
/** Her eyes above her root: a little under the middle of her head. */
const KID_EYE_HEIGHT = KID_HEAD_HEIGHT - 0.06;

/** Where she stands to sit down, and is put down getting up: in front of the sofa. */
const STAND_Z = SUITE_TV_SOFA_Z - sofaPlan(SOFA_WIDTH).halfZ - 0.95;

/** The picture's size in pixels — 16:9, a little more than it ever covers on screen. */
const PICTURE_WIDTH = 1024;
const PICTURE_HEIGHT = 576;
/** How often the picture is redrawn: telly speed, not game speed. */
const PICTURE_FPS = 24;
/** A remote button's picture, in pixels. */
const POSTER_WIDTH = 320;
const POSTER_HEIGHT = 180;
/** Seconds for the picture to come up when the set is switched on, or changed over. */
const WARM_UP_SECONDS = 0.6;

/**
 * Her comfy view is **her own eyes**, sat on the sofa: the telly big in front
 * of her, the bench under it and the wall round it. Over her shoulder was
 * tried first (screenshots, 20 Dec): a chibi head is half her height and her
 * hat is a metre across, so from anywhere behind her the hat took a third of
 * the frame and her name label sat on the picture. So the view goes in to her
 * eyes the way every first-person ride's does (`Game.sweepView`'s `'to'`), and
 * she, her balloons and her pets dissolve as it arrives (`watchFade.ts`) —
 * you see her sit down, then you are watching.
 */
const VIEW_FROM = new Vector3(SUITE_TV_SOFA_X, SEATED_ROOT_Y + KID_EYE_HEIGHT, SUITE_TV_SOFA_Z - SEAT_FORWARD);
/** The glass's four corners, the suite's local metres: what the view is fitted to. */
const SCREEN_CORNERS: readonly Vector3[] = [-1, 1].flatMap((across) =>
  [-1, 1].map(
    (upDown) =>
      new Vector3(
        SUITE_TV_X + (across * TV_SCREEN_WIDTH) / 2,
        TV_SCREEN_Y + (upDown * TV_SCREEN_HEIGHT) / 2,
        SUITE_TV_Z + TV_SCREEN_Z,
      ),
  ),
);
const SCREEN_CENTRE = new Vector3(SUITE_TV_X, TV_SCREEN_Y, SUITE_TV_Z + TV_SCREEN_Z);
/**
 * **How much of the window the picture fills** — Jim, 20 Dec 2026, on a
 * phone: the telly should take up most of the screen, either way up, with the
 * remote's buttons never on the picture. So the glass is fitted to the part of
 * the window the remote leaves ({@link SuiteTv.frameIn}), filling this much of
 * it across or up-and-down, whichever runs out first, and centred in it.
 */
const PICTURE_FILL = 0.94;
/** All of the window: before the remote has said where it is. */
const WHOLE_WINDOW: ScreenBox = { left: 0, top: 0, right: 1, bottom: 1 };

/** One show on the remote: what it is, its button's colour until its picture is ready, and how it is made. */
interface Channel {
  readonly id: TvShowId;
  readonly name: string;
  readonly colour: string;
  /** Drawn from the real park, which must be in the scene to warm or draw it. */
  readonly park: boolean;
  make(tv: SuiteTv): TvShow;
}

/** The shows on the remote, in its order. */
const CHANNELS: readonly Channel[] = [
  { id: 'axolotls', name: 'Axolotls', colour: '#ffc2d8', park: false, make: () => createAxolotlShow() },
  { id: 'parkTour', name: 'The park', colour: '#b8e6c9', park: true, make: (tv) => createParkTourShow(() => tv.parkView) },
  { id: 'keebKerb', name: 'Keeb-Kerb', colour: '#c9b8f0', park: false, make: () => createKeebKerbShow() },
];

/** What `Game` is told when she sits down to watch, and `null` when she gets up. */
export interface TvWatch {
  /** The view to sweep to. */
  readonly camera: PerspectiveCamera;
  readonly remote: TvRemoteModel;
  /** Cut straight to the view rather than sweeping — behind an iris already (the deep link). The view is her eyes: hide her. */
  readonly instant: boolean;
  /** Fits the view so the picture fills the part of the window the remote leaves it. */
  frameIn(clear: ScreenBox): void;
}

export class SuiteTv {
  /** Her comfy view of the screen. */
  readonly camera = new PerspectiveCamera(30, 16 / 9, 0.1, 200);
  /** Set by the hotel from `Game`'s seam. */
  onWatch: ((watch: TvWatch | null) => void) | null = null;
  /** The real park, for the park tour — `Game`'s, through the hotel. */
  parkView: ParkView | null = null;

  private readonly screenMaterial: ShaderMaterial;
  private readonly setOn: (on: boolean) => void;
  private readonly sofaModel: Group;
  private player: Player | null = null;
  private seated = false;

  private readonly shows = new Map<TvShowId, TvShow>();
  /** Shows whose programs are compiled, and so may be drawn. */
  private readonly warmShows = new Set<TvShowId>();
  private readonly warming = new Set<TvShowId>();
  private readonly posters = new Map<TvShowId, string>();
  private channel: TvShowId = 'axolotls';
  private target: WebGLRenderTarget | null = null;
  private posterTarget: WebGLRenderTarget | null = null;
  /** Seconds since the picture was last drawn. */
  private sincePicture = Infinity;
  /** 0 off to 1 fully up: the picture fades up from the plum glass. */
  private glow = 0;
  /** The window, CSS pixels, from {@link resize}. */
  private size = { width: 16, height: 9 };
  /** Where in the window the picture may go: what the remote leaves it ({@link frameIn}). */
  private clear: ScreenBox = WHOLE_WINDOW;
  /** Where in the window the glass is, in the settled view: for the subtitles. */
  private pictureBox: ScreenBox | null = null;

  private readonly holder: RideHolder = {
    holding: 'the telly sofa',
    letGo: () => this.standUp(),
    // Her companion watches with her, on the sofa beside her; the rest hop
    // into her backpack (the pets-on-rides rule, 19 Oct 2026). Left to potter,
    // the first screenshot had one stood on the rug square in front of her
    // eyes, between her and the telly.
    companion: { beside: (seat) => this.companionSeat(seat) },
  };

  private readonly remote: TvRemoteModel = {
    channels: CHANNELS.map(({ id, name, colour }) => ({ id, name, colour })),
    current: () => this.channel,
    pick: (id) => this.pick(id as TvShowId),
    poster: (id) => this.posters.get(id as TvShowId) ?? null,
    getUp: () => this.standUp(),
    subtitle: () => (this.seated && this.glow >= 1 ? this.show(this.channel).subtitle() : null),
    picture: () => this.pictureBox,
  };

  constructor(shell: Group, props: HotelProps) {
    // The rug the corner is arranged on, from in front of the bench to behind the sofa.
    const mat = rug(6.4, SUITE_TV_SOFA_Z - SUITE_TV_Z + 0.8, PALETTE.markerMint, PALETTE.blossomWhite);
    mat.position.set(SUITE_TV_X, 0, (SUITE_TV_Z + TV_HALF_Z + SUITE_TV_SOFA_Z + 0.9) / 2);
    shell.add(mat);

    // The telly, solid as its bench and its bezel.
    const tv = createBigTv();
    this.setOn = tv.setOn;
    this.screenMaterial = screenMaterial();
    tv.screen.material.dispose();
    (tv.screen as unknown as { material: ShaderMaterial }).material = this.screenMaterial;
    props.place(shell, SUITE, tv.root, {
      x: SUITE_TV_X,
      z: SUITE_TV_Z,
      halfX: TV_HALF_X,
      halfZ: TV_HALF_Z,
      top: TV_TOP,
      drawn: tv.solids,
      what: 'the big telly',
    });

    // The sofa, as drawn (`sofaPlan`): a seat she steps onto, a back she jumps.
    this.sofaModel = sofa(SOFA_WIDTH, PALETTE.markerLilac, PALETTE.blossomWhite);
    props.place(shell, SUITE, this.sofaModel, {
      x: SUITE_TV_SOFA_X,
      z: SUITE_TV_SOFA_Z,
      spin: SOFA_SPIN,
      ...sofaPlan(SOFA_WIDTH),
      what: 'the telly sofa',
    });
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** True while she is sat watching. */
  get watching(): boolean {
    return this.seated;
  }

  /**
   * True while the telly wants the park in the scene: the park tour is on, or
   * its button's picture is still to be drawn. `World` keeps the garden
   * attached while this says so (`DrawnSpaces`) — at any other time she is in
   * the hotel and the park is out of the graph.
   */
  get showsPark(): boolean {
    if (!this.seated || !this.parkView) return false;
    return this.channelOf(this.channel).park || CHANNELS.some((channel) => channel.park && !this.posters.has(channel.id));
  }

  /** The sofa's tap target, in the suite: "Watch TV". Nothing while she is already watching — the remote is the way. */
  zones(): InteractZone[] {
    const x = SUITE.originX + SUITE_TV_SOFA_X;
    const z = SUITE.originZ + SUITE_TV_SOFA_Z;
    return [
      {
        id: 'hotel-tv-sofa',
        label: 'the telly sofa',
        x,
        y: 1,
        z,
        pickRadius: 1.9,
        standX: x,
        standZ: SUITE.originZ + STAND_Z,
        standRadius: 2.2,
        verb: 'Watch',
        highlight: highlightObject(this.sofaModel),
        actions: () =>
          this.seated || this.player?.riding
            ? []
            : [{ id: 'primary', label: 'Watch TV', glyph: '📺', run: () => this.sitDown(false) }],
      },
    ];
  }

  /**
   * Onto the sofa, the telly on, the view to the screen. `instant` cuts to the
   * view instead of sweeping — for the deep link, which arrives behind an iris.
   */
  sitDown(instant: boolean): void {
    const player = this.player;
    if (!player || player.riding || this.seated) return;
    player.beginRide(this.holder);
    player.setRidePose(
      SUITE.originX + SUITE_TV_SOFA_X,
      SEATED_ROOT_Y,
      SUITE.originZ + SUITE_TV_SOFA_Z - SEAT_FORWARD,
      SEATED_FACING,
    );
    // After `beginRide`, which resets it to 'seated' (a fairground ride's).
    player.ridePosture = 'listening';
    this.seated = true;
    this.glow = 0;
    this.sincePicture = Infinity;
    this.show(this.channel).rewind();
    this.setOn(true);
    this.onWatch?.({ camera: this.camera, remote: this.remote, instant, frameIn: (clear) => this.frameIn(clear) });
  }

  /** The picture is fitted into `clear` of the window from now on — see {@link PICTURE_FILL}. */
  frameIn(clear: ScreenBox): void {
    this.clear = clear.right > clear.left && clear.bottom > clear.top ? clear : WHOLE_WINDOW;
    this.fit();
  }

  /**
   * The `/hotel-tv` deep link's arrival, behind its iris: in front of the sofa
   * as any way into a room puts her (`teleportTo`, which brings her pets and
   * the camera along), then straight down onto it with the telly on.
   */
  arriveAndSit(): void {
    const player = this.player;
    if (!player || player.riding) return;
    player.teleportTo(SUITE.originX + SUITE_TV_SOFA_X, 0, SUITE.originZ + STAND_Z, SEATED_FACING);
    this.sitDown(true);
  }

  /** Up off the sofa, in front of it, the telly off, the view back to her. A safe no-op when she is not sat. */
  standUp(): void {
    if (!this.seated) return;
    this.seated = false;
    this.setOn(false);
    this.glow = 0;
    this.screenMaterial.uniforms.glow!.value = 0;
    const player = this.player;
    if (player?.riding) {
      player.endRide({ x: SUITE.originX + SUITE_TV_SOFA_X, y: 0, z: SUITE.originZ + STAND_Z, facing: SEATED_FACING });
    }
    this.onWatch?.(null);
  }

  /** Her companion's place on the sofa: the next cushion along, facing the telly with her. */
  private companionSeat(seat: CompanionSeat): boolean {
    seat.x = SUITE.originX + SUITE_TV_SOFA_X - COMPANION_ALONG;
    seat.y = SOFA_SEAT_TOP;
    seat.z = SUITE.originZ + SUITE_TV_SOFA_Z - SEAT_FORWARD;
    seat.facing = SEATED_FACING;
    seat.turn.setFromAxisAngle(UP, SEATED_FACING);
    return true;
  }

  /** Changes over to `id`, from the start of its loop. */
  pick(id: TvShowId): void {
    if (!CHANNELS.some((channel) => channel.id === id)) return;
    if (id === this.channel) return;
    this.channel = id;
    this.show(id).rewind();
    this.glow = 0;
    this.sincePicture = Infinity;
  }

  /** The frame's clock: a step or a hop gets her up; the show runs on. */
  update(dt: number, input: InputSystem): void {
    if (!this.seated) return;
    const player = this.player;
    // Something else ended the sit (the "Next day" button, a change of space).
    if (!player?.riding) {
      this.seated = false;
      this.setOn(false);
      this.onWatch?.(null);
      return;
    }
    if (input.manualMoveActive || input.justPressed('jump')) {
      this.standUp();
      return;
    }
    this.show(this.channel).advance(dt);
    this.sincePicture += dt;
    if (this.warmShows.has(this.channel)) this.glow = Math.min(1, this.glow + dt / WARM_UP_SECONDS);
    this.screenMaterial.uniforms.glow!.value = this.glow;
  }

  /** Fits her comfy view to the window, either way up — see {@link fit}. */
  resize(width: number, height: number): void {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.fit();
  }

  /**
   * **The glass fitted into the clear part of the window** ({@link PICTURE_FILL}):
   * from her eyes, the lens widened or narrowed until the glass's corners
   * span that much of the clear box, and turned until they sit in its middle.
   * A few rounds of measure-and-correct on the real projection, rather than a
   * formula, so the slight look down at the screen is in the answer too.
   */
  private fit(): void {
    const camera = this.camera;
    const origin = new Vector3(SUITE.originX, 0, SUITE.originZ);
    const aspect = this.size.width / this.size.height;
    camera.aspect = aspect;
    camera.position.copy(VIEW_FROM).add(origin);
    const centre = SCREEN_CENTRE.clone().add(origin);
    const corners = SCREEN_CORNERS.map((corner) => corner.clone().add(origin));
    const distance = camera.position.distanceTo(centre);
    // The clear box in the lens's own terms, −1..1 across and up.
    const want = {
      x0: this.clear.left * 2 - 1,
      x1: this.clear.right * 2 - 1,
      y0: 1 - this.clear.bottom * 2,
      y1: 1 - this.clear.top * 2,
    };
    const aim = centre.clone();
    const right = new Vector3();
    const up = new Vector3();
    const at = new Vector3();
    let tanHalf = Math.tan(((camera.fov || 30) * Math.PI) / 360);
    let got = { x0: 0, x1: 0, y0: 0, y1: 0 };
    const look = (): void => {
      camera.fov = (Math.atan(tanHalf) * 360) / Math.PI;
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      got = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const corner of corners) {
        at.copy(corner).project(camera);
        got = { x0: Math.min(got.x0, at.x), x1: Math.max(got.x1, at.x), y0: Math.min(got.y0, at.y), y1: Math.max(got.y1, at.y) };
      }
    };
    for (let round = 0; round < 8; round += 1) {
      look();
      // Off-centre by this much: turn towards it, in metres at the glass.
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      const offX = (got.x0 + got.x1) / 2 - (want.x0 + want.x1) / 2;
      const offY = (got.y0 + got.y1) / 2 - (want.y0 + want.y1) / 2;
      aim.addScaledVector(right, offX * tanHalf * aspect * distance).addScaledVector(up, offY * tanHalf * distance);
      // And the lens: the glass to fill its share of the box, whichever way runs out first.
      const grow = Math.min(
        ((want.x1 - want.x0) * PICTURE_FILL) / Math.max(1e-6, got.x1 - got.x0),
        ((want.y1 - want.y0) * PICTURE_FILL) / Math.max(1e-6, got.y1 - got.y0),
      );
      tanHalf /= grow;
    }
    look();
    this.pictureBox = { left: (got.x0 + 1) / 2, right: (got.x1 + 1) / 2, top: (1 - got.y1) / 2, bottom: (1 - got.y0) / 2 };
  }

  /**
   * The picture, drawn before the park is — `Game.draw` calls this every
   * frame. Costs nothing while nobody is watching. Leaves the renderer's
   * target and clear colour as it found them.
   */
  render(renderer: WebGLRenderer): void {
    if (!this.seated) return;
    this.target ??= screenTarget(PICTURE_WIDTH, PICTURE_HEIGHT, true);
    const parkHere = this.parkView?.available() ?? false;
    for (const channel of CHANNELS) if (parkHere || !channel.park) this.warmUp(renderer, channel.id);
    const previous = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    try {
      // One remote picture a frame until they are all made, each from its
      // show's own opening moment.
      const missing = CHANNELS.find(
        (channel) => !this.posters.has(channel.id) && this.warmShows.has(channel.id) && (parkHere || !channel.park),
      );
      if (missing) this.posters.set(missing.id, this.poster(renderer, missing.id));
      if (!this.warmShows.has(this.channel) || this.sincePicture < 1 / PICTURE_FPS) return;
      if (this.channelOf(this.channel).park && !parkHere) return;
      this.sincePicture = 0;
      this.show(this.channel).draw(renderer, this.target);
      this.screenMaterial.uniforms.picture!.value = this.target.texture;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, clearAlpha);
    }
  }

  dispose(): void {
    for (const show of this.shows.values()) show.dispose();
    this.target?.dispose();
    this.posterTarget?.dispose();
    this.screenMaterial.dispose();
  }

  private channelOf(id: TvShowId): Channel {
    const channel = CHANNELS.find((candidate) => candidate.id === id) ?? CHANNELS[0];
    if (!channel) throw new Error('SuiteTv: no channels');
    return channel;
  }

  private show(id: TvShowId): TvShow {
    let show = this.shows.get(id);
    if (!show) {
      show = this.channelOf(id).make(this);
      this.shows.set(id, show);
    }
    return show;
  }

  /** Compiles a show's programs off the frame, once; it is drawn only after. */
  private warmUp(renderer: WebGLRenderer, id: TvShowId): void {
    if (this.warmShows.has(id) || this.warming.has(id) || !this.target) return;
    this.warming.add(id);
    void this.show(id)
      .warm(renderer, this.target)
      .then(
        () => this.warmShows.add(id),
        (error: unknown) => {
          console.error(`SuiteTv: the ${id} show could not warm`, error);
          this.warmShows.add(id);
        },
      )
      .finally(() => this.warming.delete(id));
  }

  /** A still of a show's opening moment, for its button on the remote, as a `data:` URL. */
  private poster(renderer: WebGLRenderer, id: TvShowId): string {
    const target = (this.posterTarget ??= screenTarget(POSTER_WIDTH, POSTER_HEIGHT, false));
    const show = this.show(id);
    if (show.posterAt !== undefined) {
      show.rewind();
      show.advance(show.posterAt);
    }
    show.draw(renderer, target);
    if (show.posterAt !== undefined) show.rewind();
    const pixels = new Uint8Array(POSTER_WIDTH * POSTER_HEIGHT * 4);
    renderer.readRenderTargetPixels(target, 0, 0, POSTER_WIDTH, POSTER_HEIGHT, pixels);
    const canvas = document.createElement('canvas');
    canvas.width = POSTER_WIDTH;
    canvas.height = POSTER_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) return '';
    const image = context.createImageData(POSTER_WIDTH, POSTER_HEIGHT);
    const row = POSTER_WIDTH * 4;
    // GL's rows run bottom-up, a canvas's top-down. The bytes are the screen's
    // already (see the class header), so they go in as they are.
    for (let y = 0; y < POSTER_HEIGHT; y += 1) {
      image.data.set(pixels.subarray((POSTER_HEIGHT - 1 - y) * row, (POSTER_HEIGHT - y) * row), y * row);
    }
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }
}

/**
 * A target three draws into exactly as it draws the screen — see the class
 * header. `isXRRenderTarget` is the switch three reads for "tone map and
 * encode as for the screen"; RGBA8 storage keeps the GPU from encoding a
 * second time on the way in.
 */
function screenTarget(width: number, height: number, mipmaps: boolean): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, {
    samples: mipmaps ? 4 : 0,
    colorSpace: SRGBColorSpace,
    internalFormat: 'RGBA8',
    ...(mipmaps ? { generateMipmaps: true, minFilter: LinearMipmapLinearFilter } : {}),
  });
  (target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  return target;
}

/**
 * The glass: the show's bytes straight through, faded up from the switched-off
 * plum by `glow`. Unlit, untouched by fog, tone mapping or encoding — the
 * picture was made finished (see {@link screenTarget}).
 */
function screenMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'hotel.bigTv.glass',
    uniforms: {
      picture: { value: null },
      glow: { value: 0 },
      // The switched-off colour as the screen's own bytes, not a linear colour.
      off: { value: [((OFF_SCREEN >> 16) & 255) / 255, ((OFF_SCREEN >> 8) & 255) / 255, (OFF_SCREEN & 255) / 255] },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D picture;
      uniform float glow;
      uniform vec3 off;
      varying vec2 vUv;
      void main() {
        vec3 shown = glow > 0.0 ? texture2D(picture, vUv).rgb : off;
        gl_FragColor = vec4(mix(off, shown, glow), 1.0);
      }
    `,
    toneMapped: false,
    fog: false,
  });
}
