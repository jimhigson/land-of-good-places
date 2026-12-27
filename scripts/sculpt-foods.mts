/**
 * **Sculpts everything she eats, bite by bite**, in Sculta (never Blender).
 *
 * ```
 * pnpm run sculpt:foods
 * ```
 *
 * The shapes from `art/sculta/foods.sculta`, their sizes and bites read from
 * `src/art/models/foodPlan.ts`, to `src/art/assets/foods.glb`; then the
 * triangles in each step, and the budget.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/art/models/foodPlan.ts';
import { readGlbParts } from '../src/art/style/glb.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const n = (value: number): string => value.toFixed(5);
/** Into Sculta's own frame, Z up. */
const ball = ([x, y, z, r]: plan.Ball): string => `(${n(x)}, ${n(-z)}, ${n(y)}, ${n(r)})`;
const balls = (list: readonly plan.Ball[]): string => `[${list.map(ball).join(', ')}]`;
/** For each step, every ball bitten out by then. */
const cuts = (name: string, bites: readonly plan.Mouthful[]): string =>
  bites.map((_, i) => `${name}_CUT_${i + 1} = ${balls(bites.slice(0, i + 1).flatMap(plan.biteBalls))}`).join('\n');

const { FLOSS_STICK, CONE, SCOOP, ROLL, DRUMSTICK, PIE, BAG, SPOON } = plan;
const sizes = [
  `FLOSS_LUMPS = ${balls(plan.FLOSS_LUMPS)}`,
  `STICK_R = ${FLOSS_STICK.r}`,
  `STICK_HIGH = ${FLOSS_STICK.high}`,
  cuts('FLOSS', plan.FLOSS_BITES),
  `CONE_TOP = ${CONE.top}`,
  `CONE_BOTTOM = ${CONE.bottom}`,
  `CONE_HIGH = ${CONE.high}`,
  `SCOOP_R = ${SCOOP.r}`,
  `SCOOP_AT = ${SCOOP.first}`,
  `SCOOP_LAST = ${balls([plan.SCOOP_LAST])}`,
  `CHERRY_R = ${plan.CHERRY.r}`,
  cuts('SCOOP', plan.SCOOP_BITES),
  cuts('CONE', plan.CONE_BITES),
  `ROLL_R = ${ROLL.r}`,
  `ROLL_HIGH = ${ROLL.high}`,
  `ROLL_THICK = ${ROLL.thick}`,
  cuts('ROLL', plan.ROLL_BITES),
  `ROLL_ABOVE = ${plan.ROLL_BITES[1]!.at[1] - 0.01}`,
  `MEAT = ${ball(DRUMSTICK.meat)}`,
  `MEAT_TALL = ${DRUMSTICK.tall}`,
  `BONE_R = ${DRUMSTICK.bone}`,
  `BONE_HIGH = ${DRUMSTICK.high}`,
  cuts('MEAT', plan.DRUMSTICK_BITES),
  `PIE_HIGH = ${PIE.high}`,
  `PIE_HALF = ${PIE.half}`,
  `PIE_THICK = ${PIE.thick}`,
  `PIE_CRUST = ${PIE.crust}`,
  cuts('PIE', plan.PIE_BITES),
  `PIE_ABOVE = ${plan.PIE_BITES[1]!.at[1]}`,
  `BAG_HALF = ${BAG.half}`,
  `BAG_THICK = ${BAG.thick}`,
  `BAG_HIGH = ${BAG.high}`,
  `SPOON_LONG = ${SPOON.long}`,
  `SPOON_R = ${SPOON.r}`,
  `SPOON_BOWL = ${SPOON.bowl}`,
  ...plan.YOGHURT.map(({ high, r }, i) => `YOGHURT_HIGH_${i + 1} = ${high}\nYOGHURT_R_${i + 1} = ${r}`),
].join('\n');

const source = `# Sizes from src/art/models/foodPlan.ts\n${sizes}\n\n${readFileSync(resolve(repo, 'art/sculta/foods.sculta'), 'utf8')}`;
const path = join(mkdtempSync(join(tmpdir(), 'foods-')), 'foods.sculta');
writeFileSync(path, source);
const glbPath = resolve(repo, 'src/art/assets/foods.glb');
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath, path], { cwd: repo, stdio: 'inherit' });

for (const [name, { geometry }] of readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer)) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const reach = (['x', 'y', 'z'] as const).map((axis) => `${axis} ${min[axis].toFixed(3)}..${max[axis].toFixed(3)}`).join('  ');
  console.log(`  ${name.padEnd(16)} ${String((geometry.index?.count ?? 0) / 3).padStart(4)} triangles  ${reach}`);
}
holdToBudget(glbPath);
