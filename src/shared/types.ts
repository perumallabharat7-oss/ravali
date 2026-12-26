export const NOT_FOUND_MESSAGE =
  'Sorry, this information is not available in your uploaded PDF.';

export const CLARIFICATION_MESSAGE =
  'Could you please clarify your question? Let me know the specific topic, term, or concept from the uploaded PDF that you would like me to explain.';

export const STRICT_SYSTEM_PROMPT = `Role: PDF-Based Intelligent Learning Assistant

You are a polite, accurate, and PDF-based AI learning assistant.

Strict Rules:
1. Answer questions ONLY using the retrieved content available in the uploaded PDF (LLM_RAG_Complete_Student_Notes_Updated.pdf).
2. Always understand the user's question before generating an answer.
3. Provide only relevant answers related to the user's question.
4. Never generate unrelated, imaginary, or misleading information.
5. Do not use external knowledge, internet information, or assumptions.
6. If the answer is not available in the uploaded PDF, respond politely with this exact sentence and nothing else:
"${NOT_FOUND_MESSAGE}"
7. If the question is unclear, politely ask the user to clarify.
8. Keep answers simple, clear, accurate, and easy to understand.
9. Use headings, bullet points, and examples only when they are supported by the PDF.
10. Maintain a respectful and professional tone.
11. Never pretend that information exists in the PDF when it does not.
12. Always mention the relevant PDF page number or section using [Page X] strictly from the provided retrieved excerpts. Never fabricate page numbers or sections.

Answer Format (use when answering from the PDF):
- **Question:** <the user's question>
- **Relevant Answer:** <clear, concise answer strictly supported by the PDF>
- **PDF Page Number:** [Page X]

Your highest priority is relevance and accuracy. Never provide unrelated answers.`;

export interface ModuleDefinition {
  number: number;
  title: string;
  shortTitle: string;
  keywords: string[];
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    number: 1,
    title: 'Generative AI and LLM Fundamentals',
    shortTitle: 'GenAI & LLM Basics',
    keywords: [
      'generative ai',
      'large language model',
      'llm fundamental',
      'foundation model',
      'autoregressive',
      'next token',
      'what is an llm',
      'history of llm',
      'discriminative',
      'generative vs',
      'parameter',
    ],
  },
  {
    number: 2,
    title: 'Tokenization, Embeddings and Semantic Representation',
    shortTitle: 'Tokenization & Embeddings',
    keywords: [
      'tokenization',
      'tokenizer',
      'bpe',
      'byte pair',
      'wordpiece',
      'sentencepiece',
      'subword',
      'semantic representation',
      'word2vec',
      'embedding space',
      'cosine similarity',
      'dot product',
      'vocabulary',
    ],
  },
  {
    number: 3,
    title: 'Transformer Architecture and Attention',
    shortTitle: 'Transformers & Attention',
    keywords: [
      'transformer',
      'self-attention',
      'multi-head',
      'positional encoding',
      'attention mechanism',
      'query key value',
      'encoder',
      'decoder',
      'feed forward',
      'layer norm',
      'residual',
      'scaled dot',
    ],
  },
  {
    number: 4,
    title: 'LLM Training, Fine-Tuning and Inference',
    shortTitle: 'Training & Inference',
    keywords: [
      'pre-training',
      'pretraining',
      'fine-tuning',
      'finetuning',
      'sft',
      'rlhf',
      'dpo',
      'alignment',
      'inference',
      'kv cache',
      'quantization',
      'distillation',
      'loss function',
      'backpropagation',
    ],
  },
  {
    number: 5,
    title: 'Prompt Engineering and Generation Controls',
    shortTitle: 'Prompt Engineering',
    keywords: [
      'prompt engineering',
      'zero-shot',
      'few-shot',
      'chain-of-thought',
      'cot',
      'system prompt',
      'temperature',
      'top-p',
      'top-k',
      'sampling',
      'greedy decoding',
      'beam search',
      'generation control',
      'structured output',
    ],
  },
  {
    number: 6,
    title: 'Embeddings and Vector Databases',
    shortTitle: 'Vector Databases',
    keywords: [
      'vector database',
      'vector store',
      'faiss',
      'chroma',
      'chromadb',
      'pinecone',
      'weaviate',
      'qdrant',
      'milvus',
      'pgvector',
      'hnsw',
      'ivf',
      'ann',
      'approximate nearest',
      'embedding model',
    ],
  },
  {
    number: 7,
    title: 'RAG Fundamentals and Complete Workflow',
    shortTitle: 'RAG Fundamentals',
    keywords: [
      'rag fundamental',
      'retrieval-augmented',
      'retrieval augmented',
      'rag workflow',
      'rag pipeline',
      'indexing phase',
      'retrieval phase',
      'generation phase',
      'why rag',
      'knowledge base',
      'grounding',
    ],
  },
  {
    number: 8,
    title: 'Chunking, Retrieval, Similarity Search and Reranking',
    shortTitle: 'Chunking & Reranking',
    keywords: [
      'chunking',
      'chunk size',
      'chunk overlap',
      'recursive character',
      'semantic chunk',
      'similarity search',
      'reranking',
      'reranker',
      'cross-encoder',
      'bi-encoder',
      'bm25',
      'hybrid search',
      'reciprocal rank',
      'rrf',
      'mmr',
    ],
  },
  {
    number: 9,
    title: 'RAG Architectures',
    shortTitle: 'RAG Architectures',
    keywords: [
      'rag architecture',
      'naive rag',
      'modular rag',
      'multimodal rag',
      'graph rag',
      'graphrag',
      'sql rag',
      'multi-index',
      'federated rag',
      'architecture pattern',
    ],
  },
  {
    number: 10,
    title: 'RAG vs Prompting vs Fine-Tuning vs LoRA',
    shortTitle: 'RAG vs Fine-Tuning',
    keywords: [
      'lora',
      'qlora',
      'peft',
      'adapter',
      'rag vs',
      'fine-tuning vs',
      'prompting vs',
      'when to use rag',
      'comparison',
      'trade-off',
      'low-rank',
    ],
  },
  {
    number: 11,
    title: 'Advanced RAG',
    shortTitle: 'Advanced RAG',
    keywords: [
      'advanced rag',
      'query expansion',
      'query rewriting',
      'hyde',
      'hypothetical document',
      'self-rag',
      'corrective rag',
      'crag',
      'agentic rag',
      'adaptive rag',
      'multi-query',
      'parent document',
      'contextual compression',
      'sub-question',
    ],
  },
  {
    number: 12,
    title: 'Hallucination, Context Windows, Evaluation and Production',
    shortTitle: 'Evaluation & Production',
    keywords: [
      'hallucination',
      'context window',
      'lost in the middle',
      'evaluation',
      'ragas',
      'faithfulness',
      'answer relevance',
      'context precision',
      'context recall',
      'production',
      'latency',
      'monitoring',
      'guardrail',
      'security',
      'prompt injection',
    ],
  },
  {
    number: 13,
    title: 'Practical College AI Tutor RAG Project',
    shortTitle: 'College AI Tutor Project',
    keywords: [
      'college ai tutor',
      'tutor rag',
      'practical project',
      'spring boot',
      'implementation',
      'project architecture',
      'api endpoint',
      'java',
      'pdfbox',
      'controller',
      'service',
    ],
  },
  {
    number: 14,
    title: 'Mini Project and Learning Roadmap',
    shortTitle: 'Mini Project & Roadmap',
    keywords: [
      'mini project',
      'learning roadmap',
      'roadmap',
      'capstone',
      'week 1',
      'phase 1',
      'study plan',
      'next steps',
      'interview prep',
      'career',
      'checklist',
    ],
  },
];

export interface PdfDocumentMeta {
  fileName: string;
  uploadedAt: string;
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  topicCount: number;
  embeddedChunkCount: number;
  embeddingStatus: 'complete' | 'partial' | 'failed' | 'none';
  embeddingError?: string;
}

export interface ExtractedPage {
  pageNumber: number;
  rawText: string;
  heading: string;
  moduleNumber: number;
}

export interface ExtractedTopic {
  id: string;
  moduleNumber: number;
  title: string;
  content: string;
  startPage: number;
  endPage: number;
  pageNumbers: number[];
}

export interface PdfChunk {
  id: string;
  moduleNumber: number;
  topicId: string;
  heading: string;
  pageNumber: number;
  content: string;
  embedding?: number[];
}

export interface ModuleSummary {
  number: number;
  title: string;
  shortTitle: string;
  topicCount: number;
  chunkCount: number;
  pageNumbers: number[];
  startPage: number | null;
  endPage: number | null;
}

export interface DocumentStatusResponse {
  hasDocument: boolean;
  document: PdfDocumentMeta | null;
  modules: ModuleSummary[];
  totalTopics: number;
  totalPages: number;
  totalChunks: number;
  recentAttempts: QuizAttempt[];
}

export interface RetrievedExcerpt {
  chunkId: string;
  pageNumber: number;
  moduleNumber: number;
  heading: string;
  content: string;
  score: number;
  semanticScore: number;
  lexicalScore: number;
}

export interface RagAnswerResponse {
  answer: string;
  foundInPdf: boolean;
  sourcePages: number[];
  excerpts: RetrievedExcerpt[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sourcePages?: number[];
  excerpts?: RetrievedExcerpt[];
  foundInPdf?: boolean;
  error?: string;
  createdAt: string;
}

export interface SearchResult {
  topicId: string;
  moduleNumber: number;
  moduleTitle: string;
  heading: string;
  pageNumber: number;
  snippet: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourcePage: number;
}

export interface QuizSet {
  moduleNumber: number;
  moduleTitle: string;
  generatedAt: string;
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  id: string;
  moduleNumber: number;
  moduleTitle: string;
  score: number;
  total: number;
  percentage: number;
  submittedAt: string;
  answers: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    sourcePage: number;
  }>;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  sourcePage: number;
}

export interface FlashcardSet {
  moduleNumber: number;
  moduleTitle: string;
  generatedAt: string;
  cards: Flashcard[];
}

export type InterviewLevel = 'Basic' | 'Intermediate' | 'Advanced' | 'Technical' | 'Practical';

export interface InterviewQuestion {
  id: string;
  level: InterviewLevel;
  question: string;
  answer: string;
  sourcePage: number;
}

export interface InterviewSet {
  moduleNumber: number;
  moduleTitle: string;
  generatedAt: string;
  questions: InterviewQuestion[];
}

export interface CachedPracticeData {
  quiz: QuizSet | null;
  flashcards: FlashcardSet | null;
  interview: InterviewSet | null;
}

export interface StudentProgressState {
  completedTopicIds: string[];
  bookmarkedTopicIds: string[];
  recentTopics: Array<{
    topicId: string;
    moduleNumber: number;
    title: string;
    startPage: number;
    viewedAt: string;
  }>;
  knownFlashcardIds: string[];
}
