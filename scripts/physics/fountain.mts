/**
 * **Can she get into the fountain, and out again?** (#891) The fountain is
 * drawn as a basin (floor 0.16 m up) inside a wall and rim whose crest is
 * 1.27 m over the grass; on physics she stands on the drawn floor. A child
 * who gets in must be able to get out — so walk her at the rim from inside
 * and from outside, on 24 bearings, once just walking and once jumping
 * whenever she lands, and count who ends up on the other side.
 *
 * Control: the same walks with the rim, wall and basin taken away — every
 * walk must cross, or the instrument cannot tell crossing from not.
 *
 * Options: `--without=<what>` takes one kind of solid away; `--step=`,
 * `--snap=`, `--climb=` change her rules (the step-up is what once walked
 * her out over the rim's round inside: 10 of 24, before {@link
 * CharacterBody.move} held every step to what she lands on).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody, DEFAULT_RULES } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

const control = process.argv.includes('--control');
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
physics.flush();
// The people stand about: they are not what is measured here.
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (/^(child|companion)/.test(what)) c.setEnabled(false);
  if (control && /^fountain (basin|rim)/.test(what)) c.setEnabled(false);
  const only = process.argv.find((a) => a.startsWith('--without='))?.slice(10);
  if (only && what === only) c.setEnabled(false);
});
physics.stepWorld();
const centre = park.world.fountain.centre;
const rim = park.world.fountain.rimRadius;
const ruleArg = (name: string, fallback: number) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split('=')[1]) : fallback;
};
const rules = { ...DEFAULT_RULES, stepHeight: ruleArg('step', DEFAULT_RULES.stepHeight), snap: ruleArg('snap', DEFAULT_RULES.snap), maxClimbDeg: ruleArg('climb', DEFAULT_RULES.maxClimbDeg) };
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her', rules);

function standAt(r: number, a: number): void {
  const x = centre.x + Math.cos(a) * r;
  const z = centre.z + Math.sin(a) * r;
  const top = terrainHeight(x, z) + 3;
  body.place(x, top, z);
  const drop = body.drop(10);
  body.place(x, top - (Number.isFinite(drop) ? drop : 0) + 0.02, z);
}

const DT = 1 / 60;
function walkOut(fromR: number, toR: number, a: number, jump: boolean): number {
  standAt(fromR, a);
  const dir = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sign(toR - fromR));
  for (let t = 0; t < 5; t += DT) {
    body.velocity.copy(dir).multiplyScalar(PLAYER_MAX_SPEED);
    if (jump && body.grounded) body.vUp = JUMP_SPEED;
    body.move(DT);
    physics.step();
  }
  return Math.hypot(body.feet.x - centre.x, body.feet.z - centre.z);
}

const BEARINGS = 24;
const INSIDE = 2.6;
const OUTSIDE = rim + 2.5;
for (const jump of [false, true]) {
  let out = 0;
  let inn = 0;
  for (let i = 0; i < BEARINGS; i += 1) {
    const a = ((i + 0.5) / BEARINGS) * Math.PI * 2;
    if (walkOut(INSIDE, OUTSIDE, a, jump) > rim + 0.3) out += 1;
    if (walkOut(OUTSIDE, INSIDE - 1, a, jump) < rim - 0.3) inn += 1;
  }
  console.log(`${control ? 'control (no basin or rim): ' : ''}${jump ? 'jumping' : 'walking'}: out of the fountain ${out}/${BEARINGS}, into it ${inn}/${BEARINGS}`);
}

