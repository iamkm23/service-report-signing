'use strict';
const { buildPdf, fmtTimeSGT } = require('./pdf');
const { pdfFilename } = require('./report');

function mailer() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const nodemailer = require('nodemailer');
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

async function emailPdf(to, r, subjectPrefix) {
  const transport = mailer();
  if (!transport) return { sent: false, reason: 'Email is not configured yet (set SMTP_* in .env).' };
  const { getCompanyName } = require('./pdf');
  const company = await getCompanyName();
  const pdf = await buildPdf(r, company);
  await transport.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: `${subjectPrefix} — ${company} service report ${r.reportNo}`,
    text: `Service report ${r.reportNo} for ${r.clientName} (${r.site || ''}).\nStatus: ${r.status}${r.signedAt ? `, signed by ${r.signerName} at ${fmtTimeSGT(r.signedAt)}` : ''}.\nThe signed PDF is attached.`,
    attachments: [{ filename: pdfFilename(r), content: pdf, contentType: 'application/pdf' }],
  });
  return { sent: true };
}

async function sendWhatsAppTemplate(r, token, baseUrl) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID } = process.env;
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) return { sent: false, reason: 'WhatsApp API is not configured (set WHATSAPP_* in .env), or use the Send by WhatsApp button.' };
  if (!r.clientPhone) return { sent: false, reason: 'This report has no client phone number.' };
  const to = r.clientPhone.replace(/[^\d]/g, '');
  const res = await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to, type: 'template',
      template: {
        name: process.env.WHATSAPP_TEMPLATE_NAME || 'service_report_signing',
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
        components: [{ type: 'body', parameters: [
          { type: 'text', text: r.clientName },
          { type: 'text', text: r.reportNo },
          { type: 'text', text: `${baseUrl}/s/${token}` },
        ] }],
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { sent: false, reason: 'WhatsApp API error: ' + JSON.stringify(data).slice(0, 300) };
  return { sent: true };
}

module.exports = { mailer, emailPdf, sendWhatsAppTemplate };
