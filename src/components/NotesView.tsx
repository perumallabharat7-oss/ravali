import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  FileUp,
  Menu,
  Search,
  X,
} from 'lucide-react';
import type {
  DocumentStatusResponse,
  ExtractedTopic,
  ModuleDefinition,
  StudentProgressState,
} from '../shared/types';
import { fetchModuleNotes } from '../lib/api';
import { RichText } from './RichText';

const EMPTY_IMG = '/src/assets/images/empty_pdf_upload_guide_1798107735888.jpg';

interface NotesViewProps {
  status: DocumentStatusResponse;
  moduleNumber: number;
  selectedTopicId?: string;
  progress: StudentProgressState;
  onSelectModule: (moduleNumber: number) => void;
  onSelectTopic: (topic: ExtractedTopic) => void;
  onToggleComplete: (topicId: string) => void;
  onToggleBookmark: (topicId: string) => void;
  onOpenPdfPage: (pageNumber: number) => void;
  onGoToAdmin: () => void;
}

export function NotesView({
  status,
  moduleNumber,
  selectedTopicId,
  progress,
  onSelectModule,
  onSelectTopic,
  onToggleComplete,
  onToggleBookmark,
  onOpenPdfPage,
  onGoToAdmin,
}: NotesViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [moduleDef, setModuleDef] = useState<ModuleDefinition | null>(null);
  const [topics, setTopics] = useState<ExtractedTopic[]>([]);
  const [activeTopicId, setActiveTopicId] = useState<string>('');
  const [localFilter, setLocalFilter] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [emptyImgFailed, setEmptyImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetchModuleNotes(moduleNumber);
        if (!active) return;
        setModuleDef(res.module);
        setTopics(res.topics);
        const preferred =
          res.topics.find((t) => t.id === selectedTopicId) ?? res.topics[0] ?? null;
        setActiveTopicId(preferred?.id ?? '');
        if (preferred) onSelectTopic(preferred);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load module notes.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleNumber, status.hasDocument]);

  useEffect(() => {
    if (selectedTopicId && topics.some((t) => t.id === selectedTopicId)) {
      setActiveTopicId(selectedTopicId);
    }
  }, [selectedTopicId, topics]);

  if (!status.hasDocument) {
    return (
      <div className="bg-surface rounded-2xl border border-line p-8 sm:p-12 text-center max-w-2xl mx-auto">
        {!emptyImgFailed && (
          <img
            src={EMPTY_IMG}
            alt="Open study textbook awaiting PDF upload"
            referrerPolicy="no-referrer"
            onError={() => setEmptyImgFailed(true)}
            className="w-56 h-42 object-cover rounded-xl mx-auto mb-6 border border-line"
          />
        )}
        <h1 className="text-2xl font-bold text-ink">No PDF Notes Uploaded Yet</h1>
        <p className="mt-2 text-sm text-muted max-w-md mx-auto leading-relaxed">
          To preserve strict PDF-only accuracy, notes are never invented or mocked. Upload{' '}
          <span className="font-mono text-xs text-ink">
            LLM_RAG_Complete_Student_Notes_Updated.pdf
          </span>{' '}
          to view verbatim topics and page citations.
        </p>
        <button
          type="button"
          onClick={onGoToAdmin}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] transition-all"
        >
          <FileUp className="w-4 h-4" aria-hidden="true" />
          Go to PDF Admin
        </button>
      </div>
    );
  }

  const activeIdx = topics.findIndex((t) => t.id === activeTopicId);
  const activeTopic = activeIdx >= 0 ? topics[activeIdx] : topics[0] ?? null;
  const prevTopic = activeIdx > 0 ? topics[activeIdx - 1] : null;
  const nextTopic = activeIdx >= 0 && activeIdx < topics.length - 1 ? topics[activeIdx + 1] : null;

  const isCompleted = activeTopic ? progress.completedTopicIds.includes(activeTopic.id) : false;
  const isBookmarked = activeTopic ? progress.bookmarkedTopicIds.includes(activeTopic.id) : false;

  const handleChooseTopic = (t: ExtractedTopic) => {
    setActiveTopicId(t.id);
    onSelectTopic(t);
    setMobileDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-muted mb-2">Modules</p>
        <select
          aria-label="Select module"
          value={moduleNumber}
          onChange={(e) => onSelectModule(Number(e.target.value))}
          className="w-full px-3 py-2 rounded-lg border border-line bg-canvas text-sm text-ink focus:outline-none focus:border-brand-500"
        >
          {status.modules.map((m) => (
            <option key={m.number} value={m.number}>
              {String(m.number).padStart(2, '0')}. {m.shortTitle} ({m.topicCount})
            </option>
          ))}
        </select>
      </div>

      <div>
        <p className="text-xs font-medium text-muted mb-2">Topics in Module {moduleNumber}</p>
        {topics.length === 0 ? (
          <p className="text-xs text-muted py-2">No PDF pages mapped to this module.</p>
        ) : (
          <nav className="space-y-1 max-h-[55vh] overflow-y-auto soft-scroll pr-1">
            {topics.map((t) => {
              const selected = activeTopic?.id === t.id;
              const done = progress.completedTopicIds.includes(t.id);
              const saved = progress.bookmarkedTopicIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleChooseTopic(t)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-start gap-2 ${
                    selected
                      ? 'bg-brand-100 text-brand-800 font-medium'
                      : 'text-ink hover:bg-black/4'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-brand-600" aria-hidden="true" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-muted/40" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug line-clamp-2">{t.title}</span>
                    <span className="text-[11px] font-mono text-muted tabular-nums">
                      p. {t.startPage}
                      {t.endPage !== t.startPage ? `–${t.endPage}` : ''}
                      {saved ? ' · Saved' : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden p-2 rounded-lg border border-line bg-surface text-ink"
            aria-label="Open module topic list"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-mono text-muted tabular-nums">
              Module {String(moduleNumber).padStart(2, '0')} · Verbatim PDF Notes
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-ink truncate">
              {moduleDef?.title ?? `Module ${moduleNumber}`}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-surface border border-line rounded-lg px-2.5 py-1.5">
            <Search className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder="Highlight term..."
              className="w-32 sm:w-40 bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenPdfPage(activeTopic?.startPage ?? 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-brand-700 bg-brand-100 hover:bg-brand-200 transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            View Original PDF
          </button>
          <a
            href="/api/pdf/file?download=1"
            download={status.document?.fileName ?? 'notes.pdf'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-ink bg-surface border border-line hover:bg-black/3 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download
          </a>
        </div>
      </div>

      {/* Main 2-column reading workspace */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <aside className="hidden lg:block lg:col-span-3 bg-surface rounded-2xl border border-line p-4 sticky top-20">
          {sidebarContent}
        </aside>

        {/* Mobile drawer */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-black/40 flex"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <div
              className="w-80 max-w-[85vw] bg-surface h-full p-5 overflow-y-auto shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <span className="font-semibold text-ink">Module Topics</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink"
                  aria-label="Close topic list"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              {sidebarContent}
            </div>
          </div>
        )}

        <article className="lg:col-span-9 bg-surface rounded-2xl border border-line p-6 sm:p-8 min-h-[420px]">
          {loading ? (
            <div className="py-16 text-center text-sm text-muted">Loading extracted PDF notes...</div>
          ) : error ? (
            <div className="py-12 text-center text-sm text-brand-800">{error}</div>
          ) : !activeTopic ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-muted">
                No pages from your uploaded PDF were mapped to Module {moduleNumber}.
              </p>
              <div className="flex items-center justify-center gap-3">
                {moduleNumber > 1 && (
                  <button
                    type="button"
                    onClick={() => onSelectModule(moduleNumber - 1)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-brand-100 text-brand-700"
                  >
                    Previous Module
                  </button>
                )}
                {moduleNumber < 14 && (
                  <button
                    type="button"
                    onClick={() => onSelectModule(moduleNumber + 1)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-brand-100 text-brand-700"
                  >
                    Next Module
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <header className="pb-5 border-b border-line flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-mono text-muted tabular-nums">
                    Source: {status.document?.fileName} · Original PDF{' '}
                    {activeTopic.startPage === activeTopic.endPage
                      ? `Page ${activeTopic.startPage}`
                      : `Pages ${activeTopic.startPage}–${activeTopic.endPage}`}
                  </p>
                  <h2 className="text-2xl font-bold text-ink leading-tight">{activeTopic.title}</h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(activeTopic.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      isBookmarked
                        ? 'bg-brand-100 border-brand-200 text-brand-800'
                        : 'bg-surface border-line text-muted hover:text-ink'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-brand-600 text-brand-600' : ''}`}
                      aria-hidden="true"
                    />
                    {isBookmarked ? 'Bookmarked' : 'Bookmark'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleComplete(activeTopic.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isCompleted
                        ? 'bg-brand-600 text-white hover:bg-brand-700'
                        : 'bg-brand-100 text-brand-800 hover:bg-brand-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {isCompleted ? 'Completed' : 'Mark Completed'}
                  </button>
                </div>
              </header>

              <div className="prose-area">
                <RichText
                  text={activeTopic.content}
                  onOpenPage={onOpenPdfPage}
                  highlightQuery={localFilter}
                />
              </div>

              {/* Prev / Next Navigation */}
              <footer className="pt-6 border-t border-line flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={!prevTopic && moduleNumber <= 1}
                  onClick={() => {
                    if (prevTopic) {
                      handleChooseTopic(prevTopic);
                    } else if (moduleNumber > 1) {
                      onSelectModule(moduleNumber - 1);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-brand-50 disabled:opacity-40 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  {prevTopic ? 'Previous Topic' : 'Previous Module'}
                </button>

                <button
                  type="button"
                  disabled={!nextTopic && moduleNumber >= 14}
                  onClick={() => {
                    if (nextTopic) {
                      handleChooseTopic(nextTopic);
                    } else if (moduleNumber < 14) {
                      onSelectModule(moduleNumber + 1);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] disabled:opacity-40 transition-all"
                >
                  {nextTopic ? 'Next Topic' : 'Next Module'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </footer>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
