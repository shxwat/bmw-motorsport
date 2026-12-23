import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const base = process.env.GAME_URL || 'http://127.0.0.1:5183';
const browser = await chromium.launch({
  channel: process.env.GAME_BROWSER_CHANNEL,
  args: ['--enable-gpu', '--use-angle=metal'],
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.location().url + ' ' + message.text());
  });
  const model = page.waitForResponse((response) => new URL(response.url()).pathname === '/car.glb');
  await page.goto(new URL('/studio.html', base).href, { waitUntil: 'networkidle' });
  assert.ok((await model).ok(), 'The studio model must load');
  await page.locator('#stage canvas').waitFor();

  await page.keyboard.press('2');
  assert.equal(await page.locator('.btn-preset.active').getAttribute('id'), 'preset-sapphireblack');
  const lights = page.locator('#btn-headlights');
  const previous = await lights.getAttribute('class');
  await page.keyboard.press('h');
  assert.notEqual(await lights.getAttribute('class'), previous);

  await page.keyboard.press('e');
  assert.equal(await page.locator('#status-val').innerText(), 'Disassembled View');
  await page.keyboard.press('e');
  assert.equal(await page.locator('#status-val').innerText(), 'Idle');
  assert.deepEqual(errors, []);
  console.log('Studio model request, paint, lights and disassembly controls passed.');
} finally {
  await browser.close();
}
