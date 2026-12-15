// Small floating Anki panel (local build only). Shows whether Anki is
// reachable, lets you put the deck's cards into Anki once, and pulls
// reviews done in Anki into the app. After a sync that brought reviews
// in, the app's progress is reloaded so the new marks show at once.

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, type CSSProperties } from "react";

interface AnkiStatus {
  connected: boolean;
  ankiConnectVersion: number | null;
  error: string;
  linkedCards: number;
  totalAppCards: number;
  pending: number;
  lastSyncAt: number;
  importedFromAnki: number;
  sentToAnki: number;
  deck: string;
}

const box: CSSProperties = {
  position: "fixed",
  left: 12,
  bottom: 12,
  zIndex: 9999,
  font: "13px/1.4 'IBM Plex Sans', system-ui, sans-serif",
  color: "#1f2328",
};
const pill: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  padding: "6px 12px",
  borderRadius: 999,
  border: "1px solid #0002",
  background: "#ffffffee",
  boxShadow: "0 2px 8px #0002",
  cursor: "pointer",
};
const panel: CSSProperties = {
  marginBottom: 8,
  width: 290,
  padding: 14,
  borderRadius: 14,
  border: "1px solid #0002",
  background: "#fffffff5",
  boxShadow: "0 6px 24px #0003",
};
const btn: CSSProperties = {
  padding: "6px 10px",
  borderRadius: 8,
  border: "1px solid #0003",
  background: "#f4f4f6",
  cursor: "pointer",
  font: "inherit",
};

export function AnkiBadge() {
  const qc = useQueryClient();
  const [st, setSt] = useState<AnkiStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string>("");
  const [msg, setMsg] = useState("");

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/anki/status");
      setSt(await r.json());
    } catch {
      setSt(null);
    }
  }, []);

  const run = useCallback(
    async (op: "push" | "sync") => {
      setBusy(op);
      setMsg(op === "push" ? "Adding cards to Anki… (first time can take a minute)" : "Syncing…");
      try {
        const r = await (await fetch(`/api/anki/${op}`, { method: "POST" })).json();
        if (!r.ok) setMsg(r.error || "Failed");
        else if (op === "push") setMsg(`Done: ${r.added} added, ${r.mapped} linked to Anki.`);
        else setMsg(r.note || `Imported ${r.imported} review(s) from Anki.`);
        if (r.ok && op === "sync" && r.imported > 0) await qc.invalidateQueries({ queryKey: ["progress"] });
      } catch (e) {
        setMsg(String(e));
      } finally {
        setBusy("");
        void refresh();
      }
    },
    [qc, refresh],
  );

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 30000);
    return () => clearInterval(t);
  }, [refresh]);

  const dot = !st ? "#999" : st.connected ? (st.linkedCards ? "#2da44e" : "#d4a72c") : "#cf222e";
  const label = !st
    ? "Anki"
    : !st.connected
      ? "Anki offline"
      : st.linkedCards
        ? `Anki linked · ${st.linkedCards}`
        : "Anki: not set up";

  return (
    <div style={box}>
      {open && (
        <div style={panel}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Anki sync</div>
          {st && !st.connected && (
            <p style={{ margin: "0 0 8px" }}>
              Open Anki (with the AnkiConnect add-on installed) and this turns green. Marks you make
              meanwhile are queued{st.pending ? ` (${st.pending} waiting)` : ""} and sent when Anki opens.
            </p>
          )}
          {st && st.connected && (
            <p style={{ margin: "0 0 8px" }}>
              Deck <b>{st.deck}</b>: {st.linkedCards}/{st.totalAppCards} cards linked.
              <br />
              Sent to Anki: {st.sentToAnki} · From Anki: {st.importedFromAnki}
              {st.lastSyncAt ? (
                <>
                  <br />
                  Last sync {new Date(st.lastSyncAt).toLocaleString()}
                </>
              ) : null}
            </p>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn} disabled={!!busy || !st?.connected} onClick={() => void run("push")}>
              {st?.linkedCards ? "Add missing cards" : "Put cards into Anki"}
            </button>
            <button style={btn} disabled={!!busy || !st?.connected || !st?.linkedCards} onClick={() => void run("sync")}>
              Sync now
            </button>
          </div>
          {msg && <p style={{ margin: "8px 0 0", opacity: 0.8 }}>{msg}</p>}
        </div>
      )}
      <div style={pill} onClick={() => setOpen((o) => !o)} title="Anki sync">
        <span style={{ width: 9, height: 9, borderRadius: 9, background: dot, display: "inline-block" }} />
        {label}
      </div>
    </div>
  );
}
