import dotenv from "dotenv";
import mongoose from "mongoose";

import connectDB from "../config/db.js";
import { getEmbeddingConfig } from "../services/embedding.service.js";
import {
  getAtlasVectorIndexDefinition,
  getVectorIndexStatus,
} from "../services/vector-index.service.js";

dotenv.config();

const run = async () => {
  try {
    await connectDB();

    const embedding = getEmbeddingConfig();
    console.log("[rag-index-check] Embedding config:", embedding);
    console.log("[rag-index-check] Expected Atlas Vector Search index definition:");
    console.log(JSON.stringify(getAtlasVectorIndexDefinition(), null, 2));

    const status = await getVectorIndexStatus({
      indexName: embedding.vectorIndexName,
      expectedDimensions: embedding.dimensions,
      expectedSimilarity: "cosine",
    });

    console.log("[rag-index-check] Status:");
    console.log(JSON.stringify(status, null, 2));

    if (!status.ok) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("[rag-index-check] Failed:", error?.message || error);
    if (error?.details) {
      console.error("[rag-index-check] Details:", JSON.stringify(error.details, null, 2));
    }
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch {
      // ignore
    }
  }
};

run();
