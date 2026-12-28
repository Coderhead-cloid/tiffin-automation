# TiffinDesk — Tiffin Automation & Management (Phase 1)

Full-stack restaurant tiffin subscription and daily dispatch manager built with **React.js (Vite)**, **Tailwind CSS**, **Node.js**, **Express.js**, and **MongoDB (Mongoose)**.

## Project Structure

```
/client   React + Vite + Tailwind CSS mobile-first admin dashboard
/server   Node.js + Express + Mongoose API with JWT & bcrypt authentication
```

## Mongoose Schemas (`/server/src/models`)
- **Admin**: `username`, `email`, `passwordHash`
- **Customer**: `name`, `whatsappNumber`, `address`, `planType` (`Lunch` | `Dinner` | `Both`), `mealPreference` (`Veg` | `Non-Veg`), `dietaryNotes`, `pricePerTiffin`, `startDate`, `isActive`
- **DailyMenu**: `date`, `lunchItems`, `dinnerItems`
- **DailyLog**: `date`, `customerId`, `mealType`, `status` (`Delivered` | `Skipped` | `Pending`), `extraItems: [{ itemName, price }]`, `notes`
- **Invoice**: `customerId`, `month`, `year`, `totalDelivered`, `totalSkipped`, `extraCharges`, `totalAmount`, `upiQrDataUrl`, `paymentStatus` (`Pending` | `Paid`), `paidAt`, `invoicePdfPath`

## Quick Start

### 1. Backend (`/server`)
```bash
cd server
npm install
# Update .env with your MongoDB URI and JWT_SECRET
npm run seed   # Optional: seeds admin@tiffindesk.local / Admin@12345 + sample customers
npm run dev
```

### 2. Frontend (`/client`)
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`. If no admin exists in MongoDB yet, the login page lets you create the first Admin account directly.
