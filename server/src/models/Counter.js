const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema(
  {
    dateKey: {
      type: String,
      required: true,
      unique: true,
    },
    seq: {
      type: Number,
      default: 100,
    },
  },
  { timestamps: true }
);

counterSchema.statics.nextOrderId = async function nextOrderId() {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const counter = await this.findOneAndUpdate(
    { dateKey },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  if (counter.seq < 101) {
    const bumped = await this.findOneAndUpdate(
      { _id: counter._id },
      { $set: { seq: 101 } },
      { new: true }
    );
    return `TB-${bumped.seq}`;
  }

  return `TB-${counter.seq}`;
};

module.exports = mongoose.model('Counter', counterSchema);
