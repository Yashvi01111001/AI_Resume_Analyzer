// Extract plain text (one line per visual line) from a resume PDF, so
// the evidence checker can quote exact resume lines on the results
// screen. Uses the same pdfjs-dist already used for PDF -> image.

let pdfjsLib: any = null;
let loadPromise: Promise<any> | null = null;

async function loadPdfJs(): Promise<any> {
    if (pdfjsLib) return pdfjsLib;
    if (loadPromise) return loadPromise;

    // @ts-expect-error - pdfjs-dist/build/pdf.mjs is not a module
    loadPromise = import("pdfjs-dist/build/pdf.mjs").then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        pdfjsLib = lib;
        return lib;
    });

    return loadPromise;
}

/**
 * Returns the resume text with line breaks preserved, or "" if the
 * PDF has no extractable text (e.g. a scanned image). Never throws:
 * evidence is an addition to the AI feedback, not a blocker for it.
 */
export async function extractPdfText(file: Blob): Promise<string> {
    try {
        const lib = await loadPdfJs();
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await lib.getDocument({ data: arrayBuffer }).promise;

        const lines: string[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            const page = await pdf.getPage(pageNumber);
            const content = await page.getTextContent();

            let line = "";
            for (const item of content.items) {
                if (!("str" in item)) continue;
                line += item.str;
                if (item.hasEOL) {
                    lines.push(line.trim());
                    line = "";
                } else {
                    line += " ";
                }
            }
            if (line.trim()) lines.push(line.trim());
        }

        return lines.filter(Boolean).join("\n");
    } catch {
        return "";
    }
}
