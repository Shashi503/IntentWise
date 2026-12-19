// Run against Vite --mode emulator and the demo-intentwise Auth + RTDB emulators.
// Only the Android credential picker is mocked. The browser uses the Auth emulator popup.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');

const origin = 'http://127.0.0.1:5183';
const sub = randomUUID();
const email = sub + '@example.test';
const token = JSON.stringify({ sub, email, email_verified: true });
const started = '2026-09-01T10:00:00.000Z';
const guest = {
  'intent-kanban-v1': {
    categories: [{ id: 'work', name: 'Work' }],
    tasks: [{ id: 'plan', title: 'Offline task', categoryId: 'work', status: 'todo', createdAt: started }],
  },
  'intent-time-blocks-v2': [{
    id: 'first', taskId: 'plan', intent: 'Offline intent', currentSituation: 'On phone',
    startTime: started, endTime: null, durationMinutes: null, executionScore: null,
    whatHappened: '', lostPointsReason: '',
  }],
};

const button = (page, name) => page.getByRole('button', { name, exact: true });
const account = page => page.locator('.account-trigger');
const synced = page => page.locator('.account-trigger[title="Synced"]').waitFor();
const close = page => button(page, 'Close account').click();
const block = page => page.locator('.block h3').getByText('Offline intent', { exact: true });
const task = (page, title) => page.getByText(title, { exact: true });
const messages = page => page.evaluate(() => JSON.parse(sessionStorage.androidMessages));

async function addTask(page, title) {
  const field = page.getByPlaceholder('Add to Work', { exact: true }).first();
  await field.fill(title);
  await field.press('Enter');
}

async function test() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const phone = await browser.newPage({
      isMobile: true, hasTouch: true, viewport: { width: 360, height: 820 },
    });
    const desktop = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    const errors = [];
    for (const page of [phone, desktop]) {
      page.setDefaultTimeout(12000);
      page.on('pageerror', e => errors.push(e.message));
      await page.context().route('**/*', route => {
        const { hostname, protocol } = new URL(route.request().url());
        if (hostname === '127.0.0.1') return route.continue();
        // Firebase loads the Google API browser script before opening its local emulator popup.
        if (page === desktop && protocol === 'https:' && hostname === 'apis.google.com'
          && route.request().resourceType() === 'script') return route.continue();
        return route.abort();
      });
    }

    await phone.addInitScript(({ origin, guest, token }) => {
      if (window !== window.top || location.origin !== origin) return;
      // Initialize the previous APK's two storage keys just once. Reloading
      // must not hide accidental deletions or trigger another credential prompt.
      if (!sessionStorage.androidMessages) {
        for (const [key, value] of Object.entries(guest)) localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.androidMessages = '[]';
      }
      window.IntentWiseNative = {
        postMessage(message) {
          sessionStorage.androidMessages = JSON.stringify([...JSON.parse(sessionStorage.androidMessages), message]);
          if (message === 'signIn') {
            const count = JSON.parse(sessionStorage.androidMessages).length;
            const response = count === 1 ? { error: 'cancelled' }
              : count === 2 ? { error: 'no-account' } : { token };
            setTimeout(() => window.IntentWiseNative.onmessage({ data: JSON.stringify(response) }), 0);
          }
        },
      };
    }, { origin, guest, token });

    await phone.goto(origin);
    await block(phone).waitFor();
    await account(phone).click();
    const signIn = button(phone, 'Sign in with Google');
    await signIn.click();
    await phone.getByText(/Sign-in cancelled/).waitFor();
    await signIn.click();
    await phone.getByText(/Add a Google account/).waitFor();
    await signIn.click();
    await synced(phone);
    await phone.getByText(email, { exact: true }).waitFor();
    assert.deepEqual(await messages(phone), ['signIn', 'signIn', 'signIn']);
    assert.equal(phone.context().pages().length, 1);
    assert.equal(await block(phone).count(), 0);

    await desktop.goto(origin);
    await account(desktop).click();
    const [popup] = await Promise.all([
      desktop.waitForEvent('popup'), button(desktop, 'Sign in with Google').click(),
    ]);
    await popup.waitForURL('http://127.0.0.1:9099/**');
    await popup.getByText(email, { exact: true }).click();
    await synced(desktop);
    await close(desktop);
    await desktop.getByText('Begin with an intent.').waitFor();
    assert.equal(await block(desktop).count(), 0, 'guest records uploaded without consent');

    await button(phone, 'Copy to my account').click();
    await synced(phone);
    await close(phone);
    await block(desktop).waitFor();
    await task(desktop, 'Offline task').waitFor();
    console.log('Android bridge, browser login and explicit guest import passed');

    await button(phone, 'Board').click();
    await addTask(desktop, 'From laptop');
    await task(phone, 'From laptop').waitFor();
    await addTask(phone, 'From phone');
    await task(desktop, 'From phone').waitFor();
    await synced(phone);
    await phone.reload();
    await synced(phone);
    await block(phone).waitFor();
    assert.deepEqual(await messages(phone), ['signIn', 'signIn', 'signIn'], 'reload requested another token');
    await button(phone, 'Board').click();
    await task(phone, 'From laptop').waitFor();
    await task(phone, 'From phone').waitFor();
    await account(phone).click();
    await phone.getByText(email, { exact: true }).waitFor();
    assert.equal(await button(phone, 'Copy to my account').count(), 0);
    console.log('Two-way live sync and restored Android session passed');

    await button(phone, 'Sign out').click();
    await button(phone, 'Account and backups').waitFor();
    await block(phone).waitFor();
    assert.deepEqual(await messages(phone), ['signIn', 'signIn', 'signIn', 'signOut']);
    await phone.reload();
    await button(phone, 'Account and backups').waitFor();
    await button(phone, 'Board').click();
    await task(phone, 'Offline task').waitFor();
    assert.equal(await task(phone, 'From laptop').count(), 0);
    assert.equal(await task(phone, 'From phone').count(), 0);
    for (const [key, value] of Object.entries(guest)) {
      assert.deepEqual(await phone.evaluate(k => JSON.parse(localStorage.getItem(k)), key), value);
    }
    await synced(desktop);
    await task(desktop, 'From phone').waitFor();
    assert.deepEqual(errors, []);
    console.log('Android credential clearing, device-local sign-out and guest isolation passed');
  } finally {
    await browser.close();
  }
}

test().catch(error => { console.error(error); process.exitCode = 1; });
