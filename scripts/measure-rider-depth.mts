/**
 * **How deep is a seated rider, front to back?** — for the Skyride car's two
 * rows (Jim, 19 Dec 2026: *"Make the cars bigger so two NPCs don't overlap"*).
 *
 * Builds the real kid with every crowd hair style and backpack, and with every
 * hat worn, and measures each one's visible points along her own facing (+Z),
 * from her hips: how far in front of them she reaches (face, bunches, a brim)
 * and how far behind (hair, a tail, her bag, a brim). Above the hips only — her
 * seat's backrest stands between one row's legs and the next row's back.
 *
 * Two riders one behind the other clear each other when the rows are further
 * apart than the most anyone reaches back plus the most anyone reaches forward,
 * each at the largest size a rider comes in.
 *
 * Then the train as built: every seat where `Coaster.ts` puts it
 * (`TRAIN_SEAT_ALONG`), and who can sit there — her (any hair, any bag, any
 * hat) in the front seat, her pet or a child of the crowd behind her, the crowd
 * in the rest — and every pair of neighbours that would sit inside each other.
 */
import './headless-canvas.mjs';
import './lib/keebKerbPetBody.mts';
import { Vector3 } from 'three';
import { createKid, KID_HIP_HEIGHT } from '../src/art/models/kid.ts';
import { CROWD_HAIR_STYLES, HAIR_STYLES } from '../src/art/models/hair.ts';
import { visiblePoints } from '../src/art/style/measure.ts';
import { HAT_KINDS } from '../src/art/models/hats.ts';
import { anyHat } from './lib/lateModels.mts';
import type { BackpackKind } from '../src/art/models/backpacks.ts';
import { createPet, PET_KINDS } from '../src/art/models/pets.ts';
import { TRAIN_SEAT_ALONG } from '../src/world/coaster/Coaster.ts';

const BAGS: readonly BackpackKind[] = ['satchel', 'bubble', 'heart', 'ripikaHead', 'trillaHead'];

interface Depth { front: number; back: number; what: string }

function depthOf(kid: ReturnType<typeof createKid>, what: string): Depth {
  let front = -Infinity;
  let back = Infinity;
  visiblePoints(kid.root, (p: Vector3) => {
    if (p.y < KID_HIP_HEIGHT) return;
    front = Math.max(front, p.z);
    back = Math.min(back, p.z);
  });
  return { front, back: -back, what };
}

const rows: Depth[] = [];
for (const hairStyle of HAIR_STYLES) {
  for (const backpackKind of BAGS) {
    rows.push(depthOf(createKid({ hairStyle, backpackKind }), `${hairStyle} + ${backpackKind}`));
  }
}
for (const hat of HAT_KINDS) {
  const kid = createKid({ hairStyle: 'bunches', backpackKind: 'satchel' });
  kid.hatAnchor.add(anyHat(hat).root);
  kid.setHatWorn(true);
  rows.push(depthOf(kid, `hat ${hat}`));
}

// Control: the instrument must see the hips-up body at all, and a kid's head
// is well over a metre deep in this chibi house style — a near-zero depth means
// it measured nothing.
const plain = depthOf(createKid({ hairStyle: 'short', backpack: false }), 'short, no bag');
console.log(`control: ${plain.what}: ${plain.front.toFixed(3)} in front of the hips, ${plain.back.toFixed(3)} behind`);

const crowd = rows.filter((r) => CROWD_HAIR_STYLES.some((s) => r.what.startsWith(`${s} +`)));
const byFront = [...rows].sort((a, b) => b.front - a.front);
const byBack = [...rows].sort((a, b) => b.back - a.back);
const crowdBack = [...crowd].sort((a, b) => b.back - a.back)[0]!;
const crowdFront = [...crowd].sort((a, b) => b.front - a.front)[0]!;
console.log('most in front:', byFront.slice(0, 4).map((r) => `${r.what} ${r.front.toFixed(3)}`).join(' | '));
console.log('most behind:  ', byBack.slice(0, 6).map((r) => `${r.what} ${r.back.toFixed(3)}`).join(' | '));
console.log(`crowd only: front ${crowdFront.what} ${crowdFront.front.toFixed(3)}, back ${crowdBack.what} ${crowdBack.back.toFixed(3)}`);
const MAX_SCALE = 1.04; // NpcSystem: a child of the crowd is 0.86–1.04 of the model
const need = (byFront[0]!.front + byBack[0]!.back) * MAX_SCALE;
console.log(`rows must be at least ${need.toFixed(3)} m apart (anyone behind anyone, at ×${MAX_SCALE})`);

// --- the train as built --------------------------------------------------------
interface Rider { what: string; front: number; back: number }
const her: Rider[] = rows.map((r) => ({ what: `her, ${r.what}`, front: r.front, back: r.back }));
const child: Rider[] = crowd.map((r) => ({ what: `a child, ${r.what} ×${MAX_SCALE}`, front: r.front * MAX_SCALE, back: r.back * MAX_SCALE }));
const pets: Rider[] = PET_KINDS.map((kind) => {
  let front = -Infinity;
  let back = Infinity;
  visiblePoints(createPet(kind).root, (p: Vector3) => {
    front = Math.max(front, p.z);
    back = Math.min(back, p.z);
  });
  return { what: `her ${kind}`, front, back: -back };
});
console.log('pets:', pets.map((p) => `${p.what} ${p.front.toFixed(2)}/${p.back.toFixed(2)}`).join(' | '));
const whoSits = (seat: number): Rider[] => (seat === 0 ? her : seat === 1 ? [...pets, ...child] : child);
console.log(`seats along the train: ${TRAIN_SEAT_ALONG.map((z) => z.toFixed(3)).join(', ')}`);
let pairs = 0;
let unhatted = 0;
const overlaps: string[] = [];
for (let seat = 0; seat + 1 < TRAIN_SEAT_ALONG.length; seat += 1) {
  const gap = TRAIN_SEAT_ALONG[seat]! - TRAIN_SEAT_ALONG[seat + 1]!;
  let worst = -Infinity;
  for (const ahead of whoSits(seat)) {
    for (const behind of whoSits(seat + 1)) {
      pairs += 1;
      const into = ahead.back + behind.front - gap;
      worst = Math.max(worst, into);
      if (into > 0) overlaps.push(`seats ${seat}-${seat + 1}: ${ahead.what} and, behind, ${behind.what}: ${into.toFixed(3)} m inside each other`);
      if (into > 0 && !ahead.what.includes('hat sun') && !behind.what.includes('hat sun')) unhatted += 1;
    }
  }
  console.log(`seats ${seat} and ${seat + 1}: ${gap.toFixed(3)} m apart; nearest pair ${(-worst).toFixed(3)} m clear`);
}
console.log(`${overlaps.length} overlaps in ${pairs} neighbour pairings; ${unhatted} without her sun hat in them`);
for (const line of [...overlaps].sort((a, b) => Number(b.match(/([\d.]+) m inside/)![1]) - Number(a.match(/([\d.]+) m inside/)![1])).slice(0, 3)) {
  console.log(`  worst: ${line}`);
}
for (const line of overlaps.filter((l) => l.includes(', behind, her '))) console.log(`  a pet: ${line}`);
