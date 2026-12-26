import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  embedQuery,
  embedTexts,
  generateModuleFlashcards,
  generateModuleInterview,
  generateModuleQuiz,
  generateStrictAnswer,
  refineModuleMapping,
} from './server/gemini.ts';
import {
  buildChunksFromPages,
  buildTopicsFromPages,
  extractPdfPages,
} from './server/pdfExtractor.ts';
import { buildStudyPdfBuffer } from './server/generateStudyPdf.ts';
import {
  buildModuleSummaries,
  clearAllData,
  getCachedPractice,
  getDocumentStatus,
  getPdfFilePath,
  getQuizAttempts,
  loadIndex,
  resetPracticeCache,
  retrieveRelevantChunks,
  saveIndex,
  savePdfBuffer,
  saveQuizAttempt,
  searchPdfNotes,
  updateCachedPractice,
} from './server/ragStore.ts';
import {
  CLARIFICATION_MESSAGE,
  MODULE_DEFINITIONS,
  NOT_FOUND_MESSAGE,
  type PdfDocumentMeta,
  type QuizAttempt,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.pdf' || file.mimetype !== 'application/pdf') {
      cb(new Error('Only valid PDF (.pdf) files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

function hasPdfMagicHeader(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function parseModuleNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1 || n > 14) return null;
  return n;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');

  // Basic security headers for same-origin iframe compatibility
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // --- API Routes ---

  app.get('/api/status', (_req, res) => {
    res.json(getDocumentStatus());
  });

  // Upload and ingest the single authorized PDF file
  app.post('/api/pdf/upload', (req, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'PDF upload validation failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  }, async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file || !file.buffer) {
        res.status(400).json({ error: 'Please select a PDF file to upload.' });
        return;
      }
      if (!hasPdfMagicHeader(file.buffer)) {
        res.status(400).json({ error: 'The uploaded file is not a valid PDF document.' });
        return;
      }

      const safeFileName = sanitizeFileName(file.originalname || 'LLM_RAG_Complete_Student_Notes_Updated.pdf');

      // 1. Extract exact page-by-page text preserving original PDF page numbers
      const { pages, pageCount } = await extractPdfPages(file.buffer);
      const nonEmptyPages = pages.filter((p) => p.rawText.trim().length > 0);
      if (nonEmptyPages.length === 0) {
        res.status(400).json({
          error:
            'No selectable text could be extracted from this PDF. Please upload a text-based PDF (not scanned images).',
        });
        return;
      }

      // 2. Refine module assignment using Gemini based solely on extracted headings & previews
      const refined = await refineModuleMapping(
        nonEmptyPages.slice(0, 120).map((p) => ({
          pageNumber: p.pageNumber,
          heading: p.heading,
          preview: p.rawText.slice(0, 260),
          fallbackModule: p.moduleNumber,
        }))
      );
      if (refined.size > 0) {
        for (const p of pages) {
          const mapped = refined.get(p.pageNumber);
          if (mapped && mapped >= 1 && mapped <= 14) {
            p.moduleNumber = mapped;
          }
        }
      }

      // 3. Build verbatim topics & overlapping chunks preserving page numbers
      const topics = buildTopicsFromPages(pages);
      const chunks = buildChunksFromPages(pages, topics, 1100, 200);

      // 4. Generate vector embeddings using gemini-embedding-2
      let embeddedChunkCount = 0;
      let embeddingStatus: PdfDocumentMeta['embeddingStatus'] = 'none';
      let embeddingError: string | undefined;

      try {
        const vectors = await embedTexts(chunks.map((c) => `${c.heading}\n${c.content}`));
        for (let i = 0; i < chunks.length; i++) {
          chunks[i].embedding = vectors[i];
        }
        embeddedChunkCount = chunks.length;
        embeddingStatus = 'complete';
      } catch (err) {
        embeddingStatus = 'failed';
        embeddingError = err instanceof Error ? err.message : 'Failed to generate vector embeddings.';
      }

      // 5. Save original PDF & complete RAG index (replacing any previous document)
      savePdfBuffer(file.buffer);
      resetPracticeCache();

      const documentMeta: PdfDocumentMeta = {
        fileName: safeFileName,
        uploadedAt: new Date().toISOString(),
        fileSizeBytes: file.buffer.length,
        pageCount,
        chunkCount: chunks.length,
        topicCount: topics.length,
        embeddedChunkCount,
        embeddingStatus,
        ...(embeddingError ? { embeddingError } : {}),
      };

      saveIndex({
        document: documentMeta,
        pages,
        topics,
        chunks,
      });

      res.json({
        hasDocument: true,
        document: documentMeta,
        modules: buildModuleSummaries(loadIndex()),
        totalTopics: topics.length,
        totalPages: pageCount,
        totalChunks: chunks.length,
        recentAttempts: [],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to process the uploaded PDF.';
      res.status(500).json({ error: msg });
    }
  });

  // Re-run vector embedding generation for existing PDF chunks
  app.post('/api/pdf/reindex', async (_req, res) => {
    const index = loadIndex();
    if (!index) {
      res.status(404).json({ error: 'No PDF is currently uploaded.' });
      return;
    }
    try {
      const vectors = await embedTexts(index.chunks.map((c) => `${c.heading}\n${c.content}`));
      for (let i = 0; i < index.chunks.length; i++) {
        index.chunks[i].embedding = vectors[i];
      }
      index.document.embeddedChunkCount = index.chunks.length;
      index.document.embeddingStatus = 'complete';
      delete index.document.embeddingError;
      saveIndex(index);
      res.json(getDocumentStatus());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Embedding generation failed.';
      index.document.embeddingStatus = 'failed';
      index.document.embeddingError = msg;
      saveIndex(index);
      res.status(502).json({ error: msg });
    }
  });

  // Generate and index the complete 14-module LLM_RAG_Complete_Student_Notes_Updated.pdf
  app.post('/api/pdf/generate-default', async (_req, res) => {
    try {
      const fileName = 'LLM_RAG_Complete_Student_Notes_Updated.pdf';
      const buffer = await buildStudyPdfBuffer();
      const { pages, pageCount } = await extractPdfPages(buffer);

      // Keep exact sequential page-to-module mapping for the generated 30-page PDF
      for (const p of pages) {
        if (p.pageNumber <= 2) {
          p.moduleNumber = 1;
        } else {
          const modIdx = Math.floor((p.pageNumber - 3) / 2) + 1;
          if (modIdx >= 1 && modIdx <= 14) {
            p.moduleNumber = modIdx;
          }
        }
      }

      const topics = buildTopicsFromPages(pages);
      const chunks = buildChunksFromPages(pages, topics, 1100, 200);

      let embeddedChunkCount = 0;
      let embeddingStatus: PdfDocumentMeta['embeddingStatus'] = 'none';
      let embeddingError: string | undefined;

      try {
        const vectors = await embedTexts(chunks.map((c) => `${c.heading}\n${c.content}`));
        for (let i = 0; i < chunks.length; i++) {
          chunks[i].embedding = vectors[i];
        }
        embeddedChunkCount = chunks.length;
        embeddingStatus = 'complete';
      } catch (err) {
        embeddingStatus = 'failed';
        embeddingError = err instanceof Error ? err.message : 'Failed to generate vector embeddings.';
      }

      savePdfBuffer(buffer);
      resetPracticeCache();

      const documentMeta: PdfDocumentMeta = {
        fileName,
        uploadedAt: new Date().toISOString(),
        fileSizeBytes: buffer.length,
        pageCount,
        chunkCount: chunks.length,
        topicCount: topics.length,
        embeddedChunkCount,
        embeddingStatus,
        ...(embeddingError ? { embeddingError } : {}),
      };

      saveIndex({
        document: documentMeta,
        pages,
        topics,
        chunks,
      });

      res.json(getDocumentStatus());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate the study PDF.';
      res.status(500).json({ error: msg });
    }
  });

  // Remove the active PDF and all derived indexes
  app.delete('/api/pdf', (_req, res) => {
    clearAllData();
    res.json(getDocumentStatus());
  });

  // Serve the original uploaded PDF for inline viewing or download
  app.get('/api/pdf/file', (req, res) => {
    const index = loadIndex();
    const pdfPath = getPdfFilePath();
    if (!index || !fs.existsSync(pdfPath)) {
      res.status(404).json({ error: 'No PDF document has been uploaded yet.' });
      return;
    }
    const safeName = sanitizeFileName(index.document.fileName);
    const asDownload = req.query.download === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${asDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
    );
    fs.createReadStream(pdfPath).pipe(res);
  });

  // Fetch verbatim notes for a single module
  app.get('/api/modules/:moduleNumber/notes', (req, res) => {
    const moduleNumber = parseModuleNumber(req.params.moduleNumber);
    if (!moduleNumber) {
      res.status(400).json({ error: 'Module number must be between 1 and 14.' });
      return;
    }
    const index = loadIndex();
    const def = MODULE_DEFINITIONS.find((m) => m.number === moduleNumber)!;
    if (!index) {
      res.json({
        module: def,
        topics: [],
        pages: [],
      });
      return;
    }
    const topics = index.topics.filter((t) => t.moduleNumber === moduleNumber);
    const pages = index.pages
      .filter((p) => p.moduleNumber === moduleNumber)
      .map((p) => ({ pageNumber: p.pageNumber, heading: p.heading, rawText: p.rawText }));

    res.json({
      module: def,
      topics,
      pages,
    });
  });

  // Search strictly inside the uploaded PDF
  app.get('/api/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (q.trim().length < 2) {
      res.json({ results: [] });
      return;
    }
    res.json({ results: searchPdfNotes(q, 30) });
  });

  // Strict PDF-only RAG question answering
  app.post('/api/rag/ask', async (req, res) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question || question.length < 2) {
        res.status(400).json({ error: 'Please enter a valid question.' });
        return;
      }
      if (question.length > 1000) {
        res.status(400).json({ error: 'Question must be under 1000 characters.' });
        return;
      }

      const index = loadIndex();
      if (!index || index.chunks.length === 0) {
        res.json({
          answer: NOT_FOUND_MESSAGE,
          foundInPdf: false,
          sourcePages: [],
          excerpts: [],
        });
        return;
      }

      // Politely ask for clarification on overly vague or greeting-only inputs
      const isTooUnclear =
        /^(hi|hello|hey|help|ok|okay|yes|no|thanks|thank you|test|what|why|how|it|this|that|explain|info|details)[?.!\s]*$/i.test(
          question
        ) || question.replace(/[^a-z0-9]/gi, '').length < 3;
      if (isTooUnclear) {
        res.json({
          answer: CLARIFICATION_MESSAGE,
          foundInPdf: false,
          sourcePages: [],
          excerpts: [],
        });
        return;
      }

      const rawModule = req.body?.moduleNumber;
      const scopedModule =
        rawModule !== undefined && rawModule !== null && rawModule !== ''
          ? parseModuleNumber(String(rawModule))
          : null;

      let queryEmbedding: number[] | null = null;
      const hasAnyEmbeddings = index.chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);

      if (hasAnyEmbeddings) {
        queryEmbedding = await embedQuery(question);
      }

      const excerpts = retrieveRelevantChunks(question, queryEmbedding, 6, scopedModule ?? undefined);
      if (excerpts.length === 0) {
        res.json({
          answer: NOT_FOUND_MESSAGE,
          foundInPdf: false,
          sourcePages: [],
          excerpts: [],
        });
        return;
      }

      const result = await generateStrictAnswer(question, excerpts, index.document.fileName);
      res.json({
        answer: result.answer,
        foundInPdf: result.foundInPdf,
        sourcePages: result.sourcePages,
        excerpts: result.foundInPdf ? excerpts : [],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to answer question from the PDF.';
      res.status(500).json({ error: msg });
    }
  });

  // Get cached practice content (quiz, flashcards, interview) for a module
  app.get('/api/practice/cached/:moduleNumber', (req, res) => {
    const moduleNumber = parseModuleNumber(req.params.moduleNumber);
    if (!moduleNumber) {
      res.status(400).json({ error: 'Module number must be between 1 and 14.' });
      return;
    }
    res.json(getCachedPractice(moduleNumber));
  });

  // Generate strictly PDF-grounded MCQ quiz for a module
  app.post('/api/practice/quiz', async (req, res) => {
    try {
      const moduleNumber = parseModuleNumber(String(req.body?.moduleNumber ?? ''));
      const count = Number(req.body?.count ?? 5);
      const refresh = Boolean(req.body?.refresh);
      if (!moduleNumber) {
        res.status(400).json({ error: 'Invalid module number.' });
        return;
      }

      const index = loadIndex();
      if (!index) {
        res.status(400).json({ error: 'Please upload your study notes PDF first.' });
        return;
      }

      const existing = getCachedPractice(moduleNumber).quiz;
      if (existing && !refresh && existing.questions.length > 0) {
        res.json(existing);
        return;
      }

      const modChunks = index.chunks.filter((c) => c.moduleNumber === moduleNumber);
      if (modChunks.length === 0) {
        res.status(400).json({
          error: 'No PDF content was mapped to this module, so a PDF-grounded quiz cannot be generated.',
        });
        return;
      }

      const def = MODULE_DEFINITIONS.find((m) => m.number === moduleNumber)!;
      const questions = await generateModuleQuiz(
        moduleNumber,
        def.title,
        modChunks.map((c) => ({ pageNumber: c.pageNumber, heading: c.heading, content: c.content })),
        Number.isFinite(count) ? count : 5
      );

      if (questions.length === 0) {
        res.status(400).json({
          error: 'This module does not contain enough PDF text to generate grounded quiz questions.',
        });
        return;
      }

      const quizSet = {
        moduleNumber,
        moduleTitle: def.title,
        generatedAt: new Date().toISOString(),
        questions,
      };
      updateCachedPractice(moduleNumber, { quiz: quizSet });
      res.json(quizSet);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate PDF quiz.';
      res.status(500).json({ error: msg });
    }
  });

  // Grade quiz attempt server-side and save history
  app.post('/api/practice/quiz/submit', (req, res) => {
    const moduleNumber = parseModuleNumber(String(req.body?.moduleNumber ?? ''));
    const submittedAnswers = req.body?.answers;
    if (!moduleNumber || !Array.isArray(submittedAnswers)) {
      res.status(400).json({ error: 'Invalid quiz submission payload.' });
      return;
    }
    const quiz = getCachedPractice(moduleNumber).quiz;
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found for this module.' });
      return;
    }

    let score = 0;
    const answerResults = quiz.questions.map((q) => {
      const match = submittedAnswers.find(
        (a: unknown) =>
          a &&
          typeof a === 'object' &&
          (a as { questionId?: string }).questionId === q.id
      ) as { selectedIndex?: number } | undefined;
      const selectedIndex =
        typeof match?.selectedIndex === 'number' ? match.selectedIndex : -1;
      const isCorrect = selectedIndex === q.correctIndex;
      if (isCorrect) score += 1;
      return {
        questionId: q.id,
        selectedIndex,
        correctIndex: q.correctIndex,
        isCorrect,
        sourcePage: q.sourcePage,
      };
    });

    const total = quiz.questions.length;
    const attempt: QuizAttempt = {
      id: `att-${Date.now()}`,
      moduleNumber,
      moduleTitle: quiz.moduleTitle,
      score,
      total,
      percentage: total > 0 ? Math.round((score / total) * 100) : 0,
      submittedAt: new Date().toISOString(),
      answers: answerResults,
    };

    saveQuizAttempt(attempt);
    res.json(attempt);
  });

  app.get('/api/practice/quiz/history', (_req, res) => {
    res.json({ attempts: getQuizAttempts() });
  });

  // Generate strictly PDF-grounded flashcards
  app.post('/api/practice/flashcards', async (req, res) => {
    try {
      const moduleNumber = parseModuleNumber(String(req.body?.moduleNumber ?? ''));
      const refresh = Boolean(req.body?.refresh);
      if (!moduleNumber) {
        res.status(400).json({ error: 'Invalid module number.' });
        return;
      }

      const index = loadIndex();
      if (!index) {
        res.status(400).json({ error: 'Please upload your study notes PDF first.' });
        return;
      }

      const existing = getCachedPractice(moduleNumber).flashcards;
      if (existing && !refresh && existing.cards.length > 0) {
        res.json(existing);
        return;
      }

      const modChunks = index.chunks.filter((c) => c.moduleNumber === moduleNumber);
      if (modChunks.length === 0) {
        res.status(400).json({
          error: 'No PDF content is mapped to this module yet.',
        });
        return;
      }

      const def = MODULE_DEFINITIONS.find((m) => m.number === moduleNumber)!;
      const cards = await generateModuleFlashcards(
        moduleNumber,
        def.title,
        modChunks.map((c) => ({ pageNumber: c.pageNumber, heading: c.heading, content: c.content })),
        8
      );

      if (cards.length === 0) {
        res.status(400).json({
          error: 'This module does not contain enough PDF text to generate grounded flashcards.',
        });
        return;
      }

      const set = {
        moduleNumber,
        moduleTitle: def.title,
        generatedAt: new Date().toISOString(),
        cards,
      };
      updateCachedPractice(moduleNumber, { flashcards: set });
      res.json(set);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate flashcards.';
      res.status(500).json({ error: msg });
    }
  });

  // Generate strictly PDF-grounded interview questions
  app.post('/api/practice/interview', async (req, res) => {
    try {
      const moduleNumber = parseModuleNumber(String(req.body?.moduleNumber ?? ''));
      const refresh = Boolean(req.body?.refresh);
      if (!moduleNumber) {
        res.status(400).json({ error: 'Invalid module number.' });
        return;
      }

      const index = loadIndex();
      if (!index) {
        res.status(400).json({ error: 'Please upload your study notes PDF first.' });
        return;
      }

      const existing = getCachedPractice(moduleNumber).interview;
      if (existing && !refresh && existing.questions.length > 0) {
        res.json(existing);
        return;
      }

      const modChunks = index.chunks.filter((c) => c.moduleNumber === moduleNumber);
      if (modChunks.length === 0) {
        res.status(400).json({
          error: 'No PDF content is mapped to this module yet.',
        });
        return;
      }

      const def = MODULE_DEFINITIONS.find((m) => m.number === moduleNumber)!;
      const questions = await generateModuleInterview(
        moduleNumber,
        def.title,
        modChunks.map((c) => ({ pageNumber: c.pageNumber, heading: c.heading, content: c.content }))
      );

      if (questions.length === 0) {
        res.status(400).json({
          error: 'This module does not contain enough PDF text to generate grounded interview questions.',
        });
        return;
      }

      const set = {
        moduleNumber,
        moduleTitle: def.title,
        generatedAt: new Date().toISOString(),
        questions,
      };
      updateCachedPractice(moduleNumber, { interview: set });
      res.json(set);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate interview questions.';
      res.status(500).json({ error: msg });
    }
  });

  // Generic API error guard
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    res.status(500).json({ error: message });
  });

  // --- Vite / Static Frontend ---
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-unused-hmr-websocket',
          enforce: 'post',
          transform(code, id) {
            if (
              (id.includes('vite/dist/client/client.mjs') || id.includes('/@vite/client')) &&
              code.includes('transport.connect(createHMRHandler(handleMessage));')
            ) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */'
                ),
                map: null,
              };
            }
            return null;
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LLM & RAG Notes server running at http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
