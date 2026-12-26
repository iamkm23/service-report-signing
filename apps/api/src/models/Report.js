'use strict';
const mongoose = require('mongoose');

const ReportSchema = new mongoose.Schema({
  reportNo: { type: String, required: true, unique: true, index: true },
  clientName: { type: String, required: true, maxlength: 120 },
  companyName: { type: String, default: '', maxlength: 200 },
  clientPhone: { type: String, default: '', maxlength: 40 },
  location: { type: String, default: '', maxlength: 300 },
  arrivalTime: { type: String, default: '', maxlength: 20 },
  departureTime: { type: String, default: '', maxlength: 20 },
  travellingHour: { type: String, default: '', maxlength: 20 },
  dayDate: { type: String, default: '', maxlength: 20 },
  totalHour: { type: String, default: '', maxlength: 20 },
  purpose: { type: String, default: '', maxlength: 120 },
  initialCondition: { type: String, default: '', maxlength: 4000 },
  descriptionOfWork: { type: String, default: '', maxlength: 4000 },
  recommendation: { type: String, default: '', maxlength: 4000 },
  site: { type: String, default: '', maxlength: 200 },
  serviceDate: { type: Date, required: true },
  technician: { type: String, default: '', maxlength: 120 },
  remarks: { type: String, default: '', maxlength: 2000 },
  status: { type: String, enum: ['pending', 'signed', 'cancelled'], default: 'pending', index: true },
  tokenHash: { type: String, required: true },
  seq: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: true },
  // Company Representative (top signature block) — previously SGE/RES
  sgeRepName: { type: String, default: '', maxlength: 120 },
  sgeRepTitle: { type: String, default: '', maxlength: 60 },
  sgeRepDate: { type: String, default: '', maxlength: 20 },
  resRepName: { type: String, default: '', maxlength: 120 }, // kept for backward compat
  resRepTitle: { type: String, default: '', maxlength: 60 },
  resRepDate: { type: String, default: '', maxlength: 20 },
  resSignaturePng: { type: String, default: '' },
  // Client Representative (pre-fill) + Customer signer (actual)
  clientRepName: { type: String, default: '', maxlength: 120 },
  clientRepTitle: { type: String, default: '', maxlength: 60 },
  signerName: { type: String, default: '' },
  signerEmail: { type: String, default: '' },
  signerTitle: { type: String, default: '', maxlength: 60 },
  signedAt: { type: Date, default: null },
  signaturePng: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  signerIp: { type: String, default: '' },
  signerUserAgent: { type: String, default: '' },
  // Cancellation (signed reports only; original signature/signedAt are preserved)
  cancelledAt: { type: Date, default: null },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  cancelledByName: { type: String, default: '' },
  cancelReason: { type: String, default: '', maxlength: 500 },
}, { timestamps: false, versionKey: false });

ReportSchema.index({ tokenHash: 1 });
ReportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Report', ReportSchema);
