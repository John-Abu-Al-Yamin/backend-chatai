import KnowledgeChunk from "../models/KnowledgeChunk.js";
import { ragConfig } from "../config/rag.config.js";
import { embedText } from "./embedding.service.js";
import { ensureVectorIndexReady } from "./vector-index.service.js";

const MAX_QUESTION_LENGTH = 2000;

const createRagError = (message, statusCode = 500, cause) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (cause) error.cause = cause;
  return error;
};

const normalizeQuestion = (question) => {
  if (typeof question !== "string") return "";
  return question.trim();
};

const clampInt = (value, fallback, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
};

const clampScore = (value, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
};

const normalizeSourceTypeFilter = (sourceType) => {
  if (typeof sourceType === "string" && sourceType.trim()) {
    return sourceType.trim();
  }
  if (Array.isArray(sourceType)) {
    const values = sourceType
      .filter((v) => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 1) return values[0];
    if (values.length > 1) return { $in: values };
  }
  return undefined;
};

const buildVectorSearchStage = ({ queryVector, indexName, numCandidates, limit, sourceType, filter = {} }) => {
  const vectorFilter = { isActive: true, ...filter };
  const normalizedSourceType = normalizeSourceTypeFilter(sourceType ?? filter.sourceType);
  if (normalizedSourceType !== undefined) {
    vectorFilter.sourceType = normalizedSourceType;
  } else {
    delete vectorFilter.sourceType;
  }

  return {
    $vectorSearch: {
      index: indexName,
      path: "embedding",
      queryVector,
      numCandidates,
      limit,
      filter: vectorFilter,
    },
  };
};

const mapRetrievedChunk = (doc) => ({
  id: doc?._id ? String(doc._id) : undefined,
  sourceType: doc?.sourceType || null,
  sourceId: doc?.sourceId || null,
  chunkIndex: Number.isFinite(Number(doc?.chunkIndex)) ? Number(doc.chunkIndex) : null,
  title: typeof doc?.title === "string" ? doc.title : "",
  content: typeof doc?.content === "string" ? doc.content : "",
  score: typeof doc?.score === "number" ? doc.score : Number(doc?.score) || 0,
  metadata: doc?.metadata && typeof doc.metadata === "object" ? doc.metadata : {},
});

const dedupeChunks = (chunks) => {
  const seen = new Set();
  const out = [];
  for (const chunk of chunks) {
    const key = [
      chunk.sourceType || "",
      chunk.sourceId || "",
      chunk.chunkIndex ?? "",
      (chunk.content || "").trim().toLowerCase(),
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(chunk);
  }
  return out;
};

const formatRetrievedContext = (chunks, { maxChunks = ragConfig.maxContextChunks, maxChars = ragConfig.maxChunkChars } = {}) => {
  const selected = dedupeChunks(Array.isArray(chunks) ? chunks : []).slice(0, maxChunks);
  if (selected.length === 0) return "";

  const sections = [];
  let totalChars = 0;

  for (const [index, chunk] of selected.entries()) {
    const title = (chunk.title || "Knowledge").trim();
    const sourceType = (chunk.sourceType || "unknown").trim();
    const score = Number.isFinite(chunk.score) ? chunk.score.toFixed(3) : "n/a";
    let content = (chunk.content || "").trim();
    if (!content) continue;

    const header = `[${index + 1}] ${title} (source: ${sourceType}, relevance: ${score})`;
    const available = Math.max(0, maxChars - header.length - 2);
    if (available <= 0) break;
    if (content.length > available) {
      content = `${content.slice(0, Math.max(0, available - 1)).trim()}…`;
    }

    const section = `${header}\n${content}`;
    if (totalChars + section.length > maxChars * maxChunks && sections.length > 0) break;
    sections.push(section);
    totalChars += section.length;
  }

  if (sections.length === 0) return "";
  return [
    "RETRIEVED RESTAURANT KNOWLEDGE (use only what is relevant; verify prices/availability from structured DB when needed):",
    ...sections,
  ].join("\n\n");
};

const emptyRetrievalResult = ({ question, reason = "no_results", error = null, meta = {} }) => ({
  ok: error ? false : true,
  question,
  chunks: [],
  context: "",
  reason,
  error: error ? { message: error.message, statusCode: error.statusCode || 500 } : null,
  meta,
});

const retrieveRelevantKnowledge = async (question, options = {}) => {
  const startedAt = Date.now();
  const normalizedQuestion = normalizeQuestion(question);
  const minScore = clampScore(options.minScore ?? ragConfig.minScore, ragConfig.minScore);
  const topK = clampInt(options.topK ?? ragConfig.retrievalTopK, ragConfig.retrievalTopK, 1, 20);
  const numCandidates = clampInt(
    options.numCandidates ?? ragConfig.vectorNumCandidates,
    ragConfig.vectorNumCandidates,
    topK,
    500,
  );
  const maxContextChunks = clampInt(
    options.maxContextChunks ?? ragConfig.maxContextChunks,
    ragConfig.maxContextChunks,
    1,
    topK,
  );

  const deps = {
    embedText: options._embedText || embedText,
    ensureVectorIndexReady: options._ensureVectorIndexReady || ensureVectorIndexReady,
    aggregate: options._aggregate || ((pipeline) => KnowledgeChunk.aggregate(pipeline)),
  };

  if (!normalizedQuestion) {
    return emptyRetrievalResult({
      question: normalizedQuestion,
      reason: "invalid_question",
      error: createRagError("Question is required for retrieval.", 400),
      meta: { latencyMs: Date.now() - startedAt },
    });
  }

  if (normalizedQuestion.length > MAX_QUESTION_LENGTH) {
    return emptyRetrievalResult({
      question: normalizedQuestion,
      reason: "invalid_question",
      error: createRagError(`Question must not exceed ${MAX_QUESTION_LENGTH} characters.`, 400),
      meta: { latencyMs: Date.now() - startedAt },
    });
  }

  try {
    await deps.ensureVectorIndexReady({
      indexName: ragConfig.vectorIndexName,
      expectedDimensions: ragConfig.embeddingDimensions,
      expectedSimilarity: "cosine",
    });

    const embedding = await deps.embedText({
      text: normalizedQuestion,
      taskType: ragConfig.embeddingTaskQuery,
      model: ragConfig.embeddingModel,
      outputDimensionality: ragConfig.embeddingDimensions,
    });

    const pipeline = [
      buildVectorSearchStage({
        queryVector: embedding.values,
        indexName: ragConfig.vectorIndexName,
        numCandidates,
        limit: topK,
        sourceType: options.sourceType,
        filter: options.filter,
      }),
      {
        $project: {
          _id: 1,
          sourceType: 1,
          sourceId: 1,
          chunkIndex: 1,
          title: 1,
          content: 1,
          metadata: 1,
          score: { $meta: "vectorSearchScore" },
        },
      },
    ];

    const rawResults = await deps.aggregate(pipeline);
    const mapped = (Array.isArray(rawResults) ? rawResults : []).map(mapRetrievedChunk);
    const filtered = mapped.filter((chunk) => chunk.score >= minScore);
    const chunks = dedupeChunks(filtered).slice(0, maxContextChunks);
    const context = formatRetrievedContext(chunks, { maxChunks: maxContextChunks, maxChars: ragConfig.maxChunkChars });

    const meta = {
      latencyMs: Date.now() - startedAt,
      topK,
      numCandidates,
      minScore,
      maxContextChunks,
      retrievedCount: mapped.length,
      filteredCount: filtered.length,
      returnedCount: chunks.length,
      embeddingModel: embedding.model,
      embeddingDimensions: embedding.dimensions,
      indexName: ragConfig.vectorIndexName,
    };

    console.log(
      `[rag] retrieval ok questionChars=${normalizedQuestion.length} retrieved=${meta.retrievedCount} returned=${meta.returnedCount} latencyMs=${meta.latencyMs}`,
    );

    return {
      ok: true,
      question: normalizedQuestion,
      chunks,
      context,
      reason: chunks.length > 0 ? "ok" : "no_relevant_results",
      error: null,
      meta,
    };
  } catch (error) {
    const meta = {
      latencyMs: Date.now() - startedAt,
      topK,
      numCandidates,
      minScore,
      maxContextChunks,
      indexName: ragConfig.vectorIndexName,
    };

    console.error("[rag] retrieval failed:", {
      message: error?.message,
      statusCode: error?.statusCode,
      details: error?.details,
      latencyMs: meta.latencyMs,
    });

    return emptyRetrievalResult({
      question: normalizedQuestion,
      reason: "retrieval_error",
      error: createRagError(
        error?.message || "RAG retrieval failed.",
        error?.statusCode || 503,
        error,
      ),
      meta,
    });
  }
};

export {
  retrieveRelevantKnowledge,
  formatRetrievedContext,
  buildVectorSearchStage,
  dedupeChunks,
  normalizeSourceTypeFilter,
};
