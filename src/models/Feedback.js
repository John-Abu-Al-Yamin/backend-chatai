import mongoose from "mongoose";

const feedbackSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      maxlength: [80, "Name must not exceed 80 characters"],
      default: "",
    },
    contact: {
      type: String,
      trim: true,
      maxlength: [120, "Contact must not exceed 120 characters"],
      default: "",
    },
    message: {
      type: String,
      required: [true, "Message is required"],
      trim: true,
      maxlength: [1200, "Message must not exceed 1200 characters"],
    },
    type: {
      type: String,
      enum: ["complaint", "feedback"],
      default: "feedback",
    },
  },
  { timestamps: true }
);

feedbackSchema.index({ createdAt: -1 });

const Feedback = mongoose.model("Feedback", feedbackSchema);

export default Feedback;
