import { GoogleGenAI } from '@google/genai';
import {
  InterviewLevel,
  InterviewQuestion,
  MODULE_DEFINITIONS,
  NOT_FOUND_MESSAGE,
  RetrievedExcerpt,
  STRICT_SYSTEM_PROMPT,
  type Flashcard,
  type QuizQuestion,
} from '../src/shared/types.ts';

// Ordered from fastest/most reliable to fallback so transient 503 spikes never stall the app
const TEXT_MODEL_FALLBACKS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-helium'] as const;

let cachedClient: GoogleGenAI | null = null;

function getAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please verify the key in Settings > Secrets.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedClient;
}

function getFriendlyGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return new Error(
      'Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Gemini API rate limit or quota reached. Please wait briefly and try again.'
    );
  }
  if (raw.includes('503') || raw.toLowerCase().includes('high demand') || raw.includes('UNAVAILABLE')) {
    return new Error(
      'The AI service is temporarily busy. Please wait a moment and try again.'
    );
  }
  if (raw.toLowerCase().includes('timeout') || raw.toLowerCase().includes('aborted')) {
    return new Error(
      'The AI service took too long to respond. Please try again.'
    );
  }
  return new Error(`Gemini API error: ${raw}`);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function isRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('429')
  );
}

function safeParseJson<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(withoutFences || '{}') as T;
}

interface NonStreamingInteractionParams {
  system_instruction?: string;
  input: string;
  generation_config?: {
    thinking_level?: 'minimal' | 'low' | 'medium' | 'high';
  };
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}

interface NonStreamingInteractionResult {
  output_text?: string;
}

async function createInteractionWithFallback(
  params: NonStreamingInteractionParams,
  timeoutMs = 22000
): Promise<NonStreamingInteractionResult> {
  const ai = getAi();
  let lastErr: unknown;

  for (const model of TEXT_MODEL_FALLBACKS) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          ...params,
          model,
          stream: false,
          store: false,
        } as Parameters<GoogleGenAI['interactions']['create']>[0]),
        timeoutMs,
        `Model ${model}`
      );
      return interaction as NonStreamingInteractionResult;
    } catch (err) {
      lastErr = err;
      // Fail immediately on auth / bad request errors; only fall back on temporary unavailability/timeouts
      if (!isRetryableError(err)) {
        throw getFriendlyGeminiError(err);
      }
    }
  }

  throw getFriendlyGeminiError(lastErr);
}

/**
 * Generate one vector embedding per text item using gemini-embedding-2 with controlled concurrency.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getAi();
  const CONCURRENCY = 5;
  const allEmbeddings: number[][] = new Array(texts.length);

  for (let i = 0; i < texts.length; i += CONCURRENCY) {
    const slice = texts.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async (rawText, offset) => {
        const text = rawText.slice(0, 6000);
        let lastErr: unknown;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await withTimeout(
              ai.models.embedContent({
                model: 'gemini-embedding-2',
                contents: text,
              }),
              15000,
              'Embedding request'
            );
            const vector = response.embeddings?.[0]?.values;
            if (!vector || vector.length === 0) {
              throw new Error('Empty embedding vector returned by gemini-embedding-2.');
            }
            allEmbeddings[i + offset] = vector;
            return;
          } catch (err) {
            lastErr = err;
            if (!isRetryableError(err) || attempt === 1) {
              throw getFriendlyGeminiError(err);
            }
            await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
          }
        }
        throw getFriendlyGeminiError(lastErr);
      })
    );
  }

  return allEmbeddings;
}

export async function embedQuery(query: string): Promise<number[]> {
  const vectors = await embedTexts([query]);
  return vectors[0];
}

/**
 * Generate a strictly PDF-grounded answer from retrieved excerpts of the currently uploaded PDF.
 */
export async function generateStrictAnswer(
  question: string,
  excerpts: RetrievedExcerpt[],
  activeFileName = 'LLM_RAG_Complete_Student_Notes_Updated.pdf'
): Promise<{ answer: string; foundInPdf: boolean; sourcePages: number[] }> {
  if (excerpts.length === 0) {
    return { answer: NOT_FOUND_MESSAGE, foundInPdf: false, sourcePages: [] };
  }

  const allowedPages = new Set(excerpts.map((e) => e.pageNumber));
  const formattedContext = excerpts
    .map(
      (excerpt, idx) =>
        `--- EXCERPT ${idx + 1} [Page ${excerpt.pageNumber}] (${excerpt.heading}) ---\n${excerpt.content}`
    )
    .join('\n\n');

  const dynamicSystemPrompt = STRICT_SYSTEM_PROMPT.replace(
    'LLM_RAG_Complete_Student_Notes_Updated.pdf',
    activeFileName
  );

  const userPrompt = `Retrieved PDF context from ${activeFileName}:

${formattedContext}

Student question: ${question}

Instructions:
- Understand the student's question carefully first.
- If the question is too unclear or ambiguous to answer from the PDF, politely ask the student to clarify.
- Otherwise, answer ONLY using facts explicitly stated in the excerpts above from ${activeFileName}.
- Never use outside knowledge, internet facts, assumptions, or invented examples.
- Use simple, clear, respectful prose (and bullet points/headings only when supported by the PDF).
- Allowed page numbers (cite ONLY from this set as [Page X]): ${Array.from(allowedPages)
    .sort((a, b) => a - b)
    .join(', ')}.
- Format every valid PDF answer strictly as:
- **Question:** ${question}
- **Relevant Answer:** <clear answer strictly from the PDF excerpts>
- **PDF Page Number:** <e.g., [Page X] or [Page X], [Page Y]>
- If the excerpts above do not contain enough information to answer the question accurately, respond with this exact text and nothing else:
${NOT_FOUND_MESSAGE}`;

  const interaction = await createInteractionWithFallback({
    system_instruction: dynamicSystemPrompt,
    input: userPrompt,
    generation_config: { thinking_level: 'low' },
  });

  const rawAnswer = (interaction.output_text ?? '').trim();
  if (!rawAnswer) {
    throw new Error('The AI assistant returned an empty response. Please try again.');
  }

  const normalized = rawAnswer.toLowerCase();
  const isNotFound =
    normalized.includes('not available in your uploaded pdf') ||
    normalized.includes('not available in the uploaded pdf') ||
    normalized.includes('not available in the uploaded llm & rag student notes pdf') ||
    normalized.includes('information is unavailable in the provided pdf') ||
    normalized.includes('not available in the provided pdf');

  if (isNotFound) {
    return {
      answer: NOT_FOUND_MESSAGE,
      foundInPdf: false,
      sourcePages: [],
    };
  }

  const isClarification =
    normalized.includes('please clarify') && !normalized.includes('**relevant answer:**');
  if (isClarification) {
    return {
      answer: rawAnswer,
      foundInPdf: false,
      sourcePages: [],
    };
  }

  // Strictly extract ONLY page numbers that actually exist in the retrieved excerpts
  const citedPages = new Set<number>();
  const pageMatches = rawAnswer.matchAll(/\[?Pages?\s+(\d+)(?:\s*[-–]\s*(\d+))?\]?/gi);
  for (const match of pageMatches) {
    const start = Number.parseInt(match[1], 10);
    if (allowedPages.has(start)) citedPages.add(start);
    if (match[2]) {
      const end = Number.parseInt(match[2], 10);
      for (let p = start; p <= end && p - start <= 10; p++) {
        if (allowedPages.has(p)) citedPages.add(p);
      }
    }
  }

  const verifiedPages =
    citedPages.size > 0
      ? Array.from(citedPages).sort((a, b) => a - b)
      : Array.from(allowedPages).sort((a, b) => a - b);

  return {
    answer: rawAnswer,
    foundInPdf: true,
    sourcePages: verifiedPages,
  };
}

/**
 * Optionally refine page-to-module mapping using fast Gemini call with strict 10s timeout.
 */
export async function refineModuleMapping(
  pages: Array<{ pageNumber: number; heading: string; preview: string; fallbackModule: number }>
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  if (pages.length === 0) return result;

  try {
    const moduleList = MODULE_DEFINITIONS.map((m) => `${m.number}. ${m.title}`).join('\n');
    const pageSummary = pages
      .map(
        (p) =>
          `Page ${p.pageNumber} | Heading: "${p.heading.slice(0, 120)}" | Text start: "${p.preview
            .replace(/\s+/g, ' ')
            .slice(0, 180)}"`
      )
      .join('\n');

    const interaction = await createInteractionWithFallback(
      {
        system_instruction:
          'You classify each PDF page into the single best matching module number (1 to 14) from the fixed list below. Output JSON only. Preserve sequential flow for continuation pages.',
        input: `Modules:\n${moduleList}\n\nPDF Pages:\n${pageSummary}\n\nAssign every pageNumber to its moduleNumber (1-14).`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              mappings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    pageNumber: { type: 'integer' },
                    moduleNumber: { type: 'integer' },
                  },
                  required: ['pageNumber', 'moduleNumber'],
                },
              },
            },
            required: ['mappings'],
          },
        },
      },
      12000
    );

    const parsed = safeParseJson<{
      mappings?: Array<{ pageNumber: number; moduleNumber: number }>;
    }>(interaction.output_text);

    for (const item of parsed.mappings ?? []) {
      if (
        Number.isInteger(item.pageNumber) &&
        Number.isInteger(item.moduleNumber) &&
        item.moduleNumber >= 1 &&
        item.moduleNumber <= 14
      ) {
        result.set(item.pageNumber, item.moduleNumber);
      }
    }
  } catch {
    // Graceful fallback: caller retains deterministic keyword/heading mapping
  }

  return result;
}

function buildModuleContext(
  excerpts: Array<{ pageNumber: number; heading: string; content: string }>,
  maxChars = 24000
): { context: string; allowedPages: Set<number> } {
  const allowedPages = new Set<number>();
  const parts: string[] = [];
  let total = 0;

  for (const item of excerpts) {
    const entry = `[Page ${item.pageNumber}] ${item.heading}\n${item.content}`;
    if (total + entry.length > maxChars && parts.length > 0) break;
    parts.push(entry);
    allowedPages.add(item.pageNumber);
    total += entry.length;
  }

  return { context: parts.join('\n\n---\n\n'), allowedPages };
}

export async function generateModuleQuiz(
  moduleNumber: number,
  moduleTitle: string,
  excerpts: Array<{ pageNumber: number; heading: string; content: string }>,
  requestedCount = 5
): Promise<QuizQuestion[]> {
  const { context, allowedPages } = buildModuleContext(excerpts);
  if (allowedPages.size === 0) return [];
  const validPagesList = Array.from(allowedPages).sort((a, b) => a - b);
  const count = Math.min(Math.max(requestedCount, 3), 10);

  const interaction = await createInteractionWithFallback({
    system_instruction: `You create strictly PDF-grounded multiple-choice quizzes. Use ONLY facts explicitly written in the provided PDF text. Never introduce external concepts, facts, or terminology not present in the excerpts. Every question MUST cite an exact sourcePage from this allowed set: ${validPagesList.join(', ')}. If the excerpts only support fewer than ${count} questions, return fewer questions rather than inventing facts.`,
    input: `PDF Content (Module ${moduleNumber} – ${moduleTitle}):\n\n${context}\n\nGenerate up to ${count} distinct 4-option MCQs strictly grounded in the text above. Provide a concise PDF-grounded explanation and exact sourcePage for each question.`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
                sourcePage: { type: 'integer' },
              },
              required: ['question', 'options', 'correctIndex', 'explanation', 'sourcePage'],
            },
          },
        },
        required: ['questions'],
      },
    },
  });

  const parsed = safeParseJson<{
    questions?: Array<{
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      sourcePage: number;
    }>;
  }>(interaction.output_text);

  const questions: QuizQuestion[] = [];
  for (const [idx, q] of (parsed.questions ?? []).entries()) {
    if (!q.question || !Array.isArray(q.options) || q.options.length !== 4) continue;
    if (!allowedPages.has(q.sourcePage)) continue; // strictly block fabricated page citations
    const correctIndex =
      Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 3
        ? q.correctIndex
        : 0;
    questions.push({
      id: `m${moduleNumber}-q${idx + 1}-${Date.now()}`,
      question: q.question.trim(),
      options: [q.options[0], q.options[1], q.options[2], q.options[3]],
      correctIndex,
      explanation: (q.explanation ?? '').trim(),
      sourcePage: q.sourcePage,
    });
  }

  return questions;
}

export async function generateModuleFlashcards(
  moduleNumber: number,
  moduleTitle: string,
  excerpts: Array<{ pageNumber: number; heading: string; content: string }>,
  requestedCount = 8
): Promise<Flashcard[]> {
  const { context, allowedPages } = buildModuleContext(excerpts);
  if (allowedPages.size === 0) return [];
  const validPagesList = Array.from(allowedPages).sort((a, b) => a - b);
  const count = Math.min(Math.max(requestedCount, 4), 12);

  const interaction = await createInteractionWithFallback({
    system_instruction: `You create concise study flashcards strictly from the provided PDF excerpts. Never add outside knowledge. Every flashcard MUST reference an exact sourcePage from: ${validPagesList.join(', ')}.`,
    input: `PDF Content (Module ${moduleNumber} – ${moduleTitle}):\n\n${context}\n\nGenerate up to ${count} flashcards covering key terms, definitions, formulas, and comparisons directly present in the PDF text.`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          cards: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                front: { type: 'string' },
                back: { type: 'string' },
                sourcePage: { type: 'integer' },
              },
              required: ['front', 'back', 'sourcePage'],
            },
          },
        },
        required: ['cards'],
      },
    },
  });

  const parsed = safeParseJson<{
    cards?: Array<{ front: string; back: string; sourcePage: number }>;
  }>(interaction.output_text);

  return (parsed.cards ?? [])
    .filter((c) => c.front?.trim() && c.back?.trim() && allowedPages.has(c.sourcePage))
    .map((c, idx) => ({
      id: `m${moduleNumber}-fc${idx + 1}`,
      front: c.front.trim(),
      back: c.back.trim(),
      sourcePage: c.sourcePage,
    }));
}

const VALID_LEVELS: InterviewLevel[] = [
  'Basic',
  'Intermediate',
  'Advanced',
  'Technical',
  'Practical',
];

export async function generateModuleInterview(
  moduleNumber: number,
  moduleTitle: string,
  excerpts: Array<{ pageNumber: number; heading: string; content: string }>
): Promise<InterviewQuestion[]> {
  const { context, allowedPages } = buildModuleContext(excerpts);
  if (allowedPages.size === 0) return [];
  const validPagesList = Array.from(allowedPages).sort((a, b) => a - b);

  const interaction = await createInteractionWithFallback({
    system_instruction: `You create interview preparation questions and answers strictly grounded in the provided PDF excerpts.
Allowed levels: Basic, Intermediate, Advanced, Technical, Practical.
CRITICAL: Only generate a question if the answer is completely supported by the PDF excerpts. If the PDF lacks sufficient information for any level, omit that level completely rather than inventing content.
Every item MUST cite an exact sourcePage from: ${validPagesList.join(', ')}.`,
    input: `PDF Content (Module ${moduleNumber} – ${moduleTitle}):\n\n${context}\n\nGenerate up to 2 interview questions per supported level (Basic, Intermediate, Advanced, Technical, Practical) strictly from the PDF text above.`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                level: { type: 'string' },
                question: { type: 'string' },
                answer: { type: 'string' },
                sourcePage: { type: 'integer' },
              },
              required: ['level', 'question', 'answer', 'sourcePage'],
            },
          },
        },
        required: ['questions'],
      },
    },
  });

  const parsed = safeParseJson<{
    questions?: Array<{ level: string; question: string; answer: string; sourcePage: number }>;
  }>(interaction.output_text);

  return (parsed.questions ?? [])
    .filter((q) => {
      if (!q.question?.trim() || !q.answer?.trim()) return false;
      if (!allowedPages.has(q.sourcePage)) return false;
      return VALID_LEVELS.includes(q.level as InterviewLevel);
    })
    .map((q, idx) => ({
      id: `m${moduleNumber}-iq${idx + 1}`,
      level: q.level as InterviewLevel,
      question: q.question.trim(),
      answer: q.answer.trim(),
      sourcePage: q.sourcePage,
    }));
}
