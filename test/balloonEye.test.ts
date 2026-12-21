import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import {
  BALLOON_BASKET_HALF_WIDTH,
  BALLOON_FLOOR_TOP,
  BALLOON_HER_SPOT,
  BALLOON_WEAVE_HALF_WIDTH,
  createHotAirBalloon,
} from '../src/art/models/hotAirBalloon.ts';
import { KID_EYE_HEIGHT } from '../src/art/models/kid.ts';
import { fitCameraToViewport } from '../src/core/RideCamera.ts';
import { BALLOON_EYE, BALLOON_EYE_YAW, BALLOON_LENS } from '../src/world/balloon/eye.ts';

/**
 * **What her eye sees from the basket** (`world/balloon/eye.ts`), measured on
 * the real model by casting a ray through every cell of a grid over the
 * window, portrait and landscape, and asking what each ray meets first.
 *
 * Jim, 19 Dec 2026, first person in a see-through basket; 21 Dec, the view
 * from it: the near rim and the woven sides filled the bottom third of a
 * portrait phone (33% of this grid, eye at her own height pitched -0.16), and
 * then the sides were opened. The control is a view that must be mostly
 * basket — her feet, on the woven floor — or a pass here means nothing.
 */

const PORTRAIT = { width: 390, height: 844 } as const;
const LANDSCAPE = { width: 844, height: 390 } as const;
type Window = typeof PORTRAIT | typeof LANDSCAPE;

interface Eye {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly fov: number;
}
const NOW: Eye = { position: BALLOON_EYE, fov: BALLOON_LENS.fov };
/** The eye before 21 Dec: her own eyes, where she stands, at the default lens. */
const BEFORE: Eye = {
  position: { x: BALLOON_HER_SPOT.x, y: BALLOON_FLOOR_TOP + KID_EYE_HEIGHT, z: BALLOON_HER_SPOT.z },
  fov: 62,
};
const BEFORE_PITCH = -0.16;

function look(eye: Eye, pitch: number, window: Window, yaw = 0) {
  const balloon = createHotAirBalloon();
  const mount = new Group();
  mount.rotation.y = BALLOON_EYE_YAW;
  mount.position.set(eye.position.x, eye.position.y, eye.position.z);
  balloon.basket.add(mount);
  const camera = new PerspectiveCamera();
  camera.rotation.order = 'YXZ';
  camera.rotation.set(pitch, yaw, 0);
  mount.add(camera);
  fitCameraToViewport(camera, eye.fov, window.width, window.height);
  balloon.root.updateMatrixWorld(true);
  return { balloon, camera };
}

type Part = 'basket' | 'envelope' | 'rigging' | 'sky';

function partOf(object: Object3D, basket: Object3D, envelope: Object3D): Part {
  for (let at: Object3D | null = object; at; at = at.parent) {
    if (at === basket) return 'basket';
    if (at === envelope) return 'envelope';
  }
  return 'rigging';
}

/** The share of the window each part covers, over a `columns` × `rows` grid of rays. */
function shares(eye: Eye, pitch: number, window: Window, yaw = 0): Record<Part, number> {
  const { balloon, camera } = look(eye, pitch, window, yaw);
  const raycaster = new Raycaster();
  const counts: Record<Part, number> = { basket: 0, envelope: 0, rigging: 0, sky: 0 };
  const columns = 24;
  const rows = Math.round((columns * window.height) / window.width);
  const ndc = new Vector2();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      ndc.set(((column + 0.5) / columns) * 2 - 1, 1 - ((row + 0.5) / rows) * 2);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(balloon.root, true)[0];
      counts[hit ? partOf(hit.object, balloon.basket, balloon.envelope) : 'sky'] += 1;
    }
  }
  const total = rows * columns;
  return {
    basket: counts.basket / total,
    envelope: counts.envelope / total,
    rigging: counts.rigging / total,
    sky: counts.sky / total,
  };
}

/** The nearest anything on the balloon comes to the eye, metres, over a sphere of directions. */
function clearance(eye: Eye): number {
  const { balloon, camera } = look(eye, 0, LANDSCAPE);
  const from = camera.getWorldPosition(new Vector3());
  const raycaster = new Raycaster();
  const direction = new Vector3();
  const samples = 2000;
  let nearest = Infinity;
  for (let i = 0; i < samples; i++) {
    // A Fibonacci sphere: even directions with no clumping at the poles.
    const y = 1 - (2 * (i + 0.5)) / samples;
    const r = Math.sqrt(1 - y * y);
    const theta = i * Math.PI * (3 - Math.sqrt(5));
    direction.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
    raycaster.set(from, direction);
    const hit = raycaster.intersectObject(balloon.root, true)[0];
    if (hit && hit.distance < nearest) nearest = hit.distance;
  }
  return nearest;
}

/**
 * **How see-through the floor is, from her eye, looking all the way down**:
 * of the grid's rays that cross the floor's top inside the lattice, the share
 * that meet nothing of the basket before they are past the floor's underside.
 * `board` lays a solid board under the weave, for the control.
 */
function throughTheFloor(window: Window, board: boolean): { rays: number; through: number } {
  const { balloon, camera } = look(NOW, BALLOON_LENS.pitchMin, window);
  if (board) {
    // Under the whole basket, rim and all. Cut to the lattice's own width, the
    // board left a sliver at its edge: a ray leaving the lattice's edge outwards
    // goes under the modelled basket's rounded rim (3% of them, portrait).
    const plank = new Mesh(new BoxGeometry(2 * BALLOON_BASKET_HALF_WIDTH, 0.02, 2 * BALLOON_BASKET_HALF_WIDTH), new MeshBasicMaterial());
    plank.position.y = BALLOON_FLOOR_TOP - 0.15;
    balloon.basket.add(plank);
    balloon.root.updateMatrixWorld(true);
  }
  const raycaster = new Raycaster();
  const from = camera.getWorldPosition(new Vector3());
  const columns = 48;
  const rows = Math.round((columns * window.height) / window.width);
  const ndc = new Vector2();
  let rays = 0;
  let through = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      ndc.set(((column + 0.5) / columns) * 2 - 1, 1 - ((row + 0.5) / rows) * 2);
      raycaster.setFromCamera(ndc, camera);
      const direction = raycaster.ray.direction;
      // flat-ok: the basket's own frame, unturned and unplaced here — its floor is the plane y = BALLOON_FLOOR_TOP
      if (direction.y >= -1e-6) continue;
      // flat-ok: the same model-local plane
      const t = (BALLOON_FLOOR_TOP - from.y) / direction.y;
      const x = from.x + direction.x * t;
      const z = from.z + direction.z * t;
      if (Math.abs(x) > BALLOON_WEAVE_HALF_WIDTH || Math.abs(z) > BALLOON_WEAVE_HALF_WIDTH) continue;
      rays += 1;
      // Past the floor's underside: the weave and anything under it.
      raycaster.far = t + 0.4;
      if (raycaster.intersectObject(balloon.basket, true).length === 0) through += 1;
    }
  }
  return { rays, through: rays > 0 ? through / rays : 0 };
}

const pct = (share: number): string => `${(share * 100).toFixed(0)}%`;
const report = (label: string, s: Record<Part, number>): void => {
  process.stderr.write(
    `balloonEye: ${label.padEnd(34)} basket ${pct(s.basket).padStart(4)}  envelope ${pct(s.envelope).padStart(4)}  rigging ${pct(s.rigging).padStart(4)}\n`,
  );
};

describe('the eye in the balloon basket', () => {
  it('control: from her own eyes, looking straight at her feet, the grid sees the woven floor', () => {
    // The instrument must be able to see basket, or "under 12%" below means
    // nothing. Not the old eye against today's basket: with the sides opened
    // (Jim, 21 Dec) that measures 15%, where the old eye over the old woven
    // sides measured 33% — the reason this file exists.
    const atHerFeet = shares(BEFORE, -1.45, PORTRAIT);
    report('control, her eyes, looking at her feet', atHerFeet);
    expect(atHerFeet.basket).toBeGreaterThan(0.3);
    report('the eye as it was, portrait, at rest', shares(BEFORE, BEFORE_PITCH, PORTRAIT));
  });

  for (const [name, window] of [
    ['portrait', PORTRAIT],
    ['landscape', LANDSCAPE],
  ] as const) {
    it(`at rest, ${name}: the park, with the rim no more than a strip along the foot`, () => {
      const now = shares(NOW, BALLOON_LENS.startPitch, window);
      report(`now, ${name}, at rest`, now);
      expect(now.basket).toBeLessThan(0.12);
    });

    it(`looking all the way down, ${name}: through the weave, the basket never fills the window`, () => {
      const down = shares(NOW, BALLOON_LENS.pitchMin, window);
      report(`now, ${name}, all the way down`, down);
      expect(down.basket).toBeLessThan(0.5);
    });

    it(`looking all the way up, ${name}: the envelope overhead`, () => {
      const up = shares(NOW, BALLOON_LENS.pitchMax, window);
      report(`now, ${name}, all the way up`, up);
      expect(up.envelope).toBeGreaterThan(0.25);
    });
  }

  for (const [name, window] of [
    ['portrait', PORTRAIT],
    ['landscape', LANDSCAPE],
  ] as const) {
    it(`looking straight down, ${name}: the park shows through the woven floor`, () => {
      // Jim, 21 Dec 2026, on the balloon: "still opaque floor". Of the rays
      // from her eye, looking all the way down, that fall on the lattice
      // inside the floor's frame, the share that go on through it to the park.
      // Control first: the same floor with a board laid under the weave must
      // show nothing through it, or a share below means nothing.
      const board = throughTheFloor(window, true);
      const weave = throughTheFloor(window, false);
      process.stderr.write(
        `balloonEye: straight down, ${name}: ${weave.rays} rays fall on the lattice, ${pct(weave.through)} go through it (with a board under it: ${pct(board.through)})\n`,
      );
      expect(board.rays).toBeGreaterThan(100);
      expect(board.through).toBeLessThan(0.02);
      expect(weave.through).toBeGreaterThan(0.4);
    });
  }

  it('has open sides: level rays out through each side, between the floor and the rail, meet nothing', () => {
    // Jim, 21 Dec 2026: "make the sides more open, and only the woven latice
    // on the floor". Corner posts and the top rail, and open air between: a
    // grid of level rays fired out through each side's panel — above the
    // floor's frame, under the rail, between the posts — and the share that
    // meets any part of the basket on its way out.
    const balloon = createHotAirBalloon();
    balloon.root.updateMatrixWorld(true);
    const raycaster = new Raycaster();
    const between = BALLOON_BASKET_HALF_WIDTH - 0.25;
    for (const [name, out] of [
      ['front', new Vector3(0, 0, 1)],
      ['back', new Vector3(0, 0, -1)],
      ['left', new Vector3(-1, 0, 0)],
      ['right', new Vector3(1, 0, 0)],
    ] as const) {
      const along = new Vector3(out.z, 0, -out.x);
      let blocked = 0;
      let fired = 0;
      for (let i = 0; i <= 12; i++) {
        for (let j = 0; j <= 8; j++) {
          const from = along
            .clone()
            .multiplyScalar(-between + (2 * between * i) / 12)
            .setY(0.25 + ((1.05 - 0.25) * j) / 8);
          raycaster.set(from, out);
          raycaster.far = BALLOON_BASKET_HALF_WIDTH + 0.2;
          fired += 1;
          if (raycaster.intersectObject(balloon.basket, true).length > 0) blocked += 1;
        }
      }
      process.stderr.write(`balloonEye: side ${name.padEnd(5)} ${blocked} of ${fired} level rays blocked on the way out\n`);
      expect(blocked / fired, name).toBeLessThan(0.05);
    }
  });

  it('is clear of every part of the balloon, so nothing clips at the lens', () => {
    const near = clearance(NOW);
    process.stderr.write(`balloonEye: nearest part of the balloon to the eye ${near.toFixed(2)} m\n`);
    expect(near).toBeGreaterThan(0.3);
  });
});
