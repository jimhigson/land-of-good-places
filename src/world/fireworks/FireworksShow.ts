import { windAt, type Wind } from '../wind';
import { Color, Group, MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { createPicnicPiece } from '../../art/models/picnicArea';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { fitCameraToViewport } from '../../core/RideCamera';
import type { FrameContext, GameSystem } from '../../core/types';
import type { PetTableLink } from '../building/greatHallBanquet';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { ModelThing } from '../../ui/thingIcon';
import type { DayNight, ShowLook } from '../DayNight';
import { highlightObject } from '../highlight';
import { groundPoint } from '../terrain';
import { pressAction, type InteractZone } from '../interact';
import { PicnicArea } from './PicnicArea';
import { FIREWORKS_SHOW } from '../interiors';
import { SKY_MIDDLE } from './picnicPlan';
import type { PicnicSite } from './site';
import type { FireworksSounds } from './sounds';
import type { Sparks } from './sparks';
import type { WatchingCrowd } from './WatchingCrowd';

/**
 * **The fireworks show** (issue #1043; Jim, 25 Dec 2026: *"a fireworks show,
 * where if the player goes to a particular area they press action to watch a
 * fireworks display. It should then show lots of children all watching
 * together, switching between aerial drone shots in the fireworks, shots of
 * the children reacting and over-shoulder shots of the children's
 * perspective"*).
 *
 * "Watch fireworks", anywhere in the picnic area, at any time of day. The iris
 * shuts; when it opens she is on the front bench among a crowd of children
 * with her pets in front of her, evening is falling, and `programme.ts` plays
 * through one camera that cuts from shot to shot (`shots.ts`). At the end, or
 * whenever she asks (Escape, B, the End show button), the iris shuts again and
 * she is standing beside her bench in the park as it was: its own time of day,
 * its own children, its own camera.
 */

/** Seconds the evening takes to fall. */
const NIGHTFALL = 5.2;
/** The time of day the show is under, past midnight counted on from 1. */
const SHOW_TIME = 1.03;
/** A show asked for in daylight opens on the last of the sun. */
const EVENING = 0.71;
/** Under a night sky the park's haze closes at fifty metres; the show's cameras are further off than that. */
const FOG_NEAR = 130;
const FOG_FAR = 520;
/** How fast the light of a burst comes, and how slowly it goes, seconds: soft, and in the finale's rush one steady glow rather than flashes. */
const GLOW_COMES = 0.14;
const GLOW_GOES = 0.6;
/** Light there always is once it is dark, so the children's faces are never lost. */
const FACES = 0.3;
/** The show is fetched once she is this near the picnic area's middle, metres: seconds before she can press. */
const FETCH_WITHIN = 30;
/** Asked for before it has landed, it still starts if she is within this of where she pressed, metres. */
const STILL_HERE = 1;
/** Asked for one picture, the show starts this long before its shot, seconds: the iris is still opening. */
const BEFORE_PICTURE = 1.5;
/** How long one shell lights the park, seconds. */
const SHELL_LIGHT = 1.6;

const WATCH_THING: ModelThing = {
  kind: 'model',
  id: 'fireworks:rockets',
  build: () => ({ root: createPicnicPiece('rockets') }),
  view: { yaw: 0.6, pitch: 0.2 },
};

/** Her line of companions, as the show sees them: the banquet's seam, and the telly's cheer. */
export interface FireworksPets extends Pick<PetTableLink, 'sendPetsToTable' | 'callPetsBackFromTable'> {
  cheerPetsAtPlaces(kind: 'big' | 'small', hopHeight: number): number;
}

/** The show itself (`show.ts`), only asked while one is on, which is after {@link FireworksShow.requestWatch} has it. */
function theShow(): typeof import('./show') {
  const show = FIREWORKS_SHOW.loaded;
  if (!show) throw new Error('FireworksShow: the show was asked for before it had loaded');
  return show;
}

const _unturn = new Matrix4();

type Phase = 'idle' | 'starting' | 'on' | 'leaving';

export class FireworksShow implements GameSystem {
  readonly name = 'fireworks';
  /** What the button that lets her go says (`ScreenControls.setRideEnd`): this is watched, not ridden. */
  readonly endLabel = 'End show';
  readonly group = new Group();
  /** The children and the sparks: nothing until the first show, and drawn only during one. */
  readonly stage = new Group();
  readonly area: PicnicArea;
  /** The one camera the show is seen through: it is moved, cut and lensed, never swapped. */
  readonly camera = new PerspectiveCamera(60, 1, 0.1, 700);
  /**
   * The show wants the screen (`true`) or gives it back: `cut` is everything
   * that changes, to be run behind the shut iris (`Game`).
   */
  onShowChange: ((on: boolean, cut: () => void) => void) | null = null;

  private readonly dayNight: DayNight;
  private player: Player | null = null;
  private pets: FireworksPets | null = null;
  private phase: Phase = 'idle';
  private clock = 0;
  private shot = -1;
  private crowd: WatchingCrowd | null = null;
  private sparks: Sparks | null = null;
  private sounds: FireworksSounds | null = null;
  /** The picture the next show is to start just before ({@link startAtPicture}), or null for its beginning. */
  private from: string | null = null;
  /** She has asked, and the show is on its way. */
  private waiting = false;
  /** The next shell to go up, and to burst. */
  private nextUp = 0;
  private nextBurst = 0;
  private readonly look: ShowLook = { time: 0, fogNear: FOG_NEAR, fogFar: FOG_FAR, dark: 0, fill: 0, glow: 0, glowColour: new Color(0xffffff), from: new Vector3() };
  private nightFrom = 0;
  private elapsed = 0;
  private readonly air: Wind = { x: 0, z: 0 };
  private readonly blows = new Vector3();
  private readonly frame: Matrix4;
  /** The middle of the park, in the area's own frame: what the drones fly over. */
  private readonly park: Vector3;
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly shellColour = new Color();
  private viewWidth = 1;
  private viewHeight = 1;
  private lens = 0;

  constructor(physics: Physics, dayNight: DayNight, site: PicnicSite) {
    this.dayNight = dayNight;
    this.area = new PicnicArea(physics, site);
    this.group.name = 'fireworks';
    this.stage.name = 'fireworks:stage';
    this.stage.visible = false;
    this.group.add(this.area.group, this.stage);
    this.frame = this.area.frame();
    this.look.from.set(SKY_MIDDLE.x, SKY_MIDDLE.y, SKY_MIDDLE.z).transformDirection(this.frame);
    this.park = groundPoint(0, 0).applyMatrix4(this.frame.clone().invert());
    this.camera.name = 'fireworks:camera';
    this.camera.up.setFromMatrixColumn(this.frame, 1);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  attachParade(pets: FireworksPets): void {
    this.pets = pets;
  }

  resize(width: number, height: number): void {
    this.viewWidth = width;
    this.viewHeight = height;
    this.fitLens(this.lens || 60);
  }

  /** True from the press until she is let go. */
  get isRiding(): boolean {
    return this.phase === 'starting' || this.phase === 'on';
  }

  /** True while the show is what is on the screen: the park's own children are off it. */
  get showing(): boolean {
    return this.phase !== 'idle' && this.stage.visible;
  }

  /** Where the show has got to, for an instrument: seconds in, and the shot's kind. */
  get progress(): { readonly seconds: number; readonly shot: string | null } {
    return { seconds: this.clock, shot: this.phase === 'on' ? (theShow().SHOTS[this.shot]?.kind ?? null) : null };
  }

  private readonly holder: RideHolder = {
    holding: 'the fireworks',
    letGo: () => this.letHerGo(),
    // Nothing carries her: her pets sit on the grass in front of her bench.
    companion: 'not a ride',
  };

  interactZones(): InteractZone[] {
    if (this.phase !== 'idle') return [];
    const { site, herSeat } = this.area;
    return [
      {
        id: 'fireworks-picnic',
        label: 'Fireworks',
        x: site.x,
        y: herSeat.y,
        z: site.z,
        pickRadius: 2.4,
        standX: herSeat.stand.x,
        standZ: herSeat.stand.z,
        standY: herSeat.stand.y,
        standRadius: site.layout.radius,
        reachX: site.x,
        reachZ: site.z,
        verb: 'Watch',
        highlight: highlightObject(this.area.tables),
        actions: () => pressAction('Watch Fireworks', () => void this.requestWatch(), 'firework', WATCH_THING),
      },
    ];
  }

  /** `/picnic`: stood in the picnic area, beside the front bench. */
  requestStand(): boolean {
    const player = this.player;
    if (!player || player.riding) return false;
    const { stand } = this.area.herSeat;
    player.teleportTo(stand.x, stand.y, stand.z, stand.facing);
    return true;
  }

  /** `/fireworks?show=keeb`: the next show starts just before that picture. */
  startAtPicture(name: string): void {
    this.from = name;
  }

  /** **The show, please** — from the chip, or `/fireworks`. */
  requestWatch(): boolean {
    const player = this.player;
    if (!player || player.riding || this.phase !== 'idle' || this.waiting) return false;
    if (!FIREWORKS_SHOW.loaded) {
      this.waiting = true;
      const at = player.position.clone();
      FIREWORKS_SHOW.load().then(
        () => {
          this.waiting = false;
          if (player.position.distanceTo(at) <= STILL_HERE) this.requestWatch();
        },
        (error: unknown) => {
          this.waiting = false;
          console.error('Land of Good Places: the fireworks failed to load', error);
        },
      );
      return true;
    }
    const { site } = this.area;
    if (Math.hypot(player.position.x - site.x, player.position.z - site.z) > site.layout.radius + 3) this.requestStand();
    this.phase = 'starting';
    player.beginRide(this.holder);
    // On her feet where she is until the iris is shut.
    player.ridePosture = 'walking';
    this.screen(true, () => this.curtainUp());
    return true;
  }

  /** "Let me go": Escape, B or the End show button, read as one press by `Game`. */
  endRide(): void {
    if (this.isRiding) this.letHerGo();
  }

  private screen(on: boolean, cut: () => void): void {
    if (this.onShowChange) this.onShowChange(on, cut);
    else cut();
  }

  private letHerGo(): void {
    if (!this.isRiding) return;
    const { stand } = this.area.herSeat;
    this.phase = 'leaving';
    this.sounds?.hush();
    this.pets?.callPetsBackFromTable();
    this.player?.endRide({ x: stand.x, y: stand.y, z: stand.z, facing: stand.facing });
    this.screen(false, () => this.curtainDown());
  }

  /** Behind the shut iris: the children, the evening and the first shot. */
  private curtainUp(): void {
    const player = this.player;
    // Let go before the iris had even shut: there is no show to begin.
    if (this.phase !== 'starting' || !player) return;
    if (!this.crowd || !this.sparks) {
      const kit = theShow();
      this.sounds = new kit.FireworksSounds();
      this.crowd = new kit.WatchingCrowd(this.area);
      this.sparks = kit.buildSparks(kit.SHELLS, globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
      this.sparks.mesh.matrixAutoUpdate = false;
      this.sparks.mesh.matrix.copy(this.frame);
      this.sparks.mesh.matrixWorldNeedsUpdate = true;
      this.stage.add(this.crowd.group, this.sparks.mesh);
      this.sparks.setLens(MathUtils.degToRad(this.camera.fov), this.viewHeight);
    }
    this.stage.visible = true;
    const { herSeat, petPlaces } = this.area;
    player.setRidePose(herSeat.x, herSeat.y, herSeat.z, herSeat.facing);
    player.ridePosture = 'gazing';
    this.pets?.sendPetsToTable(petPlaces.map((place) => ({ ...place, bowl: false })));
    // The breeze and whatever gust is up, for all of the show: the sparks' way is worked out from their first moment.
    windAt(this.area.site.x, this.area.site.z, this.elapsed, this.air);
    this.blows.set(this.air.x, 0, this.air.z).transformDirection(_unturn.copy(this.frame).invert()).multiplyScalar(Math.hypot(this.air.x, this.air.z));
    this.sparks.blow(this.blows);
    this.clock = 0;
    this.shot = -1;
    this.nextUp = 0;
    this.nextBurst = 0;
    const now = this.dayNight.timeOfDay;
    this.nightFrom = now < 0.2 ? 1 + now : Math.max(now, EVENING);
    this.look.glow = 0;
    this.phase = 'on';
    this.sounds?.begin();
    this.dayNight.setShowLook(this.look);
    if (this.from !== null) {
      const at = theShow().pictureShotAt(this.from);
      if (at === null) console.error(`Land of Good Places: /fireworks?show=${this.from}: the show has no such picture.`);
      else this.skipTo(at - BEFORE_PICTURE);
      this.from = null;
    }
    this.play(0);
  }

  /** Behind the shut iris: the park as it was. */
  private curtainDown(): void {
    if (this.phase !== 'leaving') return;
    this.phase = 'idle';
    this.dayNight.setShowLook(null);
    this.stage.visible = false;
  }

  update(context: FrameContext): void {
    this.elapsed = context.elapsed;
    if (this.phase === 'on') {
      this.play(context.dt);
      if (this.clock >= theShow().SHOW_SECONDS) this.letHerGo();
    } else if (this.phase === 'leaving' && this.showing) {
      this.play(context.dt);
    } else if (!FIREWORKS_SHOW.loaded && this.player && !FIREWORKS_SHOW.fetching) {
      const { site } = this.area;
      const { x, z } = this.player.position;
      // One that will not come is asked for again when she presses, or on the next frame it may be.
      if (Math.hypot(x - site.x, z - site.z) < FETCH_WITHIN) FIREWORKS_SHOW.load().catch(() => undefined);
    }
  }

  /** Jumps the show to `seconds` in — for an instrument, and for nothing in the game. */
  skipTo(seconds: number): void {
    if (this.phase !== 'on') return;
    const { CLIMB_SECONDS, SHELLS, SHOW_SECONDS } = theShow();
    this.clock = Math.max(0, Math.min(seconds, SHOW_SECONDS - 0.01));
    this.nextUp = SHELLS.filter((shell) => shell.at - CLIMB_SECONDS <= this.clock).length;
    this.nextBurst = SHELLS.filter((shell) => shell.at <= this.clock).length;
    this.play(0);
  }

  /** One frame of it, `dt` on from the last. */
  private play(dt: number): void {
    const { crowd, sparks, player } = this;
    if (!crowd || !sparks || !player) return;
    const { frameShot, SHOTS, shotStart } = theShow();
    this.clock += dt;
    let index = SHOTS.length - 1;
    while (index > 0 && shotStart(index) > this.clock) index -= 1;
    const shot = SHOTS[index]!;
    if (index !== this.shot) {
      this.shot = index;
      if (this.phase === 'on') {
        player.ridePosture = shot.moods[0]!;
        if (shot.kind === 'reaction' && index > 0) {
          this.pets?.cheerPetsAtPlaces('big', 0.3);
          if (shot.jumping > 0.1) this.sounds?.cheer();
          else this.sounds?.ooh();
        }
        if (shot.kind === 'farewell') this.sounds?.cheer();
      }
    }
    this.fire();
    sparks.setTime(this.clock);
    crowd.update(shot, this.clock);

    this.look.time = (this.nightFrom + Math.max(0, SHOW_TIME - this.nightFrom) * smoothstep(0, 1, this.clock / NIGHTFALL)) % 1;
    this.look.dark = smoothstep(0, 1, this.clock / NIGHTFALL);
    this.look.fill = this.look.dark * FACES;
    this.glow(dt);

    const u = clamp01((this.clock - shotStart(index)) / shot.seconds);
    this.fitLens(frameShot(shot, u, this.eye, this.aim, this.park));
    this.camera.position.copy(this.eye.applyMatrix4(this.frame));
    this.camera.lookAt(this.aim.applyMatrix4(this.frame));
    this.camera.updateMatrixWorld(true);
  }

  /** Every rocket and burst whose moment has come, heard. */
  private fire(): void {
    const { CLIMB_SECONDS, isPicture, SHELLS } = theShow();
    const heard = this.phase === 'on';
    while (this.nextUp < SHELLS.length && SHELLS[this.nextUp]!.at - CLIMB_SECONDS <= this.clock) {
      if (heard && (this.nextUp < 24 || this.nextUp % 3 === 0)) this.sounds?.whistle(CLIMB_SECONDS, this.nextUp);
      this.nextUp += 1;
    }
    while (this.nextBurst < SHELLS.length && SHELLS[this.nextBurst]!.at <= this.clock) {
      if (heard) {
        const shell = SHELLS[this.nextBurst]!;
        this.sounds?.burst(shell, this.nextBurst);
        if (isPicture(shell.kind)) this.sounds?.cheer();
      }
      this.nextBurst += 1;
    }
  }

  /**
   * The bursts' light on the park and the children's faces. It follows them
   * slowly on purpose — half a second behind, up and down — so however fast
   * the finale comes, the whole picture never flickers.
   */
  private glow(dt: number): void {
    const { LAST_BURST_AT, SHELLS } = theShow();
    let wanted = 0;
    let latest = -1;
    for (let i = this.nextBurst - 1; i >= 0 && this.clock - SHELLS[i]!.at < SHELL_LIGHT; i -= 1) {
      if (latest < 0) latest = i;
      wanted += 1 - (this.clock - SHELLS[i]!.at) / SHELL_LIGHT;
    }
    const target = this.clock > LAST_BURST_AT + SHELL_LIGHT ? 0 : Math.min(1, wanted);
    const step = 1 - Math.exp(-dt / (target > this.look.glow ? GLOW_COMES : GLOW_GOES));
    this.look.glow += (target - this.look.glow) * step;
    if (latest >= 0) this.look.glowColour.lerp(this.shellColour.setHex(SHELLS[latest]!.colour), step);
  }

  private fitLens(fov: number): void {
    if (fov === this.lens && this.camera.aspect === this.viewWidth / Math.max(1, this.viewHeight)) return;
    this.lens = fov;
    fitCameraToViewport(this.camera, fov, this.viewWidth, this.viewHeight);
    this.sparks?.setLens(MathUtils.degToRad(this.camera.fov), this.viewHeight);
  }

  dispose(): void {
    this.dayNight.setShowLook(null);
    this.crowd?.dispose();
    this.sparks?.dispose();
  }
}
