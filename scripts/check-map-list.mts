/**
 * **`check:map-list` — the map's list has every attraction, and the way there
 * and back is exact.** Jim, 30 December 2026: two tabs, Map and List, the
 * attractions gliding into an A to Z list and *"back to their world positions"*.
 *
 * ```
 * pnpm run check:served-map-list
 * MUTATE=missing …   # one attraction left out of the list: must go red
 * MUTATE=astray …    # the way back ends 6 px off: must go red
 * MUTATE=jump …      # turned midway, it starts again from the far end: must go red
 * MUTATE=wrong-pick … # a row picks its neighbour: must go red
 * MUTATE=covered …   # the park fitted as if the tabs were not there: must go red
 * ```
 *
 * In a real browser, at the whole park and zoomed into a corner of it:
 *
 * - the list is the map's own features, each once, in order, named as the map names them;
 * - every picture and name begins where the map has it, or past its edge if it
 *   is off it, and comes back to the same place, the map's zoom and place unchanged;
 * - with the whole park shown, on a phone upright and on its side, a tablet and
 *   a wide screen, no lawn, picture or name is under a button, the park is as
 *   big as with no buttons to within 15%, and zoomed in its top edge
 *   can be brought out from under them;
 * - turned round midway, everything goes on from where it was;
 * - choosing each row does what a tap on its picture does;
 * - the mouse, a finger, the keys and a controller, each alone, reach the list,
 *   go down it with what is lit in sight, choose, come back and shut the map;
 * - with reduced motion nothing travels; and nothing runs once it is still or shut.
 *
 * It judges places, not looks. Not covered: how smooth it is on a phone.
 */
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env['CHECK_MAP_LIST_URL'] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const MUTATE = process.env['MUTATE'] ?? '';
const BOOT_TIMEOUT_MS = 240_000;
const WAIT_MS = 60_000;
if (!['', 'missing', 'astray', 'jump', 'wrong-pick', 'covered'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE} is not one of missing, astray, jump, wrong-pick, covered`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the page's `window.game` is untyped from here
type Any = any;

const failures: string[] = [];
const want = (ok: boolean, line: string): void => {
  if (!ok) failures.push(line);
};

const inPage = <T, A>(page: Page, run: (map: Any, arg: A) => T, arg?: A): Promise<T> =>
  page.evaluate(`(${run.toString()})(window.game.parkMap, ${JSON.stringify(arg ?? null)})`) as Promise<T>;
const until = (page: Page, what: string, test: (map: Any) => boolean): Promise<void> =>
  page.waitForFunction(`(${test.toString()})(window.game.parkMap)`, null, { timeout: WAIT_MS }).then(
    () => {},
    () => void failures.push(`never happened: ${what}`),
  );
const inTheList = (page: Page, how: string): Promise<void> => until(page, `${how}: the list, still`, (map) => map.list?.showing === 'list' && !map.list.glide);
const onTheMap = (page: Page, how: string): Promise<void> => until(page, `${how}: the map, still`, (map) => map.list?.showing === 'map' && !map.list.glide);

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args: ['--mute-audio'], draws: 'when pictured' });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (error) => failures.push(`the page threw: ${String(error)}`));
  await page.goto(`${BASE}/map?list&seed=${CANONICAL_PARK_SEED}`);
  await page.waitForFunction(() => (window as Any).game?.parkMap?.list?.rows?.length > 0, null, { timeout: BOOT_TIMEOUT_MS });
  await inTheList(page, 'opened by its link');
  await inPage(page, (map, mutate) => {
    const { host } = map.list;
    const markers = host.markers;
    if (mutate === 'missing') {
      host.markers = () => markers().slice(1);
      map.list.rows = [];
    }
    if (mutate === 'astray') host.markers = () => markers().map((each: Any) => (map.list.showing === 'list' ? each : { ...each, box: { ...each.box, left: each.box.left + 6, right: each.box.right + 6 } }));
    if (mutate === 'jump') {
      const start = map.list.start.bind(map.list);
      map.list.start = (glide: Any) => start(map.list.glide ? new glide.constructor(1 - glide.to, glide.to) : glide);
    }
    if (mutate === 'wrong-pick') {
      const pick = map.pickFeature.bind(map);
      map.pickFeature = (id: string, ...at: number[]) => pick(map.features().find((each: Any) => each.id !== id).id, ...at);
    }
  }, MUTATE);
  await inPage(page, (map) => {
    map.close();
    map.openMap();
  });
  want(await inPage(page, (map) => map.list.showing === 'map' && map.list.root.hidden), 'opened a second time, the map does not open on the map');

  /** Where every picture and word is, by its row, with the glide held `share` of the way. */
  const placesAt = (share: number): Promise<Record<string, number[]>> =>
    inPage(
      page,
      (map, at) => {
        const { list } = map;
        const wrap = map.canvasWrap.getBoundingClientRect();
        for (const each of list.moving) {
          each.pause();
          each.currentTime = Math.min(list.glide.ms - 0.001, list.glide.ms * at);
        }
        return Object.fromEntries(
          list.rows.map((row: Any) => {
            const boxes = [row.picture, ...row.lines].map((each) => each.getBoundingClientRect());
            return [row.id, boxes.flatMap((box) => [box.left - wrap.left, box.top - wrap.top, box.width])];
          }),
        );
      },
      share,
    );
  const furthest = (a: Record<string, number[]>, b: Record<string, number[]>): readonly [number, string] => {
    let most = 0;
    let who = 'nobody';
    for (const [id, places] of Object.entries(a)) {
      const others = b[id];
      if (!others || others.length !== places.length) return [Infinity, id];
      places.forEach((place, i) => {
        const apart = Math.abs(place - (others[i] ?? Infinity));
        if (apart > most) [most, who] = [apart, id];
      });
    }
    return [most, who];
  };
  const letGo = (): Promise<void> => inPage(page, (map) => map.list.moving.forEach((each: Animation) => each.play()));
  const turnOver = (): Promise<void> => inPage(page, (map) => map.list.turnOver(false));

  for (const zoomed of [false, true]) {
    const where = zoomed ? 'zoomed into a corner' : 'the whole park';
    if (zoomed) await inPage(page, (map) => map.setView({ zoom: 3, centreX: 40, centreZ: 40 }));
    const before = await inPage(page, (map) => ({
      view: JSON.stringify(map.view),
      ids: map.features().map((each: Any) => each.id) as string[],
      written: JSON.parse(map.canvas.dataset.labelNames).concat(JSON.parse(map.canvas.dataset.missingLabels)) as string[],
      markers: map.markers().map((each: Any) => ({ id: each.id, box: each.box })) as { id: string; box: { left: number; right: number; top: number; bottom: number } }[],
      size: [map.canvasCssWidth, map.canvasCssHeight] as [number, number],
    }));

    await turnOver();
    const listed = await inPage(page, (map) => map.list.rows.map((row: Any) => ({ id: row.id, name: row.button.textContent.trim().replace(/\s+/g, ' '), said: row.button.getAttribute('aria-label') }))) as { id: string; name: string; said: string }[];
    console.log(`check:map-list — ${where}: ${listed.length} in the list, ${before.ids.length} on the map, ${before.written.length} of them in sight`);
    want(before.ids.length > 10, `${where}: the map has only ${before.ids.length} attractions, so nothing was measured`);
    want([...before.ids].sort().join() === listed.map((each) => each.id).sort().join(), `${where}: not in the list: ${before.ids.filter((id) => !listed.some((each) => each.id === id)).join(', ') || 'none'}; more than once or not on the map: ${listed.length - new Set(listed.map((each) => each.id)).size}`);
    for (const name of before.written) want(listed.some((each) => each.name === name), `${where}: the map says "${name}" and the list does not`);
    for (const each of listed) want(each.name === each.said, `${where}: "${each.name}" is read out as "${each.said}"`);
    const letters = listed.map((each) => each.name.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9 ]/g, ''));
    letters.forEach((name, i) => want(i === 0 || (letters[i - 1] ?? '') <= name, `${where}: "${name}" comes after "${letters[i - 1]}"`));

    const start = await placesAt(0);
    let off = 0;
    for (const { id, box } of before.markers) {
      const [left = NaN, top = NaN, width = NaN] = start[id] ?? [];
      const [x, y] = [left + width / 2, top + width / 2];
      if (box.right > 0 && box.left < before.size[0] && box.bottom > 0 && box.top < before.size[1]) {
        const apart = Math.hypot(x - (box.left + box.right) / 2, y - (box.top + box.bottom) / 2);
        want(apart < 0.5, `${where}: ${id} sets off ${apart.toFixed(1)} px from its place on the map`);
      } else {
        off += 1;
        const past = Math.max(-x, x - before.size[0], -y, y - before.size[1]);
        want(past > 0 && past < 250, `${where}: ${id} is off the map and sets off ${past.toFixed(1)} px past its edge`);
      }
    }
    if (zoomed) want(off > 0, 'zoomed in, nothing was off the map, so nothing came from past its edge');

    // Turned round midway: the frame after is the frame before.
    const midway = await placesAt(0.45);
    await turnOver();
    const [jumped, jumper] = furthest(midway, await placesAt(0));
    console.log(`check:map-list — ${where}: turned midway, the furthest anything jumps is ${jumped.toFixed(2)} px (${jumper}); ${off} came from past the edge`);
    want(jumped < 1, `${where}: turned midway, ${jumper} jumps ${jumped.toFixed(1)} px`);
    await letGo();
    await onTheMap(page, `${where}, turned midway`);

    // There and back.
    await turnOver();
    await inTheList(page, where);
    want(await inPage(page, (map) => map.list.root.getAnimations({ subtree: true }).filter((each: Any) => !(each instanceof CSSAnimation)).length === 0), `${where}: something still runs with the list still`);
    await turnOver();
    const [astray, strayer] = furthest(start, await placesAt(1));
    console.log(`check:map-list — ${where}: there and back, the furthest from where it began is ${astray.toFixed(2)} px (${strayer})`);
    want(astray < 0.5, `${where}: there and back, ${strayer} ends ${astray.toFixed(1)} px from where it began`);
    await letGo();
    await onTheMap(page, where);
    const after = await inPage(page, (map) => JSON.stringify(map.view));
    want(after === before.view, `${where}: the map comes back as ${after}, not ${before.view}`);
  }

  // Nothing under a button, on any screen.
  if (MUTATE === 'covered') await inPage(page, (map) => void (map.tabs.getBoundingClientRect = () => new DOMRect()));
  for (const [width, height] of [[390, 844], [844, 390], [1024, 768], [1920, 1080]] as const) {
    const size = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400); // The halves settle.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const seen = await inPage(page, (map) => {
      const wrap = map.canvasWrap.getBoundingClientRect();
      const buttons = [...map.root.querySelectorAll('.parkmap-tab, .parkmap-close, .parkmap-compass')].map((each: Element) => {
        const box = each.getBoundingClientRect();
        return { name: each.textContent, left: box.left - wrap.left, right: box.right - wrap.left, top: box.top - wrap.top, bottom: box.bottom - wrap.top };
      });
      /** Lawn painted under a button, off the ground's own pixels: anything that is not the page's bare corner. */
      const { canvas, ctx } = map.ground;
      const lawnUnder = (box: Any): boolean => {
        const sharp = canvas.width / map.canvasCssWidth;
        const { data } = ctx.getImageData(Math.floor(box.left * sharp), Math.max(0, Math.floor(box.top * sharp)), Math.ceil((box.right - box.left) * sharp), Math.ceil((box.bottom - box.top) * sharp));
        return data.some((value: number, i: number) => value !== paper[i % 4]);
      };
      map.setView({ zoom: 1, centreX: 0, centreZ: 0 });
      const paper = [...ctx.getImageData(1, canvas.height - 2, 1, 1).data];
      const covered: string[] = buttons.filter(lawnUnder).map((each) => `lawn is under ${each.name}`);
      const under = (what: string, box: Any): void => {
        for (const each of buttons) if (box.left < each.right && box.right > each.left && box.top < each.bottom && box.bottom > each.top) covered.push(`${what} is under ${each.name}`);
        if (box.left < 0 || box.top < 0 || box.right > map.canvasCssWidth || box.bottom > map.canvasCssHeight) covered.push(`${what} is over the edge`);
      };
      for (const each of map.markers()) under(each.id, each.box);
      for (const box of map.labelBoxes) under('a name', box);
      const whole = map.scale;
      const names = `${map.labelBoxes.length} of ${map.features().length} names`;
      // The far edge of the park, brought down.
      map.setView({ zoom: 2, centreX: 0, centreZ: 0 });
      const [centreX, centreZ] = map.canvasToPlane(map.canvasCssWidth / 2, -9999);
      map.setView({ zoom: 2, centreX, centreZ });
      const stuck = lawnUnder({ left: 0, right: map.canvasCssWidth, top: 0, bottom: Math.max(...buttons.map((each) => each.bottom)) });
      // As it would be with no buttons at all.
      const kept = [map.closeButton, map.compass, map.tabs].map((each: Any) => [each, Object.getOwnPropertyDescriptor(each, 'getBoundingClientRect')]);
      for (const [each] of kept) each.getBoundingClientRect = () => new DOMRect();
      map.setView({ zoom: 1, centreX: 0, centreZ: 0 });
      const bare = map.scale;
      for (const [each, was] of kept) {
        delete each.getBoundingClientRect;
        if (was) Object.defineProperty(each, 'getBoundingClientRect', was);
      }
      map.setView({ zoom: 1, centreX: 0, centreZ: 0 });
      return { covered, buttons: buttons.length, share: whole / bare, names, stuck };
    });
    console.log(`check:map-list — ${size}: the park at ${(seen.share * 100).toFixed(1)}% of the size it has with no buttons, ${seen.names}, ${seen.covered.length} things under a button or over the edge`);
    want(seen.buttons === 4, `${size}: ${seen.buttons} buttons on the map, not 4, so not all were looked under`);
    for (const each of seen.covered) want(false, `${size}: ${each}`);
    want(seen.share > 0.85, `${size}: the buttons cost the park ${((1 - seen.share) * 100).toFixed(1)}% of its size`);
    want(!seen.stuck, `${size}: zoomed in, the park's top edge cannot be brought out from under the buttons`);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);

  // Every row does what the map does.
  const picks = await inPage(page, (map) => {
    const { deps } = map;
    const said: string[] = [];
    const kept = { ...deps };
    const refuse = map.showRefusal;
    const at = (...numbers: number[]): string => numbers.map((each) => each.toFixed(1)).join(',');
    deps.walkTo = (...to: number[]) => void said.push(`walk to ${at(...to)}`);
    deps.walkNear = (...to: number[]) => void said.push(`walk near ${at(...to)}`);
    deps.attractionAt = (x: number, y: number, z: number) => (kept.attractionAt(x, y, z) ? () => void said.push(`use ${(window as Any).game.selection ? at(x, z) : ''}`) : null);
    map.showRefusal = (_x: number, _y: number, words: string) => void said.push(`refused: ${words}`);
    const answers = map.features().map((feature: Any) => {
      map.setView({ zoom: 12, centreX: feature.x, centreZ: feature.z });
      const picture = map.pictures.find((each: Any) => each.id === feature.id);
      const [cx, cy] = map.planeToCanvas(feature.x, feature.z);
      // The middle of its picture, or the nearest paint to it: the Water Fight is pools with grass between.
      let [px, py] = [cx, cy];
      for (let i = 0; i < 400 && !picture?.silhouette.contains(px, py); i += 1) [px, py] = [cx + Math.cos(i) * i * 0.2, cy + Math.sin(i) * i * 0.2];
      said.length = 0;
      map.pickAt(px, py, 0, 0);
      const tapped = said.join();
      said.length = 0;
      map.list.host.pick(feature.id, 0, 0);
      return { id: feature.id, tapped, chosen: said.join(), alone: !map.pictures.some((each: Any) => each.id !== feature.id && each.silhouette.contains(px, py, 2)) };
    });
    Object.assign(deps, kept);
    map.showRefusal = refuse;
    return answers;
  }) as { id: string; tapped: string; chosen: string; alone: boolean }[];
  // To a hair: a tap goes through a pixel and back.
  const near = (a: string, b: string): boolean => {
    const numbers = (text: string): number[] => (text.match(/-?\d+\.\d/g) ?? []).map(Number);
    const [m, n] = [numbers(a), numbers(b)];
    return a.replace(/-?\d+\.\d/g, '') === b.replace(/-?\d+\.\d/g, '') && m.every((each, i) => Math.abs(each - (n[i] ?? Infinity)) < 0.25);
  };
  let compared = 0;
  for (const { id, tapped, chosen, alone } of picks) {
    want(chosen !== '', `${id}: its row does nothing`);
    if (!alone) continue; // Another picture is over it: a tap there is that one's.
    compared += 1;
    want(near(tapped, chosen), `${id}: a tap on the map is "${tapped}", its row is "${chosen}"`);
  }
  const refused = picks.filter((each) => each.chosen.startsWith('refused'));
  console.log(`check:map-list — ${compared} of ${picks.length} rows held to a tap on the map; refused by both: ${refused.map((each) => each.id).join(', ') || 'none'}`);
  want(compared > picks.length / 2, `only ${compared} rows could be held to a tap`);

  // --- each device alone ---------------------------------------------------
  await inPage(page, (map) => {
    const w = window as Any;
    w.chosen = [];
    map.pickFeature = (id: string) => w.chosen.push(id);
    w.pad = { index: 0, id: 'check', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  });
  const middleOf = (selector: string): Promise<{ x: number; y: number }> =>
    page.evaluate((what) => {
      const box = document.querySelector(what)!.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }, selector);
  const padButton = async (index: number): Promise<void> => {
    for (const down of [true, false]) {
      await page.evaluate(([at, on]) => {
        (window as Any).pad.buttons[at as number] = { pressed: on, touched: on, value: on ? 1 : 0 };
        const frames = (window as Any).game.frameContext;
        (window as Any).frameWas = frames.frame;
      }, [index, down] as const);
      await page.waitForFunction(() => (window as Any).game.frameContext.frame > (window as Any).frameWas + 1, null, { timeout: WAIT_MS });
    }
  };
  const key = async (code: string): Promise<void> => {
    await page.evaluate(() => ((window as Any).frameWas = (window as Any).game.frameContext.frame));
    await page.keyboard.down(code);
    await page.waitForFunction(() => (window as Any).game.frameContext.frame > (window as Any).frameWas + 1, null, { timeout: WAIT_MS });
    await page.keyboard.up(code);
    await page.evaluate(() => ((window as Any).frameWas = (window as Any).game.frameContext.frame));
    await page.waitForFunction(() => (window as Any).game.frameContext.frame > (window as Any).frameWas + 1, null, { timeout: WAIT_MS });
  };
  const chosen = (): Promise<string[]> => page.evaluate(() => (window as Any).chosen.splice(0));
  const lit = (): Promise<{ id: string | null; inSight: boolean }> =>
    inPage(page, (map) => {
      const at = map.list.lit as HTMLElement | null;
      const box = at?.getBoundingClientRect();
      const wrap = map.canvasWrap.getBoundingClientRect();
      return { id: at?.dataset['id'] ?? at?.textContent ?? null, inSight: !!box && box.top >= map.list.head.getBoundingClientRect().bottom - 0.5 && box.bottom <= wrap.bottom + 0.5 };
    });
  const reopen = async (): Promise<void> => {
    await inPage(page, (map) => {
      map.close();
      map.openMap();
    });
  };

  const byButtons = async (how: string, press: { turn(): Promise<void>; down(): Promise<void>; up(): Promise<void>; across(): Promise<void>; use(): Promise<void>; back(): Promise<void> }): Promise<void> => {
    await reopen();
    await press.turn();
    await inTheList(page, how);
    const ids = (await inPage(page, (map) => map.list.rows.map((row: Any) => row.id))) as string[];
    want((await lit()).id === ids[0], `${how}: in the list, ${(await lit()).id} is lit, not the first row`);
    for (let i = 1; i < ids.length; i += 1) {
      await press.down();
      const at = await lit();
      if (at.id === ids[i] && at.inSight) continue;
      failures.push(`${how}: down ${i}, ${at.id} is lit${at.inSight ? '' : ', out of sight'}, not ${ids[i]}`);
      break;
    }
    await press.use();
    const picked = await chosen();
    want(picked.join() === ids.at(-1), `${how}: chose ${picked.join() || 'nothing'}, not ${ids.at(-1)}`);
    await inPage(page, (map) => map.list.light(map.list.rows[0].button));
    await press.up();
    want((await lit()).id?.startsWith('List') === true, `${how}: up from the first row is ${(await lit()).id}, not the List tab`);
    await press.across();
    await onTheMap(page, `${how}, from the tabs`);
    await press.back();
    want(await inPage(page, (map) => !map.isOpen), `${how}: the map did not shut`);
  };
  await byButtons('the keys', { turn: () => key('KeyF'), down: () => key('ArrowDown'), up: () => key('ArrowUp'), across: () => key('ArrowLeft'), use: () => key('Enter'), back: () => key('Escape') });
  await page.evaluate(() => {
    navigator.getGamepads = () => [(window as Any).pad as Gamepad];
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: (window as Any).pad }));
  });
  await byButtons('a controller', { turn: () => padButton(2), down: () => padButton(13), up: () => padButton(12), across: () => padButton(14), use: () => padButton(0), back: () => padButton(1) });

  for (const [how, tap] of [['the mouse', (x: number, y: number) => page.mouse.click(x, y)], ['a finger', (x: number, y: number) => page.touchscreen.tap(x, y)]] as const) {
    await reopen();
    await page.waitForTimeout(400); // The map slides in.
    const press = async (selector: string): Promise<void> => {
      const { x, y } = await middleOf(selector);
      await tap(x, y);
    };
    await press('.parkmap-tab:last-child');
    await inTheList(page, how);
    await press('.parkmap-row:nth-child(3)');
    const third = await inPage(page, (map) => map.list.rows[2].id);
    // A finger's click comes a moment after it lifts.
    await page.waitForFunction(() => (window as Any).chosen.length > 0, null, { timeout: WAIT_MS }).catch(() => {});
    const picked = await chosen();
    want(picked.join() === third, `${how}: chose ${picked.join() || 'nothing'}, not ${third}`);
    want((await lit()).id === null, `${how}: leaves ${(await lit()).id} lit`);
    if (how === 'the mouse') {
      await page.mouse.wheel(0, 400);
      await until(page, 'the mouse: the wheel moves the list', (map) => map.list.scroller.scrollTop > 100);
    }
    await press('.parkmap-tab:first-child');
    await onTheMap(page, how);
    await press('.parkmap-close');
    await until(page, `${how}: the map shut`, (map) => !map.isOpen);
  }
  want(await inPage(page, (map) => map.root.getAnimations({ subtree: true }).filter((each: Any) => each.playState === 'running' && !(each instanceof CSSTransition) && !(each instanceof CSSAnimation)).length === 0), 'something runs with the map shut');

  // --- reduced motion --------------------------------------------------------
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reopen();
  await turnOver();
  const travels = await inPage(page, (map) => map.list.moving.filter((each: Any) => each.effect.getKeyframes().some((frame: Any) => 'transform' in frame)).length);
  want(travels === 0, `with reduced motion ${travels} things travel`);
  await inTheList(page, 'reduced motion');
  await turnOver();
  await onTheMap(page, 'reduced motion');
  await page.close();
} finally {
  await browser.close().catch(() => {});
}

if (failures.length > 0) {
  for (const failure of failures.slice(0, 40)) console.error(`  ✗ ${failure}`);
  console.error(`check:map-list FAILED — ${failures.length} problem(s)`);
  process.exit(1);
}
console.log('check:map-list OK — complete, in order, there and back to the pixel, and each device alone can use it');
