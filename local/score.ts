// Projected scores for Paper I and Paper II (local build).
//
// Paper I is 200 marks (100 questions), Paper II 300 marks (150 questions).
// A chapter's "weightage marks" are its share of that paper's PYQs
// (2017-2026) times the paper's marks.
//
// Every chapter starts at 25% (roughly what you'd score knowing nothing,
// once negative marking is netted off). As you attempt that chapter's
// PYQs, the estimate moves from 25% toward your real accuracy, in
// proportion to how much of the chapter you have covered:
//
//   projected = (0.25 + (accuracy - 0.25) * attempted / total) * weightage
//
//   accuracy  = right / attempted, using your latest answer to each
//               distinct PYQ (a skip is not an attempt)
//   attempted = distinct PYQs of that chapter you have answered
//   total     = PYQs of that chapter in the deck
//
// So covering more questions is rewarded: a chapter only gets full credit
// for good accuracy once you have actually worked through it.

type Store = { getTable<T>(visitor: string, table: string): Promise<T> };

interface Card {
  id: number;
  kind: string;
  paper?: number;
  subj: string;
  subjName: string;
}

const BASE = 0.25;
const MARKS: Record<1 | 2, number> = { 1: 200, 2: 300 };
const QUESTIONS: Record<1 | 2, number> = { 1: 100, 2: 150 };
const TARGET: Record<1 | 2, number> = { 1: 150, 2: 250 };

export async function computeScore(store: Store, visitor: string, cards: Card[], _today: string) {
  type Ch = { subj: string; name: string; paper: 1 | 2; total: number; ids: Set<number> };
  const chapters = new Map<string, Ch>();
  const chapterOf = new Map<number, Ch>();
  for (const c of cards) {
    if (c.kind !== "pyq") continue;
    const paper: 1 | 2 = c.paper === 1 ? 1 : 2;
    const subj = c.subj === "Construction" ? "CPM" : c.subj;
    const key = `${paper}:${subj}`;
    let ch = chapters.get(key);
    if (!ch) {
      ch = { subj, name: c.subjName, paper, total: 0, ids: new Set() };
      chapters.set(key, ch);
    }
    if (c.subj === "CPM") ch.name = c.subjName;
    ch.total += 1;
    ch.ids.add(c.id);
    chapterOf.set(c.id, ch);
  }

  // Latest non-skip answer per card.
  const outcomes = ((await store.getTable<any[]>(visitor, "attempt_outcomes")) ?? []).filter(
    (r) => r && !r.__del && typeof r.cardId === "number" && !r.skip,
  );
  const latest = new Map<number, { correct: boolean; ts: number }>();
  for (const r of outcomes) {
    const ts = typeof r.ts === "number" ? r.ts : 0;
    const prev = latest.get(r.cardId);
    if (!prev || ts >= prev.ts) latest.set(r.cardId, { correct: !!r.correct, ts });
  }
  const perCh = new Map<Ch, { a: number; c: number }>();
  for (const [id, o] of latest) {
    const ch = chapterOf.get(id);
    if (!ch) continue;
    const e = perCh.get(ch) ?? { a: 0, c: 0 };
    e.a += 1;
    e.c += o.correct ? 1 : 0;
    perCh.set(ch, e);
  }

  const r1 = (x: number) => Math.round(x * 10) / 10;
  function paper(p: 1 | 2) {
    const list = [...chapters.values()].filter((c) => c.paper === p);
    const totalPyq = list.reduce((s, c) => s + c.total, 0) || 1;
    const subjects = list
      .map((ch) => {
        const weightage = (ch.total / totalPyq) * MARKS[p];
        const e = perCh.get(ch) ?? { a: 0, c: 0 };
        const accuracy = e.a ? e.c / e.a : null;
        const coverage = e.a / ch.total;
        const frac = BASE + ((accuracy ?? BASE) - BASE) * coverage;
        const point = frac * weightage;
        // What this chapter would give at full coverage with 80% accuracy,
        // minus what it gives now: where the marks are.
        const upside = Math.max(0, 0.8 * weightage - point);
        return {
          subj: ch.subj,
          name: ch.name,
          weightage: r1(weightage),
          total: ch.total,
          attempted: e.a,
          correct: e.c,
          accuracy,
          coverage,
          point: r1(point),
          upside: r1(upside),
        };
      })
      .sort((a, b) => b.weightage - a.weightage);
    const score = Math.round(subjects.reduce((s, x) => s + x.point, 0));
    const attempted = subjects.reduce((s, x) => s + x.attempted, 0);
    const correct = subjects.reduce((s, x) => s + x.correct, 0);
    return {
      paper: p,
      score,
      outOf: MARKS[p],
      questions: QUESTIONS[p],
      target: TARGET[p],
      attempted,
      totalPyq: list.reduce((s, c) => s + c.total, 0),
      accuracy: attempted ? correct / attempted : null,
      subjects,
    };
  }

  return {
    papers: { p1: paper(1), p2: paper(2) },
    total: { target: TARGET[1] + TARGET[2], outOf: MARKS[1] + MARKS[2] },
    method:
      "Each chapter starts at 25% of its weightage marks and moves toward your real accuracy as you cover its PYQs: (0.25 + (accuracy − 0.25) × attempted ÷ total) × weightage. Weightage = the chapter's share of that paper's 2017–2026 PYQs × the paper's marks (Paper I 200, Paper II 300). Accuracy uses your latest answer to each question; skips aren't attempts.",
  };
}
