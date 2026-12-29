/** PROBE, not for main: what is in front of a pet she asks, and a card that never closes, over and over on CI. */
import { spawnSync } from 'node:child_process';
if (process.platform === 'darwin') process.exit(0);
const until = Date.now() + 15 * 60_000;
for (let go = 0; Date.now() < until; go += 1) {
  const cards = go % 3 === 0;
  const done = spawnSync('pnpm', ['run', 'with-dev-server', 'pnpm', 'run', 'check:invite-pets'], { stdio: 'inherit', env: { ...process.env, CHECK_INVITE_PETS_ONLY: cards ? 'keebKerb,axolotl' : 'bunny,kitten,mouse,puff,ripika', ...(cards && process.env.TWO_KEYS_PROBE !== 'no' ? { TWO_KEYS: '1' } : {}) } });
  console.log(`PROBE go ${go} (${cards ? 'cards, two keys in turn' : 'roof'}): exit ${done.status}`);
}
process.exit(0);
