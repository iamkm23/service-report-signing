'use strict';
const mongoose = require('mongoose');
const CounterSchema = new mongoose.Schema({
  _id: String,
  seq: { type: Number, default: 0 },
}, { versionKey: false });
module.exports = mongoose.model('Counter', CounterSchema);
