// ═══════════════════════════════════════════════════════════
//  THIRD ROCK ADVENTURES — server.js  (Node.js + Express)
//  Run:  node server.js   or   npm start
//  Env:  copy .env.example → .env and fill in values
// ═══════════════════════════════════════════════════════════

'use strict';
require('dotenv').config();

const express     = require('express');
const mongoose    = require('mongoose');
const cors        = require('cors');
const helmet      = require('helmet');
const rateLimit   = require('express-rate-limit');
const morgan      = require('morgan');
const jwt         = require('jsonwebtoken');
const bcrypt      = require('bcrypt');
const nodemailer  = require('nodemailer');
const path        = require('path');

const app  = express();
const PORT = process.env.PORT || 4000;


// ───────────────────────────────────────────────────────────
// 1. DATABASE CONNECTION
// ───────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/third-rock', {
  serverSelectionTimeoutMS: 5000,
})
.then(() => console.log('✅  MongoDB connected'))
.catch(err => { console.error('❌  MongoDB error:', err.message); process.exit(1); });


// ───────────────────────────────────────────────────────────
// 2. MONGOOSE MODELS
// ───────────────────────────────────────────────────────────

// ── Trip ──
const tripSchema = new mongoose.Schema({
  slug:        { type: String, required: true, unique: true },
  title:       { type: String, required: true },
  destination: { type: String, required: true, enum: ['Nepal', 'Bhutan', 'Tibet', 'India', 'Nepal & Bhutan', 'Nepal, Tibet & Bhutan', 'India & Bhutan', 'Nepal & India'] },
  activity:    { type: String, required: true },
  duration:    { type: Number, required: true, min: 1, max: 60 },
  price:       { type: Number, required: true, min: 0 },
  image:       { type: String, default: '' },
  summary:     { type: String, maxlength: 300 },
  description: { type: String },
  difficulty:  { type: String, enum: ['Easy', 'Moderate', 'Challenging', 'Extreme'], default: 'Moderate' },
  badge:       { type: String, default: '' },
  rating:      { type: Number, default: 4.9, min: 1, max: 5 },
  reviewCount: { type: Number, default: 0 },
  featured:    { type: Boolean, default: false },
  active:      { type: Boolean, default: true },
  startDates:  [{ type: Date }],
  maxGroup:    { type: Number, default: 12 },
  itinerary: [{
    day:   Number,
    title: String,
    description: String,
  }],
}, { timestamps: true });

tripSchema.index({ destination: 1, activity: 1 });
tripSchema.index({ '$**': 'text' }); // full-text search
const Trip = mongoose.model('Trip', tripSchema);

// ── User ──
const userSchema = new mongoose.Schema({
  name:      { type: String, required: true },
  email:     { type: String, required: true, unique: true, lowercase: true },
  password:  { type: String, required: true, select: false },
  role:      { type: String, enum: ['user', 'admin'], default: 'user' },
  phone:     String,
  country:   String,
  wishlist:  [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trip' }],
}, { timestamps: true });
const User = mongoose.model('User', userSchema);

// ── Booking ──
const bookingSchema = new mongoose.Schema({
  trip:        { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startDate:   { type: Date, required: true },
  groupSize:   { type: Number, required: true, min: 1, max: 50 },
  totalPrice:  { type: Number, required: true },
  status:      { type: String, enum: ['pending', 'confirmed', 'cancelled', 'completed'], default: 'pending' },
  notes:       String,
  paymentRef:  String,
}, { timestamps: true });
const Booking = mongoose.model('Booking', bookingSchema);

// ── Enquiry ──
const enquirySchema = new mongoose.Schema({
  name:        { type: String, required: true },
  email:       { type: String, required: true },
  phone:       String,
  destination: String,
  activity:    String,
  duration:    String,
  groupSize:   Number,
  budget:      String,
  dates:       String,
  message:     { type: String, required: true },
  status:      { type: String, enum: ['new', 'contacted', 'converted', 'closed'], default: 'new' },
  source:      { type: String, default: 'website' },
}, { timestamps: true });
const Enquiry = mongoose.model('Enquiry', enquirySchema);

// ── Review ──
const reviewSchema = new mongoose.Schema({
  trip:      { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rating:    { type: Number, required: true, min: 1, max: 5 },
  title:     String,
  body:      { type: String, required: true, maxlength: 1000 },
  approved:  { type: Boolean, default: false },
}, { timestamps: true });
const Review = mongoose.model('Review', reviewSchema);


// ───────────────────────────────────────────────────────────
// 3. MIDDLEWARE
// ───────────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json({ limit: '10kb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: { error: 'Too many requests — please try again later.' },
});
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });
app.use('/api/', limiter);
app.use('/api/auth/', authLimiter);

// Serve static frontend
app.use(express.static(path.join(__dirname, 'public')));


// ───────────────────────────────────────────────────────────
// 4. AUTH HELPERS
// ───────────────────────────────────────────────────────────
const JWT_SECRET  = process.env.JWT_SECRET || 'change-this-in-production';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '7d';

function signToken(id) {
  return jwt.sign({ id }, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

function verifyAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Not authenticated.' });
  }
  try {
    const decoded = jwt.verify(header.split(' ')[1], JWT_SECRET);
    req.userId = decoded.id;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

function requireAdmin(req, res, next) {
  User.findById(req.userId).then(user => {
    if (!user || user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' });
    next();
  });
}

// Simple validation helper
function validate(rules, data) {
  const errors = {};
  for (const [field, { required, minLength, maxLength, isEmail, min, max }] of Object.entries(rules)) {
    const val = data[field];
    if (required && !val) { errors[field] = 'Required.'; continue; }
    if (!val) continue;
    if (isEmail && !/^\S+@\S+\.\S+$/.test(val)) errors[field] = 'Invalid email.';
    if (minLength && String(val).length < minLength) errors[field] = `Min ${minLength} characters.`;
    if (maxLength && String(val).length > maxLength) errors[field] = `Max ${maxLength} characters.`;
    if (min && Number(val) < min) errors[field] = `Min value ${min}.`;
    if (max && Number(val) > max) errors[field] = `Max value ${max}.`;
  }
  return Object.keys(errors).length ? errors : null;
}


// ───────────────────────────────────────────────────────────
// 5. MAILER
// ───────────────────────────────────────────────────────────
const mailer = nodemailer.createTransport({
  host:   process.env.SMTP_HOST   || 'smtp.gmail.com',
  port:   process.env.SMTP_PORT   || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
});

async function sendEmail({ to, subject, html }) {
  if (!process.env.SMTP_USER) return; // skip if not configured
  await mailer.sendMail({
    from: `"Third Rock Adventures" <${process.env.SMTP_USER}>`,
    to, subject, html,
  });
}


// ───────────────────────────────────────────────────────────
// 6. ROUTES — AUTH
// ───────────────────────────────────────────────────────────

// POST /api/auth/register
app.post('/api/auth/register', async (req, res) => {
  const errors = validate({
    name:     { required: true, minLength: 2 },
    email:    { required: true, isEmail: true },
    password: { required: true, minLength: 8 },
  }, req.body);
  if (errors) return res.status(400).json({ errors });

  const { name, email, password } = req.body;
  try {
    if (await User.findOne({ email })) return res.status(409).json({ error: 'Email already registered.' });
    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, password: hash });
    const token = signToken(user._id);
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });
  try {
    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }
    const token = signToken(user._id);
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me
app.get('/api/auth/me', verifyAuth, async (req, res) => {
  const user = await User.findById(req.userId).select('-password');
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user });
});


// ───────────────────────────────────────────────────────────
// 7. ROUTES — TRIPS
// ───────────────────────────────────────────────────────────

// GET /api/trips
app.get('/api/trips', async (req, res) => {
  try {
    const { destination, activity, duration, difficulty, featured, q, page = 1, limit = 12, sort = '-createdAt' } = req.query;
    const filter = { active: true };
    if (destination) filter.destination = destination;
    if (activity)    filter.activity    = new RegExp(activity, 'i');
    if (difficulty)  filter.difficulty  = difficulty;
    if (featured)    filter.featured    = featured === 'true';

    // Duration filter  e.g. "1-7", "8-14", "15+"
    if (duration) {
      const [mn, mx] = duration.split('-');
      filter.duration = mx
        ? { $gte: Number(mn), $lte: Number(mx) }
        : { $gte: Number(mn.replace('+', '')) };
    }

    // Full-text search
    let query;
    if (q) {
      query = Trip.find({ ...filter, $text: { $search: q } }, { score: { $meta: 'textScore' } })
                  .sort({ score: { $meta: 'textScore' } });
    } else {
      query = Trip.find(filter).sort(sort);
    }

    const skip  = (Number(page) - 1) * Number(limit);
    const total = await Trip.countDocuments(filter);
    const trips = await query.skip(skip).limit(Number(limit)).lean();

    res.json({
      trips,
      total,
      page:       Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/trips/:slug
app.get('/api/trips/:slug', async (req, res) => {
  try {
    const trip = await Trip.findOne({ slug: req.params.slug, active: true }).lean();
    if (!trip) return res.status(404).json({ error: 'Trip not found.' });

    // Attach reviews
    const reviews = await Review.find({ trip: trip._id, approved: true })
                                .populate('user', 'name country')
                                .sort('-createdAt').limit(10).lean();
    res.json({ trip, reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/trips  (admin only)
app.post('/api/trips', verifyAuth, requireAdmin, async (req, res) => {
  try {
    const trip = await Trip.create(req.body);
    res.status(201).json({ trip });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/trips/:id  (admin only)
app.patch('/api/trips/:id', verifyAuth, requireAdmin, async (req, res) => {
  try {
    const trip = await Trip.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!trip) return res.status(404).json({ error: 'Trip not found.' });
    res.json({ trip });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/trips/:id  (admin — soft delete)
app.delete('/api/trips/:id', verifyAuth, requireAdmin, async (req, res) => {
  try {
    await Trip.findByIdAndUpdate(req.params.id, { active: false });
    res.json({ message: 'Trip deactivated.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ───────────────────────────────────────────────────────────
// 8. ROUTES — BOOKINGS
// ───────────────────────────────────────────────────────────

// POST /api/bookings
app.post('/api/bookings', verifyAuth, async (req, res) => {
  const errors = validate({
    trip:      { required: true },
    startDate: { required: true },
    groupSize: { required: true, min: 1, max: 50 },
  }, req.body);
  if (errors) return res.status(400).json({ errors });

  try {
    const trip = await Trip.findById(req.body.trip);
    if (!trip) return res.status(404).json({ error: 'Trip not found.' });

    const totalPrice = trip.price * Number(req.body.groupSize);
    const booking = await Booking.create({
      ...req.body,
      user:       req.userId,
      totalPrice,
    });

    // Confirmation email
    await sendEmail({
      to:      (await User.findById(req.userId))?.email,
      subject: `Booking Confirmed — ${trip.title}`,
      html:    `<h2>Thank you for booking!</h2>
                <p>Your trip: <strong>${trip.title}</strong></p>
                <p>Start date: <strong>${new Date(req.body.startDate).toDateString()}</strong></p>
                <p>Group size: <strong>${req.body.groupSize} people</strong></p>
                <p>Total: <strong>USD ${totalPrice.toLocaleString()}</strong></p>
                <p>Booking ref: <strong>${booking._id}</strong></p>
                <p>Our team will contact you within 24 hours.</p>`,
    });

    res.status(201).json({ booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/my  (current user's bookings)
app.get('/api/bookings/my', verifyAuth, async (req, res) => {
  const bookings = await Booking.find({ user: req.userId })
    .populate('trip', 'title slug image destination duration price')
    .sort('-createdAt').lean();
  res.json({ bookings });
});

// GET /api/bookings/:id
app.get('/api/bookings/:id', verifyAuth, async (req, res) => {
  const booking = await Booking.findById(req.params.id)
    .populate('trip', 'title slug image destination')
    .populate('user', 'name email')
    .lean();
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (String(booking.user._id) !== req.userId) return res.status(403).json({ error: 'Forbidden.' });
  res.json({ booking });
});

// PATCH /api/bookings/:id/cancel
app.patch('/api/bookings/:id/cancel', verifyAuth, async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (String(booking.user) !== req.userId) return res.status(403).json({ error: 'Forbidden.' });
  if (booking.status === 'confirmed') return res.status(400).json({ error: 'Confirmed bookings cannot be self-cancelled — please contact us.' });
  booking.status = 'cancelled';
  await booking.save();
  res.json({ booking });
});


// ───────────────────────────────────────────────────────────
// 9. ROUTES — ENQUIRIES
// ───────────────────────────────────────────────────────────

// POST /api/enquiries
app.post('/api/enquiries', async (req, res) => {
  const errors = validate({
    name:    { required: true, minLength: 2 },
    email:   { required: true, isEmail: true },
    message: { required: true, minLength: 10, maxLength: 2000 },
  }, req.body);
  if (errors) return res.status(400).json({ errors });

  try {
    const enquiry = await Enquiry.create(req.body);

    // Notify the team
    await sendEmail({
      to:      process.env.TEAM_EMAIL || 'info@thirdrockadventures.com',
      subject: `New Enquiry from ${req.body.name}`,
      html:    `<h2>New Enquiry</h2>
                <p><strong>Name:</strong> ${req.body.name}</p>
                <p><strong>Email:</strong> ${req.body.email}</p>
                <p><strong>Phone:</strong> ${req.body.phone || '—'}</p>
                <p><strong>Destination:</strong> ${req.body.destination || '—'}</p>
                <p><strong>Budget:</strong> ${req.body.budget || '—'}</p>
                <p><strong>Dates:</strong> ${req.body.dates || '—'}</p>
                <p><strong>Group size:</strong> ${req.body.groupSize || '—'}</p>
                <p><strong>Message:</strong><br>${req.body.message}</p>`,
    });

    // Auto-reply to sender
    await sendEmail({
      to:      req.body.email,
      subject: 'We received your enquiry — Third Rock Adventures',
      html:    `<p>Hi ${req.body.name},</p>
                <p>Thank you for reaching out! We'll get back to you within 24 hours.</p>
                <p>In the meantime, you can WhatsApp us at <strong>+977 985 105 5684</strong>.</p>
                <p>Warm regards,<br/>The Third Rock Adventures Team</p>`,
    });

    res.status(201).json({ message: 'Enquiry received. We\'ll reply within 24 hours.', id: enquiry._id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/enquiries  (admin only)
app.get('/api/enquiries', verifyAuth, requireAdmin, async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const filter = status ? { status } : {};
  const enquiries = await Enquiry.find(filter)
    .sort('-createdAt')
    .skip((page - 1) * limit).limit(Number(limit)).lean();
  const total = await Enquiry.countDocuments(filter);
  res.json({ enquiries, total });
});

// PATCH /api/enquiries/:id  (admin — update status)
app.patch('/api/enquiries/:id', verifyAuth, requireAdmin, async (req, res) => {
  const enquiry = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!enquiry) return res.status(404).json({ error: 'Not found.' });
  res.json({ enquiry });
});


// ───────────────────────────────────────────────────────────
// 10. ROUTES — REVIEWS
// ───────────────────────────────────────────────────────────

// GET /api/reviews?trip=:tripId
app.get('/api/reviews', async (req, res) => {
  const filter = { approved: true };
  if (req.query.trip) filter.trip = req.query.trip;
  const reviews = await Review.find(filter)
    .populate('user', 'name country')
    .sort('-createdAt').limit(20).lean();
  res.json({ reviews });
});

// POST /api/reviews
app.post('/api/reviews', verifyAuth, async (req, res) => {
  const errors = validate({
    trip:   { required: true },
    rating: { required: true, min: 1, max: 5 },
    body:   { required: true, minLength: 20, maxLength: 1000 },
  }, req.body);
  if (errors) return res.status(400).json({ errors });

  try {
    // Check user has a completed booking for this trip
    const booking = await Booking.findOne({ trip: req.body.trip, user: req.userId, status: 'completed' });
    if (!booking) return res.status(403).json({ error: 'You can only review trips you have completed.' });

    // Prevent duplicate review
    const exists = await Review.findOne({ trip: req.body.trip, user: req.userId });
    if (exists) return res.status(409).json({ error: 'You have already reviewed this trip.' });

    const review = await Review.create({ ...req.body, user: req.userId });

    // Recalculate trip average rating
    const stats = await Review.aggregate([
      { $match: { trip: review.trip, approved: true } },
      { $group: { _id: '$trip', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    if (stats.length) {
      await Trip.findByIdAndUpdate(review.trip, {
        rating:      Math.round(stats[0].avg * 10) / 10,
        reviewCount: stats[0].count,
      });
    }

    res.status(201).json({ review, message: 'Review submitted for approval.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/reviews/:id/approve  (admin)
app.patch('/api/reviews/:id/approve', verifyAuth, requireAdmin, async (req, res) => {
  const review = await Review.findByIdAndUpdate(req.params.id, { approved: true }, { new: true });
  if (!review) return res.status(404).json({ error: 'Not found.' });
  res.json({ review });
});


// ───────────────────────────────────────────────────────────
// 11. HEALTH CHECK
// ───────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status:   'ok',
    env:      process.env.NODE_ENV || 'development',
    db:       mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptime:   Math.floor(process.uptime()) + 's',
    ts:       new Date().toISOString(),
  });
});


// ───────────────────────────────────────────────────────────
// 12. CATCH-ALL — Serve frontend for any unmatched route
// ───────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
```

---

## Step 4 — Create your `.env` file

In the **root folder** (same level as `server.js`), create a file called `.env`:
```
PORT=4000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/third-rock
JWT_SECRET=thirdrock-secret-key-change-this-2025
JWT_EXPIRES=7d
SMTP_USER=
SMTP_PASS=
TEAM_EMAIL=info@thirdrockadventures.com
FRONTEND_URL=http://localhost:4000
```

---

## Step 5 — Create `requirements.txt`

You already have this file. Open it and make sure it contains:
```
pydantic[email]==2.7.1
pymongo==4.7.2
python-dotenv==1.0.1
pandas==2.2.2


// ───────────────────────────────────────────────────────────
// 13. ERROR HANDLER
// ───────────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[Error]', err.stack || err.message);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
});


// ───────────────────────────────────────────────────────────
// 14. START
// ───────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀  Third Rock Adventures API running at http://localhost:${PORT}`);
  console.log(`📋  Health: http://localhost:${PORT}/api/health`);
});

module.exports = app; // For testing