'use strict';
const express = require('express');
const Report = require('../models/Report');
const Counter = require('../models/Counter');
const { nextSeq } = require('../utils/reportNumber');
const { sha256, newToken } = require('../utils/crypto');
const { buildPdf, getCompanyName } = require('../utils/pdf');
const { sendWhatsAppTemplate } = require('../utils/email');
const { requireAdmin } = require('../middleware/auth');
const {
  calcTotalHour, validateTimes, pdfFilename, contentDisposition,
  reportDateStamp, formatDayDate, reportNoFor,
} = require('../utils/report');

const router = express.Router();

function baseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.secure ? 'https' : 'http');
  // Next.js rewrites /api/* to http://api:3001 internally; use original host from x-forwarded-host/referer if we see internal host
  let host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim() || 'localhost';
  if (/^api:3001/i.test(host)) {
    const ref = String(req.headers.referer || req.headers.origin || '');
    try { if (ref) host = new URL(ref).host; else host = `localhost:${process.env.WEB_PORT || '2222'}`; } catch(_) { host = `localhost:${process.env.WEB_PORT || '2222'}`; }
  }
  return `${proto}://${host}`.replace(/\/$/, '');
}

function publicReport(r) {
  const obj = r.toObject ? r.toObject() : r;
  const { tokenHash, signaturePng, resSignaturePng, signerIp, signerUserAgent, ...rest } = obj;
  return { ...rest, hasSignature: !!signaturePng, hasResSignature: !!resSignaturePng };
}

function isPrivileged(req) {
  return req.user && req.user.role === 'admin';
}
function isOwner(req, r) {
  if (isPrivileged(req)) return true;
  if (!r.createdBy || !req.user || !req.user._id) return false;
  return String(r.createdBy) === String(req.user._id);
}

async function linkPayload(req, r, token) {
  const link = `${baseUrl(req)}/s/${token}`;
  const message = await whatsappMessageAsync(r, token, req);
  const phone = (r.clientPhone || '').replace(/[^\d]/g, '');
  const waLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  return { token, link, message, waLink, report: publicReport(r) };
}

function pick(obj, keys, maxLen) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = String(obj[k]).slice(0, maxLen[k] || 4000);
  return out;
}

// GET /api/reports with pagination & search — staff sees only own reports, admin sees all
router.get('/', async (req, res) => {
  const page = Math.max(1, parseInt(String(req.query.page||'1'),10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit||'10'),10) || 10));
  const q = String(req.query.q || req.query.search || '').trim();
  const status = String(req.query.status || '').trim(); // pending | signed | all
  const filter = {};
  if (!isPrivileged(req)) filter.createdBy = req.user._id;
  if (['pending', 'signed', 'cancelled'].includes(status)) filter.status = status;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { reportNo: re }, { companyName: re }, { clientName: re }, { location: re },
      { sgeRepName: re }, { clientRepName: re }, { purpose: re }, { dayDate: re },
    ];
  }
  // when both $or and createdBy exist, they must combine with $and semantics — Mongoose does this automatically if $or is sibling, but to be explicit keep filter as-is
  const total = await Report.countDocuments(filter);
  const reports = await Report.find(filter).sort({ createdAt: -1 }).skip((page-1)*limit).limit(limit);
  res.json({ reports: reports.map(publicReport), total, page, limit, totalPages: Math.ceil(total/limit) });
});

// POST /api/reports
router.post('/', async (req, res) => {
  const b = req.body || {};
  // support both old (clientName+workDone) and new (companyName+descriptionOfWork)
  const companyName = (b.companyName || b.clientName || '').trim();
  const desc = (b.descriptionOfWork || '').trim();
  if (!companyName) return res.status(400).json({ error: 'Client company name is required.' });
  if (!desc) return res.status(400).json({ error: 'Description of work is required.' });
  const today = new Date();
  const stamp = reportDateStamp(today);
  const days = Math.min(365, Math.max(1, Number(b.expiryDays || 30)));
  const token = newToken();
  // dayDate: if ISO date string (2026-12-22) convert to DD/MM/YYYY
  let dayDate = '';
  if (b.dayDate) {
    const raw = String(b.dayDate).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const d = new Date(raw);
      dayDate = `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()}`;
    } else dayDate = raw.slice(0, 20);
  } else dayDate = formatDayDate(today);

  const sgeName = String(b.sgeRepName || b.resRepName || b.technician || '').slice(0, 120);
  const sgeTitle = String(b.sgeRepTitle || b.resRepTitle || '').slice(0, 60);
  const sgeDate = String(b.sgeRepDate || b.resRepDate || dayDate).slice(0, 20);

  if (!String(b.purpose || '').trim()) return res.status(400).json({ error: 'Purpose is required.' });
  if (!String(b.arrivalTime || '').trim()) return res.status(400).json({ error: 'Arrival time is required.' });
  if (!String(b.departureTime || '').trim()) return res.status(400).json({ error: 'Departure time is required.' });
  if (!String(b.dayDate || '').trim()) return res.status(400).json({ error: 'Day / Date is required.' });
  if (!String(b.initialCondition || '').trim()) return res.status(400).json({ error: 'Initial Condition / Problem is required.' });
  if (!String(b.sgeRepName || b.resRepName || '').trim()) return res.status(400).json({ error: 'Company Representative name is required.' });
  if (!String(b.sgeRepTitle || b.resRepTitle || '').trim()) return res.status(400).json({ error: 'Company Representative title is required.' });
  if (!String(b.clientRepName || '').trim()) return res.status(400).json({ error: 'Client Representative name is required.' });
  if (!String(b.clientRepTitle || '').trim()) return res.status(400).json({ error: 'Client Representative title is required.' });
  if (!b.resSignaturePng || !String(b.resSignaturePng).startsWith('data:image/png;base64,') || String(b.resSignaturePng).length < 100) return res.status(400).json({ error: 'Please sign as Company Representative (draw signature).' });

  const timeErr = validateTimes(b.arrivalTime, b.departureTime);
  if (timeErr) return res.status(400).json({ error: timeErr });
  let computedTotal = calcTotalHour(b.arrivalTime, b.departureTime, b.travellingHour);
  if (b.arrivalTime && b.departureTime && computedTotal === null && !timeErr) {
    // should be caught above, but fallback
    return res.status(400).json({ error: 'Departure time must be after arrival time.' });
  }

  const createdBy = req.user && req.user._id && String(req.user._id) !== 'legacy' && !req.user.isLegacy ? req.user._id : null;
  // Allocate the report number only after validation passes (invalid requests must not burn a sequence number).
  const seq = await nextSeq({ Counter, Report }, stamp);
  const r = await Report.create({
    reportNo: reportNoFor(stamp, seq),
    createdBy: createdBy,
    clientName: String(companyName).slice(0, 120),
    companyName: String(companyName).slice(0, 200),
    clientPhone: String(b.clientPhone || '').slice(0, 40),
    location: String(b.location || b.site || '').slice(0, 300),
    arrivalTime: String(b.arrivalTime || '').slice(0, 20),
    departureTime: String(b.departureTime || '').slice(0, 20),
    travellingHour: String(b.travellingHour || '').slice(0, 20),
    dayDate,
    totalHour: String((computedTotal !== null ? computedTotal : b.totalHour) || '').slice(0, 20),
    purpose: String(b.purpose || '').slice(0, 120),
    initialCondition: String(b.initialCondition || '').slice(0, 4000),
    descriptionOfWork: String(desc).slice(0, 4000),
    recommendation: String(b.recommendation || b.remarks || '').slice(0, 4000),
    site: String(b.location || b.site || '').slice(0, 200),
    serviceDate: b.dayDate && /^\d{4}-\d{2}-\d{2}/.test(String(b.dayDate)) ? new Date(String(b.dayDate)) : (b.serviceDate ? new Date(b.serviceDate) : new Date()),
    technician: sgeName,
    remarks: String(b.recommendation || b.remarks || '').slice(0, 2000),
    status: 'pending',
    seq,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + days * 86400000),
    tokenHash: sha256(token),
    sgeRepName: sgeName,
    sgeRepTitle: sgeTitle,
    sgeRepDate: sgeDate,
    resRepName: sgeName,
    resRepTitle: sgeTitle,
    resRepDate: sgeDate,
    resSignaturePng: String(b.resSignaturePng || '').slice(0, 1500000),
    clientRepName: String(b.clientRepName || '').slice(0, 120),
    clientRepTitle: String(b.clientRepTitle || '').slice(0, 60),
    signerName: '', signerEmail: '', signerTitle: '', signedAt: null, signaturePng: '',
  });
  res.status(201).json(await linkPayload(req, r, token));
});

// PUT /api/reports/:id — edit before signing (only if pending, atomic against concurrent sign)
router.put('/:id', async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (r.status === 'signed') return res.status(409).json({ error: 'Already signed and locked — cannot edit.' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'This report is cancelled and locked — cannot edit.' });
  if (!isOwner(req, r)) {
    return res.status(403).json({ error: 'You can only edit your own reports.' });
  }
  const b = req.body || {};
  // normalize dayDate ISO -> DD/MM/YYYY (UTC to avoid US-TZ off-by-one)
  if (b.dayDate && /^\d{4}-\d{2}-\d{2}/.test(String(b.dayDate).trim())) {
    const d = new Date(String(b.dayDate).trim());
    b.dayDate = `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()}`;
    b.serviceDate = String(b.dayDate);
  }
  // Required-field validation (mirror POST) — reject empty strings for fields that were required on create
  const requiredChecks = [
    ['companyName', 'Client company name is required.'],
    ['descriptionOfWork', 'Description of work is required.'],
    ['purpose', 'Purpose is required.'],
    ['arrivalTime', 'Arrival time is required.'],
    ['departureTime', 'Departure time is required.'],
    ['dayDate', 'Day / Date is required.'],
    ['initialCondition', 'Initial Condition / Problem is required.'],
    ['sgeRepName', 'Company Representative name is required.'],
    ['sgeRepTitle', 'Company Representative title is required.'],
    ['clientRepName', 'Client Representative name is required.'],
    ['clientRepTitle', 'Client Representative title is required.'],
  ];
  for (const [key, msg] of requiredChecks) {
    if (b[key] !== undefined && !String(b[key]).trim()) return res.status(400).json({ error: msg });
  }
  // sgeRepName alias: also accept resRepName/technician, but if sgeRepName was explicitly cleared we already rejected
  if (b.sgeRepName !== undefined && !String(b.sgeRepName).trim() && b.resRepName === undefined && b.technician === undefined) {
    return res.status(400).json({ error: 'Company Representative name is required.' });
  }
  // validate times on edit: use new values if provided, else existing
  const effArrival = b.arrivalTime !== undefined ? String(b.arrivalTime) : r.arrivalTime;
  const effDeparture = b.departureTime !== undefined ? String(b.departureTime) : r.departureTime;
  const timeErr = validateTimes(effArrival, effDeparture);
  if (timeErr) return res.status(400).json({ error: timeErr });
  // auto-recompute totalHour if times or travelling changed
  const travellingForCalc = b.travellingHour !== undefined ? String(b.travellingHour) : r.travellingHour;
  const computedEditTotal = calcTotalHour(effArrival, effDeparture, travellingForCalc);
  if (computedEditTotal !== null) {
    b.totalHour = computedEditTotal;
    r.totalHour = computedEditTotal;
  }
  // map Company aliases (SGE/RES legacy)
  if (b.sgeRepName !== undefined) b.resRepName = b.sgeRepName;
  if (b.sgeRepTitle !== undefined) b.resRepTitle = b.sgeRepTitle;
  if (b.sgeRepDate !== undefined) b.resRepDate = b.sgeRepDate;
  const fields = ['companyName','clientPhone','location','arrivalTime','departureTime','travellingHour','dayDate','totalHour','purpose','initialCondition','descriptionOfWork','workDone','recommendation','site','technician','resRepName','resRepTitle','resRepDate','resSignaturePng','sgeRepName','sgeRepTitle','sgeRepDate','clientRepName','clientRepTitle'];
  for (const k of fields) if (b[k] !== undefined) {
    if (k === 'resSignaturePng') {
      const s = String(b[k] ?? '');
      if (!s) continue; // empty means keep existing signature
      if (!s.startsWith('data:image/png;base64,')) continue;
    }
    const val = String(b[k]);
    r[k] = val.slice(0, k==='resSignaturePng'?1500000: k==='purpose'?120: k==='dayDate'||k==='sgeRepDate'||k==='resRepDate'?20: k==='arrivalTime'||k==='departureTime'||k==='travellingHour'||k==='totalHour'?20: k==='sgeRepTitle'||k==='resRepTitle'||k==='clientRepTitle'?60: k==='companyName'||k==='sgeRepName'||k==='resRepName'||k==='clientRepName'?120:4000);
    // mirror Company <-> RES legacy
    if (k==='sgeRepName') r.resRepName = r.sgeRepName;
    if (k==='sgeRepTitle') r.resRepTitle = r.sgeRepTitle;
    if (k==='sgeRepDate') r.resRepDate = r.sgeRepDate;
    if (k==='resRepName') r.sgeRepName = r.resRepName;
    if (k==='resRepTitle') r.sgeRepTitle = r.resRepTitle;
    if (k==='resRepDate') r.sgeRepDate = r.resRepDate;
    if (k==='technician') { r.sgeRepName = val.slice(0,120); r.resRepName = val.slice(0,120); }
  }
  if (b.companyName !== undefined) r.clientName = String(b.companyName).slice(0, 120);
  if (b.recommendation !== undefined || b.remarks !== undefined) {
    const v = String(b.recommendation ?? b.remarks ?? '');
    r.recommendation = v.slice(0, 4000);
    r.remarks = v.slice(0, 2000);
  }
  // Atomic save: only succeed if still pending (prevents race where client signs between load and save)
  const obj = r.toObject(); delete obj._id;
  const updated = await Report.findOneAndUpdate(
    { _id: r._id, status: 'pending' },
    { $set: obj },
    { new: true }
  );
  if (!updated) return res.status(409).json({ error: 'Already signed and locked — cannot edit.' });
  res.json({ report: publicReport(updated) });
});

// POST /api/reports/:id/regenerate-link — staff only own report
router.post('/:id/regenerate-link', async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (!isOwner(req, r)) return res.status(403).json({ error: 'You can only regenerate your own reports.' });
  if (r.status === 'signed') return res.status(409).json({ error: 'Already signed and locked.' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'This report is cancelled.' });
  // Atomic regenerate to avoid race with concurrent signing: only regen if still pending
  const token = newToken();
  const updated = await Report.findOneAndUpdate(
    { _id: r._id, status: 'pending' },
    { $set: { tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 86400000) } },
    { new: true }
  );
  if (!updated) return res.status(409).json({ error: 'Already signed and locked.' });
  res.json(await linkPayload(req, updated, token));
});

async function whatsappMessageAsync(r, token, req) {
  const company = await getCompanyName();
  const name = (r.clientRepName && String(r.clientRepName).trim()) ? String(r.clientRepName).trim() : (r.companyName || r.clientName || 'Customer');
  return `Dear ${name}, please review and sign ${company} service report ${r.reportNo} here: ${baseUrl(req)}/s/${token} (The link works until ${new Date(r.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}).`;
}

// POST /api/reports/:id/send-whatsapp — staff only own report
// UX fix: token is shown only once at creation; after refresh the client no longer has it.
// If token is missing/mismatched, generate a fresh link instead of failing — still invalidates old link but avoids "must regenerate" dead-end.
router.post('/:id/send-whatsapp', async (req, res) => {
  let r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (!isOwner(req, r)) return res.status(403).json({ sent: false, reason: 'You can only send your own reports.' });
  if (r.status === 'signed') return res.status(409).json({ sent: false, reason: 'Already signed and locked.' });
  if (r.status === 'cancelled') return res.status(409).json({ sent: false, reason: 'This report is cancelled.' });
  let token = req.body?.token;
  let useToken = token && sha256(token) === r.tokenHash ? token : null;
  if (!useToken) {
    // Client lost the one-time token (refresh/navigate). Generate a fresh one so Send via API still works.
    const fresh = newToken();
    const updated = await Report.findOneAndUpdate(
      { _id: r._id, status: 'pending' },
      { $set: { tokenHash: sha256(fresh), expiresAt: new Date(Date.now() + 30 * 86400000) } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ sent: false, reason: 'Already signed and locked.' });
    r = updated;
    useToken = fresh;
  }
  const result = await sendWhatsAppTemplate(r, useToken, baseUrl(req));
  // Include the (possibly fresh) link in the response so the UI can show it without another regenerate
  const linkInfo = await linkPayload(req, r, useToken);
  res.json({ ...result, link: linkInfo.link, waLink: linkInfo.waLink, message: linkInfo.message });
});

// POST /api/reports/:id/cancel — admin only; voids a signed report (record + signatures kept)
router.post('/:id/cancel', requireAdmin, async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) return res.status(400).json({ error: 'A cancellation reason is required.' });
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (r.status === 'pending') return res.status(409).json({ error: 'Only signed reports can be cancelled. Delete an unsigned report instead.' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'This report is already cancelled.' });
  const updated = await Report.findOneAndUpdate(
    { _id: r._id, status: 'signed' },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: req.user._id, cancelledByName: req.user.name || req.user.email || 'Admin', cancelReason: reason.slice(0, 500) } },
    { new: true }
  );
  if (!updated) return res.status(409).json({ error: 'This report can no longer be cancelled.' });
  res.json({ report: publicReport(updated) });
});

// POST /api/reports/:id/reinstate — admin only; undo a cancellation (back to signed)
router.post('/:id/reinstate', requireAdmin, async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (r.status !== 'cancelled') return res.status(409).json({ error: 'This report is not cancelled.' });
  const updated = await Report.findOneAndUpdate(
    { _id: r._id, status: 'cancelled' },
    { $set: { status: 'signed', cancelledAt: null, cancelledBy: null, cancelledByName: '', cancelReason: '' } },
    { new: true }
  );
  if (!updated) return res.status(409).json({ error: 'This report can no longer be reinstated.' });
  res.json({ report: publicReport(updated) });
});

// DELETE /api/reports/:id — only if unsigned, atomic against sign race
router.delete('/:id', async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (!isOwner(req, r)) return res.status(403).json({ error: 'You can only delete your own reports.' });
  if (r.status === 'signed') return res.status(409).json({ error: 'Signed report cannot be deleted — use Cancel report instead.' });
  if (r.status === 'cancelled') return res.status(409).json({ error: 'Cancelled report cannot be deleted — it is kept for audit.' });
  const deleted = await Report.findOneAndDelete({ _id: r._id, status: 'pending' });
  if (!deleted) return res.status(409).json({ error: 'Already signed and locked — cannot delete.' });
  res.json({ ok: true });
});

// GET /api/reports/:id/pdf — staff only own report (company placeholder from settings or env)
router.get('/:id/pdf', async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Report not found.' });
  if (!isOwner(req, r)) return res.status(403).json({ error: 'You can only view your own reports.' });
  const company = await getCompanyName();
  const pdf = await buildPdf(r, company);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', contentDisposition(pdfFilename(r)));
  res.setHeader('Cache-Control', 'no-store');
  res.send(pdf);
});

module.exports = router;
