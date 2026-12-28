const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
      maxlength: [100, 'Item name cannot exceed 100 characters'],
    },
    category: {
      type: String,
      enum: ['Veg Main', 'Non-Veg Main', 'Rice & Biryani', 'Breads', 'Sides & Raita', 'Drinks & Dessert'],
      default: 'Veg Main',
    },
    isVeg: {
      type: Boolean,
      default: true,
    },
    hasHalfFull: {
      type: Boolean,
      default: false,
    },
    priceHalf: {
      type: Number,
      default: null,
      min: 0,
    },
    priceFull: {
      type: Number,
      required: [true, 'Full / Regular price is required'],
      min: 0,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

menuItemSchema.index({ isAvailable: 1, category: 1 });

module.exports = mongoose.model('MenuItem', menuItemSchema);
