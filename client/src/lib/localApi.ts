// Client helpers for the local-only endpoints (planner, score, Anki study).

export type Track = "tech" | "nontech";
export type ChapterStatus = "fresh" | "revision" | "done";

export type DeckState = "ok" | "missing" | "incomplete" | "practice";

export interface PlanHistoryItem {
  id: string;
  name: string;
  phase: string;
  share: number;
  picked?: boolean;
}

export interface PlanHistoryDay {
  day: string;
  /** false = the plan for that day was not saved (before history
   *  recording began); items then come from your picks, if any. */
  recorded: boolean;
  tech: PlanHistoryItem[];
  nontech: PlanHistoryItem[];
  anki: Record<string, number>;
}

export interface PlanItem {
  id: string;
  name: string;
  phase: "Study" | "Revise" | "Final revision" | "Catch-up buffer";
  share: number;
  deck: DeckState;
  dedicated?: boolean;
  /** Chosen by you for today (not computed by the planner). */
  picked?: boolean;
}

export interface EveningItem {
  id: string;
  name: string;
  minutes: number;
  left: number;
  total: number;
}

export interface PlanChapter {
  id: string;
  name: string;
  track: Track;
  pinnedLast: boolean;
  dedicated: boolean;
  status: ChapterStatus;
  progress: number;
  pyqReview: boolean;
  deckIncomplete: boolean;
  practiceOnly: boolean;
  deck: DeckState;
  pyqCount: number;
  pyqReviewed: number;
  reviewMinutes: number;
  removed: boolean;
  finalDone: boolean;
  decks: { name: string; total: number; fresh: number }[];
  deckOverride: string[] | null;
  missingDeck: boolean;
  seen: number | null;
  /** Recency-weighted Anki coverage from the last sync (null = never synced / no deck). */
  anki: { total: number; reviewed: number; cov: number; today: number; day: string } | null;
  appSubjs: string[];
  spans: { phase: string; from: string; to: string }[];
}

export interface PlanData {
  ok: boolean;
  error?: string;
  today: string;
  end: string;
  mocks: string[];
  mockSundays: string[];
  exam: string;
  share: Record<Track, number>;
  ankiOnline: boolean;
  ankiSyncedAt: number | null;
  allDecks: string[];
  order: Record<Track, string[]>;
  todayPick: Record<Track, string[] | null>;
  chapters: PlanChapter[];
  days: { day: string; mockSunday: boolean; tech: PlanItem[]; nontech: PlanItem[]; evening: EveningItem[] }[];
  /** Days before today: what the plan said (when recorded) and the Anki
   *  cards reviewed per chapter that day. */
  history?: PlanHistoryDay[];
  tracks: Record<Track, { need: number; buffer: number; compressed: boolean; capacity: number }>;
}

export interface ScoreSubject {
  subj: string;
  name: string;
  weightage: number;
  total: number;
  attempted: number;
  correct: number;
  accuracy: number | null;
  coverage: number;
  point: number;
  upside: number;
}

export interface PaperScore {
  paper: 1 | 2;
  score: number;
  outOf: number;
  questions: number;
  target: number;
  attempted: number;
  totalPyq: number;
  accuracy: number | null;
  subjects: ScoreSubject[];
}

export interface ScoreData {
  ok: boolean;
  error?: string;
  papers: { p1: PaperScore; p2: PaperScore };
  total: { target: number; outOf: number };
  method: string;
}

export interface StudyCard {
  cardId: number;
  deck: string;
  chapterId: string;
  chapter: string;
  track: Track;
  isNew: boolean;
  question: string;
  answer: string;
}

export interface StudyQueue {
  ok: boolean;
  error?: string;
  mode: string;
  cards: StudyCard[];
  decks: string[];
  counts: { due: number; fresh: number };
}

async function json<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined
    ? undefined
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json()) as T;
}

export interface ReviewCard {
  id: number;
  year?: number;
  q?: number;
  paper?: number;
  stem: string;
  options?: string[];
  ans?: string | null;
  back: string;
  theory?: string;
  page?: number | null;
  pdf?: string | null;
  qtype?: string | null;
  source?: string | null;
}

export interface ReviewData {
  ok: boolean;
  error?: string;
  chapterId: string;
  name: string;
  minutes: number;
  ids: number[];
  reviewed: number[];
  flags: Record<string, string>;
  cards: ReviewCard[];
}

export const localApi = {
  review: (chapter: string) => json<ReviewData>(`/api/review?chapter=${encodeURIComponent(chapter)}`),
  plan: () => json<PlanData>("/api/plan"),
  planUpdate: (op: Record<string, unknown>) => json<PlanData>("/api/plan", op),
  planSyncAnki: () => json<PlanData>("/api/plan/sync-anki", {}),
  score: () => json<ScoreData>("/api/score"),
  studyQueue: (mode: string, newLimit: number) => json<StudyQueue>("/api/study/queue", { mode, newLimit }),
  studyAnswer: (cardId: number, ease: number) => json<{ ok: boolean; error?: string }>("/api/study/answer", { cardId, ease }),
};

export function fmtDay(s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", opts);
}
