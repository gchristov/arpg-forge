// End-to-end smoke test of the built site (dist/) in headless Chromium with WebGL. Every page must load without
// errors; the look bench must show its models; on each game page the models must load, the title must start the game,
// and a tap on the ground must move the hero (read through `?debug`'s `window.game`); in a game walked by an on-screen
// stick on touch, a click at desktop size and a drag in the screen's left part at phone size, and at desktop size a
// pushed stick on a stand-in pad (`navigator.getGamepads`). Desktop and phone sizes
// run side by side. One screenshot per page goes to tools/browser/out/smoke-*.png. Exits non-zero on any failure.
import { launchBrowser, serveDist } from './browser.mjs';

const PAGES = [
  { path: '/', name: 'home' },
  { path: '/ashen-hollow/?debug', name: 'ashen-hollow', game: true },
  // For now the game opens into the practice arena, as the arena's own address does, with `?debug`'s Tools panel.
  { path: '/unrecalled/?debug', name: 'unrecalled', game: true, stick: true, pad: true },
  { path: '/unrecalled/arena/?debug', name: 'unrecalled-arena', game: true, stick: true, pad: true },
  // The look bench, at its short address, which opens straight into a game's bench while only one game has one.
  { path: '/bench/', name: 'bench', bench: true },
];
const SIZES = [
  { width: 1280, height: 800, label: 'desktop' },
  { width: 390, height: 844, label: 'phone' },
];

const { server, port } = await serveDist();
const browser = await launchBrowser();
const started = Date.now();

/** Waits for a condition in the page, failing with `what` rather than a bare timeout. */
async function expectSoon(page, what, condition, arg, timeout) {
  try {
    await page.waitForFunction(condition, arg, { timeout });
  } catch {
    throw new Error(`${what} (waited ${timeout / 1000} s)`);
  }
}

/**
 * Plays one game page: waits for the models, taps through the title, then taps the ground and checks the hero moved.
 * With `stick`, the hero is walked as such a game is played: clicked at desktop size, dragged by touch at phone size.
 */
async function playGame(page, size, stick) {
  await expectSoon(page, 'models never finished loading', () => document.querySelector('#title .go')?.textContent !== 'Loading…', null, 60000);
  await page.locator('#title').dispatchEvent('pointerdown');
  await expectSoon(page, 'tapping the title did not start the game', () => window.game && !document.querySelector('#title').checkVisibility(), null, 10000);
  const start = await page.evaluate(() => ({ x: window.game.state.hero.x, y: window.game.state.hero.y }));
  const touch = stick && size.label === 'phone';
  await page.evaluate(([x, y, pointerType, drag]) => {
    const canvas = document.querySelector('canvas');
    // A game whose stick stays put is dragged from the stick's middle; one whose stick appears under the thumb, anywhere.
    const stick = drag ? document.getElementById('stick')?.getBoundingClientRect() : null;
    if (stick?.width) [x, y] = [stick.left + stick.width / 2, stick.top + stick.height / 2];
    const press = (type, px, py) => canvas.dispatchEvent(new PointerEvent(type, { clientX: px, clientY: py, pointerId: 1, pointerType, bubbles: true }));
    press('pointerdown', x, y);
    if (drag) for (let i = 1; i <= 5; i++) press('pointermove', x, y - i * 12);
    else press('pointerup', x, y);
  }, touch ? [size.width * 0.2, size.height * 0.7, 'touch', true] : [size.width * 0.7, size.height * 0.4, stick ? 'mouse' : '', false]);
  await expectSoon(
    page,
    touch ? 'a drag of the stick did not move the hero' : 'a tap on the ground did not move the hero',
    ([x, y]) => Math.hypot(window.game.state.hero.x - x, window.game.state.hero.y - y) > 0.5,
    [start.x, start.y],
    15000,
  );
}

/** A pad whose left stick is pushed by `window.padStick`, standing in for a real one, which headless browsers lack. */
function standInPad() {
  window.padStick = [0, 0];
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  navigator.getGamepads = () => [{ connected: true, mapping: 'standard', buttons, axes: [...window.padStick, 0, 0] }];
}

/** Once the hero stands still after the tap's walk, pushes the stand-in pad's stick and checks the hero walks. */
async function walkByPad(page) {
  await expectSoon(page, 'the hero never stopped walking after the tap', () => {
    const { x, y } = window.game.state.hero;
    const seen = window.lastSeen;
    if (!seen || seen.x !== x || seen.y !== y) window.lastSeen = { x, y, since: performance.now() };
    return seen !== undefined && performance.now() - window.lastSeen.since > 500;
  }, null, 20000);
  const start = await page.evaluate(() => ({ x: window.game.state.hero.x, y: window.game.state.hero.y }));
  await page.evaluate(() => (window.padStick = [0, -1]));
  await expectSoon(
    page,
    "pushing a pad's stick did not move the hero",
    ([x, y]) => Math.hypot(window.game.state.hero.x - x, window.game.state.hero.y - y) > 0.5,
    [start.x, start.y],
    15000,
  );
  await page.evaluate(() => (window.padStick = [0, 0]));
}

async function checkSize(size) {
  const failures = [];
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height } });
  for (const p of PAGES) {
    const page = await context.newPage();
    if (p.pad) await page.addInitScript(standInPad);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const label = `${p.name} (${size.label})`;
    try {
      const response = await page.goto(`http://localhost:${port}${p.path}`, { waitUntil: 'load' });
      if (!response?.ok()) failures.push(`${label}: HTTP ${response?.status()}`);
      if (p.game) await playGame(page, size, p.stick);
      if (p.pad && size.label === 'desktop') await walkByPad(page);
      if (p.bench) await expectSoon(page, 'the bench never showed its models', () => window.bench?.ready, null, 60000);
      await page.screenshot({ path: `tools/browser/out/smoke-${p.name}-${size.label}.png` });
    } catch (e) {
      failures.push(`${label}: ${e.message.split('\n')[0]}`);
    }
    for (const e of errors) failures.push(`${label}: ${e}`);
    await page.close();
    console.log(`${failures.length ? '…' : '✓'} ${label} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }
  await context.close();
  return failures;
}

const failures = (await Promise.all(SIZES.map(checkSize))).flat();
await browser.close();
server.close();
if (failures.length) {
  console.error('\nFailures:\n' + failures.map((f) => `  ${f}`).join('\n'));
  process.exit(1);
}
console.log(`\nAll pages passed in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
