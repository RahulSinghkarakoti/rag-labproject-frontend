export const SUPPORTED_EMBEDDING_MODELS = [
  {
    id: "all-MiniLM-L6-v2",
    name: "all-MiniLM-L6-v2",
    label: "all-MiniLM-L6-v2 (384-dim, Fast)",
    dimension: 384,
  },
  {
    id: "BAAI/bge-large-en-v1.5",
    name: "BAAI/bge-large-en-v1.5",
    label: "BAAI/bge-large-en-v1.5 (1024-dim, High Accuracy)",
    dimension: 1024,
  },
] as const;

export type SupportedEmbeddingModelId =
  (typeof SUPPORTED_EMBEDDING_MODELS)[number]["id"];

export type ChunkingConfig = {
  strategy: "recursive" | "markdown" | "semantic" | "character";
  chunk_size: number;
  chunk_overlap: number;
};

export type EmbeddingConfig = {
  model: string;
  provider?: string;
  // dimension?: number;
};

export type IndexingConfig = {
  retriever: "similarity" | "mmr" | "similarity-score-threshold";
  top_k: number;
  similarity_threshold: number;
  reranking: boolean;
  citations: boolean;
};

export type KnowledgeBase = {
  id: string;
  project_id: string;
  name: string;
  description?: string | null;
  chunking_config: ChunkingConfig;
  embedding_config: EmbeddingConfig;
  indexing_config: IndexingConfig;
  document_count: number;
  created_at?: string;
  updated_at?: string;
};

export type CreateKnowledgeBaseInput = {
  name: string;
  description?: string;
  chunking_config: ChunkingConfig;
  embedding_config: EmbeddingConfig;
  // indexing_config: IndexingConfig;
};

export type UpdateKnowledgeBaseInput = {
  name?: string;
  description?: string | null;
  chunking_config?: ChunkingConfig;
  embedding_config?: EmbeddingConfig;
  reindex_documents?: boolean;
};

export type KnowledgeBaseStats = {
  knowledge_base_id: string;
  total_documents: number;
  total_chunks: number;
  total_tokens: number;
  storage_size_bytes: number;
  status_counts: Record<string, number>;
};
