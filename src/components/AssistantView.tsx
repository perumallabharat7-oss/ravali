import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileUp,
  Send,
  Trash2,
} from 'lucide-react';
import type { ChatMessage, DocumentStatusResponse } from '../shared/types';
import { askRagAssistant } from '../lib/api';
import { RichText } from './RichText';

interface AssistantViewProps {
  status: DocumentStatusResponse;
  messages: ChatMessage[];
  pendingPrompt?: string | null;
  onClearPendingPrompt: () => void;
  onUpdateMessages: (messages: ChatMessage[]) => void;
  onOpenPdfPage: (pageNumber: number) => void;
  onGoToAdmin: () => void;
}

const EXAMPLE_QUESTIONS = [
  'What is an LLM?',
  'Explain tokenization.',
  'What is an embedding?',
  'Explain Transformer architecture.',
  'What is RAG?',
  'Explain the complete RAG workflow.',
  'What is a vector database?',
  'Explain Advanced RAG.',
  'What is Agentic RAG?',
];

export function AssistantView({
  status,
  messages,
  pendingPrompt,
  onClearPendingPrompt,
  onUpdateMessages,
  onOpenPdfPage,
  onGoToAdmin,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [scopeModule, setScopeModule] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedExcerpts, setExpandedExcerpts] = useState<Record<string, boolean>>({});
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    onUpdateMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await askRagAssistant(question, scopeModule);
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        sourcePages: res.sourcePages,
        excerpts: res.excerpts,
        foundInPdf: res.foundInPdf,
        createdAt: new Date().toISOString(),
      };
      onUpdateMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: '',
        error: err instanceof Error ? err.message : 'Unable to answer from the PDF right now.',
        createdAt: new Date().toISOString(),
      };
      onUpdateMessages([...nextHistory, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt) {
      sendQuestion(pendingPrompt);
      onClearPendingPrompt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">AI PDF Study Assistant</h1>
          <p className="mt-1 text-sm text-muted">
            Answers are strictly retrieved from your uploaded PDF with verified page citations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!status.hasDocument && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] transition-all whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              Upload PDF
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateMessages([])}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-muted bg-surface border border-line hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {/* Chat Shell */}
      <div className="bg-surface rounded-2xl border border-line flex flex-col min-h-[60vh] max-h-[72vh] overflow-hidden">
        {/* Source notice bar */}
        <div className="px-5 py-2.5 bg-brand-50 border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-ink font-medium truncate">
            {status.hasDocument && status.document
              ? `Active PDF: ${status.document.fileName} (${status.totalPages} pages · ${status.totalChunks} chunks)`
              : 'No PDF uploaded yet — questions will return the strict PDF-only unavailable message.'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {status.hasDocument && (
              <select
                aria-label="Answer scope"
                value={scopeModule ?? ''}
                onChange={(e) =>
                  setScopeModule(e.target.value ? Number(e.target.value) : null)
                }
                className="px-2.5 py-1 rounded-md border border-line bg-surface text-xs text-ink focus:outline-none focus:border-brand-500"
              >
                <option value="">All PDF pages</option>
                {status.modules
                  .filter((m) => m.topicCount > 0)
                  .map((m) => (
                    <option key={m.number} value={m.number}>
                      Module {String(m.number).padStart(2, '0')}: {m.shortTitle}
                    </option>
                  ))}
              </select>
            )}
            {status.hasDocument && status.document?.embeddingStatus === 'failed' && (
              <button
                type="button"
                onClick={onGoToAdmin}
                className="text-brand-800 font-semibold hover:underline"
              >
                Embedding incomplete · Fix in PDF Admin
              </button>
            )}
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto soft-scroll p-5 space-y-5">
          {messages.length === 0 ? (
            <div className="py-8 max-w-2xl mx-auto text-center space-y-5">
              <div className="w-11 h-11 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center mx-auto">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-ink">Ask your uploaded PDF notes</h2>
                <p className="mt-1 text-sm text-muted">
                  Try one of these sample questions. Outside-the-PDF questions are intentionally
                  refused to prevent unsupported answers.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="px-3.5 py-2 rounded-lg bg-canvas border border-line hover:border-brand-300 hover:bg-brand-50 text-xs font-medium text-ink transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] sm:max-w-[70%] bg-gradient-to-r from-[#FF8C00] to-[#E87500] text-white rounded-2xl rounded-br-sm px-4 py-3 text-sm leading-relaxed">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const excerptsOpen = Boolean(expandedExcerpts[msg.id]);
              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="w-full max-w-[92%] sm:max-w-[82%] bg-canvas border border-line rounded-2xl rounded-bl-sm p-4 sm:p-5 space-y-3">
                    {msg.error ? (
                      <div className="text-sm text-[#A63A00] leading-relaxed">
                        <strong className="font-semibold">Error: </strong>
                        {msg.error}
                      </div>
                    ) : (
                      <>
                        <RichText text={msg.content} onOpenPage={onOpenPdfPage} />

                        {msg.foundInPdf && msg.sourcePages && msg.sourcePages.length > 0 && (
                          <div className="pt-3 border-t border-line flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-muted">
                              Source PDF pages:
                            </span>
                            {msg.sourcePages.map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => onOpenPdfPage(p)}
                                className="px-2 py-0.5 rounded bg-brand-100 hover:bg-brand-200 text-brand-800 font-mono text-xs font-medium transition-colors tabular-nums"
                              >
                                Page {p}
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.excerpts && msg.excerpts.length > 0 && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedExcerpts((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline"
                            >
                              {excerptsOpen ? (
                                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              {excerptsOpen
                                ? 'Hide retrieved PDF excerpts'
                                : `Show ${msg.excerpts.length} retrieved PDF excerpts`}
                            </button>

                            {excerptsOpen && (
                              <div className="mt-3 space-y-2.5">
                                {msg.excerpts.map((ex) => (
                                  <div
                                    key={ex.chunkId}
                                    className="p-3 rounded-lg bg-surface border border-line text-xs space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-muted font-mono tabular-nums">
                                      <span>
                                        Page {ex.pageNumber} · Module {ex.moduleNumber} ·{' '}
                                        {ex.heading.slice(0, 50)}
                                      </span>
                                      <span>Score {Math.round(ex.score * 100)}%</span>
                                    </div>
                                    <p className="text-ink leading-relaxed whitespace-pre-wrap">
                                      {ex.content.slice(0, 420)}
                                      {ex.content.length > 420 ? '…' : ''}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-canvas border border-line rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-muted">
                Retrieving relevant PDF passages and verifying citations...
              </div>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 sm:p-4 border-t border-line bg-surface flex items-center gap-2.5"
        >
          <label htmlFor="rag-chat-input" className="sr-only">
            Ask a question from your PDF notes
          </label>
          <input
            id="rag-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question grounded in your LLM & RAG PDF..."
            className="flex-1 bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-muted/80 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            Ask PDF
          </button>
        </form>
      </div>
    </div>
  );
}
