/**
 * **`check:input-layer`: nothing takes a press except through the layer**
 * (#1067). *"Design an abstraction layer so that all interactions go via this
 * layer and nothing is left out in future."*
 *
 * Reads the syntax tree of everything under `src/` outside `core/input/` and
 * fails on:
 *
 * 1. a key, pointer, mouse, touch, wheel or gamepad listener on the **window or
 *    document**, a read of `getGamepads`, or a pointer lock. Those are the ones
 *    that serve one device and forget the rest;
 * 2. a file that listens on something of its own, or makes a button, and is not
 *    in `lib/inputCases.mts`'s {@link FILES}, with the case that proves it for
 *    every device or the reason there is none;
 * 3. a screen (`screens.add`) that no case opens;
 * 4. a line of that list that no longer describes anything.
 *
 * What it cannot see: a listener whose event name is worked out at run time is
 * reported as one it cannot read, and is a failure too.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { CASES, FILES, SCREENS_WITHOUT_A_CASE, WINDOW_LISTENERS } from './lib/inputCases.mts';
import { forEachNode, lineIndex, parseTypeScript, stringLikeValue, textOf, unchain, type Node } from './ts-ast.mts';

const INPUT = /^(key|pointer|mouse|touch|gamepad|device|drag)|^(click|dblclick|contextmenu|wheel|auxclick|submit)$/;
const NOT_INPUT = new Set(['pointerlockchange', 'pointerlockerror']);
const LAYER = ['src', 'core', 'input'].join(sep) + sep;

const files: string[] = [];
const walk = (dir: string): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.ts$/.test(name) && !name.endsWith('.d.ts')) files.push(path);
  }
};
walk('src');

const fouls: string[] = [];
const takesInput = new Set<string>();
const listensToWindow = new Set<string>();
const screensAdded = new Set<string>();

/** Every string an expression could be: a literal, or either side of a `?:`. */
const strings = (node: Node): string[] => {
  if (node.type === 'ConditionalExpression') return [...strings(node.consequent), ...strings(node.alternate)];
  const value = stringLikeValue(node);
  return value === undefined ? [] : [value];
};

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const inLayer = file.startsWith(LAYER);
  const lineOf = lineIndex(text);
  forEachNode(parseTypeScript(file, text), (node) => {
    const where = `${file}:${lineOf(node.start) + 1}`;
    if (node.type === 'CallExpression') {
      const callee = unchain(node.callee as Node);
      if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return;
      const method = callee.property.name;
      const on = textOf(text, callee.object);
      const first = node.arguments[0] as Node | undefined;
      if (method === 'add' && on === 'screens' && first?.type === 'ObjectExpression') {
        for (const property of first.properties) {
          if (property.type === 'Property' && property.key.type === 'Identifier' && property.key.name === 'name') for (const name of strings(property.value as Node)) screensAdded.add(name);
        }
      }
      if (inLayer) return;
      if (method === 'requestPointerLock') fouls.push(`${where}: takes the pointer itself; \`core/input/mouseLook.ts\` does`);
      if (method === 'createElement' && first && ['button', 'input'].includes(stringLikeValue(first) ?? '')) takesInput.add(file);
      if (method !== 'addEventListener' || !first) return;
      const types = strings(first);
      const onWindow = /^(window|document|globalThis)$/.test(on);
      if (types.length === 0) {
        if (onWindow) listensToWindow.add(file);
        else takesInput.add(file);
        return;
      }
      if (!types.some((type) => INPUT.test(type) && !NOT_INPUT.has(type))) return;
      if (onWindow) listensToWindow.add(file);
      else takesInput.add(file);
    } else if (!inLayer && node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
      if (node.property.name === 'getGamepads') fouls.push(`${where}: reads the controller itself; ask \`InputSystem\``);
      if (/^on(key|pointer|mouse|touch|click|wheel|submit)/.test(node.property.name) && /^\s*=[^=]/.test(text.slice(node.end))) takesInput.add(file);
    } else if (!inLayer && (node.type === 'Literal' || node.type === 'TemplateLiteral') && /<(button|input)\b/.test(textOf(text, node))) takesInput.add(file);
  });
}

const cases = new Set(CASES.map((it) => it.name));
for (const file of listensToWindow) if (!(file in WINDOW_LISTENERS)) fouls.push(`${file}: listens to the whole window itself. Use \`core/input/\` (heldKeys, heldPointer, heldStick, InputSystem)`);
for (const file of Object.keys(WINDOW_LISTENERS)) if (!listensToWindow.has(file)) fouls.push(`WINDOW_LISTENERS: ${file} no longer listens to the window; take its line out`);
for (const file of takesInput) if (!(file in FILES)) fouls.push(`${file}: takes a press or makes a button, and has no line in scripts/lib/inputCases.mts. Say which case proves it for every device`);
for (const [file, by] of Object.entries(FILES)) {
  if (!takesInput.has(file)) fouls.push(`FILES: ${file} takes no input any more; take its line out`);
  if (typeof by !== 'string') for (const name of by) if (!cases.has(name)) fouls.push(`FILES: ${file} is proved by '${name}', which is no case`);
}
const opened = new Set(CASES.flatMap((it) => (it.screen ? [it.screen] : [])));
for (const name of screensAdded) if (!opened.has(name) && !(name in SCREENS_WITHOUT_A_CASE)) fouls.push(`screen '${name}': no case opens it`);
for (const name of [...opened, ...Object.keys(SCREENS_WITHOUT_A_CASE)]) if (!screensAdded.has(name)) fouls.push(`screen '${name}' is listed, and nothing adds it`);

if (takesInput.size === 0 || screensAdded.size === 0) fouls.push(`read ${files.length} files and found ${takesInput.size} that take input and ${screensAdded.size} screens: it is not reading what it thinks`);
if (fouls.length > 0) {
  console.error(`check:input-layer FAILED: ${fouls.length}`);
  for (const foul of fouls) console.error(`  - ${foul}`);
  process.exit(1);
}
const excused = Object.values(FILES).filter((by) => typeof by === 'string').length;
console.log(`check:input-layer OK: ${files.length} files, ${takesInput.size} take input (${excused} excused with a reason), ${screensAdded.size} screens, ${listensToWindow.size} window listeners allowed.`);
console.log(`NOT PROVED FOR EVERY DEVICE: ${[...Object.keys(SCREENS_WITHOUT_A_CASE), ...Object.entries(FILES).flatMap(([file, by]) => (typeof by === 'string' ? [file] : []))].join(', ')}`);
