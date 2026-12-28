import { Group, Mesh, PointLight, Vector3, type Object3D } from 'three';
import { PALETTE } from '../../core/palette';
import { angleDelta, clamp, clamp01 } from '../../core/mathUtils';
import { GLOW, disposeTree, solid, toonMaterial } from '../../art/style/materials';
import type { AssetHandle, CreatureHandle } from '../../art/style/asset';
import { createFaceLife, type FaceLife } from '../../art/style/faceLife';
import { measurePetFit, outfitToDraw, wearOutfit } from '../../art/models/petClothes';
import { gameStore } from '../../state';
import type { PetOutfit } from '../../state/types';
import { shopItem } from '../../world/building/shops/catalogue';
import { CAR_COUNT, CAR_PIVOT_Y, GONDOLA_EYE, PET_CHAIR_SEAT_Y, PET_CHAIR_X, PET_CHAIR_Z, carKindAt } from './carPlan';
import { createCarSwing } from './carSwing';
import { armsOpen, flightHeight, flying, manner, wheelTurn, type Manner } from './flight';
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
 * (`Parade.frontOfLine`), handed in as this is built, and it sits in the low
 * chair beside her; the rest ride in her backpack (`CompanionRide`'s `'drawn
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

/**
 * How a passenger turns to look at something.
 *
 * **The whole toy turns, not its neck.** Jim's call, and it is the right one:
 * these are squashed-sphere toys, the face comes round with the body, and a
 * separate head yaw was a second formula tracking the first for nothing
 * visible. It went through two wrong shapes first — a neck clamped so tight
 * that anything over a shoulder barely moved anybody, then a neck-plus-body
 * split with three constants and two ease rates to keep in step. One rotation,
 * one number.
 *
 * There is no clamp either. `angleDelta` already turns whichever way is
 * nearer, so a passenger takes the short way round to anything at all — and
 * there is no direction it should refuse, since half this show deliberately
 * happens behind you and the car is glass on every side.
 *
 * **Pitch stays on the head**, and only pitch. A seated toy tipped backwards
 * to look up at the Moon reads as one that has fallen over; a head that looks
 * up reads as one that is looking up. That is a genuinely different axis
 * rather than a duplicate of this one.
 */
const WATCH_PITCH_LIMIT = 0.5;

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
  /** The car's lamp lights what is in it and nothing of the park: it stays on the car's own layer. */
  readonly lamp: PointLight;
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
  /** `clock` is the ride's own, which stops for the end card; the cars go on swinging. */
  update(dt: number, clock: number): void;
  dispose(): void;
}

export interface GondolaOptions {
  readonly companionUid?: string | null;
  /** Which of the wheel's cars is hers. */
  readonly car: number;
  /** From the middle of the planet to the hub. */
  readonly hubFromPlanetCentre: number;
  /** How far above the top of the wheel she goes, metres. */
  readonly climb: number;
  /** She asked her device for less motion. */
  readonly calm: boolean;
}

export function createGondola(options: GondolaOptions): Gondola {
  const { companionUid = null, car: hers, hubFromPlanetCentre, climb, calm } = options;
  const kind = carKindAt(hers);
  const root = new Group();
  root.name = 'ferris:gondola';

  // --- the wheel, with her car's place empty ---------------------------------------
  const wheel = createSpaceWheel({ seenFrom: 'a car', hers, hubFromPlanetCentre });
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

  const lamp = new PointLight(PALETTE.fairyWarm, 0, 7, 2);
  lamp.position.set(0, 2.6, 0.2);
  car.add(lamp);

  const passengers: Passenger[] = [];
  const companion = gameStore.get().inventory.find((item) => item.uid === companionUid && item.following);
  const entry = companion ? shopItem(companion.id) : null;
  if (companion && entry) {
    const handle = dressed(companion.id, companion.outfit, entry.model());
    const creature = asCreature(handle);
    // A balloon is **tied** to its chair rather than sat in it. Its origin is
    // the bottom of the string, so the string starts at the chair's feet and the
    // animal floats over the seat, which is what you do with a balloon and what
    // keeps the one passenger taller than a pet under her eye.
    const baseY = entry.kind === 'balloon' ? 0 : PET_CHAIR_SEAT_Y;
    handle.root.position.set(PET_CHAIR_X, baseY, PET_CHAIR_Z);
    handle.root.rotation.y = Math.PI;
    car.add(handle.root);
    // Sat down: legs forward, arms resting. A toy standing to attention on a
    // chair looks like it was dropped there.
    const limbs = creature?.limbs;
    if (limbs) {
      limbs.leftLeg.rotation.x = -1.25;
      limbs.rightLeg.rotation.x = -1.15;
      limbs.leftArm.rotation.x = 0.25;
      limbs.rightArm.rotation.x = 0.25;
    }
    passengers.push({ handle, creature, baseY, phase: 0, face: createFaceLife((expression) => creature?.setExpression(expression)) });
  }

  /** Where a passenger looks when it looks at *you*: the player's own eye. */
  const playerLookPoint = new Vector3(GONDOLA_EYE.x, GONDOLA_EYE.y, GONDOLA_EYE.z);
  /** What the passengers are watching, in car space. See `watch`. */
  const watchPoint = new Vector3();
  let watching = false;

  /**
   * Turns a seated figure to look at something, or lets it idle.
   *
   * **The whole toy turns, not its neck** — the face comes round with the body,
   * so a separate head yaw would be a second formula tracking the first. Pitch
   * stays on the head, and only pitch: a seated toy tipped backwards to look up
   * at the Moon reads as one that has fallen over, whereas a head that looks up
   * reads as one that is looking up.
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
      // `angleDelta` takes the short way, so a passenger turns whichever way is
      // nearer and there is nothing it will refuse to turn to.
      yaw = angleDelta(baseYaw, Math.atan2(dx, dz));
      pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -WATCH_PITCH_LIMIT, WATCH_PITCH_LIMIT);
    }

    // Eased, never snapped — the difference between noticing something and
    // snapping to it.
    const ease = Math.min(1, dt * TURN_EASE);
    figure.rotation.y += (baseYaw + yaw - figure.rotation.y) * ease;
    if (head) {
      head.rotation.x += (pitch - head.rotation.x) * ease;
      // Anything an older neck-turn left behind, unwound.
      head.rotation.y += (0 - head.rotation.y) * ease;
    }
  };

  let joy = 0;
  let lampGlow = 0;
  /** How far the wheel's own lights are up: with the park's. */
  let lit = gameStore.get().world.lightsOn ? 1 : 0;
  /** Runs on when the ride's clock stops for the end card, so that the car settles. */
  let time = 0;
  let clock = 0;
  wheel.update(0, wheelAngle, lit);
  swing.advanceTo(0, wheelAngle);
  swing.nudge(hers, GETTING_IN_ROCK);

  return {
    root,
    carriage,
    car,
    lamp,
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

    setWheelVisible(visible: boolean): void {
      wheel.root.visible = visible;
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
        lit += ((gameStore.get().world.lightsOn ? 1 : 0) - lit) * clamp01(dt * 1.6);
        wheel.update(time, wheelAngle, lit);
        wheel.openArms(armsOpen(elapsed));
      }
      // Off the wheel it holds itself steady, so that it is still before it hooks on.
      swing.steadied = away ? FLYING_STEADY : 1;
      swing.advanceTo(time, wheelAngle);
      manner(kind, elapsed, calm, moving);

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
      lamp.intensity = lampGlow * 3.2;
    },

    dispose(): void {
      for (const passenger of passengers) passenger.handle.dispose?.();
      wheel.dispose();
      disposeTree(root);
    },
  };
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
  const outfit = outfitToDraw(chosen);
  if (!outfit) return handle;
  const fit = measurePetFit(id, handle);
  if (fit) wearOutfit(fit, outfit);
  return handle;
}
