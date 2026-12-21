/**
 * **`check:thing-icons` — an icon of a game thing is a picture of that thing.**
 *
 * ```
 * pnpm run check:thing-icons
 * ```
 *
 * Jim, 19 December 2026 (the rule in `src/ui/thingIcon.ts`'s header), and again
 * on 21 December: *"we're still seeing buttons with icons that look nothing like
 * they do in-game - for example, 'Hat' should be a rendering of your current
 * hat, not a top hat that is never in the game. All the stalls also do this,
 * and I've previously asked for it to be addressed."* Asked once and
 * forgotten, because nothing failed when an emoji went back in. This fails.
 *
 * ## The rule, as the syntax tree sees it
 *
 * Every emoji in a string anywhere under `src/` (read from oxc's tree, so a
 * comment is not one) must be one of:
 *
 * 1. **A fallback** — the emoji shown only when there is no WebGL to draw the
 *    picture with. That is: the second argument of `thingIcon` /
 *    `thingIconHtml`; the glyph of `pressAction` / `pressZone` when the call
 *    also hands over a thing; or the `glyph` / `icon` of an object literal
 *    that also has a `thing`.
 * 2. **An entry in a {@link TABLES} table** — the `glyph` or `icon` of a list
 *    of things (the shop catalogue, the face-paint designs) whose readers
 *    picture the thing and keep the emoji as its fallback. The readers are
 *    held to that by rule 3.
 * 3. **On the {@link NOT_A_THING} list** — a glyph that is not a picture of
 *    anything in the park (✕, an arrow, a sparkle, a wave), each with why.
 * 4. **A {@link PENDING} site** — a thing still drawn as an emoji, named, with
 *    why, and printed on every run so nobody mistakes this check's green for
 *    "there are none left".
 *
 * And every read of a `.glyph` or `.icon` must be a fallback (rule 1), or carry
 * it on into an object literal that has a `thing`, or be one of the
 * {@link RAW_READS} — a place that shows the emoji itself, each with why. That
 * is what keeps a table honest: a table's emoji cannot reach the screen except
 * through a reader listed here.
 *
 * ## Out of scope, said on every run
 *
 * The character creator's tab strip (`TAB_META` in
 * `src/ui/CharacterCreation.ts`, 🎩 for Hat among them) belongs to the
 * wardrobe rework, which is giving it pictures of her own things. It is not
 * measured here until that lands; {@link NOT_MEASURED} says so on stderr every
 * run. (The wardrobe tray, `src/ui/DressUpScene.ts`, has no emoji today, so it
 * is measured like everything else.)
 *
 * **Proved red** — see the PR (#1026) for the transcript: an emoji chip put
 * back on the Dodgems kiosk, and a raw `.icon` read added to the HUD, each
 * fail with file and line.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { forEachNode, lineIndex, parseTypeScript, textOf, type Node } from './ts-ast.mts';

/**
 * Glyphs that are not a picture of any thing in the park, wherever they are.
 * A glyph that *is* a thing somewhere (🔑, 🐍, 🌳, 🎈…) must never be here:
 * give its site a thing, or list the site in {@link PENDING}.
 */
const NOT_A_THING: ReadonlyMap<string, string> = new Map([
  // Controls and marks: what a button does, not a thing it shows.
  ['✕', 'close'],
  ['◀', 'back / left'],
  ['▶', 'forward / right / play'],
  ['⤴', 'jump'],
  ['⬇️', 'drop the claw'],
  ['🔄', 'try again'],
  ['🗑️', 'delete a save'],
  ['💖', 'keep a save / a heart of approval'],
  ['👍', 'OK'],
  ['🚫', 'not here / no'],
  ['🙅', 'none of these (no hat)'],
  ['🙈', 'no glasses'],
  ['🎮', 'the controls / a game, as a word'],
  ['🗺️', 'the map button (a screen, not a thing in the park)'],
  ['📖', 'the Cute-o-dex button and "read" as a deed — the book chips themselves picture their books'],
  ['📱', 'a real phone, outside the game'],
  ['🌀', 'loading / Keeb-Kerb inhaling'],
  ['🌅', 'next day'],
  // Gestures and deeds: something she does, not something she sees.
  ['👋', 'wave / say hello'],
  ['🫳', 'pat / catch'],
  ['🦶', 'kick'],
  ['🧘', 'sit down'],
  ['💤', 'have a sleep'],
  ['💧', 'wash off'],
  ['🖌️', 'painting, the act'],
  ['🧒', 'a child with no look yet (the kid picture has no look to draw)'],
  // Cheers and moods: punctuation in a sentence or a result.
  ['✨', 'sparkle'],
  ['🌟', 'a shining moment'],
  ['⭐', 'a star as praise or as a time word; the claw prize placeholder (#825)'],
  ['🎉', 'hooray'],
  ['💛', 'a kind heart: "so close!"'],
  ['🏆', 'you won (the game has no trophy, and this is the word)'],
  ['🌈', 'joy, in a title or a result line'],
  ['💥', 'a bump (the dodgems counter), an impact'],
  ['⚡', 'quick: a reflex, a power'],
  ['💰', 'money'],
  ['📚', 'every book, as a heading'],
  // Time words, the save picker's "when" (SlotPicker).
  ['☀️', 'today'],
  ['🌙', 'last night / night'],
  ['📅', 'a day ago'],
  ['🕰️', 'long ago'],
  // Lift floor discs: a floor is a place, not a thing (castle floors).
  ['🛍️', 'the shops floor; buy (a verb)'],
  ['👑', 'the castle floor'],
  ['🌻', 'the garden roof'],
  ['🧺', 'collect (a verb)'],
  // Keeb-Kerb powers: an ability, not an object (abilities.ts).
  ['🫧', 'bubble power'],
  ['🍃', 'leaf power'],
  ['🦘', 'bounce power'],
  // Ways to get about, a choice of what she *does*.
  ['🚶', 'walking'],
  // Secrets are deeds she did (state/secrets.ts, thingIcon.ts header).
  ['💨', 'secret: speed'],
]);

/**
 * Lists of things whose `glyph` / `icon` is each entry's fallback emoji. Every
 * reader of them is held to rule 1 or {@link RAW_READS} below.
 */
const TABLES: readonly {
  readonly file: string;
  /** Entries' `glyph:` / `icon:` values… */
  readonly key?: 'glyph' | 'icon';
  /** …or every emoji inside `const <within> = …`, whose `<within>[…]` reads are then checked like `.glyph`. */
  readonly within?: string;
  readonly why: string;
}[] = [
  { file: 'src/world/building/shops/catalogue.ts', key: 'icon', why: 'every shop item: pictured as {kind: "item"}' },
  { file: 'src/world/building/shops/keebKerbPet.ts', key: 'icon', why: 'the Keeb-Kerb pet, a catalogue item' },
  { file: 'src/world/library/libraryCard.ts', key: 'icon', why: 'the library card: {kind: "card"}' },
  { file: 'src/art/style/faces.ts', key: 'glyph', why: 'face-paint designs: {kind: "facePaint"}' },
  { file: 'src/world/building/layout.ts', key: 'glyph', why: 'shop units: the chip and panel picture the showcase or first item on sale' },
  { file: 'src/world/reptileHouse/exhibits.ts', key: 'glyph', why: 'exhibit copy: each chip pictures its animal (livePicture)' },
  { file: 'src/world/reptileHouse/stall.ts', key: 'glyph', why: 'the nursery stands: pictured by the shop panel as their items' },
  { file: 'src/minigames/stalls.ts', key: 'glyph', why: 'every stall: StallDefinition.thing is required by its type' },
  { file: 'src/ui/CharacterCreation.ts', within: 'HAIR_STYLE_OPTIONS', why: 'joined with {kind: "hair"} in HAIR_STYLES' },
  { file: 'src/ui/CharacterCreation.ts', within: 'BACKPACK_OPTIONS', why: 'joined with {kind: "backpack"} in BACKPACKS' },
  { file: 'src/ui/CharacterCreation.ts', within: 'SHOE_OPTIONS', why: 'joined with {kind: "shoe"} in SHOES' },
  { file: 'src/ui/CharacterCreation.ts', within: 'GLASSES_OPTIONS', why: 'joined with {kind: "glasses"} in GLASSES_CHOICES ("none" excepted: 🙈, nothing to picture)' },
  { file: 'src/ui/CuteODex.ts', key: 'glyph', why: 'section headings: the first found entry is pictured; see RAW_READS' },
  { file: 'src/ui/CuteODex.ts', within: 'BOOK_PARADE_ICONS', why: 'the book-prize parade: each book is pictured ({kind: "book"})' },
  { file: 'src/state/store.ts', within: 'FLOWER_ICON', why: 'a flower colour\'s fallback: the flower is pictured ({kind: "flower"})' },
  { file: 'src/state/secrets.ts', key: 'icon', why: 'secrets are deeds she did, shown as themselves (RAW_READS, thingIcon.ts header)' },
  { file: 'src/minigames/keebKerb/abilities.ts', key: 'icon', why: 'Keeb-Kerb powers: abilities, shown as themselves (RAW_READS)' },
  { file: 'src/world/building/floors.ts', key: 'glyph', why: 'castle floors: places, shown as themselves (RAW_READS)' },
  { file: 'src/world/arcade/clawPrize.ts', key: 'glyph', why: 'the claw prize placeholder until Jim picks the prize (#825)' },
  { file: 'src/ui/SlotPicker.ts', key: 'glyph', why: 'time words ("today"), shown as themselves (RAW_READS)' },
  { file: 'src/state/wording.ts', key: 'glyph', why: 'buy / collect: verbs' },
];

/**
 * Reads of `.glyph` / `.icon` that show the emoji itself, keyed by file and
 * the read's own text, each with why that is right.
 */
const RAW_READS: readonly { readonly file: string; readonly text: string; readonly why: string }[] = [
  {
    file: 'src/ui/ActionChips.ts',
    text: 'action.glyph',
    why: 'a chip with no thing: every glyph given to an action without one is NOT_A_THING (rule 3) or PENDING',
  },
  { file: 'src/ui/LiftPanel.ts', text: 'floor.glyph', why: 'the floor discs: a floor is a place' },
  { file: 'src/world/building/Building.ts', text: 'floor.glyph', why: 'the castle lift dial: floors are places' },
  { file: 'src/world/building/liftRide.ts', text: 'floor.glyph', why: 'the castle lift chips: floors are places' },
  { file: 'src/world/hotel/HotelLift.ts', text: 'floor.glyph', why: 'the hotel lift chips: floors are places' },
  { file: 'src/ui/SlotPicker.ts', text: 'facts.when.glyph', why: 'a time word ("today")' },
  { file: 'src/ui/CuteODex.ts', text: 'section.glyph', why: 'a heading she has found nothing under: picturing a thing she has not got gives it away' },
  { file: 'src/ui/CuteODex.ts', text: 'KEEPSAKES.glyph', why: 'the keepsakes heading, shown only once she has one, which is then pictured' },
  { file: 'src/ui/CuteODex.ts', text: 'entry.thing.secret.icon', why: 'a secret is a deed, not a thing' },
  { file: 'src/ui/DexReveal.ts', text: 'item.thing.secret.icon', why: 'a secret is a deed, not a thing' },
  { file: 'src/minigames/keebKerb/hud.ts', text: 'info.icon', why: 'a Keeb-Kerb power, not an object' },
  { file: 'src/world/arcade/clawMachine.ts', text: 'clawPrize(0).glyph', why: 'the claw prize placeholder until Jim picks the prize (#825)' },
  { file: 'src/world/arcade/clawMachine.ts', text: 'prize.glyph', why: 'the claw prize placeholder until Jim picks the prize (#825)' },
  { file: 'src/ui/CharacterCreation.ts', text: 'noneOption.icon', why: '"no hat": nothing to picture' },
  { file: 'src/ui/CharacterCreation.ts', text: 'GLASSES_OPTIONS[value]', why: 'the "none" choice (🙈): no glasses, nothing to picture' },
  { file: 'src/ui/CharacterCreation.ts', text: 'choice.glyph', why: 'a choice with no thing ("no glasses", walking, PENDING 🦽): the thing branch pictures the rest' },
];

/**
 * Things still drawn as an emoji, each with why, printed on every run. Fix one
 * and delete its line; this check then holds it (a line that is no longer true
 * fails, so it cannot linger as cover).
 */
const PENDING: readonly { readonly file: string; readonly glyph: string; readonly why: string }[] = [
  { file: 'src/ui/CharacterCreation.ts', glyph: '🦽', why: 'the wheelchair choice: wants her own kid in the chair, which needs her look' },
  { file: 'src/ui/CharacterCreation.ts', glyph: '🚌', why: '"Let\'s go!": wants the cat bus, whose model is not in the creator\'s chunk' },
  { file: 'src/ui/CharacterCreation.ts', glyph: '👗', why: '"All done!" in the wardrobe: wants her outfit — the wardrobe rework\'s' },
  { file: 'src/world/hotel/interior.ts', glyph: '🪟', why: '"See the view": wants the window she looks out of, pictured live' },
];

/**
 * One site where a thing's emoji is right as it is, with why — a word in a
 * sentence, or a screen drawn where no model can be.
 */
const SITES: readonly { readonly file: string; readonly glyph: string; readonly why: string }[] = [
  { file: 'src/ui/UpdateGate.ts', glyph: '🎈', why: 'the "brand new park" card, drawn over a reload before any model can load' },
  { file: 'src/ui/ParkUnavailableScreen.ts', glyph: '🎡', why: 'shown when the park could not be built at all: nothing to picture with' },
  { file: 'src/ui/DexPrize.ts', glyph: '🍬', why: 'a word in the note to Mummy or Daddy ("real-life sweeties")' },
  { file: 'src/world/arcade/keebKerbKeychain.ts', glyph: '🌱', why: 'a word in the certificate title; the prize itself is pictured' },
];

/** Out of this check's scope, said on every run. */
const NOT_MEASURED: readonly { readonly file: string; readonly within?: string; readonly why: string }[] = [
  { file: 'src/ui/CharacterCreation.ts', within: 'TAB_META', why: 'the creator\'s tab strip (incl. 🎩 Hat): the wardrobe rework is picturing it' },
  { file: 'src/ui/CharacterCreation.ts', within: 'tab.glyph', why: 'as TAB_META' },
];

// ---------------------------------------------------------------------------

/** `fn(…, here, …)`: which calls take a fallback where. `thing` is the index the thing goes in. */
const PICTURE_CALLS: Readonly<Record<string, { readonly fallback: number; readonly thing: number }>> = {
  thingIcon: { fallback: 1, thing: 0 },
  thingIconHtml: { fallback: 1, thing: 0 },
  pressAction: { fallback: 2, thing: 3 },
  pressZone: { fallback: 2, thing: 4 },
};

const PICTO = /\p{Extended_Pictographic}/u;
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** One spelling per glyph: ⬇ and ⬇️ are the same thing. */
const norm = (glyph: string): string => glyph.replace(/️/g, '');
const notAThing = new Map([...NOT_A_THING].map(([glyph, why]) => [norm(glyph), why]));

const BOUNDARY = new Set([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'FunctionDeclaration',
  'ExpressionStatement',
  'ReturnStatement',
  'VariableDeclaration',
  'IfStatement',
  'BlockStatement',
]);

function calleeName(call: Node): string | null {
  if (call.type !== 'CallExpression') return null;
  const callee = call.callee as Node;
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') return callee.property.name;
  return null;
}

function keyName(property: Node): string | null {
  if (property.type !== 'Property' || property.computed) return null;
  const key = property.key as Node;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
  return null;
}

/** The object has a `thing` (a thing the glyph is the fallback of). */
function hasThing(object: Node): boolean {
  if (object.type !== 'ObjectExpression') return false;
  return object.properties.some((property) => {
    if (keyName(property as Node) === 'thing') return true;
    // `...(thing ? { thing } : {})`, the exactOptionalPropertyTypes spelling.
    if (property.type !== 'SpreadElement') return false;
    let found = false;
    forEachNode(property.argument as Node, (inner) => {
      if (inner.type === 'ObjectExpression' && inner.properties.some((p) => keyName(p as Node) === 'thing')) found = true;
    });
    return found;
  });
}

/** A chip's action (`world/interact.ts` ZoneAction): it has a `run`. Its glyph is never a table entry. */
function isAction(object: Node): boolean {
  return object.type === 'ObjectExpression' && object.properties.some((property) => keyName(property as Node) === 'run');
}

/**
 * Rule 1: `node` is a fallback — an argument (or inside one) in a picture
 * call's fallback place, or the `glyph`/`icon` of an object with a `thing`.
 * Walks out through expressions only; a function or a statement ends it.
 */
function isFallback(node: Node, ancestors: readonly Node[]): boolean {
  let child: Node = node;
  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const parent = ancestors[i] as Node;
    if (BOUNDARY.has(parent.type)) return false;
    if (parent.type === 'CallExpression') {
      const name = calleeName(parent);
      const spec = name ? PICTURE_CALLS[name] : undefined;
      const index = parent.arguments.indexOf(child as never);
      if (spec && index === spec.fallback && parent.arguments.length > spec.thing) return true;
    }
    if (parent.type === 'Property' && parent.value === child) {
      const key = keyName(parent);
      const object = ancestors[i - 1];
      if ((key === 'glyph' || key === 'icon') && object && hasThing(object)) return true;
    }
    // `{ value, ...OPTIONS[value], thing }`: a table entry joined with its thing.
    if (parent.type === 'SpreadElement') {
      const object = ancestors[i - 1];
      if (object && hasThing(object)) return true;
    }
    child = parent;
  }
  return false;
}

/** The nearest `glyph:`/`icon:` key this literal is the value of, if it is one. */
function carrier(node: Node, ancestors: readonly Node[]): { readonly key: string | null; readonly object: Node } | null {
  let child: Node = node;
  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const parent = ancestors[i] as Node;
    if (BOUNDARY.has(parent.type) || parent.type === 'CallExpression') return null;
    if (parent.type === 'Property' && parent.value === child) {
      const object = ancestors[i - 1];
      return object ? { key: keyName(parent), object } : null;
    }
    child = parent;
  }
  return null;
}

/** Inside `const NAME = …` (or `NAME: …` property) somewhere up the tree. */
function within(ancestors: readonly Node[], name: string): boolean {
  return ancestors.some(
    (node) =>
      (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.id.name === name) ||
      keyName(node) === name,
  );
}

const files: string[] = [];
const walk = (dir: string): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|mts)$/.test(name) && !name.endsWith('.d.ts')) files.push(path);
  }
};
walk('src');

const fouls: string[] = [];
const unmeasured = new Map<string, number>();
const pendingSeen = new Set<string>();
let fallbacks = 0;
let tabled = 0;
let plain = 0;
let reads = 0;

for (const path of files) {
  const file = relative('.', path);
  const skipWhole = NOT_MEASURED.find((entry) => entry.file === file && !entry.within);
  const text = readFileSync(path, 'utf8');
  if (!PICTO.test(text) && !/\.(glyph|icon)\b/.test(text)) continue;
  if (skipWhole) {
    unmeasured.set(file, (unmeasured.get(file) ?? 0) + 1);
    continue;
  }
  const lineOf = lineIndex(text);
  const where = (node: Node): string => `${file}:${lineOf(node.start) + 1}`;
  const scoped = (ancestors: readonly Node[], node: Node): boolean => {
    const entry = NOT_MEASURED.find(
      (candidate) =>
        candidate.file === file &&
        candidate.within !== undefined &&
        (within(ancestors, candidate.within) || textOf(text, node) === candidate.within),
    );
    if (entry) unmeasured.set(`${file} ${entry.within}`, (unmeasured.get(`${file} ${entry.within}`) ?? 0) + 1);
    return entry !== undefined;
  };

  forEachNode(parseTypeScript(path, text), (node, ancestors) => {
    // --- every emoji in a string ---------------------------------------------
    let value: string | undefined;
    if (node.type === 'Literal' && typeof node.value === 'string') value = node.value;
    else if (node.type === 'TemplateElement') value = node.value.cooked ?? node.value.raw;
    if (value !== undefined && PICTO.test(value)) {
      // A template's pieces are judged as the template they are part of.
      const judged = node.type === 'TemplateElement' ? (ancestors[ancestors.length - 1] as Node) : node;
      const judgedAncestors = node.type === 'TemplateElement' ? ancestors.slice(0, -1) : ancestors;
      if (scoped(judgedAncestors, judged)) return;
      const fallback = isFallback(judged, judgedAncestors);
      const held = carrier(judged, judgedAncestors);
      // A chip's own glyph is never a table entry: it has a thing, or it is not a thing.
      const key = held && !isAction(held.object) ? held.key : null;
      const table = TABLES.find(
        (entry) =>
          entry.file === file &&
          ((entry.key !== undefined && entry.key === key) || (entry.within !== undefined && within(judgedAncestors, entry.within))),
      );
      for (const { segment } of graphemes.segment(value)) {
        if (!PICTO.test(segment)) continue;
        if (fallback) fallbacks += 1;
        else if (table) tabled += 1;
        else if (notAThing.has(norm(segment))) plain += 1;
        else if (SITES.some((entry) => entry.file === file && norm(entry.glyph) === norm(segment))) plain += 1;
        else if (PENDING.some((entry) => entry.file === file && norm(entry.glyph) === norm(segment))) {
          pendingSeen.add(`${file} ${norm(segment)}`);
        } else {
          fouls.push(
            `  ${where(judged)}: ${segment}  in  ${textOf(text, judged).replace(/\s+/g, ' ').slice(0, 90)}`,
          );
        }
      }
    }

    // --- every read of .glyph / .icon -----------------------------------------
    const tableRead =
      node.type === 'MemberExpression' &&
      node.computed &&
      node.object.type === 'Identifier' &&
      TABLES.some((entry) => entry.within === (node.object as { name: string }).name);
    if (
      tableRead ||
      (node.type === 'MemberExpression' &&
        !node.computed &&
        node.property.type === 'Identifier' &&
        (node.property.name === 'glyph' || node.property.name === 'icon'))
    ) {
      const parent = ancestors[ancestors.length - 1] as Node | undefined;
      // Being written, not read.
      if (parent && parent.type === 'AssignmentExpression' && parent.left === node) return;
      // Part of a longer read (`a.icon.length`) is still this read.
      const read = textOf(text, node);
      if (scoped(ancestors, node)) return;
      reads += 1;
      if (isFallback(node, ancestors)) return;
      if (RAW_READS.some((entry) => entry.file === file && entry.text === read)) return;
      // Carried on into another record's `glyph`/`icon` (a purchase, a stand, a
      // panel), where whoever reads *that* is held to this same rule. Never into
      // a chip's action without a thing: ActionChips shows that one as it is.
      const onward = carrier(node, ancestors);
      if (onward && (onward.key === 'glyph' || onward.key === 'icon') && !isAction(onward.object)) return;
      fouls.push(
        `  ${where(node)}: \`${read}\` shown as an emoji — picture the thing (thingIcon) and keep this as its fallback, ` +
          'or carry it into an object with a `thing`',
      );
    }
  });
}

// Every PENDING line must still be true — a fixed one is deleted, not kept as cover.
const stale = PENDING.filter((entry) => !pendingSeen.has(`${entry.file} ${norm(entry.glyph)}`));

for (const entry of NOT_MEASURED) {
  const key = entry.within ? `${entry.file} ${entry.within}` : entry.file;
  process.stderr.write(
    `check:thing-icons: NOT MEASURED — ${key}${unmeasured.has(key) ? '' : ' (nothing there now: delete this line)'}: ${entry.why}\n`,
  );
}
process.stderr.write(
  `check:thing-icons: ${PENDING.length} emoji still standing in for things, by name (PENDING):\n` +
    PENDING.map((entry) => `    ${entry.glyph}  ${entry.file} — ${entry.why}\n`).join(''),
);

if (fouls.length > 0 || stale.length > 0) {
  console.error(
    `check:thing-icons FAILED — ${fouls.length} emoji or emoji read(s) standing in for a game thing.\n` +
      'An icon of a thing in the park is a picture of that thing\'s own model (src/ui/thingIcon.ts), with the ' +
      'emoji only as its fallback. Give the chip or the icon its thing; if the glyph is genuinely not a thing, ' +
      'add it to NOT_A_THING with why.\n' +
      fouls.join('\n') +
      (stale.length > 0
        ? `\n  PENDING lines that are no longer true (delete them):\n${stale.map((entry) => `    ${entry.glyph} ${entry.file}`).join('\n')}`
        : ''),
  );
  process.exit(1);
}

console.log(
  `check:thing-icons OK — ${files.length} files; ${fallbacks} emoji are pictures' fallbacks, ${tabled} are table ` +
    `fallbacks, ${plain} are not things; ${reads} .glyph/.icon reads all picture or are listed; ` +
    `${PENDING.length} pending by name.`,
);
