import dotenv from "dotenv";
import mongoose from "mongoose";

import connectDB from "../config/db.js";
import { ingestAllKnowledge } from "../services/ingestion.service.js";
import { getEmbeddingConfig } from "../services/embedding.service.js";

dotenv.config();

const printSummary = (label, summary) => {
  console.log(`\n[${label}]`);
  console.log(JSON.stringify(summary, null, 2));
};

const run = async () => {
  const startedAt = Date.now();
  try {
    await connectDB();

    const embedding = getEmbeddingConfig();
    console.log("[knowledge-ingest] Starting ingestion");
    console.log(`[knowledge-ingest] Embedding model: ${embedding.model}`);
    console.log(`[knowledge-ingest] Dimensions: ${embedding.dimensions}`);
    console.log(`[knowledge-ingest] Document task type: ${embedding.documentTaskType}`);

    const result = await ingestAllKnowledge();
    printSummary("menu", result.menu);
    printSummary("restaurant", result.restaurant);
    printSummary("totals", { ...result.totals, durationMs: Date.now() - startedAt });

    if ((result.totals.errors || 0) > 0) {
      console.error("[knowledge-ingest] Completed with errors.");
      process.exitCode = 1;
    } else {
      console.log("[knowledge-ingest] Completed successfully.");
    }
  } catch (error) {
    console.error("[knowledge-ingest] Failed:", error?.message || error);
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }
};

run();
