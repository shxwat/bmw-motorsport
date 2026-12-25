import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// Record real gameplay separately: video encoding must not contaminate the FPS benchmark.
const output = path.resolve(process.env.DEMO_DIR || 'qa/demo');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: [
    '--enable-gpu',
    ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : []),
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
const started = performance.now();
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: path.join(output, 'raw'), size: { width: 1440, height: 900 } },
});
const video = page.video();
const source = path.join(output, 'stunt-run.webm');
let cue;
try {
  await page.goto(
    `${process.env.GAME_URL || 'http://127.0.0.1:5183'}/?bench&track=alpine&mode=stunt`,
  );
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  await page.addStyleTag({ content: '#bench { display: none; }' });
  if (process.env.GAME_CAR) {
    await page.locator('#garage-tab').click();
    await page.locator(`[data-car-model="${process.env.GAME_CAR}"]`).click();
    await page.locator('#to-grid').click();
  }
  await page.locator('#showcase:enabled').waitFor();
  await page.locator('#showcase').click();
  await page.locator('#skip-intro').click();
  await page.waitForFunction(
    () =>
      window.__raceQA?.stunt?.ramp === 'barrel' &&
      window.__raceQA.stunt.rotation > 2 &&
      window.__raceQA.stunt.rotation < 5 &&
      window.__raceQA.stuntPhase === 'airborne',
    null,
    { timeout: 180000 },
  );
  cue = (performance.now() - started) / 1000;
  await writeFile(
    path.join(output, 'capture.json'),
    JSON.stringify({ cue, state: await page.evaluate(() => window.__raceQA) }, null, 2),
  );
  await page.waitForTimeout(7500);
  await page.close();
  await video.saveAs(source);
} finally {
  await browser.close();
}
if (cue === undefined) throw new Error('No live barrel roll was recorded');
const clip = path.join(output, 'm-drive-stunt-10s.mp4');
const result = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-ss',
    String(Math.max(0, cue - 3)),
    '-i',
    source,
    '-t',
    '10',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    clip,
  ],
  { encoding: 'utf8' },
);
if (result.status !== 0) throw new Error(result.stderr || result.error?.message);
console.log(clip);
