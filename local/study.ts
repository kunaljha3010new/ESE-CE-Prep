// Study your own Anki decks inside the app (local build).
//
// Cards come straight from Anki (via AnkiConnect) and every grade is
// sent back with answerCards, so Anki's own scheduler stays the single
// source of truth: you can review the same decks in Anki or here,
// whichever is handy.
//
// Modes:
//   mixed   - technical and non-technical decks interleaved 3 : 2
//   tech    - only decks of technical (Paper II) chapters
//   nontech - only decks of non-technical (Paper I) chapters
//   today   - only decks of the chapters on today's plan
// Due cards come first, then up to `newLimit` new cards.

import type { Planner, Track } from "./planner";

type Anki = <T = any>(action: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;

export type StudyMode = "mixed" | "tech" | "nontech" | "today" | `ch:${string}`;

interface StudyCardOut {
  cardId: number;
  deck: string;
  chapterId: string;
  chapter: string;
  track: Track;
  isNew: boolean;
  question: string;
  answer: string;
}

function clean(html: string): string {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\[sound:[^\]]*\]/g, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/(<img[^>]*\ssrc\s*=\s*)(["'])(?!https?:|data:|\/)([^"']+)\2/gi, (_m, pre, q, src) => `${pre}${q}/api/anki/media/${encodeURIComponent(src)}${q}`);
}

function answerOnly(answer: string): string {
  const parts = answer.split(/<hr[^>]*id\s*=\s*["']?answer["']?[^>]*>/i);
  return parts.length > 1 ? parts.slice(1).join("") : answer;
}

export function createStudy(opts: { anki: Anki; planner: Planner }) {
  async function fetchCards(
    decks: { deck: string; chapterId: string; track: Track }[],
    newLimit: number,
    dueLimit: number,
  ) {
    if (!decks.length) return { cards: [] as StudyCardOut[], due: 0, fresh: 0 };
    const deckInfo = new Map(decks.map((d) => [d.deck, d]));
    const q = (extra: string) =>
      `(${decks.map((d) => `deck:"${d.deck.replace(/"/g, '\\"')}"`).join(" OR ")}) ${extra} -is:suspended -is:buried`;
    const due: number[] = await opts.anki("findCards", { query: q("is:due") }, 20000);
    const fresh: number[] = await opts.anki("findCards", { query: q("is:new") }, 20000);
    const pick = [...due.slice(0, dueLimit), ...fresh.slice(0, newLimit)];
    const info: any[] = pick.length ? await opts.anki("cardsInfo", { cards: pick }, 30000) : [];
    const dueSet = new Set(due);
    const cards: StudyCardOut[] = info.map((c) => {
      let di = deckInfo.get(c.deckName);
      if (!di) for (const [name, v] of deckInfo) if (String(c.deckName).startsWith(name + "::")) di = v;
      return {
        cardId: c.cardId as number,
        deck: c.deckName as string,
        chapterId: di?.chapterId ?? "",
        chapter: di ? opts.planner.chapterName(di.chapterId) : "",
        track: (di?.track ?? "tech") as Track,
        isNew: !dueSet.has(c.cardId),
        question: clean(c.question),
        answer: clean(answerOnly(c.answer)),
      };
    });
    // Anki's order: due cards by due date, new cards in deck order.
    const dueRank = new Map(info.map((c) => [c.cardId as number, Number(c.due) || 0]));
    cards.sort((x, y) => Number(x.isNew) - Number(y.isNew) || (x.isNew ? 0 : (dueRank.get(x.cardId) ?? 0) - (dueRank.get(y.cardId) ?? 0)));
    return { cards, due: due.length, fresh: fresh.length };
  }

  async function queue(mode: StudyMode, today: string, newLimit = 20, dueLimit = 300) {
    await opts.planner.refreshDecks();
    if (mode === "mixed") {
      // Each track fetched on its own, then interleaved 3 technical : 2 non-tech.
      const tDecks = opts.planner.studyDecks("tech", today);
      const nDecks = opts.planner.studyDecks("nontech", today);
      const t = await fetchCards(tDecks, Math.round(newLimit * 0.6), Math.round(dueLimit * 0.6));
      const n = await fetchCards(nDecks, newLimit - Math.round(newLimit * 0.6), dueLimit - Math.round(dueLimit * 0.6));
      const ordered: StudyCardOut[] = [];
      let i = 0;
      let j = 0;
      while (i < t.cards.length || j < n.cards.length) {
        for (let k = 0; k < 3 && i < t.cards.length; k++) ordered.push(t.cards[i++]!);
        for (let k = 0; k < 2 && j < n.cards.length; k++) ordered.push(n.cards[j++]!);
      }
      return {
        mode,
        cards: ordered,
        decks: [...tDecks, ...nDecks].map((d) => d.deck),
        counts: { due: t.due + n.due, fresh: t.fresh + n.fresh },
      };
    }
    const decks = opts.planner.studyDecks(mode, today);
    const r = await fetchCards(decks, newLimit, dueLimit);
    return { mode, cards: r.cards, decks: decks.map((d) => d.deck), counts: { due: r.due, fresh: r.fresh } };
  }

  async function answer(cardId: number, ease: number) {
    if (![1, 2, 3, 4].includes(ease)) throw new Error("ease must be 1-4");
    const ok: boolean[] = await opts.anki("answerCards", { answers: [{ cardId, ease }] });
    return { ok: !!ok?.[0] };
  }

  async function media(name: string): Promise<Buffer | null> {
    const b64 = await opts.anki<string | false>("retrieveMediaFile", { filename: name }, 15000);
    return b64 ? Buffer.from(b64, "base64") : null;
  }

  return { queue, answer, media };
}
