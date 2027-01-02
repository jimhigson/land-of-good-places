import { Group, Mesh, Vector3, type Material, type MeshToonMaterial, type Object3D } from 'three';
import { angleDelta, clamp, clamp01 } from '../../core/mathUtils';
import { GLOW, cloneMaterial, disposeTree, isShared, showMap, solid, toonMaterial } from '../../art/style/materials';
import type { AssetHandle, CreatureHandle } from '../../art/style/asset';
import { visibleTop } from '../../art/style/measure';
import { createFaceLife, type FaceLife } from '../../art/style/faceLife';
import { dressAsChosen, type measurePetFit } from '../../art/models/petClothes';
import { gameStore } from '../../state';
import type { CharacterStore } from '../../state/store';
import type { PetOutfit } from '../../state/types';
import { shopItem } from '../../world/building/shops/catalogue';
import { CAR_COUNT, CAR_PIVOT_Y, GONDOLA_EYE, SHARED_PET_FROM, carKindAt, type CarKind } from './carPlan';
import { sitOnBench } from './bench';
import type { Sparks } from '../../art/effects/flyingSparks';
import { createCarSwing } from './carSwing';
import { flightHeight, herManner, flying, manner, wheelTurn, type Manner } from './flight';
import { HER_SIDES, buildCar } from './spaceCars';
import { WHEEL_RADIUS, createSpaceWheel } from './spaceWheel';

/**
 * The car she rides in, and the wheel it hangs on until it lets go.
 *
 * **It is the car she got into**: the park's own wheel (`spaceWheel.ts`) is
 * drawn here in its place, on its own legs, with her car on it, and every car
 * swings by `carSwing.ts`. At the top hers leaves it (`flight.ts`) and goes up
 * alone; the wheel stands in the park until she is back.
 *
 * Her own car is drawn as it looks from her seat, all window (`HER_WINDOW`),
 * and whole when it is seen from outside.
 *
 * The camera lives inside this, parented to {@link Gondola.seat}, so when the
 * car swings the horizon swings with it. That is most of what makes it a ride.
 *
 * **Your companion rides with you.** Jim, 19 Oct 2026: *"all the pets except
 * one jump into her backpack on getting on any ride, then one rides on the seat
 * alongside the player"*. The one is the front of her line
 * (`Parade.frontOfLine`), handed in as this is built, and it sits on the
 * bench beside her; the rest ride in her backpack (`CompanionRide`'s `'drawn
 * by the ride'`: this car is painted over the finished frame, so it draws its
 * passenger itself). Nothing is written back.
 *
 * The seat heights and the eye are `carPlan.ts`'s, held by
 * `check:gondola-sightline`.
 */
export { GONDOLA_EYE } from './carPlan';

/** How far a passenger's own head sits above its seat, near enough for aiming. */
const PASSENGER_EYE_Y = 1.1;

/** Everybody bouncing for joy gives the car a little push, radians a second. */
const BOUNCE_ROCK = 0.05;
/** And so does getting in. */
const GETTING_IN_ROCK = 0.09;
/** How much sooner a swing dies while the car flies itself. */
const FLYING_STEADY = 5;

/** How much of its own colour the car's lamp gives back to who sits in it, in the dark. */
const LAMPLIGHT = 0.5;

/** How far a passenger looks up or down, radians. */
const WATCH_PITCH_LIMIT = 0.5;

/** How far it turns on the bench; past that, its head goes on round. Radians. */
const BODY_TURN = 0.45;
const HEAD_TURN = 0.75;
/** Where a balloon's string is tied, over the floor: the lower, the longer it is, to keep it under the roof. */
export function balloonTiedAt(root: Object3D): number {
  return clamp(2.2 - visibleTop(root), 0.02, 0.4);
}

/** How quickly a passenger comes round onto whatever it is looking at. */
const TURN_EASE = 2.6;

interface Passenger {
  readonly handle: AssetHandle;
  readonly creature: CreatureHandle | null;
  readonly baseY: number;
  readonly phase: number;
  readonly face: FaceLife;
}

export interface Gondola {
  /** Stand it in the wheel's hub (`FerrisWheelProp.poseAtHub`). */
  readonly root: Group;
  /** Her car and all in it: level, wherever it is. Its floor is at its origin. */
  readonly carriage: Group;
  /** The car itself, swinging; its floor is at its origin. */
  readonly car: Group;
  /** Drawn whole, as it is on the wheel, for a camera outside it; or all window, for her in it. */
  setSeenFromOutside(outside: boolean): void;
  /** Parent the camera to this. It swings with the car. */
  readonly seat: Group;
  /** How many of the player's cute things came along. */
  readonly passengerCount: number;
  /** Everyone in the car looks delighted and turns to look at you. */
  rejoice(): void;
  /**
   * Turn the passengers to watch something out of the window.
   *
   * `point` is in **car space** — the same coordinates `space.ts`'s `fromAngle`
   * lays the show out in. `null` puts their noses back to the glass.
   *
   * A wave still wins: being looked *at* by your own pet is the point of
   * bringing it, and a passing planet does not get to interrupt that.
   */
  watch(point: Vector3 | null): void;
  /** Warm lamp inside, off in daylight and on once you are in the dark. */
  setLampGlow(glow: number): void;
  /** The wheel is neither drawn nor turned while there is no park to see it in. */
  setWheelVisible(visible: boolean): void;
  /** Which side of her car it is seen from, from outside: the other cars keep out of the way of that. */
  watchFrom(side: number): void;
  /** `clock` is the ride's own, which stops for the end card; the cars go on swinging. */
  update(dt: number, clock: number): void;
  dispose(): void;
}

export interface GondolaOptions {
  readonly companionUid?: string | null;
  /** Whose things her companion is one of: the riding child's own. Player one's where none is given. */
  readonly store?: CharacterStore;
  /** A second child in the same car (two players who chose the same kind), and her own companion from her own things. */
  readonly second?: { readonly companionUid: string | null; readonly store: CharacterStore };
  /** Which of the wheel's cars is hers. */
  readonly car: number;
  /** From the middle of the planet to the hub. */
  readonly hubFromPlanetCentre: number;
  /** How far above the top of the wheel she goes, metres. */
  readonly climb: number;
  /** She asked her device for less motion. */
  readonly calm: boolean;
  /** The fire the other cars fly on (`boosterFire.ts`, which comes with the ride's own chunk). Absent, or `calm`: they stay on the wheel. */
  readonly fireOf?: (kind: CarKind, share: number) => Sparks;
}

export function createGondola(options: GondolaOptions): Gondola {
  const { companionUid = null, car: hers, hubFromPlanetCentre, climb, calm, second } = options;
  const kind = carKindAt(hers);
  const root = new Group();
  root.name = 'ferris:gondola';

  // --- the wheel, with her car's place empty ---------------------------------------
  const wheel = createSpaceWheel({ seenFrom: 'a car', hers, hubFromPlanetCentre, ...(options.fireOf && !calm ? { flight: { climb, fireOf: options.fireOf } } : {}) });
  root.add(wheel.root);
  const herAngle = (hers / CAR_COUNT) * Math.PI * 2;
  /** The ride's clock runs into `RIDE_END` and stops, where the wheel stands still. */
  const wheelAngle = (time: number): number => wheelTurn(time) - herAngle;

  // --- her car ------------------------------------------------------------------------
  const carriage = new Group();
  carriage.name = 'carriage';
  root.add(carriage);
  /** Swings about the bar her car hangs from, exactly as the drawn cars do. */
  const pivot = new Group();
  pivot.name = 'car';
  carriage.add(pivot);
  const car = new Group();
  car.position.y = -CAR_PIVOT_Y;
  pivot.add(car);
  const swing = createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre, cars: [hers] });
  const paint = toonMaterial(0xffffff, { vertexColors: true, side: 2, glow: 0 });
  const pane = toonMaterial(0xffffff, { vertexColors: true, transparent: true, side: 2 });
  pane.forceSinglePass = true;
  const light = toonMaterial(0xffffff, { vertexColors: true, glow: GLOW });
  const shapes = buildCar(kind, HER_SIDES, 'her seat');
  const shell = new Mesh(shapes.body, paint);
  shell.name = 'her-car';
  const glass = new Mesh(shapes.glass, pane);
  glass.name = 'her-car-glass';
  glass.renderOrder = 1;
  const lamps = new Mesh(shapes.lamps, light);
  lamps.name = 'her-car-lamps';
  car.add(shell, glass, lamps);
  // And as it looks from outside, for while she watches it fly (`outsideView.ts`).
  const hull = new Group();
  hull.name = 'her-car-from-outside';
  hull.visible = false;
  const whole = buildCar(kind, HER_SIDES);
  const wholeGlass = new Mesh(whole.glass, pane);
  wholeGlass.renderOrder = 1;
  hull.add(solid(new Mesh(whole.body, paint)), wholeGlass, new Mesh(whole.lamps, light));
  car.add(hull);
  const moving: Manner = { bob: 0, nod: 0, roll: 0 };

  const seat = new Group();
  seat.name = 'seat';
  car.add(seat);

  /** What her pet is painted with, so that it can be lit in the dark with no lamp to pay for. */
  const lit: OwnPaint[] = [];

  const passengers: Passenger[] = [];
  /** Sits one child's companion on the bench: beside her, or with two children aboard on her own outer side (`side`). */
  const seatCompanion = (uid: string | null, store: CharacterStore, side: number | null): void => {
    const companion = store.get().inventory.find((item) => item.uid === uid && item.following);
    const entry = companion ? shopItem(companion.id) : null;
    // Always here: whoever rides beside her was walking in her line.
    const model = entry?.model();
    if (!companion || !entry || !model) return;
    const handle = dressed(companion.id, companion.outfit, model);
    const creature = asCreature(handle);
    // A balloon is **tied** to the bench rather than sat on it: its origin is the
    // bottom of its string, which is let down behind the seat's front edge, and
    // the animal floats beside her under the roof.
    const at = side === null ? sitOnBench(handle.root, creature?.limbs ?? null) : sitOnBench(handle.root, creature?.limbs ?? null, SHARED_PET_FROM, side);
    if (entry.kind === 'balloon') at.y = balloonTiedAt(handle.root);
    handle.root.position.copy(at);
    handle.root.rotation.y = Math.PI;
    car.add(handle.root);
    lit.push(...ownPaint(handle.root));
    passengers.push({ handle, creature, baseY: at.y, phase: passengers.length * 1.7, face: createFaceLife((expression) => creature?.setExpression(expression)) });
  };
  seatCompanion(companionUid, options.store ?? gameStore, second ? -1 : null);
  if (second) seatCompanion(second.companionUid, second.store, 1);

  /** Where a passenger looks when it looks at *you*: the player's own eye. */
  const playerLookPoint = new Vector3(GONDOLA_EYE.x, GONDOLA_EYE.y, GONDOLA_EYE.z);
  /** What the passengers are watching, in car space. See `watch`. */
  const watchPoint = new Vector3();
  let watching = false;

  /**
   * Turns a seated figure to look at something, or lets it idle.
   *
   * Its body turns a little on the bench, as far as she beside it and the back
   * behind it let it, and its head goes on from there.
   *
   * `origin` and `target` are both in car space; `baseYaw` is the way the seat
   * faces, which everything else is measured out from.
   */
  const turnToward = (
    figure: Object3D,
    head: Object3D | null,
    baseYaw: number,
    origin: Vector3,
    target: Vector3 | null,
    phase: number,
    dt: number,
    elapsed: number,
  ): void => {
    let yaw = Math.sin(elapsed * 0.5 + phase) * 0.16;
    let pitch = -0.12 + Math.sin(elapsed * 1.1 + phase) * 0.05;

    if (target) {
      const dx = target.x - origin.x;
      const dz = target.z - origin.z;
      const dy = target.y - (origin.y + PASSENGER_EYE_Y);
      // The short way round.
      yaw = angleDelta(baseYaw, Math.atan2(dx, dz));
      pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -WATCH_PITCH_LIMIT, WATCH_PITCH_LIMIT);
    }

    // Eased, never snapped — the difference between noticing something and
    // snapping to it.
    const ease = Math.min(1, dt * TURN_EASE);
    const turned = clamp(yaw, -BODY_TURN, BODY_TURN);
    figure.rotation.y += (baseYaw + turned - figure.rotation.y) * ease;
    if (head) {
      head.rotation.x += (pitch - head.rotation.x) * ease;
      head.rotation.y += (clamp(yaw - turned, -HEAD_TURN, HEAD_TURN) - head.rotation.y) * ease;
    }
  };

  let joy = 0;
  let lampGlow = 0;
  /** How far the wheel's own lights are up: with the park's. */
  let parkLit = gameStore.get().world.lightsOn ? 1 : 0;
  /** Runs on when the ride's clock stops for the end card, so that the car settles. */
  let time = 0;
  let clock = 0;
  wheel.update(0, wheelAngle, parkLit, 0);
  swing.advanceTo(0, wheelAngle);
  swing.nudge(hers, GETTING_IN_ROCK);

  return {
    root,
    carriage,
    car,
    seat,
    passengerCount: passengers.length,

    watch(point: Vector3 | null): void {
      watching = point !== null;
      if (point) watchPoint.copy(point);
    },

    rejoice(): void {
      // The face itself is left to `blink`, which shows 'happy' as its resting
      // expression for as long as `joy` lasts. Setting it here as well would be
      // two things writing one texture.
      joy = 1.6;
      swing.nudge(hers, BOUNCE_ROCK);
    },

    setSeenFromOutside(outside: boolean): void {
      hull.visible = outside;
      for (const mesh of [shell, glass, lamps]) mesh.visible = !outside;
    },

    watchFrom(side: number): void {
      wheel.side = side;
    },

    setWheelVisible(visible: boolean): void {
      wheel.setVisible(visible);
    },

    setLampGlow(glow: number): void {
      lampGlow = clamp01(glow);
    },

    update(dt: number, elapsed: number): void {
      // One clock with the ride's: the wheel and her car can never be out of step.
      time = elapsed === clock ? time + dt : elapsed;
      clock = elapsed;
      const away = flying(elapsed);
      if (wheel.root.visible) {
        parkLit += ((gameStore.get().world.lightsOn ? 1 : 0) - parkLit) * clamp01(dt * 1.6);
        wheel.update(time, wheelAngle, parkLit, elapsed);
      }
      // Off the wheel it holds itself steady, so that it is still before it hooks on.
      swing.steadied = away ? FLYING_STEADY : 1;
      swing.advanceTo(time, wheelAngle);
      manner(kind, elapsed, calm ? 0 : herManner(elapsed), moving);

      const a = wheelTurn(elapsed);
      carriage.position.set(0, -Math.cos(a) * WHEEL_RADIUS - CAR_PIVOT_Y + flightHeight(elapsed) * climb, Math.sin(a) * WHEEL_RADIUS);
      pivot.position.y = CAR_PIVOT_Y + moving.bob;
      pivot.rotation.set(moving.nod - swing.tilt[hers]!, 0, moving.roll);
      paint.emissive.setScalar(0.12 + 0.18 * lampGlow);

      if (joy > 0) joy = Math.max(0, joy - dt);
      for (const passenger of passengers) {
        const bob = Math.sin(elapsed * 1.6 + passenger.phase) * 0.012;
        passenger.handle.root.position.y = passenger.baseY + bob + (joy > 0 ? Math.abs(Math.sin(elapsed * 7)) * 0.05 : 0);
        passenger.handle.update?.(dt, elapsed);

        // What it is looking at, in car space: *you* if somebody waved, and
        // nothing interrupts that; else what is out of the window; else the
        // glass, with a slow idle drift.
        const target = joy > 0 ? playerLookPoint : watching ? watchPoint : null;
        turnToward(passenger.handle.root, passenger.creature?.head ?? null, Math.PI, passenger.handle.root.position, target, passenger.phase, dt, elapsed);
        passenger.face.update(dt, joy > 0 ? 'happy' : 'neutral');
      }
      for (const { was, mine } of lit) {
        mine.emissive.setScalar(LAMPLIGHT * lampGlow);
        // Its face is changed on its own paint.
        showMap(mine, was.map);
      }
    },

    dispose(): void {
      for (const passenger of passengers) passenger.handle.dispose?.();
      wheel.dispose();
      disposeTree(root);
    },
  };
}

interface OwnPaint {
  readonly was: MeshToonMaterial;
  readonly mine: MeshToonMaterial;
}

/** Gives what is drawn of `root` paint of its own, and answers it: the park's pets keep theirs as it was. */
function ownPaint(root: Object3D): OwnPaint[] {
  const own = new Map<Material, OwnPaint>();
  root.traverse((node) => {
    if (!(node instanceof Mesh) || Array.isArray(node.material) || !(node.material as MeshToonMaterial).isMeshToonMaterial) return;
    const was = node.material as MeshToonMaterial;
    let paint = own.get(was);
    if (!paint) {
      paint = { was, mine: cloneMaterial(was) };
      // It takes over the pictures too, so that they go when it goes: nothing wears `was` any more.
      if (!isShared(was)) paint.mine.userData = { ...was.userData };
      paint.mine.defines = { ...was.defines, TOON_GLOW: '' };
      own.set(was, paint);
    }
    node.material = paint.mine;
  });
  return [...own.values()];
}

/**
 * Is this asset a creature — something with a head, limbs and a face?
 *
 * Duck-typed rather than declared, exactly as the parade does it: a new cute
 * thing then rides the wheel correctly on the day it is written, without anybody
 * remembering to add it to a list.
 */
function asCreature(handle: AssetHandle): CreatureHandle | null {
  const candidate = handle as Partial<CreatureHandle>;
  return typeof candidate.setWalkPhase === 'function' && candidate.head ? (handle as CreatureHandle) : null;
}

/**
 * A passenger in what it chose at the pets' wardrobe, exactly as it walks
 * behind her — dressed on the model as built, before it is seated. The
 * gondola's own sweep (`disposeTree` on its root) takes the clothes with it.
 */
function dressed<T extends Parameters<typeof measurePetFit>[1]>(id: string, chosen: PetOutfit | undefined, handle: T): T {
  dressAsChosen(id, handle, chosen);
  return handle;
}
