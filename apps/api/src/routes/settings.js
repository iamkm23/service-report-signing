'use strict';
const express = require('express');
const Setting = require('../models/Setting');
const { requireAdmin, requireStaffOrAdmin } = require('../middleware/auth');
const router = express.Router();

const DEFAULT_PURPOSES = ['Scheduled Work', 'Emergency Work', 'Maintenance', 'Inspection', 'Breakdown', 'Testing & Commissioning'];

async function getOrCreate() {
  let s = await Setting.findById('app');
  if (!s) {
    s = await Setting.create({ _id: 'app', purposes: DEFAULT_PURPOSES });
  }
  // ensure purposes exist
  if (!s.purposes || !s.purposes.length) {
    s.purposes = DEFAULT_PURPOSES;
    await s.save();
  }
  return s;
}

// GET /api/settings — readable by any authenticated staff/admin (purposes dropdown); also mirrored at public /api/purposes
router.get('/', requireStaffOrAdmin, async (req, res) => {
  const s = await getOrCreate();
  res.json({ purposes: s.purposes, companyName: s.companyName || process.env.COMPANY_NAME || '' });
});

// PUT /api/settings — admin only (supports purposes + companyName placeholder)
router.put('/', requireAdmin, async (req, res) => {
  const { purposes, companyName } = req.body || {};
  const update = {};
  if (purposes !== undefined) {
    if (!Array.isArray(purposes) || purposes.length === 0) return res.status(400).json({ error: 'Provide at least one purpose.' });
    const cleaned = purposes.map(s => String(s).trim()).filter(Boolean).slice(0, 50).map(s => s.slice(0, 80));
    if (!cleaned.length) return res.status(400).json({ error: 'Purposes cannot be empty.' });
    const seen = new Set();
    const deduped = [];
    for (const p of cleaned) {
      const k = p.toLowerCase();
      if (!seen.has(k)) { seen.add(k); deduped.push(p); }
    }
    update.purposes = deduped;
  }
  if (companyName !== undefined) {
    const name = String(companyName ?? '').trim().slice(0, 200);
    if (!name) return res.status(400).json({ error: 'Company name cannot be empty.' });
    update.companyName = name;
  }
  if (!Object.keys(update).length) return res.status(400).json({ error: 'No fields to update.' });
  const s = await Setting.findOneAndUpdate({ _id: 'app' }, { $set: update }, { upsert: true, new: true });
  res.json({ purposes: s.purposes, companyName: s.companyName });
});

// POST /api/settings/purposes — add one (admin only)
router.post('/purposes', requireAdmin, async (req, res) => {
  const { purpose } = req.body || {};
  const p = String(purpose || '').trim().slice(0, 80);
  if (!p) return res.status(400).json({ error: 'Purpose is required.' });
  const s = await getOrCreate();
  if (s.purposes.some(x => x.toLowerCase() === p.toLowerCase())) return res.status(409).json({ error: 'Purpose already exists.' });
  s.purposes.push(p);
  await s.save();
  res.status(201).json({ purposes: s.purposes });
});

// DELETE /api/settings/purposes/:name (admin only)
router.delete('/purposes/:name', requireAdmin, async (req, res) => {
  // Express already URL-decodes route params — decoding again breaks names containing "%".
  const name = String(req.params.name || '');
  const s = await getOrCreate();
  const before = s.purposes.length;
  s.purposes = s.purposes.filter(x => x.toLowerCase() !== name.toLowerCase());
  if (s.purposes.length === before) return res.status(404).json({ error: 'Purpose not found.' });
  if (!s.purposes.length) return res.status(400).json({ error: 'At least one purpose must remain.' });
  await s.save();
  res.json({ purposes: s.purposes });
});

module.exports = router;
