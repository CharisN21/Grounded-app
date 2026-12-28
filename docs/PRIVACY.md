# Privacy and data storage

**Short version:** everything stays on your device. Grounded has no accounts, servers, analytics, advertising trackers or AI integrations, and it never transmits your entries.

## Where your information lives
- Entries are stored in your browser's **IndexedDB**, in a database named `grounded` (demo data uses a separate database, `grounded-demo`).
- Unfinished drafts (a half-written reflection, an in-progress learning timer) are kept in the browser's `localStorage` until you save or discard them.
- The static app files are cached by a service worker so the app works offline. This cache contains only the app's code, fonts and images, not your entries.
- Fonts and images are bundled with the app. No font CDNs or other third-party requests are made at runtime.

## What is collected
Only what you type or select. Nothing is collected automatically except the timestamp of each entry and your device's time zone name, which is used to show the time correctly.

You are never asked for other people's names, sexual partners, or explicit details. The coping-urge categories are optional and recorded without commentary.

## Who can see it
Anyone who can unlock your device and open the browser profile you use. Grounded does not add its own PIN, because a PIN inside a web page cannot truly encrypt or protect browser storage and would give a false sense of security. Use your device's screen lock.

## Deleting your data
- **Settings → Delete everything** removes all entries and settings from this device.
- Clearing the site's data in browser settings also removes them.
- Exported files (JSON, CSV, Markdown, PDF) are ordinary files you control. Delete them separately if needed.

## Risks to be aware of
- Clearing browser data, private/incognito windows, or uninstalling the browser deletes entries permanently.
- Browsers may, rarely, evict storage under pressure. Grounded asks the browser for persistent storage, but cannot guarantee it.
- **Back up regularly** (Settings → Download backup).

## Future cloud sync
Not included. If it is ever added, it will be off by default and require your explicit setup. See [SYNC.md](SYNC.md).

## Weekly study

- Week files, test scores, study notes, photos of notes and your own sources are stored in the same on-device database as everything else, and are part of the JSON backup.
- Grounded never sends them anywhere. "Check with Claude" only copies text when you press the button. You choose whether to paste it into Claude.
- That text holds one topic's facts and your notes on it. It never includes anything from Today or Reflect.
- Deep dives are stored and backed up the same way. "Copy the request" there holds only the topic, or your writing with its brief and the topic's facts.

## App lock

- Face ID (or Touch ID / Windows Hello) works through a passkey that stays in the device's secure hardware. Grounded keeps only the passkey's id and public key, and checks each unlock on the device. Nothing goes to a server.
- The PIN is never stored. Only a salted PBKDF2 hash of it is kept, in this browser.
- The lock hides the app; it does not encrypt your entries.

## Phone reminders

- The calendar file is made on the device and only goes where you add it (your phone's Calendar, which may sync it through iCloud).
- With private titles on (the default), alerts say only "Grounded" or "Study time". Nothing from Today, Reflect or your notes is ever in the file.
