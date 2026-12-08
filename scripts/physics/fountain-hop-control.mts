/**
 * Control for `src/world/fountainHop.ts` (#891): the same measurement with the
 * fountain's basin and rim taken out of the world. Walking past must now get
 * her into the "water" on every bearing, or the measurement cannot tell a
 * fountain from none. Exits 0 when the measurement goes red.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { measureFountainHop } from '../../src/world/fountainHop.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
let taken = 0;
physics.world.forEachCollider((c) => {
  if (/^fountain (basin|rim)/.test(physics.infoOf(c)?.what ?? '')) {
    c.setEnabled(false);
    taken += 1;
  }
});
physics.stepWorld();
const clauses = measureFountainHop(park.world.fountain, park.world.collision, park.sample);
for (const { ok, what } of clauses) console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
const red = clauses.some((c) => !c.ok);
console.log(`control: ${taken} basin/rim colliders taken out; measurement ${red ? 'went red, as it must' : 'STAYED GREEN — it cannot see the fountain'}`);
process.exit(red && taken > 0 ? 0 : 1);
