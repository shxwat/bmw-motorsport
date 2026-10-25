import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// Real gameplay only. Record separately from every performance benchmark.
const output = path.resolve(process.env.DEMO_DIR || 'qa/demo/cinematics');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const started = performance.now();
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: path.join(output, 'raw'), size: { width: 1440, height: 900 } },
});
const video = page.video(),
  cues = [],
  errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const source = path.join(output, 'gameplay.webm');
let buildEntry;
try {
  await page.goto(`${process.env.GAME_URL || 'http://127.0.0.1:5183'}/?bench`);
  await page.locator('#showcase:enabled').waitFor({ timeout: 60000 });
  buildEntry = await page.locator('script[type="module"][src]').first().getAttribute('src');
  await page.addStyleTag({ content: '#bench {display:none}' });
  await page.locator('[data-race-mode="stunt"]').click();
  await page.locator('#showcase').click();
  await page.locator('#skip-intro').click();
  const seen = [];
  while (cues.length < 3 || !cues.some((cue) => cue.name.includes('barrel'))) {
    const handle = await page.waitForFunction(
      (seen) => {
        const q = window.__raceQA;
        if (q?.mode === 'finished') return { finished: true };
        if (
          q?.cinematicShot &&
          q.cinematicShot !== 'chase' &&
          !seen.includes(q.cinematicShot) &&
          q.stunt.cinematicRemaining < 0.85 &&
          q.stunt.cinematicRemaining > 0.4
        )
          return { name: q.cinematicShot };
        return false;
      },
      seen,
      { timeout: 180000 },
    );
    const observed = await handle.jsonValue();
    if (observed.finished) break;
    const name = observed.name;
    seen.push(name);
    cues.push({
      name,
      seconds: (performance.now() - started) / 1000,
      state: await page.evaluate(() => window.__raceQA),
    });
    await page.screenshot({ path: path.join(output, `${name}.png`) });
  }
  if (cues.length < 3 || !cues.some((cue) => cue.name.includes('barrel')))
    throw new Error(
      'The live run did not produce three distinct shots including a physical barrel',
    );
  await page.waitForTimeout(5500);
  await page.close();
  await video.saveAs(source);
} finally {
  await browser.close();
}
await writeFile(
  path.join(output, 'capture.json'),
  JSON.stringify({ buildEntry, cues, errors }, null, 2),
);
if (errors.length) throw new Error(errors.join('\n'));
const filters = cues.map(
  (cue, i) =>
    `[0:v]trim=start=${Math.max(0, cue.seconds - 1.5)}:duration=5,setpts=PTS-STARTPTS,fps=25[v${i}]`,
);
filters.push(cues.map((_, i) => `[v${i}]`).join('') + `concat=n=${cues.length}:v=1:a=0[out]`);
const clip = path.join(output, 'm-drive-cinematics.mp4');
const result = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-i',
    source,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[out]',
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
