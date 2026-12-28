import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20000,
    },
    intent: {
      type: String,
      enum: ["none", "reservation", "contact_staff"],
      default: "none",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {_id: false},
);

const conversationSchema = new mongoose.Schema(
  {
    messages: {
      type: [messageSchema],
      default: [],
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

conversationSchema.index({updatedAt: -1});

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
