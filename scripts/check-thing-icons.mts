/**
 * **`check:thing-icons` — no emoji on screen, anywhere.**
 *
 * ```
 * pnpm run check:thing-icons
 * ```
 *
 * Jim, 25 December 2026: *"emojis need to be stopped being used everywhere, and
 * actual renderings of our models in place where suitable, or a stylised image
 * otherwise."* An icon of a thing in the game is a picture of that thing's own
 * model (`src/ui/thingIcon.ts`); everything else is one of the drawings in
 * `src/core/icons.ts`. Neither is a character a font decides how to draw: a
 * phone paints 🔑 in its own colours and shape, and no two devices agree.
 *
 * ## The rule, with no list
 *
 * **No string, template, stylesheet, data file or page the game ships may hold
 * an emoji.** There is no allowed list and no pending list; this check used to
 * have both (on 21 December), and every entry on them was how an emoji stayed.
 *
 * What counts is Unicode's own definition: `\p{Extended_Pictographic}` — every
 * character that *may* be drawn as a colour picture, including the ones that
 * only turn into one when a device decides to (▶ ◀ ⤴ ✂ ☀ ♥ …), which is exactly
 * the case that bites: the same ▶ is a flat glyph on one phone and an emoji on
 * the next. Plain text symbols a font draws flat — → ← ↑ ↓ ✓ ✕ × • ★ ▼ ☰ — are
 * not in that set and are fine. Also counted: the variation selector U+FE0F
 * (asks for the colour form), the keycap combiner U+20E3, regional-indicator
 * flags, and a numeric entity (`&#x1F511;`) that spells any of them.
 *
 * One character of that set is let through: a bare ©. A licence asks for that
 * exact mark on the page (`readerWords.ts`), it is a Latin-1 letter every text
 * font has, and no device paints it as a picture unless U+FE0F asks for that,
 * which still fails here.
 *
 * ## What it reads
 *
 * - every `.ts` under `src/`, through the syntax tree: a string, a template's
 *   pieces and a regular expression — **never a comment**, so a doc comment may
 *   still say what it is replacing. A `\u{1F511}` escape is read as the
 *   character it spells, not as the six characters it is written with;
 * - every `.css` and `.json` under `src/`, and `index.html` (comments
 *   stripped);
 * - `whatsnew.json` (the "while you were away" rows) and `vite.config.ts` (the
 *   installed app's name and manifest), which are shipped and shown.
 *
 * It prints how many files and strings it read on every run, so a green line
 * cannot quietly mean "looked at nothing".
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { forEachNode, lineIndex, parseTypeScript, type Node } from './ts-ast.mts';

const EMOJI = /(?!©(?!\uFE0F))\p{Extended_Pictographic}|️|⃣|\p{Regional_Indicator}/u;
const EMOJI_EACH = new RegExp(EMOJI.source, 'gu');

/** `&#x1F511;` and `&#128273;` spelled out, so an entity cannot smuggle one in. */
const decodeEntities = (text: string): string =>
  text.replace(/&#(x[0-9a-f]+|\d+);/gi, (whole, code: string) => {
    const point = code[0] === 'x' || code[0] === 'X' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });

const hex = (character: string): string => `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

const fouls: string[] = [];
let filesRead = 0;
let stringsRead = 0;

function report(where: string, value: string, context: string): void {
  const seen = new Set<string>();
  for (const [character] of decodeEntities(value).matchAll(EMOJI_EACH)) {
    if (seen.has(character)) continue;
    seen.add(character);
    fouls.push(`  ${where}: ${character}  (${hex(character)})  in  ${context.replace(/\s+/g, ' ').trim().slice(0, 90)}`);
  }
}

function walk(dir: string, accept: (name: string) => boolean, into: string[]): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, accept, into);
    else if (accept(name)) into.push(path);
  }
}

const tsFiles: string[] = [];
walk('src', (name) => /\.ts$/.test(name) && !name.endsWith('.d.ts'), tsFiles);
tsFiles.push('vite.config.ts');
const dataFiles: string[] = ['index.html', 'whatsnew.json'];
walk('src', (name) => /\.(css|json)$/.test(name), dataFiles);

for (const path of tsFiles) {
  const file = relative('.', path);
  const text = readFileSync(path, 'utf8');
  filesRead += 1;
  const lineOf = lineIndex(text);
  forEachNode(parseTypeScript(path, text), (node: Node) => {
    let value: string | undefined;
    if (node.type === 'Literal' && typeof node.value === 'string') value = node.value;
    else if (node.type === 'Literal' && 'regex' in node && node.regex) value = (node.regex as { pattern: string }).pattern;
    else if (node.type === 'TemplateElement') value = node.value.cooked ?? node.value.raw;
    if (value === undefined) return;
    stringsRead += 1;
    // A raw `\u{1F511}` in a template is spelled out too.
    const spelled = node.type === 'TemplateElement' ? (node.value.cooked ?? node.value.raw) : value;
    report(`${file}:${lineOf(node.start) + 1}`, spelled, spelled);
  });
}

for (const path of dataFiles) {
  const file = relative('.', path);
  let text = readFileSync(path, 'utf8');
  filesRead += 1;
  // Comments may say what they replaced; what ships may not.
  if (file.endsWith('.css')) text = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  if (file.endsWith('.html')) text = text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const lines = text.split('\n');
  stringsRead += lines.length;
  lines.forEach((line, index) => report(`${file}:${index + 1}`, line, line));
}

process.stderr.write(`check:thing-icons: read ${filesRead} files, ${stringsRead} strings and lines for emoji.\n`);

if (fouls.length > 0) {
  console.error(`check:thing-icons FAILED — ${fouls.length} emoji on screen.`);
  console.error(
    'No emoji anywhere (Jim, 25 Dec 2026). A thing in the game is a picture of its own model (src/ui/thingIcon.ts); anything else is a drawing from src/core/icons.ts; a decoration in a sentence is deleted.',
  );
  for (const foul of fouls) console.error(foul);
  process.exit(1);
}
console.log('check:thing-icons OK — no emoji in any string the game ships.');
