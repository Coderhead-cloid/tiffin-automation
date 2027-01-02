const mongoose = require('mongoose');

const SPICE_LEVELS = ['Mild', 'Medium', 'Spicy', 'Extra Spicy', 'None'];
const ORDER_STATUSES = ['RECEIVED', 'PREPARING', 'READY', 'SERVED'];

const tableOrderItemSchema = new mongoose.Schema(
  {
    menuItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    portion: {
      type: String,
      enum: ['Half', 'Full', 'Regular'],
      default: 'Regular',
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    spiceLevel: {
      type: String,
      enum: SPICE_LEVELS,
      default: 'None',
    },
    customInstructions: {
      type: String,
      trim: true,
      default: '',
      maxlength: 250,
    },
  },
  { _id: false }
);

const tableOrderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    tableNumber: {
      type: String,
      required: true,
      trim: true,
    },
    items: {
      type: [tableOrderItemSchema],
      required: true,
      validate: [(arr) => Array.isArray(arr) && arr.length > 0, 'Order must contain at least one item'],
    },
    orderNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'RECEIVED',
      index: true,
    },
  },
  { timestamps: true }
);

tableOrderSchema.index({ createdAt: -1, status: 1 });

module.exports = mongoose.model('TableOrder', tableOrderSchema);
module.exports.SPICE_LEVELS = SPICE_LEVELS;
module.exports.ORDER_STATUSES = ORDER_STATUSES;
