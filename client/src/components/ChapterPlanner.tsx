// Chapter planner screen (local build). The plan is computed on the
// local server (local/planner.ts); this screen shows today (with the
// evening PYQ review), the buffer, the day-by-day calendar to 26 Jan
// with relaxed mock Sundays, and the chapter controls.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { fmtDay, localApi, type EveningItem, type PlanChapter, type PlanData, type PlanHistoryDay, type PlanHistoryItem, type PlanItem, type Track } from "../lib/localApi";
import type { Card } from "../lib/deck";

interface Props {
  onCover: () => void;
  /** Per-day app activity (card ids worked), newest first. */
  activity: { day: string; theoryIds: number[]; questionIds: number[] }[];
  cards: Card[];
  onStudy: (mode: "mixed" | "tech" | "nontech" | "today") => void;
  onPyq: (subj: string) => void;
  onReview: (chapterId: string, minutes: number) => void;
}

const TRACK_LABEL: Record<Track, string> = { tech: "Technical · Paper II", nontech: "Non-tech · Paper I" };
const DECK_NOTE: Record<string, string> = {
  missing: " · no deck yet",
  incomplete: " · deck incomplete",
  practice: " · practice-based",
  ok: "",
};

/** How much of a chapter's Anki deck is revised (recency-weighted) and how
 *  many of its cards were reviewed today, as a bar. */
export function AnkiBar({ c, compact }: { c: PlanChapter | undefined; compact?: boolean }) {
  if (!c) return null;
  const a = c.anki;
  if (!c.decks.length || c.deck === "missing") {
    return (
      <div className={"ak-bar nodeck" + (compact ? " compact" : "")}>
        <div className="ak-bar-top"><span><b>No Anki deck</b>{c.practiceOnly ? " — practice-based chapter" : ""}</span></div>
        <div className="ak-track"><i style={{ width: "100%" }} /></div>
      </div>
    );
  }
  if (!a || !a.total) return <div className="ak-bar-none">Not synced with Anki yet</div>;
  const pct = Math.round(a.cov * 100);
  return (
    <div className={"ak-bar" + (compact ? " compact" : "")} title={`${a.reviewed} of ${a.total} cards reviewed at least once. Recent reviews count fully; older ones count less (0.75 after 5 days, 0.5 after 10, 0.25 after 20).`}>
      <div className="ak-bar-top">
        <span><b>{pct}%</b> revised in Anki</span>
        <span className="ak-today">{a.today > 0 ? `${a.today} card${a.today === 1 ? "" : "s"} today` : "none today"} · {a.total} in deck</span>
      </div>
      <div className="ak-track"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function syncedAgo(ts: number | null): string {
  if (!ts) return "Not synced yet";
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "Synced just now";
  if (m < 60) return `Synced ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `Synced ${h} h ago` : `Synced ${Math.round(h / 24)} d ago`;
}

function Chip({ it, track, c }: { it: PlanItem; track: Track; c?: PlanChapter }) {
  if (it.id === "__buffer") {
    return (
      <span className="lp-chip" title="Spare time kept for catching up — used up first if you fall behind">
        <span>Catch-up buffer</span>
        <small>{Math.round(it.share * 100)}% of the slot · free if you're on track</small>
      </span>
    );
  }
  const cls = it.deck === "missing" || it.deck === "incomplete" ? "missing" : track;
  return (
    <span className={`lp-chip ${cls}`}>
      <span>
        {it.name}
        {it.dedicated ? " · dedicated" : ""}
      </span>
      <small>
        {it.picked ? "Your pick · " : ""}
        {it.phase}
        {it.share < 0.95 ? ` · ${Math.round(it.share * 100)}% of the slot` : ""}
        {DECK_NOTE[it.deck]}
      </small>
      {c && <MiniAnki c={c} />}
    </span>
  );
}

/** Compact Anki revision bar for the chips in the day-by-day list. */
function MiniAnki({ c }: { c: PlanChapter }) {
  const noDeck = !c.decks.length || c.deck === "missing";
  const pct = noDeck ? 100 : c.anki && c.anki.total ? Math.round(c.anki.cov * 100) : null;
  if (pct == null) return null;
  return (
    <span className={"ak-mini" + (noDeck ? " nodeck" : "")} title={noDeck ? "No Anki deck for this chapter" : `${pct}% revised in Anki`}>
      <span className="ak-mini-track"><i style={{ width: `${pct}%` }} /></span>
      <span className="ak-mini-lab">{noDeck ? "no deck" : `${pct}%`}</span>
    </span>
  );
}

/** Change which chapters you're doing today, per track. The rest of the
 *  plan moves on by a day, and the app's "Your pick for today" follows. */
function TodayPicker(props: {
  track: Track;
  chapters: PlanChapter[];
  picked: string[] | null;
  current: PlanItem[];
  busy: boolean;
  onSet: (ids: string[] | null) => void;
}) {
  const opts = props.chapters.filter((c) => c.track === props.track && !c.removed);
  const curIds = props.picked ?? props.current.map((it) => it.id).filter((id) => id !== "__buffer");
  return (
    <details className="tp-change">
      <summary>{props.picked ? "Change" : "Doing something else today?"}</summary>
    <div className="lp-row" style={{ marginTop: 8, alignItems: "center", gap: 6 }}>
      <select
        className="lp-btn sm"
        disabled={props.busy}
        value=""
        aria-label="Change today's chapter"
        onChange={(e) => e.target.value && props.onSet([e.target.value])}
      >
        <option value="">{props.picked ? "Switch today's chapter…" : "Doing something else today?"}</option>
        {opts.map((c) => (
          <option key={c.id} value={c.id}>{c.name}{c.status === "done" ? " (done)" : ""}</option>
        ))}
      </select>
      {props.picked && (
        <select
          className="lp-btn sm"
          disabled={props.busy}
          value=""
          aria-label="Add another chapter today"
          onChange={(e) => e.target.value && props.onSet([...curIds, e.target.value])}
        >
          <option value="">+ add another</option>
          {opts.filter((c) => !curIds.includes(c.id)).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      )}
      {props.picked && (
        <button className="lp-btn sm" type="button" disabled={props.busy} onClick={() => props.onSet(null)}>
          Back to planner's suggestion
        </button>
      )}
    </div>
    </details>
  );
}

function Evening({ items, onReview, compact }: { items: EveningItem[]; onReview: Props["onReview"]; compact?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="lp-row" style={{ marginTop: compact ? 4 : 8 }}>
      <span className="lp-tag">Evening · after 8 PM</span>
      {items.map((e) =>
        e.total ? (
          <button key={e.id} type="button" className="lp-btn sm" onClick={() => onReview(e.id, e.minutes)}>
            ⏱ {e.minutes} min · {e.name} PYQs ({e.left} left)
          </button>
        ) : (
          <span key={e.id} className="lp-tag warn">{e.name}: PYQs not loaded yet</span>
        ),
      )}
    </div>
  );
}

function spanText(c: PlanChapter): string {
  if (!c.spans.length) return c.removed ? "Removed from the plan" : "Not scheduled";
  const d = (s: string) => fmtDay(s, { day: "numeric", month: "short" });
  return c.spans.map((s) => `${s.phase} ${s.from === s.to ? d(s.from) : `${d(s.from)}–${d(s.to)}`}`).join(" · ");
}

/** One past day: planned chapters with what was actually done (app
 *  questions/theory worked + Anki cards reviewed), plus any chapter
 *  studied that day that was not in the plan. */
function PastDay(props: {
  h: PlanHistoryDay;
  app: Map<string, number>;
  chapters: PlanChapter[];
}) {
  const { h, app } = props;
  const did = (id: string) => ({ a: app.get(id) ?? 0, k: h.anki[id] ?? 0 });
  const planned = new Set([...h.tech, ...h.nontech].map((x) => x.id));
  const extra = (t: Track) =>
    props.chapters.filter((c) => c.track === t && !planned.has(c.id) && (did(c.id).a || did(c.id).k));
  const line = (a: number, k: number) =>
    [a ? `${a} in app` : "", k ? `${k} Anki cards` : ""].filter(Boolean).join(" · ");
  const item = (it: PlanHistoryItem) => {
    if (it.id === "__buffer") {
      return <span key="buf" className="lp-chip past"><span>Catch-up buffer</span><small>{Math.round(it.share * 100)}% of the slot</small></span>;
    }
    const { a, k } = did(it.id);
    const ok = a + k > 0;
    return (
      <span key={it.id + it.phase} className={"lp-chip past " + (ok ? "hit" : "miss")}>
        <span>{ok ? "✓ " : "✗ "}{it.name}</span>
        <small>
          {it.picked ? "Your pick" : it.phase}
          {it.share < 0.95 ? ` · ${Math.round(it.share * 100)}% of the slot` : ""}
          {" · "}
          {ok ? line(a, k) : "not studied"}
        </small>
      </span>
    );
  };
  const col = (t: Track) => {
    const items = t === "tech" ? h.tech : h.nontech;
    const ex = extra(t);
    return (
      <div className="col">
        {items.map(item)}
        {!items.length && !h.recorded && !ex.length && <span className="lp-past-none">Plan not recorded · nothing studied</span>}
        {!items.length && h.recorded && <span className="lp-past-none">Nothing planned</span>}
        {ex.map((c) => {
          const { a, k } = did(c.id);
          return (
            <span key={"x" + c.id} className={"lp-chip past " + (h.recorded || items.length ? "extra" : "hit")}>
              <span>{h.recorded || items.length ? "+ " : "✓ "}{c.name}</span>
              <small>{h.recorded || items.length ? "Not in the plan · " : "Studied · "}{line(a, k)}</small>
            </span>
          );
        })}
      </div>
    );
  };
  return (
    <div className="lp-day past">
      <div className="d">
        {fmtDay(h.day, { day: "numeric", month: "short" })}
        <small>{fmtDay(h.day, { weekday: "long" })}</small>
      </div>
      {col("tech")}
      {col("nontech")}
    </div>
  );
}

export function ChapterPlanner(props: Props) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["plan"], queryFn: localApi.plan, refetchOnWindowFocus: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const data = q.data;

  async function syncAnki() {
    setSyncing(true);
    setErr("");
    try {
      const r = await localApi.planSyncAnki();
      if (!r.ok) setErr(r.error || "Could not read your Anki decks — is Anki open?");
      else qc.setQueryData(["plan"], r);
    } catch {
      setErr("Could not reach Anki — is it open?");
    } finally {
      setSyncing(false);
    }
  }

  async function act(op: Record<string, unknown>) {
    setBusy(true);
    setErr("");
    try {
      const r = await localApi.planUpdate(op);
      if (!r.ok) setErr(r.error || "Could not update the plan");
      else qc.setQueryData(["plan"], r);
      void qc.invalidateQueries({ queryKey: ["progress"] });
    } finally {
      setBusy(false);
    }
  }

  const byId = useMemo(() => new Map((data?.chapters ?? []).map((c) => [c.id, c])), [data]);
  const deckTodo = useMemo(() => {
    if (!data?.ok) return [] as { c: PlanChapter; from: string }[];
    const seen = new Map<string, string>();
    for (const d of data.days) {
      for (const it of [...d.tech, ...d.nontech]) {
        if ((it.deck === "missing" || it.deck === "incomplete") && !seen.has(it.id)) seen.set(it.id, d.day);
      }
    }
    return [...seen.entries()].map(([id, from]) => ({ c: byId.get(id)!, from })).filter((x) => x.c);
  }, [data, byId]);

  // App work per past day, per chapter: distinct cards (questions
  // attempted + theory read) whose subject belongs to the chapter.
  const appByDay = useMemo(() => {
    const subjOf = new Map(props.cards.map((c) => [c.id, c.subj]));
    const chOfSubj = new Map<string, string[]>();
    for (const c of data?.chapters ?? []) for (const s2 of c.appSubjs) (chOfSubj.get(s2) ?? chOfSubj.set(s2, []).get(s2)!).push(c.id);
    const out = new Map<string, Map<string, number>>();
    for (const d of props.activity) {
      const m = new Map<string, number>();
      for (const id of new Set([...d.questionIds, ...d.theoryIds])) {
        const sj = subjOf.get(id);
        for (const ch of (sj && chOfSubj.get(sj)) || []) m.set(ch, (m.get(ch) ?? 0) + 1);
      }
      out.set(d.day, m);
    }
    return out;
  }, [props.activity, props.cards, data]);
  const past = data?.history ?? [];
  const pastSummary = useMemo(() => {
    let planned = 0, hit = 0;
    for (const h of past) {
      for (const it of [...h.tech, ...h.nontech]) {
        if (it.id === "__buffer") continue;
        planned++;
        if ((appByDay.get(h.day)?.get(it.id) ?? 0) + (h.anki[it.id] ?? 0) > 0) hit++;
      }
    }
    return { planned, hit };
  }, [past, appByDay]);

  if (!data || !data.ok) {
    return (
      <main className="lp-wrap">
        <button className="navbtn" type="button" onClick={props.onCover}>← Cover</button>
        <div className="lp-card">{data?.error ?? (q.isError ? "Could not load the planner." : "Loading the planner…")}</div>
      </main>
    );
  }

  const today = data.days[0];
  const shown = showAll ? data.days : data.days.slice(0, 14);
  const bufTxt = (t: Track) => {
    const tr = data.tracks[t];
    if (tr.compressed) return `over by ${(tr.need - tr.capacity).toFixed(1)} days — plan is compressed, consider marking chapters done or removing some`;
    return `${tr.buffer.toFixed(1)} catch-up day${tr.buffer >= 1.5 ? "s" : ""} in hand`;
  };

  return (
    <main className="lp-wrap">
      <header className="pg-head">
        <h1>Chapter planner</h1>
        <p>
          {data.days.length} study days left, then final revision until the exam on{" "}
          {fmtDay(data.exam, { day: "numeric", month: "long", year: "numeric" })}.
        </p>
      </header>
      <div className="lp-row" style={{ margin: "10px 0" }}>
        <button className="navbtn" type="button" onClick={props.onCover}>← Cover</button>
        <button className="lp-btn" type="button" onClick={() => props.onStudy("today")}>Review today's chapters in Anki</button>
        <button className="lp-btn" type="button" onClick={() => props.onStudy("mixed")}>Mixed Anki review (all decks)</button>
        <button className="lp-btn" type="button" disabled={syncing || !data.ankiOnline} onClick={() => void syncAnki()}>
          {syncing ? "Syncing with Anki…" : "Sync with Anki"}
        </button>
        <span className="lp-sub" style={{ fontSize: 12 }}>{syncedAgo(data.ankiSyncedAt)}</span>
        {!data.ankiOnline && <span className="lp-tag bad">Anki is closed — deck info may be out of date</span>}
      </div>

      {today && (
        <div className="lp-card">
          <div className="lp-kicker">
            Today · {fmtDay(today.day)}
            {today.mockSunday ? " · relaxed mock-test day (40% load)" : ""}
          </div>
          {today.mockSunday && <div className="lp-tag warn" style={{ margin: "6px 0" }}>Mock test today: one full Paper II (PYQ year) + Paper I set, then light study</div>}
          <div className="lp-grid2" style={{ marginTop: 8 }}>
            <div>
              <h3>{TRACK_LABEL.tech} · {Math.round(data.share.tech * 100)}%</h3>
              <div className="lp-row">{today.tech.map((it) => <Chip key={it.id + it.phase} it={it} track="tech" c={byId.get(it.id)} />)}</div>
              {today.tech.filter((it) => it.id !== "__buffer").map((it) => <AnkiBar key={"a" + it.id} c={byId.get(it.id)} />)}
              <TodayPicker track="tech" chapters={data.chapters} picked={data.todayPick?.tech ?? null} current={today.tech} busy={busy}
                onSet={(ids) => void act({ op: "today", day: today.day, track: "tech", ids })} />
              <div className="lp-row" style={{ marginTop: 8 }}>
                {[...new Set(today.tech.flatMap((it) => byId.get(it.id)?.appSubjs ?? []))].slice(0, 3).map((s) => (
                  <button key={s} className="lp-btn sm" type="button" onClick={() => props.onPyq(s)}>Practice {s} PYQs</button>
                ))}
              </div>
            </div>
            <div>
              <h3>{TRACK_LABEL.nontech} · {Math.round(data.share.nontech * 100)}%</h3>
              <div className="lp-row">{today.nontech.map((it) => <Chip key={it.id + it.phase} it={it} track="nontech" c={byId.get(it.id)} />)}</div>
              {today.nontech.filter((it) => it.id !== "__buffer").map((it) => <AnkiBar key={"a" + it.id} c={byId.get(it.id)} />)}
              <TodayPicker track="nontech" chapters={data.chapters} picked={data.todayPick?.nontech ?? null} current={today.nontech} busy={busy}
                onSet={(ids) => void act({ op: "today", day: today.day, track: "nontech", ids })} />
            </div>
          </div>
          <Evening items={today.evening} onReview={props.onReview} />
        </div>
      )}

      <div className="lp-card">
        <h3>If you fall behind</h3>
        <div className="lp-sub">
          <b>Catch-up days in hand:</b> technical {bufTxt("tech").replace(/ catch-up days? in hand$/, "")}, non-tech{" "}
          {bufTxt("nontech").replace(/ catch-up days? in hand$/, "")}.
          <br />
          Missed a day? Nothing breaks — the plan is rebuilt each morning from what's actually left, and the leftover eats into
          these days. Mock Sundays ({data.mockSundays.map((d) => fmtDay(d, { day: "numeric", month: "short" })).join(", ")}) are a
          good time to catch up.
        </div>
      </div>

      {deckTodo.length > 0 && (
        <div className="lp-card">
          <h3>Decks to create or finish</h3>
          <div className="lp-sub">Create the deck in Anki (a name containing the chapter name works, or pick it below) and it links on the next refresh. Untick “deck incomplete” once a deck is done.</div>
          <div className="lp-row" style={{ marginTop: 8 }}>
            {deckTodo.map(({ c, from }) => (
              <span key={c.id} className="lp-tag warn">
                {c.name} · {c.deck === "incomplete" ? "finish deck" : "create deck"} by {fmtDay(from, { day: "numeric", month: "short" })}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="lp-card">
        <h3>Day by day</h3>
        <div className="lp-sub">A dashed yellow chapter has no finished Anki deck yet.</div>
        {past.length > 0 && (
          <button
            className="lp-btn lp-past-toggle"
            type="button"
            aria-expanded={showPast}
            onClick={() => setShowPast((v) => !v)}
          >
            {showPast ? "Hide past days" : `Show past days (${past.length})`}
            {!showPast && pastSummary.planned > 0 && (
              <small> · {pastSummary.hit} of {pastSummary.planned} planned chapters studied</small>
            )}
          </button>
        )}
        {showPast && past.some((h) => !h.recorded) && (
          <div className="lp-sub">
            ✓ studied · ✗ planned but not studied · + studied outside the plan. Counts are cards worked in the app and
            Anki cards reviewed that day. Days before the planner started saving its daily plan show only what you studied.
          </div>
        )}
        <div className="lp-day lp-day-head" aria-hidden="true">
          <div className="d" />
          <div className="col">Technical · Paper II</div>
          <div className="col">Non-technical · Paper I</div>
        </div>
        {showPast &&
          past.map((h) => (
            <PastDay key={h.day} h={h} app={appByDay.get(h.day) ?? new Map()} chapters={data.chapters} />
          ))}
        {showPast && past.length > 0 && <div className="lp-past-sep">Today and ahead</div>}
        {shown.map((d, i) => (
          <div key={d.day} className={"lp-day" + (i === 0 ? " today" : "")}>
            <div className="d">
              {fmtDay(d.day, { day: "numeric", month: "short" })}
              <small>{fmtDay(d.day, { weekday: "long" })}</small>
              {d.mockSunday && <small style={{ color: "var(--amber)" }}>Mock test · relaxed</small>}
            </div>
            <div className="col">
              {d.tech.map((it) => <Chip key={it.id + it.phase} it={it} track="tech" c={byId.get(it.id)} />)}
              {d.evening.length > 0 && (
                <div style={{ width: "100%" }}>
                  <Evening items={d.evening} onReview={props.onReview} compact />
                </div>
              )}
            </div>
            <div className="col">{d.nontech.map((it) => <Chip key={it.id + it.phase} it={it} track="nontech" c={byId.get(it.id)} />)}</div>
          </div>
        ))}
        {!showAll && data.days.length > 14 && (
          <button className="lp-btn" type="button" style={{ marginTop: 8 }} onClick={() => setShowAll(true)}>Show all {data.days.length} days</button>
        )}
        {showAll && data.mocks.map((m) => (
          <div key={m} className="lp-day">
            <div className="d">{fmtDay(m, { day: "numeric", month: "short" })}<small>{fmtDay(m, { weekday: "long" })}</small></div>
            <div className="col"><span className="lp-chip"><span>Mock: a full Paper II</span><small>Then review its wrong answers</small></span></div>
            <div className="col"><span className="lp-chip"><span>Mock: Paper I + quick revision</span><small>Weak chapters first, Current Affairs recap</small></span></div>
          </div>
        ))}
        {showAll && (
          <div className="lp-day">
            <div className="d">{fmtDay(data.exam, { day: "numeric", month: "short" })}<small>Exam day</small></div>
            <div className="col"><span className="lp-tag">Paper II · 2 – 5 PM</span></div>
            <div className="col"><span className="lp-tag">Paper I · 9:30 – 11:30 AM</span></div>
          </div>
        )}
      </div>

      <div className="lp-card">
        <div className="lp-row" style={{ justifyContent: "space-between" }}>
          <h3>Chapters and order</h3>
          <button className="lp-btn sm" type="button" disabled={busy} onClick={() => void act({ op: "reset" })} title="Restore the suggested order and settings">
            Reset to suggested setup
          </button>
        </div>
        <div className="lp-sub">
          Reorder chapters to change when you study them. Mark one “Revision only” for a shorter pass, or “Done” to skip
          straight to final revision — the dates update instantly.
        </div>
        {err && <div className="lp-tag bad" style={{ marginTop: 8 }}>{err}</div>}
        <div className="lp-grid2" style={{ marginTop: 10 }}>
          {(["tech", "nontech"] as Track[]).map((t) => (
            <ChapterColumn key={t} data={data} track={t} busy={busy} onAct={act} onReview={props.onReview} />
          ))}
        </div>
      </div>
    </main>
  );
}

function ChapterColumn(props: {
  data: PlanData;
  track: Track;
  busy: boolean;
  onAct: (op: Record<string, unknown>) => void;
  onReview: Props["onReview"];
}) {
  const { data, track } = props;
  const byId = new Map(data.chapters.map((c) => [c.id, c]));
  const ids = [...data.order[track], ...data.chapters.filter((c) => c.track === track && c.pinnedLast).map((c) => c.id)];
  return (
    <div>
      <div className="lp-kicker">{TRACK_LABEL[track]}</div>
      {ids.map((id, idx) => {
        const c = byId.get(id);
        if (!c) return null;
        const deckVal = c.deckOverride ? c.deckOverride[0] ?? "" : "__auto";
        const statusVal = c.removed ? "removed" : c.status;
        const seenPct = c.seen == null ? null : Math.round(c.seen * 100);
        return (
          <div key={id} className={"lp-ch" + (c.removed ? " removed" : "")}>
            <div className="pos">
              {!c.pinnedLast ? (
                <>
                  <select className="lp-select" aria-label={`Position of ${c.name}`} value={idx} disabled={props.busy}
                    onChange={(e) => props.onAct({ op: "move", id, toIndex: Number(e.target.value) })}>
                    {data.order[track].map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                  </select>
                  <button className="lp-btn sm" type="button" aria-label="Move up" disabled={props.busy || idx === 0} onClick={() => props.onAct({ op: "move", id, dir: -1 })}>↑</button>
                  <button className="lp-btn sm" type="button" aria-label="Move down" disabled={props.busy || idx === data.order[track].length - 1} onClick={() => props.onAct({ op: "move", id, dir: 1 })}>↓</button>
                </>
              ) : (
                <span className="lp-tag ghost" title="Always studied last">Last</span>
              )}
            </div>
            <div>
              <div className="nm">
                {c.name}
                {c.dedicated && <span className="lp-tag" style={{ marginLeft: 6 }}>dedicated block</span>}
                {c.deck === "missing" && <span className="lp-tag warn" style={{ marginLeft: 6 }}>no Anki deck</span>}
                {c.deck === "incomplete" && <span className="lp-tag warn" style={{ marginLeft: 6 }}>deck incomplete</span>}
                {c.deck === "practice" && <span className="lp-tag" style={{ marginLeft: 6 }}>practice-based</span>}
              </div>
              <div className="meta">{spanText(c)}</div>
              <div className="meta">
                {c.decks.length > 0 && <>Deck: {c.decks.map((d) => `${d.name} (${d.total} cards, ${d.fresh} unseen)`).join(", ")} · </>}
                PYQs: {c.pyqCount ? `${c.pyqCount} (${c.pyqReviewed} reviewed)` : "not loaded yet"}
                {!c.anki && seenPct != null && <div className="lp-bar"><i style={{ width: seenPct + "%" }} /></div>}
              </div>
              <AnkiBar c={c} compact />
              <div className="ctl">
                <select className="lp-select" aria-label={`Status of ${c.name}`} value={statusVal} disabled={props.busy}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "removed") props.onAct({ op: "removed", id, removed: true });
                    else props.onAct({ op: "status", id, status: v });
                  }}>
                  <option value="fresh">Study fresh</option>
                  {!c.pinnedLast && <option value="revision">Revision only</option>}
                  <option value="done">{c.pinnedLast ? "Done" : "Done (final revision only)"}</option>
                  <option value="removed">Removed from plan</option>
                </select>
                <select className="lp-select" aria-label={`Percent done of ${c.name}`} value={String(Math.round(c.progress * 4) / 4)} disabled={props.busy}
                  onChange={(e) => props.onAct({ op: "progress", id, value: Number(e.target.value) })}>
                  {[0, 0.25, 0.5, 0.75].map((v) => <option key={v} value={String(v)}>{Math.round(v * 100)}% done</option>)}
                </select>
                {c.pyqCount > 0 && (
                  <button className="lp-btn sm" type="button" onClick={() => props.onReview(id, c.reviewMinutes)}>Review PYQs now</button>
                )}
              </div>
              <details className="ch-more">
              <summary>Deck and review settings</summary>
              <div className="ctl">
                <select className="lp-select" aria-label={`Anki deck for ${c.name}`} value={deckVal} disabled={props.busy}
                  onChange={(e) => {
                    const v = e.target.value;
                    props.onAct({ op: "decks", id, decks: v === "__auto" ? null : v === "" ? [] : [v] });
                  }}>
                  <option value="__auto">Deck: match by name</option>
                  <option value="">Deck: none</option>
                  {data.allDecks.map((d) => <option key={d} value={d}>Deck: {d}</option>)}
                </select>
              </div>
              <div className="ctl">
                <label className="lp-sub" style={{ fontSize: 12 }}>
                  <input type="checkbox" checked={c.pyqReview} disabled={props.busy}
                    onChange={(e) => props.onAct({ op: "pyqReview", id, on: e.target.checked })} />{" "}
                  Evening PYQ review{c.reviewMinutes ? ` (${c.reviewMinutes} min)` : ""}
                </label>
                <label className="lp-sub" style={{ fontSize: 12 }}>
                  <input type="checkbox" checked={c.deckIncomplete} disabled={props.busy}
                    onChange={(e) => props.onAct({ op: "deckIncomplete", id, on: e.target.checked })} />{" "}
                  deck incomplete
                </label>
                <label className="lp-sub" style={{ fontSize: 12 }}>
                  <input type="checkbox" checked={c.practiceOnly} disabled={props.busy}
                    onChange={(e) => props.onAct({ op: "practiceOnly", id, on: e.target.checked })} />{" "}
                  practice-based (no deck)
                </label>
                {!c.pinnedLast && !c.removed && (
                  <label className="lp-sub" style={{ fontSize: 12 }}>
                    <input type="checkbox" checked={c.finalDone} disabled={props.busy}
                      onChange={(e) => props.onAct({ op: "finalDone", id, done: e.target.checked })} />{" "}
                    final revision done
                  </label>
                )}
              </div>
              </details>
            </div>
          </div>
        );
      })}
    </div>
  );
}
