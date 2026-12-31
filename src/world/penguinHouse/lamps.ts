import { BufferAttribute, type BufferGeometry, Color, DataUtils, Group, InstancedMesh, LatheGeometry, Matrix4, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial } from '../../art/style/materials';
import type { Physics } from '../../physics/Physics';
import type { BulbPicture } from '../BulbLight';
import { LAMP_LANTERN_Y, lampFlare, lampPostShape } from '../LampPosts';
import type { BulbGlow } from '../bulbGlow';
import { HALL_LAMPS, onSheet, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, SHEET_DEPTH, toRoom } from './layout';

/**
 * **The hall's street lamps** (Jim, 31 December 2026: the hall *"should remain
 * mostly blue but it is a bit too blue right now - add a couple of orange light
 * sources to balance it out, in the form of street lamps like outside"*): the
 * park's own lamp and its flare (`LampPosts.ts`), with snow on its cap, always lit
 * and steady.
 *
 * Their light is no light of three's, which would be charged to every material in
 * here: it is a picture of where it falls, seen from above, which every material
 * reads already (`BulbLight.ts`, as the library's shelves do).
 */
const ORANGE = new Color(1, 0.42, 0.03);
/** Its panes, lit from inside: brighter than white, for the mirror shows them without their flare. */
const PANE = new Color(1.9, 1.05, 0.35);
/** How far along the floor it falls, metres, and how bright it is under the lamp. */
const REACH = 6.5;
const BRIGHT = 1.6;
/** The light gives way to none as it falls, or next to: anything over 0 tells the shader that this is indoors, and does not shimmer. */
const LOST_A_METRE = 0.01;
/** Metres to a texel. */
const TEXEL = 0.5;

/** The snow on its cap: out from the post's middle and up from the foot of the cap, its edge tucked in under its own snow. */
const SNOW_ON_CAP = [[0.28, 0.05], [0.4, 0], [0.43, 0.05], [0.4, 0.11], [0.26, 0.26], [0.12, 0.38], [0, 0.42]] as const;
const SNOW = new Color(0xf4fbff);

/** The park's lamp with snow on it; and each part of it that is solid. */
function snowyLamp(): { readonly body: BufferGeometry; readonly solid: readonly BufferGeometry[] } {
  const { body, solid, capY } = lampPostShape(PANE);
  const snow = new LatheGeometry(SNOW_ON_CAP.map(([out, up]) => new Vector2(out, capY + up)), 12);
  const colours = new Float32Array(snow.getAttribute('position').count * 3);
  for (let i = 0; i < colours.length; i += 3) SNOW.toArray(colours, i);
  snow.setAttribute('color', new BufferAttribute(colours, 3));
  const whole = mergeGeometries([body, snow]);
  if (!whole) throw new Error('Penguin House: the snow would not go on its lamps');
  return { body: whole, solid: [...solid, snow] };
}

export class HallLamps {
  /** In the picture's frame. */
  readonly root = new Group();
  readonly posts: InstancedMesh;
  private readonly flare: BulbGlow;

  constructor() {
    const { body, solid } = snowyLamp();
    this.solid = solid;
    this.posts = new InstancedMesh(body, toonMaterial(0xffffff, { vertexColors: true }), HALL_LAMPS.length);
    this.posts.name = 'penguin-house-lamps';
    HALL_LAMPS.forEach(({ x, z }, i) => this.posts.setMatrixAt(i, new Matrix4().makeTranslation(x, onSheet(x, z) ? -SHEET_DEPTH : 0, z)));
    this.flare = lampFlare('penguin-house-lamp-flare', this.posts);
    this.flare.update(1);
    this.root.name = 'penguin-house-street-lamps';
    this.root.add(this.posts, this.flare.mesh);
  }
  private readonly solid: readonly BufferGeometry[];

  makeSolid(physics: Physics): void {
    this.root.updateWorldMatrix(true, true);
    physics.solidInstanceParts(this.posts, this.solid, 'hull', 'penguin house street lamp');
  }

  dispose(): void {
    this.flare.dispose();
    this.posts.dispose();
  }
}

/** Where their light falls, in world metres. */
export function hallLampLight(): BulbPicture {
  const across = Math.ceil((PENGUIN_ROOM_RADIUS * 2 + 2) / TEXEL);
  const half = (across * TEXEL) / 2;
  const upper = across * across * 4;
  const sum = new Float32Array(upper * 2);
  for (const lamp of HALL_LAMPS) {
    const at = toRoom(lamp.x, lamp.z);
    for (let j = 0; j < across; j += 1) {
      for (let i = 0; i < across; i += 1) {
        const left = Math.max(0, 1 - (((i + 0.5) * TEXEL - half - at.x) ** 2 + ((j + 0.5) * TEXEL - half - at.z) ** 2) / REACH ** 2);
        const much = left * left;
        const o = (j * across + i) * 4;
        [ORANGE.r, ORANGE.g, ORANGE.b].forEach((part, c) => (sum[o + c]! += part * much * BRIGHT));
        // Where it comes from, times how much of it there is.
        [at.x, PENGUIN_FLOOR_Y + LAMP_LANTERN_Y, at.z, 1].forEach((part, c) => (sum[upper + o + c]! += part * much));
      }
    }
  }
  const data = Uint16Array.from(sum, (part) => DataUtils.toHalfFloat(part));
  return { data, wide: across, deep: across, x0: PENGUIN_ORIGIN_X - half, z0: PENGUIN_ORIGIN_Z - half, texel: TEXEL, fades: LOST_A_METRE };
}
