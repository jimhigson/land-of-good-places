/**
 * **`check:stall-shape`** — the seven market stalls are different from each
 * other, and every one of them fits (issue #444).
 *
 * ## Why this exists at all
 *
 * `check:shop-spacing` owns where the stalls *stand*: the aisle, the queue
 * room, the seating plan. It says nothing about their shape, because until #444
 * they had only one shape between them. Now each stall builds its own canopy
 * and has a board over it, and that introduces two ways to break the market —
 * an eave she hits with her hat, or a stall grown *sideways* into the aisle.
 *
 * ## Measure the stall that was built, never the rules that built it
 *
 * Every number below is read off a real `THREE.Object3D` — each mesh's own
 * geometry bounds put through its own world matrix, and each `InstancedMesh`'s
 * bounds put through **every one of its instance matrices**, which is the part
 * that is easy to get wrong: an instanced mesh's `matrixWorld` is the *base*
 * transform, so measuring it alone reports a stack of slats sitting at the
 * origin and passes about nothing. The thresholds come from the game
 * (`TALLEST_CHILD_HEIGHT`, `MARKET_STALL`, `PLAYER_RADIUS`), never from
 * `stallShape.ts`'s own intentions.
 *
 * ## The clauses
 *
 * 1. **Its name is over it, and nothing for sale is.** Jim, 27 December 2026:
 *    *"having one of the produce as a sign doesn't really work because it is
 *    too easily mistaken for just a fake product for sale. Let's change them to
 *    have actual signs with words on them instead"*. So over the canopy there is
 *    a board as big as the stall allows, painted front and back, out of reach
 *    of the tallest child's hat, and nothing over it.
 *    (There is no ceiling to keep under: the mall's rooms have none.)
 * 2. **Nothing a child could walk into leaves the footprint.** Canopies may
 *    overhang — she walks under an awning — so the test is applied below head
 *    height, which is where a body is. Above that, the limit is the neighbour.
 * 3. **A canopy does not meet the next stall's canopy.** Two awnings that touch
 *    turn an aisle into a tunnel and hide the stock from a camera at 38°.
 * 4. **The seven are actually different.** The regression this whole ticket is
 *    about was not a stall that broke; it was seven stalls that quietly became
 *    one. So: no two stalls may share a canopy kind: a distinct outline, not just
 *    a colour. A
 *    check that could not have caught the original bug is not worth writing.
 *
 * 5. **The board is held up.** Jim, 28 December 2026: *"The posts for the stall
 *    signs don't reach the signs themselves."* On either side of its middle
 *    something goes up into the board, and stands on the floor or, all round
 *    its foot, in the roof.
 *
 * Run: `pnpm run check:stall-shape`
 */
import './headless-canvas.mjs';
import { Box3, Group, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_HEIGHT, TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import {
  MARKET_PITCH_X,
  MARKET_STALL,
  SHOP_SCALE,
  SHOP_UNITS,
} from '../src/world/building/layout.ts';
import { buildKiosk } from '../src/world/building/shops/kiosk.ts';
import { STALL_STYLES, buildStallDress } from '../src/world/building/shops/stallShape.ts';
import type { ShopId } from '../src/world/building/shops/catalogue.ts';
import { islands } from './lib/islands.mts';

/** The whole stall, each piece that was joined to others for drawing a mesh of its own again. */
function takenApart(unit: (typeof SHOP_UNITS)[number]): Group {
  const { group } = buildKiosk(unit);
  // Not modelled yet: only what is round its counter.
  if (!group.getObjectByName(`stall-standing:${unit.id}`)) return buildStallDress(unit);
  const joined: Mesh[] = [];
  group.traverse((part) => {
    if (/^stall-(standing|roof):/.test(part.name)) joined.push(part as Mesh);
  });
  for (const mesh of joined) {
    mesh.parent!.add(...islands(mesh.geometry).map((piece) => new Mesh(piece, mesh.material)));
    mesh.removeFromParent();
  }
  return group;
}

let failures = 0;
const fail = (message: string): void => {
  console.error(`FAIL: ${message}`);
  failures += 1;
};

/**
 * A world-space box round everything drawn in `root`, **including every
 * instance of every `InstancedMesh`**.
 *
 * `Box3.setFromObject` handles instanced meshes in recent three.js, but only if
 * the geometry has a bounding box and the instance matrices have been flushed;
 * doing it by hand here means the check cannot be quietly weakened by a version
 * bump.
 */
function measure(root: Object3D, scale: Vector3): Box3 {
  root.scale.copy(scale);
  root.updateWorldMatrix(true, true);
  const box = new Box3();
  const instance = new Matrix4();
  const corner = new Vector3();
  root.traverse((object) => {
    const mesh = object as Mesh | InstancedMesh;
    if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (!bounds) return;
    const instanced = mesh as InstancedMesh;
    const count = instanced.isInstancedMesh ? instanced.count : 1;
    for (let index = 0; index < count; index += 1) {
      if (instanced.isInstancedMesh) instanced.getMatrixAt(index, instance);
      else instance.identity();
      instance.premultiply(mesh.matrixWorld);
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            box.expandByPoint(corner.set(x, y, z).applyMatrix4(instance));
          }
        }
      }
    }
  });
  return box;
}

/** Every drawn thing under `root` but what is in `not`, an instance at a time, boxed. */
function each(root: Object3D, not: Object3D): { readonly mesh: Mesh; readonly box: Box3 }[] {
  const found: { mesh: Mesh; box: Box3 }[] = [];
  const instance = new Matrix4();
  const visit = (object: Object3D): void => {
    if (object === not) return;
    const mesh = object as Mesh & Partial<InstancedMesh>;
    if (mesh.isMesh) {
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count! : 1); i += 1) {
        if (mesh.isInstancedMesh) mesh.getMatrixAt!(i, instance);
        else instance.identity();
        found.push({ mesh, box: mesh.geometry.boundingBox!.clone().applyMatrix4(instance.premultiply(mesh.matrixWorld)) });
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return found;
}

/** What is wrong with how a board is held, metres. */
function howHeld(root: Object3D, board: Object3D): string[] {
  root.updateWorldMatrix(true, true);
  const at = new Box3().setFromObject(board);
  const parts = each(root, board);
  const wrong: string[] = [];
  let holds = 0;
  for (const side of [-1, 1]) {
    const posts = parts.filter(({ box }) => box.intersectsBox(at) && box.min.y < at.min.y - 0.02 && side * (box.min.x + box.max.x) > 0.5); // flat-ok: in the stall's own frame
    const well = posts.filter(({ mesh, box }) => {
      if (box.min.y <= 0.001) return true; // flat-ok: in the stall's own frame
      // All round its foot, what it stands on is at least as high as the foot is.
      const under = parts.filter((one) => one.mesh !== mesh).map((one) => one.mesh);
      return [box.min.x, box.max.x].every((x) => [box.min.z, box.max.z].every((z) => {
        const hit = new Raycaster(new Vector3(x, at.min.y, z), new Vector3(0, -1, 0)).intersectObjects(under, false)[0];
        if (!hit || hit.point.y < box.min.y) wrong.push(`the post at x ${((box.min.x + box.max.x) / 2).toFixed(2)} ends at ${box.min.y.toFixed(2)} m, over ${hit ? `a roof at ${hit.point.y.toFixed(2)} m` : 'nothing'}`); // flat-ok: in the stall's own frame
        return hit !== undefined && hit.point.y >= box.min.y;
      }));
    });
    holds += well.length;
    if (well.length === 0) wrong.push(`nothing that stands on anything reaches its ${side < 0 ? 'left' : 'right'} half`);
  }
  if (holds === 2) console.log(`    held by ${holds} posts`);
  return [...new Set(wrong)];
}

const HALF_FOOTPRINT = MARKET_STALL / 2;
/**
 * How high off the deck a body reaches. Below this, nothing may overhang.
 *
 * `KID_HEIGHT` from the model itself rather than a number that looked right —
 * she is 2.12 m, which is a lot for a six-year-old and exactly why a canopy
 * that a grown-up eye reads as "high up" is not.
 */
const HEAD_HEIGHT = KID_HEIGHT;

console.log(
  `Stall footprint ${MARKET_STALL.toFixed(2)} m ` +
    `square, pitch along a row ${MARKET_PITCH_X.toFixed(2)} m\n`,
);

interface Measured {
  readonly id: string;
  readonly box: Box3;
}
const measured: Measured[] = [];

for (const unit of SHOP_UNITS) {
  const scale = new Vector3(SHOP_SCALE, SHOP_SCALE, SHOP_SCALE);
  const dressed = takenApart(unit);
  const box = measure(dressed, scale);
  measured.push({ id: unit.id, box });

  const style = STALL_STYLES[unit.id as ShopId];
  console.log(
    `  ${unit.id.padEnd(12)} ${style?.canopy.padEnd(9) ?? '?'} ` +
      `top ${box.max.y.toFixed(2)} m  ` +
      `x ±${Math.max(-box.min.x, box.max.x).toFixed(2)}  ` +
      `z [${box.min.z.toFixed(2)}, ${box.max.z.toFixed(2)}]`,
  );

  // 1. Its board: there, painted both sides, big, and over the tallest hat.
  const board = dressed.getObjectByName(`stall-board:${unit.id}`);
  const faces: Mesh[] = [];
  board?.traverse((part) => {
    if (part.name === 'name-board-face') faces.push(part as Mesh);
  });
  if (!board || faces.length !== 2) {
    fail(`${unit.id} has ${faces.length} painted faces over it and needs 2: her side and the camera's`);
  } else {
    const at = new Box3().setFromObject(board);
    const wide = at.max.x - at.min.x;
    const high = at.max.y - at.min.y; // flat-ok: in the stall's own frame
    const foot = at.min.y; // flat-ok: in the stall's own frame
    console.log(`    '${unit.sells}' on a board ${wide.toFixed(2)} x ${high.toFixed(2)} m, its foot at ${foot.toFixed(2)} m`);
    if (wide < MARKET_STALL * 0.9 || high < 1) fail(`${unit.id}'s board is ${wide.toFixed(2)} x ${high.toFixed(2)} m: too small to read across the mall`);
    if (foot < TALLEST_CHILD_HEIGHT - 0.1) fail(`${unit.id}'s board hangs to ${foot.toFixed(2)} m, and the tallest child is ${TALLEST_CHILD_HEIGHT} m`);
    for (const wrong of howHeld(dressed, board)) fail(`${unit.id}'s board: ${wrong}`);
    if (box.max.y > at.max.y + 0.01) fail(`${unit.id} has something ${(box.max.y - at.max.y).toFixed(2)} m over its board: a thing up there is taken for a thing for sale`); // flat-ok: in the stall's own frame
  }

  // 2. Nothing below head height leaves the footprint. Measured on the geometry
  //    below `HEAD_HEIGHT` only, which is why each mesh is re-measured rather
  //    than the whole-stall box being reused: a canopy at 2.2 m may overhang and
  //    a crate at 0.4 m may not.
  const low = new Box3();
  const instance = new Matrix4();
  const corner = new Vector3();
  const dress = takenApart(unit);
  dress.scale.copy(scale);
  dress.updateWorldMatrix(true, true);
  dress.traverse((object) => {
    const mesh = object as Mesh | InstancedMesh;
    if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds) return;
    const instanced = mesh as InstancedMesh;
    const count = instanced.isInstancedMesh ? instanced.count : 1;
    for (let index = 0; index < count; index += 1) {
      if (instanced.isInstancedMesh) instanced.getMatrixAt(index, instance);
      else instance.identity();
      instance.premultiply(mesh.matrixWorld);
      const part = new Box3();
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            part.expandByPoint(corner.set(x, y, z).applyMatrix4(instance));
          }
        }
      }
      if (part.min.y < HEAD_HEIGHT) low.union(part);
    }
  });
  const reach = Math.max(-low.min.x, low.max.x, -low.min.z, low.max.z);
  if (reach > HALF_FOOTPRINT + 1e-6) {
    fail(
      `${unit.id} puts something a child walks into ${reach.toFixed(2)} m from its centre; the ` +
        `footprint is ${HALF_FOOTPRINT.toFixed(2)} m and the rest is aisle`,
    );
  }
}

// 3. Canopies must not meet across the pitch.
{
  const widest = measured.reduce(
    (best, m) => Math.max(best, -m.box.min.x, m.box.max.x),
    0,
  );
  const gap = MARKET_PITCH_X - widest * 2;
  if (gap < 2 * PLAYER_RADIUS) {
    fail(
      `the widest canopy is ${(widest * 2).toFixed(2)} m across, leaving ${gap.toFixed(2)} m ` +
        `between neighbours — a child is ${(2 * PLAYER_RADIUS).toFixed(2)} m across and the gap ` +
        `between two stalls should not be a tunnel`,
    );
  } else {
    console.log(`\n  widest canopy ${(widest * 2).toFixed(2)} m; ${gap.toFixed(2)} m to the next stall`);
  }
}

// 4. And the point of the whole ticket: they are not all the same.
{
  const kinds = new Set<string>();
  const named: string[] = [];
  for (const unit of SHOP_UNITS) {
    const style = STALL_STYLES[unit.id as ShopId];
    if (!style) {
      fail(`${unit.id} has no stall style, so it falls back to another shop's shape`);
      continue;
    }
    if (kinds.has(style.canopy)) {
      fail(
        `${unit.id} wears a '${style.canopy}' canopy and so does another stall — the regression ` +
          `#444 is about is seven shops sharing one outline`,
      );
    }
    kinds.add(style.canopy);
    named.push(`${unit.id}=${style.canopy}`);
  }
  console.log(`  ${kinds.size} distinct canopies for ${SHOP_UNITS.length} stalls`);
  console.log(`  ${named.join(', ')}`);
}

console.log(
  failures === 0
    ? `\nPASS: ${SHOP_UNITS.length} stalls, all different, all named and out of the aisle.`
    : `\n${failures} FAILURE(S)`,
);
process.exit(failures === 0 ? 0 : 1);
