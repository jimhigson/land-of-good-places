/**
 * Shared body of `pack:<asset>`: turns a `.glb` into the base64 module the
 * game imports.
 *
 * Extracted out of `pack-kid-asset.mts` when the Rail Race cart became the
 * **second** asset through this pipeline (`ART-AGENT-NOTES.md` §6a lists hair,
 * hoods, hats, shoes and backpacks as candidates for a *third* onwards) —
 * two callers with the exact same file-writing and budget-check logic is
 * exactly the kind of copy this project's own field notes warn against
 * (§2: "never copy a number from another model file. Import it."). Each
 * asset's own script (`pack-kid-asset.mts`, `pack-cart-asset.mts`) stays
 * responsible for its own paths, constant name and doc-comment text — the
 * things that are genuinely per-asset — and calls this for the rest.
 */
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Z85_ALPHABET, z85ToArrayBuffer } from '../../src/art/style/glb.ts';

export interface PackGlbAssetConfig {
  /** Absolute path to the source `.glb`. */
  readonly glbPath: string;
  /**
   * The bytes to pack, when they are not the whole file at {@link glbPath} — a
   * piece of a kit cut by `splitGlb.mts` (`pack:library`'s two pieces,
   * `pack:hotel`'s outside and inside halves). The path is then only named in
   * the banner.
   */
  readonly bytes?: Uint8Array;
  /** Absolute path to the `.ts` module to write. */
  readonly modulePath: string;
  /** The exported constant's name, e.g. `'KID_GLB_BASE64'`. */
  readonly constantName: string;
  /**
   * The doc comment's body, one array entry per line, **without** the
   * leading ` * ` (added here) and without the trailing byte-count line
   * (also added here, since it depends on the file just read).
   */
  readonly docLines: readonly string[];
  /** Jim's ruling, 31 July 2026: ~150 KB per character for the exported asset. */
  readonly budgetBytes: number;
  /** The npm script name, for the console banner — e.g. `'pack:kid'`. */
  readonly label: string;
  /**
   * How the bytes are spelled in the module. `'base64'` (the default) is read
   * back by `glb.ts`' `base64ToArrayBuffer`; `'z85'`, 6% shorter, by its
   * `z85ToArrayBuffer` — for an asset in the boot set, where bytes are scarce.
   */
  readonly encoding?: 'base64' | 'z85';
}

/** Z85 of `bytes` (a multiple of four long), proved to decode back to them. */
function z85(bytes: Uint8Array): string {
  if (bytes.length % 4 !== 0) throw new Error(`z85: ${bytes.length} bytes is not a multiple of four`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let text = '';
  for (let b = 0; b < bytes.length; b += 4) {
    let value = view.getUint32(b);
    const five: string[] = [];
    for (let k = 0; k < 5; k += 1) {
      five.unshift(Z85_ALPHABET[value % 85]!);
      value = Math.floor(value / 85);
    }
    text += five.join('');
  }
  const back = new Uint8Array(z85ToArrayBuffer(text));
  if (back.length !== bytes.length || back.some((byte, i) => byte !== bytes[i])) {
    throw new Error('z85: the text does not decode back to the bytes it was made from');
  }
  return text;
}

const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`;

/** Reads `config.glbPath`, writes `config.modulePath`, and enforces the budget. */
export function packGlbAsset(config: PackGlbAssetConfig): void {
  const bytes = config.bytes ? Buffer.from(config.bytes) : readFileSync(config.glbPath);
  const base64 = config.encoding === 'z85' ? z85(bytes) : bytes.toString('base64');

  const doc = [
    '/**',
    ...config.docLines.map((line) => (line === '' ? ' *' : ` * ${line}`)),
    ' *',
    ` * ${bytes.length} bytes.`,
    ' */',
  ].join('\n');

  writeFileSync(
    config.modulePath,
    `${doc}\nexport const ${config.constantName} =\n  '${base64}';\n`,
  );

  console.log(`\n${config.label}`);
  console.log(`  ${config.glbPath}`);
  console.log(`  ${kb(bytes.length)} on disk, ${kb(gzipSync(bytes).length)} gzipped`);
  console.log(
    `  ${kb(base64.length)} as a module, ${kb(gzipSync(Buffer.from(base64)).length)} gzipped`,
  );

  if (bytes.length > config.budgetBytes) {
    console.error(
      `\n✗ ${kb(bytes.length)} is over the ${kb(config.budgetBytes)} per-asset budget.\n`,
    );
    process.exit(1);
  }
  console.log(`  within the ${kb(config.budgetBytes)} budget\n`);
}
