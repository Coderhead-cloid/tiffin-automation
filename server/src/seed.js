require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const Admin = require('./models/Admin');
const Customer = require('./models/Customer');
const DailyMenu = require('./models/DailyMenu');

async function seed() {
  await connectDB();

  const adminEmail = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminUsername = (process.env.SEED_ADMIN_USERNAME || 'admin').trim();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || '';

  if (adminEmail && adminPassword) {
    if (adminPassword.length < 8) {
      throw new Error('SEED_ADMIN_PASSWORD must be at least 8 characters.');
    }
    const existingAdmin = await Admin.findOne({ email: adminEmail });
    if (!existingAdmin) {
      const passwordHash = await Admin.hashPassword(adminPassword);
      await Admin.create({
        username: adminUsername,
        email: adminEmail,
        passwordHash,
        role: 'admin',
      });
      console.log(`Seeded admin account: ${adminEmail}`);
    } else {
      console.log(`Admin already exists: ${adminEmail}`);
    }
  } else {
    console.log('Skipping admin seed (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env).');
  }

  const empEmail = (process.env.SEED_EMPLOYEE_EMAIL || '').trim().toLowerCase();
  const empUsername = (process.env.SEED_EMPLOYEE_USERNAME || 'staff').trim();
  const empPassword = process.env.SEED_EMPLOYEE_PASSWORD || '';

  if (empEmail && empPassword) {
    if (empPassword.length < 8) {
      throw new Error('SEED_EMPLOYEE_PASSWORD must be at least 8 characters.');
    }
    const existingEmp = await Admin.findOne({ email: empEmail });
    if (!existingEmp) {
      const empHash = await Admin.hashPassword(empPassword);
      await Admin.create({
        username: empUsername,
        email: empEmail,
        passwordHash: empHash,
        role: 'employee',
      });
      console.log(`Seeded employee account: ${empEmail}`);
    } else {
      console.log(`Employee already exists: ${empEmail}`);
    }
  } else {
    console.log('Skipping employee seed (set SEED_EMPLOYEE_EMAIL and SEED_EMPLOYEE_PASSWORD in .env).');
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
  console.error('Seed failed:', err.message);
  process.exit(1);
});
