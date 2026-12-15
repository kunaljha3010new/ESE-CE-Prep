// Cover entry points for the local-build screens: the chapter planner
// and Anki deck study, each with a one-line summary of today.

import { useQuery } from "@tanstack/react-query";
import { localApi } from "../lib/localApi";

export function LocalNav(props: { onPlan: () => void; onAnki: () => void }) {
  const q = useQuery({ queryKey: ["plan"], queryFn: localApi.plan, refetchOnWindowFocus: true });
  const today = q.data?.ok ? q.data.days[0] : undefined;
  const tech = today?.tech.map((t) => t.name).join(" + ");
  const non = today?.nontech.map((t) => t.name).join(" + ");
  const missing = today ? [...today.tech, ...today.nontech].filter((t) => t.deck === "missing" || t.deck === "incomplete").length : 0;
  return (
    <div className="lp-nav">
      <button type="button" onClick={props.onPlan}>
        <div className="t">Chapter planner →</div>
        <div className="s">
          {today ? (
            <>
              Today · Tech: {tech || "—"} · Non-tech: {non || "—"}
              {missing ? ` · ${missing} need deck work` : ""}
            </>
          ) : (
            "Every Paper I + Paper II chapter, planned to 26 Jan · 3 : 2 tech / non-tech"
          )}
        </div>
      </button>
      <button type="button" onClick={props.onAnki}>
        <div className="t">Study your Anki decks →</div>
        <div className="s">Mixed 3 : 2, technical only, non-tech only, or today's chapters — grades sync to Anki</div>
      </button>
    </div>
  );
}
