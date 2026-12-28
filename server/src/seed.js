require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const Admin = require('./models/Admin');
const Customer = require('./models/Customer');
const DailyMenu = require('./models/DailyMenu');

async function seed() {
  await connectDB();

  const defaultEmail = process.env.SEED_ADMIN_EMAIL || 'admin@tiffindesk.local';
  const defaultUsername = process.env.SEED_ADMIN_USERNAME || 'admin';
  const defaultPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';

  let admin = await Admin.findOne({ email: defaultEmail });
  if (!admin) {
    const passwordHash = await Admin.hashPassword(defaultPassword);
    admin = await Admin.create({
      username: defaultUsername,
      email: defaultEmail,
      passwordHash,
    });
    console.log(`Seeded admin: ${defaultEmail} / ${defaultPassword}`);
  } else {
    console.log(`Admin already exists: ${defaultEmail}`);
  }

  const empEmail = process.env.SEED_EMPLOYEE_EMAIL || 'staff@tiffindesk.local';
  const empUsername = process.env.SEED_EMPLOYEE_USERNAME || 'staff';
  const empPassword = process.env.SEED_EMPLOYEE_PASSWORD || 'Staff@12345';

  const existingEmp = await Admin.findOne({ email: empEmail });
  if (!existingEmp) {
    const empHash = await Admin.hashPassword(empPassword);
    await Admin.create({
      username: empUsername,
      email: empEmail,
      passwordHash: empHash,
      role: 'employee',
    });
    console.log(`Seeded employee: ${empEmail} / ${empPassword}`);
  } else {
    console.log(`Employee already exists: ${empEmail}`);
  }

  const customerCount = await Customer.countDocuments();
  if (customerCount === 0) {
    await Customer.insertMany([
      {
        name: 'Aarav Sharma',
        whatsappNumber: '+919876543210',
        address: '42 MG Road, Sector 14, Gurugram',
        planType: 'Both',
        mealPreference: 'Veg',
        dietaryNotes: 'Less oil, no onions on Tuesday',
        pricePerTiffin: 120,
        isActive: true,
      },
      {
        name: 'Priya Nair',
        whatsappNumber: '+919811223344',
        address: '18 Indiranagar 100ft Rd, Bengaluru',
        planType: 'Lunch',
        mealPreference: 'Veg',
        dietaryNotes: 'Extra roti preferred',
        pricePerTiffin: 110,
        isActive: true,
      },
      {
        name: 'Rohan Verma',
        whatsappNumber: '+919820112233',
        address: '904 Palm Heights, Powai, Mumbai',
        planType: 'Dinner',
        mealPreference: 'Non-Veg',
        dietaryNotes: 'Medium spice level',
        pricePerTiffin: 150,
        isActive: true,
      },
    ]);
    console.log('Seeded 3 sample customers.');
  }

  const today = new Date();
  const normalizedToday = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  await DailyMenu.findOneAndUpdate(
    { date: normalizedToday },
    {
      date: normalizedToday,
      lunchItems: ['Dal Tadka', 'Jeera Rice', '3 Phulka Roti', 'Aloo Gobhi', 'Salad'],
      lunchNonVegItems: ['Chicken Curry', 'Jeera Rice', '3 Phulka Roti', 'Salad'],
      dinnerItems: ['Paneer Butter Masala', '2 Tandoori Roti', 'Steamed Rice', 'Raita'],
      dinnerNonVegItems: ['Butter Chicken', '2 Tandoori Roti', 'Steamed Rice', 'Onion Salad'],
    },
    { upsert: true, new: true }
  );
  console.log('Seeded today daily menu.');

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
