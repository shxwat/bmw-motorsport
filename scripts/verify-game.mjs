import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const base = process.env.GAME_URL || 'http://127.0.0.1:5180';
const phase = process.env.GAME_PHASE || 'phase0';
const expectedField = Number(process.env.GAME_FIELD || 12);
const output = path.resolve('qa/verification', phase);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
  channel: process.env.GAME_BROWSER_CHANNEL,
  args: [
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=metal',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on('pageerror', (error) => {
  errors.push(error.message);
  console.error('BROWSER ERROR:', error.message);
});
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('fonts.googleapis'))
    errors.push(message.text());
});
let profiler;
if (process.env.GAME_PROFILE === '1') {
  profiler = await page.context().newCDPSession(page);
  await profiler.send('Profiler.enable');
  await profiler.send('Profiler.setSamplingInterval', { interval: 1000 });
  await profiler.send('Profiler.start');
}
const captures = {};
let readyMs = 0;
const progressLog = setInterval(async () => {
  const q = await page.evaluate(() => window.__raceQA).catch(() => null);
  if (q)
    console.log(
      `Race ${q.time.toFixed(1)}s, ${q.progress.toFixed(0)}m, ${q.speed.toFixed(1)}m/s, ${q.grounded} wheel contacts, ${q.qualityTier}`,
    );
}, 15000);
const capture = async (name) => {
  const file = path.join(output, `${name}.png`);
  await page.screenshot({ path: file });
  captures[name] = file;
  console.log(`Captured ${name}: ${file}`);
};
try {
  const navigationStarted = performance.now();
  const url = new URL(base);
  url.searchParams.set('bench', '');
  if (process.env.GAME_TRACK || process.env.GAME_MODE === 'stunt')
    url.searchParams.set('track', process.env.GAME_TRACK || 'alpine');
  if (process.env.GAME_MODE === 'stunt') url.searchParams.set('mode', 'stunt');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  readyMs = performance.now() - navigationStarted;
  await page.evaluate(() => {
    const samples = [];
    window.__verificationFrames = samples;
    window.__verificationRaceFrames = [];
    window.__verificationSpikes = [];
    window.__verificationQuality = [];
    window.__verificationLongTasks = [];
    new PerformanceObserver((list) => {
      for (const task of list.getEntries())
        window.__verificationLongTasks.push({
          startMs: task.startTime,
          durationMs: task.duration,
          raceTime: window.__raceQA?.time,
        });
    }).observe({ type: 'longtask', buffered: false });
    let lastQuality = '';
    let last = performance.now();
    function measure(now) {
      if (!document.hidden) {
        samples.push(now - last);
        if (window.__raceQA?.mode === 'racing' && window.__raceQA.time > 0)
          window.__verificationRaceFrames.push(now - last);
      }
      if (now - last > 30) {
        const q = window.__raceQA;
        window.__verificationSpikes.push({
          frameMs: now - last,
          raceTime: q?.time,
          tier: q?.qualityTier,
          stunt: q?.stuntPhase,
        });
      }
      const quality = document.querySelector('#quality')?.textContent;
      if (quality !== lastQuality) {
        const q = window.__raceQA;
        window.__verificationQuality.push({
          label: quality,
          tier: q?.qualityTier,
          dpr: q?.dpr,
          time: q?.time,
        });
        lastQuality = quality;
      }
      last = now;
      requestAnimationFrame(measure);
    }
    requestAnimationFrame(measure);
  });
  const renderer = await page.locator('#stage canvas').evaluate((canvas) => {
    const gl = canvas.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl
      ? {
          version: gl.getParameter(gl.VERSION),
          renderer: debug
            ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
            : gl.getParameter(gl.RENDERER),
        }
      : null;
  });
  if (process.env.GAME_MODE) {
    await page.locator('#route').click();
    await page.locator(`[data-race-mode="${process.env.GAME_MODE}"]`).click();
    await page.locator('#events .apply').click();
  }
  if (phase.startsWith('phase5')) {
    await page.locator('#garage-tab').click();
    const collectionIds = await page
      .locator('[data-car-model]')
      .evaluateAll((buttons) => buttons.map((button) => button.dataset.carModel));
    for (const id of collectionIds) {
      await page.locator(`[data-car-model="${id}"]`).click();
      await page.locator('#showcase:enabled').waitFor({ state: 'attached' });
      await page.waitForTimeout(250);
      await capture(`garage-${id}`);
    }
    await page.locator(`[data-car-model="${process.env.GAME_CAR || 'm4'}"]`).click();
    await page.locator('#showcase:enabled').waitFor({ state: 'attached' });
    await capture('garage');
    await page.locator('#to-grid').click();
  }
  await page.locator('#showcase').click();
  await page.waitForFunction(() => window.__raceQA?.mode === 'countdown', null, { timeout: 20000 });
  await capture('race-start');
  if (phase.startsWith('phase5'))
    await page.locator('#classification > div').evaluateAll((rows) => {
      window.__classificationRows = rows;
    });
  const telemetry = await page.evaluate(() => !!window.__raceQA?.stuntsAvailable);
  const stuntChecks = {};
  const cinematicChecks = [];
  await Promise.all([
    (async () => {
      await page.waitForFunction(
        () =>
          window.__raceQA
            ? window.__raceQA.time >= 20
            : document.querySelector('#timer')?.textContent.startsWith('00:20'),
        null,
        { timeout: 60000 },
      );
      await capture('mid-corner');
    })(),
    (async () => {
      if (!telemetry) return;
      await page.waitForFunction(() => window.__raceQA?.progress > 95, null, { timeout: 120000 });
      await capture('ramp-approach');
      for (const milestone of ['ramp-takeoff', 'airborne', 'landing']) {
        await page.waitForFunction((name) => window.__raceQA?.stuntPhase === name, milestone, {
          timeout: 120000,
        });
        stuntChecks[milestone] = await page.evaluate(() => window.__raceQA);
        await capture(milestone);
      }
      if (process.env.GAME_MODE === 'stunt') {
        if (stuntChecks.airborne.stunt.ramp === 'barrel') {
          // Traffic may make the kicker the first actual flight of the run.
          stuntChecks.barrel = stuntChecks.airborne;
          stuntChecks.barrelLanding = stuntChecks.landing;
          captures['barrel-roll'] = captures.airborne;
        } else {
          await page.waitForFunction(
            () =>
              window.__raceQA?.stunt?.ramp === 'barrel' &&
              window.__raceQA.stunt.rotation > 2 &&
              window.__raceQA.stunt.rotation < 5 &&
              window.__raceQA.stuntPhase === 'airborne',
            null,
            { timeout: 120000 },
          );
          stuntChecks.barrel = await page.evaluate(() => window.__raceQA);
          await capture('barrel-roll');
          await page.waitForFunction(
            () =>
              window.__raceQA?.stunt?.ramp === 'barrel' && window.__raceQA.stuntPhase === 'landing',
            null,
            { timeout: 120000 },
          );
          stuntChecks.barrelLanding = await page.evaluate(() => window.__raceQA);
        }
        if (stuntChecks.barrelLanding.stunt.rotation < Math.PI * 2)
          throw new Error('A full barrel roll was not completed');
      }
      if (stuntChecks.airborne.grounded !== 0 || !stuntChecks.landing.stunt.landings)
        throw new Error('Stunt telemetry does not match physical flight/landing');
    })(),
    (async () => {
      if (!telemetry) return;
      const seen = [];
      while (true) {
        const handle = await page.waitForFunction(
          (seen) => {
            const q = window.__raceQA;
            if (q?.mode === 'finished') return { done: true };
            if (
              q?.cinematicShot &&
              q.cinematicShot !== 'chase' &&
              !seen.includes(q.cinematicShot) &&
              q.stunt.cinematicRemaining < 0.85 &&
              q.stunt.cinematicRemaining > 0.4
            )
              return { name: q.cinematicShot, state: q };
            return false;
          },
          seen,
          { timeout: process.env.GAME_MODE === 'gp' ? 720000 : 340000 },
        );
        const shot = await handle.jsonValue();
        if (shot.done) break;
        seen.push(shot.name);
        cinematicChecks.push(shot);
        await capture(`cinematic-${shot.name}`);
      }
    })(),
  ]);
  await page
    .locator('#modal:not([hidden])')
    .waitFor({ timeout: process.env.GAME_MODE === 'gp' ? 720000 : 340000 });
  await page.waitForFunction(() => {
    const hud = document.querySelector('.stunt-hud');
    return (
      !hud ||
      getComputedStyle(hud).visibility === 'hidden' ||
      getComputedStyle(hud).display === 'none'
    );
  });
  await capture('finish');
  const summary = await page.evaluate(() => {
    const statistics = (frames) => {
      const sum = frames.reduce((a, b) => a + b, 0);
      const sorted = [...frames].sort((a, b) => a - b);
      return {
        averageFps: (frames.length / sum) * 1000,
        worstFrameMs: Math.max(...frames),
        p95FrameMs: sorted[Math.floor(sorted.length * 0.95)],
        samples: frames.length,
      };
    };
    const fullRun = statistics(window.__verificationFrames);
    const racing = statistics(window.__verificationRaceFrames);
    const steady = statistics(window.__verificationFrames.slice(120));
    return {
      averageFps: racing.averageFps,
      worstFrameMs: fullRun.worstFrameMs,
      p95FrameMs: racing.p95FrameMs,
      samples: racing.samples,
      fullRun,
      racing,
      steady,
      warmupFramesExcludedFromSteady: 120,
      spikes: window.__verificationSpikes,
      longTasks: window.__verificationLongTasks,
      qualityHistory: window.__verificationQuality,
      result: document.querySelector('#modal-title')?.textContent,
      raceTime: document.querySelector('#timer')?.textContent,
    };
  });
  const featureChecks = {};
  if (phase.startsWith('phase5')) {
    featureChecks.pooledClassification = await page.evaluate(
      (size) =>
        window.__classificationRows.length === size &&
        window.__classificationRows.every((row) => row.parentElement?.id === 'classification'),
      expectedField,
    );
    if (!featureChecks.pooledClassification)
      throw new Error('Live classification replaced its retained rows');
    const before = await page.evaluate(() => [
      window.__raceQA.time,
      localStorage.getItem('m-drive-tour-v1'),
    ]);
    await page.locator('#watch-replay').click();
    await page.waitForFunction(
      () =>
        window.__raceQA.mode === 'replay' &&
        document.querySelector('#replay-seek').valueAsNumber > 0.5,
    );
    await page.locator('#replay-toggle').click();
    await capture('replay-trackside');
    await page.locator('#replay-angle').click();
    await page.locator('#replay-seek').fill('9.5');
    await capture('replay-chase');
    await page.keyboard.press('c');
    await page.waitForFunction(
      () => document.querySelector('#replay-angle').textContent === 'Front',
    );
    await capture('replay-front');
    await page.keyboard.press('Escape');
    const after = await page.evaluate(() => [
      window.__raceQA.time,
      localStorage.getItem('m-drive-tour-v1'),
    ]);
    featureChecks.replay = JSON.stringify(after) === JSON.stringify(before);
    if (!featureChecks.replay) throw new Error('Replay changed race time or tour standings');
  }
  if (phase === 'phase2') {
    await page.locator('#restart').click();
    await page.waitForFunction(() => window.__raceQA?.mode === 'racing');
    await page.keyboard.down('w');
    await page.keyboard.down('Shift');
    await page.waitForFunction(() => window.__raceQA?.speed > 30 && window.__raceQA?.boost > 0.8);
    await capture('nitro');
    featureChecks.nitro = await page.evaluate(() => window.__raceQA);
    await page.keyboard.up('Shift');
    await page.keyboard.down(' ');
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(650);
    await capture('drift');
    featureChecks.drift = await page.evaluate(() => window.__raceQA);
    await page.keyboard.up(' ');
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('w');
    await page.keyboard.press('r');
    const damageBefore = await page.evaluate(() => window.__raceQA.damage);
    await page.keyboard.down('w');
    await page.keyboard.down('Shift');
    await page.waitForFunction(() => window.__raceQA.speed > 45, null, { timeout: 12000 });
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(
      (before) => window.__raceQA.damage > before + 0.02 && window.__raceQA.crashSlowMo > 0,
      damageBefore,
      { timeout: 15000 },
    );
    featureChecks.crash = await page.evaluate(() => window.__raceQA);
    await capture('crash');
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await page.keyboard.up('w');
    if (featureChecks.nitro.boost < 0.8 || featureChecks.nitro.cameraFov < 67)
      throw new Error('Nitro feedback not active');
    if (!featureChecks.drift.feedback?.marks || !featureChecks.drift.feedback?.smoke)
      throw new Error('Drift feedback missing');
  }
  const finalState = await page.evaluate(() => window.__raceQA);
  const collectionIds = await page
    .locator('[data-car-model]')
    .evaluateAll((buttons) => buttons.map((button) => button.dataset.carModel));
  if (phase.startsWith('phase5') && collectionIds.some((id) => !finalState.carModels.includes(id)))
    throw new Error('Expected every selectable BMW model asset in the field');
  if (
    phase.startsWith('phase5') &&
    (finalState.fieldSize !== expectedField || finalState.mode !== 'finished')
  )
    throw new Error('Expected a finished full-size field');
  if (profiler) {
    const { profile } = await profiler.send('Profiler.stop');
    await writeFile(path.join(output, 'cpu-profile.json'), JSON.stringify(profile));
  }
  const report = {
    phase,
    base,
    buildEntry: await page.locator('script[type="module"][src]').first().getAttribute('src'),
    renderer,
    hardware: { platform: os.platform(), architecture: os.arch(), cpu: os.cpus()[0]?.model },
    readyMs,
    measurementStartsAfterCircuitPrewarm: true,
    profiling: !!profiler,
    featureChecks,
    stuntChecks,
    cinematicChecks,
    ...summary,
    finalState,
    captures,
    errors,
    stuntMilestones: telemetry ? 'captured' : 'not available before stunt phase',
  };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        phase,
        averageFps: report.averageFps,
        worstFrameMs: report.worstFrameMs,
        p95FrameMs: report.p95FrameMs,
        racingWorstFrameMs: report.racing.worstFrameMs,
        readyMs: report.readyMs,
        result: report.result,
        raceTime: report.raceTime,
        qualityHistory: report.qualityHistory,
        errors: report.errors,
        captures: report.captures,
      },
      null,
      2,
    ),
  );
  if (report.averageFps < 58)
    throw new Error(`Frame target missed: ${report.averageFps.toFixed(2)} FPS`);
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
} catch (error) {
  await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  const qa = await page.evaluate(() => window.__raceQA).catch(() => null);
  await writeFile(
    path.join(output, 'failure.json'),
    JSON.stringify({ errors, qa, error: String(error) }, null, 2),
  );
  console.error(JSON.stringify({ errors, qa }));
  throw error;
} finally {
  clearInterval(progressLog);
  await browser.close();
}
