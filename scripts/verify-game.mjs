import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.GAME_URL || 'http://127.0.0.1:5180';
const phase = process.env.GAME_PHASE || 'phase0';
const output = path.resolve('qa/verification', phase);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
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
const captures = {};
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
  await page.goto(`${base}/?bench`, { waitUntil: 'networkidle' });
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  await page.evaluate(() => {
    const samples = [];
    window.__verificationFrames = samples;
    window.__verificationSpikes = [];
    window.__verificationQuality = [];
    let lastQuality = '';
    let last = performance.now();
    function measure(now) {
      if (!document.hidden) samples.push(now - last);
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
  await page.locator('#showcase').click();
  await page.locator('#start-lights:not([hidden])').waitFor({ timeout: 20000 });
  await capture('race-start');
  const telemetry = await page.evaluate(() => !!window.__raceQA?.stuntsAvailable);
  const stuntChecks = {};
  await Promise.all([
    (async () => {
      await page.waitForFunction(
        () => document.querySelector('#timer')?.textContent.startsWith('00:20'),
        null,
        { timeout: 60000 },
      );
      await capture('mid-corner');
    })(),
    (async () => {
      if (!telemetry) return;
      for (const milestone of ['ramp-takeoff', 'airborne', 'landing']) {
        await page.waitForFunction((name) => window.__raceQA?.stuntPhase === name, milestone, {
          timeout: 120000,
        });
        stuntChecks[milestone] = await page.evaluate(() => window.__raceQA);
        await capture(milestone);
      }
      if (stuntChecks.airborne.grounded !== 0 || !stuntChecks.landing.stunt.landings)
        throw new Error('Stunt telemetry does not match physical flight/landing');
    })(),
  ]);
  await page.locator('#modal:not([hidden])').waitFor({ timeout: 340000 });
  await capture('finish');
  const summary = await page.evaluate(() => {
    const frames = window.__verificationFrames.slice(120);
    const sum = frames.reduce((a, b) => a + b, 0);
    const sorted = [...frames].sort((a, b) => a - b);
    return {
      averageFps: (frames.length / sum) * 1000,
      worstFrameMs: Math.max(...frames),
      p95FrameMs: sorted[Math.floor(sorted.length * 0.95)],
      samples: frames.length,
      spikes: window.__verificationSpikes,
      qualityHistory: window.__verificationQuality,
      result: document.querySelector('#modal-title')?.textContent,
      raceTime: document.querySelector('#timer')?.textContent,
    };
  });
  const featureChecks = {};
  if (phase === 'phase2') {
    await page.locator('#restart').click();
    await page.locator('#skip-intro').click();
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
  const report = {
    phase,
    base,
    renderer,
    featureChecks,
    stuntChecks,
    ...summary,
    captures,
    errors,
    stuntMilestones: telemetry ? 'captured' : 'not available before stunt phase',
  };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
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
