// End-to-end acceptance tests against the production build (vite preview).
// Run: npm run build && npm run e2e
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || '';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${String(e?.message || e).split('\n').slice(0, 6).join('\n      ')}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('preview did not start')), 20000);
  server.stdout.on('data', (d) => String(d).includes('localhost') && (clearTimeout(t), res()));
});

const browser = await chromium.launch();
const nairobi = { timezoneId: 'Africa/Nairobi', locale: 'en-US' };

async function freshPage(opts = {}) {
  const ctx = await browser.newContext({ ...nairobi, viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('    [pageerror]', e.message));
  return { ctx, page };
}

async function dbCount(page, table) {
  return page.evaluate(
    (t) =>
      new Promise((res) => {
        const r = indexedDB.open('grounded');
        r.onsuccess = () => {
          const tx = r.result.transaction(t, 'readonly');
          const c = tx.objectStore(t).count();
          c.onsuccess = () => res(c.result);
        };
      }),
    table,
  );
}
async function dbAll(page, table) {
  return page.evaluate(
    (t) =>
      new Promise((res) => {
        const r = indexedDB.open('grounded');
        r.onsuccess = () => {
          const g = r.result.transaction(t, 'readonly').objectStore(t).getAll();
          g.onsuccess = () => res(g.result);
        };
      }),
    table,
  );
}

console.log('\nDATE AND TIME');
for (const [label, iso, expected] of [
  ['morning', '2026-12-18T08:15:00+03:00', 'Good morning, Charis.'],
  ['afternoon', '2026-12-18T13:00:00+03:00', 'Good afternoon, Charis.'],
  ['evening', '2026-12-18T21:40:00+03:00', 'Good evening, Charis.'],
  ['late night (evening)', '2026-12-19T02:00:00+03:00', 'Good evening, Charis.'],
]) {
  await test(`${label} greeting from the device clock`, async () => {
    const { ctx, page } = await freshPage();
    await ctx.clock.install({ time: new Date(iso) });
    await page.goto(BASE + '#/today');
    await page.getByTestId('greeting').waitFor();
    const g = await page.getByTestId('greeting').textContent();
    assert(g === expected, `got "${g}"`);
    await ctx.close();
  });
}

await test('date, day number, clock and time zone displayed; clock updates without refresh', async () => {
  const { ctx, page } = await freshPage();
  await ctx.clock.install({ time: new Date('2026-12-18T11:59:00+03:00') });
  await page.goto(BASE + '#/today');
  await page.getByTestId('greeting').waitFor();
  assert((await page.getByTestId('today-date').textContent()) === 'Friday, December 18, 2026.', 'date text');
  const dn = await page.getByTestId('day-number').textContent();
  assert(dn.includes('Day 1 of 14') && dn.includes('Africa/Nairobi'), `day line: ${dn}`);
  assert((await page.getByTestId('greeting').textContent()) === 'Good morning, Charis.', 'morning');
  await ctx.clock.runFor(90_000);
  await page.waitForFunction(() => document.querySelector('[data-testid=greeting]').textContent === 'Good afternoon, Charis.');
  assert((await page.getByTestId('clock').textContent()).startsWith('12:00'), 'clock updated');
  await ctx.clock.setSystemTime(new Date('2026-12-20T09:00:00+03:00'));
  await ctx.clock.runFor(31_000);
  await page.waitForFunction(() => document.querySelector('[data-testid=day-number]').textContent.includes('Day 3 of 14'));
  await ctx.close();
});

await test('after Dec 31 the app lands on the review and keeps records', async () => {
  const { ctx, page } = await freshPage();
  await ctx.clock.install({ time: new Date('2027-01-02T10:00:00+03:00') });
  await page.goto(BASE);
  await page.waitForURL(/#\/review/);
  await page.getByTestId('review-coverage').waitFor();
  await page.goto(BASE + '#/today');
  assert((await page.getByTestId('day-number').textContent()).includes('experiment is complete'), 'complete text');
  await ctx.close();
});

console.log('\nDATA, CHECK-INS AND PERSISTENCE');
const userDir = mkdtempSync(join(tmpdir(), 'grounded-e2e-'));
await test('check-in saves immediately, persists after refresh and after closing the browser', async () => {
  let ctx = await chromium.launchPersistentContext(userDir, { ...nairobi, viewport: { width: 1280, height: 900 } });
  let page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(BASE + '#/today');
  const card = page.getByTestId('checkin-card');
  await card.getByRole('radio', { name: 'Good' }).click();
  await card.getByRole('radio', { name: 'Focus' }).click();
  await card.getByRole('slider').fill('4');
  await page.getByTestId('spiritual-card').getByRole('radio', { name: 'Brief prayer or Scripture' }).click();
  await page.waitForTimeout(300);
  assert((await dbCount(page, 'checkIns')) === 1, 'exactly one check-in record for the day');
  await page.reload();
  await page.getByTestId('checkin-card').getByRole('radio', { name: 'Good', checked: true }).waitFor();
  await ctx.close();
  ctx = await chromium.launchPersistentContext(userDir, { ...nairobi, viewport: { width: 1280, height: 900 } });
  page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(BASE + '#/today');
  await page.getByTestId('checkin-card').getByRole('radio', { name: 'Good', checked: true }).waitFor();
  const rec = (await dbAll(page, 'checkIns'))[0];
  assert(rec.energy === 4 && rec.intention === 'focus' && rec.spiritualityStatus === 'brief', JSON.stringify(rec));
  assert(/^\d{4}-\d{2}-\d{2}$/.test(rec.localDate) && /T\d{2}:\d{2}.*\+03:00$/.test(rec.timestamp), 'local date + offset timestamp');
  await ctx.close();
});

await test('changing the device time zone does not move existing entries', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'grounded-tz-'));
  let ctx = await chromium.launchPersistentContext(dir, { ...nairobi });
  await ctx.clock.install({ time: new Date('2026-12-19T00:30:00+03:00') }); // still Dec 18 in UTC
  let page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(BASE + '#/today');
  await page.getByRole('button', { name: /Quick check-in/ }).first().click();
  await page.getByRole('dialog').getByRole('radio', { name: 'Tired' }).click();
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await page.waitForTimeout(300);
  const before = (await dbAll(page, 'emotionalEntries'))[0];
  assert(before.localDate === '2026-12-19', `stored ${before.localDate}`);
  await ctx.close();
  ctx = await chromium.launchPersistentContext(dir, { timezoneId: 'America/New_York', locale: 'en-US' });
  await ctx.clock.install({ time: new Date('2026-12-19T10:00:00-05:00') });
  page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(BASE + '#/reflect');
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  const after = (await dbAll(page, 'emotionalEntries'))[0];
  assert(after.localDate === '2026-12-19' && after.timestamp === before.timestamp, 'unchanged');
  assert((await page.locator('article', { hasText: 'Quick check-in' }).textContent()).includes('12:30 am'), 'shows recorded wall-clock time');
  await ctx.close();
  rmSync(dir, { recursive: true, force: true });
});

let backupPath = '';
const shared = await freshPage();
const { page } = shared;
await page.goto(BASE + '#/today');

console.log('\nEMOTIONAL MODULE');
await test('quick check-in twice on one day; both listed in Reflect', async () => {
  for (const mood of ['Anxious', 'Restless']) {
    await page.goto(BASE + '#/today');
    await page.getByRole('button', { name: /Quick check-in/ }).first().click();
    const d = page.getByRole('dialog');
    await d.getByRole('radio', { name: mood }).click();
    await d.getByRole('radio', { name: /^3 of 5/ }).click();
    await d.getByRole('checkbox', { name: 'Social comparison' }).click();
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await d.waitFor({ state: 'detached' });
  }
  assert((await dbCount(page, 'emotionalEntries')) === 2, 'two entries');
  await page.goto(BASE + '#/reflect');
  await page.locator('article', { hasText: 'Quick check-in' }).nth(1).waitFor();
  assert((await page.locator('article', { hasText: 'Quick check-in' }).count()) === 2, 'two cards');
});

await test('detailed entry: save for later, resume from Today, then save', async () => {
  await page.goto(BASE + '#/today');
  await page.getByRole('button', { name: /Detailed reflection/ }).first().click();
  await page.getByLabel('1. What happened?').fill('Got a lower mark than expected.');
  await page.getByRole('checkbox', { name: 'Academic disappointment' }).click();
  await page.getByRole('button', { name: 'Save for later' }).click();
  await page.getByRole('button', { name: 'Continue your reflection' }).click();
  assert((await page.getByLabel('1. What happened?').inputValue()) === 'Got a lower mark than expected.', 'draft restored');
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('radio', { name: 'Frustrated' }).click();
  await page.getByLabel('3. What thoughts were going through my mind?').fill('I am behind everyone.');
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('checkbox', { name: 'Excessive scrolling' }).click();
  await page.getByRole('checkbox', { name: 'Walk outside' }).click();
  await page.getByRole('radio', { name: 'Helped considerably' }).click();
  await page.getByRole('radio', { name: '10–30 minutes' }).click();
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByLabel('8. What do I need right now?').fill('Rest and a plan.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(300);
  assert(!(await page.getByRole('button', { name: 'Continue your reflection' }).isVisible()), 'draft cleared');
  const e = (await dbAll(page, 'emotionalEntries')).find((x) => x.entryType === 'detailed');
  assert(e && e.thoughts === 'I am behind everyone.' && e.urgeCategories[0] === 'scrolling' && e.responseEffectiveness === 'considerably', JSON.stringify(e));
});

await test('PAUSE protocol: five stages, breathing guide, outcome recorded', async () => {
  await page.goto(BASE + '#/today');
  await page.getByTestId('pause-button').click();
  await page.getByText("Let's pause for a moment.").waitFor();
  await page.getByRole('button', { name: /I've paused/ }).click();
  await page.getByRole('radio', { name: 'Overwhelmed' }).click();
  await page.getByRole('radio', { name: /^4 of 5/ }).click();
  await page.getByRole('radio', { name: 'Unstructured time' }).click();
  await page.getByLabel('What am I trying to escape?').fill('The assignment');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByText('Breathe in').first().waitFor();
  await page.getByRole('button', { name: /Pause guide/ }).click();
  await page.getByRole('radio', { name: '5 things I can see' }).click();
  await page.getByLabel('Thing 1').fill('Green mug');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('checkbox', { name: 'Walk outside' }).click();
  await page.getByRole('checkbox', { name: 'Pray' }).click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('What is one small thing you can return to now?').fill('Open my notes for 5 minutes');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('radio', { name: /^2 of 5/ }).click();
  await page.getByRole('radio', { name: 'Fully settled for now' }).click();
  await page.getByRole('radio', { name: 'Under 10 minutes' }).click();
  await page.getByRole('button', { name: 'Save & finish' }).click();
  await page.waitForTimeout(300);
  const p = (await dbAll(page, 'pauseSessions'))[0];
  assert(p.intensityBefore === 4 && p.intensityAfter === 2 && p.recoveryStatus === 'settled' && p.selectedAlternativeAction.length === 2 && p.selectedGroundingExercise === 'five_senses' && p.completedStage === 5, JSON.stringify(p));
});

await test('PAUSE closed part-way can still be saved', async () => {
  await page.getByTestId('pause-button').click();
  await page.getByRole('button', { name: /I've paused/ }).click();
  await page.getByRole('radio', { name: 'Lonely' }).click();
  await page.getByRole('button', { name: 'Close PAUSE' }).click();
  await page.getByRole('button', { name: 'Save and close' }).click();
  await page.waitForTimeout(300);
  assert((await dbCount(page, 'pauseSessions')) === 2, 'partial saved');
});

await test('Return, don\'t restart: recovery entry without explicit details; no streaks or failure language', async () => {
  await page.goto(BASE + '#/reflect');
  await page.getByRole('button', { name: 'Return after a setback' }).click();
  await page.getByText("A setback does not erase everything you've practised.").waitFor();
  await page.getByRole('checkbox', { name: 'Excessive scrolling' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /Next/ }).click();
  await page.getByLabel('One protective change').fill('Phone outside the bedroom');
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByLabel('One small action to resume my day').fill('Shower then read');
  await page.getByRole('button', { name: 'Save & continue my day' }).click();
  await page.waitForTimeout(300);
  const r = (await dbAll(page, 'emotionalEntries')).find((x) => x.entryType === 'recovery');
  assert(r && r.protectiveChange === 'Phone outside the bedroom', 'recovery saved');
  const body = (await page.locator('body').textContent()).toLowerCase();
  for (const bad of ['streak', 'you failed', 'failure', 'reset']) assert(!body.includes(bad), `found "${bad}"`);
});

await test('entries can be edited and deleted', async () => {
  await page.goto(BASE + '#/reflect');
  const card = page.locator('article', { hasText: 'Quick check-in' }).first();
  await card.getByRole('button', { name: /Edit/ }).click();
  await page.getByLabel('Comment').fill('Edited comment');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await page.getByText('Edited comment').waitFor();
  const n = await dbCount(page, 'emotionalEntries');
  const del = page.locator('article', { hasText: 'Edited comment' }).getByRole('button', { name: /Delete/ });
  await del.click();
  await page.locator('article', { hasText: 'Edited comment' }).getByRole('button', { name: 'Delete?' }).click();
  await page.waitForTimeout(300);
  assert((await dbCount(page, 'emotionalEntries')) === n - 1, 'deleted');
});

await test('evening reflection saves and updates the overview', async () => {
  await page.goto(BASE + '#/today');
  await page.getByTestId('overview').getByRole('button', { name: /Reflect/ }).click();
  await page.getByLabel("Something I'm grateful for").fill('A calm walk');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByTestId('overview').getByText('Done').waitFor();
  assert(!(await page.getByTestId('overview').textContent()).toLowerCase().includes('fail'), 'neutral');
});

console.log('\nLEARNING');
await test('timer runs, pauses without advancing, resumes, and session saves with active recall', async () => {
  await page.clock.install();
  await page.goto(BASE + '#/today');
  await page.getByRole('button', { name: /Start learning/ }).click();
  await page.getByLabel('1. What am I learning?').fill('Bond pricing');
  await page.getByLabel('2. What question do I want to answer?').fill('Why do bond prices fall when rates rise?');
  await page.getByRole('tab', { name: 'Academic' }).click();
  await page.getByRole('radio', { name: 'Financial Mathematics' }).click();
  await page.getByRole('radio', { name: '5 min' }).click();
  await page.getByTestId('start-timer').click();
  await page.clock.runFor(65_000);
  const t1 = await page.getByTestId('timer').textContent();
  assert(t1 === '01:05', `timer ${t1}`);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(30_000);
  assert((await page.getByTestId('timer').textContent()) === '01:05', 'paused');
  // survives a refresh mid-session
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(4 * 60_000);
  await page.getByText("Time's up").waitFor();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByLabel('What are three things I learned?').fill('Inverse relation\nDuration\nConvexity');
  await page.getByLabel('Can I explain it in my own words?').fill('Fixed coupons look worse when new bonds pay more.');
  await page.getByRole('button', { name: 'Continue' }).click();
  const g = page.getByRole('radiogroup', { name: 'Focus' });
  await g.getByRole('radio', { name: /^4 of 5/ }).click();
  await page.getByRole('radiogroup', { name: 'Natural interest' }).getByRole('radio', { name: /^5 of 5/ }).click();
  await page.getByRole('button', { name: 'Save session' }).click();
  await page.waitForTimeout(300);
  const s = (await dbAll(page, 'learningSessions'))[0];
  assert(s.completed === true && s.duration === 5 && s.focusRating === 4 && s.category === 'academic' && s.learningSummary.includes('Duration'), JSON.stringify(s));
});

await test('an interrupted session saves as partial, without penalty', async () => {
  await page.goto(BASE + '#/learn');
  await page.getByTestId('start-session').click();
  await page.getByLabel('1. What am I learning?').fill('Bretton Woods');
  await page.getByRole('tab', { name: 'Independent' }).click();
  await page.getByRole('radio', { name: 'History' }).click();
  await page.getByRole('radio', { name: '20 min' }).click();
  await page.getByTestId('start-timer').click();
  await page.clock.runFor(3 * 60_000);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save session' }).click();
  await page.waitForTimeout(300);
  const s = (await dbAll(page, 'learningSessions')).find((x) => x.subject === 'History');
  assert(s.completed === false && s.duration === 3, JSON.stringify(s));
});

await test('journal filters, search, edit, follow-up question, revision mark, library link', async () => {
  await page.goto(BASE + '#/learn?tab=journal');
  await page.getByRole('tab', { name: 'Journal' }).click();
  await page.getByRole('tab', { name: 'Academic' }).click();
  assert((await page.locator('ul li button', { hasText: 'Bond pricing' }).count()) === 1 && (await page.locator('ul li button', { hasText: 'Bretton' }).count()) === 0, 'academic filter');
  await page.getByRole('tab', { name: 'Independent' }).click();
  assert((await page.locator('ul li button', { hasText: 'Bretton' }).count()) === 1, 'independent filter');
  await page.getByRole('tab', { name: 'All' }).click();
  await page.getByLabel('Search learning journal').fill('bond');
  assert((await page.locator('ul li button', { hasText: 'Bretton' }).count()) === 0, 'search');
  await page.locator('ul li button', { hasText: 'Bond pricing' }).click();
  await page.getByLabel('Follow-up question', { exact: true }).fill('What is convexity?');
  await page.getByRole('button', { name: 'Add follow-up question' }).click();
  await page.getByLabel('Mark for later revision').check();
  await page.getByRole('button', { name: 'Add question to library' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(300);
  const s = (await dbAll(page, 'learningSessions')).find((x) => x.topic === 'Bond pricing');
  assert(s.followUpQuestions[0] === 'What is convexity?' && s.markedForRevision, 'edited');
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByText('Why do bond prices fall when rates rise?').waitFor();
});

console.log('\nINSIGHTS AND REVIEW');
await test('insights use real data and flag small samples / insufficient data', async () => {
  await page.goto(BASE + '#/insights');
  await page.getByTestId('coverage').waitFor();
  const cov = await page.getByTestId('coverage').textContent();
  assert(cov.includes('entries recorded on 1 of 14 days'), cov);
  assert((await page.getByText('early data, interpret gently').count()) > 0, 'small-sample note');
  assert((await page.getByTestId('insufficient').count()) >= 2, 'insufficient comparisons');
  await page.getByText('Most common triggers').waitFor();
  await page.getByText('Social comparison').first().waitFor();
});

await test('empty dataset shows a helpful empty state', async () => {
  const { ctx, page: p2 } = await freshPage();
  await p2.goto(BASE + '#/insights');
  await p2.getByText('No entries in this range yet').waitFor();
  await p2.goto(BASE + '#/review');
  assert((await p2.getByTestId('review-coverage').textContent()).includes('0 of 14'), 'review coverage');
  await p2.getByText('Not enough entries to say anything yet.').first().waitFor({ state: 'attached' }).catch(() => {});
  const vals = await p2.locator('textarea').evaluateAll((xs) => xs.map((x) => x.value).join('\n'));
  assert(vals.includes('Not enough entries'), 'summary says not enough');
  await ctx.close();
});

await test('review shows coverage, saves answers, exports Markdown, JSON and CSVs', async () => {
  await page.goto(BASE + '#/today');
  await page.getByTestId('checkin-card').getByRole('radio', { name: 'Good' }).click();
  await page.waitForTimeout(300);
  await page.goto(BASE + '#/review');
  assert((await page.getByTestId('review-coverage').textContent()).includes('1 of 14 days'), 'coverage');
  await page.getByLabel('What surprised me about myself?').fill('Short sessions work.');
  await page.waitForTimeout(900);
  await page.reload();
  assert((await page.getByLabel('What surprised me about myself?').inputValue()) === 'Short sessions work.', 'answer persisted');

  const grab = async (testId) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
    const path = await dl.path();
    return { name: dl.suggestedFilename(), text: readFileSync(path, 'utf8'), path };
  };
  const md = await grab('export-md');
  assert(md.name.endsWith('.md') && md.text.includes('Data-supported observations') && md.text.includes('Short sessions work.') && md.text.includes('1 of 14 days'), 'markdown');
  const json = await grab('export-json');
  const b = JSON.parse(json.text);
  assert(b.app === 'grounded' && b.learningSessions.length === 2 && b.pauseSessions.length === 2, 'json');
  backupPath = json.path;
  const ci = await grab('export-csv-checkins');
  assert(ci.text.split('\r\n').length === 2 && ci.text.includes('Good'), 'checkins csv');
  const em = await grab('export-csv-emotional');
  assert(em.text.includes('pause') && em.text.includes('Social comparison') && em.text.includes('recovery'), 'emotional csv');
  const ln = await grab('export-csv-learning');
  assert(ln.text.includes('Financial Mathematics') && ln.text.includes('Bretton Woods'), 'learning csv');
  const sum = await page.locator('#s-learningPatterns').inputValue();
  assert(sum.includes('2 sessions'), `summary: ${sum}`);
});

await test('JSON import restores everything into a fresh browser', async () => {
  const { ctx, page: p2 } = await freshPage();
  await p2.goto(BASE + '#/settings');
  await p2.getByTestId('import-input').setInputFiles(backupPath);
  await p2.getByTestId('import-merge').click();
  await p2.getByText(/Restored \d+ records/).waitFor();
  assert((await dbCount(p2, 'learningSessions')) === 2 && (await dbCount(p2, 'pauseSessions')) === 2, 'restored');
  await ctx.close();
});

await test('demo mode uses a separate database and never touches real entries', async () => {
  const before = await dbCount(page, 'learningSessions');
  await page.goto(BASE + '#/settings');
  await page.getByRole('button', { name: 'Open demo mode' }).click();
  await page.getByText('Demo mode: sample data only').waitFor();
  await page.waitForTimeout(800);
  assert((await dbCount(page, 'learningSessions')) === before, 'real db untouched');
  await page.goto(BASE + '#/insights');
  await page.getByTestId('insight-cards').waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-insights-demo.png`, fullPage: true });
  await page.goto(BASE + '#/settings');
  await page.getByRole('button', { name: 'Return to my real journal' }).click();
  await page.waitForURL(/#\/today/);
  assert(!(await page.getByText('Demo mode: sample data only').isVisible()), 'left demo');
});

console.log('\nDESIGN AND ACCESSIBILITY');
await test('desktop sidebar navigation works', async () => {
  await page.goto(BASE + '#/today');
  for (const name of ['Reflect', 'Learn', 'Insights', 'Review', 'Today']) {
    await page.locator('aside').getByRole('link', { name, exact: true }).click();
    await page.waitForURL(new RegExp(`#/${name.toLowerCase()}`));
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-today.png`, fullPage: true });
});

await test('every form control has an accessible name', async () => {
  for (const route of ['today', 'reflect', 'learn', 'settings', 'review']) {
    await page.goto(BASE + '#/' + route);
    await page.waitForTimeout(250);
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('input:not([type=hidden]), textarea, select')].filter((el) => {
        const id = el.id;
        return !(el.getAttribute('aria-label') || (id && document.querySelector(`label[for="${id}"]`)) || el.closest('label'));
      }).length,
    );
    assert(unnamed === 0, `${unnamed} unnamed controls on ${route}`);
  }
});

const mobile = await browser.newContext({ ...devices['iPhone 13'], ...nairobi });
const m = await mobile.newPage();
await test('mobile: no horizontal overflow on any page or open sheet; bottom nav works by touch', async () => {
  await m.goto(BASE + '#/settings');
  await m.getByRole('button', { name: 'Open demo mode' }).tap();
  await m.getByText('Demo mode: sample data only').waitFor();
  await m.waitForTimeout(800);
  const check = async (label) => {
    const o = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(o <= 0, `${label} overflows by ${o}px`);
  };
  for (const name of ['Today', 'Reflect', 'Learn', 'Insights', 'Review']) {
    await m.locator('nav').last().getByRole('link', { name }).tap();
    await m.waitForURL(new RegExp(`#/${name.toLowerCase()}`));
    await m.waitForTimeout(400);
    await check(name);
    if (SHOTS) await m.screenshot({ path: `${SHOTS}/mobile-${name.toLowerCase()}.png`, fullPage: name !== 'Today' ? false : true });
  }
  await m.locator('nav').last().getByRole('link', { name: 'Today' }).tap();
  await m.getByRole('button', { name: /Quick check-in/ }).first().tap();
  await check('quick sheet');
  if (SHOTS) await m.screenshot({ path: `${SHOTS}/mobile-quick-sheet.png` });
  await m.getByRole('button', { name: 'Close' }).tap();
  await m.getByTestId('pause-button').tap();
  await m.getByRole('button', { name: /I've paused/ }).tap();
  await m.getByRole('button', { name: /Continue/ }).tap();
  await check('pause');
  if (SHOTS) await m.screenshot({ path: `${SHOTS}/mobile-pause-breathing.png` });
  await m.getByRole('button', { name: 'Close PAUSE' }).tap();
  await m.goto(BASE + '#/learn?start=1');
  await check('learning setup');
});
await mobile.close();

await test('dark mode applies from settings', async () => {
  await page.goto(BASE + '#/settings');
  await page.getByRole('tab', { name: 'Dark' }).click();
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  if (SHOTS) {
    await page.goto(BASE + '#/today');
    await page.screenshot({ path: `${SHOTS}/desktop-today-dark.png` });
    await page.goto(BASE + '#/settings');
  }
  await page.getByRole('tab', { name: 'Light' }).click();
});

console.log('\nPWA AND DEPLOYMENT');
await test('manifest, service worker, and offline reload work', async () => {
  const { ctx, page: p } = await freshPage();
  await p.goto(BASE);
  const manifest = await (await p.request.get(BASE + 'manifest.webmanifest')).json();
  assert(manifest.name === 'Grounded' && manifest.icons.length === 3 && manifest.display === 'standalone', 'manifest');
  await p.waitForFunction(async () => (await navigator.serviceWorker.ready) && !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(async () => {
    await p.reload();
    await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  });
  await ctx.setOffline(true);
  await p.reload();
  await p.getByTestId('greeting').waitFor({ timeout: 10000 });
  await p.goto(BASE + '#/insights');
  await p.getByText('Insights', { exact: true }).first().waitFor();
  await ctx.close();
});

await test('built output contains no secrets or third-party trackers', async () => {
  const { execSync } = await import('node:child_process');
  const hits = execSync(`grep -rEil "service_role|sk_live|api[_-]?key|google-analytics|gtag\\(|segment\\.com|mixpanel|hotjar" dist || true`).toString().trim();
  assert(!hits, `found: ${hits}`);
});

await shared.ctx.close();
await browser.close();
server.kill();
rmSync(userDir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('Failed:\n - ' + failures.join('\n - '));
  process.exit(1);
}
process.exit(0);
