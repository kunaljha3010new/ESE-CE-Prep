// Timed evening PYQ review (local build). A quick pass over one
// chapter's PYQs with the answer shown straight away: read, check, and
// flag anything your flashcards don't cover (with a note), so you can
// fix the deck afterwards. Progress (which PYQs you've gone over) and
// flags are saved on the local server.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { localApi, type ReviewCard } from "../lib/localApi";

interface Props {
  chapterId: string;
  minutes: number;
  onBack: () => void;
}

function fmtClock(s: number): string {
  const a = Math.abs(s);
  return `${s < 0 ? "+" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

export function PyqReview(props: Props) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["review", props.chapterId], queryFn: () => localApi.review(props.chapterId) });
  const data = q.data;
  const [onlyLeft, setOnlyLeft] = useState(true);
  const [idx, setIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(props.minutes * 60);
  const [reviewed, setReviewed] = useState<Set<number>>(new Set());
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const pending = useRef<number[]>([]);

  useEffect(() => {
    if (data?.ok) {
      setReviewed(new Set(data.reviewed));
      setFlags(data.flags);
    }
  }, [data]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // Save reviewed ids in small batches.
  useEffect(() => {
    const t = setInterval(() => void flush(), 5000);
    return () => {
      clearInterval(t);
      void flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function flush() {
    if (!pending.current.length) return;
    const ids = pending.current;
    pending.current = [];
    await localApi.planUpdate({ op: "reviewed", id: props.chapterId, cardIds: ids });
    void qc.invalidateQueries({ queryKey: ["plan"] });
  }

  const list: ReviewCard[] = useMemo(() => {
    const cards = data?.cards ?? [];
    return onlyLeft ? cards.filter((c) => !(data?.reviewed ?? []).includes(c.id)) : cards;
  }, [data, onlyLeft]);
  const card = list[idx];

  function next() {
    if (card && !reviewed.has(card.id)) {
      setReviewed((s) => new Set(s).add(card.id));
      pending.current.push(card.id);
    }
    setNoteOpen(false);
    setIdx((i) => Math.min(list.length, i + 1));
  }

  async function saveFlag(remove = false) {
    if (!card) return;
    const val = remove ? null : note.trim() || "flagged";
    await localApi.planUpdate({ op: "flag", id: props.chapterId, cardId: card.id, note: val });
    setFlags((f) => {
      const n = { ...f };
      if (val == null) delete n[String(card.id)];
      else n[String(card.id)] = val;
      return n;
    });
    setNoteOpen(false);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      else if (e.key.toLowerCase() === "f") setNoteOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!data) return <main className="lp-wrap"><div className="lp-card">Loading PYQs…</div></main>;
  if (!data.ok) return <main className="lp-wrap"><div className="lp-card">{data.error}</div></main>;

  const flagged = (data.cards ?? []).filter((c) => flags[String(c.id)] != null);
  const doneCount = data.cards.filter((c) => reviewed.has(c.id)).length;
  const isFlagged = card ? flags[String(card.id)] != null : false;

  return (
    <main className="lp-wrap">
      <section className="stage" aria-label="Evening PYQ review">
        <div className="stagetop">
          <span className="sl">Evening PYQ review · {data.name}</span>
          <span className="stagecounter">{doneCount} / {data.cards.length} gone over</span>
        </div>
      </section>
      <div className="lp-row" style={{ margin: "10px 0" }}>
        <button className="navbtn" type="button" onClick={() => { void flush(); props.onBack(); }}>← Planner</button>
        <span className="lp-big" style={{ fontSize: 34, color: left < 0 ? "var(--bad)" : undefined }}>{fmtClock(left)}</span>
        <button className="lp-btn primary" type="button" onClick={() => setRunning((r) => !r)}>
          {running ? "Pause" : left === props.minutes * 60 ? `Start ${props.minutes}-min timer` : "Resume"}
        </button>
        <button className="lp-btn sm" type="button" onClick={() => { setLeft(props.minutes * 60); setRunning(false); }}>Reset timer</button>
        <label className="lp-sub">
          <input type="checkbox" checked={onlyLeft} onChange={(e) => { setOnlyLeft(e.target.checked); setIdx(0); }} /> only ones not yet gone over
        </label>
      </div>
      {left <= 0 && <div className="lp-tag warn">Time's up — finish this one and stop, or keep going if you have energy.</div>}

      {card ? (
        <div className="lp-card">
          <div className="lp-row" style={{ marginBottom: 8 }}>
            <span className="lp-tag">{card.paper === 1 ? "Paper I" : "Paper II"} {card.year ? `· ESE ${card.year}` : ""}{card.q ? ` · Q${card.q}` : ""}</span>
            <span className="lp-tag ghost">{idx + 1} of {list.length}</span>
            {isFlagged && <span className="lp-tag warn">flagged: {flags[String(card.id)]}</span>}
            {card.source === "practice" && <span className="lp-tag">Practice · {card.qtype}</span>}
            {card.pdf && (
              <a className="lp-tag ghost" href={`/local-blob/sources/${card.pdf}${card.page ? `#page=${card.page}` : ""}`} target="_blank" rel="noreferrer">
                View original paper page
              </a>
            )}
          </div>
          <div className="lp-study-q">{card.stem}</div>
          {card.options && card.options.length > 0 && (
            <ol type="A" style={{ margin: "8px 0 0", paddingLeft: 26 }}>
              {card.options.map((o, i) => (
                <li key={i} style={{ fontWeight: card.ans && "ABCD"[i] === card.ans ? 700 : 400 }}>{o}</li>
              ))}
            </ol>
          )}
          <div className="lp-study-a" style={{ fontSize: 15 }}>
            {card.back}
            {card.theory && (
              <details style={{ marginTop: 8 }}>
                <summary className="lp-sub">Concept notes</summary>
                <div className="lp-sub" style={{ marginTop: 6 }}>{card.theory}</div>
              </details>
            )}
          </div>
          {noteOpen ? (
            <div style={{ marginTop: 12 }}>
              <input
                autoFocus
                className="lp-select"
                style={{ width: "100%", padding: 8 }}
                placeholder="What's missing from your flashcards? (e.g. 'add Pelton speed ratio formula')"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void saveFlag(); }}
              />
              <div className="lp-row" style={{ marginTop: 6 }}>
                <button className="lp-btn sm" type="button" onClick={() => void saveFlag()}>Save flag</button>
                <button className="lp-btn sm" type="button" onClick={() => setNoteOpen(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="lp-row" style={{ marginTop: 14 }}>
              <button className="lp-btn" type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}>← Prev</button>
              <button className="lp-btn" type="button" onClick={() => { setNote(flags[String(card.id)] ?? ""); setNoteOpen(true); }}>
                {isFlagged ? "Edit flag" : "Flag for flashcards (F)"}
              </button>
              {isFlagged && <button className="lp-btn sm" type="button" onClick={() => void saveFlag(true)}>Unflag</button>}
              <button className="lp-btn primary" type="button" onClick={next}>Next → (space)</button>
            </div>
          )}
        </div>
      ) : (
        <div className="lp-card">
          <h3>{data.cards.length ? "All gone over" : "No PYQs for this chapter yet"}</h3>
          <div className="lp-sub">
            {data.cards.length
              ? "Untick “only ones not yet gone over” to go through them again."
              : "Paper I questions for this chapter haven't been loaded yet."}
          </div>
        </div>
      )}

      {flagged.length > 0 && (
        <div className="lp-card">
          <h3>Flagged for flashcards ({flagged.length})</h3>
          <div className="lp-sub">Your to-do list for improving the {data.name} deck.</div>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {flagged.map((c) => (
              <li key={c.id} className="lp-sub" style={{ marginBottom: 4 }}>
                <b>{flags[String(c.id)]}</b> — {c.year ? `ESE ${c.year} Q${c.q}: ` : ""}{c.stem.slice(0, 110)}{c.stem.length > 110 ? "…" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}
