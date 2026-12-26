import type {
  CachedPracticeData,
  DocumentStatusResponse,
  ExtractedTopic,
  FlashcardSet,
  InterviewSet,
  ModuleDefinition,
  QuizAttempt,
  QuizSet,
  RagAnswerResponse,
  SearchResult,
} from '../shared/types';

async function handleJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(res.ok ? 'Invalid server response format.' : `Request failed (${res.status})`);
    }
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function fetchStatus(): Promise<DocumentStatusResponse> {
  const res = await fetch('/api/status');
  return handleJson<DocumentStatusResponse>(res);
}

export async function uploadPdfFile(file: File): Promise<DocumentStatusResponse> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/pdf/upload', {
    method: 'POST',
    body: formData,
  });
  return handleJson<DocumentStatusResponse>(res);
}

export async function reindexEmbeddings(): Promise<DocumentStatusResponse> {
  const res = await fetch('/api/pdf/reindex', { method: 'POST' });
  return handleJson<DocumentStatusResponse>(res);
}

export async function deleteUploadedPdf(): Promise<DocumentStatusResponse> {
  const res = await fetch('/api/pdf', { method: 'DELETE' });
  return handleJson<DocumentStatusResponse>(res);
}

export async function generateDefaultPdf(): Promise<DocumentStatusResponse> {
  const res = await fetch('/api/pdf/generate-default', { method: 'POST' });
  return handleJson<DocumentStatusResponse>(res);
}

export async function fetchModuleNotes(moduleNumber: number): Promise<{
  module: ModuleDefinition;
  topics: ExtractedTopic[];
  pages: Array<{ pageNumber: number; heading: string; rawText: string }>;
}> {
  const res = await fetch(`/api/modules/${moduleNumber}/notes`);
  return handleJson(res);
}

export async function searchNotes(query: string): Promise<{ results: SearchResult[] }> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  return handleJson<{ results: SearchResult[] }>(res);
}

export async function askRagAssistant(
  question: string,
  moduleNumber?: number | null
): Promise<RagAnswerResponse> {
  const res = await fetch('/api/rag/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      ...(typeof moduleNumber === 'number' ? { moduleNumber } : {}),
    }),
  });
  return handleJson<RagAnswerResponse>(res);
}

export async function fetchCachedPractice(moduleNumber: number): Promise<CachedPracticeData> {
  const res = await fetch(`/api/practice/cached/${moduleNumber}`);
  return handleJson<CachedPracticeData>(res);
}

export async function generateQuiz(
  moduleNumber: number,
  count = 5,
  refresh = false
): Promise<QuizSet> {
  const res = await fetch('/api/practice/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ moduleNumber, count, refresh }),
  });
  return handleJson<QuizSet>(res);
}

export async function submitQuizAttempt(
  moduleNumber: number,
  answers: Array<{ questionId: string; selectedIndex: number }>
): Promise<QuizAttempt> {
  const res = await fetch('/api/practice/quiz/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ moduleNumber, answers }),
  });
  return handleJson<QuizAttempt>(res);
}

export async function fetchQuizHistory(): Promise<{ attempts: QuizAttempt[] }> {
  const res = await fetch('/api/practice/quiz/history');
  return handleJson<{ attempts: QuizAttempt[] }>(res);
}

export async function generateFlashcards(
  moduleNumber: number,
  refresh = false
): Promise<FlashcardSet> {
  const res = await fetch('/api/practice/flashcards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ moduleNumber, refresh }),
  });
  return handleJson<FlashcardSet>(res);
}

export async function generateInterview(
  moduleNumber: number,
  refresh = false
): Promise<InterviewSet> {
  const res = await fetch('/api/practice/interview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ moduleNumber, refresh }),
  });
  return handleJson<InterviewSet>(res);
}
