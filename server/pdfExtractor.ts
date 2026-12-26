import {
  MODULE_DEFINITIONS,
  type ExtractedPage,
  type ExtractedTopic,
  type PdfChunk,
} from '../src/shared/types.ts';

interface TextRun {
  str: string;
  x: number;
  y: number;
  height: number;
  hasEOL?: boolean;
}

/**
 * Reconstruct clean readable lines preserving paragraph breaks and approximate spacing
 * from pdfjs-dist TextContent items while keeping exact page boundaries.
 */
function reconstructPageText(items: unknown[]): { text: string; candidateHeading: string } {
  const runs: TextRun[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as {
      str?: string;
      transform?: number[];
      height?: number;
      hasEOL?: boolean;
    };
    const str = typeof obj.str === 'string' ? obj.str : '';
    if (!str && !obj.hasEOL) continue;
    const transform = Array.isArray(obj.transform) ? obj.transform : [1, 0, 0, 1, 0, 0];
    runs.push({
      str,
      x: Number(transform[4] ?? 0),
      y: Number(transform[5] ?? 0),
      height: Math.abs(Number(obj.height ?? transform[3] ?? 10)),
      hasEOL: Boolean(obj.hasEOL),
    });
  }

  if (runs.length === 0) {
    return { text: '', candidateHeading: '' };
  }

  // Group text runs into visual lines by Y coordinate (top to bottom)
  runs.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 3.5) return dy;
    return a.x - b.x;
  });

  interface Line {
    y: number;
    maxHeight: number;
    text: string;
  }

  const lines: Line[] = [];
  for (const run of runs) {
    const last = lines[lines.length - 1];
    if (!last || Math.abs(run.y - last.y) > 3.8) {
      lines.push({
        y: run.y,
        maxHeight: run.height,
        text: run.str,
      });
    } else {
      const needsSpace =
        last.text.length > 0 &&
        !last.text.endsWith(' ') &&
        run.str.length > 0 &&
        !run.str.startsWith(' ');
      last.text += (needsSpace ? ' ' : '') + run.str;
      if (run.height > last.maxHeight) last.maxHeight = run.height;
    }
  }

  const cleanedLines = lines
    .map((line) => ({
      ...line,
      text: line.text
        .replace(/[\uF0B7\uF0FC\uF0A7\uF076\u2022\u25CF\u25AA]/g, '• ')
        .replace(/^•\s+/, '- ')
        .replace(/\s+/g, ' ')
        .trim(),
    }))
    .filter((line) => line.text.length > 0);

  if (cleanedLines.length === 0) {
    return { text: '', candidateHeading: '' };
  }

  // Determine median body font height to detect headings
  const heights = cleanedLines.map((l) => l.maxHeight).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] || 10;

  let candidateHeading = '';
  for (const line of cleanedLines.slice(0, 6)) {
    const looksLikePageNum = /^(page\s*)?\d+\s*(\/\s*\d+)?$/i.test(line.text);
    if (looksLikePageNum) continue;
    if (
      line.text.length >= 4 &&
      line.text.length <= 120 &&
      (line.maxHeight >= medianHeight * 1.12 ||
        /^(module|chapter|section|\d+(\.\d+)*[.:]?)\s+/i.test(line.text))
    ) {
      candidateHeading = line.text;
      break;
    }
  }
  if (!candidateHeading) {
    const firstNonNumeric = cleanedLines.find(
      (l) => l.text.length >= 4 && !/^(page\s*)?\d+$/i.test(l.text)
    );
    candidateHeading = firstNonNumeric ? firstNonNumeric.text.slice(0, 90) : '';
  }

  // Re-insert paragraph breaks when vertical gap between lines is notable
  const outputLines: string[] = [];
  for (let i = 0; i < cleanedLines.length; i++) {
    const curr = cleanedLines[i];
    if (i > 0) {
      const prev = cleanedLines[i - 1];
      const gap = Math.abs(prev.y - curr.y);
      const lineStep = Math.max(prev.maxHeight, curr.maxHeight, 10);
      if (gap > lineStep * 1.65) {
        outputLines.push('');
      }
    }
    outputLines.push(curr.text);
  }

  return {
    text: outputLines.join('\n').trim(),
    candidateHeading,
  };
}

/**
 * Deterministically match a PDF page heading/text to one of the 14 modules.
 */
export function matchModuleByKeywords(
  text: string,
  heading: string,
  previousModule: number
): number {
  const headingLower = heading.toLowerCase();
  const sampleLower = text.slice(0, 1200).toLowerCase();

  // Explicit "Module X" numbering takes top priority
  const explicitMatch = headingLower.match(/\b(?:module|unit|chapter)\s*(\d{1,2})\b/);
  if (explicitMatch) {
    const num = Number.parseInt(explicitMatch[1], 10);
    if (num >= 1 && num <= 14) return num;
  }

  let bestModule = 0;
  let bestScore = 0;

  for (const mod of MODULE_DEFINITIONS) {
    let score = 0;
    const titleLower = mod.title.toLowerCase();
    if (headingLower.includes(titleLower)) {
      score += 20;
    }
    for (const kw of mod.keywords) {
      if (headingLower.includes(kw)) score += 6;
      if (sampleLower.includes(kw)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestModule = mod.number;
    }
  }

  if (bestScore >= 4) return bestModule;
  return previousModule || 1;
}

/**
 * Split page text into overlapping chunks preserving exact page number metadata.
 */
export function buildChunksFromPages(
  pages: ExtractedPage[],
  topics: ExtractedTopic[],
  chunkSize = 1100,
  chunkOverlap = 200
): PdfChunk[] {
  const chunks: PdfChunk[] = [];
  let chunkCounter = 1;

  for (const page of pages) {
    const clean = page.rawText.trim();
    if (!clean) continue;

    // Associate each chunk with the primary topic on that page
    const topicForPage =
      topics.find((t) => t.pageNumbers.includes(page.pageNumber)) ??
      topics.find((t) => t.moduleNumber === page.moduleNumber);
    const topicId = topicForPage?.id ?? `mod-${page.moduleNumber}-p-${page.pageNumber}`;

    if (clean.length <= chunkSize) {
      chunks.push({
        id: `chunk-${chunkCounter++}`,
        moduleNumber: page.moduleNumber,
        topicId,
        heading: page.heading || `Page ${page.pageNumber}`,
        pageNumber: page.pageNumber,
        content: clean,
      });
      continue;
    }

    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + chunkSize, clean.length);
      if (end < clean.length) {
        // Prefer breaking on paragraph or sentence boundary
        const slice = clean.slice(start, end);
        const lastParagraph = slice.lastIndexOf('\n\n');
        const lastSentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('.\n'));
        if (lastParagraph > chunkSize * 0.55) {
          end = start + lastParagraph;
        } else if (lastSentence > chunkSize * 0.55) {
          end = start + lastSentence + 1;
        }
      }

      const content = clean.slice(start, end).trim();
      if (content.length > 40) {
        chunks.push({
          id: `chunk-${chunkCounter++}`,
          moduleNumber: page.moduleNumber,
          topicId,
          heading: page.heading || `Page ${page.pageNumber}`,
          pageNumber: page.pageNumber,
          content,
        });
      }

      if (end >= clean.length) break;
      start = Math.max(end - chunkOverlap, start + 1);
    }
  }

  return chunks;
}

/**
 * Group consecutive pages within the same module into structured verbatim topics.
 */
export function buildTopicsFromPages(pages: ExtractedPage[]): ExtractedTopic[] {
  const topics: ExtractedTopic[] = [];
  let topicCounter = 1;

  for (const page of pages) {
    if (!page.rawText.trim()) continue;
    const last = topics[topics.length - 1];
    const cleanHeading = (page.heading || `Page ${page.pageNumber}`).trim();
    const isShortHeading = cleanHeading.length >= 4 && cleanHeading.length <= 100;
    const isSameHeading =
      last && last.title.toLowerCase() === cleanHeading.toLowerCase();

    if (
      last &&
      last.moduleNumber === page.moduleNumber &&
      (isSameHeading || (!isShortHeading && last.pageNumbers.length < 3))
    ) {
      last.content += `\n\n--- Page ${page.pageNumber} ---\n\n${page.rawText}`;
      last.endPage = page.pageNumber;
      last.pageNumbers.push(page.pageNumber);
    } else {
      topics.push({
        id: `topic-${topicCounter++}`,
        moduleNumber: page.moduleNumber,
        title: cleanHeading || `Page ${page.pageNumber}`,
        content: `--- Page ${page.pageNumber} ---\n\n${page.rawText}`,
        startPage: page.pageNumber,
        endPage: page.pageNumber,
        pageNumbers: [page.pageNumber],
      });
    }
  }

  return topics;
}

/**
 * Extract raw text page-by-page from an uploaded PDF buffer using pdfjs-dist legacy build.
 */
export async function extractPdfPages(buffer: Buffer): Promise<{
  pages: ExtractedPage[];
  pageCount: number;
}> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const pages: ExtractedPage[] = [];
  let currentModule = 1;

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const { text, candidateHeading } = reconstructPageText(textContent.items);
    const moduleNumber = matchModuleByKeywords(text, candidateHeading, currentModule);
    currentModule = moduleNumber;

    pages.push({
      pageNumber,
      rawText: text,
      heading: candidateHeading || `Page ${pageNumber}`,
      moduleNumber,
    });
    page.cleanup();
  }

  await loadingTask.destroy();
  return { pages, pageCount };
}
