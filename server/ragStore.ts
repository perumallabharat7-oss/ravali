import fs from 'fs';
import path from 'path';
import {
  MODULE_DEFINITIONS,
  type CachedPracticeData,
  type DocumentStatusResponse,
  type ExtractedPage,
  type ExtractedTopic,
  type ModuleSummary,
  type PdfChunk,
  type PdfDocumentMeta,
  type QuizAttempt,
  type RetrievedExcerpt,
  type SearchResult,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PDF_FILE_PATH = path.resolve(DATA_DIR, 'uploaded.pdf');
const INDEX_FILE_PATH = path.resolve(DATA_DIR, 'rag_index.json');
const PRACTICE_FILE_PATH = path.resolve(DATA_DIR, 'practice_cache.json');

function assertInsideDataDir(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid file path outside authorized data directory.');
  }
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export interface StoredRagIndex {
  document: PdfDocumentMeta;
  pages: ExtractedPage[];
  topics: ExtractedTopic[];
  chunks: PdfChunk[];
}

interface StoredPracticeFile {
  byModule: Record<string, CachedPracticeData>;
  quizAttempts: QuizAttempt[];
}

let indexCache: StoredRagIndex | null | undefined = undefined;
let indexCacheMtime = -1;
let practiceCache: StoredPracticeFile | undefined = undefined;
let practiceCacheMtime = -1;

export function getPdfFilePath(): string {
  assertInsideDataDir(PDF_FILE_PATH);
  return PDF_FILE_PATH;
}

export function savePdfBuffer(buffer: Buffer): void {
  ensureDataDir();
  assertInsideDataDir(PDF_FILE_PATH);
  fs.writeFileSync(PDF_FILE_PATH, buffer);
}

export function loadIndex(): StoredRagIndex | null {
  ensureDataDir();
  assertInsideDataDir(INDEX_FILE_PATH);
  if (!fs.existsSync(INDEX_FILE_PATH)) {
    indexCache = null;
    indexCacheMtime = -1;
    return null;
  }
  try {
    const stat = fs.statSync(INDEX_FILE_PATH);
    if (indexCache !== undefined && indexCacheMtime === stat.mtimeMs) {
      return indexCache;
    }
    const raw = fs.readFileSync(INDEX_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredRagIndex;
    indexCache = parsed;
    indexCacheMtime = stat.mtimeMs;
    return parsed;
  } catch {
    indexCache = null;
    indexCacheMtime = -1;
    return null;
  }
}

export function saveIndex(index: StoredRagIndex): void {
  ensureDataDir();
  assertInsideDataDir(INDEX_FILE_PATH);
  fs.writeFileSync(INDEX_FILE_PATH, JSON.stringify(index), 'utf8');
  indexCache = index;
  try {
    indexCacheMtime = fs.statSync(INDEX_FILE_PATH).mtimeMs;
  } catch {
    indexCacheMtime = -1;
  }
}

export function clearAllData(): void {
  ensureDataDir();
  for (const target of [PDF_FILE_PATH, INDEX_FILE_PATH, PRACTICE_FILE_PATH]) {
    assertInsideDataDir(target);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
  indexCache = null;
  indexCacheMtime = -1;
  practiceCache = { byModule: {}, quizAttempts: [] };
  practiceCacheMtime = -1;
}

function loadPractice(): StoredPracticeFile {
  ensureDataDir();
  assertInsideDataDir(PRACTICE_FILE_PATH);
  if (!fs.existsSync(PRACTICE_FILE_PATH)) {
    practiceCache = { byModule: {}, quizAttempts: [] };
    practiceCacheMtime = -1;
    return practiceCache;
  }
  try {
    const stat = fs.statSync(PRACTICE_FILE_PATH);
    if (practiceCache !== undefined && practiceCacheMtime === stat.mtimeMs) {
      return practiceCache;
    }
    const raw = fs.readFileSync(PRACTICE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredPracticeFile;
    practiceCache = {
      byModule: parsed.byModule ?? {},
      quizAttempts: Array.isArray(parsed.quizAttempts) ? parsed.quizAttempts : [],
    };
    practiceCacheMtime = stat.mtimeMs;
    return practiceCache;
  } catch {
    practiceCache = { byModule: {}, quizAttempts: [] };
    practiceCacheMtime = -1;
    return practiceCache;
  }
}

function savePractice(data: StoredPracticeFile): void {
  ensureDataDir();
  assertInsideDataDir(PRACTICE_FILE_PATH);
  fs.writeFileSync(PRACTICE_FILE_PATH, JSON.stringify(data), 'utf8');
  practiceCache = data;
  try {
    practiceCacheMtime = fs.statSync(PRACTICE_FILE_PATH).mtimeMs;
  } catch {
    practiceCacheMtime = -1;
  }
}

export function resetPracticeCache(): void {
  savePractice({ byModule: {}, quizAttempts: [] });
}

export function getCachedPractice(moduleNumber: number): CachedPracticeData {
  const store = loadPractice();
  return (
    store.byModule[String(moduleNumber)] ?? {
      quiz: null,
      flashcards: null,
      interview: null,
    }
  );
}

export function updateCachedPractice(
  moduleNumber: number,
  partial: Partial<CachedPracticeData>
): CachedPracticeData {
  const store = loadPractice();
  const key = String(moduleNumber);
  const existing = store.byModule[key] ?? {
    quiz: null,
    flashcards: null,
    interview: null,
  };
  const updated: CachedPracticeData = { ...existing, ...partial };
  store.byModule[key] = updated;
  savePractice(store);
  return updated;
}

export function saveQuizAttempt(attempt: QuizAttempt): void {
  const store = loadPractice();
  store.quizAttempts.unshift(attempt);
  store.quizAttempts = store.quizAttempts.slice(0, 50);
  savePractice(store);
}

export function getQuizAttempts(): QuizAttempt[] {
  return loadPractice().quizAttempts;
}

export function buildModuleSummaries(index: StoredRagIndex | null): ModuleSummary[] {
  return MODULE_DEFINITIONS.map((def) => {
    if (!index) {
      return {
        number: def.number,
        title: def.title,
        shortTitle: def.shortTitle,
        topicCount: 0,
        chunkCount: 0,
        pageNumbers: [],
        startPage: null,
        endPage: null,
      };
    }

    const modTopics = index.topics.filter((t) => t.moduleNumber === def.number);
    const modChunks = index.chunks.filter((c) => c.moduleNumber === def.number);
    const pagesSet = new Set<number>();
    for (const p of index.pages) {
      if (p.moduleNumber === def.number && p.rawText.trim().length > 0) {
        pagesSet.add(p.pageNumber);
      }
    }
    const pageNumbers = Array.from(pagesSet).sort((a, b) => a - b);

    return {
      number: def.number,
      title: def.title,
      shortTitle: def.shortTitle,
      topicCount: modTopics.length,
      chunkCount: modChunks.length,
      pageNumbers,
      startPage: pageNumbers.length > 0 ? pageNumbers[0] : null,
      endPage: pageNumbers.length > 0 ? pageNumbers[pageNumbers.length - 1] : null,
    };
  });
}

export function getDocumentStatus(): DocumentStatusResponse {
  const index = loadIndex();
  return {
    hasDocument: Boolean(index),
    document: index?.document ?? null,
    modules: buildModuleSummaries(index),
    totalTopics: index?.topics.length ?? 0,
    totalPages: index?.document.pageCount ?? 0,
    totalChunks: index?.chunks.length ?? 0,
    recentAttempts: getQuizAttempts().slice(0, 15),
  };
}

// --- Retrieval & Search ---

const STOP_WORDS = new Set([
  'the',
  'is',
  'at',
  'which',
  'on',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'in',
  'for',
  'with',
  'what',
  'are',
  'how',
  'why',
  'when',
  'where',
  'who',
  'explain',
  'tell',
  'me',
  'about',
  'describe',
  'define',
  'give',
  'please',
  'does',
  'do',
  'can',
  'from',
  'this',
  'that',
  'it',
  'be',
  'as',
  'by',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countWholeWordMatches(text: string, token: string): number {
  const regex = new RegExp(`\\b${escapeRegex(token)}\\b`, 'gi');
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

function isLowSignalFrontMatter(chunk: PdfChunk): boolean {
  const headingLower = chunk.heading.toLowerCase();
  const contentLower = chunk.content.toLowerCase();
  return (
    headingLower.includes('table of contents') ||
    headingLower.includes('complete study guide') ||
    contentLower.includes('document specifications')
  );
}

function computeLexicalScore(queryTokens: string[], queryLower: string, chunk: PdfChunk): number {
  if (queryTokens.length === 0) return 0;
  const headingLower = chunk.heading.toLowerCase();
  const contentLower = chunk.content.toLowerCase();

  let matchedTokens = 0;
  let headingBonus = 0;
  let tfScore = 0;

  for (const tok of queryTokens) {
    const bodyHits = countWholeWordMatches(contentLower, tok);
    const headHits = countWholeWordMatches(headingLower, tok);

    if (bodyHits > 0 || headHits > 0) {
      matchedTokens += 1;
    }
    if (headHits > 0) {
      headingBonus += 0.3;
    }
    // Saturated term frequency (rewards chunks that actually explain the term)
    if (bodyHits > 0) {
      tfScore += bodyHits / (bodyHits + 1.5);
    }
  }

  let phraseBonus = 0;
  const cleanPhrase = queryLower.replace(/^(what is|what are|explain|define|describe|tell me about)\s+(an?|the)?\s*/i, '').replace(/[?.!]+$/, '').trim();
  if (cleanPhrase.length >= 3) {
    const phraseRegex = new RegExp(`\\b${escapeRegex(cleanPhrase)}\\b`, 'i');
    if (phraseRegex.test(headingLower)) {
      phraseBonus = 0.35;
    } else if (phraseRegex.test(contentLower)) {
      phraseBonus = 0.25;
    }
  }

  const coverage = matchedTokens / queryTokens.length;
  const avgTf = tfScore / queryTokens.length;
  return Math.min(1, coverage * 0.55 + avgTf * 0.25 + headingBonus * 0.25 + phraseBonus);
}

/**
 * Retrieve top relevant chunks from the stored PDF using hybrid vector cosine similarity
 * + whole-word lexical scoring. Supports optional module scoping and rejects unrelated queries.
 */
export function retrieveRelevantChunks(
  question: string,
  queryEmbedding: number[] | null,
  topK = 6,
  moduleNumber?: number
): RetrievedExcerpt[] {
  const index = loadIndex();
  if (!index || index.chunks.length === 0) return [];

  const queryTokens = tokenize(question);
  const queryLower = question.trim().toLowerCase();
  const asksForToc = /\b(table of contents|toc|syllabus|list of modules|all modules|how many modules)\b/i.test(
    queryLower
  );

  const candidateChunks =
    typeof moduleNumber === 'number' && moduleNumber >= 1 && moduleNumber <= 14
      ? index.chunks.filter((c) => c.moduleNumber === moduleNumber)
      : index.chunks;

  if (candidateChunks.length === 0) return [];

  const scored: RetrievedExcerpt[] = candidateChunks.map((chunk) => {
    const semanticScore =
      queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
        : 0;
    const lexicalScore = computeLexicalScore(queryTokens, queryLower, chunk);

    const hasEmbedding = Boolean(
      queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length
    );

    let score = hasEmbedding ? semanticScore * 0.65 + lexicalScore * 0.35 : lexicalScore;

    // De-prioritize cover / TOC front matter unless user explicitly asks for contents/modules
    if (!asksForToc && isLowSignalFrontMatter(chunk)) {
      score *= 0.72;
    }

    return {
      chunkId: chunk.id,
      pageNumber: chunk.pageNumber,
      moduleNumber: chunk.moduleNumber,
      heading: chunk.heading,
      content: chunk.content,
      score,
      semanticScore,
      lexicalScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Strict threshold so out-of-PDF and unrelated chunks (e.g. lexicalScore 0)
  // are filtered out cleanly before calling Gemini!
  const filtered = scored.filter((item) => {
    const hasEmb = Boolean(queryEmbedding && item.semanticScore > 0);
    if (hasEmb) {
      return (
        (item.score >= 0.48 && item.lexicalScore > 0) ||
        item.semanticScore >= 0.72 ||
        (item.lexicalScore >= 0.55 && item.semanticScore >= 0.38)
      );
    }
    return item.lexicalScore >= 0.4;
  });

  return filtered.slice(0, topK);
}

export function searchPdfNotes(rawQuery: string, limit = 30): SearchResult[] {
  const index = loadIndex();
  const query = rawQuery.trim().toLowerCase();
  if (!index || !query) return [];

  const terms = tokenize(rawQuery);
  const results: Array<{ result: SearchResult; rank: number }> = [];

  for (const chunk of index.chunks) {
    const headingLower = chunk.heading.toLowerCase();
    const contentLower = chunk.content.toLowerCase();
    let rank = 0;

    if (headingLower.includes(query)) rank += 10;
    if (contentLower.includes(query)) rank += 6;
    for (const term of terms) {
      if (headingLower.includes(term)) rank += 3;
      if (contentLower.includes(term)) rank += 1;
    }

    if (rank === 0) continue;

    // Extract centered snippet around first match
    const matchPos = Math.max(
      contentLower.indexOf(query),
      ...terms.map((t) => contentLower.indexOf(t))
    );
    const start = matchPos > 60 ? matchPos - 60 : 0;
    const end = Math.min(chunk.content.length, start + 220);
    const snippet =
      (start > 0 ? '…' : '') +
      chunk.content.slice(start, end).replace(/\s+/g, ' ').trim() +
      (end < chunk.content.length ? '…' : '');

    const mod = MODULE_DEFINITIONS.find((m) => m.number === chunk.moduleNumber);
    results.push({
      rank,
      result: {
        topicId: chunk.topicId,
        moduleNumber: chunk.moduleNumber,
        moduleTitle: mod?.title ?? `Module ${chunk.moduleNumber}`,
        heading: chunk.heading,
        pageNumber: chunk.pageNumber,
        snippet,
      },
    });
  }

  results.sort((a, b) => b.rank - a.rank);

  // Deduplicate by topicId + pageNumber
  const seen = new Set<string>();
  const finalResults: SearchResult[] = [];
  for (const item of results) {
    const key = `${item.result.topicId}:${item.result.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    finalResults.push(item.result);
    if (finalResults.length >= limit) break;
  }

  return finalResults;
}
