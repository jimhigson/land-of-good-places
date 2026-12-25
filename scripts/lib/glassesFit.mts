/**
 * **The head the glasses are built for, measured off a real kid** — the one
 * owner of every head number `art/blend/glasses_build.py` fits a pair to.
 *
 * Blender cannot import TypeScript, and the glasses must never carry a typed
 * copy of the skull, the eyes or the ears (CLAUDE.md, "two definitions of one
 * thing"). So this builds `createKid()` and measures it, in the frame the
 * glasses are worn in (`kid.glassesAnchor`), and `pnpm run export:glasses-fit`
 * writes the result to `art/blend/glasses_fit.json` for the build to read.
 * `check:glasses-fit` measures it again and fails if the file has gone stale —
 * so retuning the face or the head scale cannot leave the glasses fitted to a
 * head that no longer exists.
 *
 * The palettes ride along for the same reason: the render script paints its
 * three colour combinations from them rather than from hex typed into Python.
 */
import { Box3, MathUtils, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { CAMERA_PITCH_DEGREES } from '../../src/core/constants.ts';
import { createKid, kidEyeOutline } from '../../src/art/models/kid.ts';
import { GLASSES_FRAME_SWATCHES, GLASSES_LENS_SWATCHES } from '../../src/art/models/glasses.ts';
import { GLASSES_DEFAULT_COLOURS } from '../../src/state/types.ts';

/** Points round each painted eye's rim — enough that a lens edge cannot slip between two. */
const EYE_OUTLINE_SAMPLES = 48;

const round = (n: number): number => Math.round(n * 1e5) / 1e5;
const triple = (v: Vector3): [number, number, number] => [round(v.x), round(v.y), round(v.z)];
const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/** The box of one named mesh's own vertices, in `frame`'s space. */
function boxIn(mesh: Object3D, frame: Object3D): Box3 {
  mesh.updateMatrixWorld(true);
  frame.updateMatrixWorld(true);
  const toFrame = new Matrix4().copy(frame.matrixWorld).invert().multiply(mesh.matrixWorld);
  const box = new Box3();
  const position = (mesh as Mesh).geometry.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i < position.count; i += 1) box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(toFrame));
  return box;
}

export interface GlassesFit {
  readonly _generated: string;
  readonly frame: string;
  readonly skull: { readonly centre: number[]; readonly radii: number[] };
  readonly eyes: { readonly centres: number[][]; readonly outlines: number[][][] };
  readonly ears: { readonly min: number[]; readonly max: number[] }[];
  /** Unit vector from her face towards the game's camera, when she faces it — in the glasses' frame. */
  readonly gameView: number[];
  readonly frameColours: Record<string, { hex: string; label: string }>;
  readonly lensColours: Record<string, { hex: string; opacity: number; label: string }>;
  readonly defaults: Record<string, { frame: string; lens: string }>;
}

/** Measures the built kid's head, eyes and ears in the glasses' own frame. */
export function measureGlassesFit(): GlassesFit {
  const kid = createKid();
  const anchor = kid.glassesAnchor;
  const find = (name: string): Object3D => {
    const found = kid.root.getObjectByName(name);
    if (!found) throw new Error(`glassesFit: the kid has no '${name}' mesh`);
    return found;
  };

  const skullBox = boxIn(find('skull'), anchor);
  const ears = ['ear-l', 'ear-r'].map((name) => {
    const box = boxIn(find(name), anchor);
    return { min: triple(box.min), max: triple(box.max) };
  });

  // `kidEyeOutline` is in the crown's frame; the anchor is a plain translated
  // child of the crown, so its frame is the crown's, shifted.
  if (anchor.parent?.name !== 'crown' || anchor.rotation.x !== 0 || anchor.rotation.y !== 0 || anchor.rotation.z !== 0) {
    throw new Error('glassesFit: kid.glassesAnchor is no longer an unrotated child of the crown — the eye outlines below assume it is');
  }
  const shift = anchor.position.clone().negate();
  const sides = [-1, 1] as const;
  const centres = sides.map((side) => triple(kidEyeOutline(side, 0, 0).add(shift)));
  const outlines = sides.map((side) =>
    Array.from({ length: EYE_OUTLINE_SAMPLES }, (_, k) => triple(kidEyeOutline(side, (k / EYE_OUTLINE_SAMPLES) * Math.PI * 2).add(shift))),
  );

  // The game camera looks down at CAMERA_PITCH_DEGREES; with her facing it,
  // the way back up to it from her face, turned into the (tilted) head's frame.
  const pitch = MathUtils.degToRad(CAMERA_PITCH_DEGREES);
  kid.root.updateMatrixWorld(true);
  const headTurn = anchor.getWorldQuaternion(new Quaternion()).invert();
  const gameView = new Vector3(0, Math.sin(pitch), Math.cos(pitch)).applyQuaternion(headTurn).normalize();

  return {
    _generated: 'by `pnpm run export:glasses-fit` (scripts/export-glasses-fit.mts) from the built kid — do not edit',
    frame: "kid.glassesAnchor: the crown's frame moved to the eyes' midpoint. Metres, +x her own left (the camera's right), y up, z forward",
    skull: { centre: triple(skullBox.getCenter(new Vector3())), radii: triple(skullBox.getSize(new Vector3()).multiplyScalar(0.5)) },
    eyes: { centres, outlines },
    ears,
    gameView: triple(gameView),
    frameColours: Object.fromEntries(
      Object.entries(GLASSES_FRAME_SWATCHES).map(([name, swatch]) => [name, { hex: hex(swatch.colour), label: swatch.label }]),
    ),
    lensColours: Object.fromEntries(
      Object.entries(GLASSES_LENS_SWATCHES).map(([name, swatch]) => [name, { hex: hex(swatch.colour), opacity: swatch.opacity, label: swatch.label }]),
    ),
    defaults: Object.fromEntries(Object.entries(GLASSES_DEFAULT_COLOURS).map(([kind, c]) => [kind, { frame: c.frame, lens: c.lens }])),
  };
}

/** The file's text, exactly as written — so a check can compare it byte for byte. */
export function glassesFitText(fit: GlassesFit): string {
  return `${JSON.stringify(fit, null, 2)}\n`;
}

export const GLASSES_FIT_FILE = new URL('../../art/blend/glasses_fit.json', import.meta.url);
