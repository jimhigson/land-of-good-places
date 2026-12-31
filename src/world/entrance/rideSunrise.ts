import {
  BufferAttribute,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { DAY_START_TIME } from '../../core/constants';
import { withoutInk } from '../../core/inkLook';
import { clamp01 } from '../../core/mathUtils';
import { skyKeyAt, sunAt } from '../skyLook';

/** How far round the bus things throw a shadow, metres: past the long ones of the trees by the road. */
const SHADOW_REACH = 34;
const SHADOW_TEXELS = 1024;
/** How far off the light stands. Only its direction shows. */
const SUN_BACK = 80;
/** The sky's own size: inside the camera's `far`, outside everything else. */
const SKY_RADIUS = 700;
/** How far off the mist starts and has everything, metres. */
const MIST_NEAR = 30;
const MIST_FAR = 170;
/** How much of the sky it takes to go from the mist to the blue: little, since the camera looks down and sees only the lowest of it. */
const SKY_TURNS_BY = 0.13;
/** The sun's share of its strength in the park. The lawn there takes the light by its slope; nothing here does, and the cat would go pale. */
const SUN_SHARE = 0.74;
/** How much more light there is inside the bus, thrown back off the cream walls, and its colour: the faces are what is looked at. */
const CABIN_LIGHT = 1.75;
const CABIN_COLOUR = 0xffe6cc;

/**
 * **The light the bus is driven to the park in: sunrise**, and the same sunrise
 * the park opens in, for both are read off `skyLook.ts` at {@link DAY_START_TIME}.
 * Jim, 31 December 2026: *"more dramatic lighting on the bus, ie making it look
 * like sunrise"*.
 *
 * It has no clock of its own: the ride takes less than a minute, and the clock
 * starts when she gets off.
 */
export class RideSunrise {
  private readonly key: DirectionalLight;
  private readonly air: HemisphereLight;
  private readonly look = skyKeyAt(DAY_START_TIME);
  private readonly sky = new Group();
  private readonly toSun = sunAt(DAY_START_TIME, new Vector3());

  constructor(scene: Scene) {
    const { look } = this;
    scene.fog = new Fog(look.fog, MIST_NEAR, MIST_FAR);

    this.key = new DirectionalLight(look.sun, look.sunIntensity * SUN_SHARE);
    this.key.castShadow = true;
    const { shadow } = this.key;
    shadow.mapSize.set(SHADOW_TEXELS, SHADOW_TEXELS);
    shadow.radius = 2;
    shadow.normalBias = 0.12;
    shadow.bias = -0.0006;
    const lens = shadow.camera;
    lens.left = lens.bottom = -SHADOW_REACH;
    lens.right = lens.top = SHADOW_REACH;
    lens.near = 1;
    lens.far = SUN_BACK * 2;
    scene.add(this.key, this.key.target);

    // The blue of the sky on the side the sun is not.
    const fill = new DirectionalLight(look.top, 0.55);
    fill.position.copy(this.toSun).multiplyScalar(-10).setY(6);
    this.air = new HemisphereLight(look.ambientSky, look.ambientGround, look.ambientIntensity);
    scene.add(fill, this.air);

    this.sky.add(skyDome(look.fog, look.horizon, look.bottom, look.top));
    const sun = new Mesh(
      new CircleGeometry(34, 40),
      withoutInk(notToon('sky', new MeshBasicMaterial({ color: 0xfff0c4, fog: false, toneMapped: false })), 'sky'),
    );
    sun.position.copy(this.toSun).multiplyScalar(SKY_RADIUS * 0.94);
    sun.lookAt(0, 0, 0);
    this.sky.add(sun);
    this.sky.name = 'journey-sky';
    scene.add(this.sky);
  }

  /** Has the sky round `camera` and the shadows round the bus at `at`, and the light right for where the camera is. */
  follow(at: Readonly<Vector3>, camera: PerspectiveCamera, inside: boolean): void {
    const { ambientSky, ambientGround, ambientIntensity } = this.look;
    this.air.color.setHex(inside ? CABIN_COLOUR : ambientSky);
    this.air.groundColor.setHex(inside ? CABIN_COLOUR : ambientGround);
    this.air.intensity = ambientIntensity * (inside ? CABIN_LIGHT : 1);
    this.sky.position.copy(camera.position);
    this.key.target.position.copy(at);
    this.key.position.copy(this.toSun).multiplyScalar(SUN_BACK).add(at);
  }
}

/** A sky with its colours on its corners: mist at the ground, then the horizon's gold, peach, and blue at the top. */
function skyDome(...colours: [mist: number, horizon: number, low: number, top: number]): Mesh {
  const geometry = new SphereGeometry(SKY_RADIUS, 24, 24);
  const position = geometry.getAttribute('position');
  const paint = new Float32Array(position.count * 3);
  const stops = colours.map((hex) => new Color(hex));
  const mixed = new Color();
  for (let i = 0; i < position.count; i += 1) {
    const up = clamp01(position.getY(i) / SKY_RADIUS / SKY_TURNS_BY) * (stops.length - 1);
    const stop = Math.min(stops.length - 2, Math.floor(up));
    mixed.lerpColors(stops[stop]!, stops[stop + 1]!, up - stop).toArray(paint, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(paint, 3));
  return new Mesh(
    geometry,
    withoutInk(notToon('sky', new MeshBasicMaterial({ vertexColors: true, fog: false, side: 1 })), 'sky'),
  );
}
