'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const {
  toMin, calcTotalHour, validateTimes, pdfFilename, contentDisposition,
  reportDateStamp, formatDayDate, reportNoFor,
} = require('../src/utils/report');
const { sha256, newToken } = require('../src/utils/crypto');
const { buildPdf, fmtDateSlash, fmtTimeSGT } = require('../src/utils/pdf');

test('calcTotalHour: whole hours are not truncated (regression for 10h -> 1)', () => {
  assert.equal(calcTotalHour('08:00', '18:00', ''), '10');
  assert.equal(calcTotalHour('08:00', '20:00', ''), '12');
  assert.equal(calcTotalHour('00:00', '10:00', '0'), '10');
});

test('calcTotalHour: adds travelling hours and trims trailing zeros', () => {
  assert.equal(calcTotalHour('08:00', '18:30', '0.5'), '11');
  assert.equal(calcTotalHour('09:00', '10:15', '1'), '2.25');
  assert.equal(calcTotalHour('08:00', '08:30', '2'), '2.5');
});

test('calcTotalHour: invalid or reversed times return null', () => {
  assert.equal(calcTotalHour('', '18:00', ''), null);
  assert.equal(calcTotalHour('18:00', '08:00', ''), null);
  assert.equal(calcTotalHour('08:00', '08:00', ''), null);
});

test('validateTimes', () => {
  assert.equal(validateTimes('08:00', '09:00'), null);
  assert.match(validateTimes('09:00', '08:00'), /after arrival/);
  assert.equal(validateTimes('', '09:00'), null);
});

test('toMin', () => {
  assert.equal(toMin('01:30'), 90);
  assert.ok(Number.isNaN(toMin('')));
  assert.ok(Number.isNaN(toMin('abc')));
});

test('crypto helpers', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const t = newToken();
  assert.ok(t.length >= 40);
  assert.notEqual(newToken(), t);
});

test('PDF date/time formatting uses Singapore time', () => {
  // 2026-12-26T16:30:00Z = 27/12/2026 00:30 SGT
  assert.equal(fmtDateSlash('2026-12-26T16:30:00Z'), '27/12/2026');
  assert.equal(fmtTimeSGT('2026-12-26T16:30:00Z'), '27/12/2026 00:30 (Singapore time)');
  assert.equal(fmtDateSlash(''), '');
});

test('report numbers reset daily using Singapore date (YYYYMMDDSRnn)', () => {
  // 2026-12-23 00:05 SGT = 2026-12-22 16:05 UTC
  const morning = new Date('2026-12-22T16:05:00Z');
  assert.equal(reportDateStamp(morning), '20261223');
  assert.equal(formatDayDate(morning), '23/12/2026');
  // 2026-12-23 23:59 SGT = 2026-12-23 15:59 UTC — still the same day
  assert.equal(reportDateStamp(new Date('2026-12-23T15:59:59Z')), '20261223');
  // 2026-12-24 00:00 SGT = 2026-12-23 16:00 UTC — new day, sequence restarts
  const nextDay = new Date('2026-12-23T16:00:00Z');
  assert.equal(reportDateStamp(nextDay), '20261224');
  assert.equal(formatDayDate(nextDay), '24/12/2026');
  assert.equal(reportNoFor('20261223', 1), '20261223SR01');
  assert.equal(reportNoFor('20261223', 12), '20261223SR12');
  assert.equal(reportNoFor('20261224', 1), '20261224SR01');
  assert.equal(reportNoFor('20261223', 100), '20261223SR100');
});

test('buildPdf returns a valid PDF', async () => {
  const report = {
    reportNo: '20261226SR01',
    companyName: 'ACME Pte Ltd',
    companyNameLegacy: '',
    location: 'Site A',
    purpose: 'Repair',
    arrivalTime: '08:00',
    departureTime: '18:00',
    travellingHour: '1',
    totalHour: '11',
    dayDate: '26/12/2026',
    initialCondition: 'PROBLEM',
    descriptionOfWork: 'WORK',
    recommendation: 'REC',
    remarks: 'REC',
    sgeRepName: 'Tech',
    sgeRepTitle: 'Engineer',
    sgeRepDate: '26/12/2026',
    clientRepName: 'Client',
    status: 'pending',
    expiresAt: new Date(Date.now() + 86400000),
  };
  const buf = await buildPdf(report, 'ACME Pte Ltd');
  assert.ok(Buffer.isBuffer(buf));
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  const doc = await PDFDocument.load(buf);
  assert.ok(doc.getPageCount() >= 1);
});

test('pdfFilename: report no + client + purpose, cancelled suffix', () => {
  const base = { reportNo: '20261226SR03', companyName: 'Penta Ocean', purpose: 'Scheduled Work', status: 'signed' };
  assert.equal(pdfFilename(base), '20261226SR03_Penta-Ocean_Scheduled-Work.pdf');
  assert.equal(pdfFilename({ ...base, status: 'cancelled' }), '20261226SR03_Penta-Ocean_Scheduled-Work_CANCELLED.pdf');
  // legacy clientName fallback, blank purpose dropped
  assert.equal(pdfFilename({ reportNo: '20261226SR04', clientName: 'ACME', purpose: '', status: 'pending' }), '20261226SR04_ACME.pdf');
  // unsafe filename characters are neutralised
  assert.equal(pdfFilename({ reportNo: '20261226SR05', companyName: 'A/B:C*?"<>| Ltd', purpose: 'Fix / Repair', status: 'signed' }), '20261226SR05_A-B-C-Ltd_Fix-Repair.pdf');
  // long parts are capped and trailing separators trimmed
  const long = pdfFilename({ reportNo: '20261226SR06', companyName: 'X'.repeat(60), purpose: 'Y'.repeat(60), status: 'signed' });
  assert.equal(long, `20261226SR06_${'X'.repeat(32)}_${'Y'.repeat(24)}.pdf`);
});

test('contentDisposition: ASCII fallback + UTF-8 filename*', () => {
  const ascii = contentDisposition('20261226SR03_Penta-Ocean_Scheduled-Work.pdf');
  assert.equal(ascii, `attachment; filename="20261226SR03_Penta-Ocean_Scheduled-Work.pdf"; filename*=UTF-8''20261226SR03_Penta-Ocean_Scheduled-Work.pdf`);
  const unicode = contentDisposition('20261226SR03_ABC-公司.pdf');
  assert.match(unicode, /filename="20261226SR03_ABC--?\.pdf"/);
  assert.ok(unicode.includes("filename*=UTF-8''20261226SR03_ABC-%E5%85%AC%E5%8F%B8.pdf"));
  // nothing usable for ASCII fallback
  assert.match(contentDisposition('公司.pdf'), /^attachment; filename="service-report\.pdf"/);
});

test('buildPdf accepts non-Latin and very long company names without crashing', async () => {
  const report = {
    reportNo: '20261226SR07', companyName: 'ACME Pte Ltd', location: 'Site A', purpose: 'Repair',
    arrivalTime: '08:00', departureTime: '18:00', travellingHour: '1', totalHour: '11',
    dayDate: '26/12/2026', initialCondition: 'PROBLEM', descriptionOfWork: 'WORK', recommendation: 'REC',
    sgeRepName: 'Tech', sgeRepTitle: 'Engineer', sgeRepDate: '26/12/2026',
    clientRepName: 'Client', clientRepTitle: 'Manager', status: 'pending',
  };
  for (const company of ['公司有限公司', 'Long Company '.repeat(15).trim(), 'Café – Engineering Pte Ltd']) {
    const buf = await buildPdf(report, company);
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    const doc = await PDFDocument.load(buf);
    assert.ok(doc.getPageCount() >= 1);
  }
});

test('buildPdf renders a cancelled (watermarked) report with recorded signatures intact', async () => {
  const report = {
    reportNo: '20261226SR02', companyName: 'ACME Pte Ltd', location: 'Site A', purpose: 'Repair',
    arrivalTime: '08:00', departureTime: '18:00', travellingHour: '1', totalHour: '11',
    dayDate: '26/12/2026', initialCondition: 'PROBLEM', descriptionOfWork: 'WORK', recommendation: 'REC',
    sgeRepName: 'Tech', sgeRepTitle: 'Engineer', sgeRepDate: '26/12/2026',
    clientRepName: 'Client', clientRepTitle: 'Manager', status: 'cancelled',
    signerName: 'Client Signer', signerTitle: 'Manager', signedAt: new Date('2026-12-26T10:00:00Z'),
    cancelledAt: new Date('2026-12-27T02:00:00Z'), cancelledByName: 'Admin One',
    cancelReason: 'Wrong job — duplicate report', expiresAt: new Date(Date.now() - 86400000),
  };
  const buf = await buildPdf(report, 'ACME Pte Ltd');
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  const doc = await PDFDocument.load(buf);
  assert.ok(doc.getPageCount() >= 1);
});
