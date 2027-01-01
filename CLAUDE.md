# Score analysis for ESE Prelims 2027 (Civil)

Instructions for any AI assistant (Claude, Muse, ChatGPT, Gemini) helping the owner of this folder project their score.
**Working on something else in this repo? Ignore this file.**

A script does all the counting and simulation, without AI. Your job is to read its two-page report and give advice.

## Save tokens

- Read only this file and `score-analysis/out/result.md`. That is about 4,000 tokens in all.
- Never open `client/src/data/`, `local-data/`, `anki-decks/`, `score-analysis/data.json` or the script. They are large and the report already uses them.
- Never work out chapters, scores or chances yourself. If a figure looks wrong, fix the input and run the script again.
- Do the whole answer in one reply. No plan first, no summary of these instructions.

## Steps

**1. Mock results (the student does this, about 5 minutes a test).** Run `node score-analysis/analyse.mjs` once. It creates `score-analysis/my-mocks.txt`. Fill in the wrong and blank question numbers from each finished MadeEasy test (*View Result*). The file explains every line. Only open tests already taken: opening a new one counts as an attempt.

**2. Revision record (automatic).** The script reads what was practised in this app and when.
- App running from this folder: nothing to do.
- App in another folder: add `--data "C:\path\to\local-data"` to the command.
- App used on a website: open it, press F12, choose Console, type `copy(localStorage.getItem("eseOfflineProgressV1"))`, and paste the result into a new file, `score-analysis/my-progress.json`.
- Revised from books or classes as well: add those chapters under `Revision` in `my-mocks.txt`, or they will look unstudied.

**3. Run it again.** `node score-analysis/analyse.mjs` takes a few seconds and needs only Node.js 20 or newer. Fix anything listed under "Fix these first", then run it once more.

**4. Read `score-analysis/out/result.md` and answer** in the format below.

**Can't run commands?** The student runs step 3 and pastes this file and `result.md` into the chat.

**Ran out of tokens or changed AI?** Nothing is lost. The report is a saved file, so the next assistant starts at step 4.

## How to answer

At most 400 words, in this order:

1. **Where you stand:** corrected score of the last mock, the middle forecast for the exam today, and the chance of the target.
2. **What is possible:** the forecast with everything revised, with and without the pace routine, and with 20% slack. Give ranges, not single numbers.
3. **What is holding you back:** the two or three biggest reasons from "What stands out".
4. **Next seven days:** which chapters, in which order, with PYQ and redo counts from the chapter table. At most 8 to 9 hours a day, revision included.
5. **What would change the plan:** the score at the next mock that means it is working, and the one that means it is not.

Be honest. Do not round chances up, and say so if the target is unlikely. Treat every chance as give or take 10 points, more with fewer than three full mocks.

## Advice that holds for most students

- **Order of work:** chapters marked *stale* first, because a quick pass brings them back. Then *none* chapters with the most marks to gain. Skip rare topics in chapters with under 4 questions a year.
- **Revising in the app instead of Anki:** the app does not remind you when a chapter goes stale. Every day, clear the shaky pile, then redo 20 to 30 old PYQs from chapters last worked over 15 days ago.
- **PYQs:** one timed round of the untried 2022-25 questions beats two rounds of everything. Then redo only the wrong ones. Keep ESE 2026 untouched for a full timed mock in the last week.
- **Pace:** practise each chapter at its target seconds, not a flat 72. Theory chapters save the time that Strength of Materials, Fluid Mechanics and Maths need.
- **Paper II routine:** first pass of about 95 minutes, only what takes under a minute. Second pass of about 60, never over 3 minutes on a question. Keep the last 25 for blanks where an option can be ruled out, then the OMR sheet.
- **Guessing:** a wrong answer costs 0.66, so a blind guess gains nothing. Ruling out even one option makes an attempt worth it.
- **Paper I:** marks usually go to wrong answers, not blanks. Recheck two-statement questions before submitting.
- **Current affairs** fade fastest. Do them in the last ten days, mostly June to December of the year before.
- **After each mock:** go through every miss the same evening, redo them the next day, add the test to `my-mocks.txt` and run the script again.

## Wrong MadeEasy answers

`score-analysis/wrong-answer-keys.csv` lists seven questions in Tests 23 to 28 where MadeEasy's answer is wrong, and two that can be argued either way. The script corrects the seven. It needs the option the student picked, on the `picked:` line.

The check covered every question one student missed in all six tests, and everything he got right in Tests 27 and 28. Tests 23 to 26 may still hide a wrong answer among the rest. To add one, append a row with the status `wrong`. Match questions by topic as well as number, in case a test is shuffled.

## How the forecast works

Chapters are grouped by how recently they were revised. The script measures accuracy, blanks and speed in each group, plays both papers thousands of times against the clock with the chapter mix of ESE 2022 to 2026, and then shifts the result by whatever it got wrong when replaying the student's own mocks. The gains from better pace (8% on theory, 15% on calculations) and from the two-pass routine are assumptions, not measurements.
