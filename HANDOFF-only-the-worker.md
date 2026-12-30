# Handoff: the game is downloaded only by the service worker (#1342)

- `src/worker/sw.ts` downloads, checks, retries, hands over and stores. `src/boot/startPage.ts` is the page's first lines: worker first, then the game. `scripts/lib/workerFirstPlugin.mjs` moves everything the built page asks for into `<template id="game">` and copies the splash's styles out of `style.css`.
- The page is inside `sw.js`, so page and files are always of one build.
- The store keeps Workbox's name and keys: nobody downloads the game again.
- No timeout falls back to the host. Only a browser with no `navigator.serviceWorker` asks the host itself, or one that refuses workers by its settings: `getRegistration()` rejects then, and only then. What `register()` rejects with says nothing: a wrong answer for `sw.js` is a `SecurityError` too, and Chromium's refusal is a `NotSupportedError`. Playwright's `serviceWorkers: 'block'` is not that: it leaves `register()` there. Delete the property instead.
- Safari remembers a file that failed and fails it again on every opening: `askAnew` in `index.html` puts it out.
- #1345 (fewer files before the park opens) held the worker back until the start was here; here nothing has to wait, so that is gone (`startIsHere.ts`) and `laterParts.ts` stays.
- The size tool (#1337) measures it with `service-workers: absent`.
