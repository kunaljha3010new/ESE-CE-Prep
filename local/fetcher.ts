// Source fetcher (local build): downloads a web page or PDF from your PC
// (which has normal internet access) and extracts PDF text with pdf.js.
// Used to collect Paper I PYQs; files are kept in local-data/sources.

import fs from "node:fs";
import path from "node:path";

export function createFetcher(opts: { dataDir: string; projectRoot: string }) {
  const dir = path.join(opts.dataDir, "sources");
  fs.mkdirSync(dir, { recursive: true });

  async function pdfText(buf: Uint8Array): Promise<string[]> {
    const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: buf, useSystemFonts: true, isEvalSupported: false }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let last = -1;
      let line = "";
      const lines: string[] = [];
      for (const it of tc.items as any[]) {
        const y = Math.round(it.transform?.[5] ?? 0);
        if (last !== -1 && Math.abs(y - last) > 2) {
          lines.push(line);
          line = "";
        }
        line += (line && !line.endsWith(" ") ? " " : "") + (it.str ?? "");
        last = y;
      }
      if (line) lines.push(line);
      pages.push(lines.join("\n"));
    }
    return pages;
  }

  async function fetchUrl(url: string, save?: string) {
    if (!/^https?:\/\//i.test(url)) throw new Error("Only http(s) URLs");
    const res = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
        accept: "*/*",
      },
      redirect: "follow",
    });
    const type = res.headers.get("content-type") || "";
    const buf = new Uint8Array(await res.arrayBuffer());
    const isPdf = type.includes("pdf") || (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46);
    let saved: string | null = null;
    if (save) {
      const name = save.replace(/[^A-Za-z0-9._-]/g, "_");
      saved = path.join(dir, name);
      fs.writeFileSync(saved, buf);
    }
    if (isPdf) {
      let pages: string[] = [];
      let error = "";
      try {
        pages = await pdfText(buf);
      } catch (e) {
        error = (e as Error).message;
      }
      return { status: res.status, url: res.url, type, bytes: buf.length, pdf: true, pages, error, saved };
    }
    return { status: res.status, url: res.url, type, bytes: buf.length, pdf: false, text: new TextDecoder().decode(buf), saved };
  }

  function listSaved() {
    return fs.readdirSync(dir).map((f) => ({ name: f, bytes: fs.statSync(path.join(dir, f)).size }));
  }

  async function readSavedPdf(name: string) {
    const buf = new Uint8Array(fs.readFileSync(path.join(dir, path.basename(name))));
    return { pages: await pdfText(buf) };
  }

  return { fetchUrl, listSaved, readSavedPdf, dir };
}
