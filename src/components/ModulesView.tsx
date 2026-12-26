import { useState, type FormEvent } from 'react';
import { ArrowRight, Bookmark, FileUp, Search } from 'lucide-react';
import type {
  DocumentStatusResponse,
  SearchResult,
  StudentProgressState,
} from '../shared/types';
import { searchNotes } from '../lib/api';

interface ModulesViewProps {
  status: DocumentStatusResponse;
  progress: StudentProgressState;
  onOpenModule: (moduleNumber: number, topicId?: string) => void;
  onOpenPdfPage: (pageNumber: number) => void;
  onGoToAdmin: () => void;
}

type ModuleFilter = 'all' | 'populated' | 'bookmarked';

export function ModulesView({
  status,
  progress,
  onOpenModule,
  onOpenPdfPage,
  onGoToAdmin,
}: ModulesViewProps) {
  const [filter, setFilter] = useState<ModuleFilter>('all');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    if (!status.hasDocument) return;
    setSearching(true);
    try {
      const data = await searchNotes(q);
      setSearchResults(data.results);
    } finally {
      setSearching(false);
    }
  };

  const bookmarkedModuleSet = new Set<number>();
  for (const r of progress.recentTopics) {
    if (progress.bookmarkedTopicIds.includes(r.topicId)) {
      bookmarkedModuleSet.add(r.moduleNumber);
    }
  }

  const filteredModules = status.modules.filter((mod) => {
    if (filter === 'populated') return mod.topicCount > 0;
    if (filter === 'bookmarked') return bookmarkedModuleSet.has(mod.number);
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">PDF Learning Modules</h1>
          <p className="mt-1 text-sm text-muted">
            All 14 modules mapped directly from your uploaded LLM &amp; RAG Student Notes PDF.
          </p>
        </div>

        <form onSubmit={handleSearch} className="w-full md:w-96">
          <div className="flex items-center gap-2 bg-surface border border-line rounded-xl px-3.5 py-2 focus-within:border-brand-500">
            <Search className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value.trim()) setSearchResults(null);
              }}
              placeholder="Search inside PDF notes..."
              className="w-full bg-transparent text-sm text-ink placeholder:text-muted/80 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!status.hasDocument || searching}
              className="text-xs font-semibold text-brand-700 hover:underline disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {searching ? '...' : 'Find'}
            </button>
          </div>
        </form>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F1ECE6] rounded-lg">
          {([
            ['all', 'All 14 Modules'],
            ['populated', 'With PDF Pages'],
            ['bookmarked', 'Bookmarked'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!status.hasDocument && (
          <button
            type="button"
            onClick={onGoToAdmin}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C00] to-[#E87500] hover:from-[#E87500] hover:to-[#C45E00] transition-all whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
            Upload PDF to Populate
          </button>
        )}
      </div>

      {/* Search Results */}
      {searchResults !== null && (
        <div className="bg-surface rounded-2xl border border-line p-6">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="text-base font-semibold text-ink">
              Matches for "{query}" ({searchResults.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchResults(null);
                setQuery('');
              }}
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              Clear
            </button>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-sm text-muted">
              No passages found in the uploaded PDF for "{query}".
            </p>
          ) : (
            <div className="divide-y divide-line">
              {searchResults.map((res, idx) => (
                <div
                  key={`${res.topicId}-${res.pageNumber}-${idx}`}
                  className="py-3 flex items-start justify-between gap-4"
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
                      Module {res.moduleNumber} · {res.moduleTitle}
                    </p>
                    <p className="text-sm text-muted">{res.snippet}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPdfPage(res.pageNumber)}
                    className="text-xs font-mono font-medium text-brand-700 hover:underline shrink-0 tabular-nums"
                  >
                    Page {res.pageNumber}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Module Cards List */}
      {filteredModules.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-line p-10 text-center">
          <p className="text-sm text-muted">
            {filter === 'bookmarked'
              ? 'You have not bookmarked any topics yet.'
              : 'No modules match this filter yet. Upload your PDF in PDF Admin.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredModules.map((mod) => {
            const pageLabel =
              mod.startPage && mod.endPage
                ? mod.startPage === mod.endPage
                  ? `Page ${mod.startPage}`
                  : `Pages ${mod.startPage}–${mod.endPage}`
                : 'Awaiting PDF';
            return (
              <div
                key={mod.number}
                className="bg-surface rounded-xl border border-line p-5 flex flex-col justify-between gap-4 hover:border-brand-300 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-muted tabular-nums">
                      Module {String(mod.number).padStart(2, '0')} · {mod.topicCount} topics ·{' '}
                      {pageLabel}
                    </span>
                    {bookmarkedModuleSet.has(mod.number) && (
                      <Bookmark className="w-3.5 h-3.5 text-brand-600 fill-brand-500" aria-hidden="true" />
                    )}
                  </div>
                  <h2 className="text-lg font-semibold text-ink leading-snug">{mod.title}</h2>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-line">
                  <span className="text-xs text-muted tabular-nums">
                    {mod.chunkCount > 0
                      ? `${mod.chunkCount} indexed chunks`
                      : 'No indexed text yet'}
                  </span>
                  <button
                    type="button"
                    onClick={() => (status.hasDocument ? onOpenModule(mod.number) : onGoToAdmin())}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800 whitespace-nowrap shrink-0"
                  >
                    {status.hasDocument ? 'Open Notes' : 'Upload PDF'}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
