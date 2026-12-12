import Menu from "../models/Menu.js";

export const getMenu = async (req, res, next) => {
  try {
    const menu = await Menu.find({});

    res.status(200).json({
      success: true,
      count: menu.length,
      data: menu,
    });
  } catch (error) {
    next(error);
  }
};
