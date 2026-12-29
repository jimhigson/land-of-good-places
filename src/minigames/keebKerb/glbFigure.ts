import {
  type Bone,
  BufferAttribute,
  type BufferGeometry,
  Color,
  Euler,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  type Object3D,
  Quaternion,
  SkinnedMesh,
  type Texture,
  Vector3,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import PERSONAS from '../../art/assets/keebKerbPersonas.json' with { type: 'json' };
import { toonMaterial } from '../../art/style/materials';
import { inkedAsOne } from '../../core/inkLook';
import { PALETTE } from '../../core/palette';
import type { Ability } from './abilities';
import { EarChain, type EarBody, type EarDrive, type EarTuning, sinkInto } from './earChain';
import { KEEB_KERB_MOTION as MOTION, type KeebKerbExpression, type KeebKerbFigure, type KeebKerbPalette, type KeebKerbPose, type KeebKerbRig } from './figure';
import type { KeebKerbAsset } from './glbAsset';
import { KEEB_KERB_LOOK as LOOK, QUARTERS } from './look';
import { type KeebKerbMouth, MOUTH_MORPH, mouthOf } from './mouth';

/**
 * **Keeb-Kerb as the 3D Artist made her**: the figure built from
 * `keebKerb.glb` (the game's hero) or `keebKerbLow.glb` (the pet), posed
 * through the same {@link KeebKerbPose} as the primitive figure in
 * `figure.ts`, which stays for the keychain charm.
 *
 * Everything the file does not carry is here, and nothing the file carries is
 * copied: the nodes, joints, morphs, atlas layout, faces and each look's rest
 * pose are read from the file and from `keebKerbPersonas.json`, which the
 * Artist's export writes beside it (`art/blend/KEEB_KERB_CONTRACT.md`). Here:
 *
 * - **Colour**: every vertex carries a slot key (COLOR_0); the figure decodes
 *   each to its nearest slot once and paints the slot, so a power repaints her
 *   with one pass over a colour buffer and no new material.
 * - **Face**: the eyes and the mouth each sample the atlas through their own
 *   copy of it, moved a whole cell to show a frame. The expression table says
 *   which frames, and how puffed the cheeks are (a morph).
 * - **Ears**: the ragdoll (`earChain.ts`) on the file's own four-bone chain,
 *   springing to the look's rest shape, which arches out over the shoulder
 *   and then hangs.
 * - **Ink**: inverted hulls, skinned and morphed with what they outline.
 */

/** A copy power's look, or none. */
type Look = Ability | 'base';

interface Persona {
  readonly expression: string;
  readonly lift: number;
  readonly coils: boolean;
  readonly bodyScale: readonly number[];
  readonly ears: { readonly L: readonly number[]; readonly R: readonly number[] };
  readonly quaternions: Readonly<Record<string, readonly number[]>>;
}

interface Face {
  readonly eyes: string;
  readonly mouth: string;
  readonly cheekPuff: number;
  readonly inhale: number;
  readonly blink: string;
}

/** The runtime tables, typed by what this file reads of them. */
const TABLES = PERSONAS as unknown as {
  readonly atlas: { readonly cols: number; readonly rows: number };
  readonly eyeFrames: Readonly<Record<string, number>>;
  readonly mouthFrames: Readonly<Record<string, number>>;
  readonly expressions: Readonly<Record<string, Face>>;
  readonly coilRestHeight: number;
  readonly personas: Readonly<Record<Look, Persona>>;
  readonly slots: Readonly<Record<string, readonly number[]>>;
  readonly accents: Readonly<Record<Ability, Readonly<Record<string, string>>>>;
  readonly earClearance: { readonly root: number; readonly clear: number };
};

/** Ears: the figure's index 0 is her right (-X), 1 her left. */
const EAR_SIDES = ['R', 'L'] as const;
/**
 * Body widths of ear, from its pivot, that grow out of the head, and the
 * clearance every ear surface past that keeps outside it: the Artist's, as the
 * build proves the hinge against them (the export refuses to write the file
 * without both, positive).
 */
const EAR_ROOT = positive(TABLES.earClearance?.root, 'earClearance.root');
/** Body widths every ear surface past {@link EAR_ROOT} keeps outside the head. */
const EAR_CLEAR = positive(TABLES.earClearance?.clear, 'earClearance.clear');

function positive(value: number | undefined, name: string): number {
  if (typeof value !== 'number' || !(value > 0)) throw new Error(`keebKerbPersonas.json: ${name} is ${String(value)}, not a positive number of body widths`);
  return value;
}
/** Ink thickness, body widths: round the body and ears, and round the smaller rigid parts. */
/** How much bigger she gets puffed up, and how far she rises. */
const PUFF_RISE = 0.12;

export interface KeebKerbGlbOptions {
  /** Ink outlines. Default true. */
  readonly outlines?: boolean;
  /** Ragdoll ears, with the game's numbers; omitted, the ears point where the pose aims them. */
  readonly earPhysics?: EarTuning;
}

export interface KeebKerbGlbFigure extends KeebKerbFigure {
  readonly rig: KeebKerbRig;
  /** Where his mouth is, for what goes into it. */
  readonly mouth: KeebKerbMouth;
}

/** How wide breathing in opens his mouth. */
const BREATH_OPENS = 0.7;
/**
 * How wide the real mouth starts, for each painted one it takes over from: about
 * as wide as that is painted, so nothing jumps. The rest start as thin as a smile.
 */
const PAINTED_OPEN: Readonly<Record<string, number>> = { openGrin: 0.16, wideOpenGrin: 0.12, hugeGrin: 0.22, smallO: 0.09, bigO: 0.18, teeth: 0.1 };
const PAINTED_SHUT = 0.045;
/** The atlas's mouth cell with only his cheeks in it, under the real mouth. */
export const NO_PAINTED_MOUTH = 11;

export function createKeebKerbGlbFigure(asset: KeebKerbAsset, options: KeebKerbGlbOptions = {}): KeebKerbGlbFigure {
  const model = cloneSkinned(asset.scene) as Group;
  model.updateMatrixWorld(true);
  const node = (name: string): Object3D => {
    const found = model.getObjectByName(name);
    if (!found) throw new Error(`keebKerb glb: no node '${name}' in the ${asset.kind} file`);
    return found;
  };
  const maybe = (name: string): Object3D | null => model.getObjectByName(name) ?? null;

  // ---- the frame: root → sized (body widths to metres) → turn → the file
  const root = new Group();
  root.name = 'keebKerb';
  const sized = new Group();
  root.add(sized);
  const turn = new Group();
  sized.add(turn);
  turn.add(model);

  const bodyBone = node('body') as Bone;
  const middleBone = node('middle') as Bone;
  const middleY = middleBone.position.y;
  // Rigid parts hang where the contract says, keeping where they are.
  const onMiddle = ['keebKerb-arm-L', 'keebKerb-arm-R', 'keebKerb-sprout', 'keebKerb-crown'];
  for (const name of onMiddle) middleBone.attach(node(name));
  const handR = node('keebKerb-hand-R');
  const items = new Map<Ability, Object3D[]>();
  for (const look of ['bubble', 'spark', 'leaf', 'boing'] as const) {
    const parts = [maybe(`keebKerb-item-${look}`), look === 'bubble' ? maybe('keebKerb-item-bubble-film') : null].filter((one): one is Object3D => one !== null);
    for (const part of parts) handR.attach(part);
    items.set(look, parts);
  }
  const coils = (['L', 'R'] as const).map((side) => {
    const coil = maybe(`keebKerb-coil-${side}-boing`);
    if (coil) node(`keebKerb-sole-${side}`).attach(coil);
    return coil;
  });
  const flower = maybe('keebKerb-flower-leaf');
  if (flower) node('keebKerb-sprout-tip').attach(flower);
  const arms = { L: node('keebKerb-arm-L'), R: node('keebKerb-arm-R') };
  const boots = [node('keebKerb-boot-R'), node('keebKerb-boot-L')];
  const sprout = node('keebKerb-sprout');
  const crown = new Group();
  node('keebKerb-crown').add(crown);
  const body = new Group();
  bodyBone.add(body);

  // ---- materials, colour and the face
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const own = <T extends Material>(made: T): T => {
    materials.push(made);
    return made;
  };
  const slotNames = Object.keys(TABLES.slots);
  const slotKeys = slotNames.map((name) => TABLES.slots[name]!);
  /** Each painted mesh: its slot per vertex, decoded once, and the colours it is painted. */
  const painted: { readonly slot: Uint8Array; readonly colours: BufferAttribute; readonly mesh: Mesh }[] = [];
  const toon = (map: Texture | null): MeshToonMaterial => {
    const made = own(toonMaterial(0xffffff, { vertexColors: true }));
    if (map) made.map = map;
    return made;
  };
  const frameMap = (): Texture | null => {
    if (!asset.atlas) return null;
    const copy = asset.atlas.clone();
    textures.push(copy);
    return copy;
  };
  const eyeMap = frameMap();
  const mouthMap = frameMap();
  const plainMaterial = toon(null);
  const eyesMaterial = toon(eyeMap);
  const mouthMaterial = toon(mouthMap);
  const film = own(toonMaterial(0xffffff, { vertexColors: true, transparent: true, opacity: 0.45 }));
  // Named as the file names them, so a check (or a developer) can find them.
  plainMaterial.name = 'keebKerb-toon';
  eyesMaterial.name = 'keebKerb-eyes';
  mouthMaterial.name = 'keebKerb-mouth';
  film.name = 'keebKerb-film';
  const skinned: SkinnedMesh[] = [];
  const meshes: Mesh[] = [];
  model.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  for (const mesh of meshes) {
    const was = mesh.material as Material;
    const geometry = (mesh.geometry as BufferGeometry).clone();
    geometries.push(geometry);
    mesh.geometry = geometry;
    mesh.material = was.name === 'keebKerb-eyes' ? eyesMaterial : was.name === 'keebKerb-mouth' ? mouthMaterial : mesh.name.includes('film') ? film : plainMaterial;
    mesh.frustumCulled = false;
    if (mesh instanceof SkinnedMesh) skinned.push(mesh);
    const keys = geometry.getAttribute('color');
    if (keys && slotKeys.length > 0) {
      const slot = new Uint8Array(keys.count);
      for (let i = 0; i < keys.count; i++) {
        let best = 0;
        let bestDistance = Infinity;
        for (const [k, key] of slotKeys.entries()) {
          const d = (keys.getX(i) - key[0]!) ** 2 + (keys.getY(i) - key[1]!) ** 2 + (keys.getZ(i) - key[2]!) ** 2;
          if (d < bestDistance) {
            bestDistance = d;
            best = k;
          }
        }
        slot[i] = best;
      }
      const colours = new BufferAttribute(new Float32Array(keys.count * 3), 3);
      geometry.setAttribute('color', colours);
      painted.push({ slot, colours, mesh });
    }
  }

  // His face is in two halves only to show a picture of each: no line where they meet.
  inkedAsOne(meshes.filter((mesh) => mesh.material === eyesMaterial || mesh.material === mouthMaterial));

  const show = (mesh: Object3D | null, visible: boolean): void => {
    if (!mesh) return;
    mesh.visible = visible;
  };

  // ---- morphs: cheekPuff, inhale and mouthOpen, on every skinned mesh, found by name
  const morphs = skinned
    .map((mesh) => ({ influences: mesh.morphTargetInfluences, cheeks: mesh.morphTargetDictionary?.['cheekPuff'], inhale: mesh.morphTargetDictionary?.['inhale'], mouth: mesh.morphTargetDictionary?.[MOUTH_MORPH] }))
    .filter((one): one is { influences: number[]; cheeks: number; inhale: number; mouth: number } => !!one.influences && one.cheeks !== undefined && one.inhale !== undefined && one.mouth !== undefined);

  // ---- the body, for the ears to stay out of: its outline in `middle`'s frame
  const bodyMeshes = skinned.filter((mesh) => mesh.parent?.name === 'keebKerb-body' || mesh.name.startsWith('keebKerb-body'));
  const earBody = ((): EarBody => {
    const bands = new Map<number, number>();
    const v = new Vector3();
    for (const mesh of bodyMeshes) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        const k = Math.round((v.y - middleY) / 0.01); // flat-ok: the model's own bind space, heights up her body
        bands.set(k, Math.max(bands.get(k) ?? 0, Math.hypot(v.x, v.z)));
      }
    }
    // Round as he is: a height with only a corner of his face at it is no waist.
    const keys: number[] = [];
    for (const k of [...bands.keys()].sort((a, b) => a - b)) {
      while (keys.length > 1) {
        const [a, b] = [keys.at(-2)!, keys.at(-1)!];
        if ((bands.get(b)! - bands.get(a)!) * (k - a) > (bands.get(k)! - bands.get(a)!) * (b - a)) break;
        keys.pop();
      }
      keys.push(k);
    }
    return { heights: keys.map((k) => k * 0.01), radii: keys.map((k) => bands.get(k)!) };
  })();

  // ---- the ears: each a chain of the file's joints, root to tip
  const scratchV = new Vector3();
  const earJoints = EAR_SIDES.map((side) => [0, 1, 2, 3, 'tip'].map((k) => node(`ear-${side}-${k}`) as Bone));
  /** Unit, in the root's (and at rest every joint's) own axes: each segment's direction as modelled. */
  const earBind = earJoints.map((joints) => joints.slice(1).map((child) => child.position.clone().normalize()));
  const earLengths = earJoints.map((joints) => joints.slice(1).map((child) => child.position.length()));
  const earLength = earLengths[0]!.reduce((sum, length) => sum + length, 0);
  const ragdoll = options.earPhysics ?? null;
  const earChains = ragdoll ? EAR_SIDES.map((_, index) => new EarChain(earLengths[index]!, earBody, -EAR_CLEAR, index === 0 ? -1 : 1)) : [];
  /**
   * Each ear mesh's shape about its chain of joints, past its root, as
   * modelled: each segment's width (the way it is widest, and half of it) and
   * the ear's thickness across that. The chain keeps the line through its
   * joints the thickness and the contract's 1 cm out of her, and each
   * segment's edges as far, so the ear's surface stays out whichever way it
   * turns (a coil's round, so its "edges" are two sides of the round).
   */
  const earShapes = new Map<Object3D, { readonly across: readonly Vector3[]; readonly half: readonly number[]; readonly thick: number }>();
  {
    const along = new Vector3();
    const v = new Vector3();
    const off = new Vector3();
    for (const [index, side] of EAR_SIDES.entries()) {
      const spine = earJoints[index]!.map((joint) => joint.getWorldPosition(new Vector3()));
      const segments = spine.length - 1;
      for (const name of [`keebKerb-ear-${side}`, `keebKerb-ear-${side}-spark`, `keebKerb-ear-${side}-leaf`, `keebKerb-ear-${side}-boing`]) {
        const mesh = maybe(name);
        if (!(mesh instanceof Mesh)) continue;
        const position = (mesh.geometry as BufferGeometry).getAttribute('position');
        // Each vertex past the root: its segment, and its offset square to it.
        const offsets: { k: number; o: Vector3 }[] = [];
        for (let i = 0; i < position.count; i++) {
          v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          if (v.distanceTo(spine[0]!) <= EAR_ROOT) continue;
          let best = Infinity;
          let bestK = 0;
          for (let k = 0; k < segments; k++) {
            const a = spine[k]!;
            const ab = along.copy(spine[k + 1]!).sub(a);
            const t = Math.max(0, Math.min(1, ab.dot(scratchV.copy(v).sub(a)) / Math.max(ab.lengthSq(), 1e-12)));
            const d = scratchV.copy(a).addScaledVector(ab, t).distanceTo(v);
            if (d < best) {
              best = d;
              bestK = k;
              off.copy(v).sub(scratchV);
            }
          }
          offsets.push({ k: bestK, o: off.clone() });
        }
        const across = Array.from({ length: segments }, () => new Vector3());
        const half = new Array<number>(segments).fill(0);
        for (const { k, o } of offsets) if (o.length() > across[k]!.length()) across[k]!.copy(o);
        for (const way of across) if (way.lengthSq() > 0) way.normalize();
        let thick = 0;
        for (const { k, o } of offsets) {
          const width = o.dot(across[k]!);
          half[k] = Math.max(half[k]!, Math.abs(width));
          thick = Math.max(thick, off.copy(o).addScaledVector(across[k]!, -width).length());
        }
        earShapes.set(mesh, { across, half, thick });
      }
    }
  }
  const wornShapes: (ReturnType<typeof earShapes.get> | undefined)[] = [undefined, undefined];
  const earMeshes = (look: Look): (Object3D | null)[] =>
    EAR_SIDES.map((side) => (look === 'spark' || look === 'leaf' || look === 'boing' ? maybe(`keebKerb-ear-${side}-${look}`) : maybe(`keebKerb-ear-${side}`)));

  // ---- the look she wears
  let look: Look = 'base';
  let persona = TABLES.personas.base;
  let palette: KeebKerbPalette | null = null;
  const approved: KeebKerbPalette = {
    quarters: LOOK.quarters,
    ear: LOOK.bodyShade,
    earInner: LOOK.earInner,
    boot: LOOK.boot,
    cuff: LOOK.bootCuff,
  };
  const colour = new Color();
  const slotColour = (name: string, with_: KeebKerbPalette): number => {
    const quarter = (QUARTERS as readonly string[]).indexOf(name);
    if (quarter >= 0) return with_.quarters[quarter]!;
    switch (name) {
      case 'ear':
        return with_.ear;
      case 'earInner':
        return with_.earInner;
      case 'boot':
        return with_.boot;
      case 'cuff':
        return with_.cuff;
      case 'stem':
        return LOOK.sproutStem;
      case 'leaf':
        return LOOK.sproutLeaf;
      case 'paw':
        return LOOK.face;
      case 'face':
        // White: the atlas shows unmultiplied.
        return 0xffffff;
      case 'mouth':
        return LOOK.mouth;
      case 'tongue':
        return LOOK.tongue;
      case 'accentA':
      case 'accentB':
      case 'accentC':
      case 'film': {
        // A power's own things are its accents, named in the house palette.
        // They are only on that power's own meshes (its item, flower or
        // springs), hidden while she wears none: unseen, so the ears' colour.
        if (look === 'base') return with_.ear;
        const named = TABLES.accents[look][name];
        const value = named === undefined ? undefined : (PALETTE as Readonly<Record<string, number>>)[named];
        if (value === undefined) throw new Error(`keebKerbPersonas.json: ${look}'s ${name} is ${named === undefined ? 'missing' : `'${named}', which PALETTE does not name`}`);
        return value;
      }
      default:
        throw new Error(`keebKerbPersonas.json: slot '${name}' has no colour in glbFigure`);
    }
  };
  const repaint = (): void => {
    const with_ = palette ?? approved;
    const linear = slotNames.map((name) => colour.setHex(slotColour(name, with_)).toArray() as [number, number, number]);
    for (const { slot, colours } of painted) {
      const array = colours.array as Float32Array;
      for (let i = 0; i < slot.length; i++) {
        const rgb = linear[slot[i]!]!;
        array[i * 3] = rgb[0];
        array[i * 3 + 1] = rgb[1];
        array[i * 3 + 2] = rgb[2];
      }
      colours.needsUpdate = true;
    }
  };
  const quaternion = (name: string, out: Quaternion): Quaternion => {
    const q = persona.quaternions[name];
    return q ? out.set(q[0]!, q[1]!, q[2]!, q[3]!) : out.identity();
  };
  /** Sets the ears' rest, for the margin and for figures without a ragdoll. */
  const earRestTurn = (index: number, extra: number, droop: number, out: Quaternion): Quaternion => {
    const side = EAR_SIDES[index]!;
    const [raise, back] = persona.ears[side];
    const sign = side === 'L' ? 1 : -1;
    return out.setFromEuler(earEuler.set(back! * (1 - droop), 0, sign * (raise! * (1 - droop) + extra), 'XYZ'));
  };
  const earEuler = new Euler();

  const wearLook = (ability: Ability | null): void => {
    look = ability ?? 'base';
    persona = TABLES.personas[look];
    const worn = earMeshes(look);
    for (const [index, mesh] of worn.entries()) wornShapes[index] = mesh ? earShapes.get(mesh) : undefined;
    for (const candidate of ['base', 'spark', 'leaf', 'boing'] as const) {
      for (const mesh of earMeshes(candidate)) show(mesh, worn.includes(mesh));
    }
    for (const coil of coils) show(coil, persona.coils);
    show(flower, look === 'leaf');
    for (const [power, parts] of items) for (const part of parts) show(part, power === look);
    quaternion('keebKerb-arm-L', arms.L.quaternion);
    quaternion('keebKerb-arm-R', arms.R.quaternion);
    for (const parts of items.values()) for (const part of parts) quaternion('itemInHandR', part.quaternion);
    repaint();
    if (ragdoll) fitEarMargins();
  };

  // ---- the ears' margin for this look: let the chain in as far as keeps the
  // ear's surface the contract's 1 cm out, never further in than it rests.
  const scratch = new Vector3();
  const earPoint = new Vector3();
  const earAcross = new Vector3();
  const earEdge = new Vector3();
  const toMiddle = new Matrix4();
  const restTurn = new Quaternion();
  const turned = new Quaternion();
  const swingTo = new Quaternion();
  const unturn = new Quaternion();
  const swingStep = new Quaternion();
  const restDirections = earBind.map((bind) => bind.map(() => new Vector3()));
  /** Each ear's segments' widths, turned to the look's rest each frame. */
  const rims = earBind.map((bind) => bind.map(() => ({ across: new Vector3(), half: 0 })));
  const directions = earBind.map((bind) => bind.map(() => new Vector3()));
  /** Turns each ear joint so segment k points along `out[k]` (middle's frame), with the rest turn's twist. */
  const setEarJoints = (index: number, rest: Quaternion, out: readonly Vector3[]): void => {
    const joints = earJoints[index]!;
    const bind = earBind[index]!;
    turned.identity();
    for (let k = 0; k < out.length; k++) {
      // Where segment k would point with its parent's turn and its own rest
      // (identity past the root), and the least swing from there to `out[k]`.
      const restOfThis = k === 0 ? rest : unturn.identity();
      const global = swingTo.copy(turned).multiply(restOfThis);
      scratch.copy(bind[k]!).applyQuaternion(global);
      global.premultiply(swingStep.setFromUnitVectors(scratch.normalize(), out[k]!));
      // Local to its parent: the parent's turn undone.
      joints[k]!.quaternion.copy(turned).invert().multiply(global);
      turned.copy(global);
    }
  };
  const fitEarMargins = (): void => {
    model.updateMatrixWorld(true);
    toMiddle.copy(middleBone.matrixWorld).invert();
    const worn = earMeshes(look);
    for (const [index, chain] of earChains.entries()) {
      earRestTurn(index, 0, 0, restTurn);
      const rest = restDirections[index]!;
      for (const [k, bind] of earBind[index]!.entries()) rest[k]!.copy(bind).applyQuaternion(restTurn);
      setEarJoints(index, restTurn, rest);
      model.updateMatrixWorld(true);
      // How far out the chain's joints are at rest: never ask for more.
      const joints = earJoints[index]!;
      let centre = -Infinity;
      for (const joint of joints.slice(1)) centre = Math.max(centre, sinkInto(scratch.setFromMatrixPosition(joint.matrixWorld).applyMatrix4(toMiddle), earBody));
      const shape = worn[index] ? earShapes.get(worn[index]!) : undefined;
      chain.margin = Math.min(EAR_CLEAR + (shape?.thick ?? 0), -centre);
      // Its edges: the contract's 1 cm, or as close as they rest if closer.
      let edge = -Infinity;
      if (shape) {
        for (let k = 1; k < rest.length; k++) {
          const a = earPoint.setFromMatrixPosition(joints[k]!.matrixWorld).applyMatrix4(toMiddle);
          const b = scratch.setFromMatrixPosition(joints[k + 1]!.matrixWorld).applyMatrix4(toMiddle);
          const across = earAcross.copy(shape.across[k]!).applyQuaternion(restTurn);
          for (const share of [0.5, 1]) {
            for (const sign of [-1, 1]) {
              edge = Math.max(edge, sinkInto(earEdge.copy(a).lerp(b, share).addScaledVector(across, sign * shape.half[k]!), earBody));
            }
          }
        }
      }
      chain.edgeMargin = Math.min(EAR_CLEAR, -edge);
    }
  };

  // ---- posing
  let turnedBy = 0;
  /** How wide his mouth is open. */
  let opened = 0;
  let blinkIn: number = MOTION.blinkGapMin;
  let blinkLeft = 0;
  let seed = 0x2f6b9a1d;
  const earDown = new Vector3();
  const earWind = new Vector3();
  const nodTurn = new Quaternion();
  const xAxis = new Vector3(1, 0, 0);
  const cell = (frame: number, map: Texture | null): void => {
    if (!map) return;
    map.offset.set((frame % TABLES.atlas.cols) / TABLES.atlas.cols, Math.floor(frame / TABLES.atlas.cols) / TABLES.atlas.rows);
  };

  const rig: KeebKerbRig = {
    authored: true,
    wearLook,
    frame: sized,
    body,
    middle: middleY,
    height: Math.max(...earBody.heights) + middleY,
    ears: earJoints.map((joints) => joints[0]!),
    earLength,
    earAt(index: number, distance: number): { readonly joint: Object3D; readonly y: number } {
      const joints = earJoints[index] ?? earJoints[0]!;
      const lengths = earLengths[index] ?? earLengths[0]!;
      let start = 0;
      for (let k = 0; k < lengths.length; k++) {
        if (distance <= start + lengths[k]! || k === lengths.length - 1) return { joint: joints[k]!, y: -(distance - start) };
        start += lengths[k]!;
      }
      return { joint: joints[0]!, y: -distance };
    },
    boots,
    sprout,
    plainEars(visible: boolean): void {
      // The file's looks carry their own ears; a look decides (wearLook).
      void visible;
    },
    paint(next: KeebKerbPalette | null): void {
      palette = next;
      repaint();
    },
    ink(colourOrNull: number | null): void {
      void colourOrNull;
    },
  };

  const figure: KeebKerbGlbFigure = {
    root,
    crown,
    rig,
    mouth: mouthOf(middleBone, () => opened),
    setSize(width: number): void {
      sized.scale.setScalar(width);
    },
    pose(pose: KeebKerbPose): void {
      const time = pose.time ?? 0;
      const walk = pose.walk ?? 0;
      const onGround = pose.onGround ?? true;
      const stride = onGround ? Math.max(0, Math.min(1, pose.stride ?? 1)) : 0;
      const puff = pose.puff ?? 0;
      const open = pose.inhale ?? 0;
      const fullness = pose.full ?? 0;
      const dt = Math.min(Math.max(pose.dt ?? 0, 0), 1 / 20);

      const facingTurn = (pose.facing ?? 0) * MOTION.turn;
      turnedBy = ragdoll && dt > 0 ? turnedBy + (facingTurn - turnedBy) * (1 - Math.exp(-dt / MOTION.turnEase)) : facingTurn;
      turn.rotation.y = turnedBy;

      // The body: the look's stretch, squashed, puffed and breathing, lifted
      // on Boing's springs as they squash.
      const puffed = 1 + (LOOK.shape.puffScale - 1) * puff;
      const breathe = onGround ? Math.sin(time * 3) * 0.02 : 0;
      const squash = (pose.squash ?? 0) * 0.16;
      const scale = persona.bodyScale;
      bodyBone.scale.set(
        scale[0]! * puffed * (1 + squash + fullness * 0.14),
        scale[1]! * puffed * (1 - squash + breathe - fullness * 0.05),
        scale[2]! * puffed * (1 + squash * 0.5 + fullness * 0.1),
      );
      const coil = Math.max(0.55, Math.min(1, pose.coil ?? 1));
      const lift = persona.lift + (persona.coils ? TABLES.coilRestHeight * coil : 0);
      bodyBone.position.y = lift + puff * PUFF_RISE;
      for (const one of coils) if (one) one.scale.y = coil;
      for (const [index, boot] of boots.entries()) {
        boot.position.y = lift + (stride === 0 ? 0 : Math.max(0, Math.sin(walk * Math.PI * 2 + index * Math.PI)) * 0.1 * stride);
      }
      middleBone.quaternion.copy(nodTurn.setFromAxisAngle(xAxis, pose.nod ?? 0));
      sprout.rotation.z = Math.sin(time * 2.4) * 0.12 - (pose.facing ?? 0) * 0.1;

      // The face: the expression's frames, its blink, and the morphs.
      const expression: KeebKerbExpression | 'inhaling' = open > 0.3 ? 'inhaling' : (pose.expression ?? 'calm');
      const face = TABLES.expressions[expression] ?? TABLES.expressions.calm!;
      let blinking = 0;
      if (dt > 0) {
        blinkIn -= dt;
        if (blinkIn <= 0) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          blinkIn = MOTION.blinkGapMin + (seed / 0x100000000) * MOTION.blinkGapSpread;
          blinkLeft = MOTION.blinkTime;
        }
        if (blinkLeft > 0) {
          blinkLeft = Math.max(0, blinkLeft - dt);
          blinking = Math.sin((1 - blinkLeft / MOTION.blinkTime) * Math.PI);
        }
      }
      const shut = Math.max(pose.blink ?? 0, blinking) > 0.5;
      cell(TABLES.eyeFrames[shut ? face.blink : face.eyes] ?? 0, eyeMap);
      const grinning = (pose.grin ?? 0) > 0.5 && (face.mouth === 'smile' || face.mouth === 'smallSmile');
      // His mouth: painted while it is shut, and the real one once it opens.
      const wide = Math.max(0, Math.min(1, Math.max(pose.mouthOpen ?? 0, open * BREATH_OPENS)));
      const drawn = grinning ? 'wideGrin' : face.mouth;
      const least = PAINTED_OPEN[drawn] ?? PAINTED_SHUT;
      opened = wide > 0 ? least + (1 - least) * wide : 0;
      cell(opened > 0 ? NO_PAINTED_MOUTH : (TABLES.mouthFrames[drawn] ?? 0), mouthMap);
      const cheeks = Math.max(face.cheekPuff, fullness);
      for (const one of morphs) {
        one.influences[one.cheeks] = cheeks;
        // The pucker of a breath, which gives way as his mouth really opens.
        one.influences[one.inhale] = Math.max(face.inhale, open) * (1 - opened);
        one.influences[one.mouth] = opened;
      }

      // The ears: where the look rests them, lifted by the pose, then the ragdoll.
      const flop = Math.max(-1, Math.min(1, -(pose.vy ?? 0) / 10));
      const droop = Math.max(0, Math.min(1, pose.earDroop ?? 0));
      if (ragdoll) {
        middleBone.updateWorldMatrix(true, false);
        const metres = Math.cbrt(Math.abs(sized.matrixWorld.determinant()));
        if (root.parent) earDown.setFromMatrixColumn(root.parent.matrixWorld, 1).normalize().negate();
        else earDown.set(0, -1, 0); // flat-ok: a figure in no scene at all has only the world's own down
        for (const [index, chain] of earChains.entries()) {
          const swing = stride === 0 ? 0 : Math.sin(walk * Math.PI * 2 + index) * 0.12 * stride;
          const extra = (dt > 0 ? 0 : flop * 0.5) + puff * 0.45 + (pose.earRaise?.[index] ?? 0) + (index === 1 ? swing : -swing);
          earRestTurn(index, extra, droop, restTurn);
          const rest = restDirections[index]!;
          for (const [k, bind] of earBind[index]!.entries()) rest[k]!.copy(bind).applyQuaternion(restTurn);
          const shape = wornShapes[index];
          for (const [k, rim] of rims[index]!.entries()) {
            rim.half = shape?.half[k] ?? 0;
            if (shape) rim.across.copy(shape.across[k]!).applyQuaternion(restTurn);
          }
          const side = index === 0 ? -1 : 1;
          earWind.set(-side * 0.4, 0.2, 1).normalize().multiplyScalar(open * ragdoll.earInhaleWind);
          const drive: EarDrive = {
            frame: middleBone.matrixWorld,
            anchor: earJoints[index]![0]!.position,
            rest: rest[0]!,
            bends: rest,
            rims: rims[index]!,
            scale: metres,
            down: earDown,
            holds: true,
            stiffness: pose.earStiffness ?? 1,
            drag: pose.earDrag ?? 1,
            wind: earWind,
            reach: earLengths[index]![0]!,
          };
          if (dt > 0) chain.advance(dt, drive, ragdoll);
          else chain.settle(drive);
          chain.directions(drive, directions[index]!);
          setEarJoints(index, restTurn, directions[index]!);
        }
      } else {
        for (const index of [0, 1]) {
          const swing = stride === 0 ? 0 : Math.sin(walk * Math.PI * 2 + index) * 0.12 * stride;
          const extra = flop * 0.5 + puff * 0.45 + (pose.earRaise?.[index] ?? 0) + (index === 1 ? swing : -swing);
          earJoints[index]![0]!.quaternion.copy(earRestTurn(index, extra, droop, restTurn));
          for (const joint of earJoints[index]!.slice(1)) joint.quaternion.identity();
        }
      }
    },
    dispose(): void {
      for (const made of geometries) made.dispose();
      for (const made of materials) made.dispose();
      for (const made of textures) made.dispose();
      // Each clone has skeletons of its own, and a skeleton keeps its bones in
      // a texture the renderer makes the first time it draws: one per skin,
      // left behind on every visit unless freed here. (Its ink shares it.)
      for (const skeleton of new Set(skinned.map((mesh) => mesh.skeleton))) skeleton.dispose();
    },
  };
  wearLook(null);
  figure.pose({});
  return figure;
}
