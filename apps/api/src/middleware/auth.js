'use strict';
const User = require('../models/User');
const { verifyToken } = require('../utils/auth');

// Authenticate: attach req.user if valid JWT (legacy HMAC cookie removed — JWT only)
async function authenticate(req, _res, next) {
  const raw = req.cookies?.admin_session;
  if (!raw) { req.user = null; return next(); }

  const decoded = verifyToken(raw);
  if (decoded && decoded.id) {
    try {
      const user = await User.findById(decoded.id);
      if (user && user.isActive) {
        req.user = user;
        return next();
      }
    } catch (_) {}
  }

  req.user = null;
  return next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Login required.' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Login required.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only. Ask your admin to manage App Settings.' });
  next();
}

// Allow any authenticated user (admin or staff)
function requireStaffOrAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Login required.' });
  if (req.user.role !== 'admin' && req.user.role !== 'staff') return res.status(403).json({ error: 'Access denied.' });
  next();
}

module.exports = { authenticate, requireAuth, requireAdmin, requireStaffOrAdmin };
