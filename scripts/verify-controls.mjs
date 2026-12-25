import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

// Keep this a real keyboard test. Set up a solo run through the public UI and
// measure world-space displacement without moving the car from the test.
const url = new URL(process.env.GAME_URL || 'http://localhost:5180');
url.searchParams.set('track', 'alpine');
url.searchParams.set('mode', 'trial');
url.searchParams.set('bench', '');
const browser = await chromium.launch({
  channel: process.env.GAME_BROWSER_CHANNEL,
  args: ['--enable-gpu', '--disable-background-timer-throttling'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(75000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  // Simulated standard mapping for the analog and disconnect checks only.
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.testPad = pad;
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#start:enabled').waitFor();
  assert.equal(await page.locator('[data-circuit]').count(), 4);
  assert.equal(await page.locator('[data-car-model]').count(), 6);
  await page.click('#records-tab');
  assert.equal(await page.isVisible('#trial-head'), true);
  assert.match(await page.innerText('#trial-description'), /M4 Competition/i);
  assert.equal(await page.locator('#record-rows button').count(), 4);
  await page.click('#tour-stats');
  assert.equal(await page.isVisible('#trial-head'), false);
  await page.click('#trial-stats');
  await page.locator('#record-rows button').first().click();
  assert.equal(await page.isVisible('#records'), false);
  assert.equal(new URL(page.url()).searchParams.get('mode'), 'trial');
  await page.click('#start');
  await page.locator('#skip-intro').click();
  const current = () => page.evaluate(() => window.__raceQA);
  for (const [throttle, turn] of [
    ['w', 'd'],
    ['ArrowUp', 'ArrowRight'],
  ]) {
    await page.waitForFunction(() => window.__raceQA.mode === 'racing');
    assert.equal((await current()).fieldSize, 1);
    await page.keyboard.down(throttle);
    await page.waitForFunction(() => window.__raceQA.speed >= 20);
    const start = await current();
    await page.keyboard.down(turn);
    await page.waitForFunction((t) => window.__raceQA.time >= t + 0.62, start.time);
    const atTurn = await current();
    const dx = atTurn.position[0] - start.position[0];
    console.log({
      throttle,
      turn,
      dx,
      steer: atTurn.steer,
      gear: atTurn.gear,
      speed: atTurn.speed,
    });
    assert(
      atTurn.steer < -0.01 && dx > 0.34 && atTurn.lateralG < 0,
      'Expected a physical right turn on the starting straight',
    );
    await page.keyboard.up(turn);
    await page.keyboard.up(throttle);
    await page.keyboard.press('Escape');
    await page.click('#restart');
    await page.waitForFunction(() => window.__raceQA.mode === 'countdown');
    assert.equal((await current()).steeringInput, 0);
  }
  await page.evaluate(() => {
    window.testPad.buttons[7].value = 0.85;
  });
  await page.waitForFunction(() => window.__raceQA.mode === 'racing' && window.__raceQA.speed > 12);
  await page.evaluate(() => {
    window.testPad.axes[0] = 0.75;
  });
  await page.waitForFunction(() => window.__raceQA.steer < -0.025);
  await page.evaluate(() => {
    window.testPad.axes[0] = -0.66;
  });
  await page.waitForFunction(() => window.__raceQA.steer > 0.02);
  await page.evaluate(() => {
    window.testPad.connected = false;
  });
  await page.waitForFunction(() => window.__raceQA.mode === 'paused');
  assert.equal((await current()).steeringInput, 0);
  await page.click('#garage-button');
  await page.click('#route');
  await page.click('#mode-quick');
  await page.click('#events .apply');
  await page.click('#start');
  await page.locator('#skip-intro').click();
  await page.waitForFunction(() => window.__raceQA.mode === 'racing');
  const grid = await current();
  assert.equal(grid.fieldSize, 12);
  assert.equal(new Set(grid.carModels).size, 6);
  assert.deepEqual(errors, []);
  console.log('Keyboard, simulated gamepad, disconnect, instant retry and full grid passed.');
} finally {
  await browser.close();
}
