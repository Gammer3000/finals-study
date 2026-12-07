# Finals Study — storage and data-isolation audit (v2.0.0 → v2.1.0)

## Findings: how v2.0.0 stored data

| Question | Finding |
|---|---|
| Where is personal data stored? | One IndexedDB database, `finals-study`, with 12 object stores: `kv` (settings and misc), `docs`, `blobs` (original files), `tq` (teacher questions), `cards`, `cardState` (spaced repetition), `questions`, `attempts` (answer history), `sessions`, `vocabLearned`, `subjects`, `subjectConfig`. |
| Is any of it shared between users? | **No.** IndexedDB is scoped by the browser to one origin, one browser profile and one device. Two people (or two browser profiles on the same computer) each get their own database. Nothing is written into the app's files. |
| Is any of it sent to a server? | **No.** The app has no backend, no accounts and no analytics. The only network requests are `GET`s for the app's own static files. Uploaded documents are parsed in the browser. The one `fetch()` in the data layer reads a local `data:` URL during restore. |
| Can personal changes alter built-in content? | **No.** The questions, vocabulary and units live in the JavaScript bundle. Personal changes (hidden units, custom units, cards, questions, progress) are stored separately and layered on top of that content; the built-in objects are never mutated. |
| Data outside IndexedDB | One value, the date of the last backup, was in `localStorage` under the generic key `lastBackup`. `localStorage` is shared by every app on the same origin (`*.github.io/…`), so another app could read it or overwrite it. |
| Offline | The service worker precaches the app shell. It only caches the app's files and never touches IndexedDB. |

## Problems found and fixed in v2.1.0

1. **Failed saves were lost silently.** A write error (for example a full disk) became an unhandled promise rejection, and the change was lost on reload.
   - **Fix:** every write now goes through one queue. If a write fails, it is kept in order and a banner gives the reason. The banner offers **Retry saving** and **Export backup**. Leaving the page while changes are unsaved triggers the browser's warning.
2. **Restoring a backup exported "without files" deleted every uploaded file.** In *replace* mode the `blobs` store was cleared.
   - **Fix:** uploaded files are kept when the backup contains none.
3. **Each safety snapshot contained the previous snapshot,** because snapshots were included in exports. Backups would have kept growing.
   - **Fix:** snapshots are excluded from exports and are never imported.
4. **No undo for "Reset progress" or "Restore".**
   - **Fix:** both now save a snapshot first, and Settings offers **Undo last progress reset/restore**. The undo itself is also undoable.
5. **Database upgrades.** Nothing handled a newer version of the app holding the database open in another tab, and opening data from a newer version left the app stuck on the loading screen.
   - **Fix:** the schema is now v2. Upgrades are additive only. The app releases its connection when another tab upgrades and asks for a reload. Data from a newer version is left untouched, with a message to reload.
6. **Loading-screen race.** If storage failed very quickly, the app never left the loading skeleton.
   - **Fix:** `useStore` now catches up on any change that happened before it subscribed.
7. **The last-backup date was in `localStorage`.**
   - **Fix:** it is now stored in IndexedDB. The old value is copied over once; the old key is left in place in case another app on the same origin uses it.
8. **Tabs of the same profile could show stale data.**
   - **Fix:** a `BroadcastChannel` reloads the other tabs after a save. This channel cannot cross browser profiles or devices.
9. **Built-in content is now frozen** (`Object.freeze`), so no code path can change it at runtime.

Nothing deletes study history automatically. History is only cleared by **Reset progress** or a replace-mode **Restore**. Both require confirmation and both can be undone.

## Tests

`tests/isolation.cjs` runs 35 checks using separate persistent browser profiles:

- **Isolation between two profiles:** progress, settings, uploads, teacher guides and quiz results stay independent in both directions.
- **Persistence:** data survives closing and reopening the browser.
- **Offline:** the app opens, records answers and shows uploads while offline.
- **Storage failures:** a simulated full disk shows a warning, and **Retry** saves the change.
- **Backup and restore:** restoring keeps files, and restore/reset can be undone.
- **Database upgrades:** an old v1 database upgrades with its data intact, and data from a newer version is left untouched.
- **Network:** all 101 requests were same-origin `GET`s, with no uploads.
