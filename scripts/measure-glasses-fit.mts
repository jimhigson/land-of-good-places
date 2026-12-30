/**
 * **Do the glasses actually sit on the face they are worn on?**
 *
 * ```
 * pnpm run check:glasses-fit
 * ```
 *
 * Builds the real kid and the real, shipped pairs (`createGlasses` on the
 * packed `glasses.glb`) and measures them together — never the rule that
 * placed them — on every hair style and under every hat.
 *
 * 1. **The head's numbers are current.** `glasses_constants.sculta` is the head
 *    the pairs were made for, measured off `createKid()`
 *    (`scripts/lib/glassesFit.mts`). If the kid has changed since, run
 *    `pnpm run sculpt:glasses`.
 * 2. **Worn on the face.** The two lenses together span a sane share of the
 *    bare head, the pair is centred on `kid.glassesAnchor`, nothing of it is in
 *    her skin and its arms pass over her ears.
 * 3. **Down over her eyes.** From a camera level with her and from the game's,
 *    the bottom of the rim is clearly below the bottom of her painted eyes, the
 *    lower half of each eye is all seen through a lens and most of the rest,
 *    and no eye shows over the top of the frame, which her fringe does not bury.
 * 4. **The arms never poke out.** Behind the lenses, every vertex of the frame
 *    is either under the hair and hat (a ray out from the
 *    skull's middle meets their surface beyond it) or where neither is (the
 *    ray meets nothing) — never on the outside of a hair or a hat it should be
 *    under. Every `HAIR_STYLES` entry × no hat and every `HAT_KINDS` entry the
 *    style lets her wear × every kind.
 */
import '../scripts/headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { BackSide, InstancedMesh, Matrix4, Mesh, Vector3, type BufferAttribute, type Object3D } from 'three';
import { createKid } from '../src/art/models/kid.ts';
import { HAT_KINDS } from '../src/art/models/hats.ts';
import { anyHat } from './lib/lateModels.mts';
import { HAIR_STYLES } from '../src/art/models/hair.ts';
import { createGlasses, GLASSES_KINDS, type GlassesKind } from '../src/art/models/glasses.ts';
import { GLASSES_CONSTANTS_FILE, glassesConstantsText, measureGlassesFit } from './lib/glassesFit.mts';

const failures: string[] = [];

// --- 1. the head's numbers ------------------------------------------------------

const fit = measureGlassesFit();
const current = readFileSync(GLASSES_CONSTANTS_FILE, 'utf8') === glassesConstantsText(fit);
if (!current) {
  failures.push(
    'art/sculta/glasses_constants.sculta no longer matches the kid: the glasses were made for a head that has changed. ' +
      'Run `pnpm run sculpt:glasses` and commit what it writes.',
  );
}
console.log(`the head they were made for: ${current ? 'current' : 'STALE'}`);

// --- geometry helpers ---------------------------------------------------------

/** Every triangle of the drawn `meshes` (both sides), as 9 floats each, in `frame`'s space. */
function triangles(meshes: readonly Mesh[], frame: Object3D): Float64Array {
  frame.updateMatrixWorld(true);
  const toFrame = new Matrix4().copy(frame.matrixWorld).invert();
  const out: number[] = [];
  const m = new Matrix4();
  const instance = new Matrix4();
  const p = new Vector3();
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const copies = mesh instanceof InstancedMesh ? mesh.count : 1;
    for (let c = 0; c < copies; c += 1) {
      m.copy(mesh.matrixWorld);
      if (mesh instanceof InstancedMesh) {
        mesh.getMatrixAt(c, instance);
        m.multiply(instance);
      }
      m.premultiply(toFrame);
      for (let i = 0; i < count; i += 1) {
        p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(m);
        out.push(p.x, p.y, p.z);
      }
    }
  }
  return Float64Array.from(out);
}

/** Every vertex of `meshes` in `frame`'s space. */
function vertices(meshes: readonly Mesh[], frame: Object3D): Vector3[] {
  frame.updateMatrixWorld(true);
  const toFrame = new Matrix4().copy(frame.matrixWorld).invert();
  const out: Vector3[] = [];
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    const m = new Matrix4().multiplyMatrices(toFrame, mesh.matrixWorld);
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i += 1) out.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(m));
  }
  return out;
}

/** The distances along a ray at which it crosses `tris` (Möller–Trumbore, both faces). */
function crossings(tris: Float64Array, o: Vector3, d: Vector3): number[] {
  const hits: number[] = [];
  for (let k = 0; k < tris.length; k += 9) {
    const e1x = tris[k + 3]! - tris[k]!;
    const e1y = tris[k + 4]! - tris[k + 1]!;
    const e1z = tris[k + 5]! - tris[k + 2]!;
    const e2x = tris[k + 6]! - tris[k]!;
    const e2y = tris[k + 7]! - tris[k + 1]!;
    const e2z = tris[k + 8]! - tris[k + 2]!;
    const px = d.y * e2z - d.z * e2y;
    const py = d.z * e2x - d.x * e2z;
    const pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = o.x - tris[k]!;
    const ty = o.y - tris[k + 1]!;
    const tz = o.z - tris[k + 2]!;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0) hits.push(t);
  }
  return hits;
}

/** The meshes under `root` a camera actually draws as surface: visible, not an ink hull. */
function surfaces(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    // An inverted hull is drawn only where it rims the silhouette: it hides nothing behind it.
    if (materials.every((material) => material.side === BackSide)) return;
    out.push(object);
  });
  return out;
}

// --- 2. worn on the face, 3. eyes through glass -------------------------------

/** The two lenses together, as a share of the bare head's width (hair hidden, ears in). */
const MIN_SPAN = 0.5;
const MAX_SPAN = 0.78;
/** A symmetric pair parented with no offset has nothing that could move it sideways. */
const MAX_CENTRE_DRIFT = 0.01;
/** How far below the bottom of her eyes the bottom of the rim must be, as each camera sees it, in metres. */
const MIN_RIM_BELOW_EYES = 0.03;
/** How much of her eyes' upper halves a rim or a brow bar may hide, as the game's camera sees it from above. */
const MAX_UPPER_HIDDEN = 0.5;
/** The least room between any of the pair and her skin, in metres. */
const SKIN_CLEARANCE = 0.006;

const kid = createKid();
for (const part of kid.hairParts) part.mesh.visible = false;
const anchor = kid.glassesAnchor;
const headPoints = vertices(surfaces(kid.head), anchor);
const headSpan = Math.max(...headPoints.map((p) => p.x)) - Math.min(...headPoints.map((p) => p.x));
console.log(`kid: bare head ${headSpan.toFixed(3)} m across, ear to ear\n`);

const vector = (p: readonly number[]): Vector3 => new Vector3(p[0], p[1], p[2]);
const views = { level: vector(fit.views.level), game: vector(fit.views.game) };
const [skullMiddle, skullRadii] = [vector(fit.skull.centre), vector(fit.skull.radii)];
/** How far off her skin a point is, out from the middle of her head. */
const offSkin = (p: Vector3): number => {
  const from = p.clone().sub(skullMiddle);
  return from.length() * (1 - 1 / from.clone().divide(skullRadii).length());
};
/** Her eyes' rims: `kidEyeOutline` goes round from the outer corner by way of the top, so the first half of each is its upper half. */
const upperEyes = fit.eyes.outlines.flatMap((eye) => eye.slice(0, eye.length / 2)).map(vector);
const lowerEyes = fit.eyes.outlines.flatMap((eye) => eye.slice(eye.length / 2)).map(vector);
const eyePoints = [...upperEyes, ...lowerEyes];
const eyeReach = [Math.min(...eyePoints.map((p) => Math.abs(p.x))), Math.max(...eyePoints.map((p) => Math.abs(p.x)))] as const;

interface Pair {
  readonly kind: GlassesKind;
  /** Frame vertices behind the lenses: the arms, and the end pieces back to the temple. */
  readonly behind: Vector3[];
  /** Where the lenses' backs are, along z. */
  readonly lensBack: number;
  /** The rim and brow bar in front of her face. */
  readonly front: Vector3[];
}
const pairs: Pair[] = [];

console.log(`${'glasses'.padEnd(11)} ${'span'.padStart(5)} ${'centreX'.padStart(8)} ${'off skin'.padStart(9)}   bottom of the rim below the bottom of her eyes; eyes seen through glass, lower and upper halves`);
for (const kind of GLASSES_KINDS) {
  const glasses = createGlasses(kind);
  anchor.add(glasses.root);
  const frameMesh = glasses.root.getObjectByName(`glasses.${kind}.frame`) as Mesh | undefined;
  const lensMesh = glasses.root.getObjectByName(`glasses.${kind}.lens`) as Mesh | undefined;
  if (!frameMesh || !lensMesh) {
    failures.push(`${kind}: createGlasses built no frame or lens mesh — the checks below would measure nothing`);
    anchor.remove(glasses.root);
    continue;
  }

  const lens = vertices([lensMesh], anchor);
  const all = vertices([frameMesh, lensMesh], anchor);
  const span = (Math.max(...lens.map((p) => p.x)) - Math.min(...lens.map((p) => p.x))) / headSpan;
  const centreX = (Math.max(...all.map((p) => p.x)) + Math.min(...all.map((p) => p.x))) / 2;
  const skin = Math.min(...all.map(offSkin));
  if (span < MIN_SPAN || span > MAX_SPAN) failures.push(`${kind}: its lenses span ${span.toFixed(2)}× the head; a pair runs ${MIN_SPAN}–${MAX_SPAN}×`);
  if (Math.abs(centreX) > MAX_CENTRE_DRIFT) failures.push(`${kind}: centred ${(centreX * 1000).toFixed(1)} mm off the anchor — not worn straight`);
  if (!(skin >= SKIN_CLEARANCE)) failures.push(`${kind}: comes ${(skin * 1000).toFixed(1)} mm off her skin; it needs ${SKIN_CLEARANCE * 1000} mm`);
  const ear = fit.ears[1]!;
  const overEar = Math.min(...all.filter((p) => p.x > 0 && p.z > ear.min[2]! && p.z < ear.max[2]!).map((p) => p.y)) - ear.max[1]!;
  if (!(overEar > 0 && overEar < 0.05)) failures.push(`${kind}: its arms pass ${(overEar * 1000).toFixed(0)} mm over the tops of her ears; they should rest on them`);

  const lensBack = Math.min(...lens.map((p) => p.z));
  const glass = triangles([lensMesh], anchor);
  const blockers = triangles([frameMesh], anchor);
  const seen: string[] = [];
  // The rim in front of her eyes: not the arms, not the bridge.
  const rim = vertices([frameMesh], anchor).filter((p) => p.z > lensBack - 0.05 && Math.abs(p.x) > eyeReach[0] && Math.abs(p.x) < eyeReach[1]);
  for (const [name, view] of Object.entries(views)) {
    // How high up the picture a point is, to a camera that way.
    const up = view.clone().cross(new Vector3(1, 0, 0));
    const heights = (points: readonly Vector3[]): number[] => points.map((p) => p.dot(up));
    const below = Math.min(...heights(eyePoints)) - Math.min(...heights(rim));
    const above = Math.max(...heights(rim)) - Math.max(...heights(eyePoints));
    if (!(below >= MIN_RIM_BELOW_EYES)) failures.push(`${kind}: seen ${name}, the bottom of its rim is ${(below * 100).toFixed(1)} cm below the bottom of her eyes; it should be ${MIN_RIM_BELOW_EYES * 100} cm or more`);
    if (!(above >= 0)) failures.push(`${kind}: seen ${name}, her eyes show ${(-above * 100).toFixed(1)} cm over the top of its frame`);
    const through = (points: readonly Vector3[]): number =>
      points.filter((p) => crossings(glass, p, view).length > 0 && crossings(blockers, p, view).length === 0).length;
    const [lower, upper] = [through(lowerEyes), through(upperEyes)];
    seen.push(`${name} ${(below * 100).toFixed(1)} cm, ${lower}/${lowerEyes.length} ${upper}/${upperEyes.length}`);
    if (lower < lowerEyes.length) failures.push(`${kind}: seen ${name}, ${lowerEyes.length - lower} of ${lowerEyes.length} points round the lower half of her eyes are not seen through a lens`);
    if (upper < upperEyes.length * (1 - MAX_UPPER_HIDDEN)) failures.push(`${kind}: seen ${name}, ${upperEyes.length - upper} of ${upperEyes.length} points round the upper half of her eyes are not seen through a lens`);
  }
  console.log(
    `${kind.padEnd(11)} ${span.toFixed(2).padStart(5)} ${(centreX * 1000).toFixed(1).padStart(6)}mm ${(skin * 1000).toFixed(1).padStart(7)}mm   ${seen.join('; ')}`,
  );

  pairs.push({ kind, lensBack, front: vertices([frameMesh], anchor).filter((p) => p.z > lensBack - 0.02), behind: vertices([frameMesh], anchor).filter((p) => p.z < lensBack) });
  anchor.remove(glasses.root);
}

// --- 4. the arms under every hair style and every hat --------------------------

const skullCentre = skullMiddle;

/** Below this much proud of a surface, a vertex counts as on it rather than through it. */
const SKIN_TOLERANCE = 0.001;
/**
 * How far round from a vertex (radians, out from the skull's middle) hair has
 * to carry on in every direction for the vertex to be in the hair's interior
 * rather than at its edge — about 2 cm at the arm. An arm showing just past a
 * hairline or round an ear's cut-out is how real glasses look.
 */
const EDGE_REACH = 0.03;

/** One occluder (a hair style or a hat) as seen from the skull's middle through each arm vertex. */
class Cover {
  readonly before = new Map<GlassesKind, Uint8Array>();
  readonly after = new Map<GlassesKind, Uint8Array>();
  private readonly around = new Map<GlassesKind, Int8Array>();
  private readonly tris: Float64Array;

  constructor(tris: Float64Array, measured: readonly Omit<Pair, 'lensBack' | 'front'>[] = pairs) {
    this.tris = tris;
    const dir = new Vector3();
    for (const { kind, behind } of measured) {
      const before = new Uint8Array(behind.length);
      const after = new Uint8Array(behind.length);
      behind.forEach((p, i) => {
        dir.subVectors(p, skullCentre);
        const reach = dir.length();
        dir.divideScalar(reach);
        for (const t of crossings(tris, skullCentre, dir)) {
          if (t < reach - SKIN_TOLERANCE) before[i] = 1;
          else after[i] = 1;
        }
      });
      this.before.set(kind, before);
      this.after.set(kind, after);
      this.around.set(kind, new Int8Array(behind.length).fill(-1));
    }
  }

  /** Which of four rays {@link EDGE_REACH} round the vertex meet this occluder, as a 4-bit mask — worked out on first ask. */
  aroundMask(kind: GlassesKind, i: number, p: Vector3): number {
    const cache = this.around.get(kind)!;
    if (cache[i]! >= 0) return cache[i]!;
    const dir = p.clone().sub(skullCentre).normalize();
    // flat-ok: the kid's own head frame (`glassesAnchor`), where +y is her head's up, not the planet's
    const side = new Vector3(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(side).normalize();
    let mask = 0;
    [side, side.clone().negate(), up, up.clone().negate()].forEach((offset, bit) => {
      const ray = dir.clone().addScaledVector(offset, Math.tan(EDGE_REACH)).normalize();
      if (crossings(this.tris, skullCentre, ray).length > 0) mask |= 1 << bit;
    });
    cache[i] = mask;
    return mask;
  }
}

const hatCover = new Map<string, Cover>();
for (const hat of HAT_KINDS) {
  const wearer = createKid();
  const asset = anyHat(hat);
  wearer.hatAnchor.add(asset.root);
  hatCover.set(hat, new Cover(triangles(surfaces(asset.root), wearer.glassesAnchor)));
}

/** How far behind the lenses' own backs an arm starts, in metres: the hinge. Before that it is the frame's front, in front of her face. */
const HINGE_BACK = 0.05;
/** Each pair's arm: its vertices behind the hinge. */
const arms = new Map<GlassesKind, boolean[]>(
  pairs.map(({ kind, behind, lensBack }) => [kind, behind.map((p) => p.z < lensBack - HINGE_BACK)]),
);

/**
 * **An arm pokes out where it is outside a hair or hat surface that carries on
 * all round it.** Under the hair is hidden, as real glasses' arms are; past a
 * hairline or round an ear, with no hair over it, it simply shows. Only behind
 * the hinge: the frame front and its end pieces are in front of her face.
 */
function pokesOut(kind: GlassesKind, behind: readonly Vector3[], covers: readonly Cover[]): number {
  const arm = arms.get(kind)!;
  let poked = 0;
  behind.forEach((p, i) => {
    if (!arm[i]) return;
    if (covers.some((c) => c.after.get(kind)![i])) return;
    if (!covers.some((c) => c.before.get(kind)![i])) return;
    let mask = 0;
    for (const c of covers) mask |= c.aroundMask(kind, i, p);
    if (mask === 0b1111) poked += 1;
  });
  return poked;
}

/** How much of a frame's front a fringe may cover: a lock over it, not a brow bar lost in the hair. */
const MAX_IN_FRINGE = 0.12;
const AHEAD = new Vector3(0, 0, 1);
let mostInFringe = 0;
let combinations = 0;
const pokes: string[] = [];
for (const style of HAIR_STYLES) {
  const wearer = createKid({ hairStyle: style });
  const hair = new Cover(triangles(wearer.hairParts.flatMap((part) => surfaces(part.mesh)), wearer.glassesAnchor));
  const locks = triangles(wearer.hairParts.flatMap((part) => surfaces(part.mesh)), wearer.glassesAnchor);
  for (const { kind, front } of pairs) {
    const hidden = front.filter((p) => crossings(locks, p, AHEAD).length > 0).length / front.length;
    mostInFringe = Math.max(mostInFringe, hidden);
    if (hidden > MAX_IN_FRINGE) failures.push(`${kind} on ${style}: ${(hidden * 100).toFixed(0)}% of the front of its frame is in the hair; no more than ${MAX_IN_FRINGE * 100}% may be`);
  }
  const hats: (string | null)[] = [null, ...(wearer.hairHidesHat ? [] : HAT_KINDS)];
  for (const hat of hats) {
    for (const { kind, behind } of pairs) {
      combinations += 1;
      const poked = pokesOut(kind, behind, hat ? [hair, hatCover.get(hat)!] : [hair]);
      if (poked > 0) pokes.push(`${kind} on ${style}${hat ? ` under the ${hat} hat` : ''}: ${poked} arm vertices poke out of the ${hat ? 'hair or hat' : 'hair'}`);
    }
  }
}

// **Controls**, every run: an instrument that cannot see a poke is worse than
// none. The same arms pushed this far further out from the skull, under the
// long hair (which covers both sides of her head), must all be caught; and
// her eye outlines moved this far sideways, off the lenses, must not be seen
// through glass.
const CONTROL_PUSH = 0.12;
const CONTROL_SHIFT = 0.6;
{
  const wearer = createKid({ hairStyle: 'long' });
  const tris = triangles(wearer.hairParts.flatMap((part) => surfaces(part.mesh)), wearer.glassesAnchor);
  for (const { kind, behind } of pairs) {
    const arm = arms.get(kind)!;
    const pushed = behind.map((p, i) => (arm[i] ? p.clone().sub(skullCentre).setLength(p.distanceTo(skullCentre) + CONTROL_PUSH).add(skullCentre) : p));
    const control = new Cover(tris, [{ kind, behind: pushed }]);
    const caught = pokesOut(kind, pushed, [control]);
    console.error(`control: ${kind}'s arms pushed ${CONTROL_PUSH} m out under long hair — ${caught} arm vertices caught poking out`);
    if (caught === 0) failures.push(`control: ${kind}'s arms pushed ${CONTROL_PUSH} m out through long hair were not caught — the arm check cannot see a poke`);
  }
  const glassKind = pairs[0]?.kind;
  if (glassKind) {
    const g = createGlasses(glassKind);
    anchor.add(g.root);
    const glass = triangles([g.root.getObjectByName(`glasses.${glassKind}.lens`) as Mesh], anchor);
    anchor.remove(g.root);
    const seen = eyePoints.filter((p) => crossings(glass, p.clone().setX(p.x + Math.sign(p.x) * CONTROL_SHIFT), views.level).length > 0).length;
    console.error(`control: her eyes moved ${CONTROL_SHIFT} m out to the sides — ${seen} of ${eyePoints.length} points still behind a ${glassKind} lens`);
    if (seen > 0) failures.push(`control: eye points ${CONTROL_SHIFT} m off the lenses were still "seen through glass" — the eye check cannot fail`);
  }
}

console.log(
  `\narms: ${pairs.map((p) => `${p.kind} ${arms.get(p.kind)!.filter(Boolean).length}`).join(', ')} vertices behind the hinges; ` +
    `${combinations} hair × hat × kind combinations, ${pokes.length} poking out; at most ${(mostInFringe * 100).toFixed(0)}% of a frame's front in the hair`,
);
if (pairs.some((p) => !arms.get(p.kind)!.some(Boolean))) failures.push('a pair has no vertices behind its hinges: the arm check asserts nothing');
failures.push(...pokes);

if (failures.length > 0) {
  console.error(`\nglasses fit: ${failures.length} problem(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\nglasses fit: all ${GLASSES_KINDS.length} pairs sit on her face, her eyes show through them, and no arm pokes out.`);
}
