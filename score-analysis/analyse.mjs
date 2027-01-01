#!/usr/bin/env node
// ESE Prelims score analysis. No packages, no internet, no AI needed.
//
//   node score-analysis/analyse.mjs
//
// Reads   my-mocks.txt            your mock results (made from the example on the first run)
//         your app progress       local-data/ of this app, or my-progress.json
//         data.json               chapter of every question in Tests 23-28, real ESE mix, pace targets
//         wrong-answer-keys.csv   MadeEasy answers that are wrong
// Writes  out/result.md           everything worth reading, about 2 pages
//
// Method in short: correct the scores, sort chapters by how recently they
// were revised, measure your accuracy, blanks and speed in each group, then
// play both papers thousands of times with a time limit. Your own past mocks
// are replayed first, and the model is shifted by whatever it got wrong there.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..");
const arg = (k) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : undefined; };
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const stop = (m) => { console.error("\n" + m + "\n"); process.exit(1); };
const DATA = readJson(path.join(DIR, "data.json"));
const CH = DATA.chapters;
const IDS = Object.keys(CH);
const NQ = { 1: 100, 2: 150 };
const LIMIT = { 1: 120, 2: 180 };
const OMR = { 1: 6, 2: 10 };
const net = (c, w) => 2 * c - 0.66 * w;
const warn = [];

/* ---------------- 1. your input ---------------- */

const INPUT = path.resolve(arg("input") ?? path.join(DIR, "my-mocks.txt"));
if (!fs.existsSync(INPUT)) {
  fs.copyFileSync(path.join(DIR, "my-mocks.example.txt"), INPUT);
  stop(`Created ${INPUT}\nFill in your mock results there (it explains how), then run this again.`);
}
const clean = (s) => s.replace(/#.*$/, "").trim();
function numbers(s, max, where) {
  const out = new Set();
  for (const p of s.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^Q?(\d+)(?:-Q?(\d+))?$/i.exec(p);
    if (!m) stop(`${where}: "${p}" is not a question number or a range like 9-12.`);
    const a = +m[1], b = +(m[2] ?? m[1]);
    if (a < 1 || b > max || b < a) stop(`${where}: "${p}" is outside 1-${max}.`);
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out;
}
function chapterId(s, where) {
  const k = s.toLowerCase();
  if (CH[k]) return k;
  const hit = IDS.filter((c) => CH[c].name.toLowerCase().includes(k));
  if (hit.length === 1) return hit[0];
  stop(`${where}: unknown chapter "${s}". Use one of: ${IDS.join(", ")}`);
}
function parseInput(text) {
  const tests = [], revision = {}, plan = [];
  const set = { target: 350, exam: DATA.exam };
  let sec = null, t = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (!line) continue;
    let m;
    if ((m = /^test\s*-?\s*(\d+)\s*$/i.exec(line))) { sec = "test"; t = { no: +m[1] }; tests.push(t); continue; }
    if (/^revision$/i.test(line)) { sec = "revision"; continue; }
    if (/^plan$/i.test(line)) { sec = "plan"; continue; }
    if (!(m = /^([\w-]+)\s*:\s*(.*)$/.exec(line))) stop(`Could not read this line: "${line}"`);
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (sec === "test") t[key] = val;
    else if (sec === "revision") {
      if (!/^(fresh|stale|none|(\d{4}-\d\d-\d\d[\s,]*)+)$/.test(val)) stop(`Revision, ${key}: write fresh, stale, none, or the dates you revised it (2026-12-20).`);
      revision[chapterId(key, "Revision")] = val;
    } else if (sec === "plan") plan.push({ day: key, done: val.split(/[\s,]+/).filter(Boolean).map((x) => chapterId(x, "Plan " + key)) });
    else set[key] = val;
  }
  return { tests, revision, plan: plan.sort((a, b) => (a.day < b.day ? -1 : 1)), target: Number(set.target) || 350, exam: set.exam };
}
const input = parseInput(fs.readFileSync(INPUT, "utf8"));

const KEYS = fs.readFileSync(path.join(DIR, "wrong-answer-keys.csv"), "utf8").trim().split(/\r?\n/).slice(1).map((l) => {
  const c = [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]);
  return { test: +c[0], q: +c[1], printed: c[2], correct: c[3], status: c[4], about: c[5] };
});

const tests = input.tests.filter((t) => t.wrong || t.blank).map((t) => {
  const where = `Test ${t.no}`;
  const map = DATA.tests[t.no];
  const paper = map?.paper ?? Number(t.paper);
  if (paper !== 1 && paper !== 2) stop(`${where}: add a line "paper: 1" or "paper: 2".`);
  const n = NQ[paper], wrong = numbers(t.wrong ?? "", n, where + " wrong"), blank = numbers(t.blank ?? "", n, where + " blank");
  for (const q of wrong) if (blank.has(q)) stop(`${where}: Q${q} is in both wrong and blank.`);
  const qs = Array.from({ length: n }, (_, i) => ({ n: i + 1, ch: null, calc: false, o: wrong.has(i + 1) ? "W" : blank.has(i + 1) ? "S" : "C", t: null }));
  if (map) map.q.split(" ").forEach((x, i) => { qs[i].calc = x.endsWith("*"); qs[i].ch = x.replace("*", ""); });
  else if (t.chapters) {
    for (const m of t.chapters.matchAll(/([a-z]+)\s*=\s*([\d,\- ]+?)(?=\s+[a-z]+\s*=|$)/gi)) for (const q of numbers(m[2], n, where + " chapters")) qs[q - 1].ch = chapterId(m[1], where);
  }
  const unmapped = qs.filter((q) => !q.ch).length;
  if (unmapped) warn.push(`${where}: ${unmapped} questions have no chapter, so they count in the score but not in the chapter figures. Add a "chapters:" line.`);
  for (const m of (t.slow ?? "").matchAll(/Q?(\d+)\s*=\s*(\d+)/gi)) if (qs[m[1] - 1]) qs[m[1] - 1].t = +m[2];
  const count = (o) => qs.filter((q) => q.o === o).length;
  const printed = net(count("C"), count("W"));
  if (t.score && Math.abs(Number(t.score) - printed) > 0.05) warn.push(`${where}: your lists give ${printed.toFixed(2)}, but you wrote score ${t.score}. Check the wrong and blank lists.`);
  // Wrong keys: what you picked decides which way the marks move.
  const picked = Object.fromEntries([...(t.picked ?? "").matchAll(/Q?(\d+)\s*=\s*([A-D])/gi)].map((m) => [m[1], m[2].toUpperCase()]));
  const fixes = [];
  for (const k of KEYS.filter((k) => k.test === t.no && k.status === "wrong")) {
    const q = qs[k.q - 1];
    if (q.o === "S") continue;
    if (q.o === "C") { q.o = "W"; fixes.push(`Q${k.q} -2.66`); }
    else if (!picked[k.q]) warn.push(`${where} Q${k.q}: MadeEasy's key is wrong (it should be ${k.correct}). Add "picked: ${k.q}=..." with the option you chose; if it was ${k.correct} you gain 2.66 marks.`);
    else if (picked[k.q] === k.correct) { q.o = "C"; fixes.push(`Q${k.q} +2.66`); }
  }
  const minutes = Number(t.minutes) || null;
  if (!minutes) warn.push(`${where}: no "minutes:" line, so your speed is assumed to be average there.`);
  return { no: t.no, date: t.date ?? "", paper, qs, minutes, printed, score: net(count("C"), count("W")), C: count("C"), W: count("W"), S: count("S"), fixes };
});
if (!tests.length) stop(`No results yet in ${INPUT}\nFill in the "wrong:" and "blank:" lines of at least one test.`);

// Pair Paper I with Paper II: same date first, otherwise in order.
const mocks = [];
{
  const p2 = tests.filter((t) => t.paper === 2), used = new Set();
  for (const a of tests.filter((t) => t.paper === 1)) {
    const b = p2.find((x) => !used.has(x) && x.date && x.date === a.date) ?? p2.find((x) => !used.has(x) && x.no > a.no);
    if (b) used.add(b);
    mocks.push({ date: a.date || b?.date || "", 1: a, 2: b ?? null });
  }
  for (const b of p2) if (!used.has(b)) mocks.push({ date: b.date, 1: null, 2: b });
  mocks.sort((x, y) => (x.date < y.date ? -1 : 1));
}

/* ---------------- 2. revision, from the app ---------------- */

const HM = /turbine|pump|hydraulic machine|specific speed|draft tube|pelton|francis|kaplan|reciprocating|centrifugal|impeller|cavitation|surge tank|hydel|hydro-?power|hydroelectric|penstock|governing|runner|unit speed|unit power|bucket/i;
function appCards() {
  const d = path.join(ROOT, "client", "src", "data"), out = new Map();
  for (const f of ["cards.json", "paper1.json"]) {
    if (!fs.existsSync(path.join(d, f))) continue;
    for (const c of readJson(path.join(d, f)).cards) {
      let ch = IDS.find((k) => k !== "hm" && CH[k].app.includes(c.subj));
      if (ch === "fluid" && HM.test(`${c.stem ?? ""} ${c.title ?? ""}`)) ch = "hm";
      if (ch) out.set(c.id, { ch, year: c.year ?? 0, pyq: c.kind === "pyq" });
    }
  }
  return out;
}
/** One app table: the saved snapshot plus the small files written since. */
function table(dir, name) {
  const snap = path.join(dir, name + ".json"), rows = path.join(dir, name, "r");
  const env = fs.existsSync(snap) ? readJson(snap) : null;
  const base = env && env.v === 1 && "data" in env ? env.data : env;
  const seen = new Set((env?.included ?? []).map((k) => String(k).split("/").pop()));
  const extra = fs.existsSync(rows) ? fs.readdirSync(rows).filter((f) => f.endsWith(".json") && !seen.has(f)).sort().flatMap((f) => { try { return readJson(path.join(rows, f)).rows ?? []; } catch { return []; } }) : [];
  return { base, extra };
}
function appProgress() {
  const days = new Map(); // card -> Set of days worked
  const last = new Map(); // card -> { ok, skip, day }
  const work = (id, day) => { if (!days.has(id)) days.set(id, new Set()); days.get(id).add(day); };
  const given = arg("data");
  const files = [given, path.join(DIR, "my-progress.json")].filter((f) => f && fs.existsSync(f) && fs.statSync(f).isFile());
  const folder = [given, process.env.ESE_LOCAL_DATA_DIR, path.join(ROOT, "local-data")].filter((f) => f && fs.existsSync(path.join(f, "db", "v", "local")))[0];
  if (files.length) {
    let p = readJson(files[0]);
    if (typeof p === "string") p = JSON.parse(p);
    p = p.data ?? p;
    for (const d of p.historyDays ?? p.recentDays ?? []) for (const id of [...(d.theoryIds ?? []), ...(d.questionIds ?? [])]) work(+id, d.day);
    for (const [id, m] of Object.entries(p.marks ?? {})) last.set(+id, { ok: m === "got", skip: false, day: "" });
    return { from: path.basename(files[0]), days, last };
  }
  if (!folder) return null;
  const dir = path.join(folder, "db", "v", "local");
  const act = table(dir, "daily_activity"), out = table(dir, "attempt_outcomes");
  for (const d of Object.values(act.base ?? {})) for (const id of [...(d.theoryIds ?? []), ...(d.questionIds ?? [])]) work(+id, d.day);
  for (const r of act.extra) if (r.t === "add") work(+r.id, r.day);
  for (const r of [...(Array.isArray(out.base) ? out.base : []), ...out.extra]) {
    if (r.__del) continue;
    const p = last.get(r.cardId);
    if (!p || r.day >= p.day) last.set(r.cardId, { ok: !!r.correct && !r.skip, skip: !!r.skip, day: r.day });
  }
  return { from: "local-data", days, last };
}
const cards = appCards();
const prog = appProgress();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = arg("today") ?? iso(new Date());
const dayNo = (s) => Math.round(Date.parse(s + "T00:00:00Z") / 86400000);
const per = Object.fromEntries(IDS.map((c) => [c, { total: 0, right: 0, tried: 0, untried: 0, redo: 0, lastDay: "", worked: [] }]));
for (const [id, c] of cards) {
  const p = per[c.ch], l = prog?.last.get(id), ds = [...(prog?.days.get(id) ?? [])].sort();
  p.total++;
  if (ds.length) { p.worked.push(ds); if (ds.at(-1) > p.lastDay) p.lastDay = ds.at(-1); }
  if (!c.pyq) continue;
  if (l && !l.skip) { p.tried++; if (l.ok) p.right++; }
  if (l && !l.ok) p.redo++;
  if (!l && c.year >= 2022 && c.year <= 2025) p.untried++;
}
const workedCards = Object.values(per).reduce((s, p) => s + p.worked.length, 0);
if (!prog) warn.push("No app progress found. Put it in score-analysis/my-progress.json (CLAUDE.md, step 2) or fill in the Revision list; until then revision is guessed from your mock results.");
else if (workedCards < 100) warn.push(`The app shows only ${workedCards} cards worked. If you revise elsewhere too, fill in the Revision list, or most chapters will look unstudied.`);

/** Net share of marks over every mock question of a chapter. */
const mockNet = Object.fromEntries(IDS.map((c) => {
  const qs = tests.flatMap((t) => t.qs).filter((q) => q.ch === c);
  return [c, { n: qs.length, r: qs.length ? net(qs.filter((q) => q.o === "C").length, qs.filter((q) => q.o === "W").length) / (2 * qs.length) : null }];
}));
const known = (c) => mockNet[c].n >= 12 && mockNet[c].r >= 0.5;

/** fresh = worked through in the 30 days before; stale = earlier; none = barely opened.
 *  A chapter the app knows nothing about counts as stale if your mocks show you know it. */
function stateOn(c, day, isNow) {
  if (c === "aptitude" || c === "ca") return c;
  const own = input.revision[c], d = dayNo(day);
  if (own && /^\d/.test(own)) {
    const ago = own.split(/[\s,]+/).filter(Boolean).map((x) => d - dayNo(x)).filter((x) => x > 0 || (isNow && x === 0));
    if (ago.length) return Math.min(...ago) <= 30 ? "fresh" : "stale";
  } else if (own && isNow) return own;
  const p = per[c];
  if (!prog || workedCards < 100) {
    const { r } = mockNet[c];
    return r == null ? "stale" : r >= 0.58 ? "fresh" : r >= 0.35 ? "stale" : "none";
  }
  const before = p.worked.map((ds) => ds.filter((x) => dayNo(x) < d)).filter((ds) => ds.length);
  const recent = before.filter((ds) => d - dayNo(ds.at(-1)) <= 30).length;
  if (recent >= 40 || recent >= 0.35 * p.total) return "fresh";
  if (before.length >= 35 || before.length >= 0.3 * p.total) return "stale";
  return known(c) ? "stale" : "none";
}
if (prog && workedCards >= 100) {
  const odd = IDS.filter((c) => known(c) && !input.revision[c] && per[c].worked.length < 0.1 * per[c].total && c !== "aptitude" && c !== "ca");
  if (odd.length) warn.push(`The app has almost no record for ${odd.map((c) => CH[c].name).join(", ")}, yet you score well there. If you revised them elsewhere, add the dates under Revision.`);
}
const now = Object.fromEntries(IDS.map((c) => [c, stateOn(c, today, true)]));

/* ---------------- 3. what you are like in a mock ---------------- */

// Starting values; your own questions replace them as they add up.
const PRIOR = DATA.prior;
const par = { 1: {}, 2: {} };
const bound = { 1: false, 2: false };
for (const p of [1, 2]) {
  const mine = tests.filter((t) => t.paper === p);
  bound[p] = mine.some((t) => t.minutes && t.minutes >= 0.96 * LIMIT[p]);
  for (const g of Object.keys(PRIOR[p])) {
    const [v0, a0] = PRIOR[p][g], weight = g === "aptitude" || g === "ca" ? 20 : 40;
    let n = 0, C = 0, W = 0, S = 0;
    for (const t of mine) for (const q of t.qs) if (q.ch && stateOn(q.ch, t.date || today, false) === g) { n++; if (q.o === "C") C++; else if (q.o === "W") W++; else S++; }
    const unknown = (1 - v0) * n; // blanks beyond this, in a paper that ran out of time, are mostly the clock
    const blank = bound[p] && g !== "none" ? Math.min(S, unknown + 0.3 * Math.max(0, S - unknown)) : S;
    par[p][g] = { v: (weight * v0 + n - blank) / (weight + n), a: (weight * a0 + C) / (weight + C + W), n, C, W, S };
  }
  const f = par[p].fresh;
  par[p].new = { v: f.v - 0.04, a: f.a - 0.04 }; // learnt for the first time this close to the exam
}
const caAfter = { v: Math.min(0.97, par[1].ca.v + 0.03), a: Math.min(0.85, par[1].ca.a + 0.08) };

// A chapter can be better or worse than its group: your mocks count fully, the app's PYQs half.
// Mocks sat before you studied a chapter say nothing about it afterwards, so they are left out.
const appAll = (() => { const r = IDS.reduce((s, c) => s + per[c].right, 0), t = IDS.reduce((s, c) => s + per[c].tried, 0); return t >= 60 ? r / t : null; })();
const shift = {};
for (const c of IDS) {
  let d = 0, n = 0;
  for (const t of tests) for (const q of t.qs) if (q.ch === c && q.o !== "S") {
    const g = stateOn(c, t.date || today, false);
    if (g !== "none") { d += (q.o === "C" ? 1 : 0) - par[CH[c].paper][g].a; n++; }
  }
  if (appAll != null && per[c].tried >= 8) { const k = Math.min(60, per[c].tried); d += 0.5 * k * (per[c].right / per[c].tried - appAll); n += 0.5 * k; }
  shift[c] = Math.max(-0.12, Math.min(0.12, d / (25 + n)));
}

// Speed against typical seconds for the same questions.
const secs = (q) => (q.calc ? CH[q.ch].sCalc : CH[q.ch].sTheory);
const speed = { 1: 1, 2: 1 };
for (const p of [1, 2]) {
  const r = tests.filter((t) => t.paper === p && t.minutes).map((t) => {
    const ans = t.qs.filter((q) => q.ch && q.o !== "S");
    const share = ans.length / Math.max(1, t.qs.filter((q) => q.o !== "S").length);
    // Minutes sunk into chapters you had not studied say nothing about your speed.
    const sunk = t.qs.reduce((s, q) => s + (q.t > 180 && q.ch && stateOn(q.ch, t.date || today, false) === "none" ? q.t - 180 : 0), 0);
    return (share * (t.minutes * 60 - sunk - 20 * t.S)) / Math.max(1, ans.reduce((s, q) => s + secs(q), 0));
  });
  if (r.length) speed[p] = Math.max(0.6, Math.min(1.7, (1 + r.reduce((a, b) => a + b, 0)) / (1 + r.length)));
}

/* ---------------- 4. playing the papers ---------------- */

let seed = 20270131;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const paperChapters = { 1: IDS.filter((c) => CH[c].paper === 1), 2: IDS.filter((c) => CH[c].paper === 2) };
const realMix = Object.fromEntries(IDS.map((c) => [c, CH[c].q]));
const drop = { fresh: "stale", new: "none" };

function paper(p, mix, st, o, form) {
  const cs = paperChapters[p], w = cs.map((c) => mix[c] ?? 0), sum = w.reduce((a, b) => a + b, 0);
  const qs = [];
  let left = (LIMIT[p] - (o.omr ? OMR[p] : 0)) * 60 * 0.97;
  const chapterForm = {};
  for (let i = 0; i < NQ[p]; i++) {
    let r = rnd() * sum, k = 0;
    while (k < cs.length - 1 && (r -= w[k]) > 0) k++;
    const c = cs[k];
    const g = c === "ca" && o.ca ? caAfter : par[p][st[c]];
    chapterForm[c] ??= 0.05 * gauss();
    const calc = rnd() < CH[c].calc, s = calc ? 0.72 : 0.62;
    const mean = (calc ? CH[c].sCalc * o.fast[1] : CH[c].sTheory * o.fast[0]) * speed[p];
    const t = Math.exp(Math.log(mean) - (s * s) / 2 + s * gauss());
    if (rnd() >= g.v) { left -= Math.min(t, 26); continue; }
    const a = Math.max(0.3, Math.min(0.97, g.a + (st[c] === "none" ? 0 : shift[c]) + form + chapterForm[c]));
    qs.push({ t, ok: rnd() < a });
  }
  if (o.twoPass) {
    // Quick ones first. Anything past 3 minutes costs 50 s to recognise, then waits.
    const slow = qs.filter((q) => q.t > 180), look = (q) => q.t + 60 * q.g;
    for (const q of qs) q.g = gauss();
    const quick = qs.filter((q) => q.t <= 180).sort((a, b) => look(a) - look(b));
    left -= 50 * slow.length;
    qs.length = 0; qs.push(...quick, ...slow.sort((a, b) => a.t - b.t));
  }
  let C = 0, W = 0;
  for (const q of qs) { if (q.t > left) { if (o.twoPass) continue; break; } left -= q.t; if (q.ok) C++; else W++; }
  return { C, W, S: NQ[p] - C - W, m: net(C, W) };
}
const bias = { 1: 0, 2: 0 };
function simulate(mix, states, o, N = 3000) {
  const T = [], A = [], B = [], sum = { 1: [0, 0, 0], 2: [0, 0, 0] };
  for (let i = 0; i < N; i++) {
    const st = { ...states };
    if (o.slack) for (const c of IDS) if (rnd() < o.slack && drop[st[c]]) st[c] = drop[st[c]];
    const form = 0.035 * gauss(), hard = (o.spread ?? 12) * gauss(), pick = { ...o, twoPass: rnd() < (o.two ?? 0), ca: rnd() < (o.ca ?? 0) };
    const a = paper(1, mix, st, pick, form), b = paper(2, mix, st, pick, form);
    for (const [p, r] of [[1, a], [2, b]]) { sum[p][0] += r.C; sum[p][1] += r.W; sum[p][2] += r.S; }
    A.push(a.m + bias[1] + 0.35 * hard); B.push(b.m + bias[2] + 0.65 * hard); T.push(A[i] + B[i]);
  }
  const s = [...T].sort((x, y) => x - y), med = (x) => [...x].sort((a, b) => a - b)[N >> 1];
  return { mid: s[N >> 1], lo: s[Math.floor(N * 0.1)], hi: s[Math.floor(N * 0.9)], p1: med(A), p2: med(B), chance: T.filter((x) => x >= input.target).length / N, cws: { 1: sum[1].map((x) => x / N), 2: sum[2].map((x) => x / N) } };
}

// Replay your own mocks, then shift the model by what it got wrong.
const replays = [];
for (const m of mocks) {
  if (!m[1] || !m[2]) continue;
  const mix = Object.fromEntries(IDS.map((c) => [c, [...m[1].qs, ...m[2].qs].filter((q) => q.ch === c).length]));
  if (!paperChapters[1].some((c) => mix[c]) || !paperChapters[2].some((c) => mix[c])) continue;
  const r = simulate(mix, Object.fromEntries(IDS.map((c) => [c, stateOn(c, m.date || today, false)])), { fast: [1, 1], spread: 0 }, 1500);
  replays.push({ m, r, real: m[1].score + m[2].score });
}
if (replays.length) for (const p of [1, 2]) bias[p] = Math.max(-20, Math.min(20, replays.reduce((s, x) => s + x.m[p].score - (p === 1 ? x.r.p1 : x.r.p2), 0) / (replays.length + 1)));
const off = replays.length ? Math.sqrt(replays.reduce((s, x) => s + (x.real - x.r.mid - bias[1] - bias[2]) ** 2, 0) / replays.length) : null;
const spread = Math.max(12, Math.min(25, off ?? 18));

/* ---------------- 5. forecasts ---------------- */

const studied = (base, done) => Object.fromEntries(IDS.map((c) => [c, !done.includes(c) || base[c] === c ? base[c] : base[c] === "none" ? "new" : "fresh"]));
const all = studied(now, IDS);
const GAIN = [0.92, 0.85]; // theory 8% and calculations 15% faster, if you practise to the clock
const half = (g) => g.map((x) => (1 + x) / 2);
const scen = [
  ["If the exam were today", simulate(realMix, now, { fast: [1, 1], omr: true, spread })],
  ["Every chapter revised, same speed and question order", simulate(realMix, all, { fast: [1, 1], omr: true, ca: 1, spread })],
  ["Every chapter revised, pace targets and two-pass routine", simulate(realMix, all, { fast: GAIN, two: 0.75, omr: true, ca: 1, spread })],
  ["The same, but you slack by 20%", simulate(realMix, all, { fast: half(GAIN), two: 0.45, omr: true, ca: 0.6, slack: 0.2, spread })],
];
const mapped = tests.filter((t) => t.qs.every((q) => q.ch));
const mockMix = mapped.some((t) => t.paper === 1) && mapped.some((t) => t.paper === 2) ? Object.fromEntries(IDS.map((c) => { const k = mapped.filter((t) => t.paper === CH[c].paper); return [c, k.reduce((s, t) => s + t.qs.filter((q) => q.ch === c).length, 0) / k.length]; })) : realMix;
const steps = [];
{
  let st = { ...now }, ca = 0;
  for (const s of input.plan) {
    st = studied(st, s.done);
    if (s.done.includes("ca")) ca = 1;
    const k = Math.max(0, Math.min(1, (dayNo(s.day) - dayNo(today)) / Math.max(1, dayNo(input.exam) - dayNo(today) - 3)));
    const fast = GAIN.map((g) => 1 - (1 - g) * k), isExam = s.day === input.exam, mix = isExam ? realMix : mockMix;
    steps.push([s.day, isExam, simulate(mix, st, { fast, two: 0.4 + 0.35 * k, omr: isExam, ca, spread }), simulate(mix, st, { fast: half(fast), two: 0.25 + 0.2 * k, omr: isExam, ca: ca * 0.6, slack: 0.2, spread })]);
  }
}
const need = (p, f) => paperChapters[p].reduce((s, c) => s + (CH[c].q / paperChapters[p].reduce((a, k) => a + CH[k].q, 0)) * NQ[p] * f(c), 0) / 60;
const mySecs = (c) => speed[CH[c].paper] * ((1 - CH[c].calc) * CH[c].sTheory + CH[c].calc * CH[c].sCalc);
const clock = [1, 2].map((p) => ({ p, now: need(p, mySecs), target: need(p, (c) => CH[c].target), have: LIMIT[p] - OMR[p] }));

// Marks a chapter can still add in a real paper, less the exam time it takes (Paper II only if time runs out).
const late = clock[1].now > clock[1].have;
const rows = IDS.map((c) => {
  const p = CH[c].paper, g = now[c], qs = tests.flatMap((t) => t.qs).filter((q) => q.ch === c);
  const worth = (x, a) => x.v * (2 * a - 0.66 * (1 - a) - (p === 2 && late ? (0.4 * mySecs(c)) / 60 : 0));
  const cur = par[p][g], goal = c === "ca" ? caAfter : g === "none" ? par[p].new : par[p][g === c ? c : "fresh"];
  const gain = Math.max(0, CH[c].q * (worth(goal, goal.a + Math.max(0, shift[c])) - worth(cur, cur.a + (g === "none" ? 0 : shift[c]))));
  const n = qs.length;
  return { c, p, g, gain, n, pct: n ? (100 * net(qs.filter((q) => q.o === "C").length, qs.filter((q) => q.o === "W").length)) / (2 * n) : null, ...per[c] };
}).sort((a, b) => b.gain - a.gain);

/* ---------------- 6. the report ---------------- */

const f0 = (x) => String(Math.round(x)), pc = (x) => `${Math.round(100 * x)}%`;
const r5 = (x) => 5 * Math.round(x / 5);
const nm = (c) => CH[c].name;
const fc = (r) => `| ${f0(r.mid)} | ${r5(r.lo)}-${r5(r.hi)} | ${f0(r.p1)} | ${f0(r.p2)} | ${pc(r.chance)} |`;
const L = [];
L.push(`# ESE Prelims score analysis, ${today}`, "", `Target ${input.target} of 500. Exam ${input.exam}, ${dayNo(input.exam) - dayNo(today)} days away. Made by score-analysis/analyse.mjs.`, "");
if (warn.length) L.push("## Fix these first", "", ...warn.map((w) => "- " + w), "");
L.push("## Corrected mock scores", "", "| Mock | Paper I | Paper II | Total | Before key fixes | Right / wrong / blank, I | Right / wrong / blank, II |", "|---|---|---|---|---|---|---|");
for (const m of mocks) {
  const a = m[1], b = m[2], cws = (t) => (t ? `${t.C} / ${t.W} / ${t.S}` : "-");
  L.push(`| ${m.date || "no date"} (Tests ${[a?.no, b?.no].filter(Boolean).join(", ")}) | ${a ? a.score.toFixed(1) : "-"} | ${b ? b.score.toFixed(1) : "-"} | ${a && b ? (a.score + b.score).toFixed(1) : "-"} | ${a && b ? (a.printed + b.printed).toFixed(1) : "-"} | ${cws(a)} | ${cws(b)} |`);
}
const fx = tests.filter((t) => t.fixes.length).map((t) => `Test ${t.no}: ${t.fixes.join(", ")}`);
L.push("", fx.length ? `Key fixes applied. ${fx.join(". ")}.` : "No key fix changed your marks.", "");
L.push("## Forecast for the real exam", "", "| If | Middle | 8 in 10 chance range | Paper I | Paper II | Chance of target |", "|---|---|---|---|---|---|", ...scen.map(([k, r]) => `| ${k} ${fc(r)}`), "");
if (steps.length) L.push("## Your plan, mock by mock", "", "| Date | Full plan | Range | Paper I | Paper II | Chance | With 20% slack | Range |", "|---|---|---|---|---|---|---|---|", ...steps.map(([d, e, a, b]) => `| ${d}${e ? " (exam)" : ""} ${fc(a)} ${f0(b.mid)} | ${r5(b.lo)}-${r5(b.hi)} |`), "");
L.push(replays.length ? `How far to trust this: replaying your own mocks gave ${replays.map((x) => `${f0(x.r.mid)} for a real ${f0(x.real)}`).join(", ")}. The forecasts are already shifted by the average miss (${f0(bias[1] + bias[2])}). Treat each chance as give or take 10 points.` : "No complete mock (both papers) was available to check the model against, so treat these as rough.", "");
L.push("## The clock", "", "| Paper | Minutes needed at your speed | Time after the OMR sheet | At the pace targets |", "|---|---|---|---|", ...clock.map((k) => `| ${k.p === 1 ? "I" : "II"} | ${f0(k.now)} | ${k.have} | ${f0(k.target)} |`), "", "Needed = every question of a usual real paper, once every chapter is studied.", "");
L.push("## Chapters, by marks still to gain in a real paper", "", "| Chapter | Paper | Marks to gain | Questions a year | Revision | Last worked | Mocks net % (questions) | App PYQs right | Untried 2022-25 | To redo | Target s |", "|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of rows) L.push(`| ${nm(r.c)} | ${r.p === 1 ? "I" : "II"} | ${r.gain.toFixed(1)} | ${f0(CH[r.c].q)} | ${r.g === r.c ? "practice" : r.g} | ${r.lastDay || "-"} | ${r.pct == null ? "-" : `${f0(r.pct)} (${r.n})`} | ${r.tried ? `${r.right} of ${r.tried}` : "-"} | ${r.untried || "-"} | ${r.redo || "-"} | ${CH[r.c].target} |`);
L.push("", "Revision: fresh = worked in the last 30 days, stale = earlier, none = barely opened.", "");

const B = [], top = rows.filter((r) => r.gain >= 0.5).slice(0, 5), lastM = mocks.at(-1);
const bst = scen[1][1].mid - scen[0][1].mid, clk = scen[2][1].mid - scen[1][1].mid;
B.push(`Revising every chapter is worth about ${f0(bst)} marks. Pace and question order are worth about ${f0(clk)} more.`);
if (top.length) B.push(`Most marks to gain: ${top.map((r) => `${nm(r.c)} (${r.gain.toFixed(1)}, ${r.g === r.c ? "practice" : r.g})`).join(", ")}.`);
const st = rows.filter((r) => r.g === "stale");
if (st.length) B.push(`Studied but going stale: ${st.map((r) => nm(r.c)).join(", ")}. One quick pass brings these back faster than new material.`);
const k2 = clock[1];
if (k2.now > k2.have) { const s = paperChapters[2].map((c) => [c, (CH[c].q * mySecs(c)) / 60]).sort((a, b) => b[1] - a[1]); B.push(`Paper II runs out of time: ${f0(k2.now)} minutes needed, ${k2.have} available. ${nm(s[0][0])} alone takes ${f0(s[0][1])} minutes, then ${nm(s[1][0])} with ${f0(s[1][1])}.`); }
else B.push(`Paper II fits: ${f0(k2.now)} of ${k2.have} minutes.`);
B.push(clock[0].now > clock[0].have ? `Paper I is also tight: ${f0(clock[0].now)} of ${clock[0].have} minutes.` : `Paper I fits: ${f0(clock[0].now)} of ${clock[0].have} minutes. Use the spare time to recheck, not to rush.`);
for (const p of [1, 2]) {
  const t = lastM?.[p]; if (!t) continue;
  const ready = t.qs.filter((q) => q.o === "S" && q.ch && stateOn(q.ch, t.date || today, false) !== "none").length;
  B.push(`Last mock, Paper ${p === 1 ? "I" : "II"}: ${t.W} wrong cost ${f0(t.W * 2.66)} marks against right answers, ${t.S} blanks cost ${2 * t.S}${t.S ? `. ${ready} of the blanks were in chapters you had studied` : ""}.`);
  const sl = t.qs.filter((q) => q.t > 180); if (sl.length) B.push(`Paper ${p === 1 ? "I" : "II"}: ${sl.length} questions over 3 minutes took ${f0(sl.reduce((s, q) => s + q.t, 0) / 60)} minutes for ${f0(net(sl.filter((q) => q.o === "C").length, sl.filter((q) => q.o === "W").length))} marks.`);
}
const un = rows.reduce((s, r) => s + r.untried, 0), rd = rows.reduce((s, r) => s + r.redo, 0);
if (prog) B.push(`In the app: ${un} PYQs from 2022-25 never tried, ${rd} to redo. At 2 minutes each that is ${f0((un + rd) / 30)} hours.`);
L.push("## What stands out", "", ...B.map((b) => "- " + b), "");

const outDir = path.resolve(arg("out") ?? path.join(DIR, "out"));
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "result.md"), L.join("\n"), "utf8");
if (process.argv.includes("--debug")) console.log(JSON.stringify({ par, caAfter, speed, bias, spread, now }, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v)));
console.log(`Revision read from: ${prog ? prog.from : "mock results"}. Mocks: ${mocks.length}.`);
if (warn.length) console.log(`${warn.length} thing(s) to fix, listed at the top of the report.`);
console.log(`Report: ${path.relative(process.cwd(), path.join(outDir, "result.md")) || "result.md"}`);
