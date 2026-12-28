const mongoose = require('mongoose');

const restaurantSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    restaurantName: {
      type: String,
      required: [true, 'Restaurant name is required'],
      trim: true,
      default: 'TiffinDesk Kitchen',
      maxlength: [120, 'Restaurant name cannot exceed 120 characters'],
    },
    upiId: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'UPI ID cannot exceed 100 characters'],
    },
    contactNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Contact number cannot exceed 20 characters'],
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    autoSendWhatsappEnabled: {
      type: Boolean,
      default: false,
    },
    autoSendTime: {
      type: String,
      default: '20:00',
      match: [/^([01]\d|2[0-3]):([0-5]\d)$/, 'Send time must be in HH:MM (24-hour) format'],
    },
  },
  { timestamps: true }
);

restaurantSettingsSchema.statics.getSingleton = async function getSingleton() {
  let settings = await this.findOne({ key: 'default' });
  if (!settings) {
    settings = await this.create({
      key: 'default',
      restaurantName: 'TiffinDesk Kitchen',
      upiId: '',
      contactNumber: '',
      address: '',
      autoSendWhatsappEnabled: false,
      autoSendTime: '20:00',
    });
  }
  return settings;
};

module.exports = mongoose.model('RestaurantSettings', restaurantSettingsSchema);
