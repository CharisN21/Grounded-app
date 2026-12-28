// App lock (Face ID through a virtual authenticator) and calendar reminders, against the production build.
// Runs as part of `npm run e2e` (after npm run build).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 4187;
const BASE = `http://localhost:${PORT}/`;
let failed = 0;
const ok = (name, v, extra = '') => {
  if (!v) failed++;
  console.log(`  ${v ? '✓' : '✗'} ${name} ${v ? '' : extra}`);
};
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('localhost') && r()));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ timezoneId: 'Africa/Nairobi', viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  // A check-in to hide.
  await page.goto(BASE + '#/today');
  await page.getByTestId('checkin-card').getByRole('radio', { name: 'Good' }).click();
  await page.waitForTimeout(400);

  // ── set up the lock ──
  await page.goto(BASE + '#/settings');
  const card = page.getByTestId('lock-card');
  await card.getByRole('button', { name: 'Set up the lock' }).click();
  const setup = page.getByTestId('lock-setup');
  await setup.getByLabel('New PIN').fill('12');
  await setup.getByLabel('PIN again').fill('12');
  await setup.getByRole('button', { name: 'Turn on the lock' }).click();
  ok('a PIN shorter than 4 digits is refused', (await setup.getByRole('alert').innerText()).includes('4 to 8'));
  await setup.getByLabel('New PIN').fill('2580');
  await setup.getByLabel('PIN again').fill('2581');
  await setup.getByRole('button', { name: 'Turn on the lock' }).click();
  ok('PINs that differ are refused', (await setup.getByRole('alert').innerText()).includes("don't match"));
  await setup.getByLabel('PIN again').fill('2580');
  ok('the device check is offered with the PIN', await setup.getByLabel(/Also unlock with/).isChecked());
  await setup.getByRole('button', { name: 'Turn on the lock' }).click();
  await page.getByTestId('lock-status').waitFor();
  ok('lock turns on with the device check and the PIN', (await page.getByTestId('lock-status').innerText()).includes('and your PIN'));
  const stored = await page.evaluate(() => localStorage.getItem('grounded:real:lock'));
  ok('only a passkey id, public key and PIN hash are kept, never the PIN', !!stored && !stored.includes('2580') && JSON.parse(stored).credId && JSON.parse(stored).publicKey);

  // ── reopening the app shows the lock, and the device check opens it ──
  await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: false });
  await page.reload();
  await page.getByTestId('lock-screen').waitFor();
  ok('reopening the app shows the lock screen', await page.getByTestId('lock-screen').isVisible());
  ok('nothing of the app can be read or reached behind it', (await page.getByRole('radio', { name: 'Good' }).count()) === 0 && (await page.getByRole('link', { name: 'Today' }).count()) === 0);
  await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: true });
  await page.getByTestId('lock-screen').getByRole('button', { name: /Unlock with/ }).click();
  await page.getByTestId('lock-screen').waitFor({ state: 'detached' });
  ok('Face ID (virtual authenticator) unlocks it', (await page.getByTestId('lock-screen').count()) === 0);

  // ── lock now, a sheet left open stays hidden, and the PIN works ──
  await page.goto(BASE + '#/today');
  await page.getByRole('button', { name: /Quick check-in/ }).first().click();
  await page.getByRole('dialog').first().waitFor();
  await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: false });
  await page.evaluate(() => window.dispatchEvent(new Event('grounded:lock-now')));
  await page.getByTestId('lock-screen').waitFor();
  ok('an open sheet is hidden from screen readers and taps while locked', (await page.getByRole('dialog').count()) === 1 && (await page.getByRole('dialog').getAttribute('aria-labelledby')) === 'lock-title');
  const pin = page.getByLabel(/enter your PIN/i);
  await pin.fill('1111');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByText('That PIN is not right.').waitFor();
  ok('a wrong PIN is refused', true);
  await pin.fill('2580');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByTestId('lock-screen').waitFor({ state: 'detached' });
  ok('the right PIN unlocks it, and the open sheet is still there', (await page.getByRole('dialog').count()) === 1);
  await page.keyboard.press('Escape');

  // ── going to the background covers the app and locks again ──
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  ok('the app switcher sees a plain cover, not entries', await page.locator('#lock-layer > div').waitFor().then(() => true, () => false));
  await page.evaluate(() => {
    sessionStorage.setItem('grounded:real:hidden-at', String(Date.now() - 2 * 60_000));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByTestId('lock-screen').waitFor();
  ok('back after more than a minute away, it is locked', true);
  await page.getByLabel(/enter your PIN/i).fill('2580');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByTestId('lock-screen').waitFor({ state: 'detached' });

  // ── calendar reminders ──
  await page.goto(BASE + '#/settings');
  const rem = page.getByTestId('phone-reminders');
  await rem.getByLabel('Afternoon check-in time').fill('');
  await page.waitForTimeout(300);
  let dl = page.waitForEvent('download');
  await rem.getByRole('button', { name: 'Add to my calendar' }).click();
  let file = await dl;
  let ics = readFileSync(await file.path(), 'utf8');
  ok('the calendar file downloads', file.suggestedFilename() === 'grounded-reminders.ics' && ics.startsWith('BEGIN:VCALENDAR'));
  ok('check-ins repeat daily; a cleared time is left out', (ics.match(/RRULE:FREQ=DAILY/g) || []).length === 2 && ics.includes('T073000') && !ics.includes('T130000'));
  ok('study topics from the plan are in it, with private titles', (ics.match(/SUMMARY:Study time/g) || []).length > 0 && !/SUMMARY:Study: /.test(ics) && !ics.includes('check-in'));
  await rem.getByLabel(/Private titles/).uncheck();
  await page.waitForTimeout(300);
  dl = page.waitForEvent('download');
  await rem.getByRole('button', { name: 'Add to my calendar' }).click();
  ics = readFileSync(await (await dl).path(), 'utf8');
  ok('with private titles off, alerts name the check-in and topic', ics.includes('SUMMARY:Morning check-in') && /SUMMARY:Study: /.test(ics));
  await page.reload();
  const kept = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('grounded'); r.onsuccess = () => { const g = r.result.transaction('profile').objectStore('profile').get('me'); g.onsuccess = () => res(g.result.calendar); }; }));
  ok('times and choices are kept after a reload', kept && kept.afternoon === '' && kept.morning === '07:30' && kept.privateTitles === false, JSON.stringify(kept));
  const lockAgain = page.getByTestId('lock-screen');
  if (await lockAgain.count()) {
    await page.getByLabel(/enter your PIN/i).fill('2580');
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  }

  // ── the Safari hand-off link carries the times ──
  const other = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await other.goto(BASE + '#/settings?cal=' + encodeURIComponent(JSON.stringify({ morning: '06:15', afternoon: '', evening: '21:00', study: '', studyMinutes: 30, privateTitles: true })));
  await other.getByTestId('cal-from-link').waitFor();
  const dl2 = other.waitForEvent('download');
  await other.getByTestId('phone-reminders').getByRole('button', { name: 'Add to my calendar' }).click();
  const ics2 = readFileSync(await (await dl2).path(), 'utf8');
  ok('a link from the Home Screen app brings its times to Safari', ics2.includes('T061500') && ics2.includes('T210000') && !ics2.includes('SUMMARY:Study'));

  // ── phone layout ──
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '#/settings');
  if (await page.getByTestId('lock-screen').count()) {
    await page.getByLabel(/enter your PIN/i).fill('2580');
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  }
  await page.getByTestId('phone-reminders').waitFor();
  ok('phone: settings fit the screen', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.evaluate(() => window.dispatchEvent(new Event('grounded:lock-now')));
  await page.getByTestId('lock-screen').waitFor();
  ok('phone: lock screen fits the screen', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByLabel(/enter your PIN/i).fill('2580');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();

  // ── turning it off ──
  await page.getByTestId('lock-card').getByRole('button', { name: 'Turn off' }).click();
  await page.getByTestId('lock-card').getByRole('button', { name: 'Turn the lock off?' }).click();
  await page.reload();
  await page.getByTestId('lock-card').getByRole('button', { name: 'Set up the lock' }).waitFor();
  ok('turned off, the app opens without a lock', (await page.getByTestId('lock-screen').count()) === 0);
  ok('no page errors', !errors.length, errors.join('; '));
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
