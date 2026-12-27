import { ai } from "../config/ai.config.js";
import { ragConfig } from "../config/rag.config.js";

const createEmbeddingError = (message, statusCode, cause, fatal = false) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.fatal = fatal;
  if (cause) error.cause = cause;
  return error;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableEmbeddingError = (error) => {
  const status = error?.status ?? error?.statusCode ?? error?.cause?.status;
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  const message = String(error?.message || error?.cause?.message || "").toLowerCase();
  return (
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("rate") ||
    message.includes("temporar") ||
    message.includes("unavailable") ||
    message.includes("econnreset") ||
    message.includes("fetch failed")
  );
};

const normalizeVector = (values) => {
  if (!Array.isArray(values) || values.length === 0) return values;
  let sumSquares = 0;
  for (const value of values) {
    const n = Number(value);
    if (!Number.isFinite(n)) {
      throw createEmbeddingError("Embedding vector contains a non-numeric value.", 502, undefined, true);
    }
    sumSquares += n * n;
  }
  if (sumSquares === 0) return values.map(() => 0);
  const norm = Math.sqrt(sumSquares);
  // If already normalized (common for 3072 default), keep as-is.
  if (Math.abs(norm - 1) < 1e-3) return values.map((v) => Number(v));
  return values.map((v) => Number(v) / norm);
};

const shouldNormalizeForModel = (model, dimensions) => {
  const normalizedModel = String(model || "").toLowerCase();
  // gemini-embedding-001 requires manual normalization for non-3072 dims per docs.
  if (normalizedModel.includes("gemini-embedding-001")) {
    return Number(dimensions) !== 3072;
  }
  // gemini-embedding-2 auto-normalizes truncated dims per docs.
  return false;
};

const extractEmbeddingValues = (response) => {
  const embedding = response?.embeddings?.[0];
  const values = embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw createEmbeddingError("Embedding API returned no embedding values.", 502, undefined, true);
  }
  return values;
};

const withTimeout = async (promise, timeoutMs, label) => {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms.`);
      err.name = "TimeoutError";
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
};

const embedText = async ({
  text,
  taskType = ragConfig.embeddingTaskDocument,
  title,
  model = ragConfig.embeddingModel,
  outputDimensionality = ragConfig.embeddingDimensions,
  timeoutMs = ragConfig.embeddingTimeoutMs,
  maxRetries = ragConfig.embeddingMaxRetries,
} = {}) => {
  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) {
    throw createEmbeddingError("Cannot generate embedding for empty text.", 400);
  }

  const config = {
    taskType,
    outputDimensionality,
  };
  if (title && taskType === "RETRIEVAL_DOCUMENT") {
    config.title = String(title).slice(0, 256);
  }

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await withTimeout(
        ai.models.embedContent({
          model,
          contents: normalizedText,
          config,
        }),
        timeoutMs,
        "Embedding request",
      );

      let values = extractEmbeddingValues(response).map((v) => Number(v));
      if (shouldNormalizeForModel(model, outputDimensionality)) {
        values = normalizeVector(values);
      }

      if (outputDimensionality && values.length !== outputDimensionality) {
        throw createEmbeddingError(
          `Embedding API returned ${values.length} dimensions, expected ${outputDimensionality}.`,
          502,
          undefined,
          true,
        );
      }

      return {
        values,
        model,
        dimensions: values.length,
        taskType,
      };
    } catch (error) {
      lastError = error;
      if (error?.fatal) break;
      const retryable = isRetryableEmbeddingError(error);
      if (!retryable || attempt === maxRetries) {
        break;
      }
      const delayMs = Math.min(1000 * 2 ** attempt, 4000);
      console.warn(
        `[embeddings] Retry ${attempt + 1}/${maxRetries} after error: ${error?.message || error}`,
      );
      await sleep(delayMs);
    }
  }

  if (lastError?.fatal) {
    throw lastError;
  }

  const isTimeout =
    lastError?.name === "AbortError" ||
    lastError?.name === "TimeoutError" ||
    /timeout|timed out/i.test(String(lastError?.message || ""));
  const status = lastError?.status || lastError?.statusCode;

  throw createEmbeddingError(
    isTimeout
      ? "Embedding service timed out. Please try again."
      : "Embedding service is temporarily unavailable.",
    isTimeout ? 504 : status === 429 ? 503 : 502,
    lastError,
  );
};

const embedTexts = async ({
  texts,
  taskType = ragConfig.embeddingTaskDocument,
  title,
  model = ragConfig.embeddingModel,
  outputDimensionality = ragConfig.embeddingDimensions,
} = {}) => {
  if (!Array.isArray(texts)) {
    throw createEmbeddingError("texts must be an array.", 400);
  }

  const results = [];
  for (const text of texts) {
    // Sequential to avoid rate-limit spikes; callers can batch at higher level.
    const result = await embedText({
      text,
      taskType,
      title,
      model,
      outputDimensionality,
    });
    results.push(result);
  }
  return results;
};

const getEmbeddingConfig = () => ({
  model: ragConfig.embeddingModel,
  dimensions: ragConfig.embeddingDimensions,
  documentTaskType: ragConfig.embeddingTaskDocument,
  queryTaskType: ragConfig.embeddingTaskQuery,
  vectorIndexName: ragConfig.vectorIndexName,
});

export { embedText, embedTexts, getEmbeddingConfig, normalizeVector };
