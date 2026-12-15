// Local-only bridge between the flashcard app and Anki (via AnkiConnect).
//
// What it does
//   * push(): creates one Anki note per app card (theory + PYQ) in
//     "ESE Civil PYQ::<NN Subject>" subdecks, using its own note type
//     "ESE Civil PYQ Card" whose first field (AppId) is the app's card id.
//   * App -> Anki: every time you mark a card Got / Shaky in the app,
//     the same card is answered in Anki (Got = Good, Shaky = Again),
//     so Anki's schedule moves with you. If Anki is closed, the answer
//     is queued on disk and sent the next time Anki is reachable.
//   * Anki -> App: reviews you do inside Anki (desktop, or AnkiDroid /
//     AnkiMobile after an AnkiWeb sync) are read from Anki's review log
//     and recorded in the app as marks on the day you did them
//     (Again / Hard = Shaky, Good / Easy = Got).
//
// Echo protection: answers the app itself sent are remembered for a
// short window and skipped when they come back through the review log.
//
// All sync state lives in <dataDir>/anki-sync.json next to the app's
// own progress files.

import fs from "node:fs";
import path from "node:path";

type Mark = "got" | "shaky";
type Dispatch = (action: string, args: Record<string, unknown>) => Promise<unknown>;

export interface CoreOptions {
  projectRoot: string;
  dataDir: string;
  dispatch: Dispatch;
  ankiUrl?: string;
  log?: (msg: string) => void;
}

interface AppCard {
  id: number;
  kind: string;
  subj: string;
  subjName: string;
  title?: string;
  year?: number;
  q?: number;
  stem?: string;
  options?: string[];
  theory: string;
  back: string;
  ans?: string | null;
  paper?: number;
}

// Paper I (General Studies) questions go to their own subdeck group,
// ESE Civil PYQ::Paper I::NN <subject>, in the planner's non-tech order.
const P1_ORDER = ["P1Maths", "P1Energy", "P1PM", "P1ICT", "P1MatSci", "P1Aptitude", "P1Design", "P1Standards", "P1Ethics"];

interface SyncState {
  /** Highest Anki revlog id already processed (epoch ms). */
  lastReviewId: number;
  /** App card id -> Anki card id. */
  map: Record<string, number>;
  /** App answers that could not reach Anki yet. */
  pending: { appId: number; mark: Mark; ts: number }[];
  lastSyncAt: number;
  lastError: string;
  /** Total Anki reviews imported into the app so far. */
  imported: number;
  /** Total app answers sent to Anki so far. */
  sent: number;
  /** Anki review ids already imported (recent, capped) - never import twice. */
  seenReviews?: number[];
  /** Answers the app itself sent to Anki recently - never import them back. */
  sentLog?: { cid: number; ts: number }[];
}

export const DECK_ROOT = "ESE Civil PYQ";
export const MODEL_NAME = "ESE Civil PYQ Card";
const FIELDS = ["AppId", "Front", "Back", "Subject", "Kind"];
/** Anki button sent when a card is marked in the app. 1 Again, 2 Hard, 3 Good, 4 Easy. */
const EASE_FOR: Record<Mark, number> = {
  got: Number(process.env.ANKI_GOT_EASE || 3),
  shaky: Number(process.env.ANKI_SHAKY_EASE || 1),
};
/** Anki buttons at or above this count as "got" in the app. */
const GOT_MIN_EASE = Number(process.env.ANKI_GOT_MIN_EASE || 3);
const ECHO_WINDOW_MS = 20000;

const CARD_CSS = `.card{font-family:"IBM Plex Sans",Segoe UI,Arial,sans-serif;font-size:18px;line-height:1.5;text-align:left;color:#1f2328;background:#fff;max-width:760px;margin:0 auto;padding:4px 8px}
.nightMode .card,.card.nightMode{color:#e6e6e6;background:#1e1e1e}
.meta{font-size:13px;letter-spacing:.04em;text-transform:uppercase;opacity:.65;margin-bottom:8px}
.title{font-size:22px;font-weight:600}
ol.opts{margin:10px 0 0 0;padding-left:28px}ol.opts li{margin:4px 0}
.ans{font-weight:600}
.theory{margin-top:12px;padding-top:10px;border-top:1px dashed #9996;font-size:16px}
.theory p{margin:6px 0}
hr#answer{margin:14px 0}`;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
}

/** Split the deck's long "(Notes: ...)"-separated theory into short paragraphs. */
function paras(s: string): string {
  const parts = s
    .split(/(?<=\))\s+(?=[A-Z])/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.map((p) => `<p>${esc(p)}</p>`).join("");
}

function localDay(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function createCore(opts: CoreOptions) {
  const log = opts.log ?? ((m: string) => console.log(`[anki] ${m}`));
  // Only ONE sync engine may be live. Vite re-runs the plugin (and so
  // createCore) on every server restart inside the same process; an
  // older engine left running kept its own timer and stale state and
  // re-imported the same Anki reviews as fresh marks. A newer engine
  // retires every older one: their timers stop and their ops no-op.
  const G = globalThis as any;
  const myGen: number = (G.__eseAnkiCoreGen = (G.__eseAnkiCoreGen || 0) + 1);
  if (G.__eseAnkiCoreTimer) clearInterval(G.__eseAnkiCoreTimer);
  G.__eseAnkiCoreTimer = null;
  const isLive = () => G.__eseAnkiCoreGen === myGen;
  const ankiUrl = opts.ankiUrl || process.env.ANKI_CONNECT_URL || "http://127.0.0.1:8765";
  const statePath = path.join(opts.dataDir, "anki-sync.json");

  let state: SyncState = loadState();
  const recent: { cid: number; ts: number }[] = [];
  let cardsCache: { cards: AppCard[]; subjOrder: string[] } | null = null;
  let lastStatus: { connected: boolean; version: number | null; error: string } = {
    connected: false,
    version: null,
    error: "",
  };

  // Serialise every Anki operation so two pulls can never import the
  // same reviews twice.
  let chain: Promise<unknown> = Promise.resolve();
  function locked<T>(fn: () => Promise<T>): Promise<T> {
    // Re-read the shared state first, so an op never works from an
    // older copy than what is on disk.
    const wrapped = async () => {
      if (!isLive()) throw new Error("stale Anki sync engine (retired)");
      state = loadState();
      return fn();
    };
    const run = chain.then(wrapped, wrapped);
    chain = run.catch(() => undefined);
    return run;
  }

  function loadState(): SyncState {
    const empty: SyncState = { lastReviewId: 0, map: {}, pending: [], lastSyncAt: 0, lastError: "", imported: 0, sent: 0 };
    try {
      return { ...empty, ...JSON.parse(fs.readFileSync(statePath, "utf8")) };
    } catch {
      return empty;
    }
  }

  function saveState(): void {
    fs.mkdirSync(opts.dataDir, { recursive: true });
    const tmp = statePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), "utf8");
    fs.renameSync(tmp, statePath);
  }

  function loadCards() {
    if (!cardsCache) {
      const file = path.join(opts.projectRoot, "client", "src", "data", "cards.json");
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as { cards: AppCard[]; subjOrder: string[] };
      const p1 = path.join(opts.projectRoot, "client", "src", "data", "paper1.json");
      const p1Cards = fs.existsSync(p1) ? (JSON.parse(fs.readFileSync(p1, "utf8")) as { cards: AppCard[] }).cards : [];
      cardsCache = { cards: [...raw.cards, ...p1Cards], subjOrder: raw.subjOrder };
    }
    return cardsCache;
  }

  function cardById(id: number): AppCard | undefined {
    return loadCards().cards.find((c) => c.id === id);
  }

  async function anki<T = any>(action: string, params: Record<string, unknown> = {}, timeoutMs = 8000): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(ankiUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, version: 6, params }),
        signal: ctrl.signal,
      });
    } catch (e) {
      lastStatus = { connected: false, version: null, error: "Anki is not running, or the AnkiConnect add-on is not installed." };
      throw new Error(lastStatus.error);
    } finally {
      clearTimeout(timer);
    }
    const body = (await res.json()) as { result: T; error: string | null };
    if (body.error) throw new Error(`AnkiConnect ${action}: ${body.error}`);
    return body.result;
  }

  async function ping(): Promise<boolean> {
    try {
      const v = await anki<number>("version", {}, 2500);
      lastStatus = { connected: true, version: v, error: "" };
      return true;
    } catch (e) {
      lastStatus = { connected: false, version: null, error: (e as Error).message };
      return false;
    }
  }

  function deckFor(card: AppCard, order: string[]): string {
    if (card.paper === 1) {
      const j = P1_ORDER.indexOf(card.subj);
      const m = String((j < 0 ? P1_ORDER.length : j) + 1).padStart(2, "0");
      return `${DECK_ROOT}::Paper I::${m} ${card.subjName}`;
    }
    const i = order.indexOf(card.subj);
    const n = String((i < 0 ? order.length : i) + 1).padStart(2, "0");
    return `${DECK_ROOT}::${n} ${card.subjName}`;
  }

  function noteFields(c: AppCard): Record<string, string> {
    if (c.kind === "theory") {
      return {
        AppId: String(c.id),
        Front: `<div class="meta">Theory · ${esc(c.subjName)}</div><div class="title">${esc(c.title || "")}</div>`,
        Back: `<div class="theory">${paras(c.theory || "")}</div>${c.back ? `<div class="theory">${paras(c.back)}</div>` : ""}`,
        Subject: c.subjName,
        Kind: "theory",
      };
    }
    const opts = (c.options || []).map((o) => `<li>${esc(o)}</li>`).join("");
    return {
      AppId: String(c.id),
      Front:
        `<div class="meta">ESE ${c.year ?? ""}${c.paper === 1 ? " Paper I" : ""} · Q${c.q ?? ""} · ${esc(c.subjName)}</div>` +
        `<div class="stem">${esc(c.stem || "")}</div>` +
        (opts ? `<ol class="opts" type="A">${opts}</ol>` : ""),
      Back: `<div class="ans">${esc(c.back || "")}</div>${c.theory ? `<div class="theory">${paras(c.theory)}</div>` : ""}`,
      Subject: c.subjName,
      Kind: c.kind,
    };
  }

  async function ensureModel(): Promise<void> {
    const models = await anki<string[]>("modelNames");
    if (models.includes(MODEL_NAME)) return;
    await anki("createModel", {
      modelName: MODEL_NAME,
      inOrderFields: FIELDS,
      css: CARD_CSS,
      isCloze: false,
      cardTemplates: [
        {
          Name: "Card 1",
          Front: "{{Front}}",
          Back: "{{FrontSide}}<hr id=answer>{{Back}}",
        },
      ],
    });
  }

  /** Rebuild the AppId -> Anki card id map from Anki itself. */
  async function rebuildMap(): Promise<number> {
    const cids = await anki<number[]>("findCards", { query: `note:"${MODEL_NAME}"` });
    const map: Record<string, number> = {};
    for (let i = 0; i < cids.length; i += 500) {
      const info = await anki<any[]>("cardsInfo", { cards: cids.slice(i, i + 500) }, 30000);
      for (const ci of info) {
        const appId = ci?.fields?.AppId?.value;
        if (appId != null && appId !== "") map[String(appId).trim()] = ci.cardId;
      }
    }
    state.map = map;
    saveState();
    return Object.keys(map).length;
  }

  /** Push edited app cards (text, options, subject) to their existing
   *  Anki notes: fields, deck and ESE::<subject> tag. Review history in
   *  Anki is kept. */
  function updateCards(ids: number[]) {
    return locked(async () => {
      if (!(await ping())) throw new Error(lastStatus.error);
      cardsCache = null;
      const { cards, subjOrder } = loadCards();
      const want = new Set(ids.map(Number));
      const list = cards.filter((c) => want.has(c.id) && String(c.id) in state.map);
      let updated = 0;
      const failed: number[] = [];
      for (let i = 0; i < list.length; i += 50) {
        const batch = list.slice(i, i + 50);
        const info = await anki<any[]>("cardsInfo", { cards: batch.map((c) => state.map[String(c.id)]) }, 30000);
        for (let j = 0; j < batch.length; j++) {
          const c = batch[j]!;
          const ci = info[j];
          if (!ci?.note) { failed.push(c.id); continue; }
          try {
            await anki("updateNoteFields", { note: { id: ci.note, fields: noteFields(c) } });
            const deck = deckFor(c, subjOrder);
            if (ci.deckName !== deck) {
              await anki("createDeck", { deck });
              await anki("changeDeck", { cards: [ci.cardId], deck });
            }
            const note = (await anki<any[]>("notesInfo", { notes: [ci.note] }))[0];
            const stale = (note?.tags ?? []).filter((t: string) => t.startsWith("ESE::") && t !== `ESE::${c.subj}`);
            if (stale.length) await anki("removeTags", { notes: [ci.note], tags: stale.join(" ") });
            await anki("addTags", { notes: [ci.note], tags: `ESE::${c.subj}` });
            updated++;
          } catch {
            failed.push(c.id);
          }
        }
      }
      log(`update: ${updated} notes updated${failed.length ? `, ${failed.length} failed` : ""}`);
      return { updated, failed };
    });
  }

  /** Create any app cards that are not in Anki yet. Safe to run again. */
  function push() {
    return locked(async () => {
      if (!(await ping())) throw new Error(lastStatus.error);
      const { cards, subjOrder } = loadCards();
      await ensureModel();
      await rebuildMap();
      const missing = cards.filter((c) => !(String(c.id) in state.map));
      const decks = new Set(missing.map((c) => deckFor(c, subjOrder)));
      for (const d of decks) await anki("createDeck", { deck: d });
      let added = 0;
      const failed: string[] = [];
      for (let i = 0; i < missing.length; i += 100) {
        const batch = missing.slice(i, i + 100);
        const notes = batch.map((c) => ({
          deckName: deckFor(c, subjOrder),
          modelName: MODEL_NAME,
          fields: noteFields(c),
          tags: ["ESE-Civil", `ESE::${c.subj}`, c.kind, ...(c.paper === 1 ? ["Paper-I"] : []), ...(c.year ? [`PYQ::${c.year}`] : [])],
          options: { allowDuplicate: false, duplicateScope: "collection" },
        }));
        const ids = await anki<(number | null)[]>("addNotes", { notes }, 60000);
        ids.forEach((id, j) => (id ? added++ : failed.push(String(batch[j]?.id))));
      }
      const mapped = await rebuildMap();
      // First push: start reading the review log from now, so nothing
      // older is imported.
      if (!state.lastReviewId) state.lastReviewId = Date.now();
      saveState();
      log(`push: added ${added}, mapped ${mapped}${failed.length ? `, failed ${failed.length}` : ""}`);
      return { added, mapped, failed: failed.length, totalAppCards: cards.length };
    });
  }

  async function sendAnswers(items: { appId: number; mark: Mark; ts: number }[]): Promise<{ sent: number; dropped: number }> {
    const answers: { cardId: number; ease: number }[] = [];
    const used: typeof items = [];
    for (const it of items) {
      const cid = state.map[String(it.appId)];
      if (!cid) continue;
      answers.push({ cardId: cid, ease: EASE_FOR[it.mark] });
      used.push(it);
    }
    if (!answers.length) return { sent: 0, dropped: items.length };
    const now = Date.now();
    for (const a of answers) recent.push({ cid: a.cardId, ts: now });
    state.sentLog = [...(state.sentLog ?? []).filter((x) => x.ts > now - 10 * 60000), ...answers.map((a) => ({ cid: a.cardId, ts: now }))];
    const ok = await anki<boolean[]>("answerCards", { answers });
    let sent = 0;
    ok.forEach((v, i) => {
      if (v) sent++;
      else delete state.map[String(used[i]?.appId)]; // card deleted in Anki
    });
    state.sent += sent;
    return { sent, dropped: items.length - sent };
  }

  async function flushPending(): Promise<void> {
    if (!state.pending.length) return;
    const items = state.pending;
    await sendAnswers(items);
    state.pending = [];
    saveState();
  }

  /** Called after the app saved a mark. Never throws. */
  function onSetMark(args: Record<string, unknown>): void {
    const appId = Number(args.cardId);
    const mark = args.mark as Mark | null;
    if (mark !== "got" && mark !== "shaky") return;
    if (!(String(appId) in state.map)) return; // not an Anki-linked card
    void locked(async () => {
      try {
        await flushPending();
        await sendAnswers([{ appId, mark, ts: Date.now() }]);
        saveState();
      } catch (e) {
        state.pending.push({ appId, mark, ts: Date.now() });
        state.lastError = (e as Error).message;
        saveState();
      }
    });
  }

  function isEcho(cid: number, reviewId: number): boolean {
    // Persisted record (shared by every engine) of what the app sent.
    if ((state.sentLog ?? []).some((r) => r.cid === cid && Math.abs(r.ts - reviewId) < ECHO_WINDOW_MS)) return true;
    const cutoff = Date.now() - 5 * 60000;
    while (recent.length && (recent[0]?.ts ?? 0) < cutoff) recent.shift();
    const i = recent.findIndex((r) => r.cid === cid && Math.abs(r.ts - reviewId) < ECHO_WINDOW_MS);
    if (i < 0) return false;
    recent.splice(i, 1);
    return true;
  }

  /** Import reviews done inside Anki since the last pull. */
  function pull() {
    return locked(async () => {
      if (!Object.keys(state.map).length) return { imported: 0, skipped: 0, note: "No cards in Anki yet - push first." };
      if (!(await ping())) throw new Error(lastStatus.error);
      await flushPending();
      const reverse = new Map<number, number>();
      for (const [appId, cid] of Object.entries(state.map)) reverse.set(cid, Number(appId));
      const decks = (await anki<string[]>("deckNames")).filter((d) => d === DECK_ROOT || d.startsWith(DECK_ROOT + "::"));
      const start = state.lastReviewId || Date.now();
      const rows: number[][] = [];
      for (const d of decks) rows.push(...(await anki<number[][]>("cardReviews", { deck: d, startID: start })));
      rows.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
      let imported = 0;
      let skipped = 0;
      let maxId = start;
      const seen = new Set<number>(state.seenReviews ?? []);
      for (const r of rows) {
        const [id = 0, cid = 0, , ease = 0] = r;
        maxId = Math.max(maxId, id);
        // Never import a review twice, or one at/below the processed mark.
        if (id <= (state.lastReviewId || 0) || seen.has(id)) {
          skipped++;
          continue;
        }
        seen.add(id);
        const appId = reverse.get(cid);
        if (appId == null || !ease) {
          skipped++;
          continue;
        }
        if (isEcho(cid, id)) {
          skipped++;
          continue;
        }
        const card = cardById(appId);
        if (!card) {
          skipped++;
          continue;
        }
        const mark: Mark = ease >= GOT_MIN_EASE ? "got" : "shaky";
        await opts.dispatch("setMark", {
          cardId: appId,
          mark,
          day: localDay(id),
          isTheory: card.kind === "theory",
          attempt: card.kind === "pyq",
          // No options are picked in Anki: a failed recall is a question
          // you would leave in the exam (0 marks), not a wrong answer.
          skipped: mark === "shaky",
        });
        imported++;
      }
      state.lastReviewId = maxId;
      state.seenReviews = [...seen].sort((a, b) => a - b).slice(-3000);
      state.lastSyncAt = Date.now();
      state.imported += imported;
      state.lastError = "";
      saveState();
      if (imported) log(`pull: imported ${imported} Anki review(s)`);
      return { imported, skipped };
    });
  }

  /** Pull, but give up waiting after `ms` (the pull itself carries on). */
  async function pullQuick(ms: number): Promise<void> {
    if (!Object.keys(state.map).length) return;
    await Promise.race([pull().catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
  }

  async function status() {
    await ping();
    return {
      connected: lastStatus.connected,
      ankiConnectVersion: lastStatus.version,
      error: lastStatus.error || state.lastError,
      linkedCards: Object.keys(state.map).length,
      totalAppCards: loadCards().cards.length,
      pending: state.pending.length,
      lastSyncAt: state.lastSyncAt,
      importedFromAnki: state.imported,
      sentToAnki: state.sent,
      deck: DECK_ROOT,
    };
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  function startTimer(everyMs = 90000): void {
    if (timer || !isLive()) return;
    timer = setInterval(() => {
      if (!isLive()) {
        if (timer) clearInterval(timer);
        timer = null;
        return;
      }
      if (Object.keys(state.map).length) void pull().catch(() => undefined);
    }, everyMs);
    G.__eseAnkiCoreTimer = timer;
  }
  function stopTimer(): void {
    if (timer) clearInterval(timer);
    timer = null;
  }

  /** Read-only AnkiConnect passthrough (deck lists, card info, media). */
  const READ_ONLY = new Set([
    "deckNames", "deckNamesAndIds", "getDeckStats", "findCards", "findNotes", "cardsInfo",
    "notesInfo", "retrieveMediaFile", "cardReviews", "getReviewsOfCards", "modelNames",
    "modelFieldNames", "getNumCardsReviewedByDay", "areDue", "getIntervals", "getEaseFactors",
  ]);
  async function rawRead(action: string, params: Record<string, unknown>): Promise<unknown> {
    if (!READ_ONLY.has(action)) throw new Error(`Not a read-only action: ${action}`);
    return anki(action, params, 60000);
  }

  /** Delete the Anki notes of app cards that were removed from the
   *  deck (e.g. figure-based questions with no figure). */
  function deleteCards(ids: number[]) {
    return locked(async () => {
      if (!(await ping())) throw new Error(lastStatus.error);
      const cids = ids.map((id) => state.map[String(id)]).filter((x): x is number => !!x);
      let deleted = 0;
      if (cids.length) {
        const info = await anki<any[]>("cardsInfo", { cards: cids }, 30000);
        const notes = [...new Set(info.map((ci) => ci?.note).filter(Boolean))];
        if (notes.length) await anki("deleteNotes", { notes });
        deleted = notes.length;
      }
      for (const id of ids) delete state.map[String(id)];
      cardsCache = null;
      saveState();
      log(`delete: ${deleted} notes removed from Anki (app ids ${ids.join(", ")})`);
      return { deleted };
    });
  }

  return { push, updateCards, deleteCards, pull, pullQuick, onSetMark, status, startTimer, stopTimer, rawRead, anki, locked };
}

export type LocalCore = ReturnType<typeof createCore>;
