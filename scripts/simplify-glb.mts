/**
 * **Takes the triangles out of a model that do nothing for its shape.**
 *
 * ```
 * pnpm run simplify:glb src/art/assets/glasses.glb 0.0015          # metres; writes the file
 * pnpm run simplify:glb src/art/assets/glasses.glb 0.0015 --dry    # only says what it would save
 * ```
 *
 * Each part is collapsed (`simplifyWithin`, `src/core/instancedLod.ts`) for as
 * long as no point moves off the surface it replaces by more than the distance
 * given. Points that stay are the model's own, bytes untouched, so nothing
 * shifts and the quantization is the one the file had. Run the model's own
 * `pack:` command afterwards, and look at it at its closest.
 *
 * For a model that was built too fine. One that needs its detail close up and
 * not far off wants a level instead (`farLevels`, `src/core/detail.ts`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { simplifyWithin, triangleCount } from '../src/core/instancedLod.ts';
import { rewriteGlb } from './lib/rewriteGlb.mts';

const [file, asked, ...flags] = process.argv.slice(2);
const tolerance = Number(asked);
/** `--stamp <json>`: a build's record of how many vertices each `<name>.frame` has, checked against the file read and rewritten for the file written. */
const stampAt = flags.indexOf('--stamp');
const stampPath = stampAt >= 0 ? flags[stampAt + 1] : undefined;
const stamp = stampPath ? (JSON.parse(readFileSync(stampPath, 'utf8')) as Record<string, { frameVertices: number } | string>) : null;
if (!file || !(tolerance > 0)) throw new Error('simplify-glb: give a .glb and a distance in metres');

const bytes = readFileSync(file);
const { out, before, after } = rewriteGlb(
  bytes,
  (_name, part, metresPerUnit) => simplifyWithin(part, tolerance / metresPerUnit, part.getAttribute('uv') !== undefined) ?? part,
  (name, { full, simple, kept }) => {
    if (flags.includes('--dry')) process.stderr.write(`  ${name}: ${triangleCount(full)} -> ${triangleCount(simple)}\n`);
    const stamped = name.endsWith('.frame') ? stamp?.[name.slice(0, -'.frame'.length)] : undefined;
    if (typeof stamped !== 'object') return;
    const built = full.getAttribute('position').count;
    if (stamped.frameVertices !== built) throw new Error(`simplify-glb: ${name} has ${built} vertices, but ${stampPath} was written for ${stamped.frameVertices}: they are not from one build`);
    stamped.frameVertices = kept;
  },
);
if (!flags.includes('--dry')) {
  writeFileSync(file, out);
  if (stampPath) writeFileSync(stampPath, `${JSON.stringify(stamp, null, 2)}\n`);
}
console.log(`${file}: ${before} triangles -> ${after}, ${(bytes.length / 1024).toFixed(0)} KB -> ${(out.length / 1024).toFixed(0)} KB${flags.includes('--dry') ? ' (not written)' : ''}`);
