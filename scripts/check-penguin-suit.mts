/**
 * **`check:penguin-suit`: the penguin suit goes on every child, whatever her
 * hair, nothing of her own poking out of it, and comes off again leaving her as
 * she was**; and a saved game that wears it, or the penguin face paint, has both
 * when it comes back.
 *
 * Rays from all round, straight at her head, body, arms and legs: the first
 * thing each meets is the suit, or something she may show (her face in the
 * opening, her hands, her bag, her chair).
 */
import './headless-canvas.mjs';
import { Group, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { HAIR_STYLES } from '../src/art/models/hair.ts';
import { createKid } from '../src/art/models/kid.ts';
import { facePaintToCome } from '../src/art/style/faces.ts';
import { dressKid, isFacePaintDesign, putHatOn, type HatWearer } from '../src/entities/kidDressing.ts';
import { WornHat } from '../src/entities/WornHat.ts';
import { gameStore } from '../src/state/store.ts';
import { ownedLazyBodies, PENGUIN_SUIT_ITEM, shopItem } from '../src/world/building/shops/catalogue.ts';
import { PENGUIN_SUIT } from '../src/world/penguinHouse/suit.ts';
import { quietly } from './park-harness.mts';

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

await PENGUIN_SUIT.load();
const suit = shopItem(PENGUIN_SUIT_ITEM.id)!;

const wearerOf = (kid: ReturnType<typeof createKid>): HatWearer => {
  const { body, hatAnchor, hairParts, hairHidesHat } = kid;
  return { ...kid.limbs!, body, hatAnchor, hairParts, hairHidesHat };
};
const shownNow = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];
  root.traverseVisible((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
};
/** Everything of hers that may be seen in the suit. */
const MAY_SHOW = /^(skull|hand|backpack|bag|strap|jetpack|wheelchair|chair|penguinSuit)/;
const isIn = (mesh: Object3D, test: (name: string) => boolean): boolean => {
  for (let at: Object3D | null = mesh; at; at = at.parent) if (test(at.name)) return true;
  return false;
};

console.log('In the suit');
const POSES: Record<string, (her: HatWearer) => void> = {
  standing: () => undefined,
  striding: ({ leftArm, rightArm, leftLeg, rightLeg }) => {
    leftArm.rotation.x = rightLeg.rotation.x = 0.7;
    rightArm.rotation.x = leftLeg.rotation.x = -0.7;
  },
  sitting: ({ leftLeg, rightLeg }) => {
    leftLeg.rotation.x = rightLeg.rotation.x = -1.35;
  },
};
const ray = new Raycaster();
const bare = new Map<string, number>();
let rays = 0;
for (const hairStyle of HAIR_STYLES) {
  for (const wheelchair of [false, true]) {
    const kid = createKid({ hairStyle, wheelchair, outfitArms: 0xff0000 });
    const her = wearerOf(kid);
    const before = shownNow(kid.root).map(({ uuid }) => uuid).join();
    const on = putHatOn(her, suit, null)!;
    for (const [pose, take] of Object.entries(POSES)) {
      take(her);
      kid.root.updateMatrixWorld(true);
      const targets = shownNow(kid.root);
      const skull = her.hatAnchor.parent!.getWorldPosition(new Vector3());
      const aims = [skull, new Vector3(0, 0.6, 0).applyMatrix4(her.body.matrixWorld)];
      for (const limb of [her.leftLeg, her.rightLeg, her.leftArm, her.rightArm]) aims.push(new Vector3(0, -0.12, 0).applyMatrix4(limb.matrixWorld));
      for (const aim of aims) {
        for (let i = 0; i < 90; i += 1) {
          // Evenly all over a ball.
          const up = 1 - (2 * (i + 0.5)) / 90;
          const round = i * 2.39996;
          const flat = Math.sqrt(1 - up * up);
          const out = new Vector3(flat * Math.cos(round), up, flat * Math.sin(round));
          ray.set(aim.clone().addScaledVector(out, 3), out.clone().negate());
          const hit = ray.intersectObjects(targets, false)[0];
          rays += 1;
          if (!hit) continue;
          const name = hit.object.name || hit.object.parent!.name;
          // Her skin shows in the opening for her face, and nowhere else on her head.
          const face = her.hatAnchor.parent!.worldToLocal(hit.point.clone()).z > 0.25;
          const well = isIn(hit.object, (part) => MAY_SHOW.test(part)) && (name !== 'skull' || face);
          if (!well) bare.set(`${name} (${hairStyle}, ${wheelchair ? 'in a wheelchair' : pose})`, (bare.get(`${name} (${hairStyle}, ${wheelchair ? 'in a wheelchair' : pose})`) ?? 0) + 1);
        }
      }
    }
    on.takeOff();
    const after = shownNow(kid.root).map(({ uuid }) => uuid).join();
    if (after !== before) say(false, `${hairStyle}: taken off, she is not as she was`);
  }
}
say(rays > 10000 && bare.size === 0, `${HAIR_STYLES.length} hair styles, walking, sitting and in a wheelchair: of ${rays} looks at her, ${[...bare.values()].reduce((a, b) => a + b, 0)} met something of her own${[...bare].slice(0, 12).map(([what, n]) => `\n      ${what}: ${n}`).join('')}`);

console.log('Worn and saved');
{
  const kid = createKid({ hairStyle: 'mohican' });
  dressKid(kid, { hatId: suit.id, hatColour: null, keychainId: '', glasses: null, facePaint: null }, new Group());
  say(kid.root.getObjectByName('penguinSuit.hood') !== undefined && !kid.hairParts.some(({ mesh }) => mesh.visible), 'hair no hat goes on goes inside the hood');
  let worn = '';
  quietly(() => {
    const { id, kind, displayName, icon, category, shopId, price, carryable } = suit;
    const bought = gameStore.buy({ id, kind, displayName, icon, category, shopId, price, carryable });
    if (bought.outcome === 'kept') worn = bought.item.uid;
    gameStore.setWornHat(worn);
    gameStore.setFacePaint('penguin');
  });
  const her = createKid({ hairStyle: 'long' });
  const hat = new WornHat(() => wearerOf(her));
  await Promise.resolve();
  say(hat.inOutfit && her.root.getObjectByName('penguinSuit.body') !== undefined, 'worn from what the game has saved, she is in all of it');
  say(ownedLazyBodies(gameStore.get()).includes(PENGUIN_SUIT), 'a game that has it fetches it before she is shown');
  const { facePaint } = gameStore.get().player;
  say(isFacePaintDesign(facePaint) && facePaint === 'penguin' && facePaintToCome(facePaint) !== null, 'and so with the penguin face paint, which is not in the first download');
  gameStore.setWornHat(null);
  await Promise.resolve();
  say(!hat.inOutfit && her.root.getObjectByName('penguinSuit.body') === undefined, 'and it comes off');
}

process.exitCode = failures > 0 ? 1 : 0;
console.log(failures === 0 ? 'check:penguin-suit: ok' : `check:penguin-suit: ${failures} clause(s) FAILED`);
