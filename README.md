# Finals Study

An installable, offline-first study app (PWA) for **AP Human Geography** and **U.S. History** (vocabulary), built for iPhone and usable on desktop.

- **Teacher's Final Study Guide** (APHG): upload your teacher's multiple-choice sheet (PDF, DOCX, PPTX, TXT). Every question and choice is extracted with original wording and order. Five modes: Study, Practice Quiz, Full Study Guide, Missed Questions, Exam Simulation. Unclear/missing items are flagged, never skipped. Answers come from the document, an uploaded answer key, or your manual entry; app-suggested answers are always labeled *unverified*.
- Built-in curriculum: APHG's 7 College Board units, U.S. History vocabulary for Periods 2–5 (1607–1877) from the class term sheets, with highlighted terms marked and auto-built vocab quizzes. APHG units have topics, models, people, vocabulary and practice questions.
- Flashcards with flip animation and spaced repetition, quizzes, timed or untimed practice exams with flagging and per-unit breakdowns, vocabulary, Study Everything, Weak Areas, progress and global search.
- Document library in IndexedDB: previews, rename/delete, subject/unit assignment, text extraction, and generated (labeled) flashcards and questions.
- All processing happens on the device. No server, no account, no API keys. Export/restore backups in Settings.

## Develop

```bash
npm install
npm run build        # outputs the static site to docs/
npm run serve        # http://localhost:8080
```

Tests (need the site served at http://localhost:8080):

```bash
python3 tests/make_fixtures.py   # sample teacher sheets in several formats
node tests/e2e.cjs               # end-to-end (iPhone emulation): 65 checks
node tests/smoke.cjs             # every route renders without errors
node tests/overflow.cjs          # no horizontal overflow at 375px
```

## Deploy (GitHub Pages)

Repository Settings › Pages › Branch: `main`, folder: `/docs`. Run `npm run build` and commit `docs/` before pushing.

## Install on iPhone

Open the site in Safari › Share › Add to Home Screen. Open it from the icon; it works offline after the first load.
