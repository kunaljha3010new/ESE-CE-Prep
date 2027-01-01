# ESE Civil PYQ Flashcards: local app + two-way Anki sync

A local copy of [subhankar34/ese-civil-pyq-flashcards](https://github.com/subhankar34/ese-civil-pyq-flashcards)
that runs on your own computer, saves progress to disk and syncs both ways with Anki.

## Quick start (Windows)

1. Install **Node.js LTS** from https://nodejs.org. If you skip this, `start-app.bat` tries to install it with winget.
2. Install **Anki** and the **AnkiConnect** add-on: *Tools → Add-ons → Get Add-ons…* → code `2055492159` → restart Anki.
3. Download this repo: **Code → Download ZIP** and unzip it, or run
   `git clone https://github.com/kunaljha3010new/ESE-CE-Prep.git`.
4. Open Anki, then double-click **`start-app.bat`**. The first run installs packages (about a minute), then the app opens at http://127.0.0.1:5173.
5. In the app, click the **Anki** pill (bottom-left) → **Put cards into Anki**. This creates the `ESE Civil PYQ` deck with one subdeck per subject.

On macOS or Linux, run `npm install` once and then `npm start`.

## Daily use

Start Anki first, then `start-app.bat`, and keep the black window open while you study.
Got/Shaky in the app become Good/Again in Anki. Reviews done in Anki, including phone reviews after an AnkiWeb sync, show up in the app.

## Extra Anki decks (`anki-decks/`)

24 subject decks (BMC, RCC, Steel, Geotech, Engineering Maths, Material Science and more), with their note screenshots.
Each deck is split into Parts by how often its topics came up in past papers: Part 1 is the most asked, so study it first.
They have no review history, so every card starts as new.
To import, double-click a `.apkg` file with Anki installed, or use *File → Import* in Anki.
In the app's **Chapter planner**, pick each chapter's deck, or let it link automatically by name.

**Imported the December decks already?** Importing again updates the text and adds the new cards without touching your progress, but cards you already have stay where they are instead of moving into the Parts.
To get the Parts, delete the old subject decks in Anki first, then import. That also clears your progress on those decks.
The December Environment Engineering cards were imported into Anki's *Default* deck, so look for them there.

## Project your score (`score-analysis/`)

Run `node score-analysis/analyse.mjs`, fill in your MadeEasy results in the file it creates, and run it again.
It corrects wrong MadeEasy answers, forecasts both papers and ranks chapters by marks to gain.
**[CLAUDE.md](CLAUDE.md)** has the steps, and tells any AI assistant how to turn the report into a plan.

## What is *not* in this repo

- `local-data/`: each person's own progress, Anki sync state, chapter plan and the original UPSC paper PDFs. It is created fresh on first run.
  The "View original paper page" links for Paper I need those PDFs in `local-data/sources/`; everything else works without them.
- Notes PDFs: if you have them, put them in `notes-pdfs/` and set `NOTES_PDF_DIR` to that folder.
- AI answers in the doubt panel are optional. Set `LLM_API_KEY` (plus `LLM_MODEL` and `LLM_BASE_URL` if needed) as an environment variable. Never commit a key.

See **LOCAL-SETUP.md** for full details: the chapter planner, deck study, projected score and optional settings.
