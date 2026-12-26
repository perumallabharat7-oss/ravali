import type { ChatMessage, StudentProgressState } from '../shared/types';

const PROGRESS_KEY = 'llm_rag_student_progress_v1';
const CHAT_KEY = 'llm_rag_chat_history_v1';

export const DEFAULT_PROGRESS: StudentProgressState = {
  completedTopicIds: [],
  bookmarkedTopicIds: [],
  recentTopics: [],
  knownFlashcardIds: [],
};

export function loadProgress(): StudentProgressState {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<StudentProgressState>;
    return {
      completedTopicIds: Array.isArray(parsed.completedTopicIds) ? parsed.completedTopicIds : [],
      bookmarkedTopicIds: Array.isArray(parsed.bookmarkedTopicIds) ? parsed.bookmarkedTopicIds : [],
      recentTopics: Array.isArray(parsed.recentTopics) ? parsed.recentTopics : [],
      knownFlashcardIds: Array.isArray(parsed.knownFlashcardIds) ? parsed.knownFlashcardIds : [],
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(state: StudentProgressState): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(CHAT_KEY);
  } catch {
    // Ignore
  }
}

export function loadChatHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

export function saveChatHistory(messages: ChatMessage[]): void {
  try {
    localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-60)));
  } catch {
    // Ignore
  }
}
