/**
 * **Do the glasses actually sit on the face they are worn on?**
 *
 * ```
 * pnpm run check:glasses-fit
 * ```
 *
 * Builds the real kid and the real, shipped pairs (`createGlasses` on the
 * packed `glassesGlb.ts`) and measures them together — never the rule that
 * placed them. `art/blend/glasses_build.py` proves its own fit as it builds;
 * this proves the bytes the game actually draws, on every hair style and under
 * every hat, which Blender cannot see.
 *
 * 1. **The fit file is current.** `glasses_fit.json` is the head the pairs were
 *    built for, measured off `createKid()` (`scripts/lib/glassesFit.mts`). If
 *    the kid has changed since, the glasses fit a head that is gone: re-run
 *    `pnpm run blend:glasses`.
 * 2. **Worn on the face.** The two lenses together span a sane share of the
 *    bare head, the pair is centred on `kid.glassesAnchor`, and the lenses'
 *    middle is at the eyes' height.
 * 3. **Her eyes show through glass.** Every point round each painted eye,
 *    looked at straight on and from the game's camera, is seen through a lens
 *    and not hidden by the frame or its ink line.
 * 4. **The arms never poke out.** Behind the lenses, every vertex of the frame
 *    and of its ink hull is either under the hair and hat (a ray out from the
 *    skull's middle meets their surface beyond it) or where neither is (the
 *    ray meets nothing) — never on the outside of a hair or a hat it should be
 *    under. Every `HAIR_STYLES` entry × no hat and every `HAT_KINDS` entry the
 *    style lets her wear × every kind.
 */
import '../scripts/headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { BackSide, InstancedMesh, Matrix4, Mesh, Vector3, type BufferAttribute, type Object3D } from 'three';
import { createKid } from '../src/art/models/kid.ts';
import { createHat, HAT_KINDS } from '../src/art/models/hats.ts';
import { HAIR_STYLES } from '../src/art/models/hair.ts';
import { createGlasses, GLASSES_GLB, GLASSES_KINDS, type GlassesKind } from '../src/art/models/glasses.ts';
import * as glassesGlb from '../src/art/assets/glassesGlb.ts';
import { GLASSES_FIT_FILE, glassesFitText, measureGlassesFit } from './lib/glassesFit.mts';

GLASSES_GLB.provide(glassesGlb);

const failures: string[] = [];

// --- 1. the fit file ----------------------------------------------------------

const fit = measureGlassesFit();
const fresh = glassesFitText(fit);
const onDisk = readFileSync(GLASSES_FIT_FILE, 'utf8');
if (onDisk !== fresh) {
  failures.push(
    'art/blend/glasses_fit.json no longer matches the kid: the glasses were built for a head that has changed. ' +
      'Run `pnpm run blend:glasses` and commit what it writes.',
  );
}
console.log(`fit file: ${onDisk === fresh ? 'current' : 'STALE'}`);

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
/** How far the lenses' middle may sit from the eyes' own height, in metres. */
const MAX_LENS_OFFSET = 0.05;

const kid = createKid();
for (const part of kid.hairParts) part.mesh.visible = false;
const anchor = kid.glassesAnchor;
const headPoints = vertices(surfaces(kid.head), anchor);
const headSpan = Math.max(...headPoints.map((p) => p.x)) - Math.min(...headPoints.map((p) => p.x));
console.log(`kid: bare head ${headSpan.toFixed(3)} m across, ear to ear\n`);

const views = {
  front: new Vector3(0, 0, 1),
  game: new Vector3(...(fit.gameView as [number, number, number])).normalize(),
};
const eyePoints = fit.eyes.outlines.flat().map((p) => new Vector3(p[0], p[1], p[2]));

interface Pair {
  readonly kind: GlassesKind;
  /** Frame and ink-hull vertices behind the lenses: the arms, and the end pieces back to the temple. */
  readonly behind: Vector3[];
}
const pairs: Pair[] = [];

console.log(`${'glasses'.padEnd(11)} ${'span'.padStart(5)} ${'centreX'.padStart(8)} ${'eyeY off'.padStart(9)}   eyes through glass (front, game)`);
for (const kind of GLASSES_KINDS) {
  const glasses = createGlasses(kind);
  anchor.add(glasses.root);
  const frameMesh = glasses.root.getObjectByName(`glasses.${kind}.frame`) as Mesh | undefined;
  const lensMesh = glasses.root.getObjectByName(`glasses.${kind}.lens`) as Mesh | undefined;
  const inkMesh = glasses.root.getObjectByName(`glasses.${kind}.ink`) as Mesh | undefined;
  if (!frameMesh || !lensMesh || !inkMesh) {
    failures.push(`${kind}: createGlasses built no frame, lens or ink mesh — the checks below would measure nothing`);
    anchor.remove(glasses.root);
    continue;
  }

  const lens = vertices([lensMesh], anchor);
  const all = vertices([frameMesh, lensMesh], anchor);
  const span = (Math.max(...lens.map((p) => p.x)) - Math.min(...lens.map((p) => p.x))) / headSpan;
  const centreX = (Math.max(...all.map((p) => p.x)) + Math.min(...all.map((p) => p.x))) / 2;
  const lensY = (Math.max(...lens.map((p) => p.y)) + Math.min(...lens.map((p) => p.y))) / 2;
  if (span < MIN_SPAN || span > MAX_SPAN) failures.push(`${kind}: its lenses span ${span.toFixed(2)}× the head; a pair runs ${MIN_SPAN}–${MAX_SPAN}×`);
  if (Math.abs(centreX) > MAX_CENTRE_DRIFT) failures.push(`${kind}: centred ${(centreX * 1000).toFixed(1)} mm off the anchor — not worn straight`);
  if (Math.abs(lensY) > MAX_LENS_OFFSET) failures.push(`${kind}: its lenses' middle is ${(lensY * 1000).toFixed(0)} mm off the eyes' height`);

  const glass = triangles([lensMesh], anchor);
  const blockers = triangles([frameMesh, inkMesh], anchor);
  const seen: string[] = [];
  for (const [name, view] of Object.entries(views)) {
    let through = 0;
    for (const p of eyePoints) {
      const behindGlass = crossings(glass, p, view).length > 0;
      const blocked = crossings(blockers, p, view).length > 0;
      if (behindGlass && !blocked) through += 1;
    }
    seen.push(`${through}/${eyePoints.length}`);
    if (through < eyePoints.length) {
      failures.push(`${kind}: seen ${name}, ${eyePoints.length - through} of ${eyePoints.length} points round her eyes are not seen through a lens`);
    }
  }
  console.log(
    `${kind.padEnd(11)} ${span.toFixed(2).padStart(5)} ${(centreX * 1000).toFixed(1).padStart(6)}mm ${(lensY * 1000).toFixed(1).padStart(7)}mm   ${seen.join(', ')}`,
  );

  const lensBack = Math.min(...lens.map((p) => p.z));
  pairs.push({ kind, behind: vertices([frameMesh, inkMesh], anchor).filter((p) => p.z < lensBack) });
  anchor.remove(glasses.root);
}

// --- 4. the arms under every hair style and every hat --------------------------

const skullCentre = new Vector3(...(fit.skull.centre as [number, number, number]));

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

  constructor(tris: Float64Array, measured: readonly Pair[] = pairs) {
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
  const asset = createHat(hat);
  wearer.hatAnchor.add(asset.root);
  hatCover.set(hat, new Cover(triangles(surfaces(asset.root), wearer.glassesAnchor)));
}

/**
 * Where each pair's arms start: the hinges `glasses_build.py` built, read back
 * rather than guessed from the mesh. The file also carries each frame's vertex
 * count, matched here against the shipped bytes, so a stale file cannot
 * quietly judge the wrong stretch of a rebuilt pair.
 */
const builtArms = JSON.parse(readFileSync(new URL('../art/blend/glasses_arms.json', import.meta.url), 'utf8')) as Record<
  GlassesKind,
  { hinge: [number, number, number]; frameVertices: number }
>;

/** How far round the head, in radians from straight ahead, a point is — the same either side. */
const around = (p: Vector3): number => Math.atan2(Math.abs(p.x - skullCentre.x), p.z - skullCentre.z);

/** Each pair's arm: its vertices further round the head than the hinge. */
const arms = new Map<GlassesKind, boolean[]>(
  pairs.map(({ kind, behind }) => {
    const hinge = around(new Vector3(...builtArms[kind].hinge));
    return [kind, behind.map((p) => around(p) > hinge)];
  }),
);
for (const { kind } of pairs) {
  const frameMesh = (() => {
    const g = createGlasses(kind);
    return g.root.getObjectByName(`glasses.${kind}.frame`) as Mesh;
  })();
  const shipped = frameMesh.geometry.getAttribute('position').count;
  if (shipped !== builtArms[kind].frameVertices) {
    failures.push(
      `${kind}: glasses_arms.json describes a ${builtArms[kind].frameVertices}-vertex frame, the shipped one has ${shipped} — run \`pnpm run blend:glasses\``,
    );
  }
}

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

let combinations = 0;
const pokes: string[] = [];
for (const style of HAIR_STYLES) {
  const wearer = createKid({ hairStyle: style });
  const hair = new Cover(triangles(wearer.hairParts.flatMap((part) => surfaces(part.mesh)), wearer.glassesAnchor));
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
    const seen = eyePoints.filter((p) => crossings(glass, p.clone().setX(p.x + Math.sign(p.x) * CONTROL_SHIFT), views.front).length > 0).length;
    console.error(`control: her eyes moved ${CONTROL_SHIFT} m out to the sides — ${seen} of ${eyePoints.length} points still behind a ${glassKind} lens`);
    if (seen > 0) failures.push(`control: eye points ${CONTROL_SHIFT} m off the lenses were still "seen through glass" — the eye check cannot fail`);
  }
}

console.log(
  `\narms: ${pairs.map((p) => `${p.kind} ${arms.get(p.kind)!.filter(Boolean).length}`).join(', ')} vertices behind the hinges; ` +
    `${combinations} hair × hat × kind combinations, ${pokes.length} poking out`,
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
