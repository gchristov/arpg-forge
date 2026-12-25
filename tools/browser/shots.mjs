// Takes a game's shot list (see shot-list.ts) on this Mac's GPU: connects to the Chrome that tools/browser/shots.sh
// starts, loads each page once, sets each shot up through `?debug`'s `window.game` and saves it as a PNG.
// Usage (inside the browser tool's Docker image): node shots.mjs <shot list> <base URL> <out folder> [shot name]...
import { lookup } from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { byPage, cropAround, cropWithin, framesFor, pickShots, shotListProblems } from './shot-list.ts';

const { chromium } = createRequire('/opt/browser-tool/')('playwright');
const [listPath, base, outDir, ...names] = process.argv.slice(2);
const list = pickShots((await import(resolve(listPath))).default, names);
const problems = shotListProblems(list);
if (problems.length) {
  console.error(`❌ ${listPath}:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

/**
 * Put in every page before its own scripts: the page's clock and animation frames run on game time, which moves on a
 * sixtieth of a second each frame while the page plays and stands still while it's held, so a wait always lands on the
 * same moment however fast the GPU draws, and nothing moves on while a shot is taken.
 */
function gameTime() {
  const frame = 1000 / 60;
  const nextFrame = window.requestAnimationFrame.bind(window);
  let now = performance.now();
  let callbacks = new Map();
  let nextId = 1;
  let framesLeft = Infinity;
  let done = null;
  window.requestAnimationFrame = (callback) => {
    callbacks.set(nextId, callback);
    return nextId++;
  };
  window.cancelAnimationFrame = (id) => callbacks.delete(id);
  performance.now = () => now;
  const tick = () => {
    if (framesLeft > 0) {
      framesLeft--;
      now += frame;
      const due = callbacks;
      callbacks = new Map();
      for (const callback of due.values()) callback(now);
    }
    if (framesLeft === 0 && done) {
      done();
      done = null;
    }
    nextFrame(tick);
  };
  nextFrame(tick);
  window.shotClock = {
    play: (frames) => new Promise((resolve) => {
      framesLeft = frames;
      done = resolve;
      if (frames === 0) nextFrame(() => resolve());
    }),
  };
}

const inPage = (page, fn, arg) => page.evaluate(`(${fn})(window.game, ${JSON.stringify(arg)})`);
const playFor = (page, frames) => page.evaluate((n) => window.shotClock.play(n), frames);

async function runSteps(page, steps = []) {
  for (const step of steps) {
    if ('send' in step) await page.evaluate((command) => window.game.send(command), step.send);
    else if ('run' in step) await inPage(page, step.run, step.arg);
    else await playFor(page, framesFor('wait' in step ? step.wait : step.waitMs / 1000));
  }
}

async function cropFor(page, shot, viewport) {
  const { crop } = shot;
  if (!crop) return undefined;
  if (!('around' in crop)) return cropWithin(crop, viewport);
  const point = await inPage(page, crop.around, crop.arg);
  return cropAround(point, crop.width, crop.height, viewport);
}

/** The PNG drawn `scale` times larger, smoothed, in a blank page of its own. */
async function upscaled(context, png, scale) {
  const page = await context.newPage();
  const data = await page.evaluate(async ([source, scale]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const draw = canvas.getContext('2d');
    draw.imageSmoothingQuality = 'high';
    draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }, [png.toString('base64'), scale]);
  await page.close();
  return Buffer.from(data, 'base64');
}

const started = Date.now();
const { address } = await lookup('host.docker.internal');
const browser = await chromium.connectOverCDP(`http://${address}:${process.env.GPU_CHROME_PORT}`);
const context = await browser.newContext({ viewport: list.viewport, deviceScaleFactor: 2 });
await context.addInitScript(gameTime);
await mkdir(outDir, { recursive: true });
const errors = [];
let loaded = 0;

for (const { url, shots } of byPage(base, list)) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize(list.viewport);
  await page.goto(url);
  // Polled on a timer: the page's own animation frames stop while it's held.
  const waiting = { timeout: 60000, polling: 100 };
  await page.waitForFunction(() => window.game && window.shotClock, null, waiting);
  if (list.ready) await page.waitForFunction(`(${list.ready})(window.game)`, null, waiting);
  await playFor(page, 0);
  await runSteps(page, list.start);
  loaded = loaded || Date.now();
  for (const shot of shots) {
    const shotStarted = Date.now();
    const viewport = shot.viewport ?? list.viewport;
    await page.setViewportSize(viewport);
    await runSteps(page, list.before);
    await runSteps(page, shot.steps);
    // A frame drawn at this size, since resizing the canvas clears it, and the page held still on it.
    await playFor(page, 1);
    const clip = await cropFor(page, shot, viewport);
    let png = await page.screenshot({ clip });
    if (shot.upscale && shot.upscale !== 1) png = await upscaled(context, png, shot.upscale);
    const path = `${outDir}/${shot.name}.png`;
    await writeFile(path, png);
    console.log(`${path}  (${((Date.now() - shotStarted) / 1000).toFixed(1)} s)`);
  }
  await page.close();
}
await context.close();
await browser.close();
const seconds = (since) => ((Date.now() - since) / 1000).toFixed(1);
console.log(`${list.shots.length} shots in ${seconds(started)} s, ${seconds(loaded)} s after the first page loaded`);
if (errors.length) {
  console.error(`❌ Page errors:\n${errors.join('\n')}`);
  process.exit(1);
}
