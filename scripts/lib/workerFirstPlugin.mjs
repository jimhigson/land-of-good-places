/**
 * **The built page asks for nothing of the game until the worker has the page**
 * (`src/boot/startPage.ts`, whose lines this writes into it). Everything the
 * page would fetch goes into a template; `startPage` puts it back.
 *
 * What she sees meanwhile, the splash, needs its styles in the page: they are
 * copied out of `src/style.css`, between its `in the page` marks, so there is
 * one place to write them.
 *
 * And the page travels without its comments: the worker carries a copy of it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WITHOUT_COMMENTS = /<!--[^]*?-->|\/\*[^]*?\*\/|^[ \t]*\/\/.*$/gm;

/**
 * @param {string} start `startPage`, called, as text
 * @returns {import('vite').Plugin}
 */
export function workerFirstPlugin(start) {
  let root = '';
  return {
    name: 'land-of-good-places-worker-first',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const sheet = readFileSync(join(root, 'src/style.css'), 'utf8');
        const styles = [...sheet.matchAll(/\/\* in the page \*\/([^]*?)\/\* in the page: end \*\//g)].map((part) => part[1]).join('');
        if (!styles.includes('.boot-card')) throw new Error("worker-first: style.css no longer marks the splash's styles as `in the page`");
        /** @type {string[]} */
        const game = [];
        const page = html.replace(/[ \t]*(?:<link\b[^>]*\bhref="\/[^>]*>|<script\b[^>]*\bsrc="[^>]*><\/script>)\n?/g, (tag) => {
          game.push(tag.trim());
          return '';
        });
        const entry = game.filter((tag) => tag.startsWith('<script'));
        if (entry.length !== 1 || !game.some((tag) => tag.includes('rel="stylesheet"'))) throw new Error(`worker-first: expected one script and a style sheet in the page, found ${game.join('\n')}`);
        const src = /src="([^"]+)"/.exec(entry[0] ?? '')?.[1];
        game.unshift(`<link rel="preload" as="script" crossorigin href="${src}">`);
        return page
          .replace('</head>', () => `<style>${styles}</style>\n</head>`)
          .replace('</body>', () => `<template id="game">\n${game.join('\n')}\n</template>\n<script>${start}</script>\n</body>`)
          .replace(WITHOUT_COMMENTS, '')
          .replace(/\n\s+/g, '\n');
      },
    },
  };
}
