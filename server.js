const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

// ─── CONNECT TO MONGODB ───────────────────────────────────────────────────────
const MONGO_URI = process.env.MONGO_URI || 'your-mongodb-atlas-uri-here';
const JWT_SECRET = process.env.JWT_SECRET || 'younggiant-secret-key';

mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch(err => console.log('❌ DB Error:', err));

// ─── MODELS ───────────────────────────────────────────────────────────────────

// USER MODEL
const userSchema = new mongoose.Schema({
  name:      { type: String, required: true },
  email:     { type: String, required: true, unique: true },
  phone:     { type: String, required: true },
  password:  { type: String, required: true },
  role:      { type: String, enum: ['customer', 'admin'], default: 'customer' },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

// DRIVER MODEL
const driverSchema = new mongoose.Schema({
  name:        { type: String, required: true },
  phone:       { type: String, required: true },
  email:       { type: String },
  licenseNo:   { type: String, required: true },
  vehicleId:   { type: String },
  vehicleType: { type: String, default: 'EV' },
  status:      { type: String, enum: ['active', 'inactive', 'on-trip'], default: 'active' },
  location:    { lat: Number, lng: Number },
  createdAt:   { type: Date, default: Date.now }
});
const Driver = mongoose.model('Driver', driverSchema);

// BOOKING MODEL
const bookingSchema = new mongoose.Schema({
  userId:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  receiverName:  { type: String, required: true },
  receiverPhone: { type: String, required: true },
  company:       { type: String },
  pickupAddress: { type: String, required: true },
  dropAddress:   { type: String, required: true },
  serviceType:   { type: String, enum: ['travel', 'luggage-pickup', 'full-service', 'send-package'], required: true },
  status:        { type: String, enum: ['pending', 'confirmed', 'in-transit', 'delivered', 'cancelled'], default: 'pending' },
  driverId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Driver' },
  trackingCode:  { type: String, unique: true },
  amount:        { type: Number },
  createdAt:     { type: Date, default: Date.now }
});
const Booking = mongoose.model('Booking', bookingSchema);

// DELIVERY TRACKING MODEL
const deliverySchema = new mongoose.Schema({
  bookingId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  trackingCode:{ type: String, required: true },
  status:      { type: String, enum: ['pending', 'picked-up', 'in-transit', 'delivered'], default: 'pending' },
  updates: [{
    message:   String,
    location:  String,
    timestamp: { type: Date, default: Date.now }
  }],
  estimatedDelivery: Date,
  driverLocation: { lat: Number, lng: Number },
  lastUpdated: Date,
  createdAt:   { type: Date, default: Date.now }
});
const Delivery = mongoose.model('Delivery', deliverySchema);

// ─── MIDDLEWARE ───────────────────────────────────────────────────────────────
const auth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// Generate tracking code
const generateTrackingCode = () => 'YG-' + Date.now().toString(36).toUpperCase();

// ─── AUTH ROUTES ──────────────────────────────────────────────────────────────

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ error: 'Email already registered' });
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, phone, password: hashed });
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ message: 'Registration successful', token, user: { id: user._id, name, email, phone } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'User not found' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ error: 'Wrong password' });
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ message: 'Login successful', token, user: { id: user._id, name: user.name, email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── BOOKING ROUTES ───────────────────────────────────────────────────────────

// Create booking
app.post('/api/bookings', auth, async (req, res) => {
  try {
    const { receiverName, receiverPhone, company, pickupAddress, dropAddress, serviceType, amount } = req.body;
    const trackingCode = generateTrackingCode();
    const booking = await Booking.create({
      userId: req.user.id, receiverName, receiverPhone, company,
      pickupAddress, dropAddress, serviceType, amount, trackingCode
    });
    // Auto-create delivery record
    await Delivery.create({
      bookingId: booking._id,
      trackingCode,
      updates: [{ message: 'Booking created, awaiting confirmation', location: pickupAddress }]
    });
    res.status(201).json({ message: 'Booking successful', booking, trackingCode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all bookings (admin)
app.get('/api/bookings', auth, async (req, res) => {
  try {
    const bookings = await Booking.find().populate('userId', 'name email phone').populate('driverId', 'name phone');
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get user bookings
app.get('/api/bookings/mine', auth, async (req, res) => {
  try {
    const bookings = await Booking.find({ userId: req.user.id });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update booking status
app.patch('/api/bookings/:id/status', auth, async (req, res) => {
  try {
    const { status, driverId } = req.body;
    const booking = await Booking.findByIdAndUpdate(req.params.id, { status, driverId }, { new: true });
    res.json({ message: 'Booking updated', booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get active booking assigned to driver
app.get('/api/bookings/my-active', auth, async (req, res) => {
  try {
    const booking = await Booking.findOne({ driverId: req.user.id, status: { $in: ['confirmed','in-transit'] } });
    if (!booking) return res.status(404).json({ error: 'No active booking' });
    res.json(booking);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── DRIVER ROUTES ────────────────────────────────────────────────────────────

// Add driver
app.post('/api/drivers', auth, async (req, res) => {
  try {
    const driver = await Driver.create(req.body);
    res.status(201).json({ message: 'Driver added', driver });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all drivers
app.get('/api/drivers', auth, async (req, res) => {
  try {
    const drivers = await Driver.find();
    res.json(drivers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Driver updates their own location (called from driver app)
app.post('/api/drivers/location', auth, async (req, res) => {
  try {
    const { lat, lng, status } = req.body;
    // Find driver by email matching user
    const driver = await Driver.findOneAndUpdate(
      { email: req.user.email || req.user.id },
      { location: { lat, lng }, status: status || 'active', lastPing: new Date() },
      { new: true }
    );
    res.json({ message: 'Location updated', driver });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Driver updates their own status
app.patch('/api/drivers/my-status', auth, async (req, res) => {
  try {
    const { status, lat, lng } = req.body;
    const update = { status };
    if (lat && lng) update.location = { lat, lng };
    await Driver.findOneAndUpdate({ email: req.user.email }, update);
    res.json({ message: 'Status updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Get all driver locations (for admin map & customer tracking)
app.get('/api/drivers/locations', async (req, res) => {
  try {
    const drivers = await Driver.find({ status: 'active' }, 'name phone vehicleType location status lastPing');
    res.json(drivers);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Add tracking location update
app.post('/api/track/:trackingCode/location', async (req, res) => {
  try {
    const { lat, lng } = req.body;
    await Delivery.findOneAndUpdate(
      { trackingCode: req.params.trackingCode },
      { $set: { driverLocation: { lat, lng }, lastUpdated: new Date() } }
    );
    res.json({ message: 'Location updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Update driver status
app.patch('/api/drivers/:id', auth, async (req, res) => {
  try {
    const driver = await Driver.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json({ message: 'Driver updated', driver });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── DELIVERY TRACKING ROUTES ─────────────────────────────────────────────────

// Track by code (public - no auth needed)
app.get('/api/track/:trackingCode', async (req, res) => {
  try {
    const delivery = await Delivery.findOne({ trackingCode: req.params.trackingCode })
      .populate('bookingId');
    if (!delivery) return res.status(404).json({ error: 'Tracking code not found' });
    res.json(delivery);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add delivery update
app.post('/api/track/:trackingCode/update', auth, async (req, res) => {
  try {
    const { message, location, status } = req.body;
    const delivery = await Delivery.findOneAndUpdate(
      { trackingCode: req.params.trackingCode },
      {
        $push: { updates: { message, location } },
        $set: { status }
      },
      { new: true }
    );
    res.json({ message: 'Tracking updated', delivery });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── HEALTH CHECK ─────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ message: '🚗 Young Giant EV Backend is running', version: '1.0.0' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
