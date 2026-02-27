const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  password: { type: String, required: true },
  // ID Card fields
  rollNumber: { type: String, trim: true, default: '' },
  department: { type: String, trim: true, default: '' },
  batch: { type: String, trim: true, default: '' },
  university: { type: String, trim: true, default: '' },
  validUpto: { type: String, trim: true, default: '' },
  profilePic: { type: String, default: '' }
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

// Compare password
userSchema.methods.matchPassword = async function (entered) {
  return await bcrypt.compare(entered, this.password);
};

module.exports = mongoose.model('User', userSchema);
