/**
 * **A shader without its comments and its indentation**, for the build (`vite.config.ts`): every template marked `glsl`
 * in `code`, and the templates inside its `${}`, which are pieces of the same shader. A line stays a line, as `#include`
 * needs. A line with no `${}` in it loses the spaces round its signs too; one that has keeps them, as code of ours looks
 * for words in some of those.
 */
export function smallShaders(code: string, spaces: 'kept' | 'dropped' = 'dropped'): string {
  let out = '';
  let at = 0;
  for (const mark = /\/\* glsl \*\/\s*`/g; ; ) {
    mark.lastIndex = at;
    const found = mark.exec(code);
    if (!found) return out + code.slice(at);
    out += code.slice(at, mark.lastIndex);
    const [shader, end] = template(code, mark.lastIndex, spaces);
    out += `${shader}\``;
    at = end;
  }
}

/** The template whose text starts at `from`, made small, and where it ends, past its closing backtick. */
function template(code: string, from: number, spaces: 'kept' | 'dropped'): [string, number] {
  const texts: string[] = [];
  const holes: string[] = [];
  let at = from;
  let start = from;
  for (;;) {
    if (code[at] === '\\') at += 2;
    else if (code[at] === '`') break;
    else if (code[at] === '$' && code[at + 1] === '{') {
      texts.push(code.slice(start, at));
      const [hole, end] = expression(code, at + 2, spaces);
      holes.push(hole);
      at = start = end;
    } else if (at >= code.length) throw new Error('smallShaders: a template that never ends');
    else at += 1;
  }
  texts.push(code.slice(start, at));
  // A character no source has stands for each hole, so that a comment or a line can run across one.
  let hole = 0;
  const kept: number[] = [];
  const whole = texts.join('\0').replace(/\/\*[^]*?\*\/|[ \t]*\/\/[^\n]*|\0/g, (piece) => {
    const inside = piece.split('\0').length - 1;
    if (piece === '\0') kept.push(hole);
    hole += inside;
    return piece === '\0' ? piece : piece.startsWith('/*') ? ' ' : '';
  });
  const small = whole
    .replace(/[ \t]+(?=\n)/g, '')
    .replace(/\n\s+/g, '\n')
    .split('\n')
    // A `#` line keeps its spaces, and so do plus and minus: `a - -b` is not `a--b`.
    .map((line) => (spaces === 'kept' || line.startsWith('#') || line.includes('\0') ? line : line.replace(/ *([=,;{}()*?:<>&|]) */g, '$1')))
    .join('\n');
  let next = 0;
  return [small.replace(/\0/g, () => `\${${holes[kept[next++]!]!}}`), at + 1];
}

/** What is in a `${}` that starts at `from`, its own templates made small, and where it ends, past its closing brace. */
function expression(code: string, from: number, spaces: 'kept' | 'dropped'): [string, number] {
  let out = '';
  let at = from;
  let deep = 0;
  for (;;) {
    const c = code[at];
    if (c === undefined) throw new Error('smallShaders: a ${ that never ends');
    if (c === '`') {
      const [inner, end] = template(code, at + 1, spaces);
      out += `\`${inner}\``;
      at = end;
      continue;
    }
    if (c === "'" || c === '"') {
      let end = at + 1;
      while (code[end] !== c) {
        if (end >= code.length || code[end] === '\n') throw new Error('smallShaders: words that never end in a ${}');
        end += code[end] === '\\' ? 2 : 1;
      }
      out += code.slice(at, end + 1);
      at = end + 1;
      continue;
    }
    if (c === '}' && deep === 0) return [out, at + 1];
    if (c === '{') deep += 1;
    if (c === '}') deep -= 1;
    out += c;
    at += 1;
  }
}

/** The same for three's own shaders, which its build has as quoted strings. Only the tabs: our code looks for words in them, spaces and all. */
export function smallThree(code: string): string {
  return smallShaders(code, 'kept').replace(/^(?:var|const) [\w$]+ = "(?:[^"\\\n]|\\.)*"/gm, (string) => string.replace(/\\n(?:\\t|\\n)+/g, '\\n'));
}
