import { Color, Group, Matrix4, Mesh, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3, type Texture } from 'three';
import { PALETTE } from '../../core/palette';
import { clamp01 } from '../../core/mathUtils';
import { decal, disposeTree, toonMaterial } from '../../art/style/materials';
import { notToon } from '../../art/style/notToon';
import { SPACE_FROM, SPACE_TO } from './flight';
import { eased } from './wheelPace';
import { RING, paintBands, paintClouds, paintCraters, paintEarth, paintRing } from './planetPaint';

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

/** The Earth has less, for its night side to be night. */
const EARTH_GLOW = 0.3;
/** The middle of what she sees of it as she arrives, radians north and east: over Africa. */
const EARTH_NORTH = 0.3;
const EARTH_EAST = 0.6;
/** How far out its air is seen, as a share of its radius. */
const AIR = 1.05;

/** The Moon's bearings, degrees: as she arrives, and as she leaves. */
const MOON_FROM = 0;
const MOON_TO = 200;

interface Planet {
  readonly root: Group;
  readonly globe: Mesh;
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
  /** `sunwards`: which way the light comes from, in the world: a ring's shadow falls away from it. */
  update(dt: number, elapsed: number, sunwards: Readonly<Vector3>): void;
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

  const ball = (radius: number, map: Texture, glow: number): Mesh => decal(new Mesh(new SphereGeometry(radius, 40, 26), toonMaterial(0xffffff, { map, glow })));
  moon.add(ball(9, paintCraters(0x3009, PALETTE.moon, 0xd9d2e6, 0xb9b0cc, 0xffffff, 26), SKY_GLOW));

  // --- the whole Earth --------------------------------------------------------
  const earth = new Group();
  earth.name = 'earth';
  earth.position.set(0, -EARTH_DROP, -EARTH_PUSH);
  // North is away from her, up the window, and the middle of it a little north
  // of the equator: `X` is towards her there, on the globe's own noon line.
  const towards = new Vector3(0, EARTH_DROP, EARTH_PUSH).normalize();
  const away = new Vector3(0, towards.z, -towards.y);
  const [cos, sin] = [Math.cos(EARTH_NORTH), Math.sin(EARTH_NORTH)];
  const north = away.clone().multiplyScalar(cos).addScaledVector(towards, sin);
  const noon = towards.clone().multiplyScalar(cos).addScaledVector(away, -sin);
  earth.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(noon, north, new Vector3().crossVectors(noon, north)));
  root.add(earth);

  const globe = decal(new Mesh(new SphereGeometry(EARTH_RADIUS, 72, 48), toonMaterial(0xffffff, { map: paintEarth(), glow: EARTH_GLOW })));
  earth.add(globe);
  const clouds = decal(new Mesh(new SphereGeometry(EARTH_RADIUS * 1.012, 48, 32), toonMaterial(0xffffff, { map: paintClouds(), transparent: true, glow: EARTH_GLOW })));
  clouds.renderOrder = -2;
  earth.add(clouds);

  // The thin blue rim of air: light with no surface, brightest where the globe ends.
  const uThere = { value: 0 };
  const air = decal(
    new Mesh(
      new SphereGeometry(EARTH_RADIUS * AIR, 72, 48),
      notToon('light', new ShaderMaterial({
        uniforms: { uThere, uColour: { value: new Color(PALETTE.waterTop) } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vNormal;
          varying vec3 vAt;
          void main() {
            vec4 at = modelViewMatrix * vec4(position, 1.0);
            vAt = at.xyz;
            vNormal = normalMatrix * normal;
            gl_Position = projectionMatrix * at;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uThere;
          uniform vec3 uColour;
          varying vec3 vNormal;
          varying vec3 vAt;
          void main() {
            float facing = max(0.0, dot(normalize(vNormal), normalize(-vAt)));
            // Out from the globe's edge to nothing, and a little way in over it.
            float air = facing < EDGE ? pow(facing / EDGE, 2.0) : 1.0 - smoothstep(EDGE, 0.62, facing);
            gl_FragColor = vec4(uColour, air * 0.75 * uThere);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        defines: { EDGE: Math.sqrt(1 - 1 / AIR ** 2).toFixed(4) },
      })),
    ),
  );
  air.renderOrder = -1;
  earth.add(air);

  // --- planets ----------------------------------------------------------------
  const planets: Planet[] = [];
  // One with rings and a storm, one in curling stripes, one all craters.
  const skins = [
    () => paintBands(0x5a7, [[0, 0x9f86e0], [0.13, 0xc9a9ff], [0.25, 0xe6d6ff], [0.33, 0xb492f2], [0.45, 0xf3d3f0], [0.53, 0xc9a9ff], [0.66, 0x9f86e0], [0.74, 0xd8c0ff], [0.87, 0x8a72cf]], [[0.2, 0.62, 0.16], [0.7, 0.36, 0.1]], PALETTE.markerPink, 0.05),
    () => paintBands(0x91b, [[0, 0xf2a65a], [0.12, 0xffdf7a], [0.24, 0xff9d8a], [0.32, 0xffe9ae], [0.43, 0xf7b25e], [0.5, 0xffdf7a], [0.6, 0xf58b6c], [0.68, 0xffe9ae], [0.79, 0xf7b25e], [0.9, 0xe08a4a]], [[0.35, 0.56, 0.22]], 0xe8604c, 0.09),
    () => paintCraters(0x77c, PALETTE.markerMint, 0x4fb9ad, 0x3d8f9c, 0xc9fbe6, 22),
  ] as const;
  const rings: Mesh[] = [];

  skins.forEach((skin, index) => {
    const planet = new Group();
    planet.name = `planet:${index}`;
    root.add(planet);

    const radius = [7.5, 6, 6][index] ?? 6;
    const globe = ball(radius, skin(), SKY_GLOW);
    globe.name = 'ball';
    // It leans, and turns about its own poles.
    planet.rotation.set([0.36, 0.1, 0.2][index] ?? 0, 0, [0.3, -0.35, 0.15][index] ?? 0);
    planet.add(globe);
    if (index === 0) {
      const ring = decal(
        new Mesh(
          new RingGeometry(radius * RING.from, radius * RING.to, 72),
          toonMaterial(0xffffff, { map: paintRing([PALETTE.markerPink, PALETTE.stonePinkLight, PALETTE.markerLemon]), transparent: true, side: 2, glow: 0.7 }),
        ),
      );
      ring.rotation.x = -Math.PI / 2; // flat-ok: round a planet in the sky
      planet.add(ring);
      rings.push(ring);
    }

    // Each planet sweeps a wide arc through a *different* third of the circle
    // (27 July 2026 redistribution) — bridging the gaps between the ride's
    // other beats, so there is always a planet drifting somewhere near
    // wherever a child has just turned to.
    // The second comes far enough round to be seen from straight ahead as well; the
    // first stops short of the alien, which is before her while it is nearest.
    const fromDeg = [140, 205, 325][index] ?? 0;
    const toDeg = [44, 365, 400][index] ?? 90;
    const fromR = [180, 190, 170][index] ?? 180;
    const toR = [110, 120, 100][index] ?? 110;
    const fromYAt = [14, 30, 9][index] ?? 15;
    const toYAt = [30, 10, 27][index] ?? 20;

    planets.push({
      root: planet,
      globe,
      from: fromAngle(fromDeg, fromR, fromYAt),
      to: fromAngle(toDeg, toR, toYAt),
      spin: [0.16, -0.24, 0.12][index] ?? 0.1,
      offset: [0.1, 0.45, 0.72][index] ?? 0,
      period: [150, 190, 168][index] ?? 160,
    });
  });

  let depth = 0;
  const turn = new Quaternion();
  const light = new Vector3();

  return {
    root,

    setDepth(next: number): void {
      depth = clamp01(next);
      root.visible = depth > 0.001;
      uThere.value = depth;
    },

    update(_dt: number, elapsed: number, sunwards: Readonly<Vector3>): void {
      if (!root.visible) return;

      const gone = eased((elapsed - SPACE_FROM) / (SPACE_TO - SPACE_FROM));
      const theta = ((MOON_FROM + (MOON_TO - MOON_FROM) * gone) * Math.PI) / 180;
      moon.position.set(-106.5 * Math.sin(theta), 10 + 16 * gone, -106.5 * Math.cos(theta));
      moon.rotation.y = elapsed * 0.02;
      globe.rotation.y = -EARTH_EAST + (elapsed - SPACE_FROM) * 0.011;
      clouds.rotation.y = globe.rotation.y + elapsed * 0.006;

      for (const planet of planets) {
        // A long slow slide across the window, looping. Never a straight line
        // through the middle: they pass by, they do not fly at you.
        const t = ((elapsed / planet.period) + planet.offset) % 1;
        const eased = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
        planet.root.position.lerpVectors(planet.from, planet.to, eased);
        planet.root.position.y += Math.sin(t * Math.PI * 4) * 4;
        planet.globe.rotation.y = elapsed * planet.spin;
      }
      for (const ring of rings) {
        ring.parent!.getWorldQuaternion(turn).invert();
        light.copy(sunwards).applyQuaternion(turn);
        ring.rotation.z = Math.atan2(-light.z, light.x);
      }
    },

    dispose(): void {
      disposeTree(root);
    },
  };
}

