import {
  Color,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { groundFillsView } from './horizon';
import { PALETTE } from '../core/palette';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import { DEG, angleDelta, clamp } from '../core/mathUtils';
import { notToon } from '../art/style/notToon';
import { STAR_DATA, starCatalogue } from './stars/catalogue';
import { StarPoints } from './stars/StarPoints';
import { SKY_DATE, meridianRa, starsToWorld } from './stars/starTime';

/**
 * How far the sky slides when the park slides — the authored stand-in for the
 * parallax an orthographic camera cannot give us (see {@link Sky}).
 *
 * The scale is honest even if the number is a choice: `1.0` would pin the sky
 * to the ground and make the stars scroll past exactly as fast as the trees do,
 * `0` is the wallpaper we started with, and everything in between reads as a
 * sky that much further away.
 *
 * 0.03 puts a full crossing of the park — about 110 m — at a shift of roughly
 * four tenths of the screen's height. Walking a few metres visibly moves the
 * sky; nothing ever streams past.
 */
const SKY_PARALLAX = 0.03;

/**
 * How far the sun and the moon are allowed to travel with the sky, in screen
 * half-heights.
 *
 * They ride the same offset as the stars, because one of them holding still
 * while the field drifts around it is exactly the tell we are trying to remove.
 * But a star field is endless and a moon is a single disc: left unbounded it
 * would slide off the edge of the frame and a child standing at the boundary of
 * the park would have no moon at all. So their share of the offset saturates
 * smoothly towards this limit — one-to-one with the stars for the small
 * movements the eye actually compares, easing off long before the edge.
 */
const DISC_TRAVEL_LIMIT = 0.28;

/**
 * Where the horizon line sits when the view is level, as a fraction of screen
 * height. The park's hill crest sits around here, which is what puts a sunset
 * glow just above the treetops instead of behind the ground.
 *
 * Pitching a first-person camera up slides it *down* from here — see
 * {@link Sky.setView}.
 */
const HORIZON_Y_LEVEL = 0.5;

/**
 * The legacy orthographic mapping's horizontal scale: a bearing this far off
 * the view axis lands one screen half-width across.
 *
 * Kept at exactly its old value (`Math.PI / 3`) rather than derived from
 * anything, because the park's camera has no field of view to derive it *from*
 * — a parallel projection does not have one. It is a cheat that has always
 * tracked convincingly, and this file's job is to leave it alone.
 */
const ORTHO_HALF_FOV_X = Math.PI / 3;

/** The same cheat's vertical mapping: altitude to screen, plus its offset. */
const ORTHO_ALTITUDE_SCALE = 1.55;
const ORTHO_ALTITUDE_OFFSET = -0.4;

/**
 * How the sky is being looked at this frame.
 *
 * Built by {@link skyViewFor} from whichever camera is about to draw. The
 * whole point is that this is a property of *the camera*, never of "is a ride
 * happening" — see this file's header.
 */
export interface SkyView {
  /** Bearing of the view axis: `atan2(forward.x, forward.z)`. Ortho path only. */
  readonly yaw: number;
  /**
   * The camera's own axes in world space. These are what make the sky honest:
   * with them and the field of view, every pixel of the backdrop can work out
   * **which way it is looking**, and put a star at a fixed direction in the
   * world rather than at a fixed spot on the screen.
   *
   * Scratch vectors, rewritten every frame — read them, never keep them.
   */
  readonly right: Vector3;
  readonly up: Vector3;
  readonly forward: Vector3;
  /** Where the eye is, from the middle of the planet, metres. */
  readonly eye: Vector3;
  /** `tan` of half the vertical field of view. Zero when there is no such thing. */
  readonly tanHalfFovY: number;
  /**
   * True when a perspective camera is drawing.
   *
   * False selects the orthographic cheat above, unchanged — which is what
   * guarantees ordinary play still renders exactly as it did.
   */
  readonly perspective: boolean;
}

/** Scratch for {@link skyViewFor}. Module-level so a per-frame call allocates nothing. */
const VIEW_RIGHT = new Vector3();
const VIEW_UP = new Vector3();
const VIEW_FORWARD = new Vector3();
const VIEW_EYE = new Vector3();
/** Scratch for {@link Sky.directionToScreen}. Same reason: no per-frame allocation. */
const DIRECTION = new Vector3();
const VIEWPORT = new Vector4();

/**
 * Where a disc behind the camera is parked: far enough outside the frame that
 * neither it nor its exponential bloom can contribute a single pixel.
 */
const BEHIND_THE_CAMERA = 1e3;

/**
 * Reads a {@link SkyView} off whichever camera is drawing.
 *
 * `override` is `Game.cameraOverride` — the ride camera, or `/view`'s debug
 * camera, or `null` when the park's own rig has the world. A `PerspectiveCamera`
 * has a real field of view and a direction that can point anywhere, so both
 * come straight off it, `fov` included: `RideCamera` widens that with speed,
 * and taking it live is what stops the stars and the sun sliding against each
 * other when it does.
 *
 * `groundForward` is `IsoCamera.forward`, and is used **only** for the
 * orthographic case. It is passed in rather than read off the camera on
 * purpose: it is the exact vector whose bearing has always placed the sun and
 * moon, so routing the old path through the same number is what guarantees
 * ordinary play renders identically. Deriving it afresh from the camera's
 * world direction would *probably* agree — and "probably" is not a thing to
 * find out from a screenshot of a sunset.
 */
export function skyViewFor(
  override: PerspectiveCamera | null,
  groundForward: Readonly<Vector3>,
): SkyView {
  if (!override) {
    return {
      yaw: Math.atan2(groundForward.x, groundForward.z),
      right: VIEW_RIGHT.set(1, 0, 0),
      up: VIEW_UP.set(0, 1, 0),
      forward: VIEW_FORWARD.set(0, 0, 1),
      eye: VIEW_EYE.set(0, GROUND_SPHERE_RADIUS, 0),
      tanHalfFovY: 0,
      perspective: false,
    };
  }
  // The camera's own axes, straight off its world matrix. A three.js camera
  // looks down its **−z**, so the third basis vector is "back" and is negated.
  override.updateMatrixWorld();
  override.matrixWorld.extractBasis(VIEW_RIGHT, VIEW_UP, VIEW_FORWARD);
  VIEW_RIGHT.normalize();
  VIEW_UP.normalize();
  VIEW_FORWARD.normalize().negate();
  VIEW_EYE.setFromMatrixPosition(override.matrixWorld);
  VIEW_EYE.y += GROUND_SPHERE_RADIUS;
  return {
    yaw: Math.atan2(VIEW_FORWARD.x, VIEW_FORWARD.z),
    right: VIEW_RIGHT,
    up: VIEW_UP,
    forward: VIEW_FORWARD,
    eye: VIEW_EYE,
    tanHalfFovY: Math.tan((override.fov * DEG) / 2),
    perspective: true,
  };
}

/**
 * The sky, drawn behind the world: after everything solid, wherever that has
 * left room, and not at all while the ground fills the picture ({@link render}).
 *
 * Why not a sky *dome*? Because the game camera is orthographic. With parallel
 * projection every ray points the same way, so a dome would render as one flat
 * colour and the sun would never appear on screen. Drawing the sky in screen
 * space instead gives us a proper gradient, a sun that tracks across, a moon,
 * and a twinkling star field — for the cost of one full-screen quad.
 *
 * The {@link DayNight} system owns the values; this class just holds the shader
 * and knows how to draw it. The one exception is {@link setParallax}, which is
 * about where the camera is rather than what time it is.
 *
 * ### Why the sky is not a dome, and cannot be
 *
 * The family's report was that the night stars sat still relative to the
 * *screen* and read as wallpaper. The obvious fix — put them on a huge
 * world-anchored dome — does not work here, and it is worth writing down why
 * so nobody spends an afternoon rediscovering it:
 *
 * an orthographic projection has **no depth parallax at all**. Every view ray
 * is parallel, so moving the camera sideways slides near and far things across
 * the frame by exactly the same number of pixels. A dome pinned to the world
 * therefore projects to identical pixels wherever the camera stands — which is
 * precisely the bug — and a dome re-centred on the camera each frame is
 * likewise frame-identical.
 *
 * So the parallax is authored instead: see {@link SKY_PARALLAX}.
 *
 * ### The park's camera cannot rotate. Other cameras can.
 *
 * This file used to add "…and the camera never rotates either
 * (ARCHITECTURE.md, *One camera angle, forever*), so there is no rotation to
 * derive an offset from." That was true when it was written and stopped being
 * true the day first-person rides landed. `IsoCamera` still solves its basis
 * once from `CAMERA_YAW_DEGREES` and never turns — but a ride's `RideCamera`
 * is what actually draws the world while you are on it (`Game.cameraOverride`),
 * and *that* one turns as you turn your head. With no rotation term the whole
 * sky turned with it: stars, sun and moon all pinned to the screen, which is
 * the wallpaper bug this file was written to kill, back again in the one place
 * a child is deliberately looking around.
 *
 * So {@link Sky.setView} is told **which camera is drawing this frame**, not
 * whether a ride is on. Two consequences worth keeping:
 *
 * - The park's own orthographic rig reports zero rotation and zero pitch, so
 *   ordinary play is unchanged, to the bit.
 * - Anything else that ends up in `cameraOverride` — a first-person walking
 *   mode, `/view`'s debug camera — is handled the day it arrives, with no
 *   further work here.
 */
/** What {@link Sky.setView} reports for the park's own camera: level, unturned. */
const LEVEL_VIEW: SkyView = {
  yaw: 0,
  right: new Vector3(1, 0, 0),
  up: new Vector3(0, 1, 0),
  forward: new Vector3(0, 0, 1),
  eye: new Vector3(0, GROUND_SPHERE_RADIUS, 0),
  tanHalfFovY: 0,
  perspective: false,
};

const NO_BOW = 'vec3 withBow(vec3 colour, vec3 ray) { return colour; }';

export class Sky {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly stars: StarPoints;
  /** Kept alongside `uAspect` because the direction mapping needs it too. */
  private aspect = 1;
  private view: SkyView = LEVEL_VIEW;
  //
  // There is deliberately **no accumulated pan** here any more.
  //
  // The first version of this file slid a flat star grid sideways by the
  // camera's bearing, which needed the bearing unwrapped past ±pi (an `atan2`
  // snaps there, and the field flicked thirteen screen widths in one frame),
  // and which was still about 30% too fast because a lens projects `tan` of an
  // angle rather than the angle. Both problems were the same problem: a screen
  // offset standing in for a rotation. Passing the camera's axes to the shader
  // and letting each pixel find its own ray removes the stand-in, and with it
  // every rate, wrap and seam that came with it.

  /** `bow` is the big rainbow's GLSL (`weather/skyBow.ts`), which comes with the weather's own chunk; a sky made without it has none. `bands` is the sky in flat bands (`weather/skyBands.ts`), from the same chunk; without it, it is a smooth blend. */
  constructor(bow = NO_BOW, bands = '') {
    this.material = notToon('sky', new ShaderMaterial({
      // At the far end of the picture: only the pixels nothing stands before are worked out.
      depthTest: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColour: { value: new Color(PALETTE.skyDayTop) },
        uBottomColour: { value: new Color(PALETTE.skyDayBottom) },
        uHorizonColour: { value: new Color(PALETTE.skyDayBottom) },
        uHorizonStrength: { value: 0.35 },
        uSunPosition: { value: new Vector2(0.2, 0.6) },
        uSunColour: { value: new Color(PALETTE.sunDay) },
        uSunVisible: { value: 1 },
        uMoonPosition: { value: new Vector2(-0.6, -0.4) },
        uMoonVisible: { value: 0 },
        uStarStrength: { value: 0 },
        uAspect: { value: 1 },
        // The shares of the screen's width and height the picture has ({@link Sky.setPicture}).
        uPicture: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        // How far the whole sky has slid, in screen half-heights. Written by
        // {@link Sky.setParallax} from where the camera is standing.
        uSkyOffset: { value: new Vector2(0, 0) },
        // Which way the camera is looking, as its own three axes plus the two
        // tangents of its field of view. With these every pixel can work out
        // its own view ray, which is what lets stars sit at fixed directions in
        // the world instead of being slid about the screen. Zero for the park's
        // orthographic rig, where there is no such thing as a per-pixel ray.
        uPerspective: { value: 0 },
        uViewRight: { value: new Vector3(1, 0, 0) },
        uViewUp: { value: new Vector3(0, 1, 0) },
        uViewForward: { value: new Vector3(0, 0, 1) },
        uTanHalfFovX: { value: 1 },
        uTanHalfFovY: { value: 1 },
        // How far towards space the sky has been taken, 0..1 — `DayNight`'s
        // own space factor, passed straight through. The shader decides what
        // that means; right now it means the star field's horizon fade eases
        // off until there is none, because up there there is no horizon.
        uSpace: { value: 0 },
        // The big rainbow: which way the middle of its arc is, and how much of it there is (`weather/bow.ts`).
        // flat-ok: only its first value, before there is a rainbow
        uBowAt: { value: new Vector3(0, -1, 0) },
        uBow: { value: 0 },
        uDropTime: { value: 0 },
        // Straight up where the eye is; the height, in degrees, at which it sees the
        // ground end; and how far over that the top of the bow is.
        uEyeUp: { value: new Vector3() },
        uBowFrom: { value: 0 },
        uBowTall: { value: 40 },
        // How far the sky is covered, and how many fair-weather clouds there may be.
        uCloud: { value: 0 },
        uFair: { value: 0 },
        // The lowest band: the haze's own colour (`horizonColour.ts`), as the haze puts it on the ground.
        uLowest: { value: new Color(PALETTE.skyDayBottom) },
        // Screen height (0 = bottom, 1 = top) treated as the horizon line. The
        // park's hill crest sits around 60% up the frame, so anchoring the
        // gradient here is what puts the sunset glow just above the treetops
        // instead of hiding it behind the ground.
        uHorizonY: { value: 0.5 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        varying vec2 vUv;

        uniform vec3 uTopColour;
        uniform vec3 uBottomColour;
        uniform vec3 uHorizonColour;
        uniform float uHorizonStrength;
        uniform vec2 uSunPosition;
        uniform vec3 uSunColour;
        uniform float uSunVisible;
        uniform vec2 uMoonPosition;
        uniform float uMoonVisible;
        uniform float uAspect;
        uniform vec2 uPicture;
        uniform float uHorizonY;
        uniform vec2 uSkyOffset;
        uniform float uPerspective;
        uniform vec3 uViewRight;
        uniform vec3 uViewUp;
        uniform vec3 uViewForward;
        uniform float uTanHalfFovX;
        uniform float uTanHalfFovY;

        ${bow}
        ${bands ? `uniform float uSpace;
        uniform float uStarStrength;
        ${bands}` : ''}
        void main() {
          vec2 ndc = vUv * 2.0 - 1.0;
          vec2 at = ndc / uPicture;
          vec2 p = vec2(at.x * uAspect * uPicture.x / uPicture.y, at.y);

          // This pixel's own view ray, in world space, for the rainbow.
          vec3 ray = normalize(
            uViewForward
              + uViewRight * (ndc.x * uTanHalfFovX)
              + uViewUp * (ndc.y * uTanHalfFovY)
          );

          // The two discs saturate rather than travel forever, so neither can
          // ever leave the frame. See DISC_TRAVEL_LIMIT.
          float slide = length(uSkyOffset);
          vec2 discP = p - uSkyOffset * (${DISC_TRAVEL_LIMIT.toFixed(3)} / (${DISC_TRAVEL_LIMIT.toFixed(3)} + slide));

          ${bands ? `
          vec3 colour = withBow(bandedSky(ray), ray);
          if (uMoonVisible > 0.001) {
            float d = length(discP - uMoonPosition);
            float disc = clamp(0.5 - (d - 0.066) / max(fwidth(d), 1e-5), 0.0, 1.0);
            float glow = disc + 0.13 * skyRings(d, vec3(0.1, 0.16, 0.24));
            skyLow *= 1.0 - min(1.0, 4.0 * glow * uMoonVisible);
            colour += vec3(0.87, 0.91, 1.0) * glow * uMoonVisible;
          }
          if (uSunVisible > 0.001) {
            float d = length(discP - uSunPosition);
            float disc = clamp(0.5 - (d - 0.074) / max(fwidth(d), 1e-5), 0.0, 1.0);
            float glow = disc * 1.15 + 0.34 * skyRings(d, vec3(0.13, 0.22, 0.36));
            skyLow *= 1.0 - min(1.0, 4.0 * glow * uSunVisible);
            colour += uSunColour * glow * uSunVisible;
          }` : `
          // Base vertical gradient, measured up from the horizon line rather
          // than from the bottom of the screen — only the top third or so of
          // the frame is ever sky, and the interesting colours live near the
          // horizon.
          float h = clamp((at.y * 0.5 + 0.5 - uHorizonY) / max(0.05, 1.0 - uHorizonY), 0.0, 1.0);
          vec3 colour = mix(uBottomColour, uTopColour, pow(h, 0.72));

          // Warm band hugging the horizon — this is what sells sunrise/sunset.
          colour = mix(colour, uHorizonColour, pow(1.0 - h, 2.0) * uHorizonStrength);

          colour = withBow(colour, ray);

          // Moon: a soft disc with a faint halo.
          if (uMoonVisible > 0.001) {
            float d = length(discP - uMoonPosition);
            float disc = smoothstep(0.075, 0.055, d);
            float halo = exp(-d * 7.0) * 0.35;
            colour += vec3(0.87, 0.91, 1.0) * (disc + halo) * uMoonVisible;
          }

          // Sun: bright core plus a wide, soft bloom.
          if (uSunVisible > 0.001) {
            float d = length(discP - uSunPosition);
            float disc = smoothstep(0.085, 0.06, d);
            float bloom = exp(-d * 2.6) * 0.45;
            colour += uSunColour * (disc * 1.15 + bloom) * uSunVisible;
          }`}

          gl_FragColor = vec4(colour, 1.0);

          // Essential, and easy to forget on a hand-written ShaderMaterial:
          // uniform Colors are linear, the framebuffer is sRGB, and the world
          // pass is tone-mapped. Without these two chunks the sky renders dark
          // and the wrong hue, and it no longer matches the lit scene.
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${bands ? '// The haze is laid on after the tones are mapped, so this is too.\n          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(uLowest, 1.0)).rgb, skyLow);' : ''}
        }
      `,
    }));

    const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.stars = new StarPoints(this.material.uniforms);
    this.scene.add(this.stars.points);
  }

  /** Has the stars fetched and puts them up. */
  async loadStars(): Promise<void> {
    await STAR_DATA.load();
    const stars = starCatalogue();
    if (stars) this.stars.fill(stars);
  }

  /** Uniform bag. Written by DayNight; nothing else should touch it. */
  get uniforms(): Record<string, { value: unknown }> {
    return this.material.uniforms as Record<string, { value: unknown }>;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect;
    (this.material.uniforms.uAspect as { value: number }).value = aspect;
  }

  /** The picture is only the middle of the screen, these shares of its width and height, with black round it: the sky is laid out in that. Before {@link setView}. */
  setPicture(wide: number, tall: number): void {
    (this.material.uniforms.uPicture as { value: Vector2 }).value.set(wide, tall);
  }

  /**
   * Tells the sky which camera is drawing it, so it can turn.
   *
   * Call once a frame, before {@link render}, with whatever camera the world
   * pass is about to use — `Game.cameraOverride ?? camera.camera`. The park's
   * orthographic rig reports a level, unturned view and everything below
   * collapses to the mapping it always had, so ordinary play is untouched.
   *
   * **The camera's axes are the whole trick.** Handing them to the shader lets
   * every pixel of the backdrop reconstruct its own view ray, so a star is a
   * fixed direction in the world and the projection is what moves it. There is
   * no pan rate to get wrong, no wrap at ±pi to flick over, and a `RideCamera`
   * widening its own `fov` with speed is handled by the arithmetic rather than
   * by anything here having to notice.
   *
   * The first version of this *did* slide a flat star grid about, scaled
   * linearly in the turn angle. Jim rode it and said the stars scrolled too
   * fast — they did, by about 30% at this ride's 62 degree lens, because a
   * lens projects `tan(angle)` and not the angle. That is the bug this shape
   * makes unrepresentable.
   */
  setView(view: SkyView): void {
    const uniforms = this.material.uniforms;
    (uniforms.uPerspective as { value: number }).value = view.perspective ? 1 : 0;
    this.view = view;

    if (!view.perspective) {
      (uniforms.uHorizonY as { value: number }).value = HORIZON_Y_LEVEL;
      return;
    }

    (uniforms.uViewRight as { value: Vector3 }).value.copy(view.right);
    (uniforms.uViewUp as { value: Vector3 }).value.copy(view.up);
    (uniforms.uViewForward as { value: Vector3 }).value.copy(view.forward);
    (uniforms.uTanHalfFovY as { value: number }).value = view.tanHalfFovY;
    (uniforms.uTanHalfFovX as { value: number }).value = view.tanHalfFovY * this.aspect;

    // The bow's feet melt where the ground is seen to end, which on a planet
    // this small is well under the level, and further under it from a ride.
    const up = (uniforms.uEyeUp as { value: Vector3 }).value.copy(view.eye).normalize();
    const from = -Math.acos(clamp(GROUND_SPHERE_RADIUS / view.eye.length(), -1, 1)) / DEG;
    const middle = (uniforms.uBowAt as { value: Vector3 }).value;
    (uniforms.uBowFrom as { value: number }).value = from;
    // Of a low bow, too, the top is whole.
    (uniforms.uBowTall as { value: number }).value = Math.max(6, Math.asin(clamp(middle.dot(up), -1, 1)) / DEG + 42 - from);

    // Look up and the horizon slides down the frame. Without this the stars
    // would move correctly while the gradient and the horizon band stayed
    // nailed across the middle of the screen.
    const pitch = Math.asin(clamp(view.forward.y, -1, 1));
    const halfFovY = Math.atan(view.tanHalfFovY * (uniforms.uPicture as { value: Vector2 }).value.y);
    (uniforms.uHorizonY as { value: number }).value = clamp(
      HORIZON_Y_LEVEL - (pitch / halfFovY) * HORIZON_Y_LEVEL,
      0.02,
      0.98,
    );
  }

  /**
   * How far towards space the sky has been taken, 0..1.
   *
   * `DayNight`'s own space factor, passed through **unshaped** — the sky is
   * told how high up it is and works out what that means, rather than being
   * handed a second curve someone would then have to keep in step with the
   * first. Today it means the star field's horizon fade eases off: on the
   * ground stars fade out low so they sit behind the park, and up there is no
   * horizon to fade towards, so they go all the way round and underfoot.
   */
  setSpace(amount: number): void {
    (this.material.uniforms.uSpace as { value: number }).value = clamp(amount, 0, 1);
  }

  /**
   * Where something at a given compass bearing and altitude lands on screen,
   * in the shader's own coordinates (x spans +/-aspect, y spans +/-1).
   *
   * Under a perspective camera this is a **real projection** through the
   * camera's own axes and lens — the same arithmetic the star field's rays
   * come from, so the sun and the moon cannot drift against the stars. Under
   * the park's orthographic rig it is the old cheat, because a parallel
   * projection has no true projection of something at infinity.
   */
  directionToScreen(azimuth: number, altitude: number, into: Vector2): Vector2 {
    const view = this.view;
    if (!view.perspective) {
      // The legacy cheat, byte for byte: bearing straight onto x, altitude
      // straight onto y. There is no field of view to do better with.
      const relative = angleDelta(view.yaw, azimuth);
      return into.set(
        relative / ORTHO_HALF_FOV_X,
        ORTHO_ALTITUDE_OFFSET + (altitude / (Math.PI / 2)) * ORTHO_ALTITUDE_SCALE,
      );
    }

    // The world direction it sits in, then that direction in the camera's own
    // frame, then a perspective divide. Textbook, and the point is precisely
    // that it is textbook: nothing here is tuned, so nothing here can be
    // tuned wrong.
    const cosAltitude = Math.cos(altitude);
    DIRECTION.set(
      Math.sin(azimuth) * cosAltitude,
      Math.sin(altitude),
      Math.cos(azimuth) * cosAltitude,
    );
    const forward = DIRECTION.dot(view.forward);
    if (forward <= 1e-4) {
      // Behind the camera. There is no projection of that onto the frame, so
      // park it far outside instead — the disc is not drawn and its bloom,
      // which falls off exponentially, contributes nothing.
      return into.set(BEHIND_THE_CAMERA, BEHIND_THE_CAMERA);
    }
    return into.set(
      (DIRECTION.dot(view.right) / forward / (view.tanHalfFovY * this.aspect)) * this.aspect,
      DIRECTION.dot(view.up) / forward / view.tanHalfFovY,
    );
  }

  /** True while a perspective camera is drawing — see {@link setView}. */
  get viewIsPerspective(): boolean {
    return this.view.perspective;
  }

  /** Bearing of the view axis this frame. */
  get viewYaw(): number {
    return this.view.yaw;
  }


  /** @param clock  the park's own time of day, 0 to 1: what turns the stars. */
  setTime(elapsed: number, clock: number): void {
    (this.material.uniforms.uTime as { value: number }).value = elapsed;
    starsToWorld(meridianRa(SKY_DATE, clock), this.stars.turn);
  }

  /**
   * Tells the sky where the player is standing, so it can slide.
   *
   * @param anchorX  world metres the origin sits right of screen centre
   * @param anchorY  world metres the origin sits above screen centre
   * @param halfHeight  half the camera's view box, in world metres
   *
   * Both anchors come from `IsoCamera.skyAnchor`; dividing by the view's own
   * half-height converts metres into the shader's screen units and gets the
   * zoom response for free — zoomed in, the same few steps across the grass
   * cover more of the frame, so the sky above them slides further too, exactly
   * as the trees do.
   */
  setParallax(anchorX: number, anchorY: number, halfHeight: number): void {
    const scale = SKY_PARALLAX / Math.max(0.001, halfHeight);
    (this.material.uniforms.uSkyOffset as { value: Vector2 }).value.set(
      anchorX * scale,
      anchorY * scale,
    );
  }

  /** False: drawn even where the ground fills the picture, to compare the two. */
  skips = true;
  /** Pictures it was drawn in, and those it was not, for the measuring scripts. */
  readonly count = { drawn: 0, skipped: 0 };

  /**
   * Draws it behind what is on the screen already, which must have written its
   * depth; with autoClear off. Nothing is drawn while none of it can be seen,
   * but once at the start, so that no shader is made when it first is.
   * `ground`: the park's ground is in this picture, seen by `camera`.
   */
  render(renderer: WebGLRenderer, camera: Camera, ground: boolean): void {
    if (this.skips && this.stars.warmed && ground && groundFillsView(camera)) {
      this.count.skipped += 1;
      return;
    }
    this.count.drawn += 1;
    this.stars.ready(renderer.getCurrentViewport(VIEWPORT).w);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.material.dispose();
    this.stars.dispose();
  }
}
