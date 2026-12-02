import PERSONAS from '../../art/assets/keebKerbPersonas.json' with { type: 'json' };
import type { Ability } from './abilities';
import type { KeebKerbExpression } from './figure';
import type { Stance } from './outfits';
import { TUNING } from './tuning';

/**
 * **Each look's personality** — one owner. Jim, 2 December, on the forms:
 * *"the character's personal/attitude needs to change as well. boing should be
 * excitable, spark angry etc, their pose and face should represent this"*.
 *
 * | look   | is                 | face       | standing about                       | going                | bumped                     | a treat              |
 * |--------|--------------------|------------|--------------------------------------|----------------------|----------------------------|----------------------|
 * | base   | cheerful, curious  | cheerful   | bobs, tilts her head this way & that | a skip in her step   | ouch                       | happy, and a hop     |
 * | Bubble | dreamy, giggly     | dreamy     | leans back, drifts, giggles          | glides, floating     | a gasp, then a giggle      | a giggle             |
 * | Spark  | cross, never scary | cross      | leans in, huffs                      | stomps               | ouch, then stamps, furious | a fierce grin        |
 * | Leaf   | calm, shy          | shy        | sways, now and then hides her face   | head down            | ouch, then hides           | blushes, wiggles     |
 * | Boing  | excitable          | gleeful    | can't keep still: wiggles and hops   | over-bounces landing | ouch, and bounces          | squeals: a big leap  |
 *
 * It plays on top of what the game asks for (`mood`, the face `view.ts`
 * picks from what she is doing) and of the power's own stance
 * (`outfits.ts`): a resting or busy face becomes the look's own, and its moves
 * add to the stance. Every idle beat is a function of the pose's clock alone
 * (which slot of its gap the clock is in, and a hash of that slot), so a
 * paused clock stills her, a run looks the same every time and at every frame
 * rate, and taking a power off leaves nothing of it behind. Only what happens
 * to her (a bump, a treat, a landing) and how long she has been standing about
 * are remembered. How far each look leans at rest is the Artist's, beside her
 * model ({@link PERSONA_REST}); every other number is in `tuning.ts`.
 */

/** A copy power, or none. */
export type Look = Ability | 'base';

export interface PersonaFaces {
  /** Standing about. */
  readonly rest: KeebKerbExpression;
  /** On the move, in the air, or using the power. */
  readonly going: KeebKerbExpression;
  /** The moment she is bumped. */
  readonly bumped: KeebKerbExpression;
  /** A berry, a checkpoint, a new power. */
  readonly treat: KeebKerbExpression;
}

export const PERSONA_FACES: Readonly<Record<Look, PersonaFaces>> = {
  base: { rest: 'cheerful', going: 'determined', bumped: 'ouch', treat: 'happy' },
  bubble: { rest: 'dreamy', going: 'dreamy', bumped: 'surprised', treat: 'happy' },
  spark: { rest: 'cross', going: 'cross', bumped: 'ouch', treat: 'fierce' },
  leaf: { rest: 'shy', going: 'calm', bumped: 'ouch', treat: 'shy' },
  boing: { rest: 'gleeful', going: 'gleeful', bumped: 'ouch', treat: 'gleeful' },
};

/**
 * Radians, each look at rest: `nod` leans her top towards you (+) or back,
 * `tilt` rocks her to her left (+). The Artist's, written beside the model
 * (`art/blend/keeb_kerb_constants.py` PERSONAS, exported to
 * `keebKerbPersonas.json`), so the model's rest pose and the game's agree.
 */
export const PERSONA_REST: Readonly<Record<Look, { readonly nod: number; readonly tilt: number }>> = PERSONAS.personas;

export interface PersonaMoment {
  /** Seconds: the pose's clock. */
  readonly time: number;
  /** Seconds since the last pose. */
  readonly dt: number;
  readonly onGround: boolean;
  /** 0..1: how fast she is walking, of her top speed. */
  readonly walking: number;
  /** The face the game asks for. */
  readonly mood: KeebKerbExpression;
}

/** What a persona adds to the face. */
export interface PersonaAct {
  expression: KeebKerbExpression;
  /** 0..1: a wider smile. */
  grin: number;
  /** Radians: leans her top towards you (+) or back. */
  nod: number;
}

/** 0..1..0 over a beat `u` in 0..1; 0 outside it. */
const swell = (u: number): number => (u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0);

/** A stomp at each footfall: sharp, mostly 0. */
const footfall = (t: number, rate: number): number => Math.max(0, Math.sin(t * rate)) ** 6;

/** 0..1, the same for the same slot every time. */
function hash(slot: number, salt: number): number {
  let h = Math.imul(slot ^ salt, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

/**
 * An idle beat `length` long at time `t`: once in every `gap` of the clock,
 * starting somewhere in the middle of it (0 outside a beat, 1 at its height).
 */
function beat(t: number, gap: number, length: number, salt: number): number {
  const slot = Math.floor(t / gap);
  let most = 0;
  for (const k of [slot - 1, slot]) most = Math.max(most, swell((t - (k + 0.2 + 0.6 * hash(k, salt)) * gap) / length));
  return most;
}

/** Seconds of standing about before idle beats play in full (and of moving before they stop). */
const SETTLE_IN = 0.3;
/** Seconds a curious head tilt takes to swing to its next way. */
const TILT_SWING = 0.5;
/** The curious head tilt's ways, in turn. */
const CURIOUS_WAYS = [0, 1, 0, -1] as const;

export class Persona {
  private look: Look = 'base';
  /** 0..1: how far she has settled into standing about. */
  private idle = 1;
  /** Seconds since each of these began. */
  private sinceBump = Infinity;
  private sinceTreat = Infinity;
  private sinceLanding = Infinity;
  private wasGround = true;
  private wasMood: KeebKerbExpression = 'calm';

  wear(look: Look): void {
    this.look = look;
  }

  get faces(): PersonaFaces {
    return PERSONA_FACES[this.look];
  }

  /** Adds this look's moves to `stance` and fills `out` with its face. */
  act(moment: PersonaMoment, stance: Stance, out: PersonaAct): void {
    const { time: t, onGround, walking, mood } = moment;
    const dt = Math.max(0, moment.dt);
    const faces = PERSONA_FACES[this.look];
    const rest = PERSONA_REST[this.look];

    // What just happened.
    this.sinceBump += dt;
    this.sinceTreat += dt;
    this.sinceLanding += dt;
    if (mood === 'ouch' && this.wasMood !== 'ouch') this.sinceBump = 0;
    if (mood === 'happy' && this.wasMood !== 'happy') this.sinceTreat = 0;
    if (onGround && !this.wasGround) this.sinceLanding = 0;
    this.wasMood = mood;
    this.wasGround = onGround;

    // Idle beats (a giggle, a huff, a peek, a hop) play only while she is
    // standing about.
    const still = onGround && walking < 0.05 && (mood === 'calm' || mood === 'determined');
    this.idle = Math.max(0, Math.min(1, this.idle + (still ? dt : -dt) / SETTLE_IN));
    const idle = this.idle;

    out.expression = mood === 'calm' ? faces.rest : mood === 'determined' ? faces.going : mood === 'ouch' ? faces.bumped : mood === 'happy' ? faces.treat : mood;
    out.grin = mood === 'happy' ? 1 : 0;
    out.nod = 0;
    const bumpOver = this.sinceBump >= TUNING.bumpTime * 0.55;

    switch (this.look) {
      case 'base': {
        // Curious: her head tilts one way, straight, the other way, straight,
        // a new way every gap.
        const slot = Math.floor(t / TUNING.curiousGap);
        const way = (k: number): number => CURIOUS_WAYS[((k % 4) + 4) % 4]! * TUNING.curiousTilt;
        const u = Math.min(1, (t - slot * TUNING.curiousGap) / TILT_SWING);
        stance.lean += rest.tilt + way(slot - 1) + (way(slot) - way(slot - 1)) * u * u * (3 - 2 * u);
        stance.tall += Math.sin(t * 3.2) * TUNING.cheerfulBob;
        if (onGround) stance.lift += Math.abs(Math.sin(t * 9)) * TUNING.cheerfulSkip * walking;
        stance.lift += swell(this.sinceTreat / 0.4) * TUNING.treatHop;
        break;
      }
      case 'bubble': {
        out.nod = rest.nod - 0.05 * walking;
        stance.lean += rest.tilt + Math.sin(t * 0.9) * TUNING.bubbleDrift;
        stance.lift += TUNING.bubbleGlide * walking;
        // A giggle: idle, after a treat, and once a bump's gasp is over.
        const giggle = Math.max(
          beat(t, TUNING.giggleGap, TUNING.giggleTime, 0xb0) * idle,
          swell(this.sinceTreat / TUNING.giggleTime),
          bumpOver ? swell((this.sinceBump - TUNING.bumpTime * 0.55) / TUNING.giggleTime) : 0,
        );
        if (giggle > 0.15 && mood !== 'ouch' && mood !== 'surprised' && mood !== 'full') {
          out.expression = 'happy';
          out.grin = 1;
        }
        stance.lean += Math.sin(t * 34) * TUNING.giggleShake * giggle;
        stance.tall += Math.sin(t * 34) * 0.025 * giggle;
        break;
      }
      case 'spark': {
        out.nod = rest.nod;
        stance.lean += rest.tilt;
        // A huff: she swells, leans in, and lets it out.
        const huff = beat(t, TUNING.huffGap, TUNING.huffTime, 0x5a) * idle;
        stance.wide += TUNING.huffSwell * huff;
        stance.tall -= TUNING.huffSwell * 0.6 * huff;
        out.nod += 0.12 * huff;
        // Stomping along.
        const stomp = onGround ? footfall(t, 11) * walking : 0;
        // Cross after a bump: furious, stamping on the spot.
        const furious = bumpOver && this.sinceBump < TUNING.bumpTime * 0.55 + TUNING.crossTime;
        const stamp = furious && onGround ? footfall(t, 15) : 0;
        if (furious && mood !== 'ouch') out.expression = 'fierce';
        stance.tall -= TUNING.stompDepth * Math.max(stomp, stamp);
        stance.wide += TUNING.stompDepth * 0.6 * Math.max(stomp, stamp);
        out.nod += 0.06 * Math.max(stomp, stamp);
        if (furious) stance.lean += Math.sin(t * 22) * 0.04;
        break;
      }
      case 'leaf': {
        out.nod = rest.nod + 0.05 * walking;
        stance.lean += rest.tilt + Math.sin(t * 1.1) * TUNING.shySway;
        // Hiding her face, now and then, and after a bump.
        const hide = Math.max(
          beat(t, TUNING.peekGap, TUNING.peekTime, 0x1e) * idle,
          bumpOver ? swell((this.sinceBump - TUNING.bumpTime * 0.55) / TUNING.hideTime) * 1.4 : 0,
        );
        out.nod += TUNING.peekNod * hide;
        stance.tall -= 0.04 * hide;
        if (hide > 0.2 && mood !== 'ouch' && mood !== 'surprised' && mood !== 'full') out.expression = 'shy';
        // A treat: a bashful wiggle.
        const pleased = swell(this.sinceTreat / 0.8);
        stance.lean += Math.sin(t * 14) * 0.04 * pleased;
        break;
      }
      case 'boing': {
        out.nod = rest.nod;
        stance.lean += rest.tilt + Math.sin(t * 7.3) * TUNING.boingWiggle;
        stance.lift += beat(t, TUNING.boingHopGap, TUNING.boingHopTime, 0xb1) * idle * TUNING.boingHop;
        // Over-bouncing: three ever-smaller rebounds after every landing.
        const u = this.sinceLanding / TUNING.boingReboundTime;
        if (u < 1) stance.lift += TUNING.boingRebound * Math.abs(Math.sin(3 * Math.PI * u)) * (1 - u) ** 1.5;
        // A squeal of joy: a big leap, ears flung up.
        const squeal = swell(this.sinceTreat / TUNING.squealTime);
        stance.lift += TUNING.squealHop * squeal;
        stance.earRaise[0] += 0.8 * squeal;
        stance.earRaise[1] += 0.8 * squeal;
        if (squeal > 0) out.grin = 1;
        break;
      }
    }
  }
}
