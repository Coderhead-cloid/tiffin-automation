const mongoose = require('mongoose');

const extraItemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: [true, 'Extra item name is required'],
      trim: true,
    },
    price: {
      type: Number,
      required: [true, 'Extra item price is required'],
      min: [0, 'Price cannot be negative'],
    },
  },
  { _id: false }
);

const dailyLogSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: [true, 'Log date is required'],
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'Customer reference is required'],
    },
    mealType: {
      type: String,
      enum: ['Lunch', 'Dinner'],
      required: [true, 'Meal type is required'],
    },
    status: {
      type: String,
      enum: ['Delivered', 'Skipped', 'Pending'],
      default: 'Pending',
    },
    extraItems: {
      type: [extraItemSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Notes cannot exceed 300 characters'],
    },
  },
  { timestamps: true }
);

dailyLogSchema.index({ date: 1, customerId: 1, mealType: 1 }, { unique: true });
dailyLogSchema.index({ customerId: 1, date: -1 });

module.exports = mongoose.model('DailyLog', dailyLogSchema);
