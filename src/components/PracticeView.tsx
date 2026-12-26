import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileUp,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  DocumentStatusResponse,
  FlashcardSet,
  InterviewLevel,
  InterviewSet,
  QuizAttempt,
  QuizSet,
  StudentProgressState,
} from '../shared/types';
import {
  fetchCachedPractice,
  fetchQuizHistory,
  generateFlashcards,
  generateInterview,
  generateQuiz,
  submitQuizAttempt,
} from '../lib/api';

interface PracticeViewProps {
  status: DocumentStatusResponse;
  initialModule?: number;
  progress: StudentProgressState;
  onToggleKnownCard: (cardId: string) => void;
  onOpenPdfPage: (pageNumber: number) => void;
  onGoToAdmin: () => void;
}

type PracticeTab = 'quiz' | 'flashcards' | 'interview';
const LEVELS: Array<InterviewLevel | 'All'> = [
  'All',
  'Basic',
  'Intermediate',
  'Advanced',
  'Technical',
  'Practical',
];

export function PracticeView({
  status,
  initialModule = 1,
  progress,
  onToggleKnownCard,
  onOpenPdfPage,
  onGoToAdmin,
}: PracticeViewProps) {
  const firstPopulated = status.modules.find((m) => m.topicCount > 0)?.number ?? initialModule;
  const [tab, setTab] = useState<PracticeTab>('quiz');
  const [moduleNumber, setModuleNumber] = useState<number>(firstPopulated);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Quiz state
  const [quiz, setQuiz] = useState<QuizSet | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [latestAttempt, setLatestAttempt] = useState<QuizAttempt | null>(null);
  const [history, setHistory] = useState<QuizAttempt[]>(status.recentAttempts);

  // Flashcards state
  const [flashcards, setFlashcards] = useState<FlashcardSet | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Interview state
  const [interview, setInterview] = useState<InterviewSet | null>(null);
  const [levelFilter, setLevelFilter] = useState<InterviewLevel | 'All'>('All');
  const [openQuestions, setOpenQuestions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!status.hasDocument) return;
    const currentHasTopics = status.modules.some(
      (m) => m.number === moduleNumber && m.topicCount > 0
    );
    if (!currentHasTopics) {
      const nextValid = status.modules.find((m) => m.topicCount > 0)?.number;
      if (nextValid && nextValid !== moduleNumber) {
        setModuleNumber(nextValid);
      }
    }
  }, [status.document?.fileName, status.hasDocument, status.modules, moduleNumber]);

  useEffect(() => {
    if (!status.hasDocument) return;
    let active = true;
    setError('');
    setQuiz(null);
    setFlashcards(null);
    setInterview(null);
    setLatestAttempt(null);
    setAnswers({});
    setCardIndex(0);
    setFlipped(false);
    setOpenQuestions({});

    fetchCachedPractice(moduleNumber)
      .then((cached) => {
        if (!active) return;
        setQuiz(cached.quiz);
        setFlashcards(cached.flashcards);
        setInterview(cached.interview);
      })
      .catch(() => {
        // Ignore empty cache errors
      });

    fetchQuizHistory()
      .then((res) => {
        if (active) setHistory(res.attempts);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [moduleNumber, status.hasDocument]);

  if (!status.hasDocument) {
    return (
      <div className="bg-surface rounded-2xl border border-line p-10 text-center max-w-2xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold text-ink">Practice Center</h1>
        <p className="text-sm text-muted leading-relaxed">
          Quizzes, flashcards, and interview questions are generated exclusively from your uploaded
          LLM &amp; RAG Student Notes PDF. Upload your PDF first to unlock PDF-grounded practice.
        </p>
        <button
          type="button"
          onClick={onGoToAdmin}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] transition-all"
        >
          <FileUp className="w-4 h-4" aria-hidden="true" />
          Upload Study PDF
        </button>
      </div>
    );
  }

  const handleGenerateQuiz = async (refresh = false) => {
    setLoading(true);
    setError('');
    setLatestAttempt(null);
    setAnswers({});
    try {
      const res = await generateQuiz(moduleNumber, 5, refresh);
      setQuiz(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quiz) return;
    setLoading(true);
    setError('');
    try {
      const payload = quiz.questions.map((q) => ({
        questionId: q.id,
        selectedIndex: answers[q.id] ?? -1,
      }));
      const attempt = await submitQuizAttempt(moduleNumber, payload);
      setLatestAttempt(attempt);
      const h = await fetchQuizHistory();
      setHistory(h.attempts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateFlashcards = async (refresh = false) => {
    setLoading(true);
    setError('');
    setCardIndex(0);
    setFlipped(false);
    try {
      const res = await generateFlashcards(moduleNumber, refresh);
      setFlashcards(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate flashcards.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateInterview = async (refresh = false) => {
    setLoading(true);
    setError('');
    setOpenQuestions({});
    try {
      const res = await generateInterview(moduleNumber, refresh);
      setInterview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate interview questions.');
    } finally {
      setLoading(false);
    }
  };

  const currentCard = flashcards?.cards[cardIndex] ?? null;
  const filteredInterview =
    interview?.questions.filter((q) => levelFilter === 'All' || q.level === levelFilter) ?? [];
  const selectedMod = status.modules.find((m) => m.number === moduleNumber);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">PDF-Grounded Practice</h1>
          <p className="mt-1 text-sm text-muted">
            Every quiz, flashcard, and interview answer is verified against your uploaded PDF pages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Choose module"
            value={moduleNumber}
            onChange={(e) => setModuleNumber(Number(e.target.value))}
            className="px-3.5 py-2 rounded-lg border border-line bg-surface text-sm text-ink focus:outline-none focus:border-brand-500 max-w-xs"
          >
            {status.modules.map((m) => (
              <option key={m.number} value={m.number}>
                Module {String(m.number).padStart(2, '0')}: {m.shortTitle} ({m.topicCount} topics)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#F1ECE6] rounded-lg">
        {([
          ['quiz', 'MCQs & Quiz'],
          ['flashcards', 'Flashcards'],
          ['interview', 'Interview Prep'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setError('');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === key ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FFF0E8] border border-[#F5C2A3] text-sm text-[#A63A00]">
          {error}
        </div>
      )}

      {selectedMod && selectedMod.topicCount === 0 && (
        <div className="p-5 rounded-xl bg-brand-50 border border-brand-200 text-sm text-ink">
          No pages from your uploaded PDF were mapped to Module {moduleNumber}. Select a module
          with indexed PDF topics to generate grounded practice items.
        </div>
      )}

      {/* QUIZ TAB */}
      {tab === 'quiz' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-surface rounded-2xl border border-line p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Module {moduleNumber}: {selectedMod?.shortTitle}
                  </h2>
                  <p className="text-xs text-muted">
                    {quiz
                      ? `${quiz.questions.length} PDF-grounded questions`
                      : 'Generate questions strictly from this module’s PDF pages.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {quiz && (
                    <button
                      type="button"
                      disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                      onClick={() => handleGenerateQuiz(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-muted border border-line hover:text-ink disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Regenerate
                    </button>
                  )}
                  {!quiz && (
                    <button
                      type="button"
                      disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                      onClick={() => handleGenerateQuiz(false)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-50 transition-all"
                    >
                      {loading ? 'Generating from PDF...' : 'Generate Quiz'}
                    </button>
                  )}
                </div>
              </div>

              {loading && !quiz ? (
                <div className="py-12 text-center text-sm text-muted">
                  Building strictly PDF-grounded MCQs with page citations...
                </div>
              ) : !quiz ? (
                <div className="py-10 text-center text-sm text-muted">
                  Click "Generate Quiz" to create multiple-choice questions strictly from Module{' '}
                  {moduleNumber} of your uploaded PDF.
                </div>
              ) : (
                <div className="space-y-6">
                  {latestAttempt && (
                    <div className="p-4 rounded-xl bg-brand-50 border border-brand-200 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-ink tabular-nums">
                          Final Score: {latestAttempt.score} / {latestAttempt.total} (
                          {latestAttempt.percentage}%)
                        </p>
                        <p className="text-xs text-muted mt-0.5">
                          Review explanations and cited PDF pages below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAnswers({});
                          setLatestAttempt(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-brand-800 bg-brand-100 hover:bg-brand-200"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Retry Quiz
                      </button>
                    </div>
                  )}

                  {quiz.questions.map((q, qIdx) => {
                    const chosen = answers[q.id];
                    const result = latestAttempt?.answers.find((a) => a.questionId === q.id);

                    return (
                      <div key={q.id} className="pb-6 border-b border-line last:border-b-0 last:pb-0 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-[15px] font-semibold text-ink leading-snug">
                            {qIdx + 1}. {q.question}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onOpenPdfPage(q.sourcePage)}
                            className="text-xs font-mono text-brand-700 hover:underline shrink-0 tabular-nums"
                          >
                            Page {q.sourcePage}
                          </button>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-2.5">
                          {q.options.map((opt, optIdx) => {
                            const isSelected = chosen === optIdx;
                            let style =
                              'border-line bg-canvas text-ink hover:border-brand-300';
                            if (result) {
                              if (optIdx === q.correctIndex) {
                                style = 'border-[#2E7D32] bg-[#EDF7ED] text-[#1B5E20] font-medium';
                              } else if (isSelected && !result.isCorrect) {
                                style = 'border-[#C62828] bg-[#FDECEA] text-[#8E1C1C]';
                              }
                            } else if (isSelected) {
                              style = 'border-brand-500 bg-brand-100 text-ink font-medium';
                            }

                            return (
                              <button
                                key={optIdx}
                                type="button"
                                disabled={Boolean(result)}
                                onClick={() =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                                className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors flex items-start gap-2 ${style}`}
                              >
                                <span className="font-mono text-xs mt-0.5 shrink-0">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                <span className="flex-1">{opt}</span>
                                {result && optIdx === q.correctIndex && (
                                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                )}
                                {result && isSelected && !result.isCorrect && (
                                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {result && (
                          <p className="text-xs leading-relaxed text-muted bg-canvas rounded-lg p-3 border border-line">
                            <strong className="text-ink font-semibold">PDF Explanation: </strong>
                            {q.explanation}{' '}
                            <button
                              type="button"
                              onClick={() => onOpenPdfPage(q.sourcePage)}
                              className="font-mono text-brand-700 hover:underline tabular-nums"
                            >
                              [Page {q.sourcePage}]
                            </button>
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {!latestAttempt && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        disabled={loading || Object.keys(answers).length < quiz.questions.length}
                        onClick={handleSubmitQuiz}
                        className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-45 transition-all"
                      >
                        Submit Quiz ({Object.keys(answers).length}/{quiz.questions.length})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quiz History */}
          <aside className="lg:col-span-4 bg-surface rounded-2xl border border-line p-5 space-y-4">
            <h2 className="text-base font-semibold text-ink">Quiz History</h2>
            {history.length === 0 ? (
              <p className="text-xs text-muted">No quiz attempts recorded yet.</p>
            ) : (
              <div className="divide-y divide-line max-h-[420px] overflow-y-auto soft-scroll">
                {history.map((att) => (
                  <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">
                        Module {att.moduleNumber}: {att.moduleTitle}
                      </p>
                      <p className="text-[11px] text-muted font-mono tabular-nums">
                        {new Date(att.submittedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-brand-700 font-mono tabular-nums shrink-0">
                      {att.score}/{att.total}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* FLASHCARDS TAB */}
      {tab === 'flashcards' && (
        <div className="bg-surface rounded-2xl border border-line p-6 space-y-6 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                PDF Flashcards · Module {moduleNumber}
              </h2>
              <p className="text-xs text-muted">
                {flashcards
                  ? `Card ${cardIndex + 1} of ${flashcards.cards.length} · Click card to flip`
                  : 'Generate concise Q/A flashcards directly from the uploaded PDF.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {flashcards ? (
                <button
                  type="button"
                  disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                  onClick={() => handleGenerateFlashcards(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-muted border border-line hover:text-ink"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Regenerate
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                  onClick={() => handleGenerateFlashcards(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Generate Flashcards'}
                </button>
              )}
            </div>
          </div>

          {currentCard ? (
            <div className="space-y-4">
              <div
                className="flashcard-scene h-64 cursor-pointer"
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
              >
                <div className={`flashcard-inner relative w-full h-full ${flipped ? 'is-flipped' : ''}`}>
                  <div className="flashcard-face absolute inset-0 rounded-2xl bg-brand-50 border border-brand-200 p-8 flex flex-col items-center justify-center text-center gap-3">
                    <span className="text-xs font-mono text-brand-700 tabular-nums">
                      Prompt · Page {currentCard.sourcePage}
                    </span>
                    <p className="text-lg sm:text-xl font-semibold text-ink leading-snug">
                      {currentCard.front}
                    </p>
                    <span className="text-xs text-muted">Click to reveal PDF answer</span>
                  </div>
                  <div className="flashcard-face flashcard-back absolute inset-0 rounded-2xl bg-surface border border-brand-300 p-8 flex flex-col items-center justify-center text-center gap-3">
                    <span className="text-xs font-mono text-brand-700 tabular-nums">
                      PDF Answer · Page {currentCard.sourcePage}
                    </span>
                    <p className="text-base text-ink leading-relaxed max-w-[60ch]">
                      {currentCard.back}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={cardIndex === 0}
                  onClick={() => {
                    setCardIndex((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-line text-sm font-medium text-ink disabled:opacity-40"
                >
                  Previous
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPdfPage(currentCard.sourcePage)}
                    className="px-3 py-2 rounded-lg text-xs font-mono text-brand-700 bg-brand-100 hover:bg-brand-200 tabular-nums"
                  >
                    Page {currentCard.sourcePage}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleKnownCard(currentCard.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      progress.knownFlashcardIds.includes(currentCard.id)
                        ? 'bg-brand-600 text-white'
                        : 'bg-canvas border border-line text-ink hover:bg-brand-50'
                    }`}
                  >
                    {progress.knownFlashcardIds.includes(currentCard.id) ? 'Known' : 'Mark Known'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!flashcards || cardIndex >= flashcards.cards.length - 1}
                  onClick={() => {
                    setCardIndex((i) => Math.min((flashcards?.cards.length ?? 1) - 1, i + 1));
                    setFlipped(false);
                  }}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-muted">
              {loading
                ? 'Extracting flashcards from PDF...'
                : 'No flashcards generated for this module yet.'}
            </div>
          )}
        </div>
      )}

      {/* INTERVIEW TAB */}
      {tab === 'interview' && (
        <div className="bg-surface rounded-2xl border border-line p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Interview Questions · Module {moduleNumber}
              </h2>
              <p className="text-xs text-muted">
                Levels without enough supporting PDF content are omitted rather than invented.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {interview ? (
                <button
                  type="button"
                  disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                  onClick={() => handleGenerateInterview(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-muted border border-line hover:text-ink"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Regenerate
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading || (selectedMod?.topicCount ?? 0) === 0}
                  onClick={() => handleGenerateInterview(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Generate Interview Q&A'}
                </button>
              )}
            </div>
          </div>

          {interview && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1ECE6] rounded-lg w-fit">
              {LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    levelFilter === lvl
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          )}

          {loading && !interview ? (
            <div className="py-12 text-center text-sm text-muted">
              Preparing strictly PDF-grounded interview Q&amp;A...
            </div>
          ) : !interview ? (
            <div className="py-10 text-center text-sm text-muted">
              Click "Generate Interview Q&amp;A" to extract Basic, Intermediate, Advanced,
              Technical, and Practical questions grounded in Module {moduleNumber}.
            </div>
          ) : filteredInterview.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted">
              The uploaded PDF did not contain enough evidence for "{levelFilter}" questions in
              this module.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredInterview.map((iq) => {
                const isOpen = Boolean(openQuestions[iq.id]);
                return (
                  <div key={iq.id} className="py-4">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenQuestions((prev) => ({ ...prev, [iq.id]: !prev[iq.id] }))
                      }
                      className="w-full text-left flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <span className="text-xs font-mono text-brand-700 tabular-nums">
                          {iq.level} · Page {iq.sourcePage}
                        </span>
                        <h3 className="text-[15px] font-semibold text-ink leading-snug">
                          {iq.question}
                        </h3>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-muted shrink-0 mt-1" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted shrink-0 mt-1" aria-hidden="true" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="mt-3 p-4 rounded-xl bg-canvas border border-line space-y-2">
                        <p className="text-sm text-ink leading-relaxed">{iq.answer}</p>
                        <button
                          type="button"
                          onClick={() => onOpenPdfPage(iq.sourcePage)}
                          className="text-xs font-mono font-medium text-brand-700 hover:underline tabular-nums"
                        >
                          Source: Original PDF Page {iq.sourcePage}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
