# Young Giant EV Backend 🚗⚡

Complete backend API for Young Giant EV Logistics platform.

## What's Included
- User registration & login (JWT auth)
- Booking management
- Driver & fleet management
- Delivery tracking with tracking codes (YG-XXXXXX)

## Setup Steps

### Step 1 — Get MongoDB Atlas (Free Database)
1. Go to https://mongodb.com/atlas
2. Sign up free
3. Create a cluster (free tier)
4. Click "Connect" → "Connect your application"
5. Copy the connection string
6. Replace `your-mongodb-atlas-uri-here` in .env

### Step 2 — Install & Run Locally
```bash
npm install
cp .env.example .env
# Edit .env with your MongoDB URI
npm run dev
```

### Step 3 — Deploy to Railway (Free)
1. Go to https://railway.app
2. Sign up with GitHub
3. Click "New Project" → "Deploy from GitHub"
4. Add environment variables (MONGO_URI, JWT_SECRET)
5. Done — you get a live URL!

## API Endpoints

### Auth
- POST /api/auth/register — Register user
- POST /api/auth/login — Login

### Bookings
- POST /api/bookings — Create booking (auth required)
- GET /api/bookings — Get all bookings (admin)
- GET /api/bookings/mine — Get my bookings (auth required)
- PATCH /api/bookings/:id/status — Update booking status

### Drivers
- POST /api/drivers — Add driver
- GET /api/drivers — Get all drivers
- PATCH /api/drivers/:id — Update driver

### Tracking
- GET /api/track/:trackingCode — Track delivery (public, no login needed)
- POST /api/track/:trackingCode/update — Add tracking update

## Connect to Your Website
Replace your Supabase calls with fetch() calls to this API:

```javascript
// Example: Register a user
const response = await fetch('https://your-railway-url.railway.app/api/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name, email, phone, password })
});
const data = await response.json();
```
