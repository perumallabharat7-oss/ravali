/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type {
  ChatMessage,
  DocumentStatusResponse,
  ExtractedTopic,
  StudentProgressState,
} from './shared/types';
import { fetchStatus } from './lib/api';
import {
  clearProgress,
  loadChatHistory,
  loadProgress,
  saveChatHistory,
  saveProgress,
} from './lib/progress';
import { DashboardView } from './components/DashboardView';
import { ModulesView } from './components/ModulesView';
import { NotesView } from './components/NotesView';
import { AssistantView } from './components/AssistantView';
import { PracticeView } from './components/PracticeView';
import { AdminPdfView } from './components/AdminPdfView';
import { PdfViewerModal } from './components/PdfViewerModal';

type ViewName = 'dashboard' | 'modules' | 'notes' | 'assistant' | 'practice' | 'admin';

const INITIAL_STATUS: DocumentStatusResponse = {
  hasDocument: false,
  document: null,
  modules: [],
  totalTopics: 0,
  totalPages: 0,
  totalChunks: 0,
  recentAttempts: [],
};

export default function App() {
  const [view, setView] = useState<ViewName>('dashboard');
  const [status, setStatus] = useState<DocumentStatusResponse>(INITIAL_STATUS);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [activeModule, setActiveModule] = useState(1);
  const [selectedTopicId, setSelectedTopicId] = useState<string | undefined>(undefined);
  const [progress, setProgress] = useState<StudentProgressState>(() => loadProgress());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChatHistory());
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pdfModalPage, setPdfModalPage] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    fetchStatus()
      .then((data) => setStatus(data))
      .catch(() => {})
      .finally(() => setLoadingStatus(false));
  }, []);

  const updateProgress = (updater: (prev: StudentProgressState) => StudentProgressState) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  };

  const handleUpdateMessages = (next: ChatMessage[]) => {
    setMessages(next);
    saveChatHistory(next);
  };

  const handleOpenModule = (moduleNumber: number, topicId?: string) => {
    setActiveModule(moduleNumber);
    setSelectedTopicId(topicId);
    setView('notes');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTopic = (topic: ExtractedTopic) => {
    updateProgress((prev) => {
      const filtered = prev.recentTopics.filter((r) => r.topicId !== topic.id);
      return {
        ...prev,
        recentTopics: [
          {
            topicId: topic.id,
            moduleNumber: topic.moduleNumber,
            title: topic.title,
            startPage: topic.startPage,
            viewedAt: new Date().toISOString(),
          },
          ...filtered,
        ].slice(0, 10),
      };
    });
  };

  const handleToggleComplete = (topicId: string) => {
    updateProgress((prev) => {
      const exists = prev.completedTopicIds.includes(topicId);
      return {
        ...prev,
        completedTopicIds: exists
          ? prev.completedTopicIds.filter((id) => id !== topicId)
          : [...prev.completedTopicIds, topicId],
      };
    });
  };

  const handleToggleBookmark = (topicId: string) => {
    updateProgress((prev) => {
      const exists = prev.bookmarkedTopicIds.includes(topicId);
      return {
        ...prev,
        bookmarkedTopicIds: exists
          ? prev.bookmarkedTopicIds.filter((id) => id !== topicId)
          : [...prev.bookmarkedTopicIds, topicId],
      };
    });
  };

  const handleToggleKnownCard = (cardId: string) => {
    updateProgress((prev) => {
      const exists = prev.knownFlashcardIds.includes(cardId);
      return {
        ...prev,
        knownFlashcardIds: exists
          ? prev.knownFlashcardIds.filter((id) => id !== cardId)
          : [...prev.knownFlashcardIds, cardId],
      };
    });
  };

  const handleClearLocalProgress = () => {
    clearProgress();
    setProgress({
      completedTopicIds: [],
      bookmarkedTopicIds: [],
      recentTopics: [],
      knownFlashcardIds: [],
    });
    setMessages([]);
  };

  const handleNavigate = (next: ViewName) => {
    setView(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAskPrompt = (prompt: string) => {
    setPendingPrompt(prompt);
    setView('assistant');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{ id: ViewName; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'modules', label: 'Modules' },
    { id: 'notes', label: 'Notes' },
    { id: 'assistant', label: 'Assistant' },
    { id: 'practice', label: 'Practice' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Orange 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-[#E87500] to-[#FF8C00] text-white shadow-sm">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-white"
          >
            LLM &amp; RAG Notes
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium" aria-label="Primary">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-opacity border-b-2 ${
                    active
                      ? 'border-white text-white'
                      : 'border-transparent text-white/85 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action + mobile menu trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg text-xs font-semibold bg-white text-[#C45E00] hover:bg-brand-100 transition-colors whitespace-nowrap shrink-0"
            >
              Upload PDF
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="md:hidden p-2 rounded-lg text-white hover:bg-white/15"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <nav
            className="md:hidden bg-[#D96D00] border-t border-white/15 px-4 py-3 flex flex-col gap-1"
            aria-label="Mobile Navigation"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                  view === item.id ? 'bg-white/20 text-white' : 'text-white/90'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="mt-1 text-left px-3 py-2.5 rounded-lg text-sm font-semibold bg-white text-[#C45E00]"
            >
              Upload PDF
            </button>
          </nav>
        )}
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
        {loadingStatus ? (
          <div className="py-20 text-center text-sm text-muted">
            Loading study workspace...
          </div>
        ) : (
          <>
            {view === 'dashboard' && (
              <DashboardView
                status={status}
                progress={progress}
                onOpenModule={handleOpenModule}
                onNavigate={handleNavigate}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
                onAskPrompt={handleAskPrompt}
              />
            )}
            {view === 'modules' && (
              <ModulesView
                status={status}
                progress={progress}
                onOpenModule={handleOpenModule}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
                onGoToAdmin={() => handleNavigate('admin')}
              />
            )}
            {view === 'notes' && (
              <NotesView
                status={status}
                moduleNumber={activeModule}
                selectedTopicId={selectedTopicId}
                progress={progress}
                onSelectModule={(m) => {
                  setActiveModule(m);
                  setSelectedTopicId(undefined);
                }}
                onSelectTopic={handleSelectTopic}
                onToggleComplete={handleToggleComplete}
                onToggleBookmark={handleToggleBookmark}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
                onGoToAdmin={() => handleNavigate('admin')}
              />
            )}
            {view === 'assistant' && (
              <AssistantView
                status={status}
                messages={messages}
                pendingPrompt={pendingPrompt}
                onClearPendingPrompt={() => setPendingPrompt(null)}
                onUpdateMessages={handleUpdateMessages}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
                onGoToAdmin={() => handleNavigate('admin')}
              />
            )}
            {view === 'practice' && (
              <PracticeView
                status={status}
                initialModule={activeModule}
                progress={progress}
                onToggleKnownCard={handleToggleKnownCard}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
                onGoToAdmin={() => handleNavigate('admin')}
              />
            )}
            {view === 'admin' && (
              <AdminPdfView
                status={status}
                messages={messages}
                onUpdateMessages={handleUpdateMessages}
                onStatusChange={(next) => setStatus(next)}
                onClearLocalProgress={handleClearLocalProgress}
                onOpenPdfPage={(p) => setPdfModalPage(p)}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-line bg-surface mt-8">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span>LLM &amp; RAG Complete Student Learning Notes</span>
          <span>
            {status.hasDocument && status.document
              ? `Grounded exclusively in ${status.document.fileName}`
              : 'Upload your study notes PDF to enable grounded learning'}
          </span>
        </div>
      </footer>

      {/* Original PDF Page Viewer Modal */}
      <PdfViewerModal
        isOpen={pdfModalPage !== null && status.hasDocument}
        pageNumber={pdfModalPage ?? 1}
        fileName={status.document?.fileName ?? 'notes.pdf'}
        onClose={() => setPdfModalPage(null)}
      />
    </div>
  );
}
