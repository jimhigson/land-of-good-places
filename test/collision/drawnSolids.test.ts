import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { Physics } from '../../src/physics/Physics';
import { JUMP_SPEED } from '../../src/core/constants';
import { bench, depthInto, frame, herBody, stand } from './physicsBench';

/**
 * **A solid is where its mesh is drawn** (#832, on `Physics.solid` — #891).
 * `Physics.solid` and `movingSolid` build a collider from the drawing's own
 * triangles and the matrix it is drawn with, so a post drawn leaning is solid
 * where it leans, its top is the drawn top, and a car that moves or tilts takes
 * its solid with it. That is by construction now, which is exactly why it is
 * asked outright: every case here is set against the geometry worked out by
 * hand from the lean, and each has its control, the same question of a plumb
 * drawing, which must answer as a plumb solid does.
 *
 * What they replace were `CollisionWorld.addDrawn` / `addMovingDrawn` /
 * `moveDrawn` (a footprint plus a height, read back off the matrix) and the
 * ways they could disagree with the mesh: the planner's foot and base, the
 * gathered-query grid, a drawing that does not stand up. Her body has none of
 * those, so none of their tests are carried over. `DrawnPlate`'s are in
 * `drawnPlate.test.ts`. The park-wide question — does every kind match what is
 * drawn, on every seed — is `check:collider-fit`'s, not this file's.
 *
 * The world here is bare: no ground, so a question about a top finds only the
 * thing asked about, and what lies past its edge is nothing.
 */

const DEG = Math.PI / 180;
/** A probe the size of a ball 10 cm round: asked where its feet are, it is a point a hand's breadth up. */
const SPOT = { radius: 0.1, height: 0.2 } as const;

/** A box drawn about its foot (the middle of its underside at the origin), leaning `degrees` towards +x, at `(x, y, z)`. */
function leaningBox(width: number, height: number, depth: number, degrees: number, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
  mesh.geometry.translate(0, height / 2, 0);
  mesh.rotation.z = -degrees * DEG;
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** Is a {@link SPOT} with its feet at `(x, feet, z)` clear of everything? */
function clearAt(physics: Physics, x: number, feet: number, z = 0): boolean {
  return physics.standsClear(SPOT, x, feet, z);
}

/** The top of whatever is under `(x, z)`, looked for from `from` over it: its height, and where in plan it was found. */
function topAt(physics: Physics, x: number, z: number, from = 1.8): { x: number; y: number } | null {
  const hit = physics.groundBelow(x, from, z, 4);
  return hit ? { x: hit.x, y: hit.y } : null;
}

describe('a solid that leans is met where it is drawn', () => {
  // A 0.4 m post 2 m tall leaning 30° towards +x: its section at height y is
  // centred at x = y·tan 30° and is 0.2/cos 30° = 0.231 m either side of that
  // along x, and 0.2 m either side across the lean.
  const post = (degrees: number): Physics => {
    const physics = new Physics();
    physics.solid(leaningBox(0.4, 2, 0.4, degrees), 'box', 'post');
    return physics;
  };

  it('is in the way at the height it has leant over to, and not at her feet', () => {
    const leaning = post(30);
    // At her feet the post is at the origin and a body at 0.6 is well clear of it…
    expect(clearAt(leaning, 0.6, 0)).toBe(true);
    // …and nine tenths of a metre up the section has come over to x = 0.52, reaching 0.75: she is in it.
    expect(clearAt(leaning, 0.6, 0.9)).toBe(false);
    // The slant cut is wider than the post is: at the ball's height a body 0.35 out is in it, 0.5 out is not.
    expect(clearAt(leaning, 0.35, 0)).toBe(false);
    expect(clearAt(leaning, 0.5, 0)).toBe(true);
    // Across the lean it is the post's own width: 0.52 m out sideways is clear, even where it has leant over.
    expect(clearAt(leaning, 0.577, 0.9, 0.52)).toBe(true);
    expect(clearAt(leaning, 0.577, 0.9, 0.2)).toBe(false);
  });

  it('control: the same post plumb is in the same place at every height', () => {
    const plumb = post(0);
    expect(clearAt(plumb, 0.6, 0.9)).toBe(true);
    expect(clearAt(plumb, 0.35, 0)).toBe(true);
    expect(clearAt(plumb, 0.25, 0)).toBe(false);
    expect(clearAt(plumb, 0.25, 0.9)).toBe(false);
  });
});

describe('a solid that leans has the drawn top, square to its lean', () => {
  // A slab 2 m long (local x) leaning 20° towards +x, its top 1 m up its axis:
  // the top's middle is at x = sin 20°, y = cos 20°, and the face falls away at
  // tan 20° per metre along x; drawn, it reaches ±cos 20° in plan.
  const LEAN = 20 * DEG;
  const midX = Math.sin(LEAN);
  const midY = Math.cos(LEAN);

  it('reads the drawn plane over the drawn top face, and nothing beyond its edge', () => {
    const physics = new Physics();
    physics.solid(leaningBox(2, 1, 1, 20), 'box', 'slab');
    for (const [offset, label] of [[0, 'middle'], [0.9, 'high side'], [-0.9, 'low side'], [0.4, 'quarter']] as const) {
      const top = topAt(physics, midX + offset, 0);
      expect(top, label).not.toBeNull();
      // The plane through the top's middle, falling at tan 20° towards +x, read where the look found it.
      expect(top!.y, label).toBeCloseTo(midY - Math.tan(LEAN) * (top!.x - midX), 3);
    }
    // Past the drawn edge on the side it leans towards, nothing: the foot reaches
    // further than the top does there, but the top is the top.
    expect(topAt(physics, midX + 0.97, 0)).toBeNull();
  });

  it('control: a plumb drawing has a level top, wherever on the planet it stands', () => {
    const physics = new Physics();
    const slab = new Mesh(new BoxGeometry(6, 1.2, 2), new MeshBasicMaterial());
    slab.position.set(60, 3.6, 10);
    slab.updateMatrixWorld(true);
    physics.solid(slab, 'box', 'slab');
    // Radial look-downs from 1 m over it, which lean 15° out there — a level top reads level from any of them.
    expect(topAt(physics, 57.5, 10, 4.5)!.y).toBeCloseTo(4.2, 2);
    expect(topAt(physics, 62.5, 10, 4.5)!.y).toBeCloseTo(4.2, 2);
  });
});

describe('a solid that moves is where its drawing goes', () => {
  // A train car's tub, in its own frame: 1.64 m across (local x), 2.6 m long
  // (local z), its rim 1.06 m up, its base 0.5 m under its datum.
  const car = (): Group => {
    const group = new Group();
    const tub = new Mesh(new BoxGeometry(1.64, 1.56, 2.6), new MeshBasicMaterial());
    tub.geometry.translate(0, 0.28, 0);
    group.add(tub);
    return group;
  };

  it('control: plumb, its top is its rim over the whole tub', () => {
    const physics = new Physics();
    const group = car();
    group.position.set(5, 0, -3);
    group.updateMatrixWorld(true);
    physics.movingSolid(group, 'box', 'car');
    physics.step();
    for (const [x, z] of [[5.4, -2.5], [4.5, -3.8], [5, -3]] as const) {
      expect(topAt(physics, x, z)!.y, `${x}, ${z}`).toBeCloseTo(1.06, 2);
    }
  });

  it('moved to a leaning drawing, has the drawn top under her and the drawn side at her feet', () => {
    // Leant 26° towards +x, as a car is at seed 6's Bluebell Halt.
    const physics = new Physics();
    const group = car();
    physics.movingSolid(group, 'box', 'car');
    group.position.set(2, 0.3, 0);
    group.rotation.z = -26 * DEG;
    group.updateMatrixWorld(true);
    physics.step();
    for (const local of [new Vector3(0, 1.06, 0), new Vector3(0.7, 1.06, 1.1), new Vector3(-0.7, 1.06, -1.1)]) {
      const p = local.clone().applyMatrix4(group.matrixWorld);
      const top = topAt(physics, p.x, p.z, p.y + 0.5);
      expect(top, `${local.toArray()}`).not.toBeNull();
      // The drawn rim's plane, read where the look found it: 26° off level.
      // flat-ok: a point on a drawn plane against the plane's own slope, in a world with no ground under it
      expect(top!.y - p.y, `${local.toArray()}`).toBeCloseTo(-Math.tan(26 * DEG) * (top!.x - p.x), 2);
    }
    // At the drawn rim's own height the +x side is where it is drawn: a ball just inside it is in it, just outside it is out.
    const side = new Vector3(0.82, 0.8, 0).applyMatrix4(group.matrixWorld);
    const outward = new Vector3(Math.cos(26 * DEG), -Math.sin(26 * DEG), 0);
    const inside = side.clone().addScaledVector(outward, -0.05);
    const outside = side.clone().addScaledVector(outward, 0.25);
    expect(clearAt(physics, inside.x, inside.y - SPOT.radius, inside.z)).toBe(false);
    expect(clearAt(physics, outside.x, outside.y - SPOT.radius, outside.z)).toBe(true);
    // The plumb tub it used to be — a level top through the middle — is not it.
    const centre = new Vector3(0, 1.06, 0).applyMatrix4(group.matrixWorld);
    const middle = topAt(physics, centre.x, centre.z, 3)!;
    const edge = new Vector3(0.7, 1.06, 0).applyMatrix4(group.matrixWorld);
    // flat-ok: two points on one drawn slab's own top, a metre apart, in a world with no ground under them
    expect(Math.abs(topAt(physics, edge.x, edge.z, 3)!.y - middle.y)).toBeGreaterThan(0.3);
  });
});

describe('a drawing with nothing to build a solid from is named, not dropped', () => {
  it('a mesh with no triangles reports itself; a box does not', () => {
    const physics = new Physics();
    // Two vertices and no face: a drawing, but nothing to make a surface of.
    const bare = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
    physics.ownedBy('park', () => physics.solid(new Mesh(bare, new MeshBasicMaterial()), 'mesh', 'bare'));
    physics.ownedBy('park', () => physics.solid(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()), 'box', 'crate'));
    physics.flush();
    expect(physics.unbuildable).toEqual(['park: bare']);
  });
});

describe('a solid that leans over her, from below', () => {
  // A thin wall along z leaning 45° towards +x — over a body standing on its
  // +x side. Its underside is the plane x = y + 0.07, so her crown, a body 3 m
  // out, meets it 0.55 m up: a hop at 1.28 m is a rise she has no room for, and
  // what the wall then does is slide her out along its underside.
  const hop = (withWall: boolean): { apex: number; endX: number; into: number } => {
    const { physics } = bench();
    if (withWall) physics.solid(leaningBox(0.1, 8, 6, 45), 'box', 'leaning wall');
    const her = herBody(physics);
    stand(physics, her, 3, -0.02, 0);
    const feet = her.feet.y;
    her.vUp = JUMP_SPEED;
    let apex = 0;
    let into = 0;
    for (let i = 0; i < 90; i += 1) {
      frame(physics, her, 1 / 60);
      // flat-ok: one body's rise over its own start, a metre of jump in a world with no ground to be a column of
      apex = Math.max(apex, her.feet.y - feet);
      into = Math.max(into, depthInto(physics, her));
    }
    return { apex, endX: her.feet.x, into };
  };

  it('is met on the way up, not jumped through', () => {
    const under = hop(true);
    const free = hop(false);
    process.stderr.write(
      `drawnSolids: hop under a 45 degree overhang: rose ${under.apex.toFixed(3)} m (no wall: ${free.apex.toFixed(3)} m), ` +
        `ends at x ${under.endX.toFixed(3)} (no wall: ${free.endX.toFixed(3)}), deepest into it ${under.into.toFixed(4)} m\n`,
    );
    // Held back by it: a ceiling, not something she hops through to its far side.
    expect(free.apex).toBeGreaterThan(1.1);
    expect(under.apex).toBeLessThan(free.apex - 0.3);
    // Out along its underside, never past it to the side it leans from, and never in it.
    expect(under.endX).toBeGreaterThan(2.9);
    expect(under.into).toBeLessThan(0.005);
  });
});
