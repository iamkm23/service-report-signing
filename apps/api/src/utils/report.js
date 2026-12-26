'use strict';

function toMin(t) {
  if (!t || !String(t).includes(':')) return NaN;
  const [h, m] = String(t).split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return NaN;
  return h * 60 + m;
}

// Total hours = (departure - arrival) + travelling hours, formatted without
// trailing zeros. Returns null when the times are invalid or departure <= arrival.
function calcTotalHour(arrival, departure, travelling) {
  const a = toMin(arrival), d = toMin(departure);
  if (isNaN(a) || isNaN(d)) return null;
  const diff = d - a;
  if (diff <= 0) return null;
  const tr = parseFloat(String(travelling || '').trim());
  const total = diff / 60 + (isNaN(tr) ? 0 : tr);
  return String(parseFloat(total.toFixed(2)));
}

// Returns an error message, or null when the times are acceptable.
function validateTimes(arrival, departure) {
  if (!arrival || !departure) return null;
  const a = toMin(arrival), d = toMin(departure);
  if (isNaN(a) || isNaN(d)) return null;
  if (d <= a) return 'Departure time must be after arrival time.';
  return null;
}

// ---- Dates & report numbers ----
// Singapore time is UTC+8 all year (no daylight saving).
const SGT_OFFSET_MS = 8 * 60 * 60 * 1000;
function sgtDateParts(date = new Date()) {
  const d = new Date(date.getTime() + SGT_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

// Report number date stamp (YYYYMMDD). The daily sequence resets at midnight Singapore time:
// 20261223SR01, 20261223SR02, ... then 20261224SR01 the next day.
function reportDateStamp(date = new Date()) {
  const { y, m, d } = sgtDateParts(date);
  return `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
}

// Default Day / Date shown on a report (DD/MM/YYYY, Singapore date).
function formatDayDate(date = new Date()) {
  const { y, m, d } = sgtDateParts(date);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

function reportNoFor(stamp, seq) {
  return `${stamp}SR${String(seq).padStart(2, '0')}`;
}

// ---- Download / attachment file names ----
// Safe single segment: strip filesystem-hostile characters, use hyphens for spaces,
// collapse repeats, trim separators, and cap the length (keeps Windows paths short).
function safeFilenamePart(value, maxLen) {
  let out = String(value ?? '').normalize('NFC')
    .replace(/[\/\\:*?"<>|\u0000-\u001f\u007f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '');
  if (maxLen && out.length > maxLen) {
    out = Array.from(out).slice(0, maxLen).join('').replace(/[-._]+$/g, '');
  }
  return out;
}

// e.g. 20261226SR03_Penta-Ocean_Scheduled-Work.pdf
// Cancelled reports get a _CANCELLED suffix so archived copies are never confused.
function pdfFilename(r) {
  const parts = [
    safeFilenamePart(r.reportNo, 40) || 'service-report',
    safeFilenamePart(r.companyName || r.clientName, 32),
    safeFilenamePart(r.purpose, 24),
  ].filter(Boolean);
  if (r.status === 'cancelled') parts.push('CANCELLED');
  return `${parts.join('_')}.pdf`;
}

// Content-Disposition with a UTF-8 filename* plus an ASCII fallback for old clients.
function contentDisposition(filename) {
  const name = String(filename || 'service-report.pdf');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  let ascii = name.normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/["\\;]/g, '').replace(/\s+/g, ' ').trim();
  if (!/[A-Za-z0-9]/.test(ascii.replace(/\.pdf$/i, ''))) ascii = 'service-report.pdf';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

module.exports = {
  toMin, calcTotalHour, validateTimes, pdfFilename, contentDisposition,
  reportDateStamp, formatDayDate, reportNoFor,
};
