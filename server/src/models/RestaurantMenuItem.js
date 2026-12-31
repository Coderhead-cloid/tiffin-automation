const mongoose = require('mongoose');

const MENU_CATEGORIES = [
  'dessert',
  'tandoori',
  'sweets',
  'shakes',
  'snacks',
  'roti',
  'main course',
  'meals',
];

const mealAddItemSchema = new mongoose.Schema(
  {
    foodId: {
      type: String,
      trim: true,
      default: '',
    },
    foodName: {
      type: String,
      required: [true, 'Meal add-on item name is required'],
      trim: true,
    },
    foodQuantity: {
      type: String,
      trim: true,
      default: '1',
    },
    price: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

const restaurantMenuItemSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: [true, 'Restaurant reference is required'],
      index: true,
    },
    category: {
      type: String,
      enum: MENU_CATEGORIES,
      required: [true, 'Category is required'],
      lowercase: true,
      trim: true,
      index: true,
    },
    foodId: {
      type: String,
      required: [true, 'Food ID is required'],
      trim: true,
      uppercase: true,
    },
    foodName: {
      type: String,
      required: [true, 'Food name is required'],
      trim: true,
      maxlength: [120, 'Food name cannot exceed 120 characters'],
    },
    foodQuantity: {
      type: String,
      required: [true, 'Food quantity is required'],
      trim: true,
      // e.g. "Half", "Full", "2 pcs", "300 ml", "1 plate"
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price cannot be negative'],
    },
    // Used when category === 'meals' ("meals add items" in schema diagram)
    mealAddItems: {
      type: [mealAddItemSchema],
      default: [],
    },
    // Sync metadata for OpenSearch indexing
    openSearch: {
      indexName: {
        type: String,
        default: 'restaurant_menu',
      },
      documentId: {
        type: String,
        default: '',
      },
      lastSyncedAt: {
        type: Date,
        default: null,
      },
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Unique food ID per restaurant
restaurantMenuItemSchema.index({ restaurantId: 1, foodId: 1 }, { unique: true });
// Text index for fallback MongoDB search alongside OpenSearch
restaurantMenuItemSchema.index({ foodName: 'text', category: 'text' });

module.exports = mongoose.model('RestaurantMenuItem', restaurantMenuItemSchema);
module.exports.MENU_CATEGORIES = MENU_CATEGORIES;
