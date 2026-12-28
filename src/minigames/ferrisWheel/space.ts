import {
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { Rng, TAU, clamp01 } from '../../core/mathUtils';
import { decal, disposeTree, toonMaterial } from '../../art/style/materials';
import { notToon } from '../../art/style/notToon';
import { SPACE_FROM, SPACE_TO } from './flight';
import { eased } from './wheelPace';

/**
 * The space show: stars, the Moon, planets, and the whole Earth below.
 *
 * This is the payoff of the whole ride and it is family canon — every item in
 * here was asked for by name, so nothing in this file is decoration that can be
 * dropped to save a draw call.
 *
 * **Everything is at a made-up distance.** Real astronomical scale gives you a
 * black rectangle with three dots in it. The Earth is three hundred metres
 * across and eight hundred metres down; the Moon is a five-metre ball sixty
 * metres away; the planets drift past close enough to look like the toys they
 * are. What matters is the picture through the window, and the picture wants
 * everything at once.
 *
 * **Stars are unlit and pre-aimed.** They are a single instanced quad each
 * turned to face the gondola once at build time, not billboarded per frame —
 * the camera in this ride barely turns, and 240 quads that never need a matrix
 * rewrite are 240 quads the phone never has to think about. Twinkling is done
 * in the instance colour instead, which is one buffer upload for the lot.
 */

/**
 * The Earth: radius, and how far below and in front of the gondola it hangs.
 *
 * Placed by the *angle it subtends*, not by anything physical. The camera looks
 * a few degrees below level with a 62° field of view, so the planet's centre
 * sits about 42° below the sight line and its limb about 20° below — which puts
 * the curve of the Earth across the bottom third of the window and leaves the
 * top two thirds for stars. Drop it any further and the whole planet falls out
 * of the bottom of the frame, which is exactly what the first attempt did.
 */
const EARTH_RADIUS = 300;
const EARTH_DROP = 535;
const EARTH_PUSH = 594;

/** The Moon and the planets shine a little of their own: the park's lights are far below. */
export const SKY_GLOW = 0.4;

/** The Moon's bearings, degrees: as she arrives, and as she leaves. */
const MOON_FROM = 0;
const MOON_TO = 200;

interface Planet {
  readonly root: Group;
  /** Where it drifts from and to, and how long it takes. */
  readonly from: Vector3;
  readonly to: Vector3;
  readonly spin: number;
  readonly offset: number;
  readonly period: number;
}

export interface SpaceShow {
  readonly root: Group;
  /**
   * How much of space is showing, 0..1.
   *
   * Below about 0.5 nothing here is visible at all: the stars come out as the
   * sky darkens, and the Earth arrives from behind the cloud band.
   */
  setDepth(depth: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * A point placed by *compass direction from the gondola*, not by eye.
 *
 * 0° is dead ahead (the direction the ride starts facing); the angle winds the
 * same way {@link SpaceFerrisWheel}'s free-look yaw does, so a beat authored at
 * 150° is a beat a child finds by turning about that far. Everything in the
 * space show that is not a directly overhead star used to sit within about 60°
 * of dead ahead — the redistribution below (27 July 2026) is what spreads the
 * Moon and the planets round the rest of the circle, so turning to look around
 * is rewarded wherever you turn.
 */
export function fromAngle(degrees: number, radius: number, y: number): Vector3 {
  const theta = (degrees * Math.PI) / 180;
  return new Vector3(-radius * Math.sin(theta), y, -radius * Math.cos(theta));
}

export function createSpaceShow(): SpaceShow {
  const root = new Group();
  root.name = 'ferris:space';
  root.visible = false;

  const rng = new Rng(0x5ce7a5);

  // --- stars? not any more --------------------------------------------------
  //
  // There used to be a shell of 320 instanced sparkles here. It went when the
  // ride moved into the park (3 August 2026): the park's own sky grows stars
  // from the real view direction now (`world/Sky.ts`), so a child in space saw
  // **two** star fields at once, which is exactly what Jim reported. The sky's
  // are the ones to keep — they cost no draw call, they go on forever in every
  // direction rather than stopping at a 620-metre shell, and they are the same
  // stars the park has at night, so the climb fades into them instead of
  // swapping to a second set.
  //
  // What is left in this file is everything the sky cannot do: the Moon you
  // fly past, the planets, and the whole Earth.

  // --- the Moon ---------------------------------------------------------------
  const moon = new Group();
  moon.name = 'moon';
  // Dead ahead as she comes into space, then slowly round behind her: one more
  // reason to turn all the way round (`update`).
  root.add(moon);

  const moonBall = decal(new Mesh(new SphereGeometry(9, 26, 20), toonMaterial(PALETTE.moon, { glow: SKY_GLOW })));
  moon.add(moonBall);

  // Craters: pale dishes laid on the surface, each pushed out past it so it
  // cannot half-sink and leave a jagged intersection (ART_DIRECTION §5).
  const craterMaterial = toonMaterial(PALETTE.stonePinkLight);
  for (let i = 0; i < 7; i += 1) {
    const crater = decal(new Mesh(new SphereGeometry(rng.range(1.1, 2.4), 14, 10), craterMaterial));
    const theta = rng.range(0, TAU);
    const phi = Math.acos(rng.range(-0.4, 0.9));
    crater.position.set(
      Math.sin(phi) * Math.cos(theta) * 8.6,
      Math.cos(phi) * 8.6,
      Math.sin(phi) * Math.sin(theta) * 8.6,
    );
    crater.scale.set(1, 0.35, 1);
    crater.lookAt(0, 0, 0);
    crater.rotateX(Math.PI / 2);
    moon.add(crater);
  }

  // --- the whole Earth --------------------------------------------------------
  const earth = new Group();
  earth.name = 'earth';
  earth.position.set(0, -EARTH_DROP, -EARTH_PUSH);
  earth.rotation.z = 0.22;
  root.add(earth);

  const ocean = decal(
    new Mesh(new SphereGeometry(EARTH_RADIUS, 48, 36), toonMaterial(PALETTE.waterDeep)),
  );
  earth.add(ocean);

  // Continents and clouds are blobs stuck on the ball, in the same way every
  // marking in this park is: a separate mesh that protrudes past the surface.
  const landMaterial = toonMaterial(PALETTE.grass);
  const cloudMaterial = toonMaterial(PALETTE.blossomWhite);
  for (let i = 0; i < 16; i += 1) {
    const land = i < 9;
    const blob = decal(
      new Mesh(
        new SphereGeometry(rng.range(38, 88), 20, 14),
        land ? landMaterial : cloudMaterial,
      ),
    );
    const theta = rng.range(0, TAU);
    const phi = Math.acos(rng.range(-1, 1));
    const shell = EARTH_RADIUS * (land ? 0.995 : 1.02);
    blob.position.set(
      Math.sin(phi) * Math.cos(theta) * shell,
      Math.cos(phi) * shell,
      Math.sin(phi) * Math.sin(theta) * shell,
    );
    blob.scale.set(1, rng.range(0.45, 0.8), rng.range(0.6, 1.1));
    blob.lookAt(0, 0, 0);
    blob.rotateX(Math.PI / 2);
    earth.add(blob);
  }

  // A soft rim of atmosphere. Unlit and drawn behind everything, so the planet
  // has a blue edge the way it does in every photograph a child has ever seen.
  const halo = decal(
    new Mesh(
      new SphereGeometry(EARTH_RADIUS * 1.045, 40, 28),
      notToon('light', new MeshBasicMaterial({
        color: PALETTE.skyDayBottom,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      })),
    ),
  );
  earth.add(halo);

  // --- planets ----------------------------------------------------------------
  const planets: Planet[] = [];
  const planetColours = [PALETTE.markerLilac, PALETTE.flowerYellow, PALETTE.markerMint];

  planetColours.forEach((colour, index) => {
    const planet = new Group();
    planet.name = `planet:${index}`;
    root.add(planet);

    const radius = [6.5, 4.4, 5.2][index] ?? 5;
    const ball = decal(new Mesh(new SphereGeometry(radius, 26, 20), toonMaterial(colour, { glow: SKY_GLOW })));
    ball.scale.set(1, 0.94, 1);
    planet.add(ball);

    // Each one gets a marking, so three balls are three planets.
    if (index === 0) {
      const ring = decal(
        new Mesh(
          new RingGeometry(radius * 1.4, radius * 2.1, 40),
          toonMaterial(PALETTE.markerPink, { transparent: true, opacity: 0.85, side: 2, glow: 0.5 }),
        ),
      );
      ring.rotation.set(Math.PI / 2 - 0.42, 0, 0.2);
      planet.add(ring);
    } else if (index === 1) {
      const stripeMaterial = toonMaterial(PALETTE.markerPink);
      for (const y of [-0.42, 0, 0.44]) {
        const stripe = decal(new Mesh(new SphereGeometry(radius * 1.005, 24, 6), stripeMaterial));
        stripe.scale.set(1, 0.13, 1);
        stripe.position.y = y * radius;
        planet.add(stripe);
      }
    } else {
      const spotMaterial = toonMaterial(PALETTE.markerSky);
      for (let i = 0; i < 5; i += 1) {
        const spot = decal(new Mesh(new SphereGeometry(radius * 0.3, 14, 10), spotMaterial));
        const theta = rng.range(0, TAU);
        const phi = Math.acos(rng.range(-0.7, 0.7));
        spot.position.set(
          Math.sin(phi) * Math.cos(theta) * radius,
          Math.cos(phi) * radius,
          Math.sin(phi) * Math.sin(theta) * radius,
        );
        spot.scale.set(1, 0.4, 1);
        spot.lookAt(0, 0, 0);
        spot.rotateX(Math.PI / 2);
        planet.add(spot);
      }
    }

    // Each planet sweeps a wide arc through a *different* third of the circle
    // (27 July 2026 redistribution) — bridging the gaps between the ride's
    // other beats, so there is always a planet drifting somewhere near
    // wherever a child has just turned to.
    // The first two come far enough round to be seen from straight ahead as well.
    const fromDeg = [140, 205, 325][index] ?? 0;
    const toDeg = [12, 365, 400][index] ?? 90;
    const fromR = [180, 190, 170][index] ?? 180;
    const toR = [110, 120, 100][index] ?? 110;
    const fromYAt = [14, 30, 9][index] ?? 15;
    const toYAt = [30, 10, 27][index] ?? 20;

    planets.push({
      root: planet,
      from: fromAngle(fromDeg, fromR, fromYAt),
      to: fromAngle(toDeg, toR, toYAt),
      spin: [0.16, -0.24, 0.12][index] ?? 0.1,
      offset: [0.1, 0.45, 0.72][index] ?? 0,
      period: [150, 190, 168][index] ?? 160,
    });
  });

  let depth = 0;

  return {
    root,

    setDepth(next: number): void {
      depth = clamp01(next);
      root.visible = depth > 0.001;
      halo.material.opacity = 0.3 * depth;
    },

    update(_dt: number, elapsed: number): void {
      if (!root.visible) return;

      const gone = eased((elapsed - SPACE_FROM) / (SPACE_TO - SPACE_FROM));
      const theta = ((MOON_FROM + (MOON_TO - MOON_FROM) * gone) * Math.PI) / 180;
      moon.position.set(-106.5 * Math.sin(theta), 10 + 16 * gone, -106.5 * Math.cos(theta));
      moon.rotation.y = elapsed * 0.02;
      earth.rotation.y = elapsed * 0.012;

      for (const planet of planets) {
        // A long slow slide across the window, looping. Never a straight line
        // through the middle: they pass by, they do not fly at you.
        const t = ((elapsed / planet.period) + planet.offset) % 1;
        const eased = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
        planet.root.position.lerpVectors(planet.from, planet.to, eased);
        planet.root.position.y += Math.sin(t * Math.PI * 4) * 4;
        planet.root.rotation.y = elapsed * planet.spin;
        planet.root.rotation.z = Math.sin(elapsed * 0.1 + planet.offset) * 0.15;
      }
    },

    dispose(): void {
      disposeTree(root);
    },
  };
}

