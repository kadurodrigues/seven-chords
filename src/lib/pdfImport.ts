// Reads a PDF file in the browser with PDF.js. Loaded only when a PDF is imported,
// so the reader (and its worker) never weigh on the rest of the app.

import type { PDFPageProxy } from "pdfjs-dist";

import type { ImportedSong, PdfPage, PdfShape } from "./pdfLayout";

type Pdfjs = typeof import("pdfjs-dist");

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
                size: Math.hypot(item.transform[2], item.transform[3]),
                monospace: styles[item.fontName]?.fontFamily === "monospace",
              },
            ]
          : [],
      ),
      shapes: await filledShapes(pdfjs, page).catch(() => []),
    });
  }
  return songFromPdf(pages);
}

type Matrix = [number, number, number, number, number, number];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/**
 * The bounds of every filled shape on the page, in page points. Some chart apps
 * draw a chord's sharp as a shape instead of a character; the layout keeps the
 * small ones that sit in a line of chords.
 */
async function filledShapes(pdfjs: Pdfjs, page: PDFPageProxy): Promise<PdfShape[]> {
  const { OPS } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList();
  const shapes: PdfShape[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let bounds: ArrayLike<number> | undefined;
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    const args = argsArray[i];
    if (op === OPS.save) stack.push(ctm);
    else if (op === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (op === OPS.transform) ctm = multiply(ctm, args as Matrix);
    else if (op === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args?.[0])) ctm = multiply(ctm, args[0] as Matrix);
    } else if (op === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (op === OPS.constructPath) bounds = args?.[2];
    else if (
      bounds &&
      bounds.length >= 4 &&
      (op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke)
    ) {
      const corners = [
        [bounds[0], bounds[1]],
        [bounds[2], bounds[3]],
      ].map(([x, y]) => [ctm[0] * x! + ctm[2] * y! + ctm[4], ctm[1] * x! + ctm[3] * y! + ctm[5]]);
      const xs = corners.map((c) => c[0]!);
      const ys = corners.map((c) => c[1]!);
      shapes.push({
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      });
      bounds = undefined;
    }
  }
  return shapes;
}
