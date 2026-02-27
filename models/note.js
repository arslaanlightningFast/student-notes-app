const mongoose = require('mongoose');

const noteSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  subject: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  fileUrl: { type: String, required: true },
  // Uploader info snapshot (so it shows even if user edits profile later)
  uploadedBy: { type: String, required: true },
  uploaderRoll: { type: String, default: '' },
  uploaderDept: { type: String, default: '' },
  uploaderUniversity: { type: String, default: '' },
  uploaderBatch: { type: String, default: '' },
  uploaderValid: { type: String, default: '' },
  uploaderPic: { type: String, default: '' },
  uploaderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('Note', noteSchema);
