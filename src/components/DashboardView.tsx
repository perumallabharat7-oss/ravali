import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileUp,
  MessageSquareText,
  Search,
} from 'lucide-react';
import type {
  DocumentStatusResponse,
  SearchResult,
  StudentProgressState,
} from '../shared/types';
import { searchNotes } from '../lib/api';

const HERO_IMG = '/src/assets/images/hero_rag_study_desk_1798107732282.jpg';

interface DashboardViewProps {
  status: DocumentStatusResponse;
  progress: StudentProgressState;
  onOpenModule: (moduleNumber: number, topicId?: string) => void;
  onNavigate: (view: 'dashboard' | 'modules' | 'notes' | 'assistant' | 'practice' | 'admin') => void;
  onOpenPdfPage: (pageNumber: number) => void;
  onAskPrompt: (prompt: string) => void;
}

export function DashboardView({
  status,
  progress,
  onOpenModule,
  onNavigate,
  onOpenPdfPage,
  onAskPrompt,
}: DashboardViewProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const completedCount = progress.completedTopicIds.length;
  const totalTopics = status.totalTopics;
  const progressPct =
    totalTopics > 0 ? Math.min(100, Math.round((completedCount / totalTopics) * 100)) : 0;

  const lastRecent = progress.recentTopics[0];
  const firstPopulatedModule = status.modules.find((m) => m.topicCount > 0);

  const handleContinue = () => {
    if (!status.hasDocument) {
      onNavigate('admin');
      return;
    }
    if (lastRecent) {
      onOpenModule(lastRecent.moduleNumber, lastRecent.topicId);
    } else if (firstPopulatedModule) {
      onOpenModule(firstPopulatedModule.number);
    } else {
      onNavigate('modules');
    }
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      return;
    }
    if (!status.hasDocument) {
      setSearchError('Upload your LLM & RAG PDF first to search inside the study notes.');
      return;
    }
    setSearchError('');
    setSearching(true);
    try {
      const data = await searchNotes(trimmed);
      setSearchResults(data.results);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const starterQuestions = [
    'What is an LLM?',
    'Explain tokenization.',
    'Explain the complete RAG workflow.',
    'What is Agentic RAG?',
  ];

  return (
    <div className="space-y-8">
      {/* Hero Split */}
      <section className="bg-surface rounded-2xl border border-line shadow-[0_2px_12px_rgba(41,41,41,0.04)] overflow-hidden">
        <div className="grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center gap-5">
            <p className="text-xs font-medium text-brand-700 tracking-wide">
              PDF-grounded learning workspace
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink leading-[1.15]">
              Welcome to LLM &amp; RAG Learning
            </h1>
            <p className="text-[15px] leading-relaxed text-muted max-w-[58ch]">
              {status.hasDocument && status.document
                ? `Studying exclusively from ${status.document.fileName} (${status.totalPages} pages indexed across 14 modules). Every explanation, quiz, flashcard, and interview answer cites original PDF pages.`
                : 'Upload your LLM_RAG_Complete_Student_Notes_Updated.pdf file once to organize all 14 modules, search verbatim notes, practice PDF-only quizzes, and ask page-cited questions.'}
            </p>

            {/* Primary CTA + Search */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleContinue}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] shadow-sm transition-all whitespace-nowrap shrink-0"
              >
                {status.hasDocument ? (
                  <>
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    Continue Learning
                  </>
                ) : (
                  <>
                    <FileUp className="w-4 h-4" aria-hidden="true" />
                    Upload Study PDF
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-ink bg-brand-100 hover:bg-brand-200 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="w-4 h-4 text-brand-700" aria-hidden="true" />
                AI PDF Assistant
              </button>

              {status.hasDocument && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-brand-800 bg-surface border border-line hover:border-brand-300 hover:bg-brand-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileUp className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  Upload PDF
                </button>
              )}
            </div>

            <form onSubmit={handleSearchSubmit} className="pt-2 max-w-xl">
              <label htmlFor="dashboard-search" className="sr-only">
                Search PDF Notes
              </label>
              <div className="flex items-center gap-2 bg-canvas border border-line rounded-xl px-3.5 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200 transition-all">
                <Search className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                <input
                  id="dashboard-search"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) {
                      setSearchResults(null);
                      setSearchError('');
                    }
                  }}
                  placeholder="Search PDF notes, definitions, or page headings..."
                  className="w-full bg-transparent text-sm text-ink placeholder:text-muted/80 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {searching ? 'Searching...' : 'Search'}
                </button>
              </div>
              {searchError && (
                <p className="mt-2 text-xs text-brand-800">{searchError}</p>
              )}
            </form>
          </div>

          <div className="lg:col-span-5 bg-brand-50 border-t lg:border-t-0 lg:border-l border-line flex items-center justify-center overflow-hidden min-h-[220px]">
            {!heroImgFailed ? (
              <img
                src={HERO_IMG}
                alt="Editorial illustration of PDF pages flowing through a structured retrieval pipeline"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-brand-800">
                  Source-grounded PDF learning
                </p>
                <p className="mt-1 text-xs text-muted">
                  Extract · Chunk · Embed · Cite
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Inline Search Results */}
      {searchResults !== null && (
        <section className="bg-surface rounded-2xl border border-line p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-lg font-semibold text-ink">
              Search Results ({searchResults.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchResults(null);
                setQuery('');
              }}
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              Clear search
            </button>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-sm text-muted">
              No matching passages were found in the uploaded PDF for "{query}".
            </p>
          ) : (
            <div className="divide-y divide-line">
              {searchResults.slice(0, 8).map((res, idx) => (
                <div
                  key={`${res.topicId}-${res.pageNumber}-${idx}`}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <button
                      type="button"
                      onClick={() => onOpenModule(res.moduleNumber, res.topicId)}
                      className="text-sm font-semibold text-ink hover:text-brand-700 text-left"
                    >
                      {res.heading}
                    </button>
                    <p className="text-xs text-muted">
                      Module {res.moduleNumber} · {res.moduleTitle} · Page {res.pageNumber}
                    </p>
                    <p className="text-sm text-muted leading-relaxed">{res.snippet}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPdfPage(res.pageNumber)}
                    className="text-xs font-mono font-medium text-brand-700 hover:underline whitespace-nowrap shrink-0 tabular-nums self-start"
                  >
                    Page {res.pageNumber}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Learning Metrics">
        <div className="bg-surface rounded-xl border border-line p-5">
          <p className="text-xs font-medium text-muted">Total Modules</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-ink tabular-nums">14</p>
          <p className="mt-1 text-xs text-muted">
            {status.hasDocument
              ? `${status.modules.filter((m) => m.topicCount > 0).length} matched from PDF`
              : 'Awaiting PDF upload'}
          </p>
        </div>

        <div className="bg-surface rounded-xl border border-line p-5">
          <p className="text-xs font-medium text-muted">Total Topics</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-ink tabular-nums">
            {totalTopics}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {status.hasDocument ? `${status.totalPages} PDF pages` : 'Extracted on upload'}
          </p>
        </div>

        <div className="bg-surface rounded-xl border border-line p-5">
          <p className="text-xs font-medium text-muted">Completed Topics</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-ink tabular-nums">
            {completedCount}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {progress.bookmarkedTopicIds.length} bookmarked
          </p>
        </div>

        <div className="bg-surface rounded-xl border border-line p-5">
          <p className="text-xs font-medium text-muted">Learning Progress</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-ink tabular-nums">
            {progressPct}%
          </p>
          <div className="mt-2 h-1.5 w-full bg-brand-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#FF8C00] to-[#E87500] rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Recently Viewed & AI Assistant Row */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface rounded-2xl border border-line p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-lg font-semibold text-ink">Recently Viewed Topics</h2>
            <button
              type="button"
              onClick={() => onNavigate('modules')}
              className="text-xs font-medium text-brand-700 hover:underline whitespace-nowrap shrink-0"
            >
              Browse all modules
            </button>
          </div>
          {progress.recentTopics.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted">
                {status.hasDocument
                  ? 'Select any module below to begin reading your PDF notes and track progress here.'
                  : 'Once your PDF is uploaded, recently studied topics and page references appear here.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {progress.recentTopics.slice(0, 5).map((item) => (
                <button
                  key={item.topicId}
                  type="button"
                  onClick={() => onOpenModule(item.moduleNumber, item.topicId)}
                  className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-brand-50/60 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{item.title}</p>
                    <p className="text-xs text-muted tabular-nums">
                      Module {item.moduleNumber} · Page {item.startPage}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-brand-600 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-surface rounded-2xl border border-line p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">AI PDF Assistant</h2>
            <p className="mt-1.5 text-sm text-muted leading-relaxed">
              Ask questions answered exclusively from your uploaded PDF with exact page references.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {starterQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onAskPrompt(q)}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg bg-canvas hover:bg-brand-100 border border-line hover:border-brand-200 text-sm text-ink transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate">{q}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-brand-600 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="text-xs font-semibold text-brand-700 hover:underline self-start"
          >
            Open full chat workspace →
          </button>
        </div>
      </section>

      {/* 14 Modules Overview Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-ink">14 PDF Learning Modules</h2>
            <p className="text-sm text-muted mt-0.5">
              {status.hasDocument
                ? 'Content is extracted directly from your uploaded PDF with original page citations.'
                : 'Syllabus structure ready — upload your PDF to populate each module directly from source pages.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('modules')}
            className="text-sm font-medium text-brand-700 hover:underline whitespace-nowrap shrink-0"
          >
            View all modules
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {status.modules.map((mod) => {
            const hasContent = mod.topicCount > 0;
            const pageLabel =
              mod.startPage && mod.endPage
                ? mod.startPage === mod.endPage
                  ? `p. ${mod.startPage}`
                  : `pp. ${mod.startPage}–${mod.endPage}`
                : 'No PDF pages yet';
            return (
              <button
                key={mod.number}
                type="button"
                onClick={() => (status.hasDocument ? onOpenModule(mod.number) : onNavigate('admin'))}
                className="group bg-surface rounded-xl border border-line hover:border-brand-300 hover:shadow-[0_4px_16px_rgba(255,140,0,0.08)] p-5 text-left transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <p className="text-xs font-mono text-muted tabular-nums">
                    Module {String(mod.number).padStart(2, '0')} ·{' '}
                    {hasContent ? `${mod.topicCount} topics · ${pageLabel}` : 'Awaiting PDF'}
                  </p>
                  <h3 className="text-[15px] font-semibold text-ink group-hover:text-brand-700 transition-colors leading-snug">
                    {mod.title}
                  </h3>
                </div>
                <div className="flex items-center justify-between text-xs font-medium text-brand-700">
                  <span>{hasContent ? 'Read notes' : status.hasDocument ? 'No pages mapped' : 'Upload PDF'}</span>
                  <ArrowRight
                    className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
