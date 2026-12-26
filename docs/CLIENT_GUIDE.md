# Service Report Signing — Staff Guide

**For office staff (no technical knowledge needed)**

This system replaces the paper Service Report. You create the report in the office, send a link to the client, the client signs on their phone/computer, and a signed PDF is generated automatically.

---

## 1. How to log in

1. Open the admin site — your IT will give you the link, e.g. `https://servicereport.example.com/admin`
2. Enter your **Email** and **Password** and click **Sign in**

> Only Admin can add new staff accounts. If you need an account, ask Admin to create it in **App Settings → Staff management**.

---

## 2. Create a new Service Report

1. Click **Reports** in the top bar, then **+ New Report**
2. Fill in the form:
   - **Client Company Name** (required)
   - **Location / Site**
   - **Day / Date** — pick from the calendar
   - **Arrival Time / Departure Time** — pick from the dropdown. Total hours are calculated automatically. Departure must be after arrival.
   - **Purpose** — pick from the dropdown (Admin manages this list in App Settings)
   - **Initial Condition / Problem** (required), **Description of Work** (required), **Recommendation / Remarks** (optional)
   - **Company Representative Name** and **Title** (both required)
   - **Client Representative Name** and **Title** (both required) — the person who will sign
   - **Link valid for (days)** — how long the signing link stays valid
3. **Company Signature** — the company representative signs in the signature box (use mouse or finger on phone/tablet). This must be done before sending to the client.
4. Click **Create report & signing link**

What happens next: the system creates a unique signing link for this report.

---

## 3. Send the signing link to the client

New reports: after **Create report & signing link** you will see the link once — **Copy link** / **Send by WhatsApp** (wa.me). Use those immediately.

For existing reports: open the report in **Reports** → **Regenerate link** → panel shows:

- **Private signing link** + **WhatsApp message** preview
- **Send by WhatsApp** — opens WhatsApp with the message (always works)
- **Copy link / Copy message**
- **Send via API** — sends the WhatsApp template directly via the server (requires `WHATSAPP_*` in `.env`; needs the link panel open — token is shown only once for security)

> `Send via API` needs the link panel to be open (token shown once). After you refresh or navigate away, **Regenerate link** again to get a fresh panel — this invalidates the previous link and sends the new one.

---

## 4. What the client sees

The client opens `https://servicereport.example.com/s/xxxx`:

1. They see the full report — same layout as the paper Service Report
2. They check the details, type their **Name / Email / Title** if needed
3. They **draw their signature** in the box, tick the confirmation checkbox, and click **Sign & lock report**
4. Done — the report becomes **Signed**

The client does **not** need to download or print anything.

---

## 5. After the client signs

- The report status changes from **Pending → Signed**
- A **signed PDF** is generated automatically (with both Company and Client signatures at the bottom of the A4 page, exactly like the paper form)
- You can **Download PDF** from the Reports page
- **Signed reports are locked** — they cannot be edited or deleted (to keep a proper record)
- If a signed report should no longer stand, an **Admin** can click **Cancel report** and enter a reason. The status becomes **Cancelled**:
  - signatures and signed date are kept on record
  - every PDF download is stamped with a red **CANCELLED** watermark plus who cancelled it, when, and why
  - the client's signing link shows a "This report has been cancelled by the company" banner and no longer offers signing
  - an Admin can **Reinstate** a cancelled report (back to Signed & locked) if it was cancelled by mistake

> **Unsigned reports** (Pending) can still be edited or deleted. Open the report → **Edit** or **Delete**.
>
> Only **Admin** can cancel or reinstate a signed report. Staff can still delete their own unsigned reports.

---

## 6. Finding reports later

Go to **Reports**:

- Use the **Search** box to find by Report No, Client Name, Company, or Site
- Use the page numbers at the bottom if you have many reports (10 per page)
- Use the **Status** filter to show Waiting, Signed & locked, or Cancelled reports
- Cancelled reports show who cancelled them, when, and the reason
- Use each report card's buttons to download the PDF, or (for unsigned reports) edit, regenerate the link, or delete
- Admins see **Cancel report** on signed cards and **Reinstate** on cancelled cards

Go to **Dashboard** to see a quick summary (total reports, pending, signed, cancelled).

---

## 7. Admin-only: App Settings

Only **Admin** can see **App Settings** in the top bar.

- **Company** — change the company name placeholder shown on PDFs and the home page (no rebuild)
- **Purpose Types** — add / remove the items that appear in the Purpose dropdown (e.g. `Emergency Work`, `Preventive Maintenance`, `Troubleshooting`)
- **Staff management** — create new staff/admin logins (Email + Password + Role) or remove staff

Staff cannot see this page — they can only create and manage their own reports.

---

## 8. Common questions

**Can I edit a report after sending the link?**
Yes, if it is still **Pending** (client has not signed). Once **Signed**, it is locked. If a signed report is wrong or the job was cancelled, an Admin can **Cancel report** (with a reason) — it stays on record, watermarked CANCELLED on every PDF, and can be reinstated by an Admin if done by mistake.

**What if I entered the wrong client name?**
Edit the pending report and regenerate the link, then send the new link.

**What if departure time is earlier than arrival?**
The form will show an error — departure must be after arrival.

**Does the client need an account?**
No. They just open the link you send.

**Where are the signed PDFs stored?**
The report data (including both signatures) is stored in the company database. The signed PDF is generated on demand whenever you download it from the Reports page.

**Who do I contact if I can't log in?**
Contact your Admin. They can check whether your account is active in **App Settings → Staff management**, or create a new account for you.

---

## 9. Simple flow diagram

```
Office staff creates report + Company signs
        ↓
Staff copies link → sends to client (WhatsApp / Email)
        ↓
Client opens link → checks details → signs
        ↓
Report becomes Signed → PDF ready → Staff downloads / archives
```

---

*If anything looks unclear, show this guide to your Admin or IT. For technical setup (server, domain, backups), see `README.md` and `docs/DOMAIN_MAPPING.md`.*
