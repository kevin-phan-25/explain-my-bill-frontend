import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";

const assetRoot = import.meta.env.BASE_URL + "vendor/";

export async function readPdf(file, signal) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error("Choose a PDF file.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a PDF under 10 MB.");
  GlobalWorkerOptions.workerSrc = workerUrl;
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = getDocument({
    data,
    cMapUrl: assetRoot + "cmaps/",
    cMapPacked: true,
    iccUrl: assetRoot + "iccs/",
    standardFontDataUrl: assetRoot + "standard_fonts/",
    wasmUrl: assetRoot + "wasm/",
    enableXfa: false,
    isEvalSupported: false,
  });
  let cleanup;
  const destroy = () => (cleanup ??= task.destroy().catch(() => {}));
  const abort = () => { void destroy(); };
  signal.addEventListener("abort", abort, { once: true });
  task.onPassword = abort;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 25) throw new Error("Choose a PDF with 25 pages or fewer.");
    const pages = [];
    let totalLines = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(number);
      const stream = page.streamTextContent();
      const reader = stream.getReader();
      const rows = new Map();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const item of value.items) {
            if (!item.str?.trim()) continue;
            if (++totalLines > 15000) throw new Error("This PDF contains too much text. Try a shorter statement.");
            const y = Math.round(item.transform[5]);
            const row = rows.get(y) || [];
            row.push(item);
            rows.set(y, row);
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      const lines = [...rows.entries()].sort(([a], [b]) => b - a).map(([, items]) =>
        items.sort((a, b) => a.transform[4] - b.transform[4]).map((item, index) => {
          if (index === 0) return item.str.trim();
          const previous = items[index - 1];
          const gap = item.transform[4] - previous.transform[4] - previous.width;
          const wideGap = gap > Math.max(14, previous.height * 1.5);
          const wordBreak = /\s$/.test(previous.str) || /^\s/.test(item.str) || gap > 1;
          const spacing = wideGap ? "\t" : wordBreak ? " " : "";
          return spacing + item.str.trim();
        }).join(""));
      pages.push({ number, lines });
      page.cleanup();
    }
    return pages;
  } finally {
    signal.removeEventListener("abort", abort);
    await destroy();
  }
}
