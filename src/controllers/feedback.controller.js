import Review from "../models/Review.js";
import Feedback from "../models/Feedback.js";

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const sanitizeText = (value) => (typeof value === "string" ? value.trim() : "");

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
    const rating = Number(req.body?.rating);
    const message = sanitizeText(req.body?.message);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw createError("Rating must be an integer between 1 and 5.", 400);
    }
    if (!message) {
      throw createError("Review message is required.", 400);
    }
    if (message.length > 600) {
      throw createError("Review message must not exceed 600 characters.", 400);
    }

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
    const name = sanitizeText(req.body?.name);
    const contact = sanitizeText(req.body?.contact);
    const message = sanitizeText(req.body?.message);
    const rawType = sanitizeText(req.body?.type).toLowerCase();
    const type = rawType === "complaint" ? "complaint" : "feedback";

    if (name.length > 80) throw createError("Name must not exceed 80 characters.", 400);
    if (contact.length > 120) throw createError("Contact must not exceed 120 characters.", 400);
    if (!message) throw createError("Message is required.", 400);
    if (message.length > 1200) throw createError("Message must not exceed 1200 characters.", 400);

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
