# Grounded

A private personal-growth journal for **emotional regulation and recovery**, **active learning**, and a gentle **daily spiritual anchor**. It is built for a 14-day experiment (18–31 December 2026) that gathers evidence for a fuller 2027 personal development system.

Grounded is **local-first**: everything is stored in your browser on your device. There are no accounts, servers, analytics or AI services. It works offline and can be installed to the home screen like an app.

> Grounded is a self-reflection tool. It is not therapy, diagnosis or emergency support. If you are in danger, may have overdosed, or feel unable to keep yourself or someone else safe, call **999 or 112** (Kenya) or go to the nearest hospital.

---

## What's inside

| Area | What it does |
| --- | --- |
| **Today** | Live greeting, date, time, time zone and day number from the device clock. Morning check-in (mood, energy slider, intention) and spiritual anchor, both saved as you tap. Quick actions including **PAUSE**. A daily ring that counts what you've noted and a 14-day journey heatmap. |
| **Reflect** | Quick check-in (10–20 s), a four-step detailed reflection that saves drafts, the five-stage **PAUSE** protocol with a breathing guide and a 5-things grounding option, the **"Return, don't restart"** recovery flow, and an evening reflection. Includes a timeline with filters, edit, delete and entries for past days. |
| **Learn** | Session setup (question, stream, subject, resource, 5/10/20/30/custom minutes), a focus timer that can be paused and survives refreshes, active recall, and ratings. Also a searchable journal (academic/independent filter, edit, follow-up questions, revision marks) and a small knowledge library with linked questions and concepts. |
| **Insights** | Progress overview, journey heatmap, energy area chart, mood/trigger/urge/response charts, before→after PAUSE slopes, recovery-time columns, learning progression curve, minutes per day by stream, a split donut, and average-rating rings. Also cross-pattern comparisons gated by sample size, and observation cards generated only from real entries. Every chart has a table view. |
| **Review** | A guided 14-day review (emotional, learning, spiritual, personal discoveries) with evidence beside each question, and an editable 10-part planning summary that separates data, your interpretations, and ideas to test. Exports as Markdown, print/PDF, JSON, and three CSVs. |
| **Settings** | Name, experiment dates, theme (light/dark/system), optional in-app reminder, support plan, backup/restore, delete-all, privacy statement, and a separate **demo mode**. |

### Design principles built into the code
- **No streaks, scores or failure language.** Unlogged days are shown as dotted "not logged" tiles. They are never zero-filled or penalised.
- **Spirituality is never scored.** It is recorded only for your own reflection.
- **No invented patterns.** Insights need a minimum number of observations (see `MIN` in `src/lib/insights.ts`). Below that, the app says how much more data it needs. The wording describes co-occurrence, never causation.
- **ADHD-friendly.** Quick logging, one action per screen, optional fields, drafts, pausable timers and five-minute sessions.
- **Accessible.** Labelled controls, keyboard focus traps in dialogs, inert background behind modals, `prefers-reduced-motion` support, colour-blind-validated chart colours, and identity never shown by colour alone.

---

## Run it locally

Requires **Node.js 20+** (tested with Node 22).

```bash
cd grounded
npm install
npm run dev
```

Open the printed URL (usually http://localhost:5173).

### Production build and preview
```bash
npm run build
npm run preview
```

### Tests
```bash
npm test                         # unit tests: dates/time zones, insights, CSV, backup round-trip
npm run build && npm run e2e     # browser acceptance tests (needs Playwright + Chromium installed)
```

## Use it on your phone

**While developing (same Wi-Fi):**
```bash
npm run build
npx vite preview --host
```
Open the `Network:` address on your phone. Note that a service worker (offline mode) and "Add to Home Screen" as an app need **HTTPS**, so for everyday use deploy it (below).

**After deploying:** open the site in **Safari on iPhone**, tap **Share → Add to Home Screen**, then always open Grounded from that icon. On Android/Chrome, use **Install app**. Once loaded, it works offline.

**On iPhone:**
- **App lock:** Settings → App lock. Face ID unlocks it, with a PIN as a fallback. It locks when you leave the app (right away, or after 1, 5 or 15 minutes) and shows a plain cover in the app switcher.
- **Reminders:** Settings → Phone reminders → **Add to my calendar** makes a calendar file with daily morning, afternoon and evening check-ins and each study topic on its day. The iPhone's Calendar alerts you even when Grounded is closed, and Calendar's **Up Next** widget shows what's next on the Home and Lock Screen. Private titles (on by default) keep the Lock Screen free of anything personal.

> Each browser and device keeps its **own** data. Your laptop and phone do not sync. To move entries, go to **Settings → Download backup** on one device and **Restore from file** on the other.

## Deploy online (static hosting, free tiers work)

The build is a static folder (`dist/`) with hash-based routing and relative paths. No server configuration or rewrites are needed, and it works from any sub-path.

**Netlify:** drag-and-drop the `dist` folder at app.netlify.com/drop, or connect the repo with build command `npm run build` and publish directory `dist`.

**Vercel:** import the repo. Framework: Vite, build `npm run build`, output `dist`.

**GitHub Pages (set up):** `.github/workflows/pages.yml` builds, runs the unit tests and publishes on every push to `main`. Once, in the repo's **Settings → Pages**, set **Source** to **GitHub Actions**. The site appears at `https://<user>.github.io/<repo>/`. Pages from a private repository needs GitHub Pro (free for students with the GitHub Student Developer Pack); otherwise the repository must be public. Only code is published, never entries.

There are no API keys or secrets in this project, so nothing needs to be configured on the host.

## Back up your data

- **Settings → Download backup** (or **Review → Full JSON backup**) saves a complete `grounded-backup-YYYY-MM-DD.json`.
- **Settings → Restore from file** can merge a backup (records with the same id are updated, others kept) or replace everything.
- Clearing site data, private browsing, or removing the browser can **permanently delete** entries. Back up regularly, especially before 31 December.

See [docs/PRIVACY.md](docs/PRIVACY.md) for where data lives and what is (not) collected.

---

## Project structure

```
src/
  lib/
    date.ts         device-local dates (YYYY-MM-DD), offset timestamps, greeting, day number
    db.ts           Dexie/IndexedDB schema (versioned), real vs demo databases, save helpers
    types.ts        data model: profile, check-ins, emotional entries, PAUSE, learning, evening, knowledge, review
    factories.ts    empty records, timestamp alignment for retrospective entries
    insights.ts     pure analysis: stats, thresholds, comparisons, journey and progression series
    review.ts       review questions, evidence lines, 10-part summary generator
    export.ts       JSON backup/restore with validation, CSV (formula-injection safe), Markdown review
    demo.ts         deterministic sample data (demo database only)
    sync.ts         SyncAdapter interface; disabled no-op adapter
  components/       UI primitives, charts (Recharts), progress rings/heatmap
  features/         check-in, detailed entry, PAUSE, recovery, evening, learning session flows
  pages/            Today, Reflect, Learn, Insights, Review, Settings
tests/unit          Vitest
tests/e2e           Playwright acceptance script
scripts/make-icons.mjs  builds the logo and PWA icons from public/brand-art.jpg
```

## Extending into the 2027 personal operating system

Everything a new module needs is shared: the profile, `date.ts` date handling, the `saveRecord`/`patchRecord` helpers, the design system, the backup format and the insights conventions.

To add a module (e.g. **Physical development**):
1. **Types:** add `WorkoutSession` etc. to `src/lib/types.ts` (with `id`, `localDate`, `createdAt`, `updatedAt`).
2. **Database:** add a new `this.version(2).stores({ workouts: 'id, localDate' })` block in `db.ts` (never edit version 1), and add the table name to `DATA_TABLES` so backup, restore and delete include it automatically. Bump `SCHEMA_VERSION`.
3. **Feature + page:** create `src/features/Workout.tsx` and `src/pages/Body.tsx`, then add one entry to `NAV` in `App.tsx`.
4. **Insights:** add pure functions in `insights.ts` that follow the same `MIN` thresholds and co-occurrence language. Add a `learningByDay`-style series for progression charts.
5. **Review/export:** add questions to `REVIEW_SECTIONS`, a summary key, and a CSV builder in `export.ts`.

Planned modules: Physical development, ADHD & attention management, Relationships, Financial & career development, and a Personal knowledge system (the current Library is its seed).

Optional encrypted cloud sync is designed in [docs/SYNC.md](docs/SYNC.md).

## Known limitations
- **No automatic sync between devices** (by design for this release); use backup/restore.
- **No push notifications.** iPhone web apps cannot schedule their own alerts, and push would need a server. Reminders come from the phone's Calendar instead (Settings → Phone reminders).
- **No widget of its own.** A Home or Lock Screen widget needs a native iPhone app. Use Calendar's widget with the reminder file.
- **The app lock is a privacy screen, not encryption.** It stops someone with your unlocked phone from opening Grounded; the stored entries are not encrypted by it. If the PIN is forgotten and Face ID is gone, the only way back in is to clear the site's data and restore a backup.
- **Browser storage can be cleared** by the user or, rarely, by the browser under storage pressure. The app requests persistent storage, but this is best effort.
- **iOS** may delete website data that hasn't been opened for a long time, unless the app was added to the Home Screen.
- Insights are descriptive self-report summaries over a small sample, not statistical or clinical conclusions.
