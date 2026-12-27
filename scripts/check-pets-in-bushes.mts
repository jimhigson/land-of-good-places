/**
 * **`check:pets-in-bushes` — a pet that plays in a bush always comes out of it
 * and back to her** (`entities/parade/bushPlay.ts`).
 *
 * ```
 * pnpm run check:pets-in-bushes
 * MUTATE=stay pnpm run check:pets-in-bushes    # one that is playing does not heed her walking off: must go red
 * ```
 *
 * The real park and her real pets (`pet-rig.mts`), beside {@link BUSHES} bushes
 * spread over all of it. A game is begun at each and ended in one of three
 * ways, at a moment that is different each time: it runs its course, she walks
 * off, or one of those playing is sent into her backpack. Then everybody out is
 * near her and nobody is still playing. Meanwhile, every frame: only the kinds
 * that should play do, and nobody comes down on the railway or in water.
 *
 * Not covered, said on every run: how it looks and sounds.
 */
import './headless-canvas.mjs';
import { writeSync } from 'node:fs';

const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'stay'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the only mutation is 'stay'`);
const { gameStore, letGo, letOut, navigator, navGrid, parade, petUids, player, camera, seededStream, step, terrainHeight, world } = await import('./pet-rig.mts');
const { jumpsInBushes } = await import('../src/entities/parade/personality.ts');

const BUSHES = 45;
/** Games that must really have been played, of those. */
const PLAYED_LEAST = 30;
const DT = 1 / 30;
/** The longest a game may go on, seconds. */
const GAME_LONGEST = 60;
/** How near her everybody is, metres, once she has walked and stood, or a game is over: as far as a pet may stray (`check:pet-personality`'s `STRAY_MOST`). */
const BACK_WITH_HER = 14;
const WALK_M = 14;
const PLAYERS = ['bunny', 'kitten', 'mouse', 'ripika', 'biscuit'];

process.stderr.write('check:pets-in-bushes: how it looks and sounds is not measured here.\n');
let failures = 0;
const fail = (line: string): void => {
  failures += 1;
  writeSync(1, `  ✗ ${line}\n`);
};

interface Member {
  readonly uid: string;
  readonly itemId: string;
  readonly root: { readonly position: { readonly x: number; readonly y: number; readonly z: number } };
  readonly waiting: boolean;
  readonly leaping: boolean;
  readonly bodyRadius: number;
  readonly wander: { follows: (...args: unknown[]) => boolean };
}
const view = parade as unknown as { readonly members: Member[]; readonly bushPlay: { playing: { member: Member; phase: string }[]; jumps: number; games: number; has(member: unknown): boolean; soon(): void } };
const play = view.bushPlay;
await letOut(petUids.length);
if (MUTATE === 'stay') {
  for (const member of view.members) {
    const follows = member.wander.follows.bind(member.wander);
    member.wander.follows = (...args) => (play.has(member) ? false : follows(...args));
  }
}

const random = seededStream(0xb054);
const bushes: { x: number; z: number; leaves: number }[] = [];
world.scenery.forEachBush((x, z, leaves) => bushes.push({ x, z, leaves }));
const water = [{ x: world.fountain.centre.x, z: world.fountain.centre.z, radius: world.fountain.rimRadius }, ...world.pools];

let inAir = new Set<string>();
const played = new Set<string>();
let landings = 0;
let where = '';
function frame(): void {
  step(DT);
  const now = new Set<string>();
  for (const { member } of play.playing) {
    played.add(member.itemId);
    if (member.leaping) now.add(member.uid);
    else if (inAir.has(member.uid)) {
      landings += 1;
      const { x, y, z } = member.root.position;
      if (world.train.onTheLine(x, y, z, member.bodyRadius)) fail(`${where}: ${member.itemId} came down on the railway at (${x.toFixed(1)}, ${z.toFixed(1)})`);
      if (water.some((w) => Math.hypot(w.x - x, w.z - z) < w.radius)) fail(`${where}: ${member.itemId} came down in water at (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
  }
  inAir = now;
}
const run = (seconds: number, until: () => boolean = () => false): boolean => {
  for (let t = 0; t < seconds; t += DT) {
    frame();
    if (until()) return true;
  }
  return false;
};

const ends = { over: 0, walked: 0, called: 0 };
let games = 0;
let furthest = 0;
for (let i = 0; i < BUSHES; i += 1) {
  const bush = bushes[Math.floor(((i + 0.5) / BUSHES) * bushes.length)]!;
  const around = random() * 6.28;
  const x = bush.x + Math.cos(around) * (bush.leaves + 2);
  const z = bush.z + Math.sin(around) * (bush.leaves + 2);
  const at = navGrid.nearestStandable(x, z, terrainHeight(x, z), 2);
  if (!at) continue;
  where = `bush ${i} at (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)})`;
  for (const uid of petUids) gameStore.setFollowing(uid, true);
  await Promise.resolve();
  letGo();
  player.teleportTo(at.x, at.y, at.z, random() * 6.28);
  camera.snapTo(player.position);
  run(4);
  const before = play.games;
  run(25, () => {
    if (play.playing.length === 0) play.soon();
    return play.games > before;
  });
  if (play.games === before) continue;
  games += 1;
  const end = (['over', 'walked', 'called'] as const)[games % 3]!;
  if (end !== 'over') run(1 + random() * 7);
  ends[end] += 1;
  if (end === 'over') {
    if (!run(GAME_LONGEST, () => play.playing.length === 0)) fail(`${where}: still playing after ${GAME_LONGEST} s`);
    run(6);
  } else if (end === 'called') {
    const one = play.playing[0]?.member;
    if (one) {
      gameStore.setFollowing(one.uid, false);
      await Promise.resolve();
      run(0.5);
      if (play.has(one)) fail(`${where}: ${one.itemId} went on playing, called into her backpack`);
    }
    if (!run(GAME_LONGEST, () => play.playing.length === 0)) fail(`${where}: the others still playing after ${GAME_LONGEST} s`);
    run(6);
  } else {
    // A walk she can make: the way her own taps take her.
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2;
      const to = navGrid.nearestStandable(at.x + Math.cos(a) * WALK_M, at.z + Math.sin(a) * WALK_M, terrainHeight(at.x + Math.cos(a) * WALK_M, at.z + Math.sin(a) * WALK_M), 1);
      if (to && navGrid.canReach(at.x, at.z, at.y, to.x, to.z, to.y)) {
        navigator.navigateTo(to.x, to.y, to.z);
        break;
      }
    }
    run(20, () => !navigator.isNavigating);
    run(6);
    if (play.playing.length > 0 && play.playing.some(({ member }) => Math.hypot(member.root.position.x - player.position.x, member.root.position.z - player.position.z) > BACK_WITH_HER)) fail(`${where}: she walked off and ${play.playing.map(({ member }) => member.itemId).join(', ')} went on playing`);
  }
  for (const member of view.members) {
    const { x: mx, z: mz } = member.root.position;
    const away = Math.hypot(mx - player.position.x, mz - player.position.z);
    if (member.waiting) continue;
    furthest = Math.max(furthest, away);
    if (away > BACK_WITH_HER) fail(`${where}, ${end}: ${member.itemId} is ${away.toFixed(1)} m from her, at (${mx.toFixed(1)}, ${mz.toFixed(1)}) (${BACK_WITH_HER} allowed)`);
  }
}
const wrong = [...played].filter((id) => !jumpsInBushes(id) || !PLAYERS.some((kind) => id.includes(kind)));
if (wrong.length > 0) fail(`${wrong.join(', ')} played in a bush, which is not in character`);
if (games < PLAYED_LEAST) fail(`only ${games} games in ${BUSHES} bushes (${PLAYED_LEAST} wanted): this measured too little`);
writeSync(1, `  ${games} games at ${BUSHES} bushes (${ends.over} ran their course, ${ends.walked} she walked off, ${ends.called} one was called), ${landings} jumps landed, by ${[...played].join(', ')}; at the end the furthest pet was ${furthest.toFixed(1)} m from her\n`);
writeSync(1, failures ? `check:pets-in-bushes: ${failures} FAILED\n` : 'check:pets-in-bushes: ok\n');
process.exit(failures ? 1 : 0);
