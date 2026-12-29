import { Bone, BufferAttribute, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, Skeleton, SkinnedMesh, Sphere, SphereGeometry, Uint16BufferAttribute, Vector3, type BufferGeometry, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { TAU, lerp, smoothstep } from '../../core/mathUtils';
import { modelPart } from '../../core/modelFile';
import spaceAlienUrl from '../assets/spaceAlien.glb?later&url';
import { FACE_FILL_INSET, type Expression } from '../style/faces';
import { readGlbParts, type GlbPart } from '../style/glb';
import { GLOW, disposeTree, markShared, solid, toonMaterial } from '../style/materials';
import { sharedBakedFace } from '../style/sharedFace';
import { SPACE_ALIEN_COLOURS } from './spaceAlienColours';

/**
 * **The alien of the Space Ferris Wheel, sitting up out of its flying saucer** —
 * modelled in Sculta (`art/sculta/space_alien.sculta`, `pnpm run
 * sculpt:space-alien`), and made to wave.
 *
 * Jim, 29 December 2026: *"The flying saucer alien when in space doesn't actually
 * wave to you"*. The one before it held its near arm inside its own body, in the
 * saucer up to its eyes. This one has nothing before it, and its arms are part of
 * its suit: one skin on bones, so that no joint can open.
 *
 * Its middle is the root's, and it faces `+Z`. Four draws: the saucer, its lamps,
 * the alien and its head, whose own skin its face is painted on.
 */

type Part = keyof typeof SPACE_ALIEN_COLOURS;
/**
 * **Its model, fetched after the park has opened**: nobody meets it before the
 * wheel is up in space (`FerrisWheelRide.ts`) or a book has it in a picture.
 * Loaded before {@link createSpaceAlien}, or that throws.
 */
export const SPACE_ALIEN_GLB = modelPart('the alien in space', spaceAlienUrl);

/** How much light of its own it has: up there is only starlight to see it by. */
const SHINE = 0.8;
/** From the saucer's middle up to the middle of the whole of it, metres. */
const MIDDLE = 1.35;
/** Where the bones are, in the model's own metres; the arms' are for the left one. */
const HIP = 0.2;
const NECK = 1.4;
const SHOULDER = { x: 0.42, y: 1.14 } as const;
const ELBOW = 1.12;
const WRIST = 1.78;
const FEELERS = [{ x: -0.24, tip: -0.6 }, { x: 0.24, tip: 0.74 }] as const;
const FEELER_FOOT = 2.8;

const Joint = { body: 0, head: 1, feelers: 2, arms: 4 } as const;
/** Bones to an arm. */
const ARM = 3;

/** How far round and how far down the head the face goes, radians. */
const FACE_ROUND = 1.95;
const FACE_DOWN = 1.75;

function shape(file: ReadonlyMap<string, GlbPart>, name: Part): BufferGeometry {
  const part = file.get(name);
  if (!part) throw new Error(`spaceAlien: spaceAlien.glb has no part '${name}': run \`pnpm run sculpt:space-alien\``);
  const geometry = part.geometry.clone();
  for (const attribute of Object.keys(geometry.attributes)) if (attribute !== 'position' && attribute !== 'normal') geometry.deleteAttribute(attribute);
  return geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
}

/** The other arm's. */
function mirrored(geometry: BufferGeometry): BufferGeometry {
  const other = geometry.clone().scale(-1, 1, 1);
  const index = other.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b] = [index.getX(i), index.getX(i + 1)];
    index.setX(i, b);
    index.setX(i + 1, a);
  }
  return other;
}

function painted(geometry: BufferGeometry, part: Part): BufferGeometry {
  const { r, g, b } = new Color(SPACE_ALIEN_COLOURS[part]);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([r, g, b], i * 3);
  return geometry.setAttribute('color', new BufferAttribute(colours, 3));
}

function joined(parts: readonly BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries([...parts], false);
  if (!whole) throw new Error('spaceAlien: its parts would not join');
  return whole;
}

/** Which bones carry the point at `x`, `y` of `part`, and how much each: up to three, and all of it. */
function carriedBy(part: Part, x: number, y: number): [bone: number, share: number][] {
  if (part === 'ears') return [[Joint.head, 1]];
  if (part === 'stalks' || part === 'bobbles') {
    const one = x < 0 ? 0 : 1;
    const { x: foot, tip } = FEELERS[one];
    const along = part === 'bobbles' ? 1 : smoothstep(0, 1, (x - foot) / (tip - foot));
    return [[Joint.head, 1 - along], [Joint.feelers + one, along]];
  }
  if (part === 'collar') return [[Joint.body, 0.5], [Joint.head, 0.5]];
  const out = Math.abs(x);
  const first = Joint.arms + (x > 0 ? 0 : ARM);
  // Its cuff hides where the hand turns in the sleeve.
  if (part === 'hand') return [[first + 2, 1]];
  if (part === 'cuff') return [[first + 1, 1]];
  // Under the arm it is all body, however far out.
  const arm = smoothstep(0.28, 0.66, out) * smoothstep(0.66, 0.92, y); // flat-ok: the model's own frame
  const fore = smoothstep(ELBOW - 0.26, ELBOW + 0.26, out);
  return [[Joint.body, 1 - arm], [first, arm * (1 - fore)], [first + 1, arm * fore]];
}

function boned(geometry: BufferGeometry, part: Part): BufferGeometry {
  const position = geometry.getAttribute('position');
  const bones = new Uint16Array(position.count * 4);
  const shares = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i += 1) {
    carriedBy(part, position.getX(i), position.getY(i)).forEach(([bone, share], k) => {
      bones[i * 4 + k] = bone;
      shares[i * 4 + k] = share;
    });
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(shares, 4));
  return painted(geometry, part);
}

/** The head with its face on its own skin: a triangle wholly in the window shows the picture, and any other its plain corner. */
function headWithFace(whole: BufferGeometry): BufferGeometry {
  const head = whole.toNonIndexed();
  head.computeBoundingBox();
  const middle = head.boundingBox!.getCenter(new Vector3());
  const half = head.boundingBox!.getSize(new Vector3()).multiplyScalar(0.5);
  const position = head.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  const at = new Vector3();
  for (let t = 0; t < position.count; t += 3) {
    const corners = [0, 1, 2].map((k) => {
      at.fromBufferAttribute(position, t + k).sub(middle).divide(half).normalize();
      return [0.5 + Math.atan2(at.x, at.z) / FACE_ROUND, 0.5 + Math.asin(at.y) / FACE_DOWN] as const; // flat-ok: the head's own frame
    });
    // The picture's edge is plain skin (`FACE_FILL_INSET`), so past it by less than a triangle is no matter.
    if (corners.some(([u, v]) => u < 0 || u > 1 || v < 0 || v > 1)) continue;
    corners.forEach(([u, v], k) => uv.set([FACE_FILL_INSET + (1 - 2 * FACE_FILL_INSET) * u, FACE_FILL_INSET + (1 - 2 * FACE_FILL_INSET) * v], (t + k) * 2));
  }
  head.setAttribute('uv', new BufferAttribute(uv, 2));
  return head.translate(0, -NECK, 0);
}

/** What every one of them is drawn from: made once. */
let kit: { readonly saucer: BufferGeometry; readonly figure: BufferGeometry; readonly head: BufferGeometry; readonly lamp: BufferGeometry } | null = null;
function shapes(): NonNullable<typeof kit> {
  if (kit) return kit;
  if (!SPACE_ALIEN_GLB.loaded) throw new Error('spaceAlien: made before SPACE_ALIEN_GLB was loaded');
  const file = readGlbParts(SPACE_ALIEN_GLB.loaded.bytes());
  const of = (name: Part): BufferGeometry => shape(file, name);
  const hand = of('hand');
  const cuff = of('cuff');
  const figure: [BufferGeometry, Part][] = [[of('suit'), 'suit'], [of('collar'), 'collar'], [cuff, 'cuff'], [mirrored(cuff), 'cuff'], [hand, 'hand'], [mirrored(hand), 'hand'], [of('ears'), 'ears'], [of('stalks'), 'stalks'], [of('bobbles'), 'bobbles']];
  kit = {
    saucer: joined((['hull', 'belly', 'lip'] as const).map((part) => painted(of(part), part))),
    figure: joined(figure.map(([geometry, part]) => boned(geometry, part))),
    head: headWithFace(of('head')),
    // Their undersides are in the saucer.
    lamp: new SphereGeometry(0.15, 10, 4, 0, TAU, 0, Math.PI * 0.62),
  };
  // Wherever its arms are.
  kit.figure.boundingSphere = new Sphere(new Vector3(0, 1.7, 0), 3.1); // flat-ok: the model's own frame
  for (const geometry of Object.values(kit)) markShared(geometry);
  return kit;
}

const LAMPS = 9;

export interface SpaceAlien {
  /** Its middle. Turn it to face whoever it waves to. */
  readonly root: Group;
  /** The hand it waves with: its middle, for whoever would watch it. */
  readonly hand: Object3D;
  setExpression(name: Expression): void;
  /**
   * How it sits at `time`. `greeting`: how far its arm is up to wave, 0 to 1.
   * `joy`: how much bigger and happier it waves for being waved at, with both
   * arms. `beat`: how far on the wave is, radians.
   */
  pose(time: number, greeting: number, joy: number, beat: number): void;
  dispose(): void;
}

export function createSpaceAlien(): SpaceAlien {
  const { saucer, figure, head, lamp } = shapes();
  const root = new Group();
  /** All of it, about the saucer's middle. */
  const ship = new Group();
  root.add(ship);

  const paint = toonMaterial(0xffffff, { vertexColors: true, glow: SHINE });
  const hull = solid(new Mesh(saucer, paint));
  hull.name = 'alien-saucer';
  ship.add(hull);

  const lamps = new InstancedMesh(lamp, toonMaterial(PALETTE.markerLemon, { glow: GLOW }), LAMPS);
  lamps.name = 'alien-lamps';
  ship.add(lamps);

  // --- its bones, each where it is in the model as it was made ---------------------
  const bones: Bone[] = [];
  const bone = (parent: Object3D, x: number, y: number, from: { x: number; y: number }): Bone => {
    const made = new Bone();
    made.position.set(x - from.x, y - from.y, 0);
    parent.add(made);
    bones.push(made);
    return made;
  };
  const seat = { x: 0, y: HIP };
  const neck = { x: 0, y: NECK };
  const body = bone(ship, 0, HIP, { x: 0, y: 0 });
  const headBone = bone(body, 0, NECK, seat);
  const feelers = FEELERS.map(({ x }) => bone(headBone, x, FEELER_FOOT, neck));
  const arms = ([1, -1] as const).map((side) => {
    const at = (x: number): { x: number; y: number } => ({ x: side * x, y: SHOULDER.y });
    const upper = bone(body, side * SHOULDER.x, SHOULDER.y, seat);
    const fore = bone(upper, side * ELBOW, SHOULDER.y, at(SHOULDER.x));
    return { side, upper, fore, wrist: bone(fore, side * WRIST, SHOULDER.y, at(ELBOW)) };
  });

  const skin = solid(new SkinnedMesh(figure, paint));
  skin.name = 'alien-figure';
  // Bounded by hand (`shapes`): its own would be taken once, from one pose.
  skin.boundingSphere = figure.boundingSphere!.clone();
  ship.add(skin);
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones);
  skin.bind(skeleton);

  const face = sharedBakedFace('spaceAlien', SPACE_ALIEN_COLOURS.head, {
    size: 512,
    eyeY: 0.45,
    eyeGap: 0.5,
    eyeW: 0.14,
    eyeH: 0.19,
    mouth: 'bigSmile',
    mouthW: 0.125,
    mouthDrop: 0.27,
    blush: PALETTE.markerPink,
    blushR: 0.085,
    iris: PALETTE.markerLilac,
  });
  const skull = solid(new Mesh(head, face.material));
  face.applyTo(skull);
  face.material.defines = { ...face.material.defines, TOON_GLOW: '' };
  face.material.emissive.setScalar(SHINE);
  skull.name = 'alien-head';
  headBone.add(skull);

  const hand = new Group();
  hand.name = 'alien-hand';
  hand.position.set(0.35, 0, 0);
  arms[0]!.wrist.add(hand);

  const lampAt = new Matrix4();
  return {
    root,
    hand,
    setExpression: (name) => face.setExpression(name),
    pose(time, greeting, joy, beat) {
      const swing = Math.sin(beat);
      const waving = Math.max(greeting, joy);
      // The saucer rocks as it floats, and dances when it is waved at.
      ship.rotation.set(Math.cos(time * 0.7) * 0.04, 0, Math.sin(time * 0.9) * 0.05 + swing * (0.02 * greeting + 0.05 * joy));
      ship.position.y = -MIDDLE + Math.sin(time * 1.3) * 0.05 + Math.abs(swing) * 0.16 * joy;
      // Its whole body goes with the arm, and its head the other way.
      body.rotation.set(0.03, 0, swing * (0.06 * waving + 0.05 * joy));
      body.position.y = HIP + Math.sin(time * 2.2) * 0.02;
      headBone.rotation.set(0.04 - 0.1 * joy, 0.05 * waving, 0.08 * greeting * (1 - joy) - swing * (0.08 * waving + 0.08 * joy));
      feelers.forEach((feeler, i) => {
        feeler.rotation.set(Math.sin(time * 2.6 + i * 1.7) * 0.1, 0, Math.sin(beat - 0.9 - i * 0.5) * (0.1 * waving + 0.22 * joy));
      });
      for (const { side, upper, fore, wrist } of arms) {
        // The far one joins in for joy; till then it lies along the saucer.
        const up = side > 0 ? waving : joy;
        const rest = Math.sin(time * 1.2) * 0.04;
        upper.rotation.set(0, -side * lerp(0.45, 0.2 + 0.2 * joy, up), side * lerp(-0.62 + rest, lerp(0.32, 0.66, joy) + swing * lerp(0.12, 0.17, joy), up));
        // Forward as well, so that the hand goes by before its ear and not behind it; and never as far in as its face.
        fore.rotation.set((0.42 + 0.2 * joy) * up, 0, side * lerp(0.22, lerp(0.44, 0.02, joy) + swing * lerp(0.56, 0.6, joy), up));
        // The hand comes after the arm, as a loose one does.
        wrist.rotation.z = side * lerp(0.1, Math.sin(beat - 0.8) * lerp(0.26, 0.32, joy), up);
      }
      for (let i = 0; i < LAMPS; i += 1) {
        const round = ((i + 0.5) / LAMPS) * TAU;
        const size = 0.95 + 0.16 * Math.sin(time * 4 - round * 2);
        lampAt.makeScale(size, size, size).setPosition(Math.sin(round) * 1.5, 0.27, Math.cos(round) * 1.5);
        lamps.setMatrixAt(i, lampAt);
      }
      lamps.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      skeleton.dispose();
      lamps.dispose();
      disposeTree(root);
    },
  };
}
