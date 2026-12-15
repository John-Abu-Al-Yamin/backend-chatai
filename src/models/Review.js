import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema(
  {
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [1, "Rating must be at least 1"],
      max: [5, "Rating must be at most 5"],
    },
    message: {
      type: String,
      required: [true, "Review message is required"],
      trim: true,
      maxlength: [600, "Review message must not exceed 600 characters"],
    },
  },
  { timestamps: true }
);

reviewSchema.index({ createdAt: -1 });

const Review = mongoose.model("Review", reviewSchema);

export default Review;
