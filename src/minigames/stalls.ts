import { Group } from 'three';
import { lazyArrayView } from '../boot/lazyView';
import { registerPlanCache } from '../boot/planCaches';
import { PALETTE } from '../core/palette';
import type { FrameContext, GameSystem } from '../core/types';
import type { Physics, Solid } from '../physics/Physics';
import type { Player } from '../entities/Player';
import { pressZone, takenChip, type InteractZone } from '../world/interact';
import { someoneIsHere, type Actor, type ParkPlayers } from '../world/players';
import { bandWalkedThrough, distanceToBand, type PortalBand } from '../world/tapSpacing';
import { spookyHouseDoorBand } from '../world/spookyHouse/layout';
import { standOnSphere, terrainHeight } from '../world/terrain';
import { highlightObject } from '../world/highlight';
import type { KeeperFace } from '../world/KeeperFaces';
import type { Talker } from '../world/ferrisWheel/boothTalk';
import { createTicketBoothProp } from '../world/ticketBooth/prop';
import { createFerrisKioskProp } from './ferrisWheel/kioskProp';
import { KEEB_HOUSE_TOP_Y } from '../world/keebHouse/dimensions';
import { KEEB_HOUSE_MODEL } from '../world/keebHouse/model';
import { SPOOKY_HOUSE_MODEL } from '../world/spookyHouse/model';
import { chunkPart } from '../world/lazyChunks';
import type * as DodgemsModule from './dodgems/Dodgems';
import type * as KeebStoriesModule from './keebStories/KeebStories';
import { takeStory } from './keebStories/names';
import type * as SpookyHouseModule from './spookyHouse/SpookyHouse';
import type * as WaterFightModule from './waterFight/WaterFight';

/**
 * The three curtain games, each its own lazy chunk — fetched behind the closing
 * curtain (`MiniGameHost.begin`), never at boot. A `LazyPart` rather than a bare
 * `import()` for its timeout: a fetch that hangs becomes the curtain's existing
 * failure path (it opens back onto the park) instead of a curtain held shut for
 * ever.
 */
const DODGEMS = chunkPart<typeof DodgemsModule>('the dodgems', 'src/minigames/dodgems/Dodgems.ts', () => import('./dodgems/Dodgems'));
const SPOOKY_HOUSE = chunkPart<typeof SpookyHouseModule>('the spooky house', 'src/minigames/spookyHouse/SpookyHouse.ts', () => import('./spookyHouse/SpookyHouse'));
const KEEB_STORIES = chunkPart<typeof KeebStoriesModule>("Keeb-Kerb's stories", 'src/minigames/keebStories/KeebStories.ts', () => import('./keebStories/KeebStories'));
const WATER_FIGHT = chunkPart<typeof WaterFightModule>('the water fight', 'src/minigames/waterFight/WaterFight.ts', () => import('./waterFight/WaterFight'));
import { STALL_PICK_RADIUS, STALL_PLACEMENTS, STALL_STANDS_BY_ID } from './stallPlacement';
import type { LiveModels, StallDefinition } from './types';
import type { AssetHandle } from '../art/style/asset';
import { catalogueThing, livePicture } from '../ui/thingIcon';
import { createCar, PARKED_CAR, DODGEM_POLE } from './dodgems/car';
import { createWaterGun } from './waterFight/waterGun';

/**
 * The fairground stalls in the garden — the doorways into the mini-games.
 *
 * **Adding a game is two steps**: implement `MiniGame` (see `types.ts`), then
 * add a row to {@link STALLS} below. The booth, its collision, its tap target
 * and the whole enter/play/exit journey come for free.
 *
 * Placement rules, learned the hard way by everything else in this park:
 *
 * - Stay clear of every anchor plot in `world/anchors.ts` — the scenery scatter
 *   and the wall pass both honour `boundingRadius`, and a stall that crosses one
 *   will be standing in a ride later. Mind the hand-authored wall runs in
 *   `Scenery.ts` too; they are not in any table a builder can query.
 * - **Face the counter roughly down +Z.** The isometric camera looks from the
 *   +X/+Z corner, so a booth facing the other way shows the player its back —
 *   which is exactly the mistake the anchor signs' `signYaw` exists to avoid.
 *   That means putting the stall on the far side of whatever the child walks
 *   from, so "towards them" and "towards the camera" are the same direction.
 * - The stand point in front of the counter must be reachable in a straight
 *   line: tap-to-move does not path-find, and it gives up after a couple of
 *   seconds of scraping along the side of a booth.
 */

/** A built model with its own `dispose`, as a picture's {@link AssetHandle}. */
function handle(model: { readonly root: AssetHandle['root']; dispose(): void }): AssetHandle {
  return { root: model.root, height: 1, dispose: () => model.dispose() };
}

/** A water gun seen side on and a little from above, so its tank and barrel both show. */
const SIDE_ON = { yaw: Math.PI / 2, pitch: 0.25 } as const;

function stallsNow(): readonly StallDefinition[] {
  return [
  {
    id: 'spookyHouse',
    title: 'The Spooky House',
    glyph: 'ghost',
    // Door-only, so no chip today; were it ever to get one, the sweets the
    // house showers her with.
    thing: () => catalogueThing('candy.spookyHouse'),
    accent: PALETTE.markerLilac,
    stripe: PALETTE.markerMint,
    // A short walk north-east of the fountain plaza, clear of every anchor
    // plot and every hand-authored wall run in
    // `Scenery.ts` by several metres. The scenery scatter is seeded (see
    // `Scenery.ts`), not something a builder can predict by eye from the
    // coordinate tables alone — an earlier choice out on the open lawn at
    // [40, 0] *looked* clear on paper but turned out to have a bush planted
    // right on top of it once the seeded scatter actually ran, so this spot
    // was checked the same way, against the real instanced tree/bush
    // positions read out of the running game, and also checked that the
    // straight line tap-to-move walks from the spawn point clears the
    // fountain by a wide margin rather than grazing its collision circle.
    ...STALL_PLACEMENTS.spookyHouse,
    // Every anchor sign and every other stall in this park uses a yaw near
    // +0.2–0.3 regardless of where it stands, because the isometric camera
    // never rotates (GAME_DESIGN.md #16) — "face the camera" is the same
    // absolute direction everywhere on the map, not a direction relative to
    // wherever a child is walking from.

    create: () => SPOOKY_HOUSE.load().then((m) => m.createSpookyHouse()),
  },
  {
    id: 'waterFight',
    title: 'Water Fight!',
    glyph: 'drop',
    // A very big water gun off the rack by its door (`waterFight/waterGun.ts`).
    thing: () => ({ kind: 'model', id: 'stall:waterFight:gun', build: createWaterGun, view: SIDE_ON }),
    accent: PALETTE.markerMint,
    stripe: PALETTE.markerSky,
    ...STALL_PLACEMENTS.waterFight,
    prop: () => createTicketBoothProp('waterFight'),
    create: () => WATER_FIGHT.load().then((m) => m.createWaterFight()),
  },
  {
    id: 'spaceFerrisWheel',
    title: 'Space Ferris Wheel',
    glyph: 'ferris',
    // The wheel itself, as it stands in the park (`ferrisWheel/wheelProp.ts`),
    // seen square to its face: a car on its own is a glass bubble that reads
    // as nothing at the size of a chip.
    thing: (live) => livePicture('stall:spaceFerrisWheel:wheel', live('ferrisWheel')?.getObjectByName('prop.ferrisWheel') ?? null, {
      yaw: 0.3,
      pitch: 0.1,
    }),
    accent: PALETTE.markerLilac,
    stripe: PALETTE.markerSky,
    // The ferris wheel's own ticket kiosk, built into the corner of its boarding
    // deck (`ferrisWheel/wheelPlan.ts`), with the same name board as the booths.
    ...STALL_PLACEMENTS.spaceFerrisWheel,
    prop: createFerrisKioskProp,
    // No `create`: this booth boards a **world ride** now
    // (`world/ferrisWheel/FerrisWheelRide.ts`), so `MiniGameHost.boardRide`
    // takes it before a mini-game would ever be built — same as the Sky
    // Cruiser's and the Rail Race's booths.
    // The only stall behind which you sit in a seat and turn your head, so the
    // only one that needs iOS asked about the motion sensors while the opening
    // press is still a gesture. See `StallDefinition.firstPerson`.
    firstPerson: true,
  },
  {
    id: 'keebHouse',
    // A house in the wood (Jim, 26 Dec 2026): he asks her in at the door
    // (`world/keebHouse/host.ts`), and one of his stories is behind the curtain.
    title: "Keeb-Kerb's House",
    chip: 'Come in!',
    chipLift: KEEB_HOUSE_TOP_Y + 1.1,
    glyph: 'house',
    thing: () => ({
      kind: 'model',
      id: 'stall:keebHouse',
      build: () => {
        const model = KEEB_HOUSE_MODEL.loaded;
        if (!model) throw new Error(`${KEEB_HOUSE_MODEL.name} has not loaded`);
        return handle(model.createKeebHouseExterior());
      },
      view: { yaw: 0.35, pitch: 0.2 },
    }),
    accent: PALETTE.markerPink,
    stripe: PALETTE.markerLemon,
    ...STALL_PLACEMENTS.keebHouse,
    create: (store) => KEEB_STORIES.load().then((m) => m.createKeebStory(takeStory(), store)),
  },
  {
    id: 'dodgems',
    title: 'Dodgems!',
    glyph: 'car',
    // The car parked by the rink, RiPika in it (`dodgems/car.ts`).
    thing: () => ({
      kind: 'model',
      id: 'stall:dodgems:car',
      build: () => {
        const car = createCar(PARKED_CAR);
        // Without its two-metre pole, which would shrink the car to a dot under a stick.
        const pole = car.root.getObjectByName(DODGEM_POLE);
        if (pole) pole.visible = false;
        return handle(car);
      },
      view: { yaw: 0.5, pitch: 0.4 },
    }),
    accent: PALETTE.markerPink,
    stripe: PALETTE.markerLemon,
    ...STALL_PLACEMENTS.dodgems,
    prop: () => createTicketBoothProp('dodgems'),
    create: () => DODGEMS.load().then((m) => m.createDodgems()),
  },
  ];
}
let stallsMemo: readonly StallDefinition[] | null = null;
/** A view: the stalls stand where the layout the park's driver decided put them. */
export const STALLS: readonly StallDefinition[] = lazyArrayView(() => (stallsMemo ??= stallsNow()));
registerPlanCache(() => {
  stallsMemo = null;
});

/**
 * A stall as built into the world: its definition plus where to stand.
 *
 * The four coordinates are **not** `readonly`: a booth may step aside during
 * the world phase (`world/stallsFeature.ts`), and when it does the thing a
 * child sees, the thing she bumps into and the thing she taps all move
 * together. They are written by {@link MiniGameStalls.boothPlacement} and by
 * nothing else.
 */
export interface StallInstance {
  readonly definition: StallDefinition;
  /** World position of the booth itself. */
  x: number;
  z: number;
  /** Where a child stands to be served. */
  standX: number;
  standZ: number;
  /**
   * The booth's own geometry. Here so the thing and its tap target cannot
   * drift apart — the HIGHLIGHT RULE outlines this exact group when the stall
   * is about to be used (see `world/highlight.ts`).
   */
  readonly booth: Group;
}

export class MiniGameStalls implements GameSystem {
  readonly name = 'stalls';
  readonly group = new Group();
  readonly stalls: readonly StallInstance[];

  private readonly props: BoothProp[] = [];
  /** Each booth's solids (#891), made from its drawn parts, so exactly those can be taken back if it moves. */
  private readonly solids = new Map<string, Solid[]>();
  private readonly physics: Physics;

  /**
   * "Open this booth" — wired by `Game` to `MiniGameHost.enter`, which either
   * boards the world ride behind the booth or drops the curtain on its
   * mini-game.
   *
   * A settable hook rather than a constructor argument, in the same idiom as
   * `MiniGameHost.boardRide` and `.riding`: the stalls are built with the world,
   * long before the mini-game framework that runs them exists.
   */
  onEnter: ((stallId: string, by?: Actor) => void) | null = null;

  /**
   * **Whether a booth is every child's** (`game/stalls/booths.ts` says):
   * true for one with a game behind its curtain, which a second child plays
   * in her own half. A booth that sells a ride is its ride's to say. Null
   * with no game round the park: player one's alone, as ever.
   */
  forEveryone: ((stallId: string) => boolean) | null = null;

  /** Who is in a booth's game now, or null: the same booth is first come, first served. */
  playedBy: ((stallId: string) => Actor | null) | null = null;

  /**
   * The park's own groups, for a chip whose picture is of a ride too big to
   * build twice (the ferris wheel) — `World`, once the anchor plots stand.
   */
  live: LiveModels = () => null;

  /** Who walks into a booth's door — `World.attachPlayer`. */
  private player: Player | null = null;
  /** Everybody in the park: any child may walk into a door. */
  private players: ParkPlayers | null = null;
  /**
   * The doors that may take her in. One that just has is not, until she has
   * stepped {@link DOOR_STEP_AWAY} clear of it: she comes back out of the game
   * standing at the door, and must not be taken straight back in. Empty at the
   * start, so a door she is put down in does not fire before she has left it.
   */
  private readonly doorArmed = new Set<string>();

  /** Where each booth's keeper looks. */
  readonly keeperFaces: KeeperFace[] = [];

  constructor(physics: Physics) {
    this.group.name = 'stalls';
    this.physics = physics;

    const instances: StallInstance[] = [];
    for (const definition of STALLS) {
      const [x, z] = definition.position;
      const ground = terrainHeight(x, z);

      const prop = boothPropFor(definition);
      if (prop.stand) prop.stand(x, z, definition.facing);
      else {
        prop.root.position.set(x, ground, z);
        prop.root.rotation.y = definition.facing;
        // Counter, canopy, posts and sign are all children of this one root, so
        // leaning the root is what keeps the booth a rigid object. The booth's
        // collision (below) and its stand point stay in plain world (x, z) — the
        // lean is what the child *sees*, not where she may walk.
        standOnSphere(prop.root);
      }
      this.group.add(prop.root);
      this.props.push(prop);
      if (prop.keeperFace) this.keeperFaces.push(prop.keeperFace);

      // The booth is solid; the paved apron in front of it is not, so a child
      // can run right up to the counter.
      this.solids.set(definition.id, prop.addSolids(physics));

      // Taken from `STALL_STANDS`, not recomputed here. This used to derive its
      // own from `STALL_STAND_DISTANCE`, which was harmless only for as long as
      // every booth used that one distance — the moment a placement sets its
      // own `standDistance`, a locally-recomputed stand point silently stops
      // agreeing with the one `world/paths.ts` runs the paving to. That is
      // exactly the split this whole change exists to close (issue #114), so it
      // must not be left open here.
      const stand = STALL_STANDS_BY_ID.get(definition.id);
      if (!stand) throw new Error(`MiniGameStalls: no stand point for '${definition.id}'`);
      instances.push({
        definition,
        x,
        z,
        booth: prop.root,
        standX: stand.x,
        standZ: stand.z,
      });
    }
    this.stalls = instances;
  }

  /**
   * **This booth, as something that can step aside** — the handle
   * `world/stallsFeature.ts` drives when a feature that needs the space more
   * asks a stall to move.
   *
   * `withdrawCollision` takes back exactly the solids this booth made (not a
   * blanket removal), so a candidate spot can be tested without the booth
   * refusing itself. `placeAt` then moves the prop, its stand point and its
   * solids in one call — CLAUDE.md's rule that a mesh and its collider are
   * only ever kept together on purpose.
   */
  boothPlacement(id: string): { withdrawCollision(): void; placeAt(x: number, z: number): void } | null {
    const stall = this.stalls.find((candidate) => candidate.definition.id === id);
    const prop = stall ? this.props[this.stalls.indexOf(stall)] : undefined;
    if (!stall || !prop) return null;
    return {
      withdrawCollision: () => {
        for (const solid of this.solids.get(id) ?? []) this.physics.removeSolid(solid);
        this.solids.set(id, []);
      },
      placeAt: (x: number, z: number) => {
        for (const solid of this.solids.get(id) ?? []) this.physics.removeSolid(solid);
        stall.x = x;
        stall.z = z;
        const stand = STALL_STANDS_BY_ID.get(id);
        if (!stand) throw new Error(`MiniGameStalls: no stand point for '${id}' after it moved`);
        stall.standX = stand.x;
        stall.standZ = stand.z;
        if (prop.stand) prop.stand(x, z, stall.definition.facing);
        else {
          prop.root.position.set(x, terrainHeight(x, z), z);
          // The whole turn set afresh, never `rotation.y` alone: the root still
          // leans the way `standOnSphere` leant it at its old spot, and setting
          // only the yaw keeps that lean, so the call below leant it a second
          // time on top (`terrain.ts`'s own warning). A booth that stepped aside
          // stood at twice the planet's tilt — 46° where it should be 23° for
          // the water fight's on park 5, 85 m out — and its solids, made from
          // that drawing, leant with it: one side panel's foot 1.5 m from the
          // wall it should be (`check:stall-accommodate`, 14 Dec 2026).
          prop.root.rotation.set(0, stall.definition.facing, 0);
          standOnSphere(prop.root);
        }
        // Made after the move: a solid is built from where its drawing stands.
        this.solids.set(id, prop.addSolids(this.physics));
      },
    };
  }

  /**
   * Tap targets, one per stall (see `world/interact.ts`).
   *
   * One action each, and it names this booth by id. `MiniGameHost` used to find
   * the booth itself, by sweeping every stall for one within its own `REACH`;
   * that second opinion about who a press was meant for is what GitHub issue
   * #122 removed. The keyboard and touch paths still meet in one place —
   * `Selection.commit` — before anything game-specific happens.
   *
   * The chip's label is the stall's own {@link StallDefinition.title}. With the
   * sign card gone (10 August 2026) the chip is the only text over the booth,
   * and for a ride the name says it — "Dodgems!", "Water Fight!" — so there is
   * no manufactured verb to keep in step (family, 11 August 2026).
   */
  interactZones(): InteractZone[] {
    return this.stalls.map((stall, index) => {
      const zone: Omit<InteractZone, 'actions'> = {
        id: `stall:${stall.definition.id}`,
        label: stall.definition.title,
        x: stall.x,
        y: terrainHeight(stall.x, stall.z),
        z: stall.z,
        pickRadius: STALL_PICK_RADIUS,
        ...(stall.definition.chipLift === undefined ? {} : { chipLift: stall.definition.chipLift }),
        standX: stall.standX,
        standZ: stall.standZ,
        // The whole booth lights up in rainbow when it is selected — see
        // GAME_DESIGN.md's HIGHLIGHT RULE and `world/highlight.ts`. `props` is
        // filled in step with `stalls` in the constructor above, one prop per
        // instance, in order.
        highlight: highlightObject(this.props[index]?.lit ?? stall.booth),
      };
      // **A booth with a door has no chip**: walking into the door is the only
      // way in (Jim, 17 Dec 2026: *"should be only the door to use this
      // ride"*). Its zone stays, with no actions — never selected, so no chip,
      // no E and no rainbow — so a tap on it, in the park or on the map, still
      // walks her up to its doormat, as the front door's does.
      if (this.props[index]?.doorBand) return zone;
      const { id } = stall.definition;
      const open = pressZone(
        zone,
        (by) => this.onEnter?.(id, by),
        stall.definition.glyph,
        stall.definition.chip ?? stall.definition.title,
        () => stall.definition.thing(this.live),
      );
      if (!this.forEveryone?.(id)) return open;
      // Every child's, each in her own half; while one child is in it the other is told whose turn it is.
      return {
        ...open,
        everyone: true,
        actions: (by) => {
          const inIt = this.playedBy?.(id) ?? null;
          return inIt && inIt !== (by ?? this.players?.first) ? takenChip(someoneIsHere(inIt)) : open.actions!(by);
        },
      };
    });
  }

  /** Swings the door of a booth that has one: 0 shut, 1 wide open. */
  openDoor(id: string, share: number): void {
    this.props[this.stalls.findIndex((stall) => stall.definition.id === id)]?.openDoor?.(share);
  }

  /** The keeper of a booth that talks to her. */
  talkerAt(id: string): Talker | null {
    return this.props[this.stalls.findIndex((stall) => stall.definition.id === id)]?.talker ?? null;
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /**
   * **The booths she can walk into** — only the Spooky House, a house with a
   * door (Jim, 17 Dec 2026: *"need to be able to enter it by waking into the
   * door"*). For the checks, and for {@link checkDoors}.
   */
  doorBands(): PortalBand[] {
    return this.stalls.flatMap((stall, index) => {
      const band = this.doorBandOf(stall, index);
      return band ? [band] : [];
    });
  }

  update({ elapsed, dt }: FrameContext): void {
    for (const prop of this.props) prop.update(elapsed, dt);
    // Every child may walk into a door: one turn with one player.
    const all = this.players?.all;
    if (!all) {
      if (this.player) this.checkDoors(this.player);
      return;
    }
    for (let i = 0; i < all.length; i += 1) this.checkDoors(all[i]!.player, all[i]);
  }

  /**
   * Walking into a booth's door opens it, exactly as its chip does
   * ({@link onEnter}): crossed, not landed in (`tapSpacing.ts`'s
   * `bandWalkedThrough`, against her previous position), like every building's
   * door. Walking past outside the band does nothing.
   */
  private checkDoors(player: Player, by?: Actor): void {
    if (player.riding) return;
    // Each child's own doors: the one that took her is hers to step clear of.
    const whose = by && by.index > 0 ? `${by.index}:` : '';
    this.stalls.forEach((stall, index) => {
      const band = this.doorBandOf(stall, index);
      if (!band) return;
      const id = stall.definition.id;
      const key = whose + id;
      if (!this.doorArmed.has(key)) {
        if (distanceToBand(band, player.position.x, player.position.z) > DOOR_STEP_AWAY) this.doorArmed.add(key);
        return;
      }
      if (!bandWalkedThrough(band, player)) return;
      this.doorArmed.delete(key);
      this.onEnter?.(id, by);
    });
  }

  /** Where the booth stands now (it may have stepped aside), so the door moves with it. */
  private doorBandOf(stall: StallInstance, index: number): PortalBand | null {
    const prop = this.props[index];
    if (!prop?.doorBand) return null;
    return prop.doorBand(stall.x, stall.z, stall.definition.facing, terrainHeight(stall.x, stall.z));
  }

  dispose(): void {
    for (const prop of this.props) prop.dispose();
  }
}

/**
 * **A booth as built**: what is drawn, and the solids made from it: a ride's
 * ticket booth or the ferris wheel's kiosk (`StallDefinition.prop`), or the
 * Spooky House, a whole house. All are solid as drawn.
 */
interface BoothProp {
  readonly root: Group;
  /** Where its keeper looks. */
  readonly keeperFace?: KeeperFace;
  /** Its keeper, for a talk with her (`world/ferrisWheel/boothTalk.ts`). */
  readonly talker?: Talker;
  /**
   * `elapsed` for idle animation that keeps breathing behind the pause screen
   * (a flag's flutter); `dt` for anything that should hold still when the
   * park's clock stops (`/view?timeOfDay=`, the pause menu): the spooky
   * house's ghosts.
   */
  update(elapsed: number, dt: number): void;
  dispose(): void;
  /** Makes this booth's solids from its drawn meshes (#891), owned by `'booth'`. */
  addSolids(physics: Physics): Solid[];
  /** Stands the booth itself, when it is not simply leant onto its own patch of the planet (`StallProp.stand`). */
  stand?(x: number, z: number, facing: number): void;
  /** A booth with a door she walks into: its band, where the booth stands. */
  /** What lights up when it may be used, where that is not the whole of {@link root}. */
  readonly lit?: Group;
  /** A booth with a door that opens (Keeb-Kerb's house): 0 shut, 1 wide open. */
  readonly openDoor?: (share: number) => void;
  readonly doorBand?: (x: number, z: number, facing: number, y: number) => PortalBand;
}

/**
 * How far clear of a booth's door she must step before it may take her in
 * again — {@link MiniGameStalls}'s `doorArmed`. A metre: from the door, about
 * as far as the doormat she would stand on to press.
 */
const DOOR_STEP_AWAY = 1;

function boothPropFor(definition: StallDefinition): BoothProp {
  if (definition.id === 'spookyHouse') {
    const model = SPOOKY_HOUSE_MODEL.loaded;
    if (!model) {
      throw new Error(
        `boothPropFor: ${SPOOKY_HOUSE_MODEL.name} has not loaded — main.ts's loadGame() fetches it with the game, ` +
          'and every headless builder provides it (scripts/lib/eagerInteriors.mts)',
      );
    }
    const house = model.createSpookyHouseExterior();
    return {
      root: house.root,
      update: (_elapsed, dt) => house.update(dt),
      dispose: () => house.dispose(),
      addSolids: (physics) =>
        physics.ownedBy('booth', () => house.solids.map((part) => physics.solid(part.meshes, part.shape, part.what))),
      doorBand: spookyHouseDoorBand,
    };
  }
  if (definition.id === 'keebHouse') {
    const model = KEEB_HOUSE_MODEL.loaded;
    if (!model) {
      throw new Error(`boothPropFor: ${KEEB_HOUSE_MODEL.name} has not loaded — main.ts's loadGame() fetches it, and scripts/lib/eagerInteriors.mts provides it in Node`);
    }
    const house = model.createKeebHouseExterior();
    return {
      root: house.root,
      lit: house.house,
      update: () => {},
      dispose: () => house.dispose(),
      addSolids: (physics) =>
        physics.ownedBy('booth', () => house.solids.map((part) => physics.solid(part.meshes, part.shape, part.what))),
      openDoor: (share) => house.openDoor(share),
    };
  }
  if (!definition.prop) throw new Error(`boothPropFor: '${definition.id}' has no booth of its own`);
  return definition.prop();
}
