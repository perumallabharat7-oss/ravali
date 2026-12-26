import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import type { ChatMessage, DocumentStatusResponse } from '../shared/types';
import {
  askRagAssistant,
  deleteUploadedPdf,
  generateDefaultPdf,
  reindexEmbeddings,
  uploadPdfFile,
} from '../lib/api';
import { RichText } from './RichText';

interface AdminPdfViewProps {
  status: DocumentStatusResponse;
  messages: ChatMessage[];
  onUpdateMessages: (messages: ChatMessage[]) => void;
  onStatusChange: (next: DocumentStatusResponse) => void;
  onClearLocalProgress: () => void;
  onOpenPdfPage: (pageNumber: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminPdfView({
  status,
  messages,
  onUpdateMessages,
  onStatusChange,
  onClearLocalProgress,
  onOpenPdfPage,
}: AdminPdfViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const qaSectionRef = useRef<HTMLElement>(null);
  const questionInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generatingDefault, setGeneratingDefault] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // Inline Ask Your Question state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const [expandedExcerpts, setExpandedExcerpts] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (messages.length > 0 || asking) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, asking]);

  const focusQuestionArea = () => {
    setTimeout(() => {
      qaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      questionInputRef.current?.focus();
    }, 120);
  };

  const handleFile = async (file: File) => {
    setUploadError('');
    setUploadSuccess('');
    setAskError('');
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Please select a valid .pdf file.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setUploadError('PDF exceeds the 25 MB upload limit.');
      return;
    }

    setUploading(true);
    try {
      const next = await uploadPdfFile(file);
      onClearLocalProgress();
      onStatusChange(next);
      setQuestion('');
      if (next.document?.embeddingStatus === 'complete') {
        setUploadSuccess(
          `PDF uploaded successfully! "${next.document.fileName}" (${next.totalPages} pages, ${next.totalChunks} embedded chunks) is ready for your questions below.`
        );
      } else {
        setUploadSuccess(
          `PDF "${next.document?.fileName ?? file.name}" uploaded (${next.totalPages} pages extracted). Vector embedding needs retry (${next.document?.embeddingError ?? 'check API key/quota'}).`
        );
      }
      focusQuestionArea();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'PDF upload failed. Please try again.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleReindex = async () => {
    setUploadError('');
    setUploadSuccess('');
    setReindexing(true);
    try {
      const next = await reindexEmbeddings();
      onStatusChange(next);
      setUploadSuccess('Vector embeddings generated successfully for all PDF chunks.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Embedding generation failed.');
    } finally {
      setReindexing(false);
    }
  };

  const handleGenerateDefault = async () => {
    setUploadError('');
    setUploadSuccess('');
    setAskError('');
    setGeneratingDefault(true);
    try {
      const next = await generateDefaultPdf();
      onClearLocalProgress();
      onStatusChange(next);
      setQuestion('');
      if (next.document?.embeddingStatus === 'complete') {
        setUploadSuccess(
          `PDF uploaded successfully! "${next.document.fileName}" (${next.totalPages} pages, ${next.totalChunks} embedded chunks) is ready for your questions below.`
        );
      } else {
        setUploadSuccess(
          `Generated "${next.document?.fileName ?? 'study PDF'}" (${next.totalPages} pages). Vector embedding needs retry: ${next.document?.embeddingError ?? 'check API key/quota'}.`
        );
      }
      focusQuestionArea();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to generate the study PDF.');
    } finally {
      setGeneratingDefault(false);
    }
  };

  const handleDelete = async () => {
    setUploadError('');
    setUploadSuccess('');
    setAskError('');
    setQuestion('');
    setRemoving(true);
    try {
      const next = await deleteUploadedPdf();
      onClearLocalProgress();
      onStatusChange(next);
      setUploadSuccess('Active PDF and derived indexes have been removed.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to remove PDF.');
    } finally {
      setRemoving(false);
    }
  };

  const handleSubmitQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!status.hasDocument || asking) return;
    const trimmed = question.trim();
    if (!trimmed) {
      setAskError('Please type a question about your uploaded PDF.');
      return;
    }

    setAskError('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    onUpdateMessages(nextHistory);
    setQuestion('');
    setAsking(true);

    try {
      const res = await askRagAssistant(trimmed);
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
      const message =
        err instanceof Error ? err.message : 'Unable to generate an answer from your PDF right now.';
      setAskError(message);
      onUpdateMessages([
        ...nextHistory,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: '',
          error: message,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleClearQuestion = () => {
    setQuestion('');
    setAskError('');
    questionInputRef.current?.focus();
  };

  const hasDoc = status.hasDocument && status.document !== null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">Upload PDF &amp; Ask Questions</h1>
        <p className="mt-1 text-sm text-muted">
          Upload your study PDF below. Immediately after uploading, ask questions and receive
          accurate answers grounded exclusively in your PDF with exact page numbers.
        </p>
      </div>

      {/* 1. PDF UPLOAD SECTION */}
      <section className="space-y-4" aria-label="PDF Upload Section">
        {uploadError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FFF0E8] border border-[#F5C2A3] text-sm text-[#A63A00]"
          >
            {uploadError}
          </div>
        )}

        {uploadSuccess && (
          <div
            role="status"
            className="p-4 rounded-xl bg-brand-50 border border-brand-200 text-sm text-ink flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{uploadSuccess}</span>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`bg-surface rounded-2xl border-2 border-dashed p-7 sm:p-9 text-center transition-colors ${
            dragging ? 'border-brand-500 bg-brand-50' : 'border-[#DFD5C8]'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center mx-auto mb-3.5">
            <FileUp className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-ink">
            {uploading
              ? 'Uploading, extracting PDF pages, and indexing...'
              : hasDoc
              ? 'Upload a Different PDF'
              : 'Upload Your Study PDF'}
          </h2>
          <p className="mt-1.5 text-sm text-muted max-w-lg mx-auto">
            {hasDoc
              ? 'Select a new .pdf file to replace the active document, or ask questions about your uploaded PDF directly below.'
              : 'Drag and drop a text-based .pdf file here (max 25 MB), or click Upload PDF to browse from your device.'}
          </p>

          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={uploading || generatingDefault}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-55 transition-all"
            >
              <FileUp className="w-4 h-4" aria-hidden="true" />
              {uploading ? 'Processing PDF...' : 'Upload PDF'}
            </button>
            {!hasDoc && (
              <button
                type="button"
                disabled={uploading || generatingDefault}
                onClick={handleGenerateDefault}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-brand-800 bg-brand-100 hover:bg-brand-200 disabled:opacity-55 transition-colors"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                {generatingDefault ? 'Generating 30-page PDF...' : 'Generate 14-Module Study PDF'}
              </button>
            )}
          </div>
        </div>

        {/* Uploaded PDF Status Bar (shown only after PDF upload) */}
        {hasDoc && status.document && (
          <div className="bg-surface rounded-2xl border border-line p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-brand-700">
                  Uploaded Successfully · Ready for Q&amp;A
                </p>
                <p className="text-base font-bold text-ink truncate">{status.document.fileName}</p>
                <p className="text-xs text-muted font-mono tabular-nums">
                  {status.document.pageCount} pages · {formatBytes(status.document.fileSizeBytes)} ·{' '}
                  {status.document.embeddedChunkCount}/{status.document.chunkCount} embedded chunks
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenPdfPage(1)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-brand-100 text-brand-800 hover:bg-brand-200 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                View PDF
              </button>
              <a
                href="/api/pdf/file?download=1"
                download={status.document.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-line text-ink hover:bg-black/3 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download
              </a>
              {status.document.embeddingStatus !== 'complete' && (
                <button
                  type="button"
                  disabled={reindexing}
                  onClick={handleReindex}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-line text-ink hover:bg-brand-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  {reindexing ? 'Embedding...' : 'Retry Embeddings'}
                </button>
              )}
              <button
                type="button"
                disabled={removing}
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#A63A00] border border-[#F5C2A3] hover:bg-[#FFF0E8] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                {removing ? 'Removing...' : 'Remove PDF'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. ASK YOUR QUESTION SECTION (automatically visible after successful PDF upload) */}
      {hasDoc && status.document && (
        <section
          ref={qaSectionRef}
          aria-label="Ask Your Question"
          className="bg-surface rounded-2xl border border-line shadow-[0_2px_12px_rgba(41,41,41,0.04)] overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-line bg-brand-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-ink">Ask Your Question</h2>
              <p className="text-xs text-muted mt-0.5">
                Answers are generated strictly from{' '}
                <span className="font-mono text-ink">{status.document.fileName}</span> with source
                page numbers.
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateMessages([]);
                  setAskError('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted bg-surface border border-line hover:text-ink transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear History
              </button>
            )}
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Visible Question Form (always visible after PDF upload) */}
            <form onSubmit={handleSubmitQuestion} className="space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <label htmlFor="pdf-inline-question" className="sr-only">
                  Ask Your Question
                </label>
                <input
                  ref={questionInputRef}
                  id="pdf-inline-question"
                  type="text"
                  value={question}
                  onChange={(e) => {
                    setQuestion(e.target.value);
                    if (askError) setAskError('');
                  }}
                  disabled={!hasDoc || asking}
                  placeholder="Type your question about the uploaded PDF..."
                  className="flex-1 bg-canvas border border-line rounded-xl px-4 py-3 text-sm text-ink placeholder:text-muted/80 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 disabled:opacity-60 transition-all"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={!hasDoc || asking || !question.trim()}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Submit Question
                  </button>
                  <button
                    type="button"
                    disabled={asking || (!question && !askError)}
                    onClick={handleClearQuestion}
                    className="px-4 py-3 rounded-xl text-sm font-medium text-ink bg-canvas border border-line hover:bg-brand-50 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {askError && (
                <p role="alert" className="text-xs text-[#A63A00]">
                  {askError}
                </p>
              )}
            </form>

            {/* Chat-style Q&A Answer Display Section */}
            <div className="border-t border-line pt-5 space-y-4 max-h-[480px] overflow-y-auto soft-scroll pr-1">
              {messages.length === 0 && !asking ? (
                <p className="text-sm text-muted text-center py-6">
                  Type a question above and click <strong>Submit Question</strong> to get an answer
                  directly from your uploaded PDF.
                </p>
              ) : (
                messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] sm:max-w-[72%] bg-gradient-to-r from-[#FF8C00] to-[#E87500] text-white rounded-2xl rounded-br-sm px-4 py-3 text-sm leading-relaxed">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const excerptsOpen = Boolean(expandedExcerpts[msg.id]);
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="w-full max-w-[94%] sm:max-w-[84%] bg-canvas border border-line rounded-2xl rounded-bl-sm p-4 sm:p-5 space-y-3">
                        {msg.error ? (
                          <p className="text-sm text-[#A63A00] leading-relaxed">
                            <strong className="font-semibold">Error: </strong>
                            {msg.error}
                          </p>
                        ) : (
                          <>
                            <RichText text={msg.content} onOpenPage={onOpenPdfPage} />

                            {msg.foundInPdf && msg.sourcePages && msg.sourcePages.length > 0 && (
                              <div className="pt-3 border-t border-line flex flex-wrap items-center gap-2">
                                <span className="text-xs font-medium text-muted">
                                  PDF Page Number:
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
                                    : `View ${msg.excerpts.length} retrieved PDF excerpts`}
                                </button>
                                {excerptsOpen && (
                                  <div className="mt-2.5 space-y-2">
                                    {msg.excerpts.map((ex) => (
                                      <div
                                        key={ex.chunkId}
                                        className="p-3 rounded-lg bg-surface border border-line text-xs space-y-1"
                                      >
                                        <div className="flex items-center justify-between gap-2 text-muted font-mono tabular-nums">
                                          <span>
                                            Page {ex.pageNumber} · Module {ex.moduleNumber}
                                          </span>
                                          <span>Score {Math.round(ex.score * 100)}%</span>
                                        </div>
                                        <p className="text-ink leading-relaxed whitespace-pre-wrap">
                                          {ex.content.slice(0, 380)}
                                          {ex.content.length > 380 ? '…' : ''}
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

              {asking && (
                <div className="flex justify-start" role="status" aria-live="polite">
                  <div className="bg-canvas border border-line rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-muted flex items-center gap-2.5">
                    <span className="inline-block w-3.5 h-3.5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                    <span>Retrieving relevant PDF passages and generating your answer...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          </div>
        </section>
      )}

      {/* 3. Active Document Details & 14-Module Mapping (shown only after PDF upload) */}
      {hasDoc && status.document && (
        <section className="bg-surface rounded-2xl border border-line p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-muted">Original Pages</p>
              <p className="mt-1 text-xl font-bold text-ink tabular-nums">
                {status.document.pageCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Topics Grouped</p>
              <p className="mt-1 text-xl font-bold text-ink tabular-nums">
                {status.document.topicCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Indexed Chunks</p>
              <p className="mt-1 text-xl font-bold text-ink tabular-nums">
                {status.document.chunkCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Vector Embeddings</p>
              <p className="mt-1 text-xl font-bold text-ink tabular-nums">
                {status.document.embeddedChunkCount}/{status.document.chunkCount}
              </p>
            </div>
          </div>

          {status.document.embeddingError && (
            <div className="p-3.5 rounded-lg bg-[#FFF0E8] border border-[#F5C2A3] text-xs text-[#A63A00]">
              Embedding note: {status.document.embeddingError}
            </div>
          )}

          <div className="pt-4 border-t border-line overflow-x-auto">
            <h3 className="text-sm font-semibold text-ink mb-3">14-Module Mapping Breakdown</h3>
            <table className="w-full text-left text-sm min-w-[540px]">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-2 pr-3 font-medium">Module</th>
                  <th className="py-2 px-3 font-medium">Topics</th>
                  <th className="py-2 px-3 font-medium">Chunks</th>
                  <th className="py-2 pl-3 font-medium text-right">Source Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {status.modules.map((mod) => (
                  <tr key={mod.number}>
                    <td className="py-2.5 pr-3 font-medium text-ink">
                      {String(mod.number).padStart(2, '0')}. {mod.title}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-muted tabular-nums">
                      {mod.topicCount}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-muted tabular-nums">
                      {mod.chunkCount}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono text-xs text-muted tabular-nums">
                      {mod.startPage && mod.endPage ? (
                        <button
                          type="button"
                          onClick={() => onOpenPdfPage(mod.startPage!)}
                          className="text-brand-700 hover:underline"
                        >
                          {mod.startPage === mod.endPage
                            ? `p. ${mod.startPage}`
                            : `pp. ${mod.startPage}–${mod.endPage}`}
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
