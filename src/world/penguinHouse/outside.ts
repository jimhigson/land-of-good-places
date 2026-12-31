import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import outsideUrl from '../../art/assets/penguinHouseOutside.glb?url';
import { stillPenguin } from '../../art/models/penguins';
import { readGlbParts } from '../../art/style/glb';
import { toonMaterial } from '../../art/style/materials';
import { shadedOnly } from '../../core/inkLook';
import { PALETTE } from '../../core/palette';
import { modelBytes } from '../../core/modelFile';
import { PENGUIN_DOME_HEIGHT, PENGUIN_DOME_RADIUS, PENGUIN_DOME_Z, PENGUIN_TOP_Y } from './dimensions';

/**
 * **The Penguin House from outside** (`art/sculta/penguin_house_outside.sculta`):
 * an igloo with a tunnel, and a big penguin on its roof. It comes with the hall
 * (`hall.ts`), quietly after the start. Origin on the ground at the plot's middle, +Z out
 * through the door. All of it is solid as drawn.
 */
const [SNOW, JOINT, DOOR, FISH] = [new Color(PALETTE.snow), new Color(0x9cc4ea), new Color(0x74bdec), new Color(0xffb067)];
/** The blocks' joints are blue at their foot: this deep, metres. */
const JOINT_DEEP = 0.14;
/** The one on the roof stands in the snow by this much, metres. */
const SUNK = 0.06;

/** How deep in a joint a place on the dome is, 0 to 1; 0 off the dome. */
function inJoint(x: number, y: number, z: number): number {
  const [up, out] = [y / PENGUIN_DOME_HEIGHT, Math.hypot(x, z - PENGUIN_DOME_Z) / PENGUIN_DOME_RADIUS];
  const deep = (1 - Math.hypot(up, out)) * PENGUIN_DOME_RADIUS;
  return deep > JOINT_DEEP * 2.5 || y < 0.42 ? 0 : Math.min(1, Math.max(0, deep / JOINT_DEEP));
}

export function buildPenguinOutside(): { readonly root: Group; readonly solids: readonly Mesh[] } {
  const colour = new Color();
  const pieces = [...readGlbParts(modelBytes(outsideUrl))].map(([name, part]): BufferGeometry => {
    // The file's numbers are whole ones of a few bits: metres first, then its place.
    const flat = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const whole = new BufferGeometry();
    for (const key of ['position', 'normal']) {
      const from = flat.getAttribute(key);
      whole.setAttribute(key, new BufferAttribute(Float32Array.from({ length: from.count * 3 }, (_, i) => from.getComponent(Math.floor(i / 3), i % 3)), 3));
    }
    whole.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    const at = whole.getAttribute('position');
    const colours = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i += 1) {
      if (name === 'outside') colour.copy(SNOW).lerp(JOINT, inJoint(at.getX(i), at.getY(i), at.getZ(i)));
      else colour.copy(name === 'doors' ? DOOR : FISH);
      colour.toArray(colours, i * 3);
    }
    whole.setAttribute('color', new BufferAttribute(colours, 3));
    return whole;
  });
  const igloo = mergeGeometries(pieces);
  if (!igloo) throw new Error('penguin house: its outside would not merge');
  const body = new Mesh(igloo, shadedOnly(toonMaterial(0xffffff, { vertexColors: true })));
  body.name = 'penguin-house-outside';
  body.castShadow = true;
  body.receiveShadow = true;
  const penguin = stillPenguin(PENGUIN_TOP_Y - PENGUIN_DOME_HEIGHT + SUNK);
  penguin.position.set(0, PENGUIN_DOME_HEIGHT - SUNK, PENGUIN_DOME_Z);
  const root = new Group();
  root.name = 'the-penguin-house-outside';
  root.add(body, penguin);
  return { root, solids: [body, ...penguin.children.filter((child): child is Mesh => child instanceof Mesh)] };
}
