import Review from "../models/Review.js";
import Feedback from "../models/Feedback.js";

export const getReviews = async (req, res, next) => {
  try {
    const reviews = await Review.find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .select("rating message createdAt")
      .lean();

    res.status(200).json({
      success: true,
      count: reviews.length,
      data: reviews,
    });
  } catch (error) {
    next(error);
  }
};

export const createReview = async (req, res, next) => {
  try {
    const { rating, message } = req.body;

    const review = await Review.create({ rating, message });

    res.status(201).json({
      success: true,
      data: {
        _id: review._id,
        rating: review.rating,
        message: review.message,
        createdAt: review.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getFeedback = async (req, res, next) => {
  try {
    const feedback = await Feedback.find({})
      .sort({ createdAt: -1 })
      .select("name contact message type createdAt")
      .lean();

    res.status(200).json({
      success: true,
      count: feedback.length,
      data: feedback,
    });
  } catch (error) {
    next(error);
  }
};

export const createFeedback = async (req, res, next) => {
  try {
    const { name, contact, message, type } = req.body;

    const feedback = await Feedback.create({ name, contact, message, type });

    res.status(201).json({
      success: true,
      data: {
        _id: feedback._id,
        type: feedback.type,
        createdAt: feedback.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};
