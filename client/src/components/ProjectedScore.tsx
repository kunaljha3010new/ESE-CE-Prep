// Projected Paper I and Paper II scores (local build). The numbers come
// from the local server (local/score.ts): each chapter starts at 25% of
// its weightage marks and moves toward your accuracy as you cover it.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { localApi, type PaperScore, type ScoreData } from "../lib/localApi";

function useScore() {
  return useQuery({
    queryKey: ["score"],
    queryFn: localApi.score,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
  });
}

const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)}%`);
const ROMAN = { 1: "I", 2: "II" } as const;

export function ProjectedKpi(props: { onClick: () => void }) {
  const q = useScore();
  const d: ScoreData | undefined = q.data;
  const ok = !!d?.ok && !!d.papers;
  const p1 = ok ? d!.papers.p1 : null;
  const p2 = ok ? d!.papers.p2 : null;
  return (
    <button type="button" className="cov-kpi" onClick={props.onClick}>
      <span className="cov-kpi-lab">Projected score</span>
      <span className="cov-kpi-num">{ok ? p1!.score + p2!.score : "—"}<small style={{ fontSize: "0.5em", opacity: 0.6 }}> / {ok ? d!.total.outOf : 500}</small></span>
      <span className="cov-kpi-sub">
        {ok ? `P-I ${p1!.score} (target ${p1!.target}) · P-II ${p2!.score} (target ${p2!.target})` : "Loading…"}
      </span>
    </button>
  );
}

function Gauge({ value, target, outOf }: { value: number; target: number; outOf: number }) {
  const L = 263.9;
  const f = (x: number) => Math.max(0, Math.min(1, x / outOf));
  // Target tick position on the arc.
  const a = Math.PI * (1 - f(target));
  const tx = 100 + 84 * Math.cos(a);
  const ty = 104 - 84 * Math.sin(a);
  return (
    <svg className="lp-gauge" viewBox="0 0 200 112" role="img" aria-label={`Projected ${value} of ${outOf}, target ${target}`}>
      <path className="bg" d="M 20 104 A 84 84 0 0 1 180 104" fill="none" strokeWidth="17" strokeLinecap="round" />
      <path
        className="fg"
        d="M 20 104 A 84 84 0 0 1 180 104"
        fill="none"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(f(value) * L).toFixed(1)} 300`}
      />
      <line x1={tx} y1={ty} x2={100 + 98 * Math.cos(a)} y2={104 - 98 * Math.sin(a)} stroke="currentColor" strokeWidth="2" opacity=".55" />
      <text x={100 + 104 * Math.cos(a)} y={104 - 104 * Math.sin(a)} fontSize="10.5" fontWeight="600" textAnchor="middle" fill="currentColor" opacity=".6">
        {target}
      </text>
    </svg>
  );
}

function PaperPanel({ p }: { p: PaperScore }) {
  const gap = p.target - p.score;
  const gains = [...p.subjects].sort((a, b) => b.upside - a.upside).slice(0, 3);
  return (
    <div>
      <div className="lp-row" style={{ marginTop: 10, alignItems: "flex-end" }}>
        <Gauge value={p.score} target={p.target} outOf={p.outOf} />
        <div>
          <div className="lp-big">{p.score}<small> / {p.outOf}</small></div>
          <div className="lp-sub">
            Target {p.target}: {gap <= 0 ? `${-gap} above` : `${gap} short`}
          </div>
          <div className="lp-sub">
            {p.attempted} of {p.totalPyq} PYQs covered · accuracy {pct(p.accuracy)}
          </div>
        </div>
      </div>

      <table className="lp-table" style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>Chapter</th>
            <th style={{ textAlign: "right" }}>Weightage</th>
            <th style={{ textAlign: "right" }}>Covered</th>
            <th style={{ textAlign: "right" }}>Accuracy</th>
            <th style={{ textAlign: "right" }}>Projected</th>
          </tr>
        </thead>
        <tbody>
          {p.subjects.map((s) => (
            <tr key={s.subj}>
              <td>{s.name}</td>
              <td className="n">{s.weightage.toFixed(0)}</td>
              <td className="n">
                {s.attempted ? `${s.attempted}/${s.total}` : <span className="lp-tag warn">0/{s.total}</span>}
              </td>
              <td className="n">{pct(s.accuracy)}</td>
              <td className="n">{s.point.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {gains.length > 0 && (
        <div className="lp-sub" style={{ marginTop: 8 }}>
          Most marks still on the table: {gains.map((s) => `${s.name} (+${s.upside.toFixed(0)})`).join(", ")}{" "}
          <span style={{ opacity: 0.7 }}>(vs. 80% accuracy with the chapter fully covered)</span>.
        </div>
      )}
    </div>
  );
}

export function ProjectedScore() {
  const q = useScore();
  const d = q.data;
  const [paper, setPaper] = useState<1 | 2>(2);
  const ok = !!d?.ok && !!d.papers;
  const p = ok ? (paper === 1 ? d!.papers.p1 : d!.papers.p2) : null;

  return (
    <div className="cov-card lp-card" style={{ margin: 0 }}>
      <div className="lp-row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>Projected score</h3>
          {ok && (
            <div className="lp-sub">
              Total {d!.papers.p1.score + d!.papers.p2.score} / {d!.total.outOf} · target {d!.total.target}
            </div>
          )}
        </div>
        <select className="lp-select" value={paper} onChange={(e) => setPaper(Number(e.target.value) as 1 | 2)} aria-label="Paper">
          {ok && (
            <>
              <option value={1}>Paper I · {d!.papers.p1.score}/{d!.papers.p1.outOf}</option>
              <option value={2}>Paper II · {d!.papers.p2.score}/{d!.papers.p2.outOf}</option>
            </>
          )}
        </select>
      </div>

      {!ok && <div className="lp-sub" style={{ marginTop: 10 }}>{d && !d.ok ? `Couldn't compute: ${d.error}` : "Loading…"}</div>}
      {p && (
        <>
          <div className="lp-kicker" style={{ marginTop: 12 }}>Paper {ROMAN[p.paper]} · {p.questions} questions · {p.outOf} marks</div>
          <PaperPanel p={p} />
          <div className="lp-sub" style={{ marginTop: 8, fontSize: 12 }}>How it works: {d!.method}</div>
        </>
      )}
    </div>
  );
}
