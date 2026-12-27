const toPositiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const toNonNegativeNumber = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const DEFAULT_EMBEDDING_DIMENSIONS = 768;

const ragConfig = Object.freeze({
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
  embeddingDimensions: clamp(
    toPositiveInt(process.env.GEMINI_EMBEDDING_DIMENSIONS, DEFAULT_EMBEDDING_DIMENSIONS),
    128,
    3072,
  ),
  embeddingTaskDocument:
    process.env.GEMINI_EMBEDDING_DOCUMENT_TASK || "RETRIEVAL_DOCUMENT",
  embeddingTaskQuery:
    process.env.GEMINI_EMBEDDING_QUERY_TASK || "RETRIEVAL_QUERY",
  embeddingTimeoutMs: toPositiveInt(process.env.GEMINI_EMBEDDING_TIMEOUT_MS, 15000),
  embeddingMaxRetries: toPositiveInt(process.env.GEMINI_EMBEDDING_MAX_RETRIES, 2),
  vectorIndexName: process.env.MONGODB_VECTOR_INDEX || "knowledge_chunks_vector_index",
  vectorNumCandidates: toPositiveInt(process.env.RAG_NUM_CANDIDATES, 80),
  retrievalTopK: toPositiveInt(process.env.RAG_TOP_K, 5),
  minScore: toNonNegativeNumber(process.env.RAG_MIN_SCORE, 0.55),
  maxContextChunks: toPositiveInt(process.env.RAG_MAX_CONTEXT_CHUNKS, 5),
  maxChunkChars: toPositiveInt(process.env.RAG_MAX_CHUNK_CHARS, 1200),
  chunkOverlapChars: toPositiveInt(process.env.RAG_CHUNK_OVERLAP_CHARS, 120),
});

export { ragConfig };
