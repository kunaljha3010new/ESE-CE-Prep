// Study your own Anki decks inside the app (local build). Cards come
// from Anki through the local server; every grade is written back to
// Anki straight away, so you can switch between Anki and the app freely.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { localApi, type StudyCard } from "../lib/localApi";

/** "ch:<chapterId>" studies just that chapter's Anki decks. */
export type StudyMode = "mixed" | "tech" | "nontech" | "today" | `ch:${string}`;

interface Props {
  mode: StudyMode;
  onMode: (m: StudyMode) => void;
  onCover: () => void;
  onPlanner: () => void;
}

const MODES: { value: StudyMode; label: string }[] = [
  { value: "mixed", label: "Mixed 3 : 2" },
  { value: "tech", label: "Technical" },
  { value: "nontech", label: "Non-tech" },
  { value: "today", label: "Today's chapters" },
];

const EASE = [
  { ease: 1, label: "Again", key: "1", cls: "again" },
  { ease: 2, label: "Hard", key: "2", cls: "" },
  { ease: 3, label: "Good", key: "3", cls: "good" },
  { ease: 4, label: "Easy", key: "4", cls: "" },
];

export function AnkiStudy(props: Props) {
  const plan = useQuery({ queryKey: ["plan"], queryFn: localApi.plan });
  const chapters = plan.data?.ok ? plan.data.chapters.filter((c) => !c.removed) : [];
  const chSel = props.mode.startsWith("ch:") ? props.mode.slice(3) : "";
  const [newLimit, setNewLimit] = useState(20);
  const [queue, setQueue] = useState<StudyCard[]>([]);
  const [meta, setMeta] = useState<{ due: number; fresh: number; decks: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState({ tech: 0, nontech: 0, again: 0 });
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    setShown(false);
    try {
      const r = await localApi.studyQueue(props.mode, newLimit);
      if (!r.ok) {
        setErr(r.error || "Could not load cards from Anki.");
        setQueue([]);
        setMeta(null);
      } else {
        setQueue(r.cards);
        setMeta({ due: r.counts.due, fresh: r.counts.fresh, decks: r.decks });
      }
    } catch {
      setErr("The local app server is not answering.");
    } finally {
      setLoading(false);
    }
  }, [props.mode, newLimit]);

  useEffect(() => {
    void load();
    setDone({ tech: 0, nontech: 0, again: 0 });
  }, [load]);

  const card = queue[0];

  const grade = useCallback(
    async (ease: number) => {
      if (!card || sending) return;
      setSending(true);
      try {
        const r = await localApi.studyAnswer(card.cardId, ease);
        if (!r.ok) {
          setErr(r.error || "Anki did not accept the answer (is Anki open?).");
          return;
        }
        setErr("");
        setDone((d) => ({ ...d, [card.track]: d[card.track] + 1, again: d.again + (ease === 1 ? 1 : 0) }));
        setQueue((q) => {
          const rest = q.slice(1);
          // "Again" brings the card back a few cards later, like Anki's
          // learning step does.
          if (ease === 1) rest.splice(Math.min(rest.length, 5), 0, { ...card, isNew: false });
          return rest;
        });
        setShown(false);
      } finally {
        setSending(false);
      }
    },
    [card, sending],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (!card) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        void grade(Number(e.key));
      } else if (shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        void grade(3);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, shown, grade]);

  const left = useMemo(() => {
    const t = queue.filter((c) => c.track === "tech").length;
    return { tech: t, nontech: queue.length - t };
  }, [queue]);

  return (
    <main className="lp-wrap">
      <section className="stage" aria-label="Study Anki decks">
        <div className="stagetop">
          <span className="sl">Study your Anki decks · grades go straight to Anki</span>
          <span className="stagecounter">{queue.length} in this session</span>
        </div>
      </section>
      <div className="lp-row" style={{ margin: "10px 0" }}>
        <button className="navbtn" type="button" onClick={props.onCover}>← Cover</button>
        <button className="lp-btn" type="button" onClick={props.onPlanner}>Chapter planner</button>
        <div className="lp-seg" role="group" aria-label="What to study">
          {MODES.map((m) => (
            <button key={m.value} type="button" className={props.mode === m.value ? "on" : ""} onClick={() => props.onMode(m.value)}>
              {m.label}
            </button>
          ))}
        </div>
        <label className="lp-sub">
          One chapter{" "}
          <select
            className={"lp-select" + (chSel ? " on" : "")}
            value={chSel}
            onChange={(e) => props.onMode(e.target.value ? (`ch:${e.target.value}` as StudyMode) : "today")}
          >
            <option value="">Choose a chapter…</option>
            {(["tech", "nontech"] as const).map((t) => (
              <optgroup key={t} label={t === "tech" ? "Technical · Paper II" : "Non-technical · Paper I"}>
                {chapters
                  .filter((c) => c.track === t)
                  .map((c) => {
                    const noDeck = !c.decks.length;
                    return (
                      <option key={c.id} value={c.id} disabled={noDeck}>
                        {c.name}
                        {noDeck ? " (no Anki deck)" : c.anki ? ` · ${Math.round(c.anki.cov * 100)}% revised` : ""}
                      </option>
                    );
                  })}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="lp-sub">
          New cards{" "}
          <select className="lp-select" value={newLimit} onChange={(e) => setNewLimit(Number(e.target.value))}>
            {[0, 10, 20, 40, 80].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="lp-btn sm" type="button" onClick={() => void load()} disabled={loading}>Reload</button>
      </div>

      {meta && (
        <div className="lp-sub">
          {meta.due} due + {meta.fresh} new in {meta.decks.length} deck{meta.decks.length === 1 ? "" : "s"}
          {meta.decks.length ? ` (${meta.decks.join(", ")})` : ""}. Reviewed now: {done.tech} technical · {done.nontech} non-tech
          {done.again ? ` · ${done.again} again` : ""}. Left: {left.tech} technical · {left.nontech} non-tech.
        </div>
      )}
      {err && <div className="lp-card"><span className="lp-tag bad">{err}</span></div>}

      {loading ? (
        <div className="lp-card">Loading cards from Anki…</div>
      ) : card ? (
        <div className="lp-card">
          <div className="lp-row" style={{ marginBottom: 10 }}>
            <span className={`lp-tag ${card.track}`}>{card.track === "tech" ? "Technical" : "Non-tech"}</span>
            {card.chapter && <span className="lp-tag">{card.chapter}</span>}
            <span className="lp-tag ghost">{card.deck}</span>
            {card.isNew && <span className="lp-tag warn">New</span>}
          </div>
          <div className="lp-study-q" dangerouslySetInnerHTML={{ __html: card.question }} />
          {shown ? (
            <>
              <div className="lp-study-a" dangerouslySetInnerHTML={{ __html: card.answer }} />
              <div className="lp-ease">
                {EASE.map((e) => (
                  <button key={e.ease} type="button" className={e.cls} disabled={sending} onClick={() => void grade(e.ease)}>
                    <b>{e.label}</b>
                    <small>key {e.key}</small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button className="lp-btn primary" type="button" style={{ marginTop: 16, width: "100%", padding: 12 }} onClick={() => setShown(true)}>
              Show answer <small style={{ opacity: 0.7 }}>(space)</small>
            </button>
          )}
        </div>
      ) : (
        !err && (
          <div className="lp-card">
            <h3>Nothing left here</h3>
            <div className="lp-sub">
              {meta && meta.decks.length === 0
                ? "No Anki decks are linked to these chapters yet. Open the chapter planner to see which decks are missing, or pick decks for chapters there."
                : `You've cleared this session (${done.tech + done.nontech} reviewed). Reload for more, raise the new-card limit, or switch mode.`}
            </div>
          </div>
        )
      )}
    </main>
  );
}
