// Run after npm run build:production with node --test test/auto-lock.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

test('side panel navigation cannot override the auto-lock time saved by a popup', async () => {
  const extension = fileURLToPath(new URL('../dist/extension', import.meta.url));
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.CHROME_BIN,
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
  });

  try {
    context.setDefaultTimeout(15000);
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const url = new URL('index.html?#/', worker.url()).href;
    const open = async route => {
      const page = await context.newPage();
      await page.goto(url + route);
      await page.waitForURL('**/wallet/create');
      return page;
    };
    const settings = async page => {
      await page.evaluate(() => { location.hash = '/settings'; });
      const input = page.locator('app-settings input');
      await input.waitFor();
      return input;
    };
    const popup = await open('popup');
    const save = async minutes => {
      const input = await settings(popup);
      await input.fill(String(minutes));
      await popup.locator('app-settings button.signup-button').click();
      await popup.waitForURL('**/wallet/create');
    };

    await save(60);
    const panel = await open('side');
    await save(1000);
    assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('setting')).setting.autoTimeout), 1000);
    const input = await settings(panel);
    assert.equal(await input.inputValue(), '1000');
    await input.fill('-1');
    assert.equal(await panel.locator('app-settings button.signup-button').isDisabled(), true);

    // Close the UI so navigation cannot change the simulated last activity.
    for (const page of context.pages()) {
      if (page.url().startsWith('chrome-extension:')) {
        await page.close();
      }
    }

    // Simulate an existing installation with an obsolete one-hour timer.
    await worker.evaluate(() => chrome.storage.local.set({ timeout: 60 * 60000 }));
    const check = async minutes => worker.evaluate(async elapsed => {
      await chrome.storage.local.set({ active: new Date(Date.now() - elapsed * 60000).toJSON() });
      await chrome.storage.session.set({ keys: { test: 'placeholder' } });
      await new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error('Auto-lock alarm did not fire')), 5000);
        const onAlarm = alarm => {
          if (alarm.name === 'periodic') {
            clearTimeout(deadline);
            chrome.alarms.onAlarm.removeListener(onAlarm);
            resolve();
          }
        };
        chrome.alarms.onAlarm.addListener(onAlarm);
        chrome.alarms.create('periodic', { when: Date.now() + 100 });
      });
      // Let the worker finish the asynchronous store reads after the alarm.
      await new Promise(resolve => setTimeout(resolve, 500));
      return !!(await chrome.storage.session.get('keys')).keys?.test;
    }, minutes);
    assert.equal(await check(120), true);
    assert.equal(await check(999), true);
    assert.equal(await check(1000), false);
  } finally {
    await context.close();
  }
});
