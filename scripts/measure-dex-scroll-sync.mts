/**
 * Measures how far each cubby's drawn inside sits from its frame, frame by
 * frame, while the Cute-o-dex shelf is scrolled by a real touch gesture.
 *
 * Instrument: every surface inside a cubby (walls, back, the thing) is drawn
 * flat magenta; the frame round the opening and the name plate below keep
 * their own colours. In each captured frame a vertical scanline through every
 * column finds each magenta run and the frame edge above it and the plate edge
 * below it. Inside drawn exactly in its frame: both gaps are 0. Inside drawn
 * late (shifted by d px): a d-px gap on one side, the other clipped.
 *   offset = (magentaTop - frameEdge) + (magentaBottom - plateEdge)
 *
 * On `main` (the DOM shelf over a canvas) the frame and plate are the DOM's,
 * the inside the canvas's. On the 3D shelf all three are one render, and
 * `controlOffsetPx` shifts the inside down by that much on purpose: the
 * control that proves the instrument reads a drift when there is one.
 *
 * `perf` in place of the offset: no instrument — the same gesture at 4x CPU
 * throttling, timing the shelf's own work each frame and the gaps between
 * frames.
 *
 * Not in the check chain: a measurement for the PR that replaced the DOM
 * shelf, kept so it can be run again.
 *
 * usage: node scripts/measure-dex-scroll-sync.mts <url> <main|branch> <outDir> [controlOffsetPx|perf]
 */
import { chromium, type CDPSession } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const [url, mode, outDir, controlArg] = process.argv.slice(2);
if (!url || (mode !== 'main' && mode !== 'branch') || !outDir) throw new Error('usage: <url> <main|branch> <outDir> [controlOffsetPx|perf]');
const perf = controlArg === 'perf';
const control = perf ? 0 : Number(controlArg ?? 0);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error('pageerror', error.message));
  await page.goto(url);
  await page.waitForFunction(() => (window as any).game?.cuteODex?.isOpen === true, undefined, { timeout: 120_000 });
  await page.waitForTimeout(1500);
  // `?all` fills the book, which sets off the completion prizes over it: put them away.
  for (let guard = 0; guard < 6; guard += 1) {
    const more = await page.evaluate(() => {
      const dex = (window as any).game.cuteODex;
      if (!dex.prizeShowing()) return false;
      dex.close();
      return true;
    });
    if (!more) break;
    await page.waitForTimeout(800);
  }
  await page.evaluate(() => {
    const dex = (window as any).game.cuteODex;
    if (!dex.open) dex.openBook();
  });
  async function measurePerf(): Promise<void> {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const view = await page.evaluate((mode) => {
      const w = window as any;
      const dex = w.game.cuteODex;
      w.__shelfMs = [];
      w.__frames = [];
      if (mode === 'main') {
        const shelf = dex.shelf;
        const draw = shelf.draw.bind(shelf);
        shelf.draw = (dt: number) => {
          const t = performance.now();
          draw(dt);
          w.__shelfMs.push(performance.now() - t);
        };
        const r = document.querySelector<HTMLElement>('.dex-pages')!.getBoundingClientRect();
        return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, height: r.height };
      }
      dex.shelfProbe().frameTimes();
      return dex.shelfProbe().geometry();
    }, mode);
    // Every frame's timestamp, to count the ones that took too long.
    await page.evaluate(() => {
      const w = window as any;
      const tick = (t: number): void => {
        w.__frames.push(t);
        if (w.__frames.length < 5000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    for (const distance of [-1400, 1400, -900]) {
      await cdp.send('Input.synthesizeScrollGesture', {
        x: Math.round(view.cx),
        y: Math.round(view.cy + (distance < 0 ? view.height * 0.3 : -view.height * 0.3)),
        yDistance: distance,
        speed: 2200,
        gestureSourceType: 'touch',
        preventFling: false,
      });
      await page.waitForTimeout(700);
    }
    const out = await page.evaluate((mode) => {
      const w = window as any;
      const shelfMs: number[] = mode === 'main' ? w.__shelfMs : w.game.cuteODex.shelfProbe().frameTimes();
      const frames: number[] = w.__frames;
      const gaps = frames.slice(1).map((t, i) => t - frames[i]!);
      const sorted = [...shelfMs].sort((a, b) => a - b);
      const pct = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? NaN;
      const mean = shelfMs.reduce((a, b) => a + b, 0) / Math.max(1, shelfMs.length);
      return {
        shelfFrames: shelfMs.length,
        shelfMsMean: mean,
        shelfMsP50: pct(0.5),
        shelfMsP95: pct(0.95),
        shelfMsMax: sorted[sorted.length - 1] ?? NaN,
        frames: frames.length,
        gapsOver20ms: gaps.filter((g) => g > 20).length,
        gapsOver34ms: gaps.filter((g) => g > 34).length,
        gapMsMax: Math.max(...gaps),
      };
    }, mode);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const summary = { url, mode, cpuThrottle: 4, ...out };
    writeFileSync(`${outDir}/perf.json`, JSON.stringify(summary, null, 1));
    console.log(JSON.stringify(summary));
  }

  if (mode === 'branch') {
    await page.waitForFunction(() => (window as any).game.cuteODex.shelfProbe()?.ready() === true, undefined, { timeout: 60_000 });
  }
  // Let the shelf stock itself (a few models a frame).
  await page.waitForTimeout(4000);

  if (perf) {
    await measurePerf();
    await browser.close();
    process.exit(0);
  }

  const geometry = await page.evaluate(
    ({ mode, control }) => {
      const dex = (window as any).game.cuteODex;
      if (mode === 'main') {
        const shelf = dex.shelf;
        const Basic = shelf.shadow.constructor;
        shelf.scene.overrideMaterial = new Basic({ color: 0xff00ff });
        const pages = document.querySelector<HTMLElement>('.dex-pages')!;
        const view = pages.getBoundingClientRect();
        const xs = [...new Set([...document.querySelectorAll<HTMLElement>('.dex-cubby-window')].map((w) => {
          const r = w.getBoundingClientRect();
          return Math.round(r.left + r.width / 2);
        }))];
        return { top: view.top, bottom: view.bottom, xs, cx: view.left + view.width / 2, cy: view.top + view.height / 2, height: view.height };
      }
      const probe = dex.shelfProbe();
      probe.instrument(true, control);
      return probe.geometry();
    },
    { mode, control },
  );
  console.log('geometry', JSON.stringify(geometry));

  const cdp: CDPSession = await context.newCDPSession(page);
  const frames: { data: string; t: number }[] = [];
  cdp.on('Page.screencastFrame', (event: any) => {
    frames.push({ data: event.data, t: event.metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
  });
  await page.waitForTimeout(300);
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.waitForTimeout(300);
  // Down the shelf and back up again, at a brisk finger's pace, with the fling allowed.
  for (const distance of [-1400, 1400, -900]) {
    await cdp.send('Input.synthesizeScrollGesture', {
      x: Math.round(geometry.cx),
      y: Math.round(geometry.cy + (distance < 0 ? geometry.height * 0.3 : -geometry.height * 0.3)),
      yDistance: distance,
      speed: 2200,
      gestureSourceType: 'touch',
      preventFling: false,
    });
    await page.waitForTimeout(700);
  }
  await cdp.send('Page.stopScreencast');
  console.log('frames', frames.length);

  // Decode and analyse each frame in a blank page's canvas.
  const analyser = await context.newPage();
  const results: { t: number; offsets: number[] }[] = [];
  for (const [index, frame] of frames.entries()) {
    const offsets = await analyser.evaluate(
      async ({ data, geometry }) => {
        const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        const { data: px, width } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        const near = (r: number, g: number, b: number, c: readonly number[], tol: number): boolean =>
          Math.abs(r - c[0]!) <= tol && Math.abs(g - c[1]!) <= tol && Math.abs(b - c[2]!) <= tol;
        const FRAME = [0xd2, 0xa0, 0x6a];
        // An in-use cubby's frame is pink.
        const FRAME_IN_USE = [0xff, 0x7f, 0xb6];
        const PLATE = [0xe6, 0xbd, 0x8c];
        const PLATE_IN_USE = [0xff, 0xd3, 0xe7];
        const kind = (x: number, y: number): 'M' | 'F' | 'P' | '.' => {
          const i = (y * width + x) * 4;
          const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
          if (r > 170 && g < 110 && b > 170) return 'M';
          if (near(r, g, b, FRAME, 14) || near(r, g, b, FRAME_IN_USE, 14)) return 'F';
          if (near(r, g, b, PLATE, 14) || near(r, g, b, PLATE_IN_USE, 14)) return 'P';
          return '.';
        };
        const top = Math.ceil(geometry.top) + 2;
        const bottom = Math.floor(geometry.bottom) - 2;
        const out: number[] = [];
        for (const x of geometry.xs as number[]) {
          let y = top;
          while (y < bottom) {
            if (kind(x, y) !== 'M') {
              y += 1;
              continue;
            }
            const m0 = y;
            while (y < bottom && kind(x, y) === 'M') y += 1;
            const m1 = y;
            if (m0 <= top || m1 >= bottom || m1 - m0 < 20) continue;
            // The frame edge above: walk up through any gap to the frame.
            let up = m0 - 1;
            // Only gap may lie between: a run that meets another cubby's magenta
            // or plate on the way is ambiguous, and is skipped, never guessed.
            while (up > top && kind(x, up) === '.' && m0 - up < 150) up -= 1;
            let down = m1;
            while (down < bottom && kind(x, down) === '.' && down - m1 < 150) down += 1;
            if (kind(x, up) !== 'F' || kind(x, down) !== 'P') continue;
            out.push(m0 - (up + 1) + (m1 - down));
          }
        }
        return out;
      },
      { data: frame.data, geometry },
    );
    results.push({ t: frame.t, offsets });
    if (index % 10 === 0 || offsets.some((o: number) => Math.abs(o) > 20)) writeFileSync(`${outDir}/frame-${String(index).padStart(3, '0')}.png`, Buffer.from(frame.data, 'base64'));
  }
  const all = results.flatMap((r) => r.offsets);
  const abs = all.map(Math.abs);
  const worstPerFrame = results.map((r) => (r.offsets.length ? Math.max(...r.offsets.map(Math.abs)) : null));
  const measuredFrames = worstPerFrame.filter((v) => v !== null).length;
  const summary = {
    url,
    mode,
    control,
    frames: frames.length,
    measuredFrames,
    samples: all.length,
    maxAbsPx: abs.length ? Math.max(...abs) : null,
    meanAbsPx: abs.length ? abs.reduce((a, b) => a + b, 0) / abs.length : null,
    framesWithNonZero: worstPerFrame.filter((v) => v !== null && v > 0).length,
    perFrameWorst: worstPerFrame,
  };
  writeFileSync(`${outDir}/sync.json`, JSON.stringify({ summary, results }, null, 1));
  console.log(JSON.stringify({ ...summary, perFrameWorst: worstPerFrame.join(' ') }));
} finally {
  await browser.close();
}
