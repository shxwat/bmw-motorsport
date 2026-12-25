import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const output = path.resolve('qa/verification', process.env.GAME_PHASE || 'loading');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: process.env.GAME_BROWSER_CHANNEL,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [],
  modelRequests = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('request', (request) => {
  if (/\.glb/.test(request.url())) modelRequests.push(request.url());
});
await page.addInitScript(() => {
  window.__loadFrames = [];
  let previous;
  requestAnimationFrame(function measure(now) {
    if (previous !== undefined) window.__loadFrames.push({ at: now, dt: now - previous });
    previous = now;
    requestAnimationFrame(measure);
  });
});
try {
  const url = `${process.env.GAME_URL || 'http://127.0.0.1:5183'}/?bench`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__raceQA?.loading.firstCarMs > 0, null, {
    timeout: 60000,
  });
  await page.screenshot({ path: path.join(output, 'selected-car-first.png') });
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  assert.equal(await page.locator('#paint-name').textContent(), 'Sapphire Black');
  const requestsAtReady = modelRequests.length;
  await page.addStyleTag({ content: '#bench {display:none}' });
  // One animation frame after each switch includes GPU work, not merely handler time.
  await page.locator('#garage-tab').click();
  const frames = [];
  const collectionIds = await page
    .locator('[data-car-model]')
    .evaluateAll((buttons) => buttons.map((button) => button.dataset.carModel));
  for (const id of [...collectionIds, ...collectionIds.toReversed(), 'm4']) {
    const result = await page.evaluate(async (id) => {
      const start = performance.now();
      document.querySelector(`[data-car-model="${id}"]`).click();
      const frame = await new Promise((resolve) =>
        requestAnimationFrame(() => resolve(performance.now())),
      );
      return {
        id,
        handlerMs: window.__raceQA.loading.switches.at(-1),
        nextFrameMs: frame - start,
        ready: !document.querySelector('#showcase').disabled,
        visible: getComputedStyle(document.querySelector('#stage canvas')).visibility,
        selected: window.__raceQA.carModel,
        wheelBottoms: window.__raceQA.garageWheelBottoms,
      };
    }, id);
    frames.push(result);
    assert.ok(
      result.wheelBottoms.every((height) => height > -0.025 && height < 0.08),
      `Wheels sunk after selecting ${id}: ${result.wheelBottoms}`,
    );
    assert.equal(result.selected, id);
    assert.equal(result.ready, true);
    assert.equal(result.visible, 'visible');
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.screenshot({ path: path.join(output, `garage-${id}.png`) });
  }
  const summary = await page.evaluate(() => {
    const ready = window.__raceQA.loading.readyMs;
    const frames = window.__loadFrames.filter((f) => f.at > ready + 100).map((f) => f.dt);
    return {
      timing: window.__raceQA.loading,
      build: [...document.scripts].find((s) => s.type === 'module')?.src,
      cold: performance
        .getEntriesByType('resource')
        .filter((r) => /\.glb/.test(r.name))
        .map((r) => ({ name: r.name, transferBytes: r.transferSize, durationMs: r.duration })),
      frames: {
        count: frames.length,
        worstMs: Math.max(...frames),
        averageFps: (frames.length / frames.reduce((a, b) => a + b, 0)) * 1000,
      },
    };
  });
  assert.equal(modelRequests.length, requestsAtReady, 'Switching cars fetched another model');
  assert.ok(
    frames.every((f) => f.handlerMs < 20),
    'Selection performed expensive preparation',
  );
  assert.deepEqual(errors, []);
  // Idle garage must stop submitting draws. Paint changes should wake it up,
  // and each car should retain its own finish on a fresh page load.
  await page.waitForFunction(() => window.__raceQA.drawCalls === 0, null, { timeout: 3000 });
  await page.locator('.paint[title="Alpine White"]').click();
  await page.locator('[data-car-model="m5"]').click();
  await page.locator('.paint[title="São Paulo Yellow"]').click();
  await page.locator('#customize').click();
  await page.locator('#driver-tag').fill('shxwat');
  assert.equal(await page.inputValue('#driver-tag'), 'SHXWAT');
  await page.locator('#customize').click();
  await page.reload();
  await page.waitForFunction(() => window.__raceQA?.loading.firstCarMs > 0);
  assert.equal(await page.evaluate(() => window.__raceQA.carModel), 'm5');
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  await page.locator('#garage-tab').click();
  assert.equal(await page.evaluate(() => window.__raceQA.carModel), 'm5');
  await page.locator('[data-car-model="m4"]').click();
  assert.notEqual(await page.inputValue('#driver-tag'), 'SHXWAT');
  assert.equal(await page.locator('.paint.active').getAttribute('title'), 'Alpine White');
  await page.locator('[data-car-model="m5"]').click();
  assert.equal(await page.inputValue('#driver-tag'), 'SHXWAT');
  assert.equal(await page.locator('.paint.active').getAttribute('title'), 'São Paulo Yellow');
  // Switching venues keeps the same renderer and the entire build.
  await page.locator('.tune').nth(1).click();
  await page.locator('[data-livery="side"]').click();
  await page.locator('#to-grid').click();
  await page.evaluate(() => {
    window.__garageSession = true;
  });
  await page.locator('#route').click();
  await page.locator('[data-race-mode="gp"]').click();
  await page.locator('#events .apply').click();
  await page.locator('[data-circuit="city"]').click();
  await page.waitForURL((url) => url.searchParams.get('track') === 'city');
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  assert.equal(await page.evaluate(() => window.__garageSession), true);
  assert.equal(await page.locator('#events').isVisible(), false);
  await page.locator('#route').click();
  assert.equal(await page.locator('[data-race-mode="gp"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-race-mode="stunt"]').count(), 0);
  await page.locator('#events .apply').click();
  assert.equal(await page.locator('[data-car-model="m5"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.tune.active strong').textContent(), 'Circuit');
  assert.equal(await page.locator('[data-livery="side"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.paint.active').getAttribute('title'), 'São Paulo Yellow');
  assert.deepEqual(errors, []);
  await page.close();
  const delayed = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const delayedErrors = [];
  delayed.on('pageerror', (error) => delayedErrors.push(error.message));
  await delayed.route('**/car.glb', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await delayed.goto(url, { waitUntil: 'domcontentloaded' });
  await delayed.waitForFunction(() => window.__raceQA?.loading.firstCarMs > 0, null, {
    timeout: 10000,
  });
  assert.equal(await delayed.locator('#car-name').textContent(), 'M4 Competition');
  assert.equal(
    await delayed.locator('#showcase').isDisabled(),
    true,
    'Test did not hold the M5 decoder',
  );
  await delayed.screenshot({ path: path.join(output, 'm4-visible-during-m5-delay.png') });
  await delayed.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  const delayedM5 = await delayed.evaluate(() => window.__raceQA.loading);
  assert.ok(
    delayedM5.firstCarMs < delayedM5.readyMs - 2000,
    'Selected M4 waited for the delayed M5',
  );
  assert.deepEqual(delayedErrors, []);
  await delayed.close();
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(url, { waitUntil: 'domcontentloaded' });
  await mobile.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  for (const id of ['#start', '#showcase', '#circuits']) {
    const bounds = await mobile.locator(id).boundingBox();
    assert.ok(
      bounds && bounds.y >= 0 && bounds.y + bounds.height <= 845 && bounds.x + bounds.width <= 391,
    );
  }
  await mobile.locator('#garage-tab').click();
  await mobile.locator('[data-car-model="gtr"]').click();
  await mobile.waitForFunction(() => window.__raceQA?.carModel === 'gtr');
  await mobile.addStyleTag({ content: '#bench {display:none}' });
  const mobileControls = await mobile
    .locator('#car-models, #to-grid, #rev')
    .evaluateAll((controls) =>
      controls.map((control) => {
        const box = control.getBoundingClientRect();
        return {
          name: control.textContent.trim(),
          top: box.top,
          bottom: box.bottom,
          right: box.right,
        };
      }),
    );
  assert.ok(
    mobileControls.every(
      (control) => control.top >= 0 && control.bottom <= 844 && control.right <= 390,
    ),
    'The six-car collection pushed mobile controls outside the viewport',
  );
  const mobileLayout = await mobile.evaluate(() => ({
    headingBottom: document.querySelector('#car-name').getBoundingClientRect().bottom,
    collectionTop: document.querySelector('.lineup').getBoundingClientRect().top,
  }));
  assert.ok(
    mobileLayout.headingBottom < mobileLayout.collectionTop,
    'The mobile car heading overlaps the collection',
  );
  for (const id of collectionIds) {
    const button = mobile.locator('[data-car-model="' + id + '"]');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }
  await mobile.screenshot({ path: path.join(output, 'garage-mobile-gtr.png') });
  await mobile.close();
  await writeFile(
    path.join(output, 'loading.json'),
    JSON.stringify(
      {
        ...summary,
        switches: frames,
        modelRequests,
        delayedM5,
        mobileControls,
        mobileLayout,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ timing: summary.timing, frames: summary.frames, switches: frames }, null, 2),
  );
} finally {
  await browser.close();
}
