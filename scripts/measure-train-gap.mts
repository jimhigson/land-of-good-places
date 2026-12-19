/**
 * **The two trains never meet** (Jim, 19 Dec 2026: *"make it so there are two
 * trains on the train track, starting opposite from each other"*).
 *
 * Runs the railway on its own for several laps of the slower train, on the
 * harness's park (seed 5 unless `?seed` says otherwise), and reports the
 * smallest gap seen between one train's nose and the back of the other —
 * both ways round — against `TRAIN_KEEPS_BACK`. Each train waits at every
 * station, so the gap moves; and to make the rule *do* something, a body
 * stands on the line for three minutes (`--no-blocker` to leave it out): the
 * first train to reach it stands short of it, and the other catches it up
 * and has to hold back.
 *
 * Fails (exit 1) if the gap ever drops below `TRAIN_KEEPS_BACK` less a hand,
 * or if either train fails to make the laps.
 *
 * Control (`--control`): the rule switched off (`gapAhead` answers
 * `Infinity`), which must fail — the blocked train is caught up and run into.
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { TRAIN_KEEPS_BACK } from '../src/world/train/ParkTrain.ts';
import type { FrameContext } from '../src/core/types.ts';

const CONTROL = process.argv.includes('--control');
const BLOCKER = !process.argv.includes('--no-blocker');
const LAPS = 5;
const DT = 1 / 60;

const park = quietly(() => buildHeadlessPark());
const railway = park.world.train;
const route = railway.route;
const [red, blue] = railway.trains;
if (!red || !blue) throw new Error(`expected two trains, found ${railway.trains.length}`);
if (CONTROL) (railway as unknown as { gapAhead(): number }).gapAhead = () => Infinity;

// A body on the line, 30 m past where the blue train's nose starts, standing
// there from 20 s to 200 s. By 20 s the blue train is past it, so it is the
// red one that stands short of it, and the blue one that comes up behind.
const blockAt = route.wrap(blue.noseDistance() + 30);
const blockPoint = route.pointAt(blockAt, new Vector3());
let blocking = false;
if (BLOCKER) railway.keepClearOf(() => (blocking ? [{ x: blockPoint.x, y: blockPoint.y, z: blockPoint.z, radius: 0.3 }] : []));

const far = new Vector3(1e4, 0, 1e4);
const input = { justPressed: () => false, isDown: () => false } as unknown as FrameContext['input'];
const travelled = [0, 0];
const last = [red.distance, blue.distance];
let minGap = Infinity;
let minAt = 0;
let minWhen = '';
let elapsed = 0;
let frame = 0;
let heldBack = 0;
const initial = route.forwardGap(red.noseDistance(), blue.tailDistance());

while (Math.min(...travelled) < LAPS * route.length && elapsed < 3600) {
  blocking = BLOCKER && elapsed > 20 && elapsed < 200;
  elapsed += DT;
  frame += 1;
  railway.update({ dt: DT, elapsed, input, playerPosition: far, cameraForward: new Vector3(0, 0, 1), frame });
  [red, blue].forEach((train, i) => {
    travelled[i]! += route.forwardGap(last[i]!, train.distance);
    last[i] = train.distance;
  });
  const redToBlue = route.forwardGap(red.noseDistance(), blue.tailDistance());
  const blueToRed = route.forwardGap(blue.noseDistance(), red.tailDistance());
  const gap = Math.min(redToBlue, blueToRed);
  if (gap < TRAIN_KEEPS_BACK + 1 && red.runningSpeed === 0 && redToBlue < blueToRed) heldBack += DT;
  if (gap < TRAIN_KEEPS_BACK + 1 && blue.runningSpeed === 0 && blueToRed < redToBlue) heldBack += DT;
  if (gap < minGap) {
    minGap = gap;
    minAt = elapsed;
    minWhen = `${redToBlue < blueToRed ? 'red nose behind blue tail' : 'blue nose behind red tail'}; red ${red.runningSpeed.toFixed(2)} m/s at ${red.stoppedAt() ?? 'no station'}, blue ${blue.runningSpeed.toFixed(2)} m/s at ${blue.stoppedAt() ?? 'no station'}`;
  }
}

const laps = travelled.map((t) => t / route.length);
console.log(`loop ${route.length.toFixed(1)} m; trains start ${initial.toFixed(1)} m apart (nose to tail) — half the loop less a train`);
console.log(`ran ${elapsed.toFixed(0)} s simulated (${frame} frames): red ${laps[0]!.toFixed(2)} laps, blue ${laps[1]!.toFixed(2)} laps${BLOCKER ? '; a body on the line from 20 s to 200 s' : ''}${CONTROL ? '; CONTROL: keep-back rule off' : ''}`);
console.log(`minimum gap, nose to the tail of the train ahead: ${minGap.toFixed(2)} m at ${minAt.toFixed(1)} s (${minWhen}); keep-back distance ${TRAIN_KEEPS_BACK} m; ${heldBack.toFixed(1)} s spent held back by the train ahead`);
const ok = minGap >= TRAIN_KEEPS_BACK - 0.1 && Math.min(...laps) >= LAPS;
console.log(ok ? 'OK: the trains never came within the keep-back distance' : 'FAIL: the trains came too close, or did not make the laps');
process.exit(ok ? 0 : 1);
