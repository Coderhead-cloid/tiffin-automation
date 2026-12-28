const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    whatsappNumber: {
      type: String,
      required: [true, 'WhatsApp number is required'],
      trim: true,
      match: [/^\+?[0-9]{10,15}$/, 'Please enter a valid WhatsApp number (10–15 digits)'],
    },
    address: {
      type: String,
      required: [true, 'Delivery address is required'],
      trim: true,
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    planType: {
      type: String,
      enum: ['Lunch', 'Dinner', 'Both'],
      required: [true, 'Plan type is required'],
      default: 'Both',
    },
    mealPreference: {
      type: String,
      enum: ['Veg', 'Non-Veg'],
      required: [true, 'Meal preference is required'],
      default: 'Veg',
    },
    dietaryNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Dietary notes cannot exceed 300 characters'],
    },
    pricePerTiffin: {
      type: Number,
      required: [true, 'Price per tiffin is required'],
      min: [0, 'Price per tiffin cannot be negative'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
      default: Date.now,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

customerSchema.index({ isActive: 1, planType: 1 });
customerSchema.index({ whatsappNumber: 1 });

module.exports = mongoose.model('Customer', customerSchema);
