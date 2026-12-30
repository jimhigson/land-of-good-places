import { Group, Vector3, type Object3D } from 'three';
import { ANIMAL_BALLOON } from '../art/models/balloonShape';
import { STRING_LENGTH } from '../art/models/balloons';
import type { AssetHandle } from '../art/style/asset';
import { draughtAt, type Wind } from '../world/wind';
import { BalloonBunch, SAIL, TetheredBalloon, type BalloonSize, type BunchAir } from './balloonBunch';
import { BalloonStrings } from './balloonString';

const wind: Wind = { x: 0, z: 0 };
const SIZE: BalloonSize = { ...ANIMAL_BALLOON, string: STRING_LENGTH };

const tiedParts = new WeakSet<Object3D>();

/**
 * Whether this is a tied balloon or its string, or a part of one. Those are soft,
 * as the ones in her hand are: a balloon on a string moves aside for her. What it
 * is tied to is not.
 */
export function isTiedBalloon(object: Object3D): boolean {
  for (let part: Object3D | null = object; part; part = part.parent) if (tiedParts.has(part)) return true;
  return false;
}

/**
 * **Balloons tied to something that stands still**, each by its own string: the
 * snake on the Reptile House's stall, the pet's place in a ferris wheel car. They
 * are all indoors, where there is only a draught. The same physics as the ones in her hand, in the space
 * of whatever {@link group} is put in, which stands upright.
 */
export class TiedBalloons {
  readonly group = new Group();
  private readonly tied: { readonly handle: AssetHandle; readonly body: TetheredBalloon; readonly bunch: BalloonBunch; readonly air: BunchAir }[] = [];
  private readonly strings: BalloonStrings;
  private readonly bodies: TetheredBalloon[] = [];

  /** The bodies, for the checks. */
  get balloons(): readonly TetheredBalloon[] {
    return this.bodies;
  }

  /** `handles` were made without strings; each is tied at the place given with it, facing `facing`. */
  constructor(balloons: readonly { readonly handle: AssetHandle; readonly at: Vector3; readonly facing: number; readonly size?: BalloonSize }[]) {
    this.strings = new BalloonStrings(balloons.length);
    this.group.add(this.strings.mesh);
    tiedParts.add(this.strings.mesh);
    for (const [i, { handle, at, facing, size = SIZE }] of balloons.entries()) {
      const body = new TetheredBalloon(size, i * 2.1);
      const bunch = new BalloonBunch();
      bunch.balloons.push(body);
      this.bodies.push(body);
      const up = new Vector3(0, 1, 0); // flat-ok: the shop's own frame, which stands upright
      this.tied.push({ handle, body, bunch, air: { hand: at, up, wind: new Vector3(), eddies: 1, head: at, headTop: at, headRadius: 0, her: null, facing } });
      this.group.add(handle.root);
      tiedParts.add(handle.root);
    }
    this.update(0, 0);
  }

  update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.tied.length; i += 1) {
      const { handle, body, bunch, air } = this.tied[i]!;
      draughtAt(elapsed, i, wind);
      air.wind.set(wind.x * SAIL, 0, wind.z * SAIL);
      bunch.update(dt, air, roomEnough);
      handle.root.position.copy(body.knot);
      handle.root.quaternion.copy(body.turn);
      handle.update?.(dt, elapsed);
    }
    this.strings.draw(this.bodies);
  }
}

const roomEnough = (): number => 10;
