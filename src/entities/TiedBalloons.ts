import { Group, Vector3 } from 'three';
import { BALLOON_SHAPE } from '../art/models/balloonShape';
import { STRING_LENGTH, type BalloonHandle } from '../art/models/balloons';
import { BalloonBunch, TetheredBalloon, type BunchAir } from './balloonBunch';
import { BalloonStrings } from './balloonString';

/** The draught from an open shop front, metres a second. */
const DRAUGHT = 0.5;

/**
 * **Balloons tied to something that stands still**, each by its own string: the
 * balloon shop's counter. The same physics as the ones in her hand, in the space
 * of whatever {@link group} is put in, which stands upright.
 */
export class TiedBalloons {
  readonly group = new Group();
  private readonly tied: { readonly handle: BalloonHandle; readonly body: TetheredBalloon; readonly bunch: BalloonBunch; readonly air: BunchAir }[] = [];
  private readonly strings: BalloonStrings;
  private readonly bodies: TetheredBalloon[] = [];

  /** `handles` were made without strings; each is tied at the place given with it, facing `facing`. */
  constructor(balloons: readonly { readonly handle: BalloonHandle; readonly at: Vector3; readonly facing: number }[]) {
    this.strings = new BalloonStrings(balloons.length);
    this.group.add(this.strings.mesh);
    for (const [i, { handle, at, facing }] of balloons.entries()) {
      const body = new TetheredBalloon({ radius: BALLOON_SHAPE.bump, neck: BALLOON_SHAPE.middle, string: STRING_LENGTH }, i * 2.1);
      const bunch = new BalloonBunch();
      bunch.balloons.push(body);
      this.bodies.push(body);
      const up = new Vector3(0, 1, 0); // flat-ok: the shop's own frame, which stands upright
      this.tied.push({ handle, body, bunch, air: { hand: at, up, wind: new Vector3(), head: at, headTop: at, headRadius: 0, facing } });
      this.group.add(handle.root);
    }
    this.update(0, 0);
  }

  update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.tied.length; i += 1) {
      const { handle, body, bunch, air } = this.tied[i]!;
      air.wind.set(Math.sin(elapsed * 0.7 + i * 2) * DRAUGHT, 0, Math.sin(elapsed * 0.43 + i) * DRAUGHT);
      bunch.update(dt, air, roomEnough);
      handle.root.position.copy(body.knot);
      handle.root.quaternion.copy(body.turn);
    }
    this.strings.draw(this.bodies);
  }
}

const roomEnough = (): number => 10;
