/**
 * **One park's bridges, measured as bent** — the child `check:bridge-shell`
 * runs once per shipped park (`parkManifest.ts` reads `LGP_SEED` once, at
 * import, so a park is only that park in a fresh process). Writes a JSON
 * document to `OUT`.
 *
 * Measures the park that was built: each crossing's drawn `shell` mesh, by the
 * one owner of the measurement (`scripts/lib/bridge-shell-measure.mts`), with
 * that measurement's controls run on the park's first bridge.
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Mesh } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { bridgeShellModel } from '../src/art/models/bridgeShell.ts';
import { controlTheShellInstrument, measureBentShell, type ShellReading } from './lib/bridge-shell-measure.mts';

export interface BridgeShellDocument {
  readonly seed: number;
  readonly bridges: readonly ({ readonly name: string; readonly triangles: number } & ShellReading)[];
  readonly missing: readonly string[];
  readonly control: { readonly passed: boolean; readonly report: string } | null;
}

const OUT = process.env['OUT'];
if (!OUT) throw new Error('measure-bridge-shell: set OUT to the file to write');
const park = buildHeadlessPark();
const train = park.world.train;
const modelPosition = bridgeShellModel().getAttribute('position');
const bridges: BridgeShellDocument['bridges'][number][] = [];
const missing: string[] = [];
let control: BridgeShellDocument['control'] = null;
train.crossings.forEach((crossing, k) => {
  const name = `bridge-${crossing.railDistance.toFixed(1)}`;
  const bridge = train.bridges[k];
  const shell = train.group.getObjectByName(name)?.getObjectByName('shell');
  const position = shell instanceof Mesh ? shell.geometry.getAttribute('position') : undefined;
  const index = shell instanceof Mesh ? shell.geometry.getIndex() : null;
  if (!bridge || !position || !index || !modelPosition || position.count !== modelPosition.count) {
    missing.push(name);
    return;
  }
  const indices = Array.from(index.array as ArrayLike<number>);
  bridges.push({ name, triangles: indices.length / 3, ...measureBentShell(position, indices, modelPosition, bridge.bend) });
  control ??= controlTheShellInstrument(position, indices, modelPosition, bridge.bend);
});
const document: BridgeShellDocument = { seed: Number(process.env['LGP_SEED'] ?? 'NaN'), bridges, missing, control };
writeFileSync(OUT, JSON.stringify(document));
