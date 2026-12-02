import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { visibleBounds, visibleTop } from '../style/measure';
import { addOutline, addSmoothOutline, decal, inkTint, solid, toonMaterial } from '../style/materials';
import { starGeometry } from '../style/shapes';
import { blob, type AssetHandle } from '../style/asset';
import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { checkerSphereGeometry } from '../style/checkerSphere';

/**
 * Keychains — the little keyrings that dangle off the player's backpack.
 *
 * Six of them, all procedural, all tiny: a keyring about 11 cm tall, a short
 * chain, and a split ring on top. At game zoom a keychain is a few dozen
 * pixels, so every one of them is built to read as a **silhouette plus one
 * colour** — a star, a strawberry, an arc of rainbow, a doll of Rumi —
 * rather than as a detailed model shrunk down.
 *
 * ## Origin, and why it is at the bottom
 *
 * A hat's origin is its mount point (`art/models/hats.ts`), which is the
 * obvious thing to do for something that hangs. These do the opposite: origin
 * at the **base**, in the ordinary asset contract, with the split ring at the
 * top. That is not a style choice — `scripts/check-asset-contract.mts` walks
 * the whole shop catalogue and grants the `'anchor'` reading only to ids
 * beginning `hat.`, so a keychain built upside-down would fail the build as a
 * model whose geometry starts 20 cm above its own origin.
 *
 * `entities/WornKeychain.ts` therefore hangs one by dropping it its own
 * `height`, which puts the ring exactly on the backpack's anchor. One line,
 * in one place, and the shop's display rack can stand the same model on a
 * shelf with no offset maths at all.
 *
 * ## Faces
 *
 * Four of the six have eyes; the rainbow and the heart do not. `shopItems.ts`
 * already settled the principle for props this size — "a face patch would be a
 * whole canvas for a 30 cm prop; two ink dots and a blush do the same job" —
 * and a keychain is a third of that again. So no `createFacePatch` anywhere in
 * this file: a canvas texture per keyring would cost more than the keyring.
 */

export type KeychainKind = 'ripika' | 'star' | 'strawberry' | 'rainbow' | 'heart' | 'rumi' | 'keebKerb';

/**
 * How big a keyring is once it is actually **worn** on the bag, versus the
 * ~11-20cm the model itself measures at (see the file header). Jim, 22 August
 * 2026: *"make the keyrings once on the bag 2.5x their current size."*
 *
 * One owner for both places a worn keyring is drawn — `entities/WornKeychain.ts`
 * (the real one) and the character-creation preview's own mirror of it — for
 * the same reason {@link KEYCHAIN_SWAY_Z} below is: the picker must not show
 * a smaller keyring than the one she is about to actually wear. The shop's own
 * display rack (`world/KeychainShop.ts`'s `RACK_KEYRING_SCALE`) is a separate
 * scale of its own — a display stand, not a worn keyring, so it does not use
 * this, and the two are not meant to match (24 August 2026: Jim asked for the
 * rack display bigger *again*, independently of this one).
 */
export const KEYCHAIN_WORN_SCALE = 2.5;

/**
 * How far a worn keyring's lowest point must clear the ground, in metres, once
 * it is scaled up by {@link KEYCHAIN_WORN_SCALE}.
 *
 * At the old, unscaled size (~20cm) every `KEYRING_HANGS` anchor
 * (`art/models/backpacks.ts`, 0.43-0.56m above the feet) had metres of slack
 * below it. At 2.5x a keyring reaches 0.5-0.6m down from its ring, which is
 * *more* than most of those anchors sit above the ground — hung literally
 * from the same point, several of the five keyrings would drag their tip
 * through the terrain on several of the five bags. {@link keychainWornLift}
 * is the fix: not a bigger anchor number (that stays what it always was, the
 * bag's own clip point, still checked against real geometry by
 * `check:keyring-hang`), but a per-equip vertical lift, computed from the
 * actual worn keyring's own measured height, that only ever pulls the ring
 * *up* off the bag's exact corner — and only as far as the ground makes it,
 * never further.
 */
const KEYCHAIN_GROUND_CLEARANCE = 0.08;

/**
 * How far above the keyring anchor a worn keyring's pivot must sit so its tip
 * clears the ground at {@link KEYCHAIN_WORN_SCALE}, in the anchor's own local
 * frame (where Y is height above the feet — see `art/models/kid.ts`).
 *
 * `anchorHeight` is `KEYRING_HANGS`' own Y for the bag actually worn;
 * `keyringHeight` is the un-scaled keyring's own measured `AssetHandle.height`.
 * Zero whenever the bag already has enough headroom on its own (nothing
 * moves); otherwise exactly enough to put the tip at
 * {@link KEYCHAIN_GROUND_CLEARANCE} — never more, so a keyring that fits stays
 * clipped to the bag's own corner precisely where `KEYRING_HANGS` says, and one
 * that would not fit rides no higher than it has to.
 */
export function keychainWornLift(anchorHeight: number, keyringHeight: number): number {
  const scaledDrop = keyringHeight * KEYCHAIN_WORN_SCALE;
  return Math.max(0, scaledDrop + KEYCHAIN_GROUND_CLEARANCE - anchorHeight);
}

/**
 * How a hung keyring sways when nothing is driving it dynamically — used by
 * **both** places a worn keyring dangles, again. The character-creation
 * preview's picker has no player movement to swing its keyring, so this is the
 * whole of its motion; the real worn keyring (`entities/WornKeychain.ts`)
 * layers the same two sines *under* its motion-driven pendulum springs,
 * because springs alone left a standing keyring frozen rigid at exactly 0°
 * (Jim, 23 August 2026 — a hung thing never quite stops). One set of
 * constants for both, for the reason {@link KEYCHAIN_WORN_SCALE} is: the
 * picker must not show a livelier dangle than the bag delivers.
 *
 * Deliberately not the same rate on both axes: matched rates read as a rigid
 * thing rocking, and two that drift in and out of phase read as something on
 * a string. The sideways swing is the bigger one because that is the axis a
 * walking child's bag actually rocks about.
 */
export const KEYCHAIN_SWAY_Z = 0.16;
export const KEYCHAIN_SWAY_Z_RATE = 2.1;
export const KEYCHAIN_SWAY_X = 0.07;
export const KEYCHAIN_SWAY_X_RATE = 1.37;

/**
 * **The keyrings the garden stall gives away** — its rack's three by two, the
 * catalogue's `keychainStall` entries and the library's picture books all read
 * this list. Not every {@link KeychainKind}: see {@link EXCLUSIVE_KEYCHAIN_KINDS}.
 */
export const KEYCHAIN_KINDS: readonly KeychainKind[] = [
  'ripika',
  'star',
  'strawberry',
  'rainbow',
  'heart',
  'rumi',
];

/**
 * **Keyrings that are won, never collected at the stall** (#791). Built by
 * {@link createKeychain} like any other and worn the same way, but on nobody's
 * rack: Keeb-Kerb's is awarded for finishing The Adventures of Keeb-Kerb in
 * the arcade (`world/arcade/keebKerbKeychain.ts`), and nowhere else.
 */
export const EXCLUSIVE_KEYCHAIN_KINDS: readonly KeychainKind[] = ['keebKerb'];

// --- the hardware ----------------------------------------------------------
//
// Shared by every keyring so the five read as a matched set from one rack.

/** Length of the little chain between the keyring and the ring, in metres. */
const CHAIN_LENGTH = 0.036;
/** Radius of the split ring, centre to tube middle. */
const RING_RADIUS = 0.024;
const RING_TUBE = 0.0075;

/**
 * Adds the chain and the split ring above a keyring whose top is at `keyringTop`,
 * and returns the whole thing's height.
 *
 * The ring is a full torus lying in the XZ-facing plane (that is, upright and
 * facing the camera), because the one thing a child must be able to see from
 * the isometric camera is that this object *hangs* — a ring edge-on reads as a
 * stray line.
 */
function addHardware(root: Group, keyringTop: number): void {
  const metal = toonMaterial(ART.cream);

  const chain = solid(
    new Mesh(new CylinderGeometry(0.006, 0.006, CHAIN_LENGTH, 6), metal),
  );
  chain.position.y = keyringTop + CHAIN_LENGTH / 2;
  root.add(chain);

  const ring = solid(
    new Mesh(new TorusGeometry(RING_RADIUS, RING_TUBE, 6, 14), metal),
  );
  ring.position.y = keyringTop + CHAIN_LENGTH + RING_RADIUS;
  root.add(ring);
}

/**
 * Drops a keyring so its lowest visible point sits on y = 0, and reports where
 * its top ended up.
 *
 * Measured rather than worked out by hand: several of these keyrings are built
 * from cones and half-tori whose extents are easy to get a centimetre wrong,
 * and a centimetre is a tenth of a keychain.
 */
function seat(keyring: Group): number {
  const bounds = visibleBounds(keyring);
  keyring.position.y -= bounds.bottom;
  return bounds.top - bounds.bottom;
}

/** Two ink dots and a pair of blush discs — the whole of a keyring's face. */
function addTinyFace(
  keyring: Group,
  y: number,
  z: number,
  eyeGap: number,
  blushGap: number,
  blushColour: number = ART.blush,
): void {
  for (const side of [-1, 1] as const) {
    const eye = decal(new Mesh(new SphereGeometry(0.009, 8, 6), toonMaterial(ART.ink)));
    eye.position.set(side * eyeGap, y, z);
    eye.scale.set(0.8, 1.15, 0.5);
    keyring.add(eye);

    const cheek = decal(new Mesh(new SphereGeometry(0.011, 8, 6), toonMaterial(blushColour)));
    cheek.position.set(side * blushGap, y - 0.012, z - 0.002);
    cheek.scale.set(1, 0.65, 0.3);
    keyring.add(cheek);
  }
}

// --- the keyrings ------------------------------------------------------------

/** A RiPika head, small enough to fit in a fist. */
function ripikaKeyring(): Group {
  const keyring = new Group();
  const yellow = toonMaterial(ART.ripikaYellow);
  const cocoa = toonMaterial(ART.ripikaTip);

  const skull = blob(0.05, yellow, [1.06, 0.95, 0.9], 18);
  keyring.add(skull);
  addOutline(skull, 0.008);

  // Tapered cylinders rather than cones: a needle-sharp ear is the fastest way
  // to make a cute creature look spiky, which `ripika.ts` learned first.
  for (const side of [-1, 1] as const) {
    const ear = solid(new Mesh(new CylinderGeometry(0.008, 0.019, 0.055, 8), yellow));
    ear.position.set(side * 0.032, 0.062, -0.004);
    ear.rotation.z = side * 0.42;
    keyring.add(ear);

    const tip = solid(new Mesh(new SphereGeometry(0.011, 8, 6), cocoa));
    tip.position.set(side * 0.045, 0.085, -0.006);
    keyring.add(tip);
  }

  addTinyFace(keyring, 0.004, 0.046, 0.019, 0.034, ART.ripikaCheek);
  return keyring;
}

/** A chunky five-pointed star, the same shape the plush star toy is cut from. */
function starKeyring(): Group {
  const keyring = new Group();
  // `starGeometry`'s default puts one point straight down, not the classic
  // "one point up" a star keyring needs to read right-way-up hanging off a bag
  // — see that function's own `rotation` doc comment, and
  // `glasses.ts`'s `STAR_ROTATION`, which flips the same default for the
  // same reason. Jim, 23 August 2026: "the star is upside down again."
  const star = solid(
    new Mesh(starGeometry(0.115, 0.028, 5, 0, Math.PI), toonMaterial(PALETTE.flowerYellow)),
  );
  keyring.add(star);
  addOutline(star, 0.008);
  addTinyFace(keyring, 0.004, 0.026, 0.018, 0.032);
  return keyring;
}

/** A strawberry: a little red cone with a leafy green top and seeds. */
function strawberryKeyring(): Group {
  const keyring = new Group();
  const red = toonMaterial(PALETTE.flowerRed);
  const green = toonMaterial(PALETTE.leafMid);

  // Open-ended: the base cap is buried inside the shoulders blob so it never
  // draws, and — the real reason — `addOutline` pushes every vertex of the
  // geometry it is handed, so a capped cone grows a dark cap *disc* floating
  // `thickness` beyond its base. At the modelled 20 cm that disc hid inside
  // the shoulders; at `KEYCHAIN_WORN_SCALE` it poked out as a detached dark
  // ring around the berry's top (Jim's screenshot, 23 August 2026). No cap,
  // no disc.
  const body = solid(new Mesh(new ConeGeometry(0.05, 0.085, 14, 1, true), red));
  // Turned over so the point hangs downwards, which is which way up a
  // strawberry is.
  body.rotation.x = Math.PI;
  body.position.y = 0.0425;
  keyring.add(body);
  // Smooth, not plain: a cone's apex blows the plain inverted hull apart into
  // a fan of dark flaps — see `addSmoothOutline`'s own doc.
  addSmoothOutline(body, 0.008);

  const shoulders = blob(0.05, red, [1, 0.5, 1], 16);
  shoulders.position.y = 0.085;
  keyring.add(shoulders);
  // The shoulders are the berry's widest point, so they own part of the
  // silhouette — outlined too, or the cone's own outline rim shows as a dark
  // line standing proud of un-outlined red where the two shapes meet.
  addOutline(shoulders, 0.008);

  // Six seeds as one instanced mesh — they are the only repeated geometry on
  // the keyring and they are what makes a red cone read as a strawberry.
  const seedCount = 6;
  const seeds = new InstancedMesh(new SphereGeometry(0.006, 6, 4), toonMaterial(ART.cream), seedCount);
  seeds.castShadow = false;
  seeds.receiveShadow = false;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const scale = new Vector3(1, 1.3, 0.5);
  const position = new Vector3();
  for (let i = 0; i < seedCount; i += 1) {
    const angle = i * 2.4;
    const level = i % 2 === 0 ? 0.05 : 0.028;
    const radius = 0.05 * (1 - level / 0.11);
    position.set(Math.sin(angle) * radius, level, Math.cos(angle) * radius);
    rotation.setFromUnitVectors(new Vector3(0, 0, 1), position.clone().normalize());
    matrix.compose(position, rotation, scale);
    seeds.setMatrixAt(i, matrix);
  }
  seeds.instanceMatrix.needsUpdate = true;
  keyring.add(seeds);

  // The calyx: five flattened leaves, splayed.
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = solid(new Mesh(new SphereGeometry(0.016, 8, 6), green));
    leaf.scale.set(1, 0.35, 1.6);
    leaf.position.set(Math.sin(angle) * 0.026, 0.1, Math.cos(angle) * 0.026);
    leaf.rotation.y = -angle;
    keyring.add(leaf);
  }

  addTinyFace(keyring, 0.052, 0.045, 0.016, 0.028);
  return keyring;
}

/** Four bands of rainbow springing out of two little clouds. */
function rainbowKeyring(): Group {
  const keyring = new Group();
  const bands = [PALETTE.markerPink, PALETTE.flowerYellow, PALETTE.markerMint, PALETTE.markerSky];

  bands.forEach((colour, index) => {
    const radius = 0.078 - index * 0.017;
    const arc = solid(
      new Mesh(new TorusGeometry(radius, 0.0085, 5, 14, Math.PI), toonMaterial(colour)),
    );
    keyring.add(arc);
    if (index === 0) addOutline(arc, 0.006);
  });

  for (const side of [-1, 1] as const) {
    const cloud = blob(0.024, toonMaterial(ART.cream), [1.3, 0.8, 0.9], 12);
    cloud.position.set(side * 0.066, 0.004, 0);
    keyring.add(cloud);
  }

  return keyring;
}

/** A plump heart. No face — it is already a feeling. */
function heartKeyring(): Group {
  const keyring = new Group();
  const pink = toonMaterial(PALETTE.markerPink);

  const point = solid(new Mesh(new ConeGeometry(0.052, 0.078, 12), pink));
  point.rotation.x = Math.PI;
  point.position.y = 0.039;
  keyring.add(point);
  // Same cone-apex disease the strawberry had — see `addSmoothOutline`.
  addSmoothOutline(point, 0.008);

  for (const side of [-1, 1] as const) {
    const lobe = blob(0.032, pink, [1, 0.95, 0.8], 14);
    lobe.position.set(side * 0.026, 0.081, 0);
    keyring.add(lobe);
  }

  // One shine dot, the way every glossy thing in the park is lit.
  const shine = decal(new Mesh(new SphereGeometry(0.009, 8, 6), toonMaterial(ART.cream)));
  shine.scale.set(1.4, 0.9, 0.4);
  shine.position.set(-0.024, 0.088, 0.026);
  keyring.add(shine);

  return keyring;
}

/**
 * A doll of Rumi, the pinned NPC — `entities/npc/NpcSystem.ts`'s `RUMI` is
 * the look being miniaturised: lilac hair in a ponytail, honey skin, and
 * everything else ink. The same relationship the RiPika keyring has to
 * `ripika.ts`: a likeness in this file's own silhouette-plus-one-colour
 * budget, not a scaled copy of the full `CharacterModel`.
 */
function rumiKeyring(): Group {
  const keyring = new Group();
  // Rumi's own colours: `ART.miniLilac` hair, `PALETTE.ink` for the all-black
  // outfit, and 'Honey' skin (`KID_SKIN_TONES[2]`, the literal NpcSystem's
  // RUMI spec also carries).
  const lilac = toonMaterial(ART.miniLilac);
  const lilacDark = toonMaterial(ART.miniLilacDark);
  const ink = toonMaterial(PALETTE.ink);
  const skin = toonMaterial(0xf0b787);

  // The dress: an A-line cone, point up under the head.
  const dress = solid(new Mesh(new ConeGeometry(0.036, 0.062, 12), ink));
  dress.position.y = 0.031;
  keyring.add(dress);
  // A cone, so the outline is the welded kind — see `addSmoothOutline`.
  addSmoothOutline(dress, 0.008);

  // Two little ink shoes peeking out under the hem.
  for (const side of [-1, 1] as const) {
    const shoe = solid(new Mesh(new SphereGeometry(0.009, 8, 6), ink));
    shoe.scale.set(0.9, 0.7, 1.2);
    shoe.position.set(side * 0.013, 0.006, 0.008);
    keyring.add(shoe);
  }

  /** Facets round the head and the hair — one number, because the hair's roll below is half of one. */
  const HEAD_SEGMENTS = 16;
  const head = blob(0.031, skin, [1, 0.95, 0.95], HEAD_SEGMENTS);
  head.position.y = 0.088;
  keyring.add(head);
  addOutline(head, 0.008);

  // The hair: a slightly bigger dome sat back off the face, so the front of
  // the skull shows skin — the same one-blob hair every doll this size gets.
  const hair = blob(0.034, lilac, [1.02, 0.96, 0.98], HEAD_SEGMENTS);
  // **Rolled half a facet round its own axis, so no face of it can share a
  // plane with a face of the head.** Two 16-sided blobs of nearly the same
  // radius, one just behind the other, put their matching facets (and their
  // outline hulls' facets) within a few millimetres of one plane all round
  // the line where the two meet — `check:coplanar` found seven or eight such
  // seams on this 7 cm doll, the count moving with how the shop leans on each
  // seed. A stand-off would be a number to maintain; a half-facet roll makes
  // every hair facet point 11.25 degrees away from its head neighbour, at any
  // lean. The same fix as the rail race's trestle fork (#696). The outline is
  // built from this geometry below, so it rolls with it.
  hair.geometry.rotateY(Math.PI / HEAD_SEGMENTS);
  hair.position.set(0, 0.095, -0.008);
  keyring.add(hair);
  addOutline(hair, 0.008);

  // The ponytail: a tie bobble high on the back of the head, and a tapered
  // swish falling behind the dress — the one thing that says "Rumi" at a
  // dozen pixels, so it gets real length.
  const tie = solid(new Mesh(new SphereGeometry(0.009, 8, 6), lilacDark));
  tie.position.set(0, 0.112, -0.036);
  keyring.add(tie);

  const tail = solid(new Mesh(new CylinderGeometry(0.006, 0.011, 0.075, 8), lilac));
  tail.position.set(0, 0.068, -0.042);
  tail.rotation.x = -0.18;
  keyring.add(tail);

  const tailTip = solid(new Mesh(new SphereGeometry(0.011, 8, 6), lilac));
  tailTip.position.set(0, 0.028, -0.049);
  keyring.add(tailTip);

  addTinyFace(keyring, 0.088, 0.031, 0.013, 0.023);
  return keyring;
}

/**
 * **Keeb-Kerb, small enough to hang off a bag** (#791) — the arcade's prize
 * for finishing the game. Every colour and proportion is the game's own
 * (`minigames/keebKerb/look.ts`, the one owner of what Keeb-Kerb looks like):
 * a round, puffy ball in yellow-and-pink checks, a cream face with round
 * button eyes, two long floppy pink ears, a two-leaf sprout and little mint
 * boots with cream cuffs — and no arms, because the ears do the waving. This
 * function has no colours of its own; recolour or reshape Keeb-Kerb there and
 * the charm follows.
 *
 * Sizes are body widths times {@link KEEB_KERB_CHARM_WIDTH}, so the charm
 * stands about as tall as its neighbours on the bag.
 */
function keebKerbKeyring(): Group {
  const look = KEEB_KERB_LOOK;
  const shape = look.shape;
  const w = KEEB_KERB_CHARM_WIDTH;
  const half = w / 2;
  const tall = w * shape.bodyHeight;
  const keyring = new Group();

  // The boots first, because the ball sits on them: small mint toes pointing
  // forward, each with a cream cuff round its top.
  const bootLength = w * shape.bootLength;
  const bootWidth = w * shape.bootWidth;
  const bootHeight = w * shape.bootHeight;
  const bootMaterial = toonMaterial(look.boot);
  const cuffMaterial = toonMaterial(look.bootCuff);
  const lift = bootHeight * 0.55;
  for (const side of [-1, 1] as const) {
    const boot = blob(bootWidth / 2, bootMaterial, [1, bootHeight / bootWidth, bootLength / bootWidth], 12);
    boot.position.set(side * w * 0.2, bootHeight / 2, half * 0.3);
    keyring.add(boot);
    addOutline(boot, 0.005);
    const cuff = solid(new Mesh(new TorusGeometry(bootWidth * 0.34, bootWidth * 0.11, 6, 14), cuffMaterial));
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(side * w * 0.2, bootHeight * 0.92, half * 0.22);
    keyring.add(cuff);
  }

  // The ball: a sphere whose faces carry the checks as vertex colours, a
  // shade under round (the look's height), resting on the boots.
  const ballMaterial = toonMaterial(0xffffff);
  ballMaterial.vertexColors = true;
  const ball = solid(
    new Mesh(checkerSphereGeometry(half, shape.checksAround, [look.checkA, look.checkB]), ballMaterial),
  );
  ball.scale.y = shape.bodyHeight;
  const base = lift;
  ball.position.y = base + tall / 2;
  keyring.add(ball);
  // Plain hull, not the welded one: the checks duplicate vertices by colour
  // alone, every copy keeps the sphere's own normal, so the push already
  // agrees at every seam.
  addOutline(ball, 0.007, inkTint(look.body));

  /** The ball's front surface at a height above its base, for sitting things on it. */
  const frontAt = (y: number): number => {
    const t = (y - base - tall / 2) / (tall / 2);
    return half * Math.sqrt(Math.max(0, 1 - t * t));
  };

  // The cream face patch, an oval on the front, carrying the face.
  const faceY = base + tall * shape.faceY;
  const face = decal(new Mesh(new SphereGeometry(1, 16, 12), toonMaterial(look.face)));
  face.scale.set((w * shape.faceWidth) / 2, (w * shape.faceHeight) / 2, half * 0.3);
  face.position.set(0, faceY, frontAt(faceY) - half * 0.22);
  keyring.add(face);

  // Round button eyes with a shine, on the face.
  const eyeY = faceY + w * 0.04;
  const eyeZ = frontAt(eyeY) + half * 0.06;
  for (const side of [-1, 1] as const) {
    const eye = decal(new Mesh(new SphereGeometry((w * shape.eyeWidth) / 2, 10, 8), toonMaterial(look.eye)));
    eye.scale.set(1, shape.eyeHeight / shape.eyeWidth, 0.45);
    eye.position.set(side * w * shape.eyeApart, eyeY, eyeZ);
    keyring.add(eye);
    const shine = decal(new Mesh(new SphereGeometry(w * 0.02, 6, 4), toonMaterial(look.eyeShine)));
    shine.position.set(side * w * shape.eyeApart - w * 0.02, eyeY + w * 0.025, eyeZ + w * 0.02);
    keyring.add(shine);
  }

  // Rosy cheeks either side, and a little smile between them.
  const cheekY = faceY - w * 0.08;
  for (const side of [-1, 1] as const) {
    const cheek = decal(new Mesh(new SphereGeometry(w * 0.055, 8, 6), toonMaterial(look.cheek)));
    cheek.scale.set(1, 0.6, 0.3);
    cheek.position.set(side * w * 0.23, cheekY, frontAt(cheekY) + half * 0.02);
    keyring.add(cheek);
  }
  const mouthY = faceY - w * 0.1;
  const mouth = decal(new Mesh(new SphereGeometry(w * 0.035, 8, 6), toonMaterial(look.mouth)));
  mouth.scale.set(1.3, 0.7, 0.4);
  mouth.position.set(0, mouthY, frontAt(mouthY) + half * 0.06);
  keyring.add(mouth);

  // Two long floppy ears, pink outside and pale lemon inside, hanging from
  // the top of the head down past the middle.
  const earLength = w * shape.earLength;
  const earWidth = w * shape.earWidth;
  const earMaterial = toonMaterial(look.bodyShade);
  const earInnerMaterial = toonMaterial(look.earInner);
  const earY = base + tall * 0.86 - earLength * 0.42;
  for (const side of [-1, 1] as const) {
    const ear = blob(earWidth / 2, earMaterial, [1, earLength / earWidth, 0.55], 12);
    ear.position.set(side * half * 0.98, earY, 0);
    ear.rotation.z = side * 0.3;
    keyring.add(ear);
    addOutline(ear, 0.005);
    const inner = decal(new Mesh(new SphereGeometry(earWidth * 0.32, 8, 6), earInnerMaterial));
    inner.scale.set(1, (earLength / earWidth) * 0.8, 0.3);
    inner.position.set(side * half * 0.98, earY, earWidth * 0.2);
    inner.rotation.z = side * 0.3;
    keyring.add(inner);
  }

  // The sprout: a stem and two leaves on the crown.
  const crown = base + tall;
  const stemHeight = w * shape.sproutHeight;
  const stem = solid(new Mesh(new CylinderGeometry(w * 0.025, w * 0.03, stemHeight, 6), toonMaterial(look.sproutStem)));
  stem.position.y = crown + stemHeight / 2 - w * 0.04;
  keyring.add(stem);
  const leafLength = w * shape.sproutLeaf;
  const leafMaterial = toonMaterial(look.sproutLeaf);
  for (const side of [-1, 1] as const) {
    const leaf = blob(leafLength / 2, leafMaterial, [1, 0.35, 0.6], 10);
    leaf.position.set(side * leafLength * 0.45, crown + stemHeight - w * 0.04, 0);
    leaf.rotation.z = side * 0.45;
    keyring.add(leaf);
  }
  return keyring;
}

/** Keeb-Kerb's body width on the keyring, metres: about the other charms' size. */
const KEEB_KERB_CHARM_WIDTH = 0.085;

const KEYRINGS: Readonly<Record<KeychainKind, () => Group>> = {
  ripika: ripikaKeyring,
  star: starKeyring,
  strawberry: strawberryKeyring,
  rainbow: rainbowKeyring,
  heart: heartKeyring,
  rumi: rumiKeyring,
  keebKerb: keebKerbKeyring,
};

/**
 * One keychain, origin at the base, facing +Z, `height` measured off the
 * finished object rather than written down.
 */
export function createKeychain(kind: KeychainKind): AssetHandle {
  const root = new Group();
  root.name = `keychain.${kind}`;

  const keyring = KEYRINGS[kind]();
  root.add(keyring);
  addHardware(root, seat(keyring));

  return { root, height: visibleTop(root) };
}
