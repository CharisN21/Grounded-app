// Deep dive, against the production build. Runs as part of `npm run e2e` (after npm run build).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 4184;
const BASE = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (name, v, extra = '') => {
  if (!v) failed++;
  console.log(`  ${v ? '✓' : '✗'} ${name} ${v ? '' : extra}`);
};
const seen = (loc) => loc.first().waitFor().then(() => true, () => false);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('localhost') && r()));
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
try {
  const ctx = await browser.newContext({ timezoneId: 'Africa/Nairobi', viewport: { width: 1200, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date('2027-01-04T09:00:00+03:00') });
  const errors = [];
  page.on('pageerror', (e) => (errors.push(e.message), console.log('PAGE ERROR', e.message)));
  const shot = async (n) => SHOTS && (await page.clock.runFor(600), await page.screenshot({ path: join(SHOTS, n + '.png'), fullPage: true }));
  const week = JSON.parse(readFileSync('public/weeks/week-01_2027-01-04_to_2027-01-10.json', 'utf8'));
  const g = week.topics[0].deep;
  const next = page.getByTestId('deep-next');
  const timer = page.getByTestId('deep-timer');

  // set up
  await page.goto(BASE + '#/learn?tab=week&view=now');
  await page.getByTestId('deep-invite').click();
  const plan = page.getByTestId('deep-plan');
  ok('three hours in 45-minute bursts is the starting plan', (await seen(plan.getByText('Your 3 h'))) && (await plan.getByText('35 min to learn, then a 10-minute test').count()) === 2);
  await shot('deep-setup');
  await page.getByRole('radio', { name: '4 hours' }).click();
  await page.getByRole('radio', { name: '30 min' }).click();
  ok('time and burst length change the plan', (await seen(plan.getByText('Your 4 h'))) && (await plan.getByText('23 min to learn, then a 7-minute test').count()) === 4);
  await page.getByRole('radio', { name: 'Other' }).click();
  await page.getByRole('spinbutton').fill('7.5');
  ok('any length can be typed', await seen(plan.getByText('Your 7 h 30 min')));
  await page.getByRole('radio', { name: '3 hours' }).click();
  await page.getByRole('radio', { name: '45 min' }).click();
  await page.getByTestId('start-deep').click();

  // learn
  ok('the first burst says what to read and make', (await seen(page.getByText(g.blocks[0].read[1].look))) && (await seen(page.getByText(g.blocks[0].do))));
  await page.getByLabel(`Notes on ${g.blocks[0].title}`).fill('PV is FV divided by growth');
  await page.clock.runFor(60_000);
  ok('the clock counts down', /^3[34]:\d\d left/.test(await timer.innerText()), await timer.innerText());
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.reload();
  await page.clock.runFor(600_000);
  ok('a paused dive survives closing the app', /^3[34]:\d\d left · paused/.test(await timer.innerText()) && (await page.getByLabel(`Notes on ${g.blocks[0].title}`).inputValue()) === 'PV is FV divided by growth', await timer.innerText());
  await shot('deep-learn');
  await page.goto(BASE + '#/today');
  await shot('today');
  await page.getByTestId('today-deep').click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(35 * 60_000);
  ok('it says when time is up and waits for you', await seen(timer.getByText('Time’s up')).then(async (v) => v || (await timer.innerText()).includes('Time’s up')));

  // test
  await next.click();
  const q = page.getByTestId('deep-question').first();
  await q.getByRole('textbox').fill('164,683');
  ok('answers stay hidden until asked for', (await q.getByRole('checkbox').count()) === 0);
  await q.getByRole('button', { name: 'Compare with a good answer' }).click();
  for (const i of [0, 1, 2]) await q.getByRole('checkbox').nth(i).check();
  ok('points are counted', await seen(q.getByText('3 of 4 points')));
  await shot('deep-test');

  // break, second burst, break, write
  await next.click();
  ok('a break follows the test', (await seen(page.getByText('Take a real break'))) && /^(10:00|09:59)$/.test(await timer.innerText()), await timer.innerText());
  await shot('deep-break');
  await page.clock.runFor(600_000);
  await next.click();
  ok('the cycle goes on to the next part', await seen(page.getByRole('heading', { name: g.blocks[1].title })));
  await next.click();
  await next.click();
  await next.click();
  await page.getByRole('textbox', { name: 'Your memo' }).fill('Accept Offer B if you could earn 10% elsewhere.');
  ok('the memo has a brief, outline and word count', (await seen(page.getByText(g.write[0].outline[2]))) && (await seen(page.getByText('9 words'))));
  await shot('deep-write');
  await next.click();
  await page.getByRole('checkbox').first().check();
  ok('the checklist fits the task', await seen(page.getByText(g.write[0].checklist[3])));
  await next.click();
  await next.click();

  // close it out
  await page.getByLabel('What will you remember from today?').fill('The rate decides the answer');
  await page.getByRole('button', { name: /Get feedback on your writing/ }).click();
  await page.getByRole('button', { name: 'Copy the request' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  ok('the feedback request holds the writing and its brief', copied.includes('Accept Offer B') && copied.includes(g.write[0].checklist[0]));
  await page.getByLabel('Claude’s reply').fill('{"score":80,"corrections":[{"wrote":"<img src=x onerror=window.bad=1>","fix":"Show 12% too","why":"The answer flips there."}],"missing":[],"corrected":"Clear advice.","next":"What if B pays late?"}');
  await page.getByRole('button', { name: 'Save the corrections' }).click();
  ok('feedback is shown as text', (await seen(page.getByText('The answer flips there.'))) && !(await page.evaluate(() => window.bad)));
  await shot('deep-wrap');
  await page.getByTestId('deep-finish').click();

  // afterwards
  const card = page.getByRole('button', { name: new RegExp(`^${week.topics[0].title}`) });
  ok('the dive is saved with its time, score and writing', await seen(page.getByText(/75% of points · memo, 9 words/)));
  ok('the next dive starts with the next part', await seen(page.getByText('You have covered 1 of 4 parts.', { exact: false })));
  await card.click();
  await shot('deep-saved');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  ok('it downloads as a document', readFileSync(await dl.path(), 'utf8').includes('Accept Offer B'));
  await page.goto(BASE + '#/learn?tab=week&topic=w01-time-value&part=saved');
  ok('it is kept with its topic', await seen(page.getByRole('button', { name: /75% of points/ })));
  await page.goto(BASE + '#/learn?tab=week&view=folder');
  ok('the week folder shows the deep time', await seen(page.getByText(/ deep$/)));
  await page.goto(BASE + '#/learn?tab=week&view=progress');
  ok('progress shows it without changing the weekly score', (await seen(page.getByText('1 dive · 1 written'))) && (await seen(page.getByText('0% of 12 weeks'))));
  await shot('deep-progress');
  await page.goto(BASE + '#/learn?tab=journal');
  ok('it counts in the learning journal', await seen(page.getByText(week.topics[0].title)));

  // a topic of your own, finished early
  await page.goto(BASE + '#/learn?tab=week&view=deep');
  await page.getByLabel('What do you want to major on?').selectOption('own');
  await page.getByTestId('start-deep').click();
  ok('a topic needs a name', await seen(page.getByText('Name the topic you want to study.')));
  await page.getByLabel('Topic', { exact: true }).fill('Mobile lending');
  await page.getByRole('button', { name: /Get a detailed guide from Claude/ }).click();
  await page.getByLabel('Claude’s guide').fill('Sure! ' + JSON.stringify({ ...g, blocks: [{ ...g.blocks[0], title: 'How lenders price risk' }] }));
  await page.getByRole('button', { name: 'Use this guide', exact: true }).click();
  ok('a guide from Claude becomes the plan', await seen(plan.getByText('How lenders price risk')));
  await page.getByTestId('start-deep').click();
  await page.getByRole('button', { name: 'Finish early' }).click();
  await page.getByRole('button', { name: 'Go to the last step?' }).click();
  await page.getByTestId('deep-finish').click();
  ok('finishing early still saves', await seen(page.getByRole('button', { name: /^Mobile lending/ })));

  // phone
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (n) => {
    await page.clock.runFor(300);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('phone: nothing cut off, ' + n, o <= 0, `${o}px`);
  };
  await page.goto(BASE + '#/learn?tab=week&view=deep&pick=w01-averages');
  await fits('set up');
  await shot('deep-phone-setup');
  await page.getByTestId('start-deep').click();
  for (const n of ['learn', 'test', 'break', 'learn 2', 'test 2', 'break 2', 'write', 'check']) {
    await fits(n);
    if (n === 'learn' || n === 'write') await shot('deep-phone-' + n);
    await next.click();
  }
  await fits('last break');
  ok('no page errors', !errors.length, errors.join('; '));
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
