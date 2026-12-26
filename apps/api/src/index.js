'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const { authenticate } = require('./middleware/auth');
const authRoutes = require('./routes/auth');

const PORT = Number(process.env.PORT || 3001);
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/service-report-signing';
const COMPANY = process.env.COMPANY_NAME || 'Your Company Pte Ltd';
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';
const PLACEHOLDER_SECRETS = new Set(['dev-secret-change-me', 'change-this-to-a-long-random-string', 'change-this-to-a-long-password', 'changeme']);

if (!process.env.SESSION_SECRET || PLACEHOLDER_SECRETS.has(String(process.env.SESSION_SECRET).trim())) {
  console.warn('[warn] SESSION_SECRET is missing or still a placeholder — set a long random value (e.g. `openssl rand -hex 32`) before going live. Refusing legacy HMAC cookies.');
  if (process.env.NODE_ENV === 'production') {
    console.error('[fatal] SESSION_SECRET must be set to a strong random value in production. Aborting.');
    process.exit(1);
  }
}
if (!process.env.MONGODB_URI) console.warn('[warn] MONGODB_URI not set — using local mongodb://127.0.0.1:27017/service-report-signing');

const app = express();

app.set('trust proxy', 1);
app.use(helmet({ crossOriginEmbedderPolicy: false, contentSecurityPolicy: false }));
// Same-origin only via Next.js rewrites (/api -> api:3001); no cross-origin needed.
// In production, only allow BASE_URL if explicitly set; otherwise disable CORS.
// In development, allow localhost origins for direct API testing.
const allowedOrigins = (() => {
  const list = [];
  if (process.env.BASE_URL) list.push(String(process.env.BASE_URL).replace(/\/$/, ''));
  if (process.env.CORS_ORIGINS) list.push(...String(process.env.CORS_ORIGINS).split(',').map(s=>s.trim()).filter(Boolean));
  return list;
})();
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // same-origin / curl / non-browser
    if (process.env.NODE_ENV !== 'production') return cb(null, true);
    if (allowedOrigins.length === 0) return cb(null, false);
    if (allowedOrigins.includes(origin.replace(/\/$/, ''))) return cb(null, true);
    return cb(null, false);
  },
  credentials: true,
}));
app.use(cookieParser());
app.use(express.json({ limit: '3mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(authenticate);

// health
app.get('/health', (req, res) => res.json({ ok: true, company: COMPANY }));

// new auth routes (RBAC)
app.use('/api/auth', authRoutes);

// legacy admin login — no longer used (no ADMIN_PASSWORD); kept to avoid 404 for old clients
app.post('/api/admin/login', async (req, res) => {
  return res.status(410).json({ error: 'Legacy password login removed. Please use email + password at /api/auth/login.' });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie('admin_session', { path: '/' });
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
  if (req.user) return res.json({ authenticated: true, user: { email: req.user.email, role: req.user.role, name: req.user.name } });
  res.json({ authenticated: false, user: null });
});

// protected routes: reports require staff or admin; settings — GET readable by staff, mutations admin-only (enforced inside router)
const { requireStaffOrAdmin } = require('./middleware/auth');
app.use('/api/reports', requireStaffOrAdmin, require('./routes/admin'));
app.use('/api/settings', require('./routes/settings'));

// public purposes for dropdown (readable without auth, but writes are admin-only)
app.get('/api/purposes', async (req, res) => {
  try {
    const Setting = require('./models/Setting');
    let s = await Setting.findById('app');
    if (!s) s = { purposes: ['Scheduled Work','Emergency Work','Maintenance','Inspection','Breakdown','Testing & Commissioning'] };
    res.json({ purposes: s.purposes });
  } catch (e) { res.json({ purposes: ['Scheduled Work','Emergency Work','Maintenance','Inspection','Breakdown','Testing & Commissioning'] }); }
});

// public company name (runtime placeholder, no NEXT_PUBLIC needed) — fallback to env COMPANY_NAME
app.get('/api/company', async (req, res) => {
  try {
    const Setting = require('./models/Setting');
    let s = await Setting.findById('app');
    const name = (s && s.companyName) ? s.companyName : (process.env.COMPANY_NAME || 'Your Company Pte Ltd');
    res.json({ companyName: name });
  } catch (e) { res.json({ companyName: process.env.COMPANY_NAME || 'Your Company Pte Ltd' }); }
});

// public signing routes (no auth)
app.use('/api/sign', require('./routes/sign'));

app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large.' });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid ID.' });
  }
  const status = Number(err && (err.status || err.statusCode));
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: (err.expose && err.message) || 'Bad request.' });
  }
  console.error(err);
  if (process.env.NODE_ENV === 'production') {
    res.status(500).json({ error: 'Server error. Please try again.' });
  } else {
    res.status(500).json({ error: 'Server error: ' + (err.message || 'Unknown error') });
  }
});

app.listen(PORT, () => {
  console.log(`${COMPANY} API running at http://localhost:${PORT}`);
});

async function connectWithRetry(attempt = 1) {
  const maxAttempts = 10;
  const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
    console.log(`[api] MongoDB connected: ${MONGODB_URI.replace(/\/\/.*@/, '//***@')}`);
  } catch (e) {
    console.error(`[api] MongoDB connection failed (attempt ${attempt}/${maxAttempts}):`, e.message);
    if (attempt >= maxAttempts) {
      console.error('[api] Max MongoDB retries reached — exiting for restart (restart: unless-stopped will retry).');
      process.exit(1);
    }
    console.log(`[api] Retrying MongoDB in ${delayMs}ms...`);
    setTimeout(() => connectWithRetry(attempt + 1), delayMs);
  }
}
connectWithRetry();
