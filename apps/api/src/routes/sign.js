'use strict';
const express = require('express');
const Report = require('../models/Report');
const { sha256 } = require('../utils/crypto');
const { buildPdf, getCompanyName } = require('../utils/pdf');
const { emailPdf } = require('../utils/email');
const { pdfFilename, contentDisposition } = require('../utils/report');

const router = express.Router();

const attempts = new Map();
function pruneAttempts() {
  const now = Date.now();
  for (const [ip, list] of attempts) {
    const kept = list.filter(t => now - t < 10 * 60 * 1000);
    if (kept.length === 0) attempts.delete(ip);
    else if (kept.length !== list.length) attempts.set(ip, kept);
  }
}
function getReqIp(req) {
  return (req.ip || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}
function rateLimited(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now); attempts.set(ip, list);
  // opportunistic prune
  if (Math.random() < 0.05) pruneAttempts();
  return list.length > 30;
}

// GET /api/sign/:token — enforce expiry, strip sensitive fields, do not leak ip/ua
router.get('/:token', async (req, res) => {
  const token = req.params.token;
  if (!token || token.length < 20) return res.status(404).json({ error: 'This signing link is not valid.' });
  const r = await Report.findOne({ tokenHash: sha256(token) });
  if (!r) return res.status(404).json({ error: 'This signing link is not valid.' });
  // Signed and cancelled reports stay viewable after the link expiry (locked record); pending links expire.
  if (r.status === 'pending' && new Date(r.expiresAt) < new Date()) return res.status(410).json({ error: 'This signing link has expired. Please ask for a new one.' });
  // Cancellation reason / who cancelled are internal — don't expose them on the public link.
  const { tokenHash, signaturePng, resSignaturePng, signerIp, signerUserAgent, cancelReason, cancelledBy, cancelledByName, ...rest } = r.toObject();
  res.json({ report: { ...rest, hasSignature: !!signaturePng, hasResSignature: !!resSignaturePng } });
});

router.get('/:token/pdf', async (req, res) => {
  const token = req.params.token;
  const r = await Report.findOne({ tokenHash: sha256(token) });
  if (!r) return res.status(404).json({ error: 'This signing link is not valid.' });
  if (new Date(r.expiresAt) < new Date() && r.status === 'pending') return res.status(410).json({ error: 'This signing link has expired. Please ask for a new one.' });
  const company = await getCompanyName();
  const pdf = await buildPdf(r, company);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', contentDisposition(pdfFilename(r)));
  res.setHeader('Cache-Control', 'no-store');
  res.send(pdf);
});

// POST /api/sign/:token — customer signs (atomic to prevent double-sign race)
router.post('/:token', async (req, res) => {
  const ip = getReqIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
  const token = req.params.token;
  if (!token || token.length < 20) return res.status(404).json({ error: 'This signing link is not valid.' });
  const b = req.body || {};
  const signerName = String(b.signerName || '').trim().slice(0, 120);
  if (!signerName) return res.status(400).json({ error: 'Your full name is required.' });
  if (!b.signaturePng || !String(b.signaturePng).startsWith('data:image/png;base64,') || b.signaturePng.length > 1500000) {
    return res.status(400).json({ error: 'Please draw your signature.' });
  }
  const now = new Date();
  const update = {
    $set: {
      status: 'signed',
      signerName,
      signerEmail: String(b.signerEmail || '').slice(0, 160),
      signerTitle: String(b.signerTitle || '').slice(0, 60),
      signaturePng: b.signaturePng,
      signedAt: now,
      signerIp: ip,
      signerUserAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    },
  };
  // Atomic: only succeed if still pending and not expired; prevents concurrent double-sign and expired-link race
  const r = await Report.findOneAndUpdate(
    { tokenHash: sha256(token), status: 'pending', expiresAt: { $gt: now } },
    update,
    { new: true }
  );
  if (!r) {
    // Distinguish why it failed
    const existing = await Report.findOne({ tokenHash: sha256(token) });
    if (!existing) return res.status(404).json({ error: 'This signing link is not valid.' });
    if (existing.status === 'signed') return res.status(409).json({ error: 'Already signed and locked.' });
    if (existing.status === 'cancelled') return res.status(409).json({ error: 'This report has been cancelled by the company. Please contact us.' });
    if (new Date(existing.expiresAt) < new Date()) return res.status(410).json({ error: 'This signing link has expired. Please ask for a new one.' });
    return res.status(409).json({ error: 'Already signed and locked.' });
  }
  const notes = [];
  if (process.env.OFFICE_EMAIL) {
    try { const out = await emailPdf(process.env.OFFICE_EMAIL, r, 'Signed'); notes.push(out.sent ? 'office emailed' : out.reason); }
    catch (e) { notes.push('office email failed: ' + e.message); }
  }
  if (r.signerEmail) {
    try { const out = await emailPdf(r.signerEmail, r, 'Your signed copy'); notes.push(out.sent ? 'signer emailed' : out.reason); }
    catch (e) { notes.push('signer email failed: ' + e.message); }
  }
  console.log(`[signed] ${r.reportNo} by ${r.signerName} — ${notes.join('; ') || 'no email configured'}`);
  res.json({ ok: true, status: 'signed', reportNo: r.reportNo, notifications: notes });
});

router.post('/:token/email-copy', async (req, res) => {
  const ip = getReqIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
  const token = req.params.token;
  const r = await Report.findOne({ tokenHash: sha256(token) });
  if (!r) return res.status(404).json({ error: 'This signing link is not valid.' });
  if (r.status === 'cancelled') return res.status(409).json({ sent: false, reason: 'This report has been cancelled by the company.' });
  if (r.status !== 'signed') return res.status(409).json({ sent: false, reason: 'Sign the report first, then request your copy.' });
  const email = req.body?.email || '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ sent: false, reason: 'Enter a valid email address.' });
  try { const out = await emailPdf(email, r, 'Your signed copy'); res.json(out); }
  catch (e) { res.status(502).json({ sent: false, reason: 'Email failed: ' + e.message }); }
});

module.exports = router;
