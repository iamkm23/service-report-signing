'use strict';
const express = require('express');
const User = require('../models/User');
const { hashPassword, verifyPassword, signToken } = require('../utils/auth');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// In-memory rate limiter for auth endpoints (per-IP, pruned, failed-only for login)
const authAttempts = new Map(); // ip -> timestamps[]
function pruneAuthAttempts(windowMs) {
  const now = Date.now();
  for (const [ip, list] of authAttempts) {
    const kept = list.filter(t => now - t < windowMs);
    if (kept.length === 0) authAttempts.delete(ip);
    else if (kept.length !== list.length) authAttempts.set(ip, kept);
  }
}
function getClientIp(req) {
  // trust proxy already set; req.ip is authoritative, not x-forwarded-for parsing
  return (req.ip || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}
// Secure flag follows the actual request protocol (req.secure honors X-Forwarded-Proto
// because trust proxy is enabled). Forced with COOKIE_SECURE=true/false if needed.
// This keeps plain-HTTP LAN/IP setups working while HTTPS deployments still get Secure cookies.
function sessionCookieOptions(req) {
  const pref = String(process.env.COOKIE_SECURE || '').toLowerCase();
  const secure = pref === 'true' || (pref !== 'false' && Boolean(req.secure));
  return { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 12 * 60 * 60 * 1000 };
}
function isAuthRateLimited(ip, max, windowMs) {
  const now = Date.now();
  const list = (authAttempts.get(ip) || []).filter(t => now - t < windowMs);
  return list.length >= max;
}
function recordAuthFailure(ip) {
  const now = Date.now();
  const list = authAttempts.get(ip) || [];
  list.push(now);
  authAttempts.set(ip, list);
  // opportunistic prune of oldest window (1h)
  pruneAuthAttempts(60 * 60 * 1000);
}

// Seed admin on first run if no users exist and ADMIN_PASSWORD is set
async function ensureSeed() {
  const count = await User.countDocuments();
  if (count === 0) {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase().trim();
    const adminPass = process.env.ADMIN_PASSWORD;
    const adminName = process.env.ADMIN_NAME || 'Admin';
    if (adminPass && adminPass !== 'admin123') {
      const hash = await hashPassword(adminPass);
      await User.create({ name: adminName, email: adminEmail, passwordHash: hash, role: 'admin' });
      console.log(`[auth] Seeded admin user: ${adminEmail} (role: admin)`);
    } else {
      console.log('[auth] No users yet — set ADMIN_EMAIL/ADMIN_PASSWORD then POST /api/auth/setup to create the first admin.');
    }
  }
}

router.post('/setup', async (req, res) => {
  const ip = getClientIp(req);
  if (isAuthRateLimited(ip, 5, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many setup attempts. Please wait.' });
  // Fast reject if already set up
  const count = await User.countDocuments();
  if (count !== 0) { recordAuthFailure(ip); return res.status(400).json({ error: 'Setup already done. Use login.' }); }
  const { name, email, password } = req.body || {};
  if (!email || !password) { recordAuthFailure(ip); return res.status(400).json({ error: 'Email and password required.' }); }
  if (String(password).length < 8) { recordAuthFailure(ip); return res.status(400).json({ error: 'Password must be at least 8 characters.' }); }
  const hash = await hashPassword(String(password));
  const normalizedEmail = String(email).toLowerCase().trim();
  try {
    const user = await User.create({ name: String(name || 'Admin').slice(0,80), email: normalizedEmail, passwordHash: hash, role: 'admin' });
    // Atomic guard against concurrent setup: only the first document should survive
    const total = await User.countDocuments();
    if (total > 1) {
      const first = await User.findOne().sort({ createdAt: 1 });
      if (String(first._id) !== String(user._id)) {
        await User.deleteOne({ _id: user._id });
        return res.status(400).json({ error: 'Setup already done. Use login.' });
      }
      // If we are the first, remove any other concurrent inserts
      await User.deleteMany({ _id: { $ne: first._id } });
    }
    const token = signToken({ id: user._id, role: user.role, email: user.email });
    res.cookie('admin_session', token, sessionCookieOptions(req));
    return res.json({ ok: true, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (e) {
    if (e && e.code === 11000) { recordAuthFailure(ip); return res.status(400).json({ error: 'Setup already done. Use login.' }); }
    throw e;
  }
});

router.post('/login', async (req, res) => {
  const ip = getClientIp(req);
  if (isAuthRateLimited(ip, 20, 15 * 60 * 1000)) return res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
  await ensureSeed();
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });
  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!user) { recordAuthFailure(ip); return res.status(401).json({ error: 'Invalid email or password.' }); }
  if (!user.isActive) return res.status(403).json({ error: 'Account disabled. Contact admin.' });
  const ok = await verifyPassword(String(password), user.passwordHash);
  if (!ok) { recordAuthFailure(ip); return res.status(401).json({ error: 'Invalid email or password.' }); }
  const token = signToken({ id: user._id, role: user.role, email: user.email });
  res.cookie('admin_session', token, sessionCookieOptions(req));
  res.json({ ok: true, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});

router.post('/logout', (req, res) => {
  res.clearCookie('admin_session', { path: '/' });
  res.json({ ok: true });
});

router.get('/me', authenticate, async (req, res) => {
  if (!req.user) return res.json({ authenticated: false });
  res.json({ authenticated: true, user: { id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role } });
});

// Admin: list users
router.get('/users', authenticate, requireAdmin, async (req, res) => {
  const users = await User.find().sort({ createdAt: 1 }).select('-passwordHash');
  res.json({ users });
});

// Admin: create staff/admin user
router.post('/users', authenticate, requireAdmin, async (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });
  if (String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const r = role === 'admin' ? 'admin' : 'staff';
  const exists = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (exists) return res.status(409).json({ error: 'Email already exists.' });
  const hash = await hashPassword(String(password));
  const user = await User.create({ name: String(name||'').slice(0,80) || String(email).split('@')[0], email: String(email).toLowerCase().trim(), passwordHash: hash, role: r, createdBy: req.user._id });
  res.status(201).json({ user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});

// Admin: delete user (cannot delete self)
router.delete('/users/:id', authenticate, requireAdmin, async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) return res.status(400).json({ error: 'Cannot delete yourself.' });
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  // prevent deleting last admin
  if (user.role === 'admin') {
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount <= 1) return res.status(400).json({ error: 'Cannot delete the last admin.' });
  }
  await User.deleteOne({ _id: user._id });
  res.json({ ok: true });
});

// Admin: toggle active (guard self/last-admin deactivation)
router.patch('/users/:id', authenticate, requireAdmin, async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (typeof req.body.isActive === 'boolean') {
    if (req.body.isActive === false) {
      if (String(user._id) === String(req.user._id)) return res.status(400).json({ error: 'Cannot deactivate yourself.' });
      if (user.role === 'admin' && user.isActive) {
        const adminCount = await User.countDocuments({ role: 'admin', isActive: true });
        if (adminCount <= 1) return res.status(400).json({ error: 'Cannot deactivate the last active admin.' });
      }
    }
    user.isActive = req.body.isActive;
  }
  if (req.body.role && ['admin','staff'].includes(req.body.role)) {
    if (String(user._id) === String(req.user._id) && req.body.role !== user.role) {
      return res.status(400).json({ error: 'Cannot change your own role.' });
    }
    if (user.role === 'admin' && req.body.role !== 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin', isActive: true });
      if (adminCount <= 1) return res.status(400).json({ error: 'Cannot demote the last active admin.' });
    }
    user.role = req.body.role;
  }
  await user.save();
  res.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, isActive: user.isActive } });
});

module.exports = router;
