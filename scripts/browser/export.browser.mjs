import { readFile } from 'node:fs/promises';
import { button, choosePresenter, createVideo, expect, test } from './fixtures.mjs';

// A fixed duration makes timing reproducible, even on a machine without a microphone.
function silentWav(seconds) {
  const rate = 16_000;
  const size = seconds * rate * 2;
  const wav = Buffer.alloc(44 + size);
  wav.write('RIFF');
  wav.writeUInt32LE(36 + size, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(size, 40);
  return { name: 'quiet.wav', mimeType: 'audio/wav', buffer: wav };
}

async function redSquare(page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'red';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  });
  return { name: 'marker.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

test('a repeated word keeps its layer after a script edit, reload and local export', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');
  await choosePresenter(page);
  const dialog = page.getByRole('dialog');
  const script = 'Find the river. Cross the river at sunrise.';
  await createVideo(page, script);

  await page.getByRole('listitem', { name: 'Scene 1', exact: true }).getByLabel('Upload audio').setInputFiles(silentWav(4));
  await dialog.getByRole('radio', { name: /AI-generated/ }).check();
  await dialog.getByRole('checkbox').check();
  await button(dialog, 'Use this recording').click();
  await button(page, 'Media').click();
  await page.getByLabel('Upload pictures').setInputFiles(await redSquare(page));
  await button(page, 'marker.png').click();
  await button(page, 'Add to scene').click();
  await button(page, 'Layers').click();
  await button(page, 'Script words').click();

  for (const edge of [/^Show on:/, /^Hide after:/]) {
    await button(page, edge).click();
    await button(page, /^river, word 6,/).click();
  }
  const start = page.locator('#ed-time-from');
  await expect(start).toHaveAttribute('aria-valuenow', '6');
  await start.press('Enter');
  await page.getByLabel('Script for scene 1', { exact: true }).fill('Start early. Pack a compass. ' + script);
  await button(page, 'Select marker.png').click();
  await expect(start).toHaveAttribute('aria-valuenow', '11');
  await button(page, /Save now/).click();
  await page.reload();
  await button(page, 'Layers').click();
  await button(page, 'Select marker.png').click();
  await expect(start).toHaveAttribute('aria-valuenow', '11');
  await expect(page.locator('#ed-time-to')).toHaveAttribute('aria-valuenow', '11');

  await button(page, 'Generate').click();
  await button(dialog, 'Generate 1 scene').click();
  await button(dialog, 'Export video').click();
  await expect(button(dialog, 'Download')).toBeVisible({ timeout: 30_000 });
  const downloading = page.waitForEvent('download');
  await button(dialog, 'Download').click();
  const download = await downloading;
  expect(await download.failure()).toBeNull();
  // The recorder prefers MP4 when supported. Check the actual container against the filename.
  const header = (await readFile(await download.path())).subarray(0, 8);
  expect(header).toHaveLength(8);
  if (header.toString('ascii', 4, 8) === 'ftyp') {
    expect(download.suggestedFilename()).toMatch(/\.mp4$/);
  } else {
    expect(header.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    expect(download.suggestedFilename()).toMatch(/\.webm$/);
  }
  await button(dialog, 'Close').click();
  await button(page, 'Project menu').click();
  const captions = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: /Export captions/ }).click();
  const file = await captions;
  expect(file.suggestedFilename()).toMatch(/\.srt$/);
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  expect(text).toContain('00:00:04,000');
  expect(text).toContain('Cross the river at sunrise.');

  await page.goto('./#/videos');
  const preview = page.locator('.lc-art video');
  await expect.poll(() => preview.evaluate((video) => video.readyState)).toBeGreaterThanOrEqual(1);
  // Retain the removed thumbnail to check it releases its media on navigation.
  const thumbnail = await preview.elementHandle();
  await page.locator('a[href^="#/watch/"]').first().click();
  await expect(page).toHaveURL(/#\/watch\//);
  await expect.poll(() => thumbnail.evaluate((video) => video.readyState)).toBe(0);

  // Sample each occurrence of "river" and the final word in the saved video.
  const player = page.locator('video[controls]');
  await expect.poll(() => player.evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(2);
  const marker = await player.evaluate(async (video) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const frames = [];
    for (const time of [2.35, 3.19, 3.75]) {
      const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
      video.currentTime = time;
      await seeked;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const [r, g, b] = ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
      frames.push(r > 190 && g < 70 && b < 70);
    }
    return frames;
  });
  expect(marker).toEqual([false, true, false]);
});

test('both timing handles work on a single letter and a shorter scene flags the missing cue', async ({ page }) => {
  await page.goto('./');
  await createVideo(page, 'Only a few words here today.\n\nLast.');
  await button(page, 'Elements').click();
  await button(page, 'Title').click();
  await expect(page.locator('.ed-size')).toBeVisible();
  await expect.poll(async () => {
    const frame = await page.locator('.ed-frame').boundingBox();
    const label = await page.locator('.ed-size').boundingBox();
    return label.y - (frame.y + frame.height);
  }).toBeGreaterThanOrEqual(0);
  await button(page, 'Script words').click();
  for (const edge of [/^Show on:/, /^Hide after:/]) {
    await button(page, edge).click();
    await button(page, /^a, word 2,/).click();
  }

  const start = page.getByRole('slider', { name: 'Title appears' });
  const end = page.getByRole('slider', { name: 'Title disappears' });
  await expect.poll(async () => {
    const [a, b] = await Promise.all([start.boundingBox(), end.boundingBox()]);
    return b.x - a.x;
  }).toBeGreaterThanOrEqual(24);
  await end.dragTo(page.locator('[data-word="4"]'));
  await expect(end).toHaveAttribute('aria-valuenow', '5');
  await start.press('ArrowRight');
  await expect(start).toHaveAttribute('aria-valuenow', '3');

  await button(page, 'Apply to all').click();
  await page.getByLabel('Script for scene 2', { exact: true }).click();
  await button(page, 'Layers').click();
  await button(page, 'Select Title').click();
  await expect(button(page, /^Show on: Pick a new word/)).toBeVisible();
});
