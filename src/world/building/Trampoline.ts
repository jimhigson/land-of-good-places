import { CylinderGeometry, Group, Mesh, TorusGeometry } from 'three';
import { TRAMPOLINE_MAX_LAUNCH, TRAMPOLINE_MIN_LAUNCH } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { Spring } from '../../core/Spring';
import { castAndReceive, interiorMaterial } from './parts';
import { markMoving, markSolid } from './solidMarks';

/** Decoration that takes light but does not cast. */
function receiveOnly(mesh: Mesh): Mesh {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
import {
  BUILDING_BASE_Y,
  TRAMPOLINE_RADIUS,
  TRAMPOLINE_X,
  TRAMPOLINE_Z,
} from './layout';
import { CASTLE_ROOF, floorX, floorZ } from './floors';

/** How long after a bounce a second one still counts as "again!". */
const COMBO_WINDOW = 2.6;

/**
 * **How high the springy surface is over the floor it stands on**, metres: the
 * drawn pad's top (its 0.16 m slab centred at 0.24). The one owner of the
 * number — {@link Trampoline.surfaceY} stands on it, and the roof garden's
 * guard over the battlements (`Shell.ts`'s `ROOF_GUARD_TOP`) is as tall
 * as a launch from it reaches.
 */
export const TRAMPOLINE_SURFACE_HEIGHT = 0.32;

/** How snappy the pad's squash spring is pulled back towards flat. */
const SQUASH_STIFFNESS = 190;
/** How quickly the squash spring's own overshoot dies out. */
const SQUASH_DAMPING = 12;

/**
 * The trampoline, on the ground floor under a shaft that runs up to deck two.
 *
 * Bounce again the moment you land and you go higher — three good bounces clear
 * two whole storeys. The pad squashes as you hit it and springs back past its
 * rest size, which is most of what makes it feel bouncy.
 */
export class Trampoline {
  readonly group = new Group();

  private readonly pad: Mesh;
  // A critically-under-damped spring: overshoots once, then settles — the
  // same `Spring` primitive `entities/WornKeychain.ts`'s pendulum and Spooky
  // House's "boing" use, one owner instead of a hand-duplicated copy of the
  // same formula (CLAUDE.md's "one owner; everyone else asks").
  private readonly squash = new Spring();
  private comboTimer = 0;
  private combo = 0;

  constructor() {
    this.group.name = 'trampoline';
    this.group.position.set(TRAMPOLINE_X, 0, TRAMPOLINE_Z);

    this.pad = castAndReceive(
      new Mesh(
        new CylinderGeometry(TRAMPOLINE_RADIUS, TRAMPOLINE_RADIUS, 0.16, 28),
        interiorMaterial(PALETTE.trampolinePad, 0.55),
      ),
    );
    this.pad.position.y = 0.24;
    // **Solid as drawn** (#891), and the pad a moving solid: it squashes down
    // under her and springs back, and the solid goes with it every step
    // (`Physics.movingSolid`). Its top is where she lands, and the bounce is
    // asked of where she stands ({@link covers}, {@link surfaceY}).
    this.group.add(markMoving(this.pad, 'hull', 'trampoline pad'));

    const rim = receiveOnly(
      new Mesh(
        new TorusGeometry(TRAMPOLINE_RADIUS + 0.06, 0.22, 8, 30),
        interiorMaterial(PALETTE.trampolineRim, 0.55),
      ),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.24;
    // Its own triangles: a hull would fill the ring and bury the pad.
    this.group.add(markSolid(rim, 'mesh', 'trampoline rim'));

    const skirt = receiveOnly(
      new Mesh(
        new CylinderGeometry(TRAMPOLINE_RADIUS + 0.06, TRAMPOLINE_RADIUS + 0.3, 0.3, 16),
        interiorMaterial(PALETTE.buildingTrimDeep, 0.75),
      ),
    );
    skirt.position.y = 0.09;
    this.group.add(markSolid(skirt, 'hull', 'trampoline skirt'));
  }

  /** World height of the springy surface. */
  get surfaceY(): number {
    return BUILDING_BASE_Y + TRAMPOLINE_SURFACE_HEIGHT;
  }

  /** True if this world point is over the pad. */
  covers(x: number, z: number): boolean {
    // On the roof garden, where it is drawn (`Building` adds it to that
    // floor's group) and where its zone is. Asked of the mall's coordinates,
    // as it was from the day the floors became separate spaces, nobody on
    // the roof was ever over it and it bounced nobody.
    const dx = x - floorX(CASTLE_ROOF, TRAMPOLINE_X);
    const dz = z - floorZ(CASTLE_ROOF, TRAMPOLINE_Z);
    return dx * dx + dz * dz <= TRAMPOLINE_RADIUS * TRAMPOLINE_RADIUS;
  }

  /**
   * Call when a walker touches down on the pad. Returns the launch speed, or
   * zero if they were not really on it.
   */
  bounce(): number {
    this.combo = this.comboTimer > 0 ? Math.min(this.combo + 1, 2) : 0;
    this.comboTimer = COMBO_WINDOW;
    this.squash.value = 0.55;
    this.squash.velocity = 0;
    this.squash.target = 0;
    const t = this.combo / 2;
    return TRAMPOLINE_MIN_LAUNCH + (TRAMPOLINE_MAX_LAUNCH - TRAMPOLINE_MIN_LAUNCH) * t;
  }

  update(dt: number): void {
    if (this.comboTimer > 0) this.comboTimer -= dt;

    this.squash.update(dt, SQUASH_STIFFNESS, SQUASH_DAMPING);

    const scaleY = 1 - this.squash.value;
    this.pad.scale.set(
      1 + this.squash.value * 0.14,
      Math.max(0.15, scaleY),
      1 + this.squash.value * 0.14,
    );
    this.pad.position.y = 0.24 - this.squash.value * 0.16;
  }
}
