// Chapter planner (local build), v2.
//
// Whole ESE Prelims syllabus as chapters:
//   * Technical = Paper II Civil (300 marks)
//   * Non-tech  = Paper I GS & Engineering Aptitude (200 marks)
// Every day carries both tracks in a 3 : 2 time split (300 : 200 marks).
//
// CALENDAR
//   today -> 26 Jan 2027  study + revision
//   alternate Sundays from 13 Dec (13 Dec, 27 Dec, 10 Jan, 24 Jan):
//                          relaxed mock-test days, 40% of a normal load
//   27-30 Jan             full mocks + quick revision
//   31 Jan                exam
//
// EACH TRACK, in order
//   phase A   every chapter in YOUR order: full study ("fresh", minus the
//             % you have already done) or a shorter pass ("revision");
//             "done" skips straight to phase B. Steel sits last on the
//             technical side as one dedicated block.
//   buffer    catch-up days: whatever time is left after phase A and B at
//             the default pace. Falling behind eats into the buffer
//             first, never into the final revision.
//   phase B   quick final revision of every chapter, same order
//   last      Current Affairs (non-tech), always at the very end
// The plan is rebuilt every day from today, so a missed day simply moves
// the remaining work forward and the buffer shrinks. If the buffer runs
// out, the plan compresses to still finish on 26 Jan and says so.
//
// EVENING PYQ REVIEW (after 8 PM): for each ticked chapter, a timed pass
// over its PYQs (30 s a question, 15-90 min), spread over the days its
// phase-A block runs (or its final revision, if marked done).

import fs from "node:fs";
import path from "node:path";

export type Track = "tech" | "nontech";
export type Status = "fresh" | "revision" | "done";

export interface ChapterDef {
  id: string;
  name: string;
  track: Track;
  /** PYQ subject keys belonging to this chapter (app cards' `subj`). */
  appSubjs: string[];
  /** Optional keyword filter on those PYQs (e.g. Hydraulic Machines
   *  inside Fluid); `pyqExclude` takes the complement. */
  pyqMatch?: RegExp;
  pyqExclude?: RegExp;
  deckHints: string[];
  fresh: number;
  rev: number;
  pinnedLast?: boolean;
  dedicated?: boolean;
}

const HM_RE = /turbine|pump|hydraulic machine|specific speed|draft tube|pelton|francis|kaplan|reciprocating|centrifugal|impeller|cavitation|surge tank|hydel|hydro-?power|hydroelectric|penstock|governing|runner|unit speed|unit power|bucket/i;

export const CHAPTERS: ChapterDef[] = [
  // ---- Technical: Paper II Civil ----
  { id: "structural", name: "Structural Analysis", track: "tech", appSubjs: ["Structural"], deckHints: ["Structural Analysis"], fresh: 4, rev: 1.5 },
  { id: "som", name: "Strength of Materials", track: "tech", appSubjs: ["SOM"], deckHints: ["Strength of Materials", "SOM"], fresh: 4, rev: 1.5 },
  { id: "bmc", name: "Building Materials", track: "tech", appSubjs: ["BMC"], deckHints: ["Building Materials", "BMC"], fresh: 4, rev: 1.5 },
  { id: "hydrology", name: "Hydrology", track: "tech", appSubjs: ["Hydrology"], deckHints: ["Hydrology"], fresh: 2.5, rev: 1 },
  { id: "ocf", name: "Open Channel Flow", track: "tech", appSubjs: ["OCF"], deckHints: ["Open Channel Flow", "OCF"], fresh: 2, rev: 1 },
  { id: "fluid", name: "Fluid Mechanics", track: "tech", appSubjs: ["Fluid"], pyqExclude: HM_RE, deckHints: ["Fluid Mechanics"], fresh: 3.5, rev: 1.5 },
  { id: "hm", name: "Hydraulic Machines & Hydropower", track: "tech", appSubjs: ["Fluid"], pyqMatch: HM_RE, deckHints: ["Hydraulic Machines", "Hydraulic Machine", "Hydropower", "Turbines"], fresh: 2.5, rev: 1 },
  { id: "irrigation", name: "Irrigation & Water Resources", track: "tech", appSubjs: ["Irrigation"], deckHints: ["Irrigation Engineering", "Irrigation"], fresh: 3, rev: 1.5 },
  { id: "survey", name: "Surveying & Geology", track: "tech", appSubjs: ["Survey"], deckHints: ["Surveying", "Geology"], fresh: 3.5, rev: 1.5 },
  { id: "environment", name: "Environmental Engineering", track: "tech", appSubjs: ["Environment"], deckHints: ["Environment Engineering", "Environmental Engineering"], fresh: 4, rev: 2 },
  { id: "geotech", name: "Geotechnical & Foundation Engineering", track: "tech", appSubjs: ["Soil"], deckHints: ["Geotechnical Engineering", "Geotechnical", "Soil Mechanics"], fresh: 4, rev: 2 },
  { id: "rcc", name: "RCC & Masonry Design", track: "tech", appSubjs: ["RCC"], deckHints: ["RCC", "Masonry"], fresh: 4, rev: 1.5 },
  { id: "cpm", name: "Construction Practice, Planning & Management", track: "tech", appSubjs: ["CPM", "Construction"], deckHints: ["Construction Planning Management", "Construction Planning", "CPM"], fresh: 3.5, rev: 1.5 },
  { id: "highway", name: "Highway Engineering", track: "tech", appSubjs: ["Highway"], deckHints: ["Highway"], fresh: 3, rev: 1 },
  { id: "railway", name: "Railways, Airports, Docks, Harbours & Tunnels", track: "tech", appSubjs: ["Railway"], deckHints: ["Railway", "Railways", "Airport", "Airports", "Docks", "Harbour", "Harbours", "Tunnel", "Tunnels", "Tunneling", "Tunnelling"], fresh: 3, rev: 1 },
  { id: "steel", name: "Steel Design", track: "tech", appSubjs: ["Steel"], deckHints: ["Steel"], fresh: 6, rev: 1.5, dedicated: true },
  // ---- Non-tech: Paper I GS & Engineering Aptitude ----
  { id: "maths", name: "Engineering Mathematics & Numerical Analysis", track: "nontech", appSubjs: ["P1Maths"], deckHints: ["Engineering Mathematics", "Mathematics", "Maths"], fresh: 5, rev: 1 },
  { id: "energy", name: "Basics of Energy & Environment", track: "nontech", appSubjs: ["P1Energy"], deckHints: ["Energy and Environment", "Energy & Environment"], fresh: 3, rev: 1 },
  { id: "pm", name: "Basics of Project Management", track: "nontech", appSubjs: ["P1PM"], deckHints: ["Project Management"], fresh: 3, rev: 1 },
  { id: "ict", name: "Information & Communication Technology (ICT)", track: "nontech", appSubjs: ["P1ICT"], deckHints: ["ICT", "Information and Communication"], fresh: 4, rev: 1 },
  { id: "matsci", name: "Basics of Material Science & Engineering", track: "nontech", appSubjs: ["P1MatSci"], deckHints: ["Material Science", "Materials Science"], fresh: 3, rev: 1 },
  { id: "aptitude", name: "Engineering Aptitude, Logical Reasoning & Analytical Ability", track: "nontech", appSubjs: ["P1Aptitude"], deckHints: ["Aptitude", "Reasoning"], fresh: 5, rev: 1 },
  { id: "design", name: "General Principles of Design, Drawing & Safety", track: "nontech", appSubjs: ["P1Design"], deckHints: ["Design, Drawing", "Design Drawing", "Drawing", "Safety"], fresh: 3, rev: 0.75 },
  { id: "standards", name: "Standards & Quality Practices", track: "nontech", appSubjs: ["P1Standards"], deckHints: ["Standards", "Quality"], fresh: 3, rev: 0.75 },
  { id: "ethics", name: "Ethics & Values in Engineering", track: "nontech", appSubjs: ["P1Ethics"], deckHints: ["Engineering Ethics", "Ethics"], fresh: 1.5, rev: 0.75 },
  { id: "ca", name: "Current Affairs", track: "nontech", appSubjs: ["P1CA"], deckHints: ["Current Affairs"], fresh: 6, rev: 0, pinnedLast: true },
];

const BY_ID = new Map(CHAPTERS.map((c) => [c.id, c]));

/** First setup. Fresh chapters early, already-studied ones as revision
 *  passes, Railways late and Steel as the last dedicated block. */
const DEFAULT_ORDER: Record<Track, string[]> = {
  tech: ["structural", "som", "bmc", "hydrology", "ocf", "fluid", "hm", "irrigation", "survey", "environment", "geotech", "rcc", "cpm", "highway", "railway", "steel"],
  nontech: ["maths", "energy", "pm", "ict", "matsci", "aptitude", "design", "standards", "ethics"],
};
const DEFAULT_REVISION = ["som", "fluid", "irrigation", "environment", "geotech", "rcc", "cpm", "ethics"];
const DEFAULT_PROGRESS: Record<string, number> = { highway: 0.5 };
const DEFAULT_PYQ_REVIEW = ["fluid", "hm", "ocf", "cpm", "ethics", "irrigation"];
const DEFAULT_DECK_INCOMPLETE = ["maths"];
const DEFAULT_PRACTICE_ONLY = ["aptitude", "ca"];

export const PLAN_END = "2027-01-26";
export const MOCK_DAYS = ["2027-01-27", "2027-01-28", "2027-01-29", "2027-01-30"];
export const MOCK_SUNDAYS = ["2026-12-13", "2026-12-27", "2027-01-10", "2027-01-24"];
export const EXAM_DAY = "2027-01-31";
export const TRACK_SHARE: Record<Track, number> = { tech: 0.6, nontech: 0.4 };
const MOCK_SUNDAY_LOAD = 0.4;
const FINAL_REV: Record<Track, number> = { tech: 0.4, nontech: 0.3 };
const REVIEW_SEC_PER_Q = 30;

interface DeckStat {
  name: string;
  total: number;
  fresh: number;
}

interface PlanState {
  v: 2;
  createdAt: string;
  order: Record<Track, string[]>;
  status: Record<string, Status>;
  removed: string[];
  deckOverride: Record<string, string[]>;
  finalDone: string[];
  progress: Record<string, number>;
  pyqReview: string[];
  deckIncomplete: string[];
  practiceOnly: string[];
  reviewed: Record<string, number[]>;
  flags: Record<string, string>;
  deckCache: DeckStat[];
  deckCacheAt: number;
  /** Your own choice of chapters for a day, per track (overrides the
   *  computed slot for that day; the rest of the plan moves on a day). */
  picks: Record<string, Partial<Record<Track, string[]>>>;
  /** Day a chapter's "% done" was last set by hand: picked days before
   *  it are already reflected in that number and are not credited again. */
  progressSetDay: Record<string, string>;
  /** Revision coverage read from Anki by the "Sync with Anki" action:
   *  each card counts by how recently it was last reviewed (see
   *  recencyWeight), so a chapter studied long ago slowly asks for
   *  revision again. `today` = cards of the chapter reviewed today. */
  ankiCov: Record<string, AnkiCov>;
  ankiCovAt: number;
  /** What the plan said for each day, frozen as the day goes by: the
   *  last version of that day's row (tech / non-tech chapters). */
  history: Record<string, { tech: HistItem[]; nontech: HistItem[] }>;
  /** Distinct Anki cards reviewed per chapter per day (from Sync). */
  ankiDaily: Record<string, Record<string, number>>;
}

export interface HistItem {
  id: string;
  name: string;
  phase: string;
  share: number;
  picked?: boolean;
}

export interface AnkiCov {
  total: number;
  reviewed: number;
  cov: number;
  today: number;
  day: string;
}

/** Credit for a card by days since its last Anki review: up to 5 days
 *  full, then 0.75 (to 10), 0.5 (to 20), 0.25 (beyond); never = 0. */
export function recencyWeight(days: number): number {
  if (days <= 5) return 1;
  if (days <= 10) return 0.75;
  if (days <= 20) return 0.5;
  return 0.25;
}

type Anki = <T = any>(action: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;

export interface PyqCard {
  id: number;
  kind: string;
  subj: string;
  stem?: string;
  title?: string;
}

function dayStr(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseDay(s: string): Date {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(s: string, n: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return dayStr(d);
}
function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000);
}
function escRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createPlanner(opts: { dataDir: string; anki: Anki; cards: () => PyqCard[] }) {
  const file = path.join(opts.dataDir, "planner.json");
  let state = load();

  function defaults(): PlanState {
    const status: Record<string, Status> = {};
    for (const c of CHAPTERS) status[c.id] = DEFAULT_REVISION.includes(c.id) ? "revision" : "fresh";
    return {
      v: 2,
      createdAt: dayStr(new Date()),
      order: { tech: [...DEFAULT_ORDER.tech], nontech: [...DEFAULT_ORDER.nontech] },
      status,
      removed: [],
      deckOverride: {},
      finalDone: [],
      progress: { ...DEFAULT_PROGRESS },
      pyqReview: [...DEFAULT_PYQ_REVIEW],
      deckIncomplete: [...DEFAULT_DECK_INCOMPLETE],
      practiceOnly: [...DEFAULT_PRACTICE_ONLY],
      reviewed: {},
      flags: {},
      deckCache: [],
      deckCacheAt: 0,
      picks: {},
      progressSetDay: {},
      ankiCov: {},
      ankiCovAt: 0,
      history: {},
      ankiDaily: {},
    };
  }

  function load(): PlanState {
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<PlanState> & { v?: number };
      // v1 files (first version) start over on the v2 defaults, keeping
      // only the deck cache; nothing in v1 was user-entered beyond tests.
      if (raw.v !== 2) return { ...defaults(), deckCache: raw.deckCache ?? [], deckCacheAt: raw.deckCacheAt ?? 0 };
      const s = { ...defaults(), ...raw } as PlanState;
      for (const t of ["tech", "nontech"] as Track[]) {
        const known = new Set(s.order[t]);
        for (const c of CHAPTERS) if (c.track === t && !c.pinnedLast && !known.has(c.id)) s.order[t].push(c.id);
        s.order[t] = s.order[t].filter((id) => BY_ID.get(id)?.track === t && !BY_ID.get(id)?.pinnedLast);
      }
      for (const c of CHAPTERS) if (!s.status[c.id]) s.status[c.id] = "fresh";
      return s;
    } catch {
      return defaults();
    }
  }

  function save(): void {
    fs.mkdirSync(opts.dataDir, { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), "utf8");
    fs.renameSync(tmp, file);
  }
  save();

  async function refreshDecks(): Promise<boolean> {
    try {
      // By id: sub-decks of different chapters share names ("Part 4 - Rarely asked").
      const ids = await opts.anki<Record<string, number>>("deckNamesAndIds", {}, 4000);
      const names = Object.keys(ids).filter((n) => n !== "Default" && !n.startsWith("ESE Civil PYQ"));
      const full = new Map(names.map((n) => [String(ids[n]), n]));
      const stats = await opts.anki<Record<string, any>>("getDeckStats", { decks: names }, 8000);
      state.deckCache = Object.entries(stats).map(([did, s]: [string, any]) => ({
        name: full.get(did) ?? full.get(String(s.deck_id)) ?? String(s.name),
        total: Number(s.total_in_deck) || 0,
        fresh: Number(s.new_count) || 0,
      }));
      state.deckCacheAt = Date.now();
      save();
      return true;
    } catch {
      return false;
    }
  }

  function ownerOf(deck: string): string | null {
    for (const c of CHAPTERS) if (state.deckOverride[c.id]?.some((o) => deck === o || deck.startsWith(o + "::"))) return c.id;
    // The top deck's own name decides ("Part 3 - Safety net" is not the
    // Safety chapter); the full name only if that says nothing.
    for (const name of [deck.split("::")[0]!, deck]) {
      for (const c of CHAPTERS) {
        if (state.deckOverride[c.id]) continue;
        if (c.deckHints.some((h) => new RegExp(`(^|[^A-Za-z])${escRe(h)}([^A-Za-z]|$)`, "i").test(name))) return c.id;
      }
    }
    return null;
  }

  function decksFor(id: string): DeckStat[] {
    const ov = state.deckOverride[id];
    if (ov) return state.deckCache.filter((d) => ov.some((o) => d.name === o || d.name.startsWith(o + "::")));
    return state.deckCache.filter((d) => ownerOf(d.name) === id);
  }

  /** Deck state for the UI: ok / missing / incomplete / not needed. */
  function deckState(id: string): "ok" | "missing" | "incomplete" | "practice" {
    if (state.practiceOnly.includes(id)) return "practice";
    if (decksFor(id).length === 0) return "missing";
    if (state.deckIncomplete.includes(id)) return "incomplete";
    return "ok";
  }

  /** Synced Anki coverage for a chapter, or null if never synced / no deck.
   *  Today's reviews only count once today's sync is in, which is what the
   *  sync button is for. */
  function covOf(id: string, _today: string): number | null {
    const c = state.ankiCov?.[id];
    if (!c || !c.total || state.deckIncomplete.includes(id)) return null;
    return Math.max(0, Math.min(1, c.cov));
  }

  /** Read every card of each chapter's decks from Anki, find its last
   *  review, and store recency-weighted coverage + today's count. */
  let syncing = false;
  async function syncAnki(today: string): Promise<{ chapters: number; cards: number }> {
    await refreshDecks();
    const out: Record<string, AnkiCov> = {};
    const daily: Record<string, Record<string, number>> = {};
    const since = state.createdAt || today;
    let cards = 0;
    const now = parseDay(today).getTime();
    for (const c of CHAPTERS) {
      const ds = decksFor(c.id);
      if (!ds.length) continue;
      const q = ds.map((d) => `deck:"${d.name.replace(/"/g, '\\"')}"`).join(" OR ");
      const cids = await opts.anki<number[]>("findCards", { query: q }, 20000);
      let reviewed = 0, sum = 0, todayN = 0;
      for (let i = 0; i < cids.length; i += 400) {
        const batch = cids.slice(i, i + 400);
        const revs = await opts.anki<Record<string, { id: number }[]>>("getReviewsOfCards", { cards: batch }, 30000);
        for (const cid of batch) {
          const list = revs[String(cid)] ?? [];
          if (!list.length) continue;
          const perDay = new Set(list.map((r) => dayStr(new Date(r.id))));
          for (const dd of perDay) {
            if (dd < since) continue;
            const m = (daily[c.id] ??= {});
            m[dd] = (m[dd] ?? 0) + 1;
          }
          const last = Math.max(...list.map((r) => r.id));
          const lastDay = dayStr(new Date(last));
          const days = Math.round((now - parseDay(lastDay).getTime()) / 86400000);
          reviewed++;
          sum += recencyWeight(days);
          if (lastDay === today) todayN++;
        }
      }
      cards += cids.length;
      out[c.id] = { total: cids.length, reviewed, cov: cids.length ? sum / cids.length : 0, today: todayN, day: today };
    }
    state.ankiCov = out;
    state.ankiDaily = daily;
    state.ankiCovAt = Date.now();
    save();
    return { chapters: Object.keys(out).length, cards };
  }

  function seenShare(id: string): number | null {
    const ds = decksFor(id);
    const total = ds.reduce((s, d) => s + d.total, 0);
    if (!total || state.deckIncomplete.includes(id)) return null;
    const fresh = ds.reduce((s, d) => s + d.fresh, 0);
    return Math.max(0, Math.min(1, 1 - fresh / total));
  }

  /** PYQ card ids belonging to a chapter. */
  function pyqIds(id: string): number[] {
    const def = BY_ID.get(id);
    if (!def) return [];
    return opts
      .cards()
      .filter((c) => c.kind === "pyq" && def.appSubjs.includes(c.subj))
      .filter((c) => {
        const t = `${c.stem ?? ""} ${c.title ?? ""}`;
        if (def.pyqMatch && !def.pyqMatch.test(t)) return false;
        if (def.pyqExclude && def.pyqExclude.test(t)) return false;
        return true;
      })
      .map((c) => c.id);
  }

  function reviewMinutes(id: string): number {
    const n = pyqIds(id).length;
    if (!n) return 0;
    return Math.max(15, Math.min(90, Math.round((n * REVIEW_SEC_PER_Q) / 60 / 5) * 5));
  }

  interface Entry {
    id: string;
    phase: "Study" | "Revise" | "Final revision" | "Catch-up buffer";
    effort: number;
    start: number;
    end: number;
  }

  function capacityOf(day: string): number {
    return MOCK_SUNDAYS.includes(day) ? MOCK_SUNDAY_LOAD : 1;
  }

  /** Days of work already done on a chapter through your own day picks
   *  (each past picked day = one slot, split between the chapters picked). */
  function pickedCredit(id: string, track: Track, today: string): number {
    let credit = 0;
    const since = state.progressSetDay[id] ?? "";
    for (const [day, p] of Object.entries(state.picks)) {
      if (day >= today || day < since) continue;
      const ids = p[track] ?? [];
      if (ids.includes(id)) credit += capacityOf(day) / ids.length;
    }
    return credit;
  }

  function trackEntries(track: Track, today: string): { a: Entry[]; b: Entry[]; last: Entry[] } {
    const a: Entry[] = [];
    const b: Entry[] = [];
    const last: Entry[] = [];
    const removed = new Set(state.removed);
    for (const id of state.order[track]) {
      if (removed.has(id)) continue;
      const st = state.status[id];
      if (st === "done") continue;
      const def = BY_ID.get(id)!;
      if (st === "fresh") {
        // With an Anki sync, the recency-weighted coverage of the chapter's
        // deck is the measure of work done (it already includes past picked
        // days, so those aren't credited again); your own "% done" still
        // wins if it is higher. Without a sync: your "% done", else the
        // share of the deck already seen, plus picked-day credit.
        const cov = covOf(id, today);
        const own = state.progress[id] ?? 0;
        const done = cov != null ? Math.max(own, cov) : own > 0 ? own : seenShare(id) ?? 0;
        const credit = cov != null ? 0 : pickedCredit(id, track, today);
        a.push({ id, phase: "Study", effort: Math.max(def.fresh * 0.2, def.fresh * (1 - done) - credit), start: 0, end: 0 });
      } else {
        const cov = covOf(id, today);
        const own = state.progress[id] ?? 0;
        const done = cov != null ? Math.max(own, cov) : own;
        const credit = cov != null ? 0 : pickedCredit(id, track, today);
        a.push({ id, phase: "Revise", effort: Math.max(def.rev * 0.15, def.rev * (1 - done) - credit), start: 0, end: 0 });
      }
    }
    for (const id of state.order[track]) {
      if (removed.has(id) || state.finalDone.includes(id)) continue;
      b.push({ id, phase: "Final revision", effort: FINAL_REV[track], start: 0, end: 0 });
    }
    for (const c of CHAPTERS) {
      if (c.track === track && c.pinnedLast && !removed.has(c.id) && state.status[c.id] !== "done") {
        last.push({ id: c.id, phase: "Study", effort: c.fresh * (1 - (state.progress[c.id] ?? 0)), start: 0, end: 0 });
      }
    }
    return { a, b, last };
  }

  function layout(today: string) {
    const n = Math.max(0, daysBetween(today, PLAN_END) + 1);
    const dayList = Array.from({ length: n }, (_, i) => addDays(today, i));
    const capsAll = dayList.map(capacityOf);
    const capTotal = capsAll.reduce((s, c) => s + c, 0);
    const pickToday = (t: Track): string[] =>
      (state.picks[today]?.[t] ?? []).filter((id) => BY_ID.get(id)?.track === t && !state.removed.includes(id));
    // A track you picked chapters for today starts its computed queue tomorrow.
    const makePos = (caps: number[]) => {
      const cum: number[] = [0];
      for (const c of caps) cum.push((cum[cum.length - 1] ?? 0) + c);
      return (x: number): number => {
        if (x <= 0) return caps[0] === 0 && n > 1 ? 1 : 0;
        for (let d = 0; d < n; d++) {
          const lo = cum[d] ?? 0;
          const hi = cum[d + 1] ?? lo;
          if (hi <= lo) continue;
          if (x <= hi + 1e-9) return d + (x - lo) / (hi - lo);
        }
        return n;
      };
    };

    const tracks: Record<Track, { entries: Entry[]; need: number; buffer: number; compressed: boolean; cap: number }> = {
      tech: { entries: [], need: 0, buffer: 0, compressed: false, cap: capTotal },
      nontech: { entries: [], need: 0, buffer: 0, compressed: false, cap: capTotal },
    };
    for (const t of ["tech", "nontech"] as Track[]) {
      const caps = pickToday(t).length ? capsAll.map((c, i) => (i === 0 ? 0 : c)) : capsAll;
      const toDayPos = makePos(caps);
      const capT = caps.reduce((s, c) => s + c, 0);
      const { a, b, last } = trackEntries(t, today);
      const need = [...a, ...b, ...last].reduce((s, e) => s + e.effort, 0);
      const spare = capT - need;
      const scale = spare >= 0 ? 1 : need > 0 ? capT / need : 0;
      const entries: Entry[] = [...a];
      if (spare > 0.05) entries.push({ id: "__buffer", phase: "Catch-up buffer", effort: spare, start: 0, end: 0 });
      entries.push(...b, ...last);
      let at = 0;
      for (const e of entries) {
        const eff = e.id === "__buffer" ? e.effort : e.effort * scale;
        e.start = toDayPos(at);
        at += eff;
        e.end = toDayPos(at);
      }
      tracks[t] = { entries, need, buffer: Math.max(0, spare), compressed: spare < 0, cap: capT };
    }

    const reviewSet = new Set(state.pyqReview.filter((id) => !state.removed.includes(id)));
    const reviewSpan = new Map<string, Entry>();
    for (const t of ["tech", "nontech"] as Track[]) {
      for (const e of tracks[t].entries) {
        if (!reviewSet.has(e.id) || reviewSpan.has(e.id)) continue;
        if (e.phase === "Study" || e.phase === "Revise") reviewSpan.set(e.id, e);
      }
      for (const e of tracks[t].entries) {
        if (reviewSet.has(e.id) && !reviewSpan.has(e.id) && e.phase === "Final revision") reviewSpan.set(e.id, e);
      }
    }

    const days = dayList.map((day, d) => {
      const row = {
        day,
        mockSunday: MOCK_SUNDAYS.includes(day),
        tech: [] as any[],
        nontech: [] as any[],
        evening: [] as { id: string; name: string; minutes: number; left: number; total: number }[],
      };
      for (const t of ["tech", "nontech"] as Track[]) {
        const picked = d === 0 ? pickToday(t) : [];
        for (const id of picked) {
          const def = BY_ID.get(id)!;
          const st = state.status[id];
          row[t].push({
            id,
            name: def.name,
            phase: st === "fresh" ? "Study" : st === "done" ? "Final revision" : "Revise",
            share: Math.round((1 / picked.length) * 100) / 100,
            deck: deckState(id),
            picked: true,
          });
        }
        if (picked.length) continue;
        for (const e of tracks[t].entries) {
          const share = Math.min(d + 1, e.end) - Math.max(d, e.start);
          if (share < 0.08) continue;
          if (e.id === "__buffer") {
            row[t].push({ id: "__buffer", name: "Catch-up buffer", phase: e.phase, share: Math.round(share * 100) / 100, deck: "ok" });
            continue;
          }
          const def = BY_ID.get(e.id)!;
          row[t].push({
            id: e.id,
            name: def.name,
            phase: e.phase,
            share: Math.round(share * 100) / 100,
            deck: deckState(e.id),
            dedicated: !!def.dedicated && e.phase === "Study",
          });
        }
      }
      for (const [id, e] of reviewSpan) {
        const share = Math.min(d + 1, e.end) - Math.max(d, e.start);
        const len = Math.max(0.01, e.end - e.start);
        if (share < 0.08) continue;
        const total = reviewMinutes(id);
        const ids = pyqIds(id);
        const done = new Set(state.reviewed[id] ?? []);
        const left = ids.filter((x) => !done.has(x)).length;
        const minutes = total ? Math.max(10, Math.round((total * Math.min(1, share / len)) / 5) * 5) : 0;
        row.evening.push({ id, name: BY_ID.get(id)!.name, minutes, left, total: ids.length });
      }
      return row;
    });

    const spans: Record<string, { phase: string; from: string; to: string }[]> = {};
    for (const t of ["tech", "nontech"] as Track[]) {
      for (const e of tracks[t].entries) {
        (spans[e.id] ??= []).push({
          phase: e.phase,
          from: addDays(today, Math.floor(e.start)),
          to: addDays(today, Math.max(Math.floor(e.start), Math.ceil(e.end) - 1)),
        });
      }
    }
    return {
      days,
      spans,
      tracks: {
        tech: { need: tracks.tech.need, buffer: tracks.tech.buffer, compressed: tracks.tech.compressed, capacity: tracks.tech.cap },
        nontech: { need: tracks.nontech.need, buffer: tracks.nontech.buffer, compressed: tracks.nontech.compressed, capacity: tracks.nontech.cap },
      },
    };
  }

  async function get(today: string) {
    const online = await refreshDecks();
    // Keep the Anki coverage fresh without blocking the page: re-sync in
    // the background when the last sync is over 20 minutes old.
    if (online && !syncing && Date.now() - (state.ankiCovAt || 0) > 20 * 60000) {
      syncing = true;
      void syncAnki(today).catch(() => undefined).finally(() => { syncing = false; });
    }
    const { days, spans, tracks } = layout(today);
    // Freeze today's row as the plan for today (latest version wins).
    const row0 = days[0];
    if (row0 && row0.day === today) {
      const slim = (xs: any[]): HistItem[] =>
        xs.map((x) => ({ id: x.id, name: x.name, phase: x.phase, share: x.share, ...(x.picked ? { picked: true } : {}) }));
      const snap = { tech: slim(row0.tech), nontech: slim(row0.nontech) };
      if (JSON.stringify(state.history[today]) !== JSON.stringify(snap)) {
        state.history[today] = snap;
        save();
      }
    }
    const history: { day: string; recorded: boolean; tech: HistItem[]; nontech: HistItem[]; anki: Record<string, number> }[] = [];
    for (let d = state.createdAt || today; d < today; d = addDays(d, 1)) {
      const h = state.history[d];
      const fromPick = (t: Track): HistItem[] =>
        (state.picks[d]?.[t] ?? []).map((id) => ({ id, name: BY_ID.get(id)?.name ?? id, phase: "", share: 1, picked: true }));
      const anki: Record<string, number> = {};
      for (const [cid, m] of Object.entries(state.ankiDaily ?? {})) if (m[d]) anki[cid] = m[d]!;
      history.push({
        day: d,
        recorded: !!h,
        tech: h ? h.tech : fromPick("tech"),
        nontech: h ? h.nontech : fromPick("nontech"),
        anki,
      });
    }
    const chapters = CHAPTERS.map((c) => {
      const ds = decksFor(c.id);
      const ids = pyqIds(c.id);
      const rv = new Set(state.reviewed[c.id] ?? []);
      return {
        id: c.id,
        name: c.name,
        track: c.track,
        pinnedLast: !!c.pinnedLast,
        dedicated: !!c.dedicated,
        status: state.status[c.id],
        removed: state.removed.includes(c.id),
        finalDone: state.finalDone.includes(c.id),
        progress: state.progress[c.id] ?? 0,
        pyqReview: state.pyqReview.includes(c.id),
        deckIncomplete: state.deckIncomplete.includes(c.id),
        practiceOnly: state.practiceOnly.includes(c.id),
        deck: deckState(c.id),
        decks: ds,
        deckOverride: state.deckOverride[c.id] ?? null,
        missingDeck: deckState(c.id) === "missing",
        seen: seenShare(c.id),
        anki: state.ankiCov?.[c.id] ?? null,
        appSubjs: c.appSubjs,
        pyqCount: ids.length,
        pyqReviewed: ids.filter((x) => rv.has(x)).length,
        reviewMinutes: reviewMinutes(c.id),
        spans: spans[c.id] ?? [],
      };
    });
    return {
      today,
      end: PLAN_END,
      mocks: MOCK_DAYS,
      mockSundays: MOCK_SUNDAYS,
      exam: EXAM_DAY,
      share: TRACK_SHARE,
      ankiOnline: online,
      ankiSyncedAt: state.ankiCovAt || null,
      deckCacheAt: state.deckCacheAt,
      allDecks: state.deckCache.map((d) => d.name).sort(),
      order: state.order,
      todayPick: { tech: state.picks[today]?.tech ?? null, nontech: state.picks[today]?.nontech ?? null },
      chapters,
      days,
      history,
      tracks,
    };
  }

  function toggle(list: string[], id: string, on: boolean): string[] {
    const out = list.filter((x) => x !== id);
    if (on) out.push(id);
    return out;
  }

  function update(op: Record<string, any>): void {
    const id = String(op.id ?? "");
    const def = BY_ID.get(id);
    if (op.op === "today") {
      // { op: "today", day, track, ids: string[] | null }
      const day = String(op.day || "");
      const track = op.track as Track;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (track !== "tech" && track !== "nontech")) throw new Error("Bad day or track");
      const ids = Array.isArray(op.ids) ? [...new Set((op.ids as unknown[]).map(String))].filter((x) => BY_ID.get(x)?.track === track) : [];
      const p = { ...(state.picks[day] ?? {}) };
      if (ids.length) p[track] = ids;
      else delete p[track];
      if (Object.keys(p).length) state.picks[day] = p;
      else delete state.picks[day];
      save();
      return;
    }
    if (op.op !== "reset" && !def) throw new Error("Unknown chapter");
    switch (op.op) {
      case "move": {
        if (def!.pinnedLast) throw new Error("This chapter cannot be moved");
        const list = state.order[def!.track];
        const from = list.indexOf(id);
        let to = typeof op.toIndex === "number" ? op.toIndex : from + Number(op.dir || 0);
        to = Math.max(0, Math.min(list.length - 1, to));
        list.splice(from, 1);
        list.splice(to, 0, id);
        break;
      }
      case "status":
        if (!["fresh", "revision", "done"].includes(op.status)) throw new Error("Bad status");
        state.status[id] = op.status;
        state.removed = state.removed.filter((x) => x !== id);
        break;
      case "removed":
        state.removed = toggle(state.removed, id, !!op.removed);
        break;
      case "progress":
        state.progress[id] = Math.max(0, Math.min(0.95, Number(op.value) || 0));
        if (typeof op.day === "string") state.progressSetDay[id] = op.day;
        break;
      case "pyqReview":
        state.pyqReview = toggle(state.pyqReview, id, !!op.on);
        break;
      case "deckIncomplete":
        state.deckIncomplete = toggle(state.deckIncomplete, id, !!op.on);
        break;
      case "practiceOnly":
        state.practiceOnly = toggle(state.practiceOnly, id, !!op.on);
        break;
      case "decks":
        if (op.decks == null) delete state.deckOverride[id];
        else state.deckOverride[id] = (op.decks as string[]).map(String);
        break;
      case "finalDone":
        state.finalDone = toggle(state.finalDone, id, !!op.done);
        break;
      case "reviewed": {
        const set = new Set(op.reset ? [] : state.reviewed[id] ?? []);
        for (const x of (op.cardIds as number[]) ?? []) set.add(Number(x));
        state.reviewed[id] = [...set];
        break;
      }
      case "flag": {
        const key = String(op.cardId);
        if (op.note == null || op.note === false) delete state.flags[key];
        else state.flags[key] = String(op.note);
        break;
      }
      case "reset": {
        const keep = { deckCache: state.deckCache, deckCacheAt: state.deckCacheAt, reviewed: state.reviewed, flags: state.flags, picks: state.picks };
        state = { ...defaults(), ...keep };
        break;
      }
      default:
        throw new Error("Unknown planner operation");
    }
    save();
  }

  function review(id: string) {
    const ids = pyqIds(id);
    return {
      chapterId: id,
      name: BY_ID.get(id)?.name ?? id,
      minutes: reviewMinutes(id),
      ids,
      reviewed: state.reviewed[id] ?? [],
      flags: Object.fromEntries(ids.filter((x) => state.flags[String(x)] != null).map((x) => [x, state.flags[String(x)]])),
    };
  }

  function todayAppSubjects(today: string): string[] {
    const row = layout(today).days[0];
    if (!row) return [];
    const subs: string[] = [];
    // Both tracks: the non-tech (Paper I) chapter's questions are in the
    // app's deck too, so today's set covers both of today's chapters.
    for (const it of [...[...row.tech].sort((a, b) => b.share - a.share), ...[...row.nontech].sort((a, b) => b.share - a.share)]) {
      for (const s of BY_ID.get(it.id)?.appSubjs ?? []) if (!subs.includes(s)) subs.push(s);
    }
    return subs.slice(0, 6);
  }

  /** The app's "Your pick for today" subjects -> chapter picks. Tech is
   *  always set from them (cleared if none are tech); non-tech only when
   *  the subjects include a Paper I subject. */
  function setPickFromSubjects(day: string, subjects: string[]): void {
    const out: Record<Track, string[]> = { tech: [], nontech: [] };
    for (const subj of subjects) {
      const cands = CHAPTERS.filter((c) => c.appSubjs.includes(subj) && !state.removed.includes(c.id));
      if (!cands.length) continue;
      // Several chapters can share a subject (Fluid -> fluid + HM): take the first not done, in plan order.
      const ord = (c: ChapterDef) => { const i = state.order[c.track].indexOf(c.id); return i < 0 ? 99 : i; };
      cands.sort((x, y) => Number(state.status[x.id] === "done") - Number(state.status[y.id] === "done") || ord(x) - ord(y));
      const c = cands[0]!;
      if (!out[c.track].includes(c.id)) out[c.track].push(c.id);
    }
    update({ op: "today", day, track: "tech", ids: out.tech });
    if (out.nontech.length) update({ op: "today", day, track: "nontech", ids: out.nontech });
  }

  function studyDecks(mode: string, today: string): { deck: string; chapterId: string; track: Track }[] {
    const removed = new Set(state.removed);
    let ids: string[];
    if (mode.startsWith("ch:")) {
      ids = BY_ID.has(mode.slice(3)) ? [mode.slice(3)] : [];
    } else if (mode === "today") {
      const row = layout(today).days[0];
      ids = row ? [...row.tech, ...row.nontech].map((x) => x.id).filter((x) => x !== "__buffer") : [];
    } else {
      ids = CHAPTERS.filter((c) => c.track === mode && !removed.has(c.id)).map((c) => c.id);
    }
    const out: { deck: string; chapterId: string; track: Track }[] = [];
    for (const id of ids) for (const d of decksFor(id)) out.push({ deck: d.name, chapterId: id, track: BY_ID.get(id)!.track });
    return out;
  }

  return { get, update, review, todayAppSubjects, studyDecks, setPickFromSubjects, refreshDecks, syncAnki, chapterName: (id: string) => BY_ID.get(id)?.name ?? id };
}

export type Planner = ReturnType<typeof createPlanner>;
