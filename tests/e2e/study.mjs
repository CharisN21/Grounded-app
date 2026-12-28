// Weekly study, against the production build. Runs as part of `npm run e2e` (after npm run build).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 4183;
const BASE = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS;
// A sample JPEG for the "photos of notes" step. Defaults to the app's own artwork.
const PHOTO = process.env.PHOTO || join(process.cwd(), 'public/brand-art.jpg');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (name, v, extra = '') => {
  if (!v) failed++;
  console.log(`  ${v ? '✓' : '✗'} ${name} ${v ? '' : extra}`);
};
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('localhost') && r()));
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
try {
  const ctx = await browser.newContext({ timezoneId: 'Africa/Nairobi', viewport: { width: 1200, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => SHOTS && page.waitForTimeout(500).then(() => page.screenshot({ path: join(SHOTS, n + '.png'), fullPage: true }));
  const week = JSON.parse(readFileSync('public/weeks/week-01_2027-01-04_to_2027-01-10.json', 'utf8'));

  await page.goto(BASE + '#/today');
  await page.getByTestId('today-study').click();
  // The topic page loads the week file first, so wait for it rather than counting at once.
  await page.getByRole('heading', { name: week.topics[0].title }).waitFor().catch(() => {});
  ok('Today card opens the next topic', (await page.getByRole('heading', { name: week.topics[0].title }).count()) === 1);
  for (const box of await page.getByLabel('I can do this').all()) await box.check();
  await shot('learn');
  await page.getByRole('radio', { name: 'Test' }).click();
  await page.getByRole('button', { name: 'Start the test' }).click();
  for (let i = 0; i < 6; i++) {
    const right = week.topics[0].questions[i].answer;
    await page.locator(`[data-option="${i === 0 ? (right + 1) % 4 : right}"]`).click();
    if (i === 2) {
      await page.reload();
      ok('a half-finished test survives a reload', await page.getByText('question 3 of 6').waitFor().then(() => true, () => false));
    }
    if (i === 0) await shot('test');
    await page.getByRole('button', { name: i < 5 ? 'Next question' : 'See my score' }).click();
  }
  ok('test is scored', (await page.getByTestId('quiz-score').innerText()).trim() === '5 of 6');
  await page.getByRole('button', { name: 'Write notes' }).click();

  const area = page.getByLabel(`Notes on ${week.topics[0].title}`);
  await area.fill('PV = FV x (1+r)^n');
  await page.getByTestId('note-photos').setInputFiles([PHOTO, PHOTO]);
  await page.getByAltText('Photo 2 of your notes').waitFor();
  await page.goto(BASE + '#/learn?tab=week&topic=w01-averages&part=notes');
  await page.getByLabel(`Notes on ${week.topics[4].title}`).fill('The median resists outliers');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await page.getByTestId('note').waitFor();
  await page.goBack();
  ok('an unsaved draft in another topic is still there', (await area.inputValue()) === 'PV = FV x (1+r)^n');
  await page.getByTestId('note-photos').setInputFiles([PHOTO, PHOTO]);
  await page.getByAltText('Photo 2 of your notes').waitFor();
  await page.getByRole('button', { name: 'Save notes' }).click();
  await page.getByAltText('Page 2 of your handwritten notes').waitFor();
  await page.getByRole('button', { name: 'Check with Claude' }).click();
  await page.getByRole('button', { name: 'Copy the request' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  ok('the request holds the notes and facts', copied.includes('PV = FV x (1+r)^n') && copied.includes(week.topics[0].facts[0]));
  await page.getByLabel('Claude’s reply').fill('```json\n{"score":70,"corrections":[{"wrote":"<img src=x onerror=window.bad=1>","fix":"PV = FV ÷ (1+r)^n","why":"Divide to come back to today."}],"missing":["Compounding"],"corrected":"PV = FV ÷ (1+r)^n","next":"What if r is monthly?"}\n```');
  await page.getByRole('button', { name: 'Save the corrections' }).click();
  await page.getByText('Checked with Claude · 70%').waitFor();
  ok('corrections are shown as text', !(await page.evaluate(() => window.bad)) && (await page.getByText('Divide to come back to today.').count()) === 1);
  await shot('notes');

  await page.goto(BASE + '#/learn?tab=week&view=folder');
  await page.getByText('Your study folder').waitFor();
  await page.reload();
  ok('both topics keep their own work', await page.getByText('Financial Mathematics · 1 test · 1 note').waitFor().then(() => page.getByText('Statistics · 0 tests · 1 note').waitFor()).then(() => true, () => false));
  await shot('folder');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this week’s work' }).click()]);
  const md = readFileSync(await dl.path(), 'utf8');
  ok('week download has every topic’s work', md.includes('5 of 6') && md.includes('The median resists outliers') && md.includes('Correct: PV = FV ÷'));

  const two = { ...week, week: 2, start: '2027-01-11', end: '2027-01-17', label: 'Week 02 (11–17 January 2027)' };
  const f = join(tmpdir(), 'w2.json');
  writeFileSync(f, JSON.stringify(two));
  await page.getByTestId('week-file').setInputFiles(f);
  await page.getByText('Week 02 (11–17 January 2027) added').waitFor();
  ok('a new week is added beside the old one', await page.getByRole('button', { name: /^Open saved work/ }).nth(13).waitFor().then(() => true, () => false));
  writeFileSync(f, '{"app":"grounded"}');
  await page.getByTestId('week-file').setInputFiles(f);
  ok('a wrong file is refused', await page.getByText('This is not a Grounded week file.').waitFor().then(() => true));

  await page.goto(BASE + '#/learn?tab=week&view=sources');
  await page.getByLabel('Topic').selectOption(week.topics[4].title);
  await page.getByRole('button', { name: 'Add a source' }).click();
  await page.getByLabel('Name').fill('Lecture 4');
  await page.getByRole('textbox', { name: 'Paste the text' }).fill('My lecture text');
  await page.getByRole('button', { name: 'Save source' }).click();
  await page.goto(BASE + '#/learn?tab=week&view=now');
  await page.getByRole('radio', { name: 'My sources' }).last().click();
  ok('own source appears as a way to study', (await page.getByRole('button', { name: /Lecture 4/ }).count()) === 1);
  await page.getByRole('radio', { name: 'Any way' }).click();
  await shot('now');
  await page.getByRole('button', { name: /min · Read · / }).first().click();
  await page.getByRole('button', { name: 'Time it' }).first().click();
  ok('timed session is filled in from the topic', (await page.locator('[data-testid=learning-flow] input').first().inputValue()).length > 0);

  await page.goto(BASE + '#/learn?tab=week&view=progress');
  await page.getByText('By subject').waitFor();
  await shot('progress');
  await page.setViewportSize({ width: 360, height: 740 });
  for (const h of ['view=now', 'view=topics', 'view=sources', 'view=folder', 'view=progress', 'topic=w01-time-value&part=learn', 'topic=w01-time-value&part=notes', 'topic=w01-time-value&part=test', 'topic=w01-time-value&part=saved']) {
    await page.goto(BASE + '#/learn?tab=week&' + h);
    await page.waitForTimeout(250);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('phone: nothing cut off, ' + h, o <= 0, `${o}px`);
  }
  await page.goto(BASE + '#/today');
  await shot('today-phone');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForTimeout(800);
  await ctx.setOffline(true);
  await page.goto(BASE + '#/learn?tab=week&view=topics');
  await page.reload();
  ok('weekly study works offline', await page.getByText(week.topics[2].title).first().waitFor().then(() => true, () => false));
  ok('no page errors', !errors.length, errors.join('; '));
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
