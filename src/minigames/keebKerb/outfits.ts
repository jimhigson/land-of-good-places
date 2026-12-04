import { CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, type Material, Mesh, type Object3D, OctahedronGeometry, TorusGeometry } from 'three';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import type { Ability } from './abilities';
import type { KeebKerbPalette, KeebKerbRig } from './figure';
import type { TrinketKit } from './trinkets';
import { TUNING } from './tuning';

/**
 * **What each copy power does to the whole of Keeb-Kerb** — one owner.
 *
 * Jim, 2 December: *"the powers aren't distinctive enough … they include the
 * whole character changing colour, changing stance, carrying an item, etc, we
 * should be more like this, not just a hat."* So a power transforms her, in
 * our own way, enough that the four tell apart as tiny silhouettes:
 *
 * | power  | checks          | ears                  | carries / wears          | stance                 |
 * |--------|-----------------|-----------------------|--------------------------|------------------------|
 * | Bubble | aqua and pearl  | one held out          | a bubble wand in an ear, | a floaty bob           |
 * |        |                 |                       | glossy shines, bubbles   |                        |
 * | Spark  | yellow and blue | stiff zig-zags, up    | crackling sparks and ink | a twitchy crouch       |
 * | Leaf   | two greens      | leaves, flapping      | a giant sprout in flower,| a sway                 |
 * |        |                 |                       | petals trailing          |                        |
 * | Boing  | violet and lilac| coiled springs        | spring boots             | bouncing, squashed wide|
 *
 * Each look's face and attitude, its personality, is `personas.ts`'s. The
 * eyes, the check pattern and the boots' shape always stay, so it is still
 * her.
 *
 * **On the Artist's figure** (`glbFigure.ts`, {@link KeebKerbRig.authored})
 * the file carries each look's own ears, item and springs, and its rest pose:
 * an outfit there builds none of its shape and holds none of its stance, only
 * the palette, the effects round her (bubbles, sparks, petals) and the motion
 * on top of the rest (a bob, a twitch, a flap, a bounce). Everything is built when the game starts, from the same
 * toon materials as everything else (colours are uniforms, the checks are
 * vertex colours), so a power never links a new program mid-play.
 */

/** What is going on this frame, for an outfit's moves. */
export interface OutfitMoment {
  /** Seconds. */
  readonly time: number;
  readonly onGround: boolean;
  /** 0..1: how hard the power is working (a zap, a spin, a bounce). */
  readonly busy: number;
  /** -1 or 1. */
  readonly facing: number;
}

/** How a power stands her: filled in by {@link Outfit.animate}, starting from {@link plainStance}. */
export interface Stance {
  /** Body widths she is lifted off the ground: spring boots, a hover, a hop. */
  lift: number;
  /** Radians she rocks side to side. */
  lean: number;
  /** Over 1 is wider; under 1, lower. */
  wide: number;
  tall: number;
  /** Radians each ear (left, right) is lifted beyond its rest spread. */
  readonly earRaise: [number, number];
  /** Times the ragdoll ears' stiffness: stiff for Spark, springy for Boing. */
  earStiffness: number;
  /** Times their drag: under 1, a wobble lasts longer. */
  earDrag: number;
  /** The Artist's Boing: how far her springs are squashed, 0.55 to 1 at rest. */
  coil: number;
}

export function plainStance(): Stance {
  return { lift: 0, lean: 0, wide: 1, tall: 1, earRaise: [0, 0], earStiffness: 1, earDrag: 1, coil: 1 };
}

export interface Outfit {
  readonly ability: Ability;
  readonly palette: KeebKerbPalette;
  /** Puts it on (repainting her, swapping ears) or takes it off. */
  wear(on: boolean): void;
  /** Moves its parts and fills in `stance`. Only called while worn. */
  animate(moment: OutfitMoment, stance: Stance): void;
}

/** A little deterministic random, so sparks crackle the same way every run. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Builds `ability`'s outfit onto `rig`, hidden. `kit` owns what it makes. */
export function createOutfit(kit: TrinketKit, rig: KeebKerbRig, ability: Ability, outlines = true): Outfit {
  const paint = (colour: number): Material => kit.material(toonMaterial(colour));
  const glass = (colour: number, opacity: number): Material => kit.material(toonMaterial(colour, { transparent: true, opacity }));
  const ink = (mesh: Mesh, thickness: number, colour: number): void => {
    if (!outlines) return;
    const line = addOutline(mesh, thickness, inkTint(colour));
    kit.geometry(line.geometry);
    kit.material(line.material as Material);
  };
  /** Everything this outfit adds, shown and hidden together. */
  const parts: Group[] = [];
  const part = (parent: Object3D): Group => {
    const group = new Group();
    group.visible = false;
    parent.add(group);
    parts.push(group);
    return group;
  };
  const show = (on: boolean): void => {
    for (const group of parts) group.visible = on;
  };
  /** The Artist's figure carries the look's shape and rest pose itself. */
  const authored = rig.authored === true;

  switch (ability) {
    // ------------------------------------------------------------- Bubble
    case 'bubble': {
      const palette: KeebKerbPalette = { checkA: 0x5ccaff, checkB: 0xf4fbff, ear: 0x2fa3e0, earInner: 0xdff5ff, boot: 0xe6ddff, cuff: 0x8fe3ff };
      const white = paint(0xffffff);
      const candy = paint(0xff8fcf);
      const film = glass(0xbff0ff, 0.45);
      // Glossy shines on the ball, high on the side away from the face, and a
      // bubble wand held out in her right ear, blowing a bubble.
      let blown: Mesh | null = null;
      if (!authored) {
        const gloss = part(rig.body);
        for (const [x, y, z, size] of [
          [-0.5, 0.42, 0.75, 1],
          [-0.62, 0.12, 0.78, 0.55],
        ] as const) {
          const length = Math.hypot(x, y, z);
          const shine = new Mesh(kit.sphere, white);
          shine.scale.set(0.13 * size, 0.075 * size, 0.03);
          shine.position.set((x / length) * 0.49, rig.middle + (y / length) * 0.5, (z / length) * 0.49);
          shine.rotation.order = 'YXZ';
          shine.rotation.y = Math.atan2(x, z);
          shine.rotation.x = -Math.asin(y / length);
          shine.rotation.z = 0.7;
          gloss.add(shine);
        }
        const held = rig.earAt(1, rig.earLength * 0.82);
        const wand = part(held.joint);
        wand.position.set(0, held.y, 0.07);
        const stick = new Mesh(kit.geometry(new CylinderGeometry(0.02, 0.02, 0.32, 6)), candy);
        stick.position.y = -0.16;
        wand.add(stick);
        const ring = new Mesh(kit.geometry(new TorusGeometry(0.12, 0.028, 6, 18)), candy);
        ring.position.y = -0.32 - 0.12;
        wand.add(ring);
        ink(ring, 0.022, 0xff8fcf);
        const sheet = new Mesh(kit.sphere, film);
        sheet.scale.set(0.2, 0.2, 0.02);
        sheet.position.copy(ring.position);
        wand.add(sheet);
        blown = new Mesh(kit.sphere, film);
        blown.position.set(0, ring.position.y, 0.08);
        wand.add(blown);
      }
      // Little bubbles rising round her.
      const rising = part(rig.frame);
      const bubbles: Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const bubble = new Mesh(kit.sphere, film);
        rising.add(bubble);
        bubbles.push(bubble);
      }
      return {
        ability,
        palette,
        wear(on) {
          show(on);
        },
        animate(moment, stance) {
          const t = moment.time;
          // A floaty bob, a gentle rock, and one ear held out with the wand
          // (the Artist's holds it in her hand, and rests her ears herself).
          const bob = Math.sin(t * 2.4);
          stance.lift = moment.onGround ? (authored ? 0 : 0.05) + bob * 0.04 : 0;
          stance.lean = Math.sin(t * 1.5) * 0.05;
          stance.earRaise[1] = bob * 0.08;
          if (!authored) {
            stance.wide = 1.04;
            stance.earRaise[0] = 0.15;
            stance.earRaise[1] += 0.95;
          }
          stance.earStiffness = TUNING.earBubbleStiffness;
          const grow = (t * (0.7 + moment.busy * 2)) % 1;
          if (blown) {
            blown.scale.setScalar(0.06 + grow * 0.34);
            blown.position.x = grow * 0.12;
          }
          for (const [i, bubble] of bubbles.entries()) {
            const phase = (t * 0.45 + i / bubbles.length) % 1;
            bubble.position.set(Math.sin(i * 2.4 + t) * 0.62, 0.2 + phase * 1.5, 0.25 + (i % 2) * 0.1);
            bubble.scale.setScalar((0.08 + (i % 3) * 0.03) * Math.min(1, (1 - phase) * 5));
          }
        },
      };
    }

    // -------------------------------------------------------------- Spark
    case 'spark': {
      const palette: KeebKerbPalette = { checkA: 0xffe03a, checkB: 0x3d6dff, ear: 0xffc21a, earInner: 0x3d6dff, boot: 0x2b3fae, cuff: 0xffe03a };
      const bolt = paint(0xffd21a);
      const spark = paint(0xfffbe0);
      const blue = paint(0x7fe9ff);
      // Stiff zig-zag ears, standing up off her head like bolts.
      if (!authored) {
        const zig: readonly (readonly [number, number])[] = [
          [0, 0.02],
          [0.1, -0.2],
          [-0.05, -0.36],
          [0.1, -0.6],
        ];
        for (const [index, pivot] of rig.ears.entries()) {
          const side = index === 0 ? -1 : 1;
          const ear = part(pivot);
          for (let k = 1; k < zig.length; k++) {
            const [x0, y0] = zig[k - 1]!;
            const [x1, y1] = zig[k]!;
            const dx = (x1 - x0) * side;
            const dy = y1 - y0;
            const length = Math.hypot(dx, dy);
            const segment = new Mesh(kit.geometry(new CapsuleGeometry(0.065, length, 3, 8)), bolt);
            segment.position.set(((x0 + x1) / 2) * side, (y0 + y1) / 2, 0);
            segment.rotation.z = Math.atan2(-dx, dy);
            segment.scale.z = 0.6;
            ear.add(segment);
            ink(segment, 0.025, 0x3d6dff);
          }
          const [xl, yl] = zig[zig.length - 1]!;
          const tip = new Mesh(kit.geometry(new ConeGeometry(0.075, 0.2, 6)), bolt);
          tip.position.set(xl * side - 0.03 * side, yl - 0.08, 0);
          tip.rotation.z = Math.PI + 0.25 * side;
          tip.scale.z = 0.6;
          ear.add(tip);
        }
      }
      // Sparks crackling round her.
      const crackle = part(rig.frame);
      const sparks: Mesh[] = [];
      const shape = kit.geometry(new OctahedronGeometry(0.085, 0));
      for (let i = 0; i < 7; i++) {
        const one = new Mesh(shape, i % 3 === 0 ? blue : spark);
        crackle.add(one);
        sparks.push(one);
      }
      const roll = random(0x5a17);
      let rerollIn = 0;
      let lastTime = 0;
      return {
        ability,
        palette,
        wear(on) {
          show(on);
          rig.plainEars(!on);
          if (!on) rig.ink(null);
        },
        animate(moment, stance) {
          const t = moment.time;
          // A twitchy crouch, ears up and flicking.
          const twitch = Math.sin(t * 31) * 0.012 + Math.sin(t * 47) * 0.008;
          const up = authored ? 0 : 2.3;
          stance.wide = authored ? 1 : 1.08;
          stance.tall = (authored ? 1 : 0.88) + twitch;
          stance.earRaise[0] = up + Math.sin(t * 19) * 0.06;
          stance.earRaise[1] = up + Math.sin(t * 23 + 1) * 0.06;
          stance.earStiffness = TUNING.earSparkStiffness;
          const step = Math.max(0, t - lastTime);
          lastTime = t;
          rerollIn -= step;
          if (rerollIn <= 0) {
            rerollIn = 0.07;
            const busy = moment.busy > 0;
            for (const one of sparks) {
              one.visible = roll() < (busy ? 0.9 : 0.5);
              const angle = roll() * Math.PI * 2;
              const reach = 0.55 + roll() * (busy ? 0.5 : 0.25);
              one.position.set(Math.cos(angle) * reach, 0.55 + Math.sin(angle) * reach * 0.9, 0.3);
              one.rotation.set(roll() * 3, roll() * 3, 0);
              one.scale.setScalar(0.7 + roll() * 0.8);
            }
            // The ink round her crackles electric now and then.
            rig.ink(roll() < (busy ? 0.6 : 0.22) ? 0x7fe9ff : null);
          }
        },
      };
    }

    // --------------------------------------------------------------- Leaf
    case 'leaf': {
      const palette: KeebKerbPalette = { checkA: 0xc8f08a, checkB: 0x4fbf4a, ear: 0x3f9e46, earInner: 0xc8f08a, boot: 0xb07a45, cuff: 0xe6f7b0 };
      const leafGreen = paint(0x5cc24f);
      const rib = paint(0xe2f8a8);
      const petal = paint(0xff9ad5);
      const middle = paint(0xffe066);
      // Leaf ears, held out like wings, and the sprout grown giant, in flower.
      if (!authored) {
        for (const pivot of rig.ears) {
          const ear = part(pivot);
          const blade = new Mesh(kit.sphere, leafGreen);
          blade.scale.set(0.3, 0.72, 0.08);
          blade.position.y = -0.38;
          ear.add(blade);
          ink(blade, 0.03, 0x3f9e46);
          const vein = new Mesh(kit.geometry(new CapsuleGeometry(0.014, 0.5, 2, 5)), rib);
          vein.position.set(0, -0.36, 0.035);
          ear.add(vein);
        }
        const flower = part(rig.sprout);
        flower.position.y = 0.3;
        for (let i = 0; i < 5; i++) {
          const angle = (i / 5) * Math.PI * 2;
          const one = new Mesh(kit.sphere, petal);
          one.scale.set(0.11, 0.06, 0.05);
          one.position.set(Math.cos(angle) * 0.07, Math.sin(angle) * 0.07, 0.02);
          one.rotation.z = angle;
          flower.add(one);
        }
        const centre = new Mesh(kit.sphere, middle);
        centre.scale.setScalar(0.07);
        centre.position.z = 0.04;
        flower.add(centre);
      }
      // Petals trailing behind her.
      const trail = part(rig.frame);
      const petals: Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const one = new Mesh(kit.sphere, petal);
        one.scale.set(0.09, 0.05, 0.04);
        trail.add(one);
        petals.push(one);
      }
      return {
        ability,
        palette,
        wear(on) {
          show(on);
          rig.plainEars(!on);
          if (!authored) rig.sprout.scale.setScalar(on ? 2.1 : 1);
        },
        animate(moment, stance) {
          const t = moment.time;
          // A sway; the leaf ears flap slowly, fast in the air, hard in a spin.
          stance.lean = Math.sin(t * 1.7) * (moment.onGround ? 0.1 : 0.16);
          stance.tall = authored ? 1 : 1.02;
          const flap = moment.busy > 0 ? Math.sin(t * 22) * 0.5 : moment.onGround ? Math.sin(t * 2.6) * 0.15 : Math.sin(t * 13) * 0.45;
          const held = authored ? 0 : 1.15;
          stance.earRaise[0] = held + flap;
          stance.earRaise[1] = held + flap;
          stance.earStiffness = TUNING.earLeafStiffness;
          for (const [i, one] of petals.entries()) {
            const phase = (t * 0.35 + i / petals.length) % 1;
            one.position.set(-moment.facing * (0.3 + phase * 1.1), 1.2 - phase * 1.0 + Math.sin(t * 3 + i) * 0.08, 0.2 - (i % 2) * 0.4);
            one.rotation.set(t * 2 + i, t * 3 + i, t + i);
            one.visible = phase < 0.92;
          }
        },
      };
    }

    // -------------------------------------------------------------- Boing
    case 'boing': {
      const palette: KeebKerbPalette = { checkA: 0xb08aff, checkB: 0xe6dbff, ear: 0x7e4fe0, earInner: 0xffb3e0, boot: 0xff9a3c, cuff: 0xffe0a8 };
      const coilPaint = paint(0x9d6cff);
      const pom = paint(0xff8fcf);
      const metal = paint(0xe3def5);
      // Ears coiled like springs, each with a pom-pom on the end, and spring
      // boots: a coil under each.
      const coils: Group[] = [];
      const springs: Group[] = [];
      if (!authored) {
        const loop = kit.geometry(new TorusGeometry(0.085, 0.028, 6, 14));
        for (const pivot of rig.ears) {
          const ear = part(pivot);
          const coil = new Group();
          ear.add(coil);
          coils.push(coil);
          for (let k = 0; k < 6; k++) {
            const ring = new Mesh(loop, coilPaint);
            ring.position.y = -0.05 - k * 0.085;
            ring.rotation.x = Math.PI / 2 + (k % 2 === 0 ? 0.22 : -0.22); // flat-ok: object-local, a coil hanging down an ear that carries its own up
            coil.add(ring);
          }
          const ball = new Mesh(kit.sphere, pom);
          ball.scale.setScalar(0.24);
          ball.position.y = -0.62;
          coil.add(ball);
          ink(ball, 0.03, 0xff8fcf);
        }
        const small = kit.geometry(new TorusGeometry(0.075, 0.024, 6, 12));
        for (const boot of rig.boots) {
          const spring = part(boot);
          for (let k = 0; k < 3; k++) {
            const ring = new Mesh(small, metal);
            ring.position.y = -0.035 - k * 0.05;
            ring.rotation.x = Math.PI / 2; // flat-ok: object-local, a spring under a boot that carries its own up
            spring.add(ring);
          }
          springs.push(spring);
        }
      }
      return {
        ability,
        palette,
        wear(on) {
          show(on);
          rig.plainEars(!on);
        },
        animate(moment, stance) {
          const t = moment.time;
          // Bouncing all the time on her spring boots, squashed wide at the bottom.
          const hop = moment.onGround ? Math.abs(Math.sin(t * 5.5)) : 0.6;
          const down = 1 - hop;
          const press = 0.55 + hop * 0.45;
          for (const spring of springs) spring.scale.y = press;
          stance.coil = press;
          stance.lift = (authored ? 0 : 0.15 * press) + hop * 0.12;
          stance.wide = (authored ? 1 : 1.12) + down * 0.08;
          stance.tall = (authored ? 1 : 0.9) - down * 0.08 + hop * 0.06;
          stance.earRaise[0] = authored ? 0 : 0.3;
          stance.earRaise[1] = authored ? 0 : 0.3;
          stance.earStiffness = TUNING.earBoingStiffness;
          stance.earDrag = TUNING.earBoingDrag;
          for (const coil of coils) coil.scale.y = 0.85 + hop * 0.3 + moment.busy * 0.2;
        },
      };
    }
  }
}
