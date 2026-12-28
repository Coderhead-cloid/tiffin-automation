const mongoose = require('mongoose');

const dailyMenuSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: [true, 'Menu date is required'],
      unique: true,
    },
    lunchItems: {
      type: [String],
      default: [],
    },
    lunchNonVegItems: {
      type: [String],
      default: [],
    },
    dinnerItems: {
      type: [String],
      default: [],
    },
    dinnerNonVegItems: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DailyMenu', dailyMenuSchema);
