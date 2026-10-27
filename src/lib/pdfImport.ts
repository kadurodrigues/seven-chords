// Reads a PDF file in the browser with PDF.js. Loaded only when a PDF is imported,
// so the reader (and its worker) never weigh on the rest of the app.

import type { ImportedSong, PdfPage } from "./pdfLayout";

export async function importChordPdf(file: File): Promise<ImportedSong> {
  const [pdfjs, { default: workerUrl }, { songFromPdf }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    import("./pdfLayout"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { items, styles } = await page.getTextContent();
    pages.push({
      width: page.view[2],
      items: items.flatMap((item) =>
        "str" in item
          ? [
              {
                str: item.str,
                x: item.transform[4],
                y: item.transform[5],
                width: item.width,
                monospace: styles[item.fontName]?.fontFamily === "monospace",
              },
            ]
          : [],
      ),
    });
  }
  return songFromPdf(pages);
}
