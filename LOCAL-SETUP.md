# ESE Civil PYQ Flashcards — local + Anki

This is your friend's app (github.com/subhankar34/ese-civil-pyq-flashcards)
running on your own computer, with two additions:

1. **Progress is saved on disk** in `local-data/` inside this folder, so
   opening the app tomorrow picks up exactly where you stopped. It no longer
   depends on browser storage or on Vercel.
2. **Two-way Anki sync** through the AnkiConnect add-on.

## One-time setup

1. Install **Node.js LTS** from https://nodejs.org (if not installed).
2. In Anki: *Tools → Add-ons → Get Add-ons…* → code **2055492159**
   (AnkiConnect) → restart Anki.
3. Double-click **start-app.bat**. The first run installs packages (about a
   minute), then the app opens at http://127.0.0.1:5173.
4. Click the **Anki** pill (bottom-left) → **Put cards into Anki**. This creates
   the deck `ESE Civil PYQ` with one subdeck per subject (88 theory + 1,500
   PYQ cards). Running it again only adds cards that are missing.

## Daily use

- Start Anki, then double-click `start-app.bat`. Keep the black window open
  while you study.
- **App → Anki:** marking a card **Got** answers it **Good** in Anki, and
  **Shaky** answers it **Again**. If Anki is closed, the answers wait in a
  queue and go through the next time Anki is open.
- **Anki → App:** reviews done in Anki (also on your phone after an AnkiWeb
  sync to the desktop) show up in the app as marks on the day you did them:
  Good/Easy = Got, Again/Hard = Shaky. This happens on app load, when you
  switch back to the app tab, every 90 s, or with **Sync now**.

## Chapter planner, deck study, projected score

- **Chapter planner** (cover → *Chapter planner*): every Paper I (non-tech) and
  Paper II (technical) chapter, planned from today to **26 Jan** with a
  **3 : 2** technical : non-tech time split, a quick final revision of every
  chapter at the end, **Current Affairs last**, Steel and
  Railways/Airports/Docks late, and **27–30 Jan for mocks**. Reorder chapters
  (position dropdown or ↑↓), set each to *Study fresh / Revision only / Done /
  Removed*, or pick its Anki deck. Chapters with no Anki deck are flagged under
  *Decks to create*; create the deck in Anki (name containing the chapter name)
  and it links automatically. The plan re-lays itself every day from today, and
  the app's PYQ "Today's set" follows today's technical chapter.
- **Study your Anki decks** (cover → *Study your Anki decks*): Mixed 3 : 2,
  Technical only, Non-tech only, or Today's chapters. Grades go straight into
  Anki's scheduler, so you can review in Anki or here interchangeably.
- **Projected score**: dropdown between *Today's study only* and *Historical
  analysis* (recency-weighted, per-subject, weighted by each subject's share of
  2017–2026 Paper-II questions, with a likely range).
- The 254 previously "Unclassified" PYQs are now tagged by subject
  (original file kept as `client/src/data/cards.original.json`).

## Where things live

| What | Where |
|---|---|
| Your progress (marks, streaks, plan, prefs) | `local-data/db/v/local/` |
| Anki link + sync cursor | `local-data/anki-sync.json` |
| Chapter plan (order, statuses, deck picks) | `local-data/planner.json` |
| Local server + Anki bridge | `local/http.ts`, `local/core.ts` |
| Planner / score / deck study logic | `local/planner.ts`, `local/score.ts`, `local/study.ts` |
| Anki panel UI | `client/src/components/AnkiBadge.tsx` |

**Backup:** copy the `local-data` folder somewhere safe (or into a
OneDrive/Google Drive folder) now and then. If you delete this project
folder, you delete your progress with it.

## Optional settings (environment variables)

- `ANKI_SHAKY_EASE=2` — send Shaky as **Hard** instead of Again.
- `ANKI_GOT_MIN_EASE=2` — count a Hard press in Anki as Got.
- `ESE_LOCAL_DATA_DIR=D:\ESE-progress` — keep progress somewhere else.
- `LLM_API_KEY` (and `LLM_MODEL`, `LLM_BASE_URL`) — turns on the doubt
  assistant's AI answers. Without it, the app gives notes-only answers.

## Not included

The 16 notes PDFs were not in the repo. If you have them, put them in a
`notes-pdfs/` folder here (`01_BMC_M.pdf`, …) and set
`NOTES_PDF_DIR` to that folder's path.

## Paper I questions (client/src/data/paper1.json)

- 846 ESE Paper I (GS & Engineering Aptitude) questions from 2017–2026, read from the official UPSC PDFs (saved in local-data/sources/). Current Affairs questions are left out.
- 2016 is not included: that year's Paper I was the old General Ability Test, and the GS & Engineering Aptitude paper only began in 2017.
- Answers: 2017–2023 come from UPSC's official keys (Series A). 2024–2026 have no official key, so those answers were worked out and are unofficial. A question shows "Answer not given" where the scan was too unclear to be sure.
- Every PYQ has a "View original paper page" link that opens the PDF at that page, so you can check any question that reads oddly.
- Aptitude also has 45 original practice questions (marked "Practice · <type>") covering the 15 question types that appear in the PYQs.
