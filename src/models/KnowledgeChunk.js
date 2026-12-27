import mongoose from "mongoose";

const knowledgeChunkSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      required: [true, "Source type is required"],
      enum: ["menu_item", "restaurant_info", "faq", "document"],
      trim: true,
      index: true,
    },
    sourceId: {
      type: String,
      required: [true, "Source ID is required"],
      trim: true,
      index: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    title: {
      type: String,
      required: [true, "Chunk title is required"],
      trim: true,
      maxlength: 300,
    },
    content: {
      type: String,
      required: [true, "Chunk content is required"],
      trim: true,
      maxlength: 8000,
    },
    contentHash: {
      type: String,
      required: [true, "Content hash is required"],
      trim: true,
      index: true,
    },
    embedding: {
      type: [Number],
      required: [true, "Embedding is required"],
      default: undefined,
    },
    embeddingModel: {
      type: String,
      required: [true, "Embedding model is required"],
      trim: true,
    },
    embeddingDimensions: {
      type: Number,
      required: true,
      min: 1,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

knowledgeChunkSchema.index(
  { sourceType: 1, sourceId: 1, chunkIndex: 1 },
  { unique: true },
);

knowledgeChunkSchema.index({ sourceType: 1, isActive: 1 });

const KnowledgeChunk = mongoose.model("KnowledgeChunk", knowledgeChunkSchema);

export default KnowledgeChunk;
