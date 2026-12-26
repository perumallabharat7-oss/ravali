import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import {
  buildChunksFromPages,
  buildTopicsFromPages,
  extractPdfPages,
} from './pdfExtractor.ts';
import {
  resetPracticeCache,
  saveIndex,
  savePdfBuffer,
} from './ragStore.ts';
import { embedTexts } from './gemini.ts';
import type { PdfDocumentMeta } from '../src/shared/types.ts';

interface TableData {
  headers: string[];
  rows: string[][];
  colWidths?: number[];
}

interface SectionBlock {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  code?: string;
  table?: TableData;
}

interface ModuleContent {
  number: number;
  title: string;
  subtitle: string;
  pages: [SectionBlock[], SectionBlock[]];
}

const MODULES_DATA: ModuleContent[] = [
  {
    number: 1,
    title: 'Generative AI and LLM Fundamentals',
    subtitle: 'Foundations of modern generative models, LLMs, parameters, and next-token prediction.',
    pages: [
      [
        {
          heading: '1.1 What is Generative AI?',
          paragraphs: [
            'Generative Artificial Intelligence (Generative AI) refers to machine learning models designed to create new content such as text, code, images, audio, or structured data by learning the underlying probability distribution of training data.',
            'Unlike traditional discriminative AI models that focus on classifying inputs or predicting fixed labels (for example, spam vs. not spam), generative models synthesize coherent, novel outputs conditioned on user prompts.',
          ],
          table: {
            headers: ['Dimension', 'Discriminative AI', 'Generative AI'],
            rows: [
              ['Primary Goal', 'Predict labels or categories', 'Generate new text, code, or media'],
              ['Probability Modeled', 'P(y | x) conditional boundary', 'P(x) or P(x | prompt) distribution'],
              ['Typical Output', 'Class label, score, probability', 'Paragraphs, code, summaries, images'],
              ['Example Task', 'Sentiment classification', 'Drafting study notes or answering Q&A'],
            ],
            colWidths: [120, 185, 200],
          },
        },
        {
          heading: '1.2 What is an LLM (Large Language Model)?',
          paragraphs: [
            'A Large Language Model (LLM) is a deep neural network—almost always built on the Transformer architecture—trained on massive text corpora to understand, summarize, translate, reason over, and generate human language.',
            'An LLM operates via autoregressive next-token prediction: given a sequence of prior tokens, it estimates a probability distribution over its vocabulary and selects the next token, repeating step by step until a stop condition is reached.',
          ],
          bullets: [
            'Foundation Model: A single large base model trained broadly on diverse data and adapted to many downstream tasks.',
            'Parameters: Learned numerical weights (billions to hundreds of billions) adjusted during training to capture syntax, facts, and reasoning patterns.',
            'Emergent Capabilities: Abilities such as few-shot learning, translation, and step-by-step reasoning that strengthen markedly as model size, data, and compute scale.',
          ],
        },
      ],
      [
        {
          heading: '1.3 Autoregressive Generation Loop',
          paragraphs: [
            'During generation, an LLM does not produce an entire essay in one single pass. Instead, every newly generated token is appended to the input context and fed back through the model to predict the following token.',
          ],
          code: `Input prompt: "Retrieval-Augmented Generation combines"
Step 1 -> predicts token: " retrieval"
Step 2 -> input becomes "...combines retrieval" -> predicts " with"
Step 3 -> input becomes "...combines retrieval with" -> predicts " generation"
Step 4 -> continues until EOS (End-of-Sequence) token or max length`,
        },
        {
          heading: '1.4 Core Limitations of Standalone LLMs',
          paragraphs: [
            'While powerful, standalone LLMs have fundamental constraints that directly motivate architectures like Retrieval-Augmented Generation (RAG):',
          ],
          bullets: [
            'Knowledge Cutoff: A model only knows information seen before its training ended.',
            'No Private or Live Data: Standalone LLMs cannot read internal PDFs, college notes, databases, or real-time APIs unless supplied in context.',
            'Hallucinations: LLMs can generate fluent, confident text that is factually incorrect or unsupported.',
            'Lack of Verifiable Citations: Without retrieved source chunks, a model cannot reliably cite exact document names or page numbers.',
          ],
        },
        {
          heading: '1.5 Real-World Applications & Key Takeaways',
          bullets: [
            'Education: Interactive study tutors, flashcard creators, quiz generators, and PDF-grounded Q&A.',
            'Software Engineering: Code explanation, test generation, documentation search, and debugging assistance.',
            'Enterprise Knowledge: Policy assistants, legal document review, and customer support copilots.',
            'Core Takeaway: LLMs are probabilistic next-token predictors—use them as reasoning and language engines grounded with trusted sources when accuracy matters.',
          ],
        },
      ],
    ],
  },
  {
    number: 2,
    title: 'Tokenization, Embeddings and Semantic Representation',
    subtitle: 'How raw human text is segmented into tokens and transformed into mathematical vectors.',
    pages: [
      [
        {
          heading: '2.1 What is Tokenization?',
          paragraphs: [
            'Tokenization is the preprocessing step that converts raw text into smaller units called tokens and maps each token to a unique integer ID from the model vocabulary. Neural networks cannot process raw strings directly; they operate strictly on numeric tensors.',
            'A token may be a full word, a subword fragment, punctuation, whitespace, or a single character. On average in English, 1 token corresponds to roughly 0.75 words (about 4 characters).',
          ],
          table: {
            headers: ['Method', 'How It Splits Text', 'Common Usage'],
            rows: [
              ['BPE (Byte-Pair Encoding)', 'Iteratively merges most frequent adjacent symbol pairs', 'GPT-family, many modern LLMs'],
              ['WordPiece', 'Merges pairs maximizing training corpus likelihood', 'BERT, DistilBERT'],
              ['SentencePiece', 'Treats raw Unicode stream uniformly without whitespace rules', 'T5, LLaMA, Gemini families'],
            ],
            colWidths: [145, 225, 135],
          },
        },
        {
          heading: '2.2 Why Subword Tokenization Matters',
          bullets: [
            'Handles Rare & Unknown Words: Instead of failing with an <UNK> token, unfamiliar terms split into known subwords.',
            'Balances Vocabulary Size: Word-level vocabularies explode in size; character-level sequences grow too long for attention.',
            'Impacts Cost & Context Limits: Billing, latency, and context windows are measured strictly in tokens—not words or pages.',
          ],
          code: `Example:
Text:   "unhappiness tokenizing"
Tokens: ["un", "happi", "ness", " token", "izing"]
IDs:    [403, 18422, 1108, 11241, 2890]`,
        },
      ],
      [
        {
          heading: '2.3 What is an Embedding?',
          paragraphs: [
            'An embedding is a dense, fixed-length vector of floating-point numbers (for example, 768, 1536, or 3072 dimensions) that encodes the semantic meaning of a token, sentence, or document chunk.',
            'In embedding space, texts with similar meaning lie close together even when they use different words. For instance, "college exam notes" and "university study material" produce vectors pointing in nearly the same direction.',
          ],
          bullets: [
            'Token Embeddings: Initial lookup vectors representing individual vocabulary IDs inside an LLM.',
            'Sentence / Chunk Embeddings: Context-aware vectors produced by embedding models for semantic search and RAG retrieval.',
            'Semantic Representation: Captures topic, intent, tone, and relationships beyond exact keyword matching.',
          ],
        },
        {
          heading: '2.4 Measuring Similarity in Vector Space',
          paragraphs: [
            'To find which PDF chunks best match a student question, RAG systems compare embedding vectors using geometric similarity metrics:',
          ],
          code: `Cosine Similarity(A, B) = (A . B) / (||A|| * ||B||)
  Range: -1 (opposite) to +1 (identical direction); commonly 0 to 1 for text.

Dot Product(A, B) = sum(A[i] * B[i])
  Fast for unit-normalized vectors (equivalent to cosine similarity).

Euclidean Distance(A, B) = sqrt(sum((A[i] - B[i])^2))
  Smaller distance means higher semantic closeness.`,
        },
        {
          heading: '2.5 Tokenization vs. Embeddings Summary',
          table: {
            headers: ['Stage', 'Input', 'Output', 'Purpose'],
            rows: [
              ['Tokenization', 'Raw text string', 'Sequence of integer IDs', 'Segment text into model units'],
              ['Embedding', 'Token IDs or text chunk', 'Dense float vector', 'Capture semantic meaning numerically'],
            ],
            colWidths: [105, 125, 130, 145],
          },
        },
      ],
    ],
  },
  {
    number: 3,
    title: 'Transformer Architecture and Attention',
    subtitle: 'Understanding self-attention, Q-K-V matrices, multi-head attention, and positional encoding.',
    pages: [
      [
        {
          heading: '3.1 Why Transformers Replaced RNNs',
          paragraphs: [
            'Earlier Recurrent Neural Networks (RNNs) and LSTMs processed tokens sequentially one step at a time, making parallel GPU training slow and causing long-range dependencies to fade. The Transformer architecture (Vaswani et al., 2017) processes all tokens in a sequence simultaneously using Self-Attention.',
          ],
          bullets: [
            'Parallel Processing: Entire sequences are processed together during training.',
            'Direct Long-Range Connections: Any token can attend directly to any earlier token in one hop.',
            'Scalability: Scales efficiently with massive datasets and modern accelerator hardware.',
          ],
        },
        {
          heading: '3.2 Three Transformer Families',
          table: {
            headers: ['Variant', 'Examples', 'Best For'],
            rows: [
              ['Encoder-Only', 'BERT, RoBERTa', 'Embeddings, classification, reranking, NER'],
              ['Encoder-Decoder', 'T5, BART', 'Translation, summarization, seq-to-seq'],
              ['Decoder-Only', 'GPT, LLaMA, Gemini', 'Chat, reasoning, RAG generation, code'],
            ],
            colWidths: [120, 145, 240],
          },
        },
        {
          heading: '3.3 Self-Attention & Query-Key-Value (Q, K, V)',
          paragraphs: [
            'Self-attention allows each token to weigh the relevance of every other token in the sequence. Each token embedding is projected into three learned vectors: Query (what I am looking for), Key (what information I contain), and Value (the actual content I pass forward).',
          ],
          code: `Scaled Dot-Product Attention:
  Attention(Q, K, V) = softmax((Q * K^T) / sqrt(d_k)) * V

Where:
  Q = Query matrix, K = Key matrix, V = Value matrix
  d_k = dimension of key vectors (scaling prevents huge softmax gradients)`,
        },
      ],
      [
        {
          heading: '3.4 Multi-Head Attention',
          paragraphs: [
            'Instead of computing one attention pattern, Multi-Head Attention runs several attention heads in parallel. One head may track subject-verb agreement, another resolves pronouns, and another links technical terms to their definitions. Outputs are concatenated and linearly projected back to the model dimension.',
          ],
        },
        {
          heading: '3.5 Positional Encoding & Causal Masking',
          bullets: [
            'Positional Encoding: Because self-attention treats tokens as an unordered set, positional encodings (sinusoidal, learned, or RoPE) inject sequence order information.',
            'Causal Masking (Decoder-Only): Masks future positions with negative infinity before softmax so a token can only attend to itself and earlier tokens during autoregressive generation.',
          ],
        },
        {
          heading: '3.6 Core Building Blocks of a Transformer Layer',
          paragraphs: [
            'Modern LLMs stack dozens of identical Transformer blocks. Each block combines:',
          ],
          bullets: [
            'Multi-Head Self-Attention sub-layer to exchange context across tokens.',
            'Position-wise Feed-Forward Network (FFN / MLP) to transform features non-linearly.',
            'Residual (Skip) Connections to preserve gradient flow during deep network training.',
            'Layer Normalization (LayerNorm / RMSNorm) to stabilize activations and speed convergence.',
          ],
        },
      ],
    ],
  },
  {
    number: 4,
    title: 'LLM Training, Fine-Tuning and Inference',
    subtitle: 'Lifecycle from pre-training through alignment, KV caching, and quantization.',
    pages: [
      [
        {
          heading: '4.1 The Three-Stage LLM Training Pipeline',
          paragraphs: [
            'Modern assistant LLMs are built through a multi-stage lifecycle that progressively transforms a raw text predictor into a reliable instruction-following assistant:',
          ],
          table: {
            headers: ['Stage', 'Training Data', 'Primary Objective'],
            rows: [
              ['1. Pre-Training', 'Trillions of unlabeled web/book/code tokens', 'Self-supervised next-token prediction'],
              ['2. Supervised Fine-Tuning (SFT)', 'Curated instruction-response pairs', 'Learn assistant formatting & task behavior'],
              ['3. Alignment (RLHF / DPO)', 'Human or AI preference comparisons', 'Improve helpfulness, safety & honesty'],
            ],
            colWidths: [145, 185, 175],
          },
        },
        {
          heading: '4.2 Cross-Entropy Loss & Alignment Methods',
          bullets: [
            'Cross-Entropy Loss: Measures the gap between predicted next-token probabilities and the actual next token; minimized via backpropagation and AdamW optimization.',
            'RLHF (Reinforcement Learning from Human Feedback): Trains a reward model on human preference rankings and optimizes the LLM policy (e.g., PPO).',
            'DPO (Direct Preference Optimization): Directly aligns the policy from chosen vs. rejected pairs without maintaining a separate reward model.',
          ],
        },
      ],
      [
        {
          heading: '4.3 Inference Pipeline: Prefill vs. Decode',
          paragraphs: [
            'LLM inference proceeds in two distinct phases with different hardware bottlenecks:',
          ],
          bullets: [
            'Prefill Phase (Compute-Bound): Processes all input prompt tokens in parallel to produce the first output token and populate the KV cache.',
            'Decode Phase (Memory-Bandwidth-Bound): Generates one output token per forward pass, reading stored Key/Value tensors from memory.',
          ],
        },
        {
          heading: '4.4 Inference Optimization Techniques',
          table: {
            headers: ['Technique', 'Mechanism', 'Key Benefit'],
            rows: [
              ['KV Cache', 'Caches past Key & Value tensors across steps', 'Avoids recomputing history every token'],
              ['Quantization', 'Lowers weight precision (FP16 -> INT8 / INT4)', 'Cuts VRAM use & accelerates decode'],
              ['Knowledge Distillation', 'Small student model mimics larger teacher', 'Lower serving cost & faster latency'],
              ['Speculative Decoding', 'Draft model proposes tokens, target verifies', 'Speeds generation with exact quality'],
            ],
            colWidths: [130, 200, 175],
          },
        },
        {
          heading: '4.5 Key Takeaways',
          bullets: [
            'Pre-training teaches broad language and world patterns; SFT and RLHF/DPO shape instruction-following behavior.',
            'KV caching is essential for multi-turn chat and long RAG prompts.',
            'Quantization lets student and enterprise teams deploy strong LLMs on smaller GPUs or laptops.',
          ],
        },
      ],
    ],
  },
  {
    number: 5,
    title: 'Prompt Engineering and Generation Controls',
    subtitle: 'Designing reliable instructions, few-shot examples, structured outputs, and sampling settings.',
    pages: [
      [
        {
          heading: '5.1 Anatomy of a Reliable Prompt',
          paragraphs: [
            'Prompt engineering structures instructions and context so an LLM produces accurate, formatted, and grounded responses without modifying model weights.',
          ],
          bullets: [
            'System Instruction: Defines role, strict behavioral rules, refusal policy, and tone.',
            'Context Block: Supplies retrieved PDF excerpts, tables, or reference facts delimited clearly.',
            'Task / User Query: States the concrete question or action required.',
            'Output Format: Specifies JSON schema, markdown headings, bullet lists, or citation format.',
          ],
        },
        {
          heading: '5.2 Core Prompting Techniques',
          table: {
            headers: ['Technique', 'Description', 'Best Use Case'],
            rows: [
              ['Zero-Shot', 'Direct instruction with no examples', 'Simple summaries, clear factual Q&A'],
              ['Few-Shot', 'Includes 2–5 input/output demonstrations', 'Strict formatting, classification, extraction'],
              ['Chain-of-Thought (CoT)', 'Prompts step-by-step intermediate reasoning', 'Math, debugging, multi-step analysis'],
              ['Structured Output', 'Constrains output to JSON Schema', 'Quizzes, APIs, forms, extraction pipelines'],
            ],
            colWidths: [135, 190, 180],
          },
        },
      ],
      [
        {
          heading: '5.3 Generation Controls & Sampling Parameters',
          paragraphs: [
            'Generation parameters govern how the next token is selected from the output probability distribution:',
          ],
          table: {
            headers: ['Parameter', 'Effect', 'Recommended for RAG'],
            rows: [
              ['Temperature', 'Controls randomness (0 = deterministic, >1 = creative)', 'Low (0.0–0.2) for factual accuracy'],
              ['Top-P (Nucleus)', 'Samples from smallest set summing to probability P', '0.8–0.95 when mild variance is OK'],
              ['Top-K', 'Restricts candidates to top K highest-scoring tokens', 'Optional safety cap on tail tokens'],
              ['Max Output Tokens', 'Upper bound on tokens generated in response', 'Sized for concise cited answers'],
            ],
            colWidths: [120, 210, 175],
          },
        },
        {
          heading: '5.4 Decoding Strategies & Delimiter Hygiene',
          bullets: [
            'Greedy Decoding: Always chooses the highest-probability token; repeatable and great for extraction.',
            'Beam Search: Tracks top N sequence paths simultaneously; common in translation and constrained tasks.',
            'Delimiters & Grounding Rules: Wrapping retrieved PDF context inside explicit markers (e.g., --- EXCERPT [Page X] ---) reduces confusion between instructions and source data.',
          ],
        },
      ],
    ],
  },
  {
    number: 6,
    title: 'Embeddings and Vector Databases',
    subtitle: 'Storing, indexing, filtering, and querying high-dimensional semantic vectors at scale.',
    pages: [
      [
        {
          heading: '6.1 What is a Vector Database?',
          paragraphs: [
            'A vector database is a specialized storage and retrieval engine optimized for indexing high-dimensional embedding vectors and performing fast Approximate Nearest Neighbor (ANN) similarity searches alongside structured metadata filters.',
            'While traditional SQL databases excel at exact matching (WHERE id = 42), vector databases excel at semantic matching—returning the top-K text chunks closest in meaning to a student query even when exact keywords differ.',
          ],
          bullets: [
            'Stores: Vector embeddings, original chunk text, and structured metadata (file name, module, page number).',
            'Supports: Cosine similarity, dot product, or Euclidean distance queries plus metadata pre/post filtering.',
            'Scales: Handles millions to billions of vectors with millisecond query latency.',
          ],
        },
        {
          heading: '6.2 Approximate Nearest Neighbor (ANN) Algorithms',
          table: {
            headers: ['Index Algorithm', 'Core Idea', 'Trade-Off'],
            rows: [
              ['HNSW', 'Multi-layer proximity graph traversal', 'Very fast & high recall; higher RAM'],
              ['IVF (Inverted File)', 'Partitions space into clusters; scans nearest cells', 'Lower RAM; tune probe count'],
              ['PQ (Product Quantization)', 'Compresses sub-vectors into compact codes', 'Minimal memory; slight recall loss'],
              ['Flat (Exact Brute Force)', 'Compares query to every stored vector', '100% exact; great for small PDFs'],
            ],
            colWidths: [140, 200, 165],
          },
        },
      ],
      [
        {
          heading: '6.3 Popular Vector Databases Comparison',
          table: {
            headers: ['System', 'Deployment Model', 'Notable Strengths'],
            rows: [
              ['pgvector', 'PostgreSQL extension', 'ACID SQL joins + vectors in one DB'],
              ['ChromaDB', 'Embedded / self-hosted', 'Simple developer UX for prototypes'],
              ['FAISS', 'In-process library (Meta)', 'Blazing fast ANN; no built-in server'],
              ['Pinecone', 'Managed cloud service', 'Serverless scaling & zero ops'],
              ['Qdrant', 'Open-source (Rust)', 'Fast payload filtering & hybrid search'],
              ['Weaviate / Milvus', 'Open-source / cloud', 'Enterprise scale & multi-modal support'],
            ],
            colWidths: [115, 145, 245],
          },
        },
        {
          heading: '6.4 Practical Indexing Checklist',
          bullets: [
            'Use the exact same embedding model for document chunks and student queries.',
            'Persist original source metadata (document name, module number, page number, chunk ID) with every vector.',
            'Normalize vectors when using dot-product similarity.',
            'Re-index all stored vectors whenever switching embedding models or chunk sizes.',
          ],
        },
      ],
    ],
  },
  {
    number: 7,
    title: 'RAG Fundamentals and Complete Workflow',
    subtitle: 'How Retrieval-Augmented Generation grounds LLM answers in authoritative PDF documents.',
    pages: [
      [
        {
          heading: '7.1 What is RAG?',
          paragraphs: [
            'Retrieval-Augmented Generation (RAG) is an architectural pattern that retrieves relevant external document passages at query time and injects them into the LLM prompt so the model generates grounded, factual, and citable answers.',
            'Instead of relying on static memorized parameters, RAG separates reasoning (handled by the LLM) from knowledge storage (handled by your verified PDF and vector database).',
          ],
          bullets: [
            'Eliminates retraining when study notes or policies change—simply re-index the updated PDF.',
            'Dramatically reduces hallucination by restricting the model to retrieved evidence.',
            'Enables exact source citations such as document title and original PDF page number.',
            'Supports strict refusal when required facts are missing from the authorized source.',
          ],
        },
        {
          heading: '7.2 Complete RAG Workflow (Two Phases)',
          table: {
            headers: ['Phase', 'Step', 'Action'],
            rows: [
              ['Offline Indexing', '1. Ingest', 'Upload PDF and validate file format and integrity'],
              ['Offline Indexing', '2. Extract', 'Parse text page-by-page preserving exact page numbers'],
              ['Offline Indexing', '3. Chunk', 'Split text into overlapping chunks with metadata'],
              ['Offline Indexing', '4. Embed & Store', 'Compute embeddings and store in vector index'],
              ['Online Query', '5. Query Embed', 'Convert student question into a vector embedding'],
              ['Online Query', '6. Retrieve', 'Fetch top-K most relevant PDF chunks via similarity search'],
              ['Online Query', '7. Augment Prompt', 'Insert retrieved excerpts + strict PDF-only rules'],
              ['Online Query', '8. Generate & Cite', 'LLM answers solely from context with [Page X] citations'],
            ],
            colWidths: [105, 115, 285],
          },
        },
      ],
      [
        {
          heading: '7.3 Prompt Grounding Template',
          paragraphs: [
            'A strict RAG system prompt explicitly instructs the LLM not to use pretrained knowledge and specifies the exact refusal response when retrieved passages do not answer the user question.',
          ],
          code: `SYSTEM:
You are an educational assistant that can ONLY answer using the retrieved
content from LLM_RAG_Complete_Student_Notes_Updated.pdf.
Never use pretrained knowledge or external sources.
If the context lacks the answer, say the information is unavailable.
Cite exact page numbers using [Page X].

USER:
Context: [Retrieved Excerpts labeled with Page Numbers]
Question: {student_question}`,
        },
        {
          heading: '7.4 Core Benefits vs. Challenges of Basic RAG',
          bullets: [
            'Benefits: Freshness, private knowledge access, transparency, lower hallucination, and easy auditing.',
            'Challenges: Retrieval quality bottlenecks generation ("garbage in, garbage out"), poor chunk boundaries can split answers, and naive similarity search may miss exact acronyms or numbers.',
            'Key Rule: Always check whether retrieved chunks actually meet a relevance threshold before invoking generation.',
          ],
        },
      ],
    ],
  },
  {
    number: 8,
    title: 'Chunking, Retrieval, Similarity Search and Reranking',
    subtitle: 'Optimizing document splitting, hybrid retrieval, Reciprocal Rank Fusion, and cross-encoder reranking.',
    pages: [
      [
        {
          heading: '8.1 Chunking Strategies & Overlap',
          paragraphs: [
            'Chunking divides long PDF pages into appropriately sized segments so each vector represents a focused idea and fits cleanly inside the generation prompt.',
          ],
          table: {
            headers: ['Strategy', 'How It Works', 'Pros / Best Fit'],
            rows: [
              ['Fixed-Size', 'Splits every N characters/tokens with overlap', 'Simple, predictable; may cut sentences'],
              ['Recursive Character', 'Tries paragraphs -> newlines -> sentences -> words', 'Best general default for student PDFs'],
              ['Semantic Chunking', 'Splits where embedding similarity drops sharply', 'Keeps cohesive topics together'],
              ['Parent-Document', 'Retrieves small child chunks, feeds larger parent', 'Precise search + rich context window'],
            ],
            colWidths: [130, 195, 180],
          },
        },
        {
          heading: '8.2 Tuning Chunk Size & Overlap',
          bullets: [
            'Too Small (100 chars): Loses surrounding explanation and definition context.',
            'Too Large (4000+ chars): Dilutes embedding vector specificity and wastes prompt tokens.',
            'Typical Sweet Spot: 500–1200 characters (roughly 200–400 tokens) with 10%–20% overlap so boundary sentences are never severed cleanly.',
          ],
        },
      ],
      [
        {
          heading: '8.3 Dense vs. Sparse vs. Hybrid Search',
          paragraphs: [
            'Dense vector search captures meaning and synonyms, while sparse keyword search (BM25) captures exact terminology, acronyms (like LoRA or HNSW), codes, and section numbers. Combining both via Hybrid Search consistently outperforms either alone.',
          ],
          code: `Reciprocal Rank Fusion (RRF):
  RRF_score(doc) = sum over rankers r of [ 1 / (k + rank_r(doc)) ]
  (typically k = 60)

Benefits: Merges BM25 and vector rankings without needing raw score calibration.`,
        },
        {
          heading: '8.4 Reranking: Bi-Encoder vs. Cross-Encoder',
          table: {
            headers: ['Model Type', 'Speed', 'Accuracy', 'Role in RAG'],
            rows: [
              ['Bi-Encoder', 'Very fast (precomputed vectors)', 'Good for broad recall', 'Initial Top-20 / Top-50 retrieval'],
              ['Cross-Encoder', 'Slower (reads query + chunk together)', 'Superior precision', 'Rerank Top-20 down to final Top-5'],
            ],
            colWidths: [110, 145, 120, 130],
          },
        },
        {
          heading: '8.5 Maximal Marginal Relevance (MMR)',
          paragraphs: [
            'MMR balances relevance to the query with diversity among selected chunks, preventing five near-duplicate overlapping paragraphs from filling up the entire context window.',
          ],
        },
      ],
    ],
  },
  {
    number: 9,
    title: 'RAG Architectures',
    subtitle: 'Comparing Naive, Modular, Multi-Index, Hybrid SQL, Multimodal, and GraphRAG designs.',
    pages: [
      [
        {
          heading: '9.1 Naive vs. Modular RAG',
          paragraphs: [
            'Naive RAG follows a linear retrieve-then-generate pipeline: embed query, fetch top-K chunks, stuff into prompt, generate answer. It works well for straightforward, single-PDF study apps.',
            'Modular RAG decomposes the pipeline into swappable components—query routing, query rewriting, hybrid retrieval, memory, reranking, verification, and generation—so teams can tailor or upgrade individual stages independently.',
          ],
          bullets: [
            'Query Router: Sends factual definitions to vector search and aggregations to SQL or code tools.',
            'Verifier Module: Audits generated claims against retrieved text before returning to the user.',
            'Multi-Index RAG: Queries separate collections (e.g., syllabus PDFs, lab manuals, exam papers) selectively.',
          ],
        },
        {
          heading: '9.2 Specialized RAG Architectures',
          table: {
            headers: ['Architecture', 'Primary Data Sources', 'When to Use'],
            rows: [
              ['Naive RAG', 'Single text/PDF store', 'Fast prototypes & focused Q&A'],
              ['Modular RAG', 'Multiple pipelines + rerankers', 'Production systems needing flexibility'],
              ['SQL-RAG (Structured)', 'Relational DB tables + docs', 'Counts, sums, filtering + narrative Q&A'],
              ['Multimodal RAG', 'Text, charts, diagrams, slides', 'Engineering manuals & slide decks'],
              ['GraphRAG', 'Knowledge graph + vector chunks', 'Multi-hop relationships across entities'],
            ],
            colWidths: [125, 175, 205],
          },
        },
      ],
      [
        {
          heading: '9.3 GraphRAG Deep Dive',
          paragraphs: [
            'Standard vector similarity struggles with global or multi-hop questions such as "How do chunking, reranking, and hallucination evaluation interact across all chapters?" GraphRAG extracts entities and relationships into a knowledge graph, builds community summaries, and combines graph traversal with vector chunks.',
          ],
        },
        {
          heading: '9.4 Multimodal RAG Workflow',
          bullets: [
            'PDF pages containing diagrams or tables can be embedded directly with multimodal embedding models or summarized visually during ingestion.',
            'Preserving page image references allows the student UI to render the original diagram alongside the answer.',
          ],
        },
        {
          heading: '9.5 Architecture Selection Guide',
          bullets: [
            'Start with clean Naive/Hybrid RAG first: solid extraction, page metadata, and strict prompting solve 80% of educational use cases.',
            'Add Reranking and Query Rewriting once baseline recall metrics are measured.',
            'Adopt GraphRAG or SQL-RAG only when the workload requires multi-hop entity reasoning or structured numeric aggregations.',
          ],
        },
      ],
    ],
  },
  {
    number: 10,
    title: 'RAG vs Prompting vs Fine-Tuning vs LoRA',
    subtitle: 'Choosing between context engineering, retrieval, full fine-tuning, and low-rank adapters.',
    pages: [
      [
        {
          heading: '10.1 Comparing the Four Adaptation Strategies',
          paragraphs: [
            'Teams adapting an LLM to domain tasks often confuse supplying knowledge (RAG) with changing style or behavior (Fine-Tuning / LoRA). Understanding each method avoids costly over-engineering.',
          ],
          table: {
            headers: ['Approach', 'Updates Weights?', 'Dynamic Knowledge', 'Citations', 'Relative Cost'],
            rows: [
              ['Prompt Engineering', 'No', 'Manual paste only', 'Limited', 'Lowest'],
              ['RAG', 'No', 'Instant via re-index', 'Exact pages', 'Low–Medium'],
              ['LoRA / QLoRA', 'Small adapters', 'No (static snapshot)', 'No native', 'Medium'],
              ['Full Fine-Tuning', 'All weights', 'No (static snapshot)', 'No native', 'Very High'],
            ],
            colWidths: [115, 95, 115, 85, 95],
          },
        },
        {
          heading: '10.2 How LoRA (Low-Rank Adaptation) Works',
          paragraphs: [
            'Parameter-Efficient Fine-Tuning (PEFT) freezes the pretrained base model and trains only a tiny subset of parameters. LoRA decomposes the weight update matrix Delta_W into two much smaller low-rank matrices A and B:',
          ],
          code: `W_updated = W_frozen + (alpha / r) * (B * A)

Where:
  W_frozen is d x k (frozen base weight)
  A is r x k, B is d x r, with rank r << min(d, k) (e.g., r = 8 or 16)
  QLoRA combines 4-bit quantized base weights with trainable FP16 LoRA adapters.`,
        },
      ],
      [
        {
          heading: '10.3 Decision Framework: Which Should You Use?',
          bullets: [
            'Use Prompt Engineering first to test task feasibility, output formatting, and simple instructions.',
            'Use RAG whenever answers must stay current, private, auditable, strictly PDF-only, or cite exact page numbers.',
            'Use LoRA / Fine-Tuning to teach a specialized tone, concise formatting, medical/legal syntax, or complex structured reasoning style.',
            'Combine RAG + LoRA for peak enterprise systems: LoRA teaches the model how to reason and format citations cleanly, while RAG supplies the verified facts at query time.',
          ],
        },
        {
          heading: '10.4 Common Misconception',
          paragraphs: [
            'Fine-tuning an LLM on a PDF does NOT guarantee accurate recall or prevent hallucination. Fine-tuning teaches patterns and behavior—not reliable database lookup. Always use RAG as the primary mechanism for factual grounding over changing documents.',
          ],
        },
      ],
    ],
  },
  {
    number: 11,
    title: 'Advanced RAG',
    subtitle: 'Query transformations, HyDE, contextual compression, Self-RAG, CRAG, and Agentic RAG.',
    pages: [
      [
        {
          heading: '11.1 What is Advanced RAG?',
          paragraphs: [
            'Advanced RAG upgrades Basic RAG with optimization layers before, during, and after retrieval to maximize recall, precision, and faithfulness—especially on ambiguous, complex, or multi-part student queries.',
          ],
          table: {
            headers: ['Stage', 'Technique', 'What Problem It Solves'],
            rows: [
              ['Pre-Retrieval', 'Query Rewriting', 'Clarifies vague follow-up questions ("it", "that")'],
              ['Pre-Retrieval', 'Multi-Query Expansion', 'Generates paraphrased queries for wider recall'],
              ['Pre-Retrieval', 'HyDE', 'Drafts hypothetical answer to embed closer to target'],
              ['Pre-Retrieval', 'Sub-Question Decomposition', 'Splits compound questions into focused lookups'],
              ['Post-Retrieval', 'Reranking', 'Promotes most relevant passages to top slots'],
              ['Post-Retrieval', 'Contextual Compression', 'Strips unrelated sentences to reduce noise & cost'],
            ],
            colWidths: [95, 165, 245],
          },
        },
        {
          heading: '11.2 Self-RAG, CRAG & Adaptive RAG',
          bullets: [
            'Self-RAG: Trains/prompts the model to output reflection checks deciding whether retrieval is needed, whether retrieved passages are relevant, and whether the final answer is fully supported.',
            'Corrective RAG (CRAG): Evaluates retrieved document quality; if relevance is low or ambiguous, triggers refinement, re-retrieval, or strict refusal instead of blindly generating.',
            'Adaptive RAG: Classifies query complexity up front—answering trivial questions directly, single-hop questions with one retrieval, and complex queries with iterative multi-step retrieval.',
          ],
        },
      ],
      [
        {
          heading: '11.3 What is Agentic RAG?',
          paragraphs: [
            'Agentic RAG embeds retrieval inside an autonomous, tool-using LLM loop. Instead of executing a single rigid retrieve-once pipeline, an Agentic RAG system plans steps, chooses which tools or indexes to query, inspects retrieved evidence, reformulates follow-up searches if gaps remain, and verifies that every claim matches retrieved sources before delivering the final answer.',
          ],
          code: `Agentic RAG Loop:
  1. Plan       -> Analyze complex question; identify needed sub-facts
  2. Select Tool-> Choose PDF vector search, keyword lookup, or table query
  3. Retrieve   -> Fetch candidate passages with source page numbers
  4. Evaluate   -> Is evidence sufficient and non-contradictory?
     - If NO: rewrite query & loop (up to max iterations)
     - If YES: synthesize grounded answer with citations`,
        },
        {
          heading: '11.4 When to Use Advanced or Agentic RAG',
          bullets: [
            'Use Query Rewriting + Hybrid Search + Reranking in almost every serious production RAG system.',
            'Use CRAG / relevance gating whenever strict PDF-only truthfulness and safe refusals are mandatory.',
            'Use Agentic RAG for comparative, multi-document research tasks—while enforcing strict step budgets and latency caps so loops never run endlessly.',
          ],
        },
      ],
    ],
  },
  {
    number: 12,
    title: 'Hallucination, Context Windows, Evaluation and Production',
    subtitle: 'Preventing unsupported answers, evaluating with RAGAS, security guardrails, and observability.',
    pages: [
      [
        {
          heading: '12.1 Hallucinations & Context Window Challenges',
          paragraphs: [
            'Hallucination occurs when an LLM generates plausible-sounding statements not supported by reality or by the retrieved source PDF. Two primary categories appear in RAG systems:',
          ],
          bullets: [
            'Intrinsic Hallucination: Directly contradicts facts written inside the retrieved PDF excerpts.',
            'Extrinsic Hallucination: Adds external facts or guesses absent from the retrieved PDF excerpts.',
            'Lost in the Middle: Empirical effect where LLMs attend strongly to the beginning and end of very long context windows but overlook details buried in the middle.',
          ],
        },
        {
          heading: '12.2 RAG Evaluation Framework (RAGAS Metrics)',
          table: {
            headers: ['Metric', 'Measures', 'Diagnosis if Low'],
            rows: [
              ['Context Precision', 'Signal-to-noise ratio of retrieved chunks', 'Improve chunking or add reranker'],
              ['Context Recall', 'Did retrieval capture all facts needed?', 'Increase top-K, try hybrid/multi-query'],
              ['Faithfulness', 'Are answer claims supported by context?', 'Tighten system prompt & temperature'],
              ['Answer Relevance', 'Does answer directly address the prompt?', 'Refine query rewriting & instructions'],
            ],
            colWidths: [120, 200, 185],
          },
        },
      ],
      [
        {
          heading: '12.3 Production Security & Guardrails',
          bullets: [
            'API Key Protection: Always store Gemini and vector DB credentials in server-side environment variables—never in frontend JavaScript.',
            'Prompt Injection Defense: Treat uploaded document text and user queries as untrusted data; separate instructions from context clearly.',
            'File Validation: Verify PDF extension, MIME type, %PDF- header bytes, and maximum file size before extraction.',
            'Citation Verification: Validate server-side that every returned page citation actually belongs to the retrieved chunks.',
            'Strict Refusal Gate: Return the exact unavailable message whenever relevance falls below threshold or context lacks the answer.',
          ],
        },
        {
          heading: '12.4 Performance & Monitoring Checklist',
          bullets: [
            'Latency Optimization: Stream responses, cache frequent embeddings/queries, and limit context size to high-signal chunks.',
            'Observability: Track retrieval hit rate, refusal rate, average similarity scores, token usage, and user thumbs-up/down feedback.',
            'Golden Test Set: Maintain 30–50 verified PDF questions—including out-of-scope traps—to catch regressions whenever chunking or prompts change.',
          ],
        },
      ],
    ],
  },
  {
    number: 13,
    title: 'Practical College AI Tutor RAG Project',
    subtitle: 'End-to-end architecture blueprint for building a strict PDF-only student learning application.',
    pages: [
      [
        {
          heading: '13.1 Project Scope & Architecture',
          paragraphs: [
            'The College AI Tutor RAG Project demonstrates how to turn a single authorized syllabus PDF into an interactive learning portal featuring module-wise notes, exact page citations, a PDF-only AI chatbot, quizzes, flashcards, and interview preparation.',
          ],
          code: `Reference Spring Boot Package Structure:
src/main/java/
  controller/   REST & page controllers (Notes, Chat, Quiz, Admin)
  service/      Business logic orchestrating ingestion & study modes
  repository/   Spring Data JPA interfaces for MySQL metadata
  entity/       Document, Module, Topic, Chunk, Quiz, Attempt entities
  dto/          Request/Response records with validation annotations
  config/       API client, CORS, upload limits, and security config
  rag/          Retrieval, threshold gating, prompt builder, citations
  pdf/          Page-by-page PDF extraction (e.g., Apache PDFBox)
  embedding/    Embedding generation & cosine similarity search`,
        },
        {
          heading: '13.2 Core REST API Endpoints',
          table: {
            headers: ['Method & Path', 'Responsibility'],
            rows: [
              ['POST /api/pdf/upload', 'Validate PDF, extract pages, chunk, embed, and store index'],
              ['GET  /api/pdf/file', 'Serve original PDF inline (#page=N) or as attachment download'],
              ['GET  /api/modules/{n}/notes', 'Return verbatim extracted topics and page numbers for module n'],
              ['GET  /api/search?q=...', 'Full-text keyword search inside extracted PDF chunks'],
              ['POST /api/rag/ask', 'Embed query, retrieve top-K chunks, generate strict cited answer'],
              ['POST /api/practice/quiz', 'Generate module MCQs with verified PDF sourcePage citations'],
            ],
            colWidths: [175, 330],
          },
        },
      ],
      [
        {
          heading: '13.3 Strict PDF-Only Safety Flow',
          bullets: [
            'Step 1: Confirm an authorized PDF index exists before answering any query.',
            'Step 2: Apply hybrid cosine + keyword retrieval with a strict minimum relevance threshold.',
            'Step 3: If no chunks qualify, return the exact refusal message immediately without calling the LLM.',
            'Step 4: Include ONLY retrieved chunk text labeled with [Page X] inside the prompt context.',
            'Step 5: Validate every cited page number returned by the LLM against the retrieved chunk page set.',
          ],
        },
        {
          heading: '13.4 Relational Data Model Summary',
          table: {
            headers: ['Table / Entity', 'Key Columns'],
            rows: [
              ['pdf_document', 'id, file_name, page_count, chunk_count, embedding_status, uploaded_at'],
              ['pdf_topic', 'id, module_number, title, start_page, end_page, content'],
              ['pdf_chunk', 'id, module_number, page_number, heading, content, embedding_json'],
              ['quiz_attempt', 'id, module_number, score, total, percentage, submitted_at'],
            ],
            colWidths: [130, 375],
          },
        },
        {
          heading: '13.5 Frontend UI Principles',
          bullets: [
            'Clear module progress dashboard showing Total Modules (14), Topics, Completed, and Progress %.',
            'Dedicated Notes Viewer with Bookmark, Mark Completed, Previous/Next buttons, and View Original PDF.',
            'Transparent AI Assistant displaying clickable [Page X] badges and expandable retrieved excerpts.',
          ],
        },
      ],
    ],
  },
  {
    number: 14,
    title: 'Mini Project and Learning Roadmap',
    subtitle: 'Capstone mini-project checklist, 8-week study schedule, and interview preparation guide.',
    pages: [
      [
        {
          heading: '14.1 Capstone Mini Project Specification',
          paragraphs: [
            'Build a working PDF-Only Study Assistant for any single course textbook or syllabus PDF. The project must satisfy strict grounding: zero external knowledge, accurate page citations, and clean refusal on out-of-scope prompts.',
          ],
          bullets: [
            'Milestone 1 (Ingestion): Validate PDF upload, extract text page-by-page, keep exact page numbers.',
            'Milestone 2 (Indexing): Split into overlapping chunks, compute embeddings, persist vector store.',
            'Milestone 3 (RAG Chat): Embed question, retrieve top-K chunks, gate on similarity threshold, cite [Page X].',
            'Milestone 4 (Practice): Generate MCQs, flashcards, and leveled interview questions strictly from PDF chunks.',
            'Milestone 5 (Quality): Verify out-of-PDF questions return the exact unavailable message.',
          ],
        },
        {
          heading: '14.2 8-Week LLM & RAG Learning Roadmap',
          table: {
            headers: ['Week', 'Focus Modules', 'Hands-On Deliverable'],
            rows: [
              ['Week 1', 'Modules 1–2', 'Run tokenizer inspection & compute cosine similarity'],
              ['Week 2', 'Modules 3–4', 'Diagram self-attention & experiment with quantization'],
              ['Week 3', 'Module 5', 'Write structured JSON prompts & compare temperatures'],
              ['Week 4', 'Module 6', 'Index 20 paragraphs into a vector DB with metadata'],
              ['Week 5', 'Modules 7–8', 'Build PDF chunker + hybrid BM25/vector retriever'],
              ['Week 6', 'Modules 9–10', 'Compare Naive RAG vs. LoRA use-case matrix'],
              ['Week 7', 'Modules 11–12', 'Add query rewrite, reranking & RAGAS eval set'],
              ['Week 8', 'Modules 13–14', 'Ship & demo College AI Tutor mini-project'],
            ],
            colWidths: [65, 110, 330],
          },
        },
      ],
      [
        {
          heading: '14.3 Interview Preparation Checklist',
          bullets: [
            'Basic: Explain LLMs, tokens, embeddings, cosine similarity, and why standalone LLMs hallucinate.',
            'Intermediate: Walk through Q-K-V self-attention, pre-training vs. SFT vs. RLHF/DPO, and the complete RAG workflow.',
            'Advanced: Compare chunking strategies, bi-encoders vs. cross-encoders, RRF hybrid search, HNSW vs. IVF, and LoRA vs. RAG.',
            'Technical & Practical: Design an Agentic RAG loop, defend against prompt injection, measure faithfulness/context recall, and justify page-citation verification.',
          ],
        },
        {
          heading: '14.4 Recommended Next Extensions',
          bullets: [
            'Automated Golden Evaluation Harness: Run 30 in-PDF and 10 out-of-PDF questions after every change.',
            'Per-Chapter Scoped Search: Allow students to restrict retrieval to one selected module.',
            'Flashcard Spaced Repetition: Schedule reviews based on which cards students mark Known vs. Review.',
            'Multimodal Page Previews: Pair extracted text with rendered diagram thumbnails for visual study.',
          ],
        },
        {
          heading: '14.5 Final Study Summary',
          paragraphs: [
            'Strong RAG engineering prioritizes clean PDF extraction, thoughtful chunking, faithful retrieval, and verifiable citations over flashy prompts. Master each stage from Module 1 through Module 14, test against real out-of-scope questions, and treat source grounding as a non-negotiable requirement.',
          ],
        },
      ],
    ],
  },
];

// --- PDF Rendering Constants (Orange & Charcoal Academic Palette) ---
const ORANGE = '#FF8C00';
const DARK_ORANGE = '#E87500';
const LIGHT_ORANGE = '#FFF4E6';
const INK = '#292929';
const MUTED = '#5C5752';
const LINE = '#E6DDD2';
const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 44;
const CONTENT_W = PAGE_W - MARGIN * 2;

function renderTable(doc: PDFKit.PDFDocument, table: TableData, startY: number): number {
  const colWidths =
    table.colWidths && table.colWidths.length === table.headers.length
      ? table.colWidths
      : table.headers.map(() => CONTENT_W / table.headers.length);

  // Scale widths to fit CONTENT_W cleanly
  const sumW = colWidths.reduce((a, b) => a + b, 0);
  const widths = colWidths.map((w) => (w / sumW) * CONTENT_W);

  let y = startY;
  const padX = 7;
  const padY = 5.5;

  // Header row
  doc.font('Helvetica-Bold').fontSize(8.5);
  const headerH = 22;
  doc.rect(MARGIN, y, CONTENT_W, headerH).fill(DARK_ORANGE);
  let x = MARGIN;
  for (let c = 0; c < table.headers.length; c++) {
    doc.fillColor('#FFFFFF').text(table.headers[c], x + padX, y + 6, {
      width: widths[c] - padX * 2,
      lineBreak: false,
    });
    x += widths[c];
  }
  y += headerH;

  // Body rows
  doc.font('Helvetica').fontSize(8.5);
  for (let r = 0; r < table.rows.length; r++) {
    const row = table.rows[r];
    let maxH = 18;
    for (let c = 0; c < row.length; c++) {
      const h = doc.heightOfString(row[c], { width: widths[c] - padX * 2 }) + padY * 2;
      if (h > maxH) maxH = h;
    }

    doc.rect(MARGIN, y, CONTENT_W, maxH).fill(r % 2 === 0 ? '#FFFFFF' : LIGHT_ORANGE);
    doc.rect(MARGIN, y, CONTENT_W, maxH).strokeColor(LINE).lineWidth(0.5).stroke();

    let rx = MARGIN;
    for (let c = 0; c < row.length; c++) {
      doc.fillColor(INK).text(row[c], rx + padX, y + padY, {
        width: widths[c] - padX * 2,
      });
      rx += widths[c];
    }
    y += maxH;
  }

  return y + 10;
}

function renderSectionBlock(doc: PDFKit.PDFDocument, block: SectionBlock, startY: number): number {
  let y = startY;

  // Heading
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK);
  doc.text(block.heading, MARGIN, y, { width: CONTENT_W });
  y = doc.y + 4;

  // Subtle orange rule under heading
  doc.moveTo(MARGIN, y).lineTo(MARGIN + 36, y).strokeColor(ORANGE).lineWidth(2).stroke();
  y += 8;

  if (block.paragraphs) {
    doc.font('Helvetica').fontSize(9.5).fillColor(INK);
    for (const para of block.paragraphs) {
      doc.text(para, MARGIN, y, { width: CONTENT_W, lineGap: 2.5 });
      y = doc.y + 6;
    }
  }

  if (block.bullets) {
    doc.font('Helvetica').fontSize(9.2).fillColor(INK);
    for (const bullet of block.bullets) {
      const colonIdx = bullet.indexOf(':');
      const bulletX = MARGIN + 12;
      const textW = CONTENT_W - 14;
      doc.fillColor(ORANGE).text('•', MARGIN + 2, y);
      if (colonIdx > 0 && colonIdx < 36) {
        const label = bullet.slice(0, colonIdx + 1);
        const rest = bullet.slice(colonIdx + 1);
        doc
          .font('Helvetica-Bold')
          .fillColor(INK)
          .text(label, bulletX, y, { width: textW, continued: true, lineGap: 2 })
          .font('Helvetica')
          .fillColor(INK)
          .text(rest, { width: textW, lineGap: 2 });
      } else {
        doc.font('Helvetica').fillColor(INK).text(bullet, bulletX, y, {
          width: textW,
          lineGap: 2,
        });
      }
      y = doc.y + 4;
    }
    y += 4;
  }

  if (block.code) {
    doc.font('Courier').fontSize(8.2);
    const codeH = doc.heightOfString(block.code, { width: CONTENT_W - 22 }) + 16;
    doc.roundedRect(MARGIN, y, CONTENT_W, codeH, 5).fill('#FAF6F0');
    doc.roundedRect(MARGIN, y, CONTENT_W, codeH, 5).strokeColor(LINE).lineWidth(0.75).stroke();
    doc.fillColor(INK).text(block.code, MARGIN + 11, y + 8, {
      width: CONTENT_W - 22,
      lineGap: 1.8,
    });
    y += codeH + 10;
  }

  if (block.table) {
    y = renderTable(doc, block.table, y);
  }

  return y + 8;
}

function drawFooter(doc: PDFKit.PDFDocument, pageNumber: number, totalPages: number): void {
  const footY = PAGE_H - 30;
  doc.moveTo(MARGIN, footY - 8).lineTo(PAGE_W - MARGIN, footY - 8).strokeColor(LINE).lineWidth(0.6).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(MUTED);
  doc.text('LLM & RAG Complete Student Notes (Updated)', MARGIN, footY, { lineBreak: false });
  doc.text(`Page ${pageNumber} of ${totalPages}`, PAGE_W - MARGIN - 80, footY, {
    width: 80,
    align: 'right',
    lineBreak: false,
  });
}

export function buildStudyPdfBuffer(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 0 },
      info: {
        Title: 'LLM & RAG Complete Student Notes (Updated)',
        Author: 'LLM & RAG Student Learning Notes',
        Subject: '14-Module Complete Student Guide to LLMs, Embeddings, Vector DBs, and RAG',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const totalPages = 2 + MODULES_DATA.length * 2; // 1 cover + 1 TOC + 28 module pages = 30 pages
    let currentPage = 1;

    // --- PAGE 1: COVER PAGE ---
    doc.rect(0, 0, PAGE_W, 18).fill(ORANGE);
    doc.rect(0, PAGE_H - 18, PAGE_W, 18).fill(DARK_ORANGE);

    doc.roundedRect(MARGIN, 110, 140, 26, 4).fill(LIGHT_ORANGE);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(DARK_ORANGE);
    doc.text('COMPLETE STUDY GUIDE', MARGIN + 14, 119, { lineBreak: false });

    doc.font('Helvetica-Bold').fontSize(34).fillColor(INK);
    doc.text('LLM & RAG', MARGIN, 165, { width: CONTENT_W });
    doc.fillColor(DARK_ORANGE).text('Complete Student Notes', MARGIN, 208, { width: CONTENT_W });
    doc.font('Helvetica').fontSize(15).fillColor(MUTED);
    doc.text('Updated 14-Module Edition for Full-Stack AI & RAG Learning', MARGIN, 260, {
      width: CONTENT_W,
    });

    doc.moveTo(MARGIN, 305).lineTo(PAGE_W - MARGIN, 305).strokeColor(ORANGE).lineWidth(2).stroke();

    // Summary box on cover
    doc.roundedRect(MARGIN, 340, CONTENT_W, 175, 10).fill(LIGHT_ORANGE);
    doc.roundedRect(MARGIN, 340, CONTENT_W, 175, 10).strokeColor('#F2D2A9').lineWidth(1).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK);
    doc.text('What This PDF Covers', MARGIN + 22, 362);

    const highlights = [
      '14 structured modules covering Generative AI, LLMs, Transformers, Fine-Tuning, and Prompting',
      'Deep dives into Tokenization, Embeddings, Vector Databases, Chunking, Hybrid Search & Reranking',
      'Complete RAG Workflow, Naive vs. Modular vs. GraphRAG, LoRA, Advanced & Agentic RAG',
      'Hallucination Defense, RAGAS Evaluation, College AI Tutor Project & 8-Week Roadmap',
    ];
    doc.font('Helvetica').fontSize(10).fillColor(INK);
    let hy = 390;
    for (const h of highlights) {
      doc.fillColor(ORANGE).text('•', MARGIN + 22, hy);
      doc.fillColor(INK).text(h, MARGIN + 35, hy, { width: CONTENT_W - 60, lineGap: 2 });
      hy = doc.y + 8;
    }

    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK);
    doc.text('Document Specifications', MARGIN, 560);
    doc.font('Courier').fontSize(9.5).fillColor(MUTED);
    doc.text('File:    LLM_RAG_Complete_Student_Notes_Updated.pdf', MARGIN, 584);
    doc.text('Modules: 14 Complete Learning Modules', MARGIN, 602);
    doc.text(`Pages:   ${totalPages} Text-Selectable Pages`, MARGIN, 620);
    doc.text('Format:  RAG-Ready Structured Headings, Tables & Examples', MARGIN, 638);

    // --- PAGE 2: TABLE OF CONTENTS ---
    doc.addPage();
    currentPage = 2;

    doc.font('Helvetica-Bold').fontSize(20).fillColor(INK);
    doc.text('Table of Contents', MARGIN, 54);
    doc.moveTo(MARGIN, 84).lineTo(MARGIN + 60, 84).strokeColor(ORANGE).lineWidth(2.5).stroke();
    doc.font('Helvetica').fontSize(9.5).fillColor(MUTED);
    doc.text(
      'All 14 modules aligned to exact original PDF page numbers for citations and notes navigation.',
      MARGIN,
      96,
      { width: CONTENT_W }
    );

    let tocY = 128;
    for (const mod of MODULES_DATA) {
      const startP = 3 + (mod.number - 1) * 2;
      const endP = startP + 1;

      doc.roundedRect(MARGIN, tocY, CONTENT_W, 40, 6).fill(mod.number % 2 === 1 ? '#FFFFFF' : LIGHT_ORANGE);
      doc.roundedRect(MARGIN, tocY, CONTENT_W, 40, 6).strokeColor(LINE).lineWidth(0.5).stroke();

      doc.font('Helvetica-Bold').fontSize(10).fillColor(DARK_ORANGE);
      doc.text(`Module ${String(mod.number).padStart(2, '0')}`, MARGIN + 12, tocY + 8, {
        width: 70,
        lineBreak: false,
      });

      doc.font('Helvetica-Bold').fontSize(10).fillColor(INK);
      doc.text(mod.title, MARGIN + 82, tocY + 8, { width: 350, lineBreak: false });

      doc.font('Helvetica').fontSize(8.2).fillColor(MUTED);
      doc.text(mod.subtitle, MARGIN + 82, tocY + 23, { width: 355, lineBreak: false });

      doc.font('Courier').fontSize(9).fillColor(INK);
      doc.text(`pp. ${startP}-${endP}`, PAGE_W - MARGIN - 62, tocY + 14, {
        width: 52,
        align: 'right',
        lineBreak: false,
      });

      tocY += 46;
    }

    drawFooter(doc, currentPage, totalPages);

    // --- PAGES 3..30: 14 MODULES (2 PAGES EACH) ---
    for (const mod of MODULES_DATA) {
      for (let pageIdx = 0; pageIdx < 2; pageIdx++) {
        doc.addPage();
        currentPage += 1;

        // Top running bar showing Module N explicitly for accurate extraction
        doc.rect(0, 0, PAGE_W, 6).fill(ORANGE);
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(DARK_ORANGE);
        doc.text(`Module ${mod.number}: ${mod.title}`, MARGIN, 26, {
          width: CONTENT_W,
          lineBreak: false,
        });

        let y = 52;
        if (pageIdx === 0) {
          // Big Module Banner Header on Page 1 of each module
          doc.roundedRect(MARGIN, y, CONTENT_W, 66, 8).fill(LIGHT_ORANGE);
          doc.roundedRect(MARGIN, y, CONTENT_W, 66, 8).strokeColor('#F2D2A9').lineWidth(0.8).stroke();
          doc.font('Helvetica-Bold').fontSize(17).fillColor(INK);
          doc.text(`Module ${mod.number}: ${mod.title}`, MARGIN + 16, y + 14, {
            width: CONTENT_W - 32,
          });
          doc.font('Helvetica').fontSize(9.5).fillColor(MUTED);
          doc.text(mod.subtitle, MARGIN + 16, doc.y + 4, {
            width: CONTENT_W - 32,
          });
          y += 84;
        } else {
          doc.moveTo(MARGIN, 44).lineTo(PAGE_W - MARGIN, 44).strokeColor(LINE).lineWidth(0.75).stroke();
          y = 58;
        }

        for (const section of mod.pages[pageIdx]) {
          y = renderSectionBlock(doc, section, y);
        }

        drawFooter(doc, currentPage, totalPages);
      }
    }

    doc.end();
  });
}

async function run() {
  const fileName = 'LLM_RAG_Complete_Student_Notes_Updated.pdf';
  console.log('Generating PDF:', fileName);
  const buffer = await buildStudyPdfBuffer();
  console.log(`PDF created: ${buffer.length} bytes`);

  // Save downloadable copy inside /data/ (and also write a copy to project root? Keep confined in /data/)
  savePdfBuffer(buffer);
  const outCopyPath = path.resolve(process.cwd(), 'data', fileName);
  fs.writeFileSync(outCopyPath, buffer);

  // Extract page-by-page using the app's exact extractor
  const { pages, pageCount } = await extractPdfPages(buffer);

  // Force clean mapping for cover (p1) & TOC (p2) -> Module 1, and double-check explicit module pages
  for (const p of pages) {
    if (p.pageNumber <= 2) {
      p.moduleNumber = 1;
    } else {
      const modIdx = Math.floor((p.pageNumber - 3) / 2) + 1;
      if (modIdx >= 1 && modIdx <= 14) {
        p.moduleNumber = modIdx;
      }
    }
  }

  const topics = buildTopicsFromPages(pages);
  const chunks = buildChunksFromPages(pages, topics, 1100, 200);

  console.log(`Extracted ${pageCount} pages, ${topics.length} topics, ${chunks.length} chunks.`);

  let embeddedChunkCount = 0;
  let embeddingStatus: PdfDocumentMeta['embeddingStatus'] = 'none';
  let embeddingError: string | undefined;

  try {
    console.log('Generating real vector embeddings via gemini-embedding-2...');
    const vectors = await embedTexts(chunks.map((c) => `${c.heading}\n${c.content}`));
    for (let i = 0; i < chunks.length; i++) {
      chunks[i].embedding = vectors[i];
    }
    embeddedChunkCount = chunks.length;
    embeddingStatus = 'complete';
    console.log(`Embedded ${embeddedChunkCount}/${chunks.length} chunks successfully!`);
  } catch (err) {
    embeddingStatus = 'failed';
    embeddingError = err instanceof Error ? err.message : String(err);
    console.warn('Embedding step did not complete:', embeddingError);
  }

  resetPracticeCache();

  const meta: PdfDocumentMeta = {
    fileName,
    uploadedAt: new Date().toISOString(),
    fileSizeBytes: buffer.length,
    pageCount,
    chunkCount: chunks.length,
    topicCount: topics.length,
    embeddedChunkCount,
    embeddingStatus,
    ...(embeddingError ? { embeddingError } : {}),
  };

  saveIndex({
    document: meta,
    pages,
    topics,
    chunks,
  });

  console.log('Saved RAG index to /data/rag_index.json');
}

const isDirectRun = process.argv[1]?.includes('generateStudyPdf');
if (isDirectRun) {
  import('dotenv/config').then(() =>
    run().catch((err) => {
      console.error(err);
      process.exit(1);
    })
  );
}
