# Finals Study v2.1.0: release verification

| | |
|---|---|
| Build verified | commit `ce20662` ("v2.1.0: per-user local data hardening and isolation tests"), the `docs/` build in that commit |
| Status of that build | Already pushed to `origin/main`. GitHub Pages serves `docs/` from `main`, so this build is live. |
| Application changes made during verification | **None.** The working tree was clean before and after. No application file, study content or Daybook file was modified. |
| Date | 2026-12-07 |
| Evidence | Test scripts and raw results: [`audit/release-verification-v2.1.0/`](release-verification-v2.1.0/) |

## Verdict

**v2.1.0 is not ready to be called release-verified.** The normal day-to-day paths are reliable:
- answering questions, flashcards and vocabulary;
- uploading files;
- exporting a backup and restoring a backup the app itself produced, across profiles, devices and versions 1.2.1, 2.0.0 and 2.1.0;
- storage-full handling;
- closing a tab mid-restore;
- updating through the service worker.

All of these passed, and so did every existing test suite. However, this verification found **2 high-severity and 5 medium-severity defects**. Each one can lose user data, or tell the user something false about their data.

- **RV-1 (High):** a backup that fails to restore can still delete uploaded files. The user is told "Restore failed", and Undo cannot bring the files back.
- **RV-2 (High):** after a restore *with files*, "Undo last restore" does not bring back the user's own uploaded files, even though the undo prompt says "Uploaded files are kept".
- **RV-3 (Medium):** in the write queue, a failed save can be dropped while the app reports that everything is saved.
- **RV-4 (Medium):** on iPhone, cancelling the share sheet still shows "Backup exported" and records a backup date.

**Recommendation:**
- **Do not roll back to v2.0.0.** Rollback was tested (F4): v2.0.0 cannot open a database that v2.1.0 has upgraded, and it stays on the loading screen with no message. v2.0.0 also has the loading-screen race that v2.1.0 fixes (X1).
- **Keep v2.1.0 live, and fix RV-1 to RV-7 in a v2.1.1 before calling the storage work verified.** RV-1, RV-5, RV-6 and RV-8 need a damaged or hand-edited backup file. RV-2 needs a replace-restore *with files* followed by Undo. RV-3 needs storage to be nearly full.

No fixes have been made. Each fix waits for your approval.

## How the tests were run

- **Builds under test:**
  - v2.1.0: the committed `docs/`.
  - v2.0.0 (`ee0af27`) and v1.2.1 (`527da54`): built from `git archive` of those commits.
  - A scratch copy of v2.1.0 with `DB_VERSION = 3` and app version `2.1.0-dbv3-test`. It stands in for "a future version" and lives only in the scratch area, not in the repository.
- **Server:** a local static server on `127.0.0.1:8090` sending `Cache-Control: no-store`. Switching "deployed" versions means swapping the files the server serves, as a GitHub Pages deploy does.
- **Browser:** Chromium (Playwright), using separate persistent browser profiles as separate users/devices. The service worker was enabled with `?sw` where it was tested.
- **Data checks:** every IndexedDB store is read directly and compared record by record. Every uploaded file is compared by SHA-256, size and MIME type.
- **Storage full:** the real Chromium per-origin quota limit (DevTools `Storage.overrideQuotaForOrigin`), filled until a 512-byte write is rejected. This produces genuine `QuotaExceededError`s, not mocked ones.
  - Finding about the harness: the override only works in a fresh browser context, and `navigator.storage.estimate()` does not report the overridden quota, although the limit is enforced.
- **Interrupted writes:** a single IndexedDB call was made to throw on demand, and browser contexts were closed abruptly.
- **Write queue (`src/store.ts`):** bundled with esbuild and run in Node against a controllable fake database, to make the timing deterministic.
- **Baseline user data**, created through the UI:
  - dark theme with a pink accent;
  - one finished 10-question quiz plus 3 more answers (13 attempts);
  - 3 flashcard reviews and 1 learned vocabulary term;
  - 3 library uploads (`.txt`, `.pptx`, scanned `.pdf`);
  - 1 teacher guide (`.docx`, 8 questions).

## Results

**Totals:** 76 distinct checks. Checks listed in more than one table are counted once.
- **56 pass.** This includes the 5 existing suites, counted once each.
- **14 fail.** They map to defects RV-1 to RV-10 and RV-13. RV-11 and RV-12 are wording problems found in checks that otherwise passed.
- **6 informational.** These are behaviours that are worth knowing but are not pass/fail.

### 0. Existing test suites (re-run on v2.1.0)

| Suite | Result |
|---|---|
| `tests/content.cjs` | PASS: 29 passed, 0 failed |
| `tests/smoke.cjs` | PASS: every route renders, no errors |
| `tests/overflow.cjs` | PASS: no horizontal overflow at 375 px |
| `tests/e2e.cjs` | PASS: 86 passed, 0 failed |
| `tests/isolation.cjs` | PASS: 35 passed, 0 failed |

These suites all pass, yet this verification still found the defects below. The existing suites only exercise backups the app made itself, single failures, and a mocked storage failure.

### 1. Uploaded files survive backup and restore (H)

| ID | Test | Result |
|---|---|---|
| H1 | Uploaded files are stored byte-identical to the originals (4 files, SHA-256) | PASS |
| H2 | "Export backup (with files)" contains every file (4 files, 124,453 bytes) | PASS |
| H3 | "Export without files" contains no file data (12,323 bytes) | PASS |
| H4 | After restore into another profile, every file is present, byte-identical, with the same MIME type | PASS |

### 2. Portability between browser profiles and devices (G)

| ID | Test | Result |
|---|---|---|
| G1 | Replace-restore into a new profile reproduces every store exactly | PASS |
| G2 | The restored profile renders with no errors | PASS |
| G3 | The restored document viewer opens | PASS |
| G4 | The same backup restores identically into an iPhone-emulated profile. This uses the Chromium engine, not Safari. | PASS |
| G5 | Merge keeps existing answers and adds the backup's (2 + 13 = 15) | PASS |
| G6 | A backup without files restored on a new device lists the documents, without their files (expected) | PASS |
| G7 | A document without its file opens without crashing | PASS |
| G8 | iPhone export path: the user cancels the share sheet | **FAIL → RV-4** |

### 3. Backup integrity across application versions (A)

| ID | Test | Result |
|---|---|---|
| A0 | v1.2.1 data created through its own UI (theme, quiz, vocabulary, 2 uploads) and exported | INFO: export `dataVersion` 1 |
| A1 | v1.2.1 backup → v2.1.0 in a new profile: every record and file identical, app renders | PASS |
| A2 | v2.0.0 backup containing nested safety snapshots (kv `meta`, `safetySnapshot`, `settings`) → v2.1.0: user data identical; the imported snapshot is ignored; Undo points to the user's own earlier data | PASS |
| A3 | v2.1.0 backup → v2.0.0 on another device (downgrade): every record and file identical | PASS |
| A4 | In-place upgrade v1.2.1 → v2.1.0 in the same profile: data intact; database upgraded to v2; last-backup date copied from `localStorage` into IndexedDB; old key left in place | PASS |

### 4. Malformed, incomplete and incompatible backups (B)

Each file was restored in **replace** mode over the baseline data. Every store was then compared and the screens checked.

| ID | Backup file | What happened | Result |
|---|---|---|---|
| B1 | Not JSON | Rejected ("…is not valid JSON"); nothing changed | PASS |
| B2 | Truncated (first 60 KB of a real backup) | Rejected; nothing changed | PASS |
| B3 | Empty file | Rejected; nothing changed | PASS |
| B4 | Another app's JSON (`"app":"daybook"`) | Rejected ("This file is not a Finals Study backup."); nothing changed | PASS |
| B5 | `dataVersion: 99` | Rejected ("…from a newer version… Update the app first."); nothing changed | PASS |
| B6 | A JSON array | Rejected; nothing changed | PASS |
| B7 | No `stores` key | Rejected ("Backup has no data."); nothing changed | PASS |
| B8 | `"stores": {}` | **Accepted with no warning.** Docs, teacher questions, card schedule, attempts, sessions and learned vocabulary were all wiped. | **FAIL → RV-5** |
| B9 | `attempts` is a string | **Accepted.** All 13 attempts were wiped. | **FAIL → RV-5** |
| B10 | `attempts` store missing | **Accepted.** All 13 attempts were wiped. | **FAIL → RV-5** |
| B11 | One attempt row with only an `id` | Accepted. The Weak Areas and Teacher's Guide screens then crash. | **FAIL → RV-6** |
| B12 | One doc row with only an `id` | Accepted. Every screen still renders. | PASS |
| B13 | `settings` value is a string | Accepted. Theme and accent silently reset to defaults. | FAIL (low) → RV-13 |
| B14 | A file entry with no `data` | Accepted. The app requested `/undefined` from its own server and stored that 404 page as the user's file. | **FAIL → RV-8** |
| B15 | A file entry with corrupt base64 | Rejected ("Failed to fetch"); nothing changed | PASS |
| B16 | A file entry with no `id` (everything else valid) | Shows "Restore failed", **but 3 of the 4 uploaded files had already been deleted.** | **FAIL → RV-1** |
| B17 | An attempt row with a numeric id | That row was silently dropped | FAIL (low) → RV-13 |
| B18 | No `dataVersion` field (old style) | Accepted; data identical | PASS |
| B19 | An unknown extra store | Ignored; data identical | PASS |

### 5. Restore never partially overwrites existing data (atomicity)

| ID | Test | Result |
|---|---|---|
| D3 | Restore while storage is full: the whole restore is rolled back, and no store changed | PASS (but see RV-11: the message has no reason) |
| E3-150 | Tab closed 150 ms into restoring a 42 MB backup | PASS: old data intact |
| E3-600 | Tab closed 600 ms into the same restore | PASS: new data complete |
| E3-1500 | Tab closed 1500 ms into the same restore | PASS: new data complete |
| B16 | A row that the database rejects during restore | **FAIL → RV-1: partial overwrite** |

The restore runs in one transaction, so storage errors and closing the tab are handled correctly. The exception is an error thrown *synchronously* inside that transaction, which leaves it half-applied (RV-1).

### 6. IndexedDB quota failures and recovery (D)

| ID | Test | Result |
|---|---|---|
| D1 | Upload a 2 MB file with storage full: a warning banner appears and nothing is half-saved | PASS |
| D5 | "Export backup (with files)" still works with storage full (all 4 files) | PASS |
| D3 | Restore with storage full is rejected and nothing is changed | PASS (RV-11) |
| D4 | Reset with storage full is refused with a message; nothing is cleared | PASS (RV-11) |
| D2 | After space is freed, **Retry saving** stores the queued 2 MB upload byte-identical, and the banner clears | PASS |
| D6 | Two settings changes made while full are saved in order (the latest wins) | PASS |
| D8 | Answers that could not be saved, then the user reloads anyway | INFO: the browser's "Leave page?" prompt was shown (1 prompt). After leaving anyway, the unsaved answers are gone (13 attempts before and after), as the banner warned. |
| D9 | Undo with storage full is refused cleanly; nothing changed | PASS (RV-11) |
| Q1 | Write queue: one failed write, then space returns and two more writes arrive together. All saved, counter 0. | PASS |
| Q2 | Write queue: the user presses Retry while a new write is also retrying. All saved. | PASS |
| Q3 | Write queue: one failed write, space returns, two writes arrive together and one of them fails again | **FAIL → RV-3** |
| Q4 | Write queue: writes of different durations. All saved. | PASS |
| Q5 | Write queue: the same record (settings) written repeatedly. The latest value is the one stored. | PASS |

### 7. Interrupted writes and recovery (E)

| ID | Test | Result |
|---|---|---|
| E1 | Reset fails part-way. One store (card schedule) throws while being cleared. | **FAIL → RV-9.** Attempts and sessions were cleared; card schedule and vocabulary were not. The message says "Reset failed, nothing was changed". |
| E1b | Undo recovers the partially reset data | PASS |
| E2 | Upload where the file write fails after the document record was saved, then the user reloads | **FAIL → RV-10:** a document record without its file remains |
| E2b | The library still works with that half-saved document | PASS |
| E4 | Answer a question, then close the browser immediately: the answer survives | PASS |

### 8. Reset and restore Undo, including under failure

| ID | Test | Result |
|---|---|---|
| I1 | Undo after a restore brings back the previous answers and document list | PASS |
| I2 | Undo after a restore *with files* brings back the user's own uploaded files | **FAIL → RV-2** |
| I3 | Reset clears only answers, sessions, card schedule and learned vocabulary | PASS |
| I4 | Undo after a reset restores everything exactly; files untouched | PASS |
| I5 | How many operations can be undone | INFO: only the most recent restore or reset |
| E1b | Undo after a partly failed reset | PASS |
| D9 | Undo with storage full | PASS: refused, nothing changed |

### 9. Service worker and database updates (F)

| ID | Test | Result |
|---|---|---|
| F5 | Normal update 2.0.0 → 2.1.0 with the service worker active | PASS. The new bundle loads online, data is intact, the old cache is removed (only `fs-2.1.0-d6617c0324` remains), and the app opens offline afterwards with the new bundle. |
| F3 | The new service worker fails to install (its precache list names a missing file), then the app is opened offline | PASS: the app still opens offline with the new bundle and data |
| F7 | An older app (2.1.0) opened after a newer version (`DB_VERSION` 3) upgraded the database | PASS: a message is shown and no data changed. See RV-12 for the wording. |
| F7b | Same, offline, with the app served from the service-worker cache | INFO: same message, same behaviour |
| F6 | A 2.1.0 tab is open while the newer version opens and upgrades the database | PASS: the new tab opens normally; the old tab shows "updated in another tab. Reload…"; its later answer is not lost silently; data intact |
| F1 | An **old v2.0.0 tab** is still open while v2.1.0 opens (the real upgrade path) | **FAIL → RV-7:** the new tab shows only the loading skeleton for as long as the old tab is open |
| F1b | After the old tab closes, the upgrade completes and data is intact (13 attempts) | PASS |
| F4 | Rollback: v2.0.0 opens a database already upgraded by 2.1.0 | INFO: v2.0.0 shows the loading skeleton forever with no message. Data intact; returning to 2.1.0 works. This is v2.0.0 code, so it cannot be fixed in 2.1.x. **Do not roll back.** |
| X1 | Previous release v2.0.0, ordinary reloads | INFO: v2.0.0 came up blank on 6 of the reloads in this run, and once never rendered in 6 tries. This is the race that v2.1.0 fixes; v2.1.0 never showed it. |

## Defects

Severity scale:
- **High:** user data can be lost permanently, or the app says something false about data being safe.
- **Medium:** data loss or a broken screen that needs an unusual trigger, or that is recoverable.
- **Low:** misleading messages, or minor data handling issues.

### RV-1: A failed restore can still delete uploaded files (High)

- **Where:**
  - `src/db.ts`, `restoreAll`.
  - Inside the one restore transaction, each store is cleared and then rows are written with `await st.put(r)`.
  - If `put` throws *synchronously* (for example on a row whose key is invalid), the exception leaves the function without aborting the transaction. The requests already queued, including `clear()` on the store, then commit.
- **Observed (B16):**
  - The backup was valid except that one file entry had no `id`.
  - Result: "Restore failed: Failed to execute 'put' on 'IDBObjectStore'…".
  - Blobs went from 4 to 1: **3 uploaded files were permanently deleted.**
  - The safety snapshot is written only after the loop, so it was never written.
  - Snapshots never contain files anyway, so Undo cannot help.
  - Separately, from reading the code and not tested with different data: stores earlier in the list (`kv`, `docs`) would already have been replaced with the backup's rows, while later stores keep the old ones, giving a mix of old and new data.
- **Trigger:** a damaged or hand-edited backup. Backups the app writes itself always have ids.
- **Reproduce:**
  1. Upload 3 or more files in the Library.
  2. Export a backup with files.
  3. In the JSON, delete `"id"` from the second entry of `stores.blobs`.
  4. Settings → **Restore (replace)** → choose that file → confirm.
  5. "Restore failed" is shown. Open the Library: most documents no longer open their original file.

### RV-2: Undo after a restore with files loses the user's own files (High)

- **Where:**
  - A replace-restore whose backup contains files clears the `blobs` store.
  - The safety snapshot is `exportAll(false)`, which has no files.
  - Undo restores that snapshot. Because it contains no files, the backup's files stay and the user's own files are gone.
  - The Undo prompt says "**Uploaded files are kept.**" (`src/views/home.tsx:284`).
  - The restore prompt does say "A safety snapshot of your current data (without files) is kept", but the Undo prompt contradicts it.
- **Observed (I2):**
  - The user's own file (`5b33af1d…`, 272 bytes) was missing after Undo.
  - The blobs store held the 4 files from the backup.
  - The user's document record came back pointing at a file that no longer exists.
- **Reproduce:**
  1. Profile A: upload a file, then export a backup with files.
  2. Profile B: upload a *different* file.
  3. In profile B, restore A's backup (replace).
  4. Settings → **Undo last restore** → confirm.
  5. Open B's original document: its file is gone.

### RV-3: The write queue can drop a failed save and report "all saved" (Medium)

- **Where:**
  - `src/store.ts`, `persist` and `retryPending`.
  - Every new write that arrives while the queue is non-empty starts its own `retryPending()` loop, so two loops can run at once.
  - Each loop runs `pending[0]` and then calls `pending.shift()`.
  - When both loops finish the same item, the second `shift()` removes the *next* item, which the other loop is still running. If that write then fails, it is no longer in the queue.
- **Observed (Q3):**
  - One answer (F) failed while storage was full. Space returned. Two more answers (G and H) arrived together, and G's write failed again.
  - Result: G was never stored, but `unsaved = 0`, the banner disappeared, and `retryPending()` returned `true` ("all saved").
  - G exists only in memory and is lost on reload with no warning, because the "Leave page?" prompt only fires while the queue is non-empty.
- **Trigger:** storage close to full, so writes fail intermittently, with saves arriving close together. Answering quickly and flashcard reviews produce saves close together.
- **Reproduce:** `node audit/release-verification-v2.1.0/race/run.mjs`. Line `Q3` shows `"lost":["G"],"unsavedCounter":0`. This is a deterministic harness. In the browser it depends on timing.

### RV-4: Cancelling the iPhone share sheet still records a backup (Medium)

- **Where:**
  - Export calls `navigator.share(...).catch(() => {})`, then always records `lastBackup` and shows "Backup exported".
  - On iOS the share sheet is how the file is saved, so this is the main export path.
- **Observed (G8):**
  - With `navigator.share` rejecting with `AbortError` (what the browser reports on cancel), the toast "Backup exported" appeared.
  - Settings showed "Last export: Today 10:22 PM", although no file was saved.
  - The backup reminder is then suppressed.
- **Limitation:** only the app's own logic was tested, in Chromium with a simulated `navigator.share`. Real iOS Safari was not tested.
- **Reproduce:** on an iPhone, Settings → **Export backup (with files)** → close the share sheet without saving. "Last export" still updates.

### RV-5: Incomplete backups are accepted and wipe stores (Medium)

- **Where:**
  - `validateBackup` only checks `app`, that `stores` is an object, and `dataVersion`.
  - In replace mode, any store that is missing or not an array is treated as empty and cleared.
- **Observed:**
  - B8 (`"stores": {}`) wiped docs, teacher questions, card schedule, attempts, sessions and learned vocabulary, with no warning beyond the normal confirm.
  - B9 and B10 wiped all attempts.
  - All of these are recoverable with Undo. Uploaded files were not deleted, because a backup with no files keeps them.
- **Reproduce:** restore (replace) a file containing `{"app":"finals-study","dataVersion":1,"stores":{}}`.

### RV-6: Malformed rows in a backup crash screens (Medium)

- **Observed (B11):**
  - An attempt row with only an `id` makes **Weak Areas** (`/s/aphg/weak` and `/weak`) and the **Teacher's Guide** crash: "Cannot read properties of undefined (reading 'startsWith')".
  - Within the same session, other screens then fail to render (DOM `insertBefore` errors) until the page is reloaded.
  - Recoverable with Undo, or by restoring a good backup.
- **Reproduce:** add `{"id":"bad1"}` to `stores.attempts` in a backup, restore it (replace), then open Weak Areas.

### RV-7: Upgrading while an old v2.0.0 tab is open leaves the new tab on the loading screen (Medium)

- **Where:**
  - v2.1.0's `blocked()` handler sets the message "Finals Study is updating its storage. Close other Finals Study tabs to finish."
  - But `App` returns the loading skeleton while `S.ready` is false, so the banner cannot be shown until loading finishes. Loading cannot finish until the old tab closes.
  - v2.0.0 has no handler for closing its connection when another tab upgrades, so it never steps aside.
- **Observed (F1):**
  - The new tab showed only the skeleton (4 placeholders, no text) for as long as the old tab stayed open.
  - After the old tab closed, the upgrade completed and data was intact (F1b).
  - However, the stale "…Close other Finals Study tabs to finish. Reload" banner then remained even though the upgrade had finished.
- **Trigger:** anyone who had v2.0.0 open in another tab (or a v2.0.0 PWA window still running) when they first open v2.1.0. It applies once, to the 2.0.0 → 2.1.0 upgrade. From 2.1.0 onward the old tab releases the database (F6 passes).
- **Reproduce:**
  1. Open v2.0.0 in a tab.
  2. Deploy v2.1.0.
  3. Open the app in a second tab of the same browser: it stays on the skeleton.
  4. Close the first tab: the second tab loads, still showing the banner.

### RV-8: A file entry with no data makes the app fetch `/undefined` and store the reply as the file (Low)

- **Where:** `dataURLToBlob(r.data)` is called with `undefined`, so it runs `fetch('undefined')`, which is a relative URL on the app's own site.
- **Observed (B14):**
  - On GitHub Pages this would fetch `…/undefined` (a 404 page), with the same result as in the test: the stored "file" was the server's 404 HTML (`text/html`, 335 bytes), with no error shown.
  - The request goes only to the app's own origin, and no user data is sent. Still, it contradicts the storage audit's statement that the only `fetch()` reads a local `data:` URL.
- **Reproduce:** delete `"data"` from one entry of `stores.blobs`, then restore.

### RV-9: A reset that fails part-way says "nothing was changed" (Low)

- **Where:** `resetProgress` clears 4 stores in 4 separate transactions. A failure after the first one leaves a partial reset, but the alert says "Reset failed, nothing was changed".
- **Observed (E1):**
  - Attempts went from 13 to 0 and sessions from 1 to 0, while card schedule (3) and vocabulary (1) were kept.
  - The screen kept showing the old data until a reload.
  - Undo recovered everything (E1b).
- **Trigger:** a storage error after the snapshot write succeeded. A storage-full error does not trigger this, because the snapshot write fails first (D4).

### RV-10: A failed file save can leave a document without its file (Low)

- **Where:** `saveDoc` writes the document record and then the file in two separate transactions.
- **Observed (E2):**
  - The file write failed, and the user reloaded after the "Leave page?" warning.
  - "answer_key.txt" remained in the Library without its file.
  - The viewer handles this without crashing (E2b, G7).
  - With a real storage-full error both writes failed together (D1 passes), so this needs a non-quota error between the two writes.

### RV-11: Storage-full errors give an empty reason (Low)

- **Observed:** with storage full the alerts read:
  - "Restore failed: " (D3)
  - "Reset failed, nothing was changed: " (D4)
  - "Could not restore: " (D9)
- **Cause:** the `QuotaExceededError` message is empty. These alerts show the raw message instead of using `describeWriteError`, which the banner uses ("Your device is out of storage space for Finals Study.").

### RV-12: The "newer version" message also blames private browsing (Low)

- **Observed (F7):**
  - The banner reads: "Could not open local storage: This browser has data from a newer version of Finals Study. Reload the page to get the latest version — your data has not been changed.. Changes cannot be saved in this browser mode (for example a private window). Nothing has been deleted."
  - It has a doubled full stop and a misleading mention of a private window.
  - The behaviour is correct: no data changed.

### RV-13: Silent handling of unusual rows (Low)

- **B13:** a `settings` value that is not an object is accepted, and theme and accent silently fall back to the defaults.
- **B17:** a row with a non-string `id` is dropped without notice.

## Limitations: what could not be tested reliably

- **iOS Safari / WebKit was not tested.** Only Chromium is available in this environment, with no WebKit build and no Apple device. The "iPhone" checks (G4, G8) use Chromium with iPhone emulation. They show the app's logic, not Safari's behaviour. In particular, the following are unverified:
  - IndexedDB storage of large Blobs in Safari;
  - Safari's storage limits and eviction of site data (including the 7-day eviction for sites not added to the Home Screen);
  - whether `navigator.storage.persist()` is granted;
  - how the iOS share sheet and Files picker behave, and what `navigator.share` reports on cancel versus save;
  - whether `beforeunload` fires on iOS (Safari often does not show it), which RV-3 and D8 depend on;
  - service worker update timing for a Home Screen web app.
- **Real device storage limits:** quota was simulated with Chromium's per-origin quota override, which produces real `QuotaExceededError`s. Real devices running out of disk, and the browser evicting data under storage pressure, were not tested.
- **Power loss / OS crash:** "tab closed abruptly" was tested (E3, E4). A crash of the whole OS or a power loss during a write depends on the browser's storage engine and was not tested.
- **Timing-dependent defects:** RV-3 was reproduced deterministically with a controllable fake database. How often it happens in a real browser depends on timing and was not measured.
- **Backups older than v1.2.1** were not tested. v1.2.1, v2.0.0 and v2.1.0 backups were.
- **GitHub Pages itself:** the update tests used a local server with caching disabled. GitHub Pages' CDN caching (about 10 minutes) can delay when users get a new `index.html` or `sw.js`. It does not change the outcomes above.

## Files

- `audit/release-verification-v2.1.0.md`: this report.
- `audit/release-verification-v2.1.0/`: the verification harness (`lib.cjs`, `t1.cjs` to `t4.cjs`, `race/`) and raw results (`results-*.json`, `results-race.txt`, `t3.log`, `t4.log`).
  - The harness expects the builds and a local server described above.
  - It is evidence only and is not part of the app or its build.
