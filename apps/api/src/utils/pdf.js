'use strict';
const { PDFDocument, StandardFonts, rgb, setCharacterSqueeze, degrees } = require('pdf-lib');

// ---- Layout (points, A4). "Top" values are measured from the top of the page. ----
const PAGE_W = 595, PAGE_H = 842;
const L = {
  left: 56.6,
  textW: 481,
  lineX1: 55.2, lineX2: 540,
  rule: 0.48,
  companyY: 71.5, titleY: 97.4,
  metaY: 127.0, rowGap: 20.6,
  valueX: 151.7, rightLabelX: 297.6, rightValueX: 392.6,
  lineH: 14.6,
  headToLine: 6.2,      // heading baseline -> divider
  headToText: 25.2,     // heading baseline -> first text line
  afterText: 30,        // last text line -> next heading (minimum)
  emptyLines: 3,        // space reserved for a section with no content
  contentBottom: 790,   // lowest baseline on pages without signatures
  signTop: 662,         // sections must end above this on the signature page
  footerY: 804.5,
};
// Signature columns: [x, width]
const COLS = [[56.6, 154.8], [221.8, 104.8], [337, 97.2], [444.5, 94.1]];
// Helvetica is wider than Aptos Narrow, so it is narrowed to match the reference.
const NARROW = 88, NARROW_TITLE = 85;

function sgtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? null : new Date(d.getTime() + 8 * 60 * 60 * 1000);
}
const pad = (n) => String(n).padStart(2, '0');

function fmtDateSlash(isoOrStr) {
  if (!isoOrStr) return '';
  const d = sgtDate(isoOrStr);
  if (!d) return String(isoOrStr).slice(0, 10);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
function fmtTimeSGT(iso) {
  if (!iso) return '';
  const d = sgtDate(iso);
  if (!d) return String(iso);
  return `${fmtDateSlash(iso)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} (Singapore time)`;
}

async function buildPdf(r, company) {
  const COMPANY = company || process.env.COMPANY_NAME || 'Your Company Pte Ltd';
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const oblique = await doc.embedFont(StandardFonts.HelveticaOblique);
  const black = rgb(0, 0, 0);
  const red = rgb(0.84, 0.1, 0.1);
  const cancelled = r.status === 'cancelled';

  // Standard PDF fonts cannot draw every character; show "?" instead of crashing.
  const supported = new Set(regular.getCharacterSet());
  const clean = (s) => Array.from(String(s ?? '').replace(/[\t\u00a0]/g, ' ').replace(/\r\n?/g, '\n'))
    .map((c) => (c === '\n' || supported.has(c.codePointAt(0)) ? c : '?')).join('');
  const oneLine = (s) => clean(s).replace(/\n+/g, ' ').trim();

  let page = doc.addPage([PAGE_W, PAGE_H]);

  const width = (t, size, font, sq) => font.widthOfTextAtSize(t, size) * sq / 100;
  function text(t, x, top, { size = 12, font = regular, sq = NARROW, color = black } = {}) {
    const s = clean(t);
    if (!s) return;
    page.pushOperators(setCharacterSqueeze(sq));
    page.drawText(s, { x, y: PAGE_H - top, size, font, color });
    page.pushOperators(setCharacterSqueeze(100));
  }
  function center(t, x, w, top, opts = {}) {
    const { size = 12, font = regular, sq = NARROW } = opts;
    const s = oneLine(t);
    if (!s) return;
    text(s, x + (w - width(s, size, font, sq)) / 2, top, opts);
  }
  function rule(x1, x2, top) {
    page.drawLine({ start: { x: x1, y: PAGE_H - top }, end: { x: x2, y: PAGE_H - top }, thickness: L.rule, color: black });
  }
  // Word wrap that keeps the user's own line breaks and splits very long words.
  function wrap(value, maxW, size = 12, font = regular) {
    const str = clean(value).trim();
    if (!str) return [];
    const out = [];
    for (const para of str.split('\n')) {
      let line = '';
      for (let word of para.split(/ +/)) {
        const test = line ? `${line} ${word}` : word;
        if (width(test, size, font, NARROW) <= maxW) { line = test; continue; }
        if (line) out.push(line);
        while (width(word, size, font, NARROW) > maxW) {
          let n = word.length - 1;
          while (n > 1 && width(word.slice(0, n), size, font, NARROW) > maxW) n--;
          out.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      }
      out.push(line);
    }
    return out;
  }

  // ---- Header ----
  // Company name is user-editable (App Settings): shrink it to fit the page width.
  const companyLine = oneLine(COMPANY);
  let companySize = 16.08;
  const maxCompanyW = PAGE_W - 2 * L.left;
  while (companySize > 6.5 && width(companyLine, companySize, bold, NARROW_TITLE) > maxCompanyW) companySize -= 0.25;
  center(companyLine, 0, PAGE_W, L.companyY, { size: companySize, font: bold, sq: NARROW_TITLE });
  center('SERVICE REPORT', 0, PAGE_W, L.titleY, { size: 16.08, font: bold, sq: NARROW_TITLE });

  // Cancelled banner sits in the gap between the title and the first meta row
  // (max two lines, so it can never collide with the signatures or footer).
  if (cancelled) {
    const by = oneLine(r.cancelledByName || 'Admin');
    const when = r.cancelledAt ? fmtTimeSGT(r.cancelledAt) : '';
    const reason = oneLine(r.cancelReason || '');
    const note = `CANCELLED by ${by}${when ? ` on ${when}` : ''}${reason ? ` — ${reason}` : ''}`;
    const all = wrap(note, L.textW, 7.5, bold);
    const lines = all.length > 2 ? all.slice(0, 2) : all;
    if (all.length > 2) {
      // Truncate the second line cleanly with "..."
      let last = lines[1];
      while (last.length > 1 && width(`${last}...`, 7.5, bold, NARROW) > L.textW) last = last.slice(0, -1);
      lines[1] = `${last.replace(/\s+\S*$/, '')}...`;
    }
    lines.forEach((t, i) => center(t, 0, PAGE_W, 108.5 + i * 8.5, { size: 7.5, font: bold, color: red }));
  }

  // ---- Job details ----
  let y = L.metaY; // baseline of the next item
  function row(label, value, label2, value2, opts = {}) {
    const a = wrap(value, (label2 ? L.rightLabelX : L.lineX2) - L.valueX - 8);
    const b = wrap(value2, L.lineX2 - L.rightValueX);
    const rows = Math.max(a.length, b.length, 1);
    // Optional compact background behind the value text only (used for Report No.):
    // rounded light-blue pill that covers just the text itself, not the label or full row.
    if (opts.highlightValue) {
      const vFont = opts.boldValue ? bold : regular;
      const fill = rgb(0.86, 0.93, 1), stroke = rgb(0.55, 0.72, 0.95);
      const H = 15, r = 3;
      a.forEach((t, i) => {
        const w = width(t, 12, vFont, NARROW) + 8;
        const path = `M ${r},0 H ${w - r} A ${r},${r} 0 0 1 ${w},${r} V ${H - r} A ${r},${r} 0 0 1 ${w - r},${H} H ${r} A ${r},${r} 0 0 1 0,${H - r} V ${r} A ${r},${r} 0 0 1 ${r},0 Z`;
        page.drawSvgPath(path, {
          x: L.valueX - 4, y: PAGE_H - (y + i * L.lineH - 11),
          color: fill, borderColor: stroke, borderWidth: 0.7,
        });
      });
    }
    text(label, L.left, y, { font: bold });
    a.forEach((t, i) => text(t, L.valueX, y + i * L.lineH, opts.boldValue ? { font: bold } : {}));
    if (label2) text(label2, L.rightLabelX, y, { font: bold });
    b.forEach((t, i) => text(t, L.rightValueX, y + i * L.lineH));
    y += L.rowGap + (rows - 1) * L.lineH;
  }
  const serviceDate = r.dayDate || fmtDateSlash(r.serviceDate || r.createdAt);
  row('Report No.', r.reportNo, 'Service Date', serviceDate, { highlightValue: true, boldValue: true });
  row('Client', r.companyName || r.clientName);
  row('Site / Location', r.location || r.site);
  row('Purpose', r.purpose);

  function heading(title) {
    text(title, L.left, y, { font: bold });
    rule(L.lineX1, L.lineX2, y + L.headToLine);
  }

  y += 8.2;
  heading('Time Details');
  y += L.headToText;
  row('Arrival Time', r.arrivalTime, 'Departure Time', r.departureTime);
  row('Travelling Hours', r.travellingHour, 'Total Hours', r.totalHour);
  y += 8;

  // ---- Sections, stretched to fill the page ----
  const sections = [
    ['Initial Condition/ Problem', r.initialCondition],
    ['Description of Work', r.descriptionOfWork],
    ['Recommendation / Remarks', r.recommendation || r.remarks],
  ].map(([title, value]) => {
    const lines = wrap(value, L.textW);
    const rows = Math.max(lines.length, L.emptyLines);
    return { title, lines, height: L.headToText + (rows - 1) * L.lineH + L.afterText };
  });

  // Share any spare space equally, so a short report still uses the full page.
  const spare = L.signTop - y - sections.reduce((sum, s) => sum + s.height, 0);
  const extra = Math.max(spare, 0) / sections.length;

  function newPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = 71.5;
  }
  for (const s of sections) {
    // never leave a heading alone at the bottom of a page
    if (y + L.headToText > L.contentBottom) newPage();
    heading(s.title);
    let lineY = y + L.headToText;
    let split = false;
    for (const t of s.lines) {
      if (lineY > L.contentBottom) { newPage(); lineY = y; split = true; }
      text(t, L.left, lineY);
      lineY += L.lineH;
    }
    y = split ? lineY - L.lineH + L.afterText : y + s.height + extra;
  }
  if (y > L.signTop + 1) newPage(); // signatures need the bottom of a page to themselves

  // ---- Signatures, fixed at the bottom of the last page ----
  async function embedSig(dataUrl) {
    if (!String(dataUrl || '').startsWith('data:image/png;base64,')) return null;
    try {
      const img = await doc.embedPng(Buffer.from(String(dataUrl).split(',')[1], 'base64'));
      const scale = Math.min(95 / img.width, 34 / img.height, 1);
      return { img, w: img.width * scale, h: img.height * scale };
    } catch { return null; }
  }
  function signature({ nameY, lineY, labelY, name, title, date, sig, who }) {
    COLS.forEach(([x, w]) => rule(x, x + w, lineY));
    // long names and titles wrap upwards, away from the labels
    [[name, 0], [title, 2], [date, 3]].forEach(([value, i]) => {
      const lines = wrap(value, COLS[i][1]);
      lines.forEach((t, n) => center(t, ...COLS[i], nameY - (lines.length - 1 - n) * L.lineH));
    });
    if (sig) {
      const [x, w] = COLS[1];
      page.drawImage(sig.img, { x: x + (w - sig.w) / 2, y: PAGE_H - lineY + 2, width: sig.w, height: sig.h });
    }
    who.forEach((t, n) => center(t, ...COLS[0], labelY + n * L.lineH));
    ['Signature', 'Title', 'Date'].forEach((t, i) => center(t, ...COLS[i + 1], labelY));
  }

  const signed = r.status === 'signed' || r.status === 'cancelled';
  signature({
    nameY: 681.4, lineY: 686.6, labelY: 700.1,
    who: ['Name of Company Representative'],
    name: r.sgeRepName || r.resRepName || r.technician,
    title: r.sgeRepTitle || r.resRepTitle,
    date: r.sgeRepDate || r.resRepDate || serviceDate,
    sig: await embedSig(r.resSignaturePng),
  });
  signature({
    nameY: 746.6, lineY: 751.9, labelY: 765.1,
    who: ['Name of Customer', 'Representative'],
    name: (signed && r.signerName) || r.clientRepName,
    title: (signed && r.signerTitle) || r.clientRepTitle,
    date: signed && r.signedAt ? fmtDateSlash(r.signedAt) : '',
    sig: await embedSig(r.signaturePng),
  });

  if (r.status === 'signed' && r.signedAt) {
    const note = `Signed remotely by ${oneLine(r.signerName)} on ${fmtTimeSGT(r.signedAt)} through a one-time link.`;
    center(note, 0, PAGE_W, 792, { size: 6.5, font: oblique, sq: 100 });
  }

  // ---- Footer on every page ----
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    if (cancelled) {
      // Diagonal red watermark so a cancelled report can never pass as a live signed copy.
      p.drawText('CANCELLED', {
        x: 118, y: 280, size: 88, font: bold, rotate: degrees(35),
        color: red, opacity: 0.18,
      });
      p.drawRectangle({ x: 22, y: 14, width: PAGE_W - 44, height: PAGE_H - 28, borderColor: red, borderWidth: 2, opacity: 0, borderOpacity: 0.55 });
    }
    center(`Report No. ${oneLine(r.reportNo)}  |  Page ${i + 1} of ${pages.length}`, 0, PAGE_W, L.footerY, { size: 9.12, sq: 100 });
  });

  return Buffer.from(await doc.save());
}

async function getCompanyName() {
  try {
    const Setting = require('../models/Setting');
    const s = await Setting.findById('app');
    if (s && s.companyName) return s.companyName;
  } catch (_) {}
  return process.env.COMPANY_NAME || 'Your Company Pte Ltd';
}

module.exports = { buildPdf, fmtDateSlash, fmtTimeSGT, getCompanyName };