import { windAt, type Wind } from '../wind';
import { Color, Group, MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { createPicnicPiece } from '../../art/models/picnicArea';
import type { IsoCamera } from '../../core/IsoCamera';
import { clamp01 } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { fitCameraToViewport } from '../../core/RideCamera';
import type { FrameContext, GameSystem } from '../../core/types';
import type { PetTableLink } from '../building/greatHallBanquet';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ModelThing } from '../../ui/thingIcon';
import type { DayNight, ShowLook } from '../DayNight';
import { highlightObject } from '../highlight';
import type { RainAudience } from '../weather/show';
import { groundPoint } from '../terrain';
import { pressAction, takenChip, type InteractZone, type ZoneAction } from '../interact';
import type { Actor, ParkPlayers } from '../players';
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
 * "Watch fireworks", anywhere in the picnic area. By day she is told to come back at
 * night time (Jim, 29 Dec 2026), and nothing starts. At night (`DayNight.isNight`)
 * the iris shuts; when it opens she is on the front bench among a crowd of
 * children with her pets in front of her, and `programme.ts` plays under the
 * park's own sky, in rain and snow as in the dry, through one camera that cuts from shot to shot (`shots.ts`). At the end, or
 * whenever she asks (Escape, B, the ✕), the iris shuts again and
 * she is standing beside her bench in the park as it was: its own children, its
 * own camera, and the very minute she sat down at, for the clock stands still
 * from her press until then.
 *
 * **Two players** (Jim, 1 Jan 2027: *"For two player, the fireworks display
 * only starts when both players are ready to watch it and then is full
 * screen"*). Each child says she is ready with the same press, in the picnic
 * area; the first is told who she is waiting for, and may walk off again,
 * which takes her word back. When both have said so the iris shuts over the
 * whole screen and they sit on the one bench, side by side. Either child's
 * way out ends it for both. By day each is told to come back at night.
 */

/** What she is told by day, by the sign: over the tables it would be over her. */
export const BY_DAY = 'Come back at night time!';
const BY_DAY_HEIGHT = 2.7;
const ZONE = 'fireworks-picnic';
/** Under a night sky the park's haze closes at fifty metres; the show's cameras are further off than that. */
const FOG_NEAR = 130;
const FOG_FAR = 520;
/** How fast the light of a burst comes, and how slowly it goes, seconds: soft, and in the finale's rush one steady glow rather than flashes. */
const GLOW_COMES = 0.14;
const GLOW_GOES = 0.6;
/** Light there always is on them, so the children's faces are never lost. */
const FACES = 0.3;
/** The show is fetched once she is this near the picnic area's middle, metres: seconds before she can press. */
const FETCH_WITHIN = 30;
/** Asked for before it has landed, it still starts if she is within this of where she pressed, metres. */
const STILL_HERE = 1;
/** Asked for one picture, the show starts this long before its shot, seconds: the iris is still opening. */
const BEFORE_PICTURE = 1.5;
/** The phone up and a little time to press its shutter, seconds. */
const SELFIE_TAKES = 3;
/** The room a selfie needs from the other children, metres: round the lens, and from it towards the fireworks. */
const SELFIE_ROOM = { near: 1.3, far: 4, wide: 1.2 } as const;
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

/** What a child is called on a chip or the sign: her own name, or which player she is. */
function nameOf(actor: Actor): string {
  return actor.store.get().player.name || `Player ${actor.index + 1}`;
}

const _unturn = new Matrix4();

type Phase = 'idle' | 'starting' | 'on' | 'leaving';

export class FireworksShow implements GameSystem, RainAudience {
  readonly name = 'fireworks';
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
  private readonly view: IsoCamera;
  private readonly bubble = new SpeechBubble({ id: 'fireworks-says', item: ZONE, kind: 'actionFeedback' }, PALETTE.markerLilac, { overScenery: true });
  private bubbleFor = 0;
  /** Player one: the show's own shots are of her seat. */
  private player: Player | null = null;
  private pets: FireworksPets | null = null;
  /** Everybody playing (`players/ParkPlayers.ts`). */
  private players: ParkPlayers | null = null;
  /** With two players: who has said she is ready to watch. */
  private readonly ready = new Set<Actor>();
  /** Lets go of each other child's screen once the show is over: it has the whole of it meanwhile. */
  private readonly screens: (() => void)[] = [];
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
  private readonly look: ShowLook = { fogNear: FOG_NEAR, fogFar: FOG_FAR, fill: FACES, glow: 0, glowColour: new Color(0xffffff), from: new Vector3() };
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

  constructor(physics: Physics, dayNight: DayNight, view: IsoCamera, site: PicnicSite) {
    this.dayNight = dayNight;
    this.view = view;
    this.area = new PicnicArea(physics, site);
    this.group.name = 'fireworks';
    this.stage.name = 'fireworks:stage';
    this.stage.visible = false;
    this.group.add(this.area.group, this.stage, this.bubble.sprite);
    this.frame = this.area.frame();
    const says = new Vector3(site.layout.sign.x, BY_DAY_HEIGHT, site.layout.sign.z).applyMatrix4(this.frame);
    this.bubble.anchorAt(says.x, says.y, says.z);
    this.look.from.set(SKY_MIDDLE.x, SKY_MIDDLE.y, SKY_MIDDLE.z).transformDirection(this.frame);
    this.park = groundPoint(0, 0).applyMatrix4(this.frame.clone().invert());
    this.camera.name = 'fireworks:camera';
    this.camera.up.setFromMatrixColumn(this.frame, 1);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /** The children who are not player one: each sits beside her for the show. */
  private get others(): readonly Actor[] {
    const all = this.players?.all ?? [];
    return all.length > 1 ? all.slice(1) : all.slice(0, 0);
  }

  /** The line of every child watching, player one's first. */
  private lines(): readonly FireworksPets[] {
    const lines: FireworksPets[] = this.pets ? [this.pets] : [];
    for (const { player, parade } of this.others) if (parade && player.rideHolder === this.holder) lines.push(parade);
    return lines;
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

  /** For `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  /** A selfie from her bench now would have the show behind it: not in its last seconds. */
  get selfieMayStart(): boolean {
    return this.phase === 'on' && this.clock + SELFIE_TAKES < theShow().LAST_BURST_AT;
  }

  /** Nobody between a selfie's lens and the sky behind her, nor right against it; and everybody back, once it is over (`null`). */
  makeRoomFor(lens: PerspectiveCamera | null): void {
    if (!lens) {
      this.crowd?.makeRoom(null);
      return;
    }
    const from = lens.position;
    const sky = new Vector3(SKY_MIDDLE.x, 0, SKY_MIDDLE.z).applyMatrix4(this.frame).sub(from).normalize();
    const to = new Vector3();
    this.crowd?.makeRoom((head) => {
      const ahead = to.subVectors(head, from).dot(sky);
      if (to.length() < SELFIE_ROOM.near) return true;
      return ahead > 0 && ahead < SELFIE_ROOM.far && to.addScaledVector(sky, -ahead).length() < SELFIE_ROOM.wide;
    });
  }

  /** Whatever draws the show next, `tall` pixels high: its sparks are never finer than it can draw. */
  seenThrough(camera: PerspectiveCamera, tall: number): void {
    if (this.showing) this.sparks?.setLens(MathUtils.degToRad(camera.fov), tall);
  }

  /** What the sign is saying, or null: for the checks, which cannot read a sprite. */
  get saying(): string | null {
    return this.bubbleFor > 0 ? this.said : null;
  }

  private said = BY_DAY;

  /** It is the crowd's umbrellas that are up while the show is on (`weather/show.ts`). */
  get watching(): boolean {
    return this.showing;
  }

  get holders(): RainAudience['holders'] {
    return this.crowd?.umbrellas ?? [];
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
        id: ZONE,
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
        actions: (by) => this.offer(by),
        // Whoever asks is the one told, or made ready: nothing under it is player one's alone.
        everyone: true,
      },
    ];
  }

  /** Her chip: to watch, or, once she has said she is ready and the other child has not, who she is waiting for. */
  private offer(by?: Actor): readonly ZoneAction[] {
    const waitingFor = by && this.ready.has(by) ? this.missing() : null;
    if (waitingFor) return takenChip(`Waiting for ${nameOf(waitingFor)}`, 'firework');
    return pressAction('Watch Fireworks', (who) => void this.requestWatch(who), 'firework', WATCH_THING);
  }

  /** The first child who has not said she is ready, or null when all have (or there is one player). */
  private missing(): Actor | null {
    const all = this.players?.all ?? [];
    if (all.length < 2) return null;
    for (const one of all) if (!this.ready.has(one)) return one;
    return null;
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

  /**
   * **The show, please** — from the chip, or `/fireworks`. By day she is only told when to come.
   *
   * `by`: the child who pressed. With two players it starts once both have
   * asked; until then she is ready, and told who she is waiting for. Asked
   * by nobody (a link), it starts at once for everybody.
   */
  requestWatch(by?: Actor): boolean {
    const player = this.player;
    const asker = by?.player ?? player;
    if (!player || !asker || asker.riding || this.phase !== 'idle' || this.waiting) return false;
    if (!this.dayNight.isNight) {
      if (!by) this.comeNear(player);
      this.say(BY_DAY);
      return true;
    }
    if (by) {
      this.ready.add(by);
      const waitingFor = this.missing();
      if (waitingFor) {
        this.say(`Waiting for ${nameOf(waitingFor)}!`);
        return true;
      }
    }
    return this.begin(player);
  }

  /** The sign says it, for as long as it takes to read. */
  private say(words: string): void {
    this.said = words;
    this.bubble.setText(words);
    this.bubbleFor = 1.6 + words.length * 0.07;
  }

  /** A child who said she was ready and has walked off, or been taken by something, is not: she is never held to it. */
  private keepReady(): void {
    if (this.ready.size === 0) return;
    const { site } = this.area;
    for (const one of this.ready) {
      const { x, z } = one.player.position;
      if (one.player.riding || Math.hypot(x - site.x, z - site.z) > site.layout.radius + 3) this.ready.delete(one); // flat-ok: near by, on one lawn
    }
  }

  /** Stands her in the picnic area, if she is anywhere else. */
  private comeNear(player: Player): void {
    const { site } = this.area;
    if (Math.hypot(player.position.x - site.x, player.position.z - site.z) > site.layout.radius + 3) this.requestStand(); // flat-ok: near by, on one lawn
  }

  /** It is night, and she has asked: whatever the clock says once the show has loaded, it is hers. */
  private begin(player: Player): boolean {
    if (!FIREWORKS_SHOW.loaded) {
      this.waiting = true;
      const at = player.position.clone();
      FIREWORKS_SHOW.load().then(
        () => {
          this.waiting = false;
          if (player.position.distanceTo(at) <= STILL_HERE && !player.riding && this.phase === 'idle') this.begin(player);
        },
        (error: unknown) => {
          this.waiting = false;
          console.error('Land of Good Places: the fireworks failed to load', error);
        },
      );
      return true;
    }
    this.comeNear(player);
    this.phase = 'starting';
    this.ready.clear();
    this.dayNight.holdClock(true);
    player.beginRide(this.holder);
    // On her feet where she is until the iris is shut.
    player.ridePosture = 'walking';
    // Every other child with her: the one show, for both.
    for (const { player: other } of this.others) {
      if (other.riding) continue;
      other.beginRide(this.holder);
      other.ridePosture = 'walking';
    }
    this.screen(true, () => this.curtainUp());
    return true;
  }

  /** "Let me go": Escape, B or the ✕, read as one press by `Game`. */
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
    for (const pets of this.lines()) pets.callPetsBackFromTable();
    this.player?.endRide({ x: stand.x, y: stand.y, z: stand.z, facing: stand.facing });
    const beside = this.area.besideHer.stand;
    for (const { player: other } of this.others) if (other.rideHolder === this.holder) other.endRide({ x: beside.x, y: beside.y, z: beside.z, facing: beside.facing });
    this.screen(false, () => this.curtainDown());
  }

  /** Behind the shut iris: the children and the first shot. */
  private curtainUp(): void {
    const player = this.player;
    // Let go before the iris had even shut: there is no show to begin.
    if (this.phase !== 'starting' || !player) return;
    if (!this.crowd || !this.sparks) {
      const kit = theShow();
      this.sounds = new kit.FireworksSounds();
      // Nobody of the crowd in a second child's seat.
      this.crowd = new kit.WatchingCrowd(this.area, this.others.length > 0 ? [this.area.herSeat, this.area.besideHer] : [this.area.herSeat]);
      this.sparks = kit.buildSparks(kit.SHELLS, globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
      // A selfie looks for them by it (`state/selfies.ts`).
      this.sparks.mesh.name = 'fireworks:sparks';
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
    const { besideHer } = this.area;
    for (const other of this.others) {
      if (other.player.rideHolder !== this.holder) continue;
      other.player.setRidePose(besideHer.x, besideHer.y, besideHer.z, besideHer.facing);
      other.player.ridePosture = 'gazing';
      // The one picture is hers too: the whole screen, whatever her own half was showing.
      const letGo = other.screen?.claimCamera({ camera: this.camera, whole: true });
      if (letGo) this.screens.push(letGo);
    }
    // Each child's pets on the grass in front of her own end of the bench; one child's have all of it.
    const lines = this.lines();
    const places = lines.length > 1 ? this.area.petPlacesForTwo : [petPlaces];
    lines.forEach((pets, index) => pets.sendPetsToTable((places[index] ?? []).map((place) => ({ ...place, bowl: false }))));
    // The breeze and whatever gust is up, for all of the show: the sparks' way is worked out from their first moment.
    windAt(this.area.site.x, this.area.site.z, this.elapsed, this.air);
    this.blows.set(this.air.x, 0, this.air.z).transformDirection(_unturn.copy(this.frame).invert()).multiplyScalar(Math.hypot(this.air.x, this.air.z));
    this.sparks.blow(this.blows);
    this.clock = 0;
    this.shot = -1;
    this.nextUp = 0;
    this.nextBurst = 0;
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
    for (const letGo of this.screens) letGo();
    this.screens.length = 0;
    this.dayNight.setShowLook(null);
    this.dayNight.holdClock(false);
    this.stage.visible = false;
  }

  update(context: FrameContext): void {
    this.elapsed = context.elapsed;
    this.keepReady();
    if (this.bubbleFor > 0) {
      this.bubbleFor -= context.dt;
      if (this.bubbleFor <= 0 || this.phase !== 'idle') this.bubble.setText(null);
      else this.bubble.updateScreenSize(this.view);
    }
    if (this.phase === 'on') {
      this.play(context.dt);
      if (this.clock >= theShow().SHOW_SECONDS) this.letHerGo();
    } else if (this.phase === 'leaving' && this.showing) {
      this.play(context.dt);
    } else if (!FIREWORKS_SHOW.loaded && this.player && !FIREWORKS_SHOW.fetching) {
      const { site } = this.area;
      const { x, z } = this.player.position;
      // One that will not come is asked for again when she presses, or on the next frame it may be.
      if (Math.hypot(x - site.x, z - site.z) < FETCH_WITHIN || (this.players?.anyWithin(site.x, site.z, FETCH_WITHIN) ?? false)) FIREWORKS_SHOW.load().catch(() => undefined);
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
        for (const other of this.others) if (other.player.rideHolder === this.holder) other.player.ridePosture = shot.moods[0]!;
        if (shot.kind === 'reaction' && index > 0) {
          for (const pets of this.lines()) pets.cheerPetsAtPlaces('big', 0.3);
          if (shot.jumping > 0.1) this.sounds?.cheer();
          else this.sounds?.ooh();
        }
        if (shot.kind === 'farewell') this.sounds?.cheer();
      }
    }
    this.fire();
    sparks.setTime(this.clock);
    crowd.update(shot, this.clock);

    this.glow(dt);

    const u = clamp01((this.clock - shotStart(index)) / shot.seconds);
    this.fitLens(frameShot(shot, u, this.eye, this.aim, this.park, player.umbrella));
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
    this.dayNight.holdClock(false);
    this.bubble.dispose();
    this.crowd?.dispose();
    this.sparks?.dispose();
  }
}
