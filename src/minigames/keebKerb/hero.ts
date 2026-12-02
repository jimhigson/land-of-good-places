import { Group } from 'three';
import { ABILITIES, type Ability } from './abilities';
import { createKeebKerbFigure, type KeebKerbExpression } from './figure';
import type { KeebKerbAsset } from './glbAsset';
import { createKeebKerbGlbFigure } from './glbFigure';
import { createOutfit, plainStance, type Outfit } from './outfits';
import { Persona, type PersonaAct } from './personas';
import { TrinketKit } from './trinkets';
import { TUNING } from './tuning';

/**
 * **Keeb-Kerb in the game**: the 3D Artist's figure (`glbFigure.ts`, from the
 * file the game loads behind the curtain), posed from the simulation each
 * frame. Given no file it is the primitive figure from `figure.ts` instead
 * (the keychain's), posed the same way.
 *
 * The figure is one body width wide; the game scales it to the collision box.
 * It faces the camera and turns towards whichever way it is walking, a
 * three-quarter view, so the face is always on screen.
 */

export interface HeroPose {
  /** -1 or 1. */
  readonly facing: number;
  /** Seconds, for the idle bob and the walk cycle. */
  readonly time: number;
  /** 0..1, how far into a walk stride (speed-scaled by the caller). */
  readonly walk: number;
  /** 0..1: how fast she is walking, of her top speed. Her personality walks with it. */
  readonly walking: number;
  /** Metres per second, up positive. Flops the ears. */
  readonly vy: number;
  readonly onGround: boolean;
  /** 0..1, eased by the caller: how puffed up she is. */
  readonly puff: number;
  /** 0..1, eased: how wide the mouth is open to inhale. */
  readonly inhale: number;
  /** 0..1, eased: cheeks full of a swallowed friend. */
  readonly full: number;
  /** True for a frame on and off while she blinks after a bump. */
  readonly hidden: boolean;
  /** -1..1: squashed flat (+) after landing, stretched tall (-) on take-off. */
  readonly squash: number;
  /**
   * The face the game asks for, from what she is doing. Her personality
   * (`personas.ts`) turns a resting, busy, bumped or happy face into her own.
   */
  readonly expression: KeebKerbExpression;
  /** 0..1, a wider smile. */
  readonly grin: number;
  /** Seconds since the last pose: springy ears and blinking. */
  readonly dt: number;
  /** The copy power she has: it transforms the whole of her (`outfits.ts`). */
  readonly ability: Ability | null;
  /** 0..1: how hard the ability is working (a zap, a spin, a bounce). */
  readonly busy: number;
  /** Radians about the vertical: a Leaf spin. */
  readonly spin: number;
}

export interface HeroModel {
  readonly root: Group;
  /** Body widths to metres: set once by the game. */
  setSize(width: number): void;
  pose(pose: HeroPose): void;
  /** What her personality made of the last pose: the face she pulled, and how she nodded. */
  readonly acted: Readonly<PersonaAct>;
  dispose(): void;
}

/** Seconds of the spin that changes her into a power, or back. Halfway round, side on, she changes. */
const TRANSFORM_TIME = 0.5;

export function createHero(asset: KeebKerbAsset | null = null): HeroModel {
  const figure = asset
    ? createKeebKerbGlbFigure(asset, { outlines: true, earPhysics: TUNING })
    : createKeebKerbFigure({ detail: 'full', outlines: true, expressive: true, earPhysics: TUNING });
  const rig = figure.rig;
  if (!rig) throw new Error('keebKerb hero: an expressive figure always has a rig');
  // The figure inside a holder the game places, so a power can lift, rock and
  // squash her without fighting the game over the figure's own position.
  const root = new Group();
  root.name = 'keebKerb:hero';
  root.add(figure.root);
  // Every power's outfit is built now, and only put on or taken off in play.
  const kit = new TrinketKit();
  const outfits = new Map<Ability, Outfit>();
  for (const ability of ABILITIES) outfits.set(ability, createOutfit(kit, rig, ability));
  const stance = plainStance();
  const persona = new Persona();
  const acted: PersonaAct = { expression: 'calm', grin: 0, nod: 0 };
  let size = 1;
  /** The power she is wearing, and the one she is turning into. */
  let wearing: Ability | null = null;
  let becoming: Ability | null = null;
  let transform = TRANSFORM_TIME;
  let first = true;
  const putOn = (ability: Ability | null): void => {
    if (wearing) outfits.get(wearing)?.wear(false);
    wearing = ability;
    const outfit = ability ? outfits.get(ability) : undefined;
    outfit?.wear(true);
    rig.wearLook?.(ability);
    rig.paint(outfit?.palette ?? null);
  };
  return {
    root,
    setSize(width) {
      size = width;
      figure.setSize(width);
    },
    pose(pose: HeroPose): void {
      root.visible = !pose.hidden;
      if (pose.ability !== becoming) {
        becoming = pose.ability;
        // A power carried in from the last level is simply worn; a new one
        // (or losing one) is a spin and a pop, changing halfway round.
        if (first) putOn(becoming);
        else transform = 0;
      }
      first = false;
      transform = Math.min(TRANSFORM_TIME, transform + Math.max(0, pose.dt));
      const t = transform / TRANSFORM_TIME;
      if (t >= 0.5 && wearing !== becoming) putOn(becoming);
      const eased = t * t * (3 - 2 * t);
      const pop = 1 + Math.sin(Math.PI * t) * 0.28;

      stance.lift = 0;
      stance.lean = 0;
      stance.wide = 1;
      stance.tall = 1;
      stance.earRaise[0] = 0;
      stance.earRaise[1] = 0;
      stance.earStiffness = 1;
      stance.earDrag = 1;
      stance.coil = 1;
      const outfit = wearing ? outfits.get(wearing) : undefined;
      outfit?.animate({ time: pose.time, onGround: pose.onGround, busy: pose.busy, facing: pose.facing }, stance);
      persona.wear(wearing ?? 'base');
      persona.act({ time: pose.time, dt: pose.dt, onGround: pose.onGround, walking: pose.walking, mood: pose.expression }, stance, acted);

      figure.root.position.y = stance.lift * size;
      figure.root.rotation.set(0, pose.spin + eased * Math.PI * 2, stance.lean);
      figure.root.scale.set(stance.wide * pop, stance.tall * pop, stance.wide * pop);
      figure.pose({
        ...pose,
        // Her stride grows and dies with her speed, so standing still is
        // exactly her rest pose, whatever phase the walk stopped in.
        stride: pose.walking,
        expression: acted.expression,
        grin: Math.max(pose.grin, acted.grin),
        nod: acted.nod,
        earRaise: stance.earRaise,
        earStiffness: stance.earStiffness,
        earDrag: stance.earDrag,
        coil: stance.coil,
      });
    },
    acted,
    dispose: () => {
      figure.dispose();
      kit.dispose();
    },
  };
}
