import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { BALLOON_FLOOR_TOP, BALLOON_HER_SPOT, createHotAirBalloon } from '../src/art/models/hotAirBalloon.ts';
import { KID_EYE_HEIGHT } from '../src/art/models/kid.ts';
import { fitCameraToViewport } from '../src/core/RideCamera.ts';
import { BALLOON_EYE, BALLOON_EYE_YAW, BALLOON_LENS } from '../src/world/balloon/eye.ts';

/**
 * **What her eye sees from the basket** (`world/balloon/eye.ts`), measured on
 * the real model by casting a ray through every cell of a grid over the
 * window, portrait and landscape, and asking what each ray meets first.
 *
 * Jim, 19 Dec 2026, first person in a see-through basket; 21 Dec, the view
 * from it: the near rim and weave filled the bottom of a portrait phone. The
 * control is the eye as it was (her own eye height, pitched -0.16), which must
 * measure as the fault this was written for, or a pass here means nothing.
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

const pct = (share: number): string => `${(share * 100).toFixed(0)}%`;
const report = (label: string, s: Record<Part, number>): void => {
  process.stderr.write(
    `balloonEye: ${label.padEnd(34)} basket ${pct(s.basket).padStart(4)}  envelope ${pct(s.envelope).padStart(4)}  rigging ${pct(s.rigging).padStart(4)}\n`,
  );
};

describe('the eye in the balloon basket', () => {
  it('control: the eye as it was had the basket across the bottom of a portrait phone', () => {
    const before = shares(BEFORE, BEFORE_PITCH, PORTRAIT);
    report('BEFORE, portrait, at rest', before);
    expect(before.basket).toBeGreaterThan(0.3);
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

  it('is clear of every part of the balloon, so nothing clips at the lens', () => {
    const near = clearance(NOW);
    process.stderr.write(`balloonEye: nearest part of the balloon to the eye ${near.toFixed(2)} m\n`);
    expect(near).toBeGreaterThan(0.3);
  });
});
