import RestaurantInfo from "../models/RestaurantInfo.js";

export const getRestaurantInfo = async (req, res, next) => {
  try {
    const restaurantInfo = await RestaurantInfo.findOne({});

    if (!restaurantInfo) {
      const error = new Error("Restaurant information not found");
      error.statusCode = 404;
      throw error;
    }

    res.status(200).json({
      success: true,
      data: restaurantInfo,
    });
  } catch (error) {
    next(error);
  }
};
