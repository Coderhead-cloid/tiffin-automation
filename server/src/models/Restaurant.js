const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema(
  {
    plan: {
      type: String,
      enum: ['Free', 'Basic', 'Pro', 'Enterprise'],
      default: 'Basic',
    },
    status: {
      type: String,
      enum: ['Active', 'Trial', 'Expired', 'Suspended'],
      default: 'Active',
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    endDate: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const restaurantSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: String,
      required: [true, 'Restaurant ID is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: [true, 'Restaurant name is required'],
      trim: true,
      maxlength: [120, 'Restaurant name cannot exceed 120 characters'],
    },
    owner: {
      type: String,
      required: [true, 'Owner name is required'],
      trim: true,
      maxlength: [100, 'Owner name cannot exceed 100 characters'],
    },
    address: {
      type: String,
      required: [true, 'Restaurant address is required'],
      trim: true,
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    subscription: {
      type: subscriptionSchema,
      default: () => ({}),
    },
    gst: {
      number: {
        type: String,
        trim: true,
        uppercase: true,
        default: '',
      },
      ratePercent: {
        type: Number,
        default: 5,
        min: 0,
        max: 28,
      },
    },
    // Optional references for quick population alongside dedicated collections
    staff: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
      },
    ],
    menu: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RestaurantMenuItem',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

restaurantSchema.index({ name: 'text', owner: 'text', address: 'text' });

module.exports = mongoose.model('Restaurant', restaurantSchema);
