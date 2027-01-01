import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { forEachNode, lineIndex, parseTypeScript, textOf } from '../../scripts/ts-ast.mts';
import type { Node, Spanned } from '../../scripts/ts-ast.mts';

/**
 * **Whatever is handed to a character as her store has to be able to be one.**
 *
 * `Player`, the `Parade`, what she wears and carries and the `SaveSystem` each
 * take a store (or a profile) as a constructor argument, player one's when none
 * is given. `tsc` holds `src/` and `test/` to that. It does not read `scripts/`,
 * and that is where it went wrong: `scripts/physics/crowd-frame.mts` had always
 * built her as `new Player(physics, camera, spawn, true)`. Three parameters
 * ignored the fourth for as long as there were three. The day her store became
 * the fourth, `true` was her store, and the script died at `store.get()`.
 *
 * So this reads every construction of those classes as written, in `scripts/`,
 * `src/`, `test/` and `procgen/`, and refuses two things:
 *
 * - **more arguments than the constructor takes.** Harmless today, and the
 *   very thing that bites when a parameter is added after it, as above;
 * - **something in the store's place that is spelled as not a store**: `true`,
 *   a number, a string, `null`, an array, a function.
 *
 * Which classes, and which argument, is read from each class's own constructor
 * in `src/` (a parameter typed `CharacterStore` or `PlayerProfile`), so a class
 * given a store tomorrow is held to this the day it is.
 *
 * What it cannot see, so nobody takes it for more: a store reached through a
 * variable of the wrong kind (`tsc`'s job where `tsc` reads), a construction
 * through a spread (counted and said below), or a class under another name.
 */

/** The types a constructor parameter has when it is the character it is for. */
const STORE_TYPES: readonly string[] = ['CharacterStore', 'PlayerProfile'];

/** The classes that take one as this was written. Found by reading; these are the least that must be found. */
const KNOWN_TAKERS: readonly string[] = [
  'CarriedItem',
  'HeldBalloons',
  'Parade',
  'Player',
  'SaveSystem',
  'WornFlower',
  'WornHat',
  'WornJetpack',
  'WornKeychain',
];

const ROOT = new URL('../../', import.meta.url);
const SOURCE = /\.(ts|mts|mjs|js)$/;
const DECLARATIONS = /\.d\.[cm]?ts$/;
const TREES: readonly string[] = ['scripts', 'src', 'test', 'procgen'];

/** A class that takes a store or a profile: how many arguments it takes, and which of them are that. */
interface Taker {
  readonly file: string;
  readonly arity: number;
  /** A rest parameter takes any number, so "too many" cannot be said of it. */
  readonly open: boolean;
  readonly places: readonly number[];
}

interface Construction {
  readonly file: string;
  readonly line: number;
  readonly name: string;
  /** Where its `new` starts, for the second count. */
  readonly at: number;
  readonly fault: string | null;
  readonly handsOne: boolean;
  readonly spread: boolean;
}

/** The fields this reads off a node, none of which every node has. */
interface Loose extends Spanned {
  readonly name?: string;
  readonly kind?: string;
  readonly operator?: string;
  readonly id?: Loose | null;
  readonly body?: Loose | readonly Loose[];
  readonly value?: Loose;
  readonly params?: readonly Loose[];
  readonly left?: Loose;
  readonly typeAnnotation?: Loose | null;
  readonly callee?: Loose;
  readonly property?: Loose;
  readonly arguments?: readonly Loose[];
  readonly expression?: Loose;
}
const loose = (node: Spanned): Loose => node as Loose;

/** `store: CharacterStore = gameStore` and `store: CharacterStore` alike: the type it is written with. */
function writtenType(text: string, param: Loose): string {
  const named = param.type === 'AssignmentPattern' && param.left ? param.left : param;
  const annotation = named.typeAnnotation;
  return annotation ? textOf(text, annotation).replace(/^:\s*/, '') : '';
}

/** Every class in `text` whose constructor takes a store or a profile. */
function takersIn(file: string, text: string, into: Map<string, Taker>): void {
  forEachNode(parseTypeScript(file, text), (node) => {
    const cls = loose(node);
    if (cls.type !== 'ClassDeclaration' || !cls.id?.name || !cls.body || Array.isArray(cls.body)) return;
    const members = (cls.body as Loose).body;
    if (!Array.isArray(members)) return;
    for (const member of members as readonly Loose[]) {
      if (member.type !== 'MethodDefinition' || member.kind !== 'constructor') continue;
      const params = member.value?.params ?? [];
      const places: number[] = [];
      params.forEach((param, i) => {
        if (STORE_TYPES.includes(writtenType(text, param))) places.push(i);
      });
      if (places.length === 0) continue;
      if (into.has(cls.id.name)) throw new Error(`two classes named ${cls.id.name} take a store: ${into.get(cls.id.name)!.file} and ${file}`);
      into.set(cls.id.name, { file, arity: params.length, open: params.some((p) => p.type === 'RestElement'), places });
    }
  });
}

/** `(x as never)!` is `x` for this: what is written underneath decides. */
function underneath(node: Loose): Loose {
  let at = node;
  while (
    (at.type === 'TSAsExpression' || at.type === 'TSSatisfiesExpression' || at.type === 'TSNonNullExpression' || at.type === 'ParenthesizedExpression') &&
    at.expression
  ) {
    at = at.expression;
  }
  return at;
}

/** Why what is written here cannot be a store, or null when it could be one. */
function notAStore(text: string, arg: Loose): string | null {
  const core = underneath(arg);
  switch (core.type) {
    case 'Literal':
    case 'TemplateLiteral':
      return `\`${textOf(text, arg)}\` is not a store`;
    case 'ArrayExpression':
      return 'an array is not a store';
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return 'a function is not a store';
    case 'UnaryExpression':
      // `void 0` is no argument at all, and she gets player one's.
      return core.operator === 'void' ? null : `\`${textOf(text, arg)}\` is not a store`;
    default:
      return null;
  }
}

/** Every construction of a taker in `text`, judged. */
function constructionsIn(file: string, text: string, takers: ReadonlyMap<string, Taker>): Construction[] {
  const found: Construction[] = [];
  const lineOf = lineIndex(text);
  forEachNode(parseTypeScript(file, text), (node: Node) => {
    const made = loose(node);
    if (made.type !== 'NewExpression' || !made.callee) return;
    const callee = underneath(made.callee);
    const name = callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' ? callee.property?.name : undefined;
    const taker = name === undefined ? undefined : takers.get(name);
    if (name === undefined || taker === undefined) return;

    const args = made.arguments ?? [];
    const lastPlace = Math.max(...taker.places);
    // Past a spread nobody can say which argument is which.
    const spreadAt = args.findIndex((arg) => arg.type === 'SpreadElement');
    const spread = spreadAt !== -1 && spreadAt <= lastPlace;
    let fault: string | null = null;
    let handsOne = false;
    if (spreadAt === -1 && !taker.open && args.length > taker.arity) {
      fault = `${args.length} arguments, and ${name}'s constructor takes ${taker.arity}`;
    }
    if (!spread) {
      for (const place of taker.places) {
        const arg = args[place];
        if (arg === undefined) continue;
        handsOne = true;
        const why = notAStore(text, arg);
        if (why !== null) fault ??= `argument ${place + 1} is her store, and ${why}`;
      }
    }
    found.push({ file, line: lineOf(made.start) + 1, name, at: made.start, fault, handsOne, spread });
  });
  return found;
}

/**
 * The same constructions counted the dumb way: the word `new`, then the name.
 * It also finds the ones written in a comment, which is the only difference
 * there may be, so those are set aside by looking at the line they are on.
 */
function dumbCount(text: string, names: readonly string[]): number[] {
  const pattern = new RegExp(`\\bnew\\s+(?:[\\w$]+\\.)*(?:${names.join('|')})\\b(?![\\w$])`, 'g');
  const at: number[] = [];
  for (const hit of text.matchAll(pattern)) {
    const lineStart = text.lastIndexOf('\n', hit.index) + 1;
    const before = text.slice(lineStart, hit.index);
    const inComment = /^\s*(\/\/|\/?\*)/.test(before) || before.includes('//') || before.includes('/*');
    const inWords = /['"`]/.test(before) && (before.match(/['"`]/g)!.length % 2 === 1);
    if (!inComment && !inWords) at.push(hit.index);
  }
  return at;
}

const read = (file: string): string => readFileSync(new URL(file, ROOT), 'utf8');
const filesOf = (tree: string): string[] =>
  globSync(`${tree}/**/*`)
    .map((file) => file.split('\\').join('/'))
    .filter((file) => SOURCE.test(file) && !DECLARATIONS.test(file))
    .sort();

describe('the judge itself', () => {
  const takers = new Map<string, Taker>();
  takersIn(
    'pretend.ts',
    `class Her { constructor(physics: Physics, camera: IsoCamera, spawn: Vector3, store: CharacterStore = gameStore) {} }
     class Other { constructor(a: number, b: number) {} }`,
    takers,
  );
  const faults = (source: string): (string | null)[] => constructionsIn('pretend.mts', source, takers).map((c) => c.fault);

  it('finds the class that takes a store, its argument count, and which argument', () => {
    expect([...takers.keys()]).toEqual(['Her']);
    expect(takers.get('Her')).toMatchObject({ arity: 4, places: [3], open: false });
  });

  it('refuses the construction that broke crowd-frame', () => {
    expect(faults('const her = new Her(world.physics, camera, new Vector3(0, 0, 0), true);')).toEqual([
      'argument 4 is her store, and `true` is not a store',
    ]);
  });

  it('refuses one argument too many, and what is plainly not a store under a cast', () => {
    expect(faults('new Her(a, b, c, store, true)')).toEqual(["5 arguments, and Her's constructor takes 4"]);
    expect(faults('new Her(a, b, c, (0 as never))')).toEqual(['argument 4 is her store, and `(0 as never)` is not a store']);
    expect(faults('new kit.Her(a, b, c, null)')).toEqual(['argument 4 is her store, and `null` is not a store']);
  });

  it('lets through none, her own, and player one said outright', () => {
    expect(faults('new Her(a, b, c); new Her(a, b, c, two); new Her(a, b, c, profile.store); new Her(a, b, c, undefined);')).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(faults('new Other(1, 2, 3)')).toEqual([]);
  });
});

describe('every construction of a character, her things and her saving', () => {
  const texts = new Map<string, string>();
  for (const tree of TREES) for (const file of filesOf(tree)) texts.set(file, read(file));

  const takers = new Map<string, Taker>();
  for (const [file, text] of texts) if (file.startsWith('src/')) takersIn(file, text, takers);

  const made: Construction[] = [];
  for (const [file, text] of texts) made.push(...constructionsIn(file, text, takers));

  it('reads the classes that take a store from their own constructors', () => {
    expect([...takers.keys()].sort()).toEqual(expect.arrayContaining([...KNOWN_TAKERS]));
  });

  it('counts the same constructions the dumb way', () => {
    const names = [...takers.keys()];
    const differences: string[] = [];
    for (const [file, text] of texts) {
      const parsed = made.filter((c) => c.file === file).map((c) => c.at).sort((a, b) => a - b);
      const dumb = dumbCount(text, names);
      if (parsed.join() !== dumb.join()) differences.push(`${file}: read ${parsed.length} at [${parsed.join()}], the plain search ${dumb.length} at [${dumb.join()}]`);
    }
    expect(differences).toEqual([]);
  });

  it('hands her nothing that cannot be a store, and no argument too many', () => {
    const inTree = (tree: string): number => made.filter((c) => c.file.startsWith(`${tree}/`)).length;
    // On a run that passes too, or nobody can tell how much it looked at.
    process.stderr.write(
      `[store argument] ${takers.size} classes take a store or a profile (${[...takers.keys()].sort().join(', ')}); ` +
        `${made.length} constructions read in ${texts.size} files (${TREES.map((tree) => `${tree} ${inTree(tree)}`).join(', ')}); ` +
        `${made.filter((c) => c.handsOne).length} hand one over; ${made.filter((c) => c.spread).length} through a spread, not judged\n`,
    );
    expect(texts.size).toBeGreaterThan(1500);
    expect(inTree('scripts')).toBeGreaterThan(0);
    expect(made.filter((c) => c.fault !== null).map((c) => `${c.file}:${c.line}: new ${c.name}: ${c.fault}`)).toEqual([]);
  });
});
