import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// This measures render throughput with the refresh cap disabled. The normal
// browser follows display vsync. Leave the simulation clock at real speed.
const url = new URL(process.env.GAME_URL || 'http://127.0.0.1:5183');
url.searchParams.set('track', 'alpine');
url.searchParams.set('mode', 'quick');
url.searchParams.set('fps', '120');
url.searchParams.set('bench', '');
const browser = await chromium.launch({
  channel: process.env.GAME_BROWSER_CHANNEL,
  args: [
    '--enable-gpu',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#showcase:enabled').waitFor();
  const device = await page.evaluate(() => {
    const gl = document.querySelector('#stage canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Renderer unavailable';
  });
  const tracks = await page
    .locator('[data-circuit]')
    .evaluateAll((buttons) => buttons.map((item) => item.dataset.circuit));
  assert.equal(tracks.length, 4);
  console.log('Uncapped, 1440×900 viewport, Sport, 20 s per track', device);
  for (const track of tracks) {
    await page.locator(`[data-circuit="${track}"]`).click();
    await page.click('#showcase');
    await page.click('#skip-intro');
    await page.waitForFunction(
      () => window.__raceQA.mode === 'racing' && window.__raceQA.time > 0.5,
    );
    const sample = await page.evaluate(async () => {
      const intervals = [];
      let previous = await new Promise(requestAnimationFrame);
      const start = previous;
      while (previous - start < 20000) {
        const now = await new Promise(requestAnimationFrame);
        intervals.push(now - previous);
        previous = now;
      }
      const { qualityTier, fieldSize, time, dpr, layout } = window.__raceQA;
      intervals.sort((a, b) => a - b);
      return {
        layout,
        qualityTier,
        dpr,
        fieldSize,
        time,
        fps: (intervals.length * 1000) / (previous - start),
        p95Ms: intervals[Math.floor(0.95 * intervals.length)],
        worstMs: intervals.at(-1),
      };
    });
    console.log(sample);
    assert.equal(sample.layout, track);
    assert.equal(sample.qualityTier, 'sport');
    assert.equal(sample.fieldSize, 12);
    assert(sample.time > 1, 'simulation stalled');
    await page.keyboard.press('Escape');
    await page.click('#garage-button');
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
