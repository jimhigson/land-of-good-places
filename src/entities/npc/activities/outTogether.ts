import type { CharacterIntent, DriverContext } from '../driver';
import type { NpcCharacter } from '../NpcCharacter';
import type { Outing } from '../together/outing';
import type { Activity, ActivityHold, ActivityHost } from './activity';

/**
 * **Out with somebody, or up on her jet pack**: one child's part in an
 * {@link Outing}, which says where she goes. `Outings` puts her in one; when
 * it is over she is her own again, wherever it has brought her.
 */
export class OutTogether implements Activity {
  readonly name = 'outTogether';
  private outing: Outing | null = null;
  private me: NpcCharacter | null = null;
  private readonly onOver: (outing: Outing, hers: boolean) => void;

  constructor(onOver: (outing: Outing, hers: boolean) => void) {
    this.onOver = onOver;
  }

  /** All of her while she is out to fly; on foot she still sees who comes by. */
  get hold(): ActivityHold {
    return this.onFoot ? 'intent' : 'child';
  }

  get busy(): boolean {
    return this.outing !== null;
  }

  get now(): Outing | null {
    return this.outing;
  }

  set(outing: Outing | null, me: NpcCharacter): void {
    this.outing = outing;
    this.me = me;
  }

  /** Only walking with somebody, which she may leave for something better: nobody is up in the air. */
  get onFoot(): boolean {
    return this.outing !== null && !this.outing.byAir;
  }

  /** She stops to talk to the player, or is done with it: whoever she is walking with stops too. */
  talks(now: boolean): void {
    if (this.me) this.outing?.talks(this.me, now);
  }

  /** Whoever she is walking with has stopped to talk to the player, and so will she. */
  get joinsIn(): boolean {
    return this.me !== null && this.outing !== null && this.outing.joinsIn(this.me);
  }

  /** Taken off to do something else (`WanderDriver.waitHere`, a snowball fight). */
  leave(): void {
    if (this.me) this.outing?.leave(this.me);
    this.outing = null;
  }

  update(host: ActivityHost, _context: DriverContext, intent: CharacterIntent): boolean {
    const { outing, me } = this;
    if (!outing || !me) return false;
    if (outing.phase === 'over' || !outing.members.includes(me)) {
      this.outing = null;
      // A flight by herself, or a walk the others came along on, was her own way somewhere.
      this.onOver(outing, outing.byAir ? outing.members.length < 2 : outing.guide === me);
      return false;
    }
    outing.steer(me, intent);
    const pleased = outing.aloft || outing.phase === 'talk' || outing.phase === 'up';
    intent.expression = host.blinking ? 'blink' : pleased ? 'happy' : 'neutral';
    return true;
  }
}
