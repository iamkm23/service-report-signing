'use strict';
const mongoose = require('mongoose');

const SettingSchema = new mongoose.Schema({
  _id: { type: String, default: 'app' },
  purposes: { type: [String], default: ['Scheduled Work', 'Emergency Work', 'Maintenance', 'Inspection', 'Breakdown', 'Testing & Commissioning'] },
  companyName: { type: String, default: '' },
}, { versionKey: false, _id: false });

SettingSchema.add({ _id: String });

module.exports = mongoose.model('Setting', SettingSchema);
