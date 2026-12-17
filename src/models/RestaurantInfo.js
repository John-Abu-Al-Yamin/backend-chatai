import mongoose from "mongoose";

// Working Hours Schema
const workingHoursSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      required: true,
      enum: [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ],
    },

    open: {
      type: String,
      default: null,
    },

    close: {
      type: String,
      default: null,
    },

    isClosed: {
      type: Boolean,
      default: false,
    },
  },
  {_id: false},
);

// Recurring Activities Schema
const activitySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },

  description: {
    type: String,
    default: "",
  },

  day: {
    type: String,
    required: true,
    enum: [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ],
  },

  startTime: {
    type: String,
    default: null,
  },

  endTime: {
    type: String,
    default: null,
  },

  details: {
    performer: {
      type: String,
      default: null,
    },

    musicType: {
      type: String,
      default: null,
    },

    atmosphere: {
      type: String,
      default: null,
    },

    entranceFee: {
      type: Number,
      default: 0,
    },

    reservationRequired: {
      type: Boolean,
      default: false,
    },

    additionalInfo: {
      type: String,
      default: "",
    },
  },

  isActive: {
    type: Boolean,
    default: true,
  },
});

// Special Events Schema
const eventSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: "",
    },

    date: {
      type: Date,
      required: true,
    },

    startTime: {
      type: String,
      default: null,
    },

    endTime: {
      type: String,
      default: null,
    },

    details: {
      performer: {
        type: String,
        default: null,
      },

      musicType: {
        type: String,
        default: null,
      },

      entranceFee: {
        type: Number,
        default: 0,
      },

      reservationRequired: {
        type: Boolean,
        default: false,
      },

      additionalInfo: {
        type: String,
        default: "",
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {timestamps: true},
);

// Main Restaurant Information Schema
const restaurantInfoSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    workingHours: {
      type: [workingHoursSchema],
      default: [],
    },

    recurringActivities: {
      type: [activitySchema],
      default: [],
    },

    events: {
      type: [eventSchema],
      default: [],
    },
  },
  {timestamps: true},
);

const RestaurantInfo = mongoose.model("RestaurantInfo", restaurantInfoSchema);

export default RestaurantInfo;
