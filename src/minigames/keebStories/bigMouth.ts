import { Color, Material, Matrix4, Mesh, Vector3, Vector4, type Object3D } from 'three';
import { ART } from '../../art/style/artPalette';
import { KEEB_KERB_LOOK } from '../keebKerb/look';

/**
 * **Keeb-Kerb's mouth, opened as wide as his dinner** (Jim, 27 Dec 2026: *"the
 * mouth should get bigger as he eats a huge amount of food, so the food fits in
 * his mouth"*). His own face has a painted O; this one is painted on his own
 * skin, by the shader that draws it, in the shape he was modelled in. So it lies
 * on him exactly however he puffs and squashes, and what goes straight through
 * it goes into him and is hidden by him.
 *
 * It is an egg, wide at the bottom, under his eyes: dark inside, its back wall
 * and its tongue set in behind the lips, so they slide as the camera goes round.
 */

/** The mouth wide open, in body widths, in the shape he was modelled in (`keebKerb.glb`: feet at 0, his front to +Z). */
export const MOUTH = { top: 0.495, z: 0.47, half: { across: 0.29, up: 0.17 } } as const;
/** How much wider the egg is at the bottom than half way up, and narrower at the top. */
const EGG = 0.36;
/** How high the middle of it is, opened this much: it opens downwards from under his eyes. */
const middleAt = (size: number): number => MOUTH.top - MOUTH.half.up * size;
/** His middle bone, above his feet. */
const MIDDLE = 'middle';

/**
 * How far out a place is in the mouth: 0 in the middle, 1 on the lips. `x` and
 * `y` from the middle of it, in half widths and half heights of the open mouth.
 */
export function outInMouth(x: number, y: number): number {
  return Math.hypot(x / Math.max(0.2, 1 - EGG * y), y);
}

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vInHim;
uniform vec4 uMouth;
uniform vec3 uMouthLook;
uniform vec3 uMouthInk;
uniform vec3 uMouthWall;
uniform vec3 uMouthThroat;
uniform vec3 uMouthTongue;
uniform vec3 uMouthFace;
float outInMouth(vec2 p) { return length(vec2(p.x / max(0.2, 1.0 - ${EGG.toFixed(2)} * p.y), p.y)); }
`;
const FRAGMENT = /* glsl */ `
if (uMouth.w > 0.0 && vInHim.z > 0.0) {
#ifdef OWN_MOUTH
  // His own little painted mouth, away while this one is open.
  diffuseColor.rgb = uMouthFace;
#endif
  vec2 inMouth = (vInHim.xy - vec2(0.0, uMouth.x)) / uMouth.yz;
  float lips = outInMouth(inMouth);
  if (lips < 1.09) {
    // Where the eye's line through the lips meets the tongue, and the back.
    vec2 slide = uMouthLook.xy / max(0.45, uMouthLook.z) / uMouth.yz;
    vec2 onTongue = (inMouth - slide * 0.07 - vec2(0.0, -0.74)) / vec2(0.8, 0.5);
    vec2 onBack = inMouth - slide * 0.2;
    vec3 inside = outInMouth(onBack / 0.68) < 1.0 ? uMouthThroat : uMouthWall;
    if (dot(onTongue, onTongue) < 1.0) inside = uMouthTongue * (abs(onTongue.x) < 0.035 && onTongue.y < 0.55 ? 0.8 : 1.0);
    diffuseColor.rgb = lips > 1.0 ? uMouthInk : inside;
  }
}
`;

export interface BigMouth {
  /** Opens it: 0 shut, 1 as wide as it goes. Seen from `eye`, in the world. */
  open(amount: number, eye: Readonly<Vector3>): void;
  /** The middle of it, in the world, opened as wide as {@link place} was told. */
  readonly middle: Vector3;
  /** Straight out of it, and across and up it, in the world, unit. */
  readonly out: Vector3;
  readonly across: Vector3;
  readonly up: Vector3;
  /** Half its width and height wide open, metres, as he is now. */
  readonly half: { across: number; up: number };
  /** Reads {@link middle} and the rest off him: after he is posed, and his matrices are up to date. */
  place(size: number): void;
  dispose(): void;
}

/** Below this the painted mouth of his own face does. */
const SHUT = 0.05;
/** The smallest it is drawn: enough to cover his own painted O. */
const LEAST = 0.5;

export function openBigMouth(him: Object3D): BigMouth {
  const uniforms = {
    uMouth: { value: new Vector4(MOUTH.top, 1, 1, 0) },
    uMouthLook: { value: new Vector3(0, 0, 1) },
    uMouthInk: { value: new Color(ART.ink) },
    uMouthWall: { value: new Color(KEEB_KERB_LOOK.mouth) },
    uMouthThroat: { value: new Color(KEEB_KERB_LOOK.mouth).multiplyScalar(0.3) },
    uMouthFace: { value: new Color(KEEB_KERB_LOOK.face) },
    uMouthTongue: { value: new Color(KEEB_KERB_LOOK.tongue) },
  };
  const made = new Map<Material, Material>();
  const painted = (was: Material): Material => {
    let material = made.get(was);
    if (material) return material;
    material = was.clone();
    made.set(was, material);
    if (was.name === 'keebKerb-mouth') material.defines = { ...material.defines, OWN_MOUTH: '' };
    material.onBeforeCompile = (shader, renderer) => {
      was.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `varying vec3 vInHim;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvInHim = position;');
      shader.fragmentShader = `${FRAGMENT_HEAD}${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT}`);
    };
    material.customProgramCacheKey = () => `${was.customProgramCacheKey()}|big-mouth`;
    return material;
  };
  him.traverse((object) => {
    if (object instanceof Mesh && `${object.name} ${object.parent?.name ?? ''}`.includes('keebKerb-body')) object.material = painted(object.material as Material);
  });
  const bone = him.getObjectByName(MIDDLE);
  if (made.size === 0 || !bone) throw new Error('keebKerb.glb: no body to open a mouth in');
  const rest = bone.position.y;
  const inHim = new Matrix4();
  const toHim = new Matrix4();
  const look = new Vector3();
  const place = { middle: new Vector3(), out: new Vector3(), across: new Vector3(), up: new Vector3(), half: { across: 1, up: 1 } };
  return {
    ...place,
    place(size) {
      inHim.multiplyMatrices(bone.matrixWorld, toHim.makeTranslation(0, -rest, 0));
      place.middle.set(0, middleAt(size), MOUTH.z).applyMatrix4(inHim);
      place.half.across = place.across.setFromMatrixColumn(inHim, 0).length() * MOUTH.half.across;
      place.half.up = place.up.setFromMatrixColumn(inHim, 1).length() * MOUTH.half.up;
      place.out.setFromMatrixColumn(inHim, 2).normalize();
      place.across.normalize();
      place.up.normalize();
    },
    open(amount, eye) {
      const size = amount < SHUT ? 0 : Math.max(LEAST, amount);
      uniforms.uMouth.value.set(middleAt(size), MOUTH.half.across * Math.max(size, 0.01), MOUTH.half.up * Math.max(size, 0.01), size);
      look.copy(eye).applyMatrix4(toHim.copy(inHim).invert());
      uniforms.uMouthLook.value.set(look.x, look.y - middleAt(size), look.z - MOUTH.z).normalize();
    },
    dispose() {
      for (const material of made.values()) material.dispose();
    },
  };
}
