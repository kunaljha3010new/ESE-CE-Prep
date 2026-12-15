// Local HTTP layer: serves the same POST /api/actions endpoint the
// Vercel functions served, plus the Anki bridge and uploaded files,
// from inside the Vite dev server (see client/vite.config.ts).
//
//   POST /api/actions        { action, args }  -> the app's API (api/actions.ts)
//   GET  /api/anki/status    Anki connection + sync counters
//   POST /api/anki/push      add the app's cards to Anki (safe to repeat)
//   POST /api/anki/sync      import reviews done in Anki now
//   POST /api/anki/import-deck  add a prepared deck folder from local-data to Anki
//   GET  /local-blob/<key>   files the app stored (uploaded pictures, notes PDFs)
//
// Progress is saved as JSON files under ./local-data (ESE_LOCAL_DATA_DIR).
// One fixed identity ("local") is used, so progress never depends on
// browser storage: clearing the browser or using another browser on
// this computer still shows the same progress.

import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createCore } from "./core";
import { createPlanner } from "./planner";
import { computeScore } from "./score";
import { createStudy, type StudyMode } from "./study";
import { createFetcher } from "./fetcher";

export const LOCAL_VISITOR = "local";

type Loader = (file: string) => Promise<Record<string, any>>;

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
};

function sendJson(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.from(c as Uint8Array));
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

export function createLocalHandler(projectRoot: string, load: Loader) {
  const dataDir = process.env.ESE_LOCAL_DATA_DIR || path.join(projectRoot, "local-data");
  process.env.ESE_LOCAL_DATA_DIR = dataDir;
  fs.mkdirSync(dataDir, { recursive: true });

  const actionsFile = path.join(projectRoot, "api", "actions.ts");
  const storeFile = path.join(projectRoot, "api", "lib", "store.ts");

  async function dispatch(action: string, args: Record<string, unknown>): Promise<unknown> {
    const actions = await load(actionsFile);
    const { store } = await load(storeFile);
    return actions.dispatchAction(store, LOCAL_VISITOR, action, args);
  }

  const core = createCore({ projectRoot, dataDir, dispatch });
  core.startTimer();
  let cardsCache: any[] | null = null;
  let cardsMtime = 0;
  function appCards(): any[] {
    const f = path.join(projectRoot, "client", "src", "data", "cards.json");
    const mt = fs.statSync(f).mtimeMs;
    if (mt !== cardsMtime) {
      cardsCache = null;
      cardsMtime = mt;
    }
    if (!cardsCache) {
      cardsCache = (JSON.parse(fs.readFileSync(f, "utf8")) as { cards: any[] }).cards;
      const p1 = path.join(projectRoot, "client", "src", "data", "paper1.json");
      if (fs.existsSync(p1)) cardsCache = [...cardsCache, ...(JSON.parse(fs.readFileSync(p1, "utf8")) as { cards: any[] }).cards];
    }
    return cardsCache;
  }
  const planner = createPlanner({ dataDir, anki: core.anki, cards: appCards });
  const study = createStudy({ anki: core.anki, planner });
  const fetcher = createFetcher({ dataDir, projectRoot });

  function today(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  // Each morning, point the app's PYQ "today's set" at the technical
  // chapter(s) on today's chapter plan - unless you already picked the
  // day's subjects yourself in the app's dropdown.
  let autoSubjectsFor = "";
  async function autoDailySubjects(day: string): Promise<void> {
    if (autoSubjectsFor === day) return;
    autoSubjectsFor = day;
    try {
      const prog: any = await dispatch("getProgress", { today: day });
      if (prog?.dailySubjectsDay === day) return;
      const subjects = planner.todayAppSubjects(day);
      if (subjects.length) await dispatch("setDailySubjects", { day, subjects });
    } catch {
      /* the planner is a convenience; never block progress loading */
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
    const url = (req.url || "/").split("?")[0] ?? "/";

    if (url === "/api/actions") {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      let body: any;
      try {
        body = await readBody(req);
      } catch {
        return sendJson(res, 400, { ok: false, error: "Request body must be valid JSON" });
      }
      const action = typeof body?.action === "string" ? body.action : "";
      const args = body?.args && typeof body.args === "object" ? body.args : {};
      if (!action) return sendJson(res, 400, { ok: false, error: "Missing action" });
      try {
        // Pick up anything reviewed in Anki before the app reads progress.
        if (action === "getProgress") {
          await core.pullQuick(2500);
          if (typeof args.today === "string") await autoDailySubjects(args.today);
        }
        const result = await dispatch(action, args);
        if (action === "setMark") core.onSetMark(args);
        // You changed "Your pick for today" -> the chapter planner follows.
        if (action === "setDailySubjects" && typeof args.day === "string" && Array.isArray(args.subjects)) {
          try {
            planner.setPickFromSubjects(args.day, args.subjects.map(String));
          } catch {
            /* planner is a convenience */
          }
        }
        return sendJson(res, 200, result, { "x-visitor-id": LOCAL_VISITOR });
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").trim().slice(0, 300);
        return sendJson(res, 400, { ok: false, error: msg || "Action failed" });
      }
    }

    if (url.startsWith("/api/anki/") && !url.startsWith("/api/anki/media/")) {
      const op = url.slice("/api/anki/".length);
      try {
        if (op === "status") return sendJson(res, 200, await core.status());
        if (op === "raw" && req.method === "POST") {
          const body = await readBody(req);
          return sendJson(res, 200, { ok: true, result: await core.rawRead(String(body?.action || ""), body?.params || {}) });
        }
        if (op === "restart-server" && req.method === "POST") {
          // Full process restart (a Vite config reload keeps old sync
          // engines alive in the same process). Opens a fresh app window
          // a few seconds later, then this process exits.
          const ip = req.socket.remoteAddress || "";
          if (!/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip)) return sendJson(res, 403, { ok: false });
          const { spawn } = await import("node:child_process");
          const bat = path.join(projectRoot, "start-app.bat");
          if (process.platform === "win32" && fs.existsSync(bat)) {
            const child = spawn("cmd.exe", ["/d", "/c", `ping -n 5 127.0.0.1 >nul & start "ESE Civil Flashcards (local)" cmd /c ""${bat}""`], {
              cwd: projectRoot, detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true,
            });
            child.unref();
          }
          sendJson(res, 200, { ok: true, restarting: true });
          setTimeout(() => process.exit(0), 500);
          return;
        }
        if (op === "import-deck" && req.method === "POST") {
          // Adds a prepared deck folder (<dataDir>/<dir>/notes.json + images) to Anki.
          // notes.json: { deck, notes: [{ front, back, tags, media: [fileName] }] }
          const body = await readBody(req);
          const dir = path.resolve(dataDir, String(body?.dir || ""));
          if (!dir.startsWith(path.resolve(dataDir) + path.sep)) return sendJson(res, 400, { ok: false, error: "bad dir" });
          const spec = JSON.parse(fs.readFileSync(path.join(dir, "notes.json"), "utf8"));
          const deck = String(spec.deck);
          const from = Number(body?.from ?? 0), count = Number(body?.count ?? spec.notes.length);
          const slice = spec.notes.slice(from, from + count);
          if (body?.dryRun) return sendJson(res, 200, { ok: true, deck, total: spec.notes.length, slice: slice.length });
          await core.anki("createDeck", { deck });
          const media = new Set<string>();
          for (const n of slice) for (const m of n.media || []) media.add(m);
          for (const m of media) await core.anki("storeMediaFile", { filename: m, path: path.join(dir, "media", m) }, 30000);
          const notes = slice.map((n: any) => ({
            deckName: deck, modelName: "Basic",
            fields: { Front: n.front, Back: n.back },
            tags: n.tags || [],
            options: { allowDuplicate: false, duplicateScope: "deck" },
          }));
          let added = 0, skipped = 0;
          const errors: string[] = [];
          for (let i = 0; i < notes.length; i += 50) {
            const part = notes.slice(i, i + 50);
            const det = await core.anki<{ canAdd: boolean; error?: string }[]>("canAddNotesWithErrorDetail", { notes: part }, 30000);
            const ok = part.filter((_: any, k: number) => det[k]?.canAdd);
            det.forEach((d, k) => { if (!d.canAdd && errors.length < 5) errors.push(`${from + i + k}: ${d.error}`); });
            skipped += part.length - ok.length;
            if (ok.length) added += (await core.anki<(number | null)[]>("addNotes", { notes: ok }, 60000)).filter((x) => x != null).length;
          }
          return sendJson(res, 200, { ok: true, deck, added, skipped, errors, media: media.size, total: spec.notes.length });
        }
        if (op === "update-cards" && req.method === "POST") {
          const body = await readBody(req);
          return sendJson(res, 200, { ok: true, ...(await core.updateCards((body?.ids ?? []).map(Number))) });
        }
        if (op === "delete-cards" && req.method === "POST") {
          const body = await readBody(req);
          const ids = Array.isArray(body?.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
          return sendJson(res, 200, { ok: true, ...(await core.deleteCards(ids)) });
        }
        if (op === "push" && req.method === "POST") return sendJson(res, 200, { ok: true, ...(await core.push()) });
        if (op === "sync" && req.method === "POST") return sendJson(res, 200, { ok: true, ...(await core.pull()) });
        return sendJson(res, 404, { ok: false, error: "Unknown Anki operation" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url === "/api/plan/sync-anki" && req.method === "POST") {
      try {
        const r = await planner.syncAnki(today());
        return sendJson(res, 200, { ok: true, synced: r, ...(await planner.get(today())) });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url === "/api/plan") {
      try {
        if (req.method === "POST") {
          const body = await readBody(req);
          const day = typeof body?.day === "string" ? body.day : today();
          planner.update({ ...body, day });
          // You changed today's chapters in the planner -> "Your pick for today" follows.
          if (body?.op === "today") {
            const subjects = planner.todayAppSubjects(day);
            const plan: any = await planner.get(day);
            for (const id of plan.todayPick?.nontech ?? []) {
              for (const s of plan.chapters.find((c: any) => c.id === id)?.appSubjs ?? []) if (!subjects.includes(s)) subjects.push(s);
            }
            if (subjects.length) await dispatch("setDailySubjects", { day, subjects: subjects.slice(0, 6) }).catch(() => undefined);
          }
        }
        return sendJson(res, 200, { ok: true, ...(await planner.get(today())) });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url === "/api/fetch" && req.method === "POST") {
      try {
        const body = await readBody(req);
        if (body.saved) return sendJson(res, 200, { ok: true, ...(await fetcher.readSavedPdf(String(body.saved))) });
        if (body.list) return sendJson(res, 200, { ok: true, files: fetcher.listSaved() });
        if (body.saveText) {
          const name = String(body.saveText.name).replace(/[^A-Za-z0-9._-]/g, "_");
          fs.writeFileSync(path.join(fetcher.dir, name), String(body.saveText.text ?? ""), "utf8");
          return sendJson(res, 200, { ok: true, saved: name });
        }
        return sendJson(res, 200, { ok: true, ...(await fetcher.fetchUrl(String(body.url), body.save ? String(body.save) : undefined)) });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url === "/api/review") {
      const id = new URL(req.url || "/", "http://x").searchParams.get("chapter") || "";
      const r = planner.review(id);
      const byId = new Map(appCards().map((c: any) => [c.id, c]));
      const cards = r.ids
        .map((cid) => byId.get(cid))
        .filter(Boolean)
        .map((c: any) => ({ id: c.id, year: c.year, q: c.q, paper: c.paper ?? 2, stem: c.stem ?? c.title ?? "", options: c.options, ans: c.ans, back: c.back ?? "", theory: c.theory, page: c.page ?? null, pdf: c.pdf ?? null, qtype: c.qtype ?? null, source: c.source ?? null }));
      return sendJson(res, 200, { ok: true, ...r, cards });
    }

    if (url === "/api/score") {
      try {
        const { store } = await load(storeFile);
        return sendJson(res, 200, { ok: true, ...(await computeScore(store, LOCAL_VISITOR, appCards(), today())) });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url.startsWith("/api/study/")) {
      try {
        const body = req.method === "POST" ? await readBody(req) : {};
        if (url === "/api/study/queue") {
          const m = String(body.mode ?? "");
          const mode = (["mixed", "tech", "nontech", "today"].includes(m) || /^ch:[a-z0-9_-]+$/i.test(m) ? m : "mixed") as StudyMode;
          const newLimit = Math.max(0, Math.min(200, Number(body.newLimit ?? 20)));
          return sendJson(res, 200, { ok: true, ...(await study.queue(mode, today(), newLimit)) });
        }
        if (url === "/api/study/answer") {
          return sendJson(res, 200, await study.answer(Number(body.cardId), Number(body.ease)));
        }
        return sendJson(res, 404, { ok: false, error: "Unknown study operation" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (url.startsWith("/api/anki/media/")) {
      const name = decodeURIComponent(url.slice("/api/anki/media/".length));
      try {
        const buf = name && !name.includes("/") && !name.includes("\\") ? await study.media(name) : null;
        if (!buf) {
          res.statusCode = 404;
          return void res.end("Not found");
        }
        res.setHeader("content-type", MIME[path.extname(name).toLowerCase()] || "application/octet-stream");
        res.setHeader("cache-control", "max-age=86400");
        return void res.end(buf);
      } catch {
        res.statusCode = 502;
        return void res.end("Anki not reachable");
      }
    }

    if (url.startsWith("/local-blob/")) {
      const key = decodeURIComponent(url.slice("/local-blob/".length));
      const file = path.resolve(dataDir, key);
      if (!file.startsWith(path.resolve(dataDir) + path.sep) || !fs.existsSync(file)) {
        res.statusCode = 404;
        return void res.end("Not found");
      }
      res.setHeader("content-type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
      return void fs.createReadStream(file).pipe(res);
    }

    next();
  }

  return { handle, core, dataDir };
}
