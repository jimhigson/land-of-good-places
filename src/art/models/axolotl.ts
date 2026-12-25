import { Color, Group, type Mesh, type Object3D } from 'three';
import { PALETTE } from '../../core/palette';
import { addOutline, decal, toonMaterial } from '../style/materials';
import { blob, stub } from '../style/asset';
import type { Expression } from '../style/faces';
import { sharedFacePatch } from '../style/sharedFace';

/**
 * **An axolotl** — the star of the hotel telly's nature documentary (Jim, 20
 * December 2026: *"the shows available should be a documentary about
 * axolotls"*). There was no axolotl in the game, so this is one from
 * primitives, to the house rules: a squashed-sphere body, a wide flat head
 * with the painted face every creature wears (`sharedFacePatch`, eyes big and
 * set wide, a big smile and a blush), and the three things that make an
 * axolotl an axolotl — **frilly gills**, three to a side, fanning back from
 * the head; a long tail with a soft fin round it; and four stubby legs.
 *
 * Front on **+Z**, origin at the middle of the body, about 2 m nose to tail —
 * built big because it is filmed close, and the outlines are scaled with it
 * (ART_DIRECTION §2: scale with the object, not the camera).
 *
 * {@link AxolotlHandle.swim} is the whole animation: the tail sways, the body
 * answers it, the gills flutter and the legs paddle, all from one phase so
 * nothing ever drifts out of step with anything else.
 */

/** The colours an axolotl comes in — the real morphs, softened to the park's palette. */
export interface AxolotlColours {
  /** Skin. */
  readonly body: number;
  /** Tummy and the fins: a paler version of the skin. */
  readonly pale: number;
  /** The gills' frills: the deeper, brighter colour axolotls are known for. */
  readonly gills: number;
  /** Little pale spots over its back and head, as the wild ones have. Omitted: none. */
  readonly speckles?: number;
}

/** Pink — the leucistic axolotl everyone pictures. */
export const AXOLOTL_PINK: AxolotlColours = {
  body: PALETTE.stonePink,
  pale: PALETTE.stonePinkLight,
  gills: PALETTE.markerPink,
};

/** Golden — the gold albino morph. */
export const AXOLOTL_GOLD: AxolotlColours = {
  body: PALETTE.markerLemon,
  pale: PALETTE.pathEdge,
  gills: PALETTE.slideChuteDeep,
};

/** Lavender — a real morph, and the softest of them. */
export const AXOLOTL_LILAC: AxolotlColours = {
  body: PALETTE.markerLilac,
  pale: PALETTE.flowerViolet,
  gills: PALETTE.slideRail,
};

/**
 * **Wild** — the colour they are in their lake: a dark mossy olive, speckled
 * gold. Jim, 20 Dec 2026, on the documentary: *"they come in pink, gold and
 * wild colours"*. Softened to a warm moss rather than the real near-black, so
 * it is still a friendly face on a child's telly.
 */
export const AXOLOTL_WILD: AxolotlColours = {
  body: new Color(PALETTE.barkDark).lerp(new Color(PALETTE.leafDeep), 0.5).getHex(),
  pale: new Color(PALETTE.bark).lerp(new Color(PALETTE.leafMid), 0.45).getHex(),
  gills: PALETTE.markerPink,
  speckles: PALETTE.markerLemon,
};

export interface AxolotlHandle {
  readonly root: Group;
  /** Nose to tail, metres, as built. */
  readonly length: number;
  /**
   * One frame of swimming. `dt` seconds; `effort` 0 (hovering, gills
   * breathing, legs tucked) to 1 (a full tail beat).
   */
  swim(dt: number, effort: number): void;
  setExpression(name: Expression): void;
  /**
   * Its back leg on its own left grown from a little bud (0) to whole (1) —
   * the documentary's super power: an axolotl really can grow a new leg.
   */
  regrowLeg(amount: number): void;
  /** That leg's shoulder, to sparkle round while it grows. */
  readonly regrowingLeg: Object3D;
  dispose(): void;
}

/** How many speckles a speckled one has. */
const SPECKLES = 16;
/** A regrowing leg's size as a bud, of whole. */
const REGROW_BUD = 0.3;

/** Outline thickness, metres: a small creature's line at this model's 2 m size. */
const LINE = 0.024;

/** The head's squash — wide and flat, the axolotl's whole silhouette. Shared with its face. */
const HEAD_SQUASH: [number, number, number] = [1.32, 0.9, 1.0];
const HEAD_RADIUS = 0.34;

export function createAxolotl(colours: AxolotlColours = AXOLOTL_PINK, phase = 0): AxolotlHandle {
  const root = new Group();
  root.name = 'axolotl';
  const body = new Group();
  root.add(body);

  const skin = toonMaterial(colours.body);
  const pale = toonMaterial(colours.pale);
  const frill = toonMaterial(colours.gills, { emissive: colours.gills, emissiveIntensity: 0.18 });
  const spot = colours.speckles === undefined ? null : toonMaterial(colours.speckles);

  // ---------------------------------------------------------------- body
  const torso = blob(0.34, skin, [0.82, 0.7, 1.45]);
  body.add(torso);
  addOutline(torso, LINE);
  const tummy = decal(blob(0.3, pale, [0.74, 0.44, 1.3], 16));
  tummy.position.set(0, -0.1, 0.04);
  body.add(tummy);
  // A soft ridge down the back that runs on into the tail's fin.
  const ridge = decal(blob(0.22, pale, [0.12, 0.55, 2.0], 14));
  ridge.position.set(0, 0.2, -0.18);
  body.add(ridge);
  // The wild one's speckles: little dots half sunk in the top of the torso,
  // spread by a golden-angle spiral so none bunch up.
  if (spot) {
    const semi = [0.34 * 0.82, 0.34 * 0.7, 0.34 * 1.45] as const;
    for (let i = 0; i < SPECKLES; i += 1) {
      const along = (i + 0.5) / SPECKLES;
      const tilt = Math.acos(1 - along * 1.1);
      const turn = i * 2.39996;
      const dot = decal(blob(0.028, spot, [1, 0.5, 1], 8));
      dot.position.set(
        semi[0] * Math.sin(tilt) * Math.cos(turn),
        semi[1] * Math.cos(tilt),
        semi[2] * Math.sin(tilt) * Math.sin(turn),
      );
      body.add(dot);
    }
  }

  // ---------------------------------------------------------------- head
  const head = new Group();
  head.position.set(0, 0.06, 0.5);
  body.add(head);
  const skull = blob(HEAD_RADIUS, skin, HEAD_SQUASH);
  head.add(skull);
  addOutline(skull, LINE);
  // Big wide-set eyes low on the face and the biggest smile in the park —
  // an axolotl's mouth really does run right across its head.
  const face = sharedFacePatch('axolotl', {
    radius: HEAD_RADIUS,
    size: 256,
    spreadX: 1.9,
    spreadY: 1.6,
    tilt: 0.12,
    eyeY: 0.42,
    eyeGap: 0.52,
    eyeW: 0.1,
    eyeH: 0.13,
    mouth: 'bigSmile',
    mouthW: 0.15,
    mouthDrop: 0.17,
    blush: PALETTE.cheek,
    blushR: 0.07,
  });
  face.mesh.scale.set(...HEAD_SQUASH);
  head.add(face.mesh);

  // --------------------------------------------------------------- gills
  // Three to a side, fanned back and out from behind the cheeks: top one
  // up, middle one straight out, bottom one down. Each is a stalk with a
  // row of frills along its back edge, and swings from its root.
  const gills: { pivot: Group; rest: number; lift: number; offset: number }[] = [];
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 3; i += 1) {
      const lift = (1 - i) * 0.55;
      const pivot = new Group();
      pivot.position.set(side * HEAD_RADIUS * 1.12, 0.1 + (1 - i) * 0.09, -0.08);
      // Out to the side, swept back, and fanned up or down.
      pivot.rotation.set(0, side * 0.55, side * -lift);
      head.add(pivot);
      const length = i === 1 ? 0.42 : 0.36;
      const stalk = stub(0.035, length, frill);
      stalk.rotation.z = (Math.PI / 2) * side;
      stalk.position.x = side * (length / 2 + 0.04);
      pivot.add(stalk);
      addOutline(stalk, LINE * 0.6);
      // The frills: a row of soft fronds along the stalk, biggest in the middle.
      for (let f = 0; f < 5; f += 1) {
        const along = 0.08 + (f / 4) * (length - 0.04);
        const size = 0.055 + Math.sin((f / 4) * Math.PI) * 0.025;
        const frond = decal(blob(size, frill, [0.7, 1.5, 0.55], 10));
        frond.position.set(side * along, 0.05, -0.03);
        frond.rotation.z = side * -0.35;
        pivot.add(frond);
      }
      gills.push({ pivot, rest: side * 0.55, lift: side * -lift, offset: i * 0.9 + (side > 0 ? 0 : 0.4) });
    }
  }

  // ---------------------------------------------------------------- legs
  // Stubby, splayed, with a round little hand on the end of each.
  const legs: { pivot: Group; side: number; front: boolean }[] = [];
  for (const front of [true, false]) {
    for (const side of [-1, 1] as const) {
      const pivot = new Group();
      pivot.position.set(side * 0.22, -0.13, front ? 0.3 : -0.3);
      body.add(pivot);
      const leg = stub(0.05, 0.12, skin);
      leg.rotation.z = side * 1.1;
      leg.position.set(side * 0.08, -0.04, 0);
      pivot.add(leg);
      const hand = blob(0.065, skin, [1.2, 0.55, 1.1], 10);
      hand.position.set(side * 0.17, -0.1, 0.02);
      pivot.add(hand);
      legs.push({ pivot, side, front });
    }
  }
  // A back leg: a front one is under the gills, seen from the side.
  const regrowing = legs.find((leg) => !leg.front && leg.side === 1)?.pivot ?? new Group();

  // ---------------------------------------------------------------- tail
  // Two joints, so the sway travels down it rather than swinging it like a
  // rudder: the base turns a little, the tip turns more, a beat later.
  const tailBase = new Group();
  tailBase.position.set(0, 0.02, -0.42);
  body.add(tailBase);
  const tailRoot = blob(0.24, skin, [0.7, 0.8, 1.5]);
  tailRoot.position.z = -0.26;
  tailBase.add(tailRoot);
  addOutline(tailRoot, LINE);
  const tailTip = new Group();
  tailTip.position.z = -0.5;
  tailBase.add(tailTip);
  const tip = blob(0.17, skin, [0.55, 0.75, 1.9]);
  tip.position.z = -0.26;
  tailTip.add(tip);
  addOutline(tip, LINE);
  // The fin: tall and thin, round both halves of the tail.
  for (const [parent, z, length] of [
    [tailBase, -0.3, 1.6],
    [tailTip, -0.3, 2.1],
  ] as const) {
    const fin = decal(blob(0.2, pale, [0.1, 1.45, length], 14));
    fin.position.set(0, 0.02, z);
    parent.add(fin);
  }

  const length = 0.5 + HEAD_RADIUS + 0.42 + 0.5 + 0.17 * 1.9 + 0.26;

  let t = phase;
  let effortNow = 0;
  let blinkIn = 2 + phase;
  let blinking = 0;
  let expression: Expression = 'neutral';

  return {
    root,
    length,
    swim(dt: number, effort: number): void {
      // Effort eases, so a hover that turns into a dash does not snap.
      effortNow += (effort - effortNow) * Math.min(1, dt * 2.5);
      t += dt * (1.6 + effortNow * 3.2);
      const beat = 0.12 + effortNow * 0.38;
      tailBase.rotation.y = Math.sin(t) * beat;
      tailTip.rotation.y = Math.sin(t - 0.9) * beat * 1.5;
      // The body answers the tail, the head steadies it.
      body.rotation.y = -Math.sin(t) * beat * 0.25;
      head.rotation.y = Math.sin(t) * beat * 0.2;
      body.position.y = Math.sin(t * 0.5) * 0.04;
      for (const gill of gills) {
        const flutter = Math.sin(t * 0.8 + gill.offset);
        gill.pivot.rotation.y = gill.rest + flutter * 0.12;
        gill.pivot.rotation.z = gill.lift + flutter * 0.08 * Math.sign(gill.lift || 1);
      }
      // Swimming hard, an axolotl tucks its legs along its sides; idling, it
      // paddles them.
      for (const leg of legs) {
        const paddle = Math.sin(t * 0.7 + (leg.front ? 0 : Math.PI) + (leg.side > 0 ? 0 : Math.PI / 2));
        leg.pivot.rotation.y = leg.side * (-0.2 - effortNow * 0.9) + paddle * 0.25 * (1 - effortNow);
      }
      // A blink every few seconds — a creature that never blinks is a toy.
      if (blinking > 0) {
        blinking -= dt;
        if (blinking <= 0) face.setExpression(expression);
      } else {
        blinkIn -= dt;
        if (blinkIn <= 0) {
          face.setExpression('blink');
          blinking = 0.14;
          blinkIn = 2.5 + ((Math.sin(t * 7.3) + 1) / 2) * 3;
        }
      }
    },
    setExpression(name: Expression): void {
      expression = name;
      if (blinking <= 0) face.setExpression(name);
    },
    regrowLeg(amount: number): void {
      regrowing.scale.setScalar(REGROW_BUD + (1 - REGROW_BUD) * Math.max(0, Math.min(1, amount)));
    },
    regrowingLeg: regrowing,
    dispose(): void {
      root.traverse((object) => {
        const mesh = object as Partial<Mesh>;
        if (mesh.geometry && object !== face.mesh) mesh.geometry.dispose();
      });
      for (const material of [skin, pale, frill]) material.dispose();
      spot?.dispose();
      (face.mesh.material as { dispose(): void }).dispose();
    },
  };
}
