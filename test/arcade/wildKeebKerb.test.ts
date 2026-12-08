// The canvas shim every model-building check uses. First import, so it is in
// place before any art module paints a texture at load.
import '../../scripts/headless-canvas.mjs';
// The wild one's body is a lazy file in the browser; Node provides it (#799).
import '../../scripts/lib/keebKerbPetBody.mts';
import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import type { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import type { InputSystem } from '../../src/core/input/InputSystem';
import { CollisionWorld } from '../../src/world/Collision';
import { WalkSurfaces } from '../../src/world/building/surfaces';
import { circleBoundary } from '../../src/world/boundary';
import { furnishArcadeRoom } from '../../src/world/arcade/room';
import {
  ARCADE_ARRIVAL,
  ARCADE_FLOOR_Y,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
  ARCADE_PLAY_RADIUS,
  ARCADE_ROOM_INNER_X,
  ARCADE_ROOM_INNER_Z,
  arcadeFloorClear,
  arcadeFloorKeepOuts,
  arcadeStandSpots,
  clawMachineToRoom,
} from '../../src/world/arcade/layout';
import { ARCADE_DOOR_HALF, ARCADE_ROOM_HALF_Z } from '../../src/world/arcade/dimensions';
import { CLAW_MACHINE_HALF_X, CLAW_MACHINE_HALF_Z } from '../../src/world/arcade/clawMachineDimensions';
import { PLAYER_RADIUS } from '../../src/core/constants';
import type { Physics } from '../../src/physics/Physics';
import { arcadeHabitat } from '../../src/world/arcade/wildKeebKerb';
import { WildPets, type WildHabitat } from '../../src/world/building/WildPets';
import { ownsKeebKerb } from '../../src/world/building/shops/keebKerbPet';
import { gameStore } from '../../src/state';

/**
 * **The wild Keeb-Kerb in the arcade (#799)** — Jim, 2 Dec 2026: *"The pet can
 * be collected by catching it walking around inside the arcade."*
 *
 * Measured on the real furnished room, through the real physics world its
 * cabinets and walls are solid in, with the real `WildPets` running the
 * arcade's habitat:
 *
 * 1. **One is wandering, and it keeps off everything it must**: on every frame
 *    of a minute's chase it is its own radius clear of every cabinet, the
 *    doorway and every spot she is invited to stand (`arcadeFloorClear`), and
 *    clear of every collider in the room. And it does wander: it covers ground.
 * 2. **The control on that instrument first** (CLAUDE.md): the same run with the
 *    habitat's run test switched off must put it inside a keep-out — otherwise
 *    clause 1 is green because it cannot be red.
 * 3. **Caught, it is hers, and the room never grows another** — not in the next
 *    minute, not ever while she owns one.
 * 4. **The plan it obeys refuses what it must**, asked independently of the
 *    keep-out list: clauses 1 and 2 both measure against `arcadeFloorClear`, so
 *    a patch lost from `arcadeFloorKeepOuts` would leave them green. This one
 *    takes where to look from the owners of those places, `arcadeStandSpots`,
 *    the south wall's door gap and the claw machine's own footprint
 *    (`ARCADE_CLAW_MACHINE`, `clawMachineDimensions.ts`), and asks the plan
 *    about each.
 *
 * `check:keeb-kerb-pet-browser` walks a real child in through the coin-door on
 * a fresh profile and catches it with real taps; this is the part that wants
 * every frame looked at.
 */

/** Enough `IsoCamera` for `SpeechBubble.updateScreenSize` — `wild-pets-catch`'s stub. */
const camera = {
  focusPoint: new Vector3(0, 0, 0),
  worldUnitsPerPixel: 0.01,
  clampToFrustum: (point: Readonly<Vector3>) => new Vector3(point.x, point.y, point.z),
  isOnScreen: () => true,
} as unknown as IsoCamera;

function frame(elapsed: number, dt: number, playerAt: Vector3): FrameContext {
  return {
    dt,
    elapsed,
    input: {} as unknown as InputSystem,
    playerPosition: playerAt,
    cameraForward: new Vector3(0, 0, 1),
    frame: Math.round(elapsed * 60),
  };
}

function furnishedRoom(): CollisionWorld {
  const collision = new CollisionWorld();
  collision.setPlayBounds(circleBoundary(ARCADE_PLAY_RADIUS, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z));
  // Mounted where `Arcade` mounts it: its solids are made from where the
  // drawn room stands, so a room left at the origin is solid in the wrong place.
  const roomRoot = new Group();
  roomRoot.position.set(ARCADE_ORIGIN_X, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z);
  roomRoot.updateMatrixWorld(true);
  furnishArcadeRoom({ roomRoot, collision, surfaces: new WalkSurfaces() });
  return collision;
}

/** How fast she chases, m/s: a brisk walk, under her 7.4 top speed. */
const CHASE_SPEED = 4;
/** How far she stops short of it, so she chases without standing on it. */
const CHASE_STOP = 1.5;

interface Run {
  readonly frames: number;
  readonly framesOut: number;
  readonly travelled: number;
  /** The worst frame: how far it was inside a keep-out or a collider, and where. */
  readonly worstInside: number;
  readonly worstAt: string;
}

/**
 * How far over the floor a body is asked about from, metres: just over the
 * room's confetti, baked 2 cm proud of the floor in the shell's own body
 * (measured: the highest thing under 20 cm anywhere on the floor is 2.0 cm),
 * and the 0.9 cm `standsClear` asks to be clear by.
 */
const OVER_THE_FLOOR = 0.03;

/**
 * How far a body of `radius` stood on the floor at `(x, z)` is into a solid:
 * its radius less the widest it stands clear at (`Physics.standsClear`), to
 * half a centimetre. Zero when it stands clear as it is.
 */
function depthInSolids(physics: Physics, x: number, z: number, radius: number, height: number): number {
  const clear = (r: number): boolean => physics.standsClear({ radius: r, height: Math.max(height, 2 * r) }, x, ARCADE_FLOOR_Y + OVER_THE_FLOOR, z, { people: false });
  let clearAt = radius;
  while (clearAt > 0 && !clear(clearAt)) clearAt -= 0.005;
  return radius - Math.max(0, clearAt);
}

/** A minute of the room: she stands at the arrival for 20 s, then chases it for 40. */
function live(wild: WildPets, collision: CollisionWorld): Run {
  const dt = 1 / 60;
  const her = new Vector3(ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z);
  let frames = 0;
  let framesOut = 0;
  let travelled = 0;
  let worstInside = 0;
  let worstAt = 'nowhere';
  let last: { x: number; z: number } | null = null;
  for (let t = 0; t < 60; t += dt) {
    wild.update(frame(t, dt, her));
    frames += 1;
    const one = wild.out[0];
    if (!one) continue;
    framesOut += 1;
    if (last) travelled += Math.hypot(one.x - last.x, one.z - last.z);
    last = { x: one.x, z: one.z };
    const localX = one.x - ARCADE_ORIGIN_X;
    const localZ = one.z - ARCADE_ORIGIN_Z;
    // How far inside: the largest radius at which the plan still calls it clear, against its own.
    let inside = 0;
    if (!arcadeFloorClear(localX, localZ, one.radius)) {
      let clearAt = one.radius;
      while (clearAt > 0 && !arcadeFloorClear(localX, localZ, clearAt)) clearAt -= 0.005;
      inside = one.radius - Math.max(0, clearAt);
    }
    inside = Math.max(inside, depthInSolids(collision.physics, one.x, one.z, one.radius, one.height));
    if (inside > worstInside) {
      worstInside = inside;
      worstAt = `room-local (${localX.toFixed(2)}, ${localZ.toFixed(2)}) at ${t.toFixed(2)} s, radius ${one.radius.toFixed(2)} m`;
    }
    if (t > 20) {
      const dx = one.x - her.x;
      const dz = one.z - her.z;
      const gap = Math.hypot(dx, dz);
      if (gap > CHASE_STOP) {
        const step = Math.min(gap - CHASE_STOP, CHASE_SPEED * dt);
        her.x += (dx / gap) * step;
        her.z += (dz / gap) * step;
      }
    }
  }
  return { frames, framesOut, travelled, worstInside, worstAt };
}

describe('the wild Keeb-Kerb in the arcade (#799)', () => {
  it('starts not hers: a fresh profile owns no Keeb-Kerb', () => {
    expect(ownsKeebKerb(gameStore.get())).toBe(false);
  });

  it('wanders the room, its own radius clear of every cabinet, the doorway and every stand spot, every frame', () => {
    const collision = furnishedRoom();
    const wild = new WildPets(arcadeHabitat(collision), camera);
    expect(wild.inhabited, 'the room must have floor for it').toBe(true);
    const run = live(wild, collision);
    process.stderr.write(
      `wildKeebKerb: out ${run.framesOut} of ${run.frames} frames, ran ${run.travelled.toFixed(1)} m, ` +
        `deepest into a keep-out or collider ${(run.worstInside * 100).toFixed(1)} cm (${run.worstAt}); ` +
        `${arcadeFloorKeepOuts().length} keep-outs\n`,
    );
    expect(wild.out.map((one) => one.kind)).toEqual(['keebKerb']);
    expect(run.framesOut, 'it should be out for nearly the whole minute').toBeGreaterThan(run.frames * 0.9);
    expect(run.travelled, 'it should wander, not stand').toBeGreaterThan(40);
    expect(run.worstInside, `inside a keep-out or collider at ${run.worstAt}`).toBeLessThanOrEqual(0);
  });

  it('control: with its run test switched off, the same minute puts it inside a keep-out', () => {
    const collision = furnishedRoom();
    const habitat = arcadeHabitat(collision);
    const careless: WildHabitat = { ...habitat, clearRun: () => true };
    const run = live(new WildPets(careless, camera), collision);
    process.stderr.write(
      `wildKeebKerb control: deepest into a keep-out or collider ${(run.worstInside * 100).toFixed(1)} cm (${run.worstAt})\n`,
    );
    expect(run.worstInside, 'the instrument must be able to see a creature inside a keep-out').toBeGreaterThan(0.05);
    // And its physics half must see a solid on its own: a body stood in the
    // middle of the claw machine — no keep-out asked — is deep inside it.
    const claw = clawMachineToRoom(0, 0);
    const inClaw = depthInSolids(collision.physics, ARCADE_ORIGIN_X + claw.x, ARCADE_ORIGIN_Z + claw.z, 0.3, 1.0);
    process.stderr.write(`wildKeebKerb control: a 0.30 m body in the claw machine's middle is ${(inClaw * 100).toFixed(1)} cm into a solid\n`);
    expect(inClaw, 'the physics world must hold the claw machine as a solid').toBeGreaterThan(0.25);
  });

  it('refuses every spot she is invited to stand, the doorway and the claw machine, asked without the keep-out list', () => {
    // Where to look comes from the owners of those places, never from
    // `arcadeFloorKeepOuts`, which is what this guards.
    const asked: string[] = [];
    const allowed: string[] = [];
    const ask = (what: string, x: number, z: number): void => {
      asked.push(what);
      if (arcadeFloorClear(x, z, 0)) allowed.push(`${what} (room-local ${x.toFixed(2)}, ${z.toFixed(2)})`);
    };
    // Each spot, and the disc of her own body standing on it.
    const ring = 16;
    for (const spot of arcadeStandSpots()) {
      ask(spot.what, spot.x, spot.z);
      for (let i = 0; i < ring; i += 1) {
        const angle = (i / ring) * Math.PI * 2;
        const out = PLAYER_RADIUS * 0.99;
        ask(`${spot.what}, ${out.toFixed(2)} m out`, spot.x + Math.sin(angle) * out, spot.z + Math.cos(angle) * out);
      }
    }
    // The doorway: the gap's centre in the south wall, and its mouth — the
    // gap's whole width, from the wall's inner face a stride (her diameter)
    // into the room, the floor she crosses to leave.
    ask('the doorway centre', 0, ARCADE_ROOM_HALF_Z);
    const mouth = { across: 0, deep: 0 };
    for (let x = -ARCADE_DOOR_HALF; x <= ARCADE_DOOR_HALF + 1e-9; x += 0.1) {
      for (let depth = 0.01; depth <= PLAYER_RADIUS * 2 + 1e-9; depth += 0.1) {
        ask(`the doorway's mouth, ${depth.toFixed(2)} m in`, x, ARCADE_ROOM_INNER_Z - depth);
        mouth.deep = Math.max(mouth.deep, depth);
      }
      mouth.across += 1;
    }
    // The claw machine (#825): its whole footprint, from the machine's own
    // owners (where it stands, and its half-extents), carried into the room by
    // its own frame — the box its collider is. Inside it by 1 %, as the rings
    // above are: a body of no size exactly on the box's edge touches it rather
    // than standing in it, and the plan rightly lets that pass.
    let clawPoints = 0;
    const room = { x: 0, z: 0 };
    const steps = 16;
    for (let i = 0; i <= steps; i += 1) {
      for (let j = 0; j <= steps; j += 1) {
        const mx = CLAW_MACHINE_HALF_X * 0.99 * ((2 * i) / steps - 1);
        const mz = CLAW_MACHINE_HALF_Z * 0.99 * ((2 * j) / steps - 1);
        clawMachineToRoom(mx, mz, room);
        ask(`the claw machine, (${mx.toFixed(2)}, ${mz.toFixed(2)}) in its own frame`, room.x, room.z);
        clawPoints += 1;
      }
    }
    // The control: the same question says yes to open floor, or every refusal
    // above is a plan that refuses everything.
    let open = 0;
    let lattice = 0;
    for (let x = -ARCADE_ROOM_INNER_X; x <= ARCADE_ROOM_INNER_X; x += 0.5) {
      for (let z = -ARCADE_ROOM_INNER_Z; z <= ARCADE_ROOM_INNER_Z; z += 0.5) {
        lattice += 1;
        if (arcadeFloorClear(x, z, 0)) open += 1;
      }
    }
    process.stderr.write(
      `wildKeebKerb keep-outs: asked ${asked.length} points (${arcadeStandSpots().length} stand spots with ${ring} round each, ` +
        `the doorway centre, its mouth ${mouth.across} across by ${mouth.deep.toFixed(2)} m deep, the claw machine's footprint at ${clawPoints} points); ` +
        `${allowed.length} allowed; ` +
        `control: ${open} of ${lattice} floor lattice points open\n`,
    );
    expect(open, 'control: the plan must say yes to some of the floor').toBeGreaterThan(lattice / 4);
    expect(allowed, 'the plan lets a wandering creature stand where she must').toEqual([]);
  });

  it('caught, it is hers, and the room never grows another', () => {
    const collision = furnishedRoom();
    const wild = new WildPets(arcadeHabitat(collision), camera);
    const her = new Vector3(ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z);
    const dt = 1 / 60;
    let t = 0;
    for (; t < 5; t += dt) wild.update(frame(t, dt, her));
    const one = wild.out[0];
    expect(one, 'there must be one to catch').toBeDefined();
    // Stand beside it, the way the walk to its zone does, and press "Catch it!".
    her.set(one!.x + 1, ARCADE_FLOOR_Y, one!.z);
    wild.update(frame(t, dt, her));
    const zone = wild.interactZones().find((candidate) => candidate.id.startsWith('wildPet:keebKerb'));
    expect(zone, 'it offers a zone to catch it by').toBeDefined();
    const action = zone!.actions?.().find((candidate) => candidate.label === 'Catch it!');
    expect(action, 'the zone offers "Catch it!"').toBeDefined();
    const before = gameStore.get().inventory.filter((item) => item.id === 'pet.keebKerb').length;
    action!.run();

    const caught = gameStore.get().inventory.filter((item) => item.id === 'pet.keebKerb');
    expect(caught.length).toBe(before + 1);
    expect(caught[caught.length - 1]!.stowed, 'it falls in behind her, not into her backpack').toBe(false);
    expect(wild.out.length, 'gone from the room').toBe(0);

    // A minute later — the roof would have grown three more by now.
    for (const end = t + 60; t < end; t += dt) wild.update(frame(t, dt, her));
    expect(wild.out.length, 'the room grew another Keeb-Kerb after she caught hers').toBe(0);
    expect(wild.interactZones().length).toBe(0);
  });

  it('one catch is one Keeb-Kerb: a second "Catch it!" on it, pressed before the next frame, catches nothing (#871)', () => {
    // A fresh profile: the test above caught one, and the room grows none once she has it.
    gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
    const collision = furnishedRoom();
    const wild = new WildPets(arcadeHabitat(collision), camera);
    const her = new Vector3(ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z);
    const dt = 1 / 60;
    let t = 0;
    for (; t < 5; t += dt) wild.update(frame(t, dt, her));
    const one = wild.out[0];
    expect(one, 'there must be one to catch').toBeDefined();
    her.set(one!.x + 1, ARCADE_FLOOR_Y, one!.z);
    wild.update(frame(t, dt, her));
    // The action as the chip holds it: drawn this frame, and pressed twice
    // before another frame has looked again. In the game that is a press in the
    // frame after she arrives and the catch runs (`Selection.advancePending`),
    // when the selection still holds this zone and its chip is still drawn.
    const action = wild
      .interactZones()
      .find((candidate) => candidate.id.startsWith('wildPet:keebKerb'))
      ?.actions?.()
      .find((candidate) => candidate.label === 'Catch it!');
    expect(action, 'the zone offers "Catch it!"').toBeDefined();
    const count = (): number => gameStore.get().inventory.filter((item) => item.id === 'pet.keebKerb').length;
    const before = count();
    action!.run();
    action!.run();
    expect(count(), 'one catch saved this many Keeb-Kerbs').toBe(before + 1);
    expect(wild.out.length, 'gone from the room').toBe(0);
  });
});
