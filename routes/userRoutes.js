const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const User = require('../models/User');

// Multer for profile pics
const profileStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/profiles/'),
  filename: (req, file, cb) => cb(null, 'profile-' + Date.now() + path.extname(file.originalname))
});
const profileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  allowed.includes(file.mimetype) ? cb(null, true) : cb(new Error('Only image files allowed.'), false);
};
const uploadPic = multer({ storage: profileStorage, fileFilter: profileFilter, limits: { fileSize: 2 * 1024 * 1024 } });

// POST /api/users/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, rollNumber, department, batch, university, validUpto } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required.' });
    }

    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ message: 'Email already registered.' });

    const user = new User({ name, email, password, rollNumber, department, batch, university, validUpto });
    await user.save();

    // Auto-login after register
    req.session.userId = user._id;
    req.session.userName = user.name;

    res.status(201).json({ message: 'Registered successfully!', user: sanitize(user) });
  } catch (err) {
    res.status(500).json({ message: 'Server error.', error: err.message });
  }
});

// POST /api/users/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password required.' });

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid email or password.' });

    const match = await user.matchPassword(password);
    if (!match) return res.status(401).json({ message: 'Invalid email or password.' });

    req.session.userId = user._id;
    req.session.userName = user.name;

    res.json({ message: 'Login successful!', user: sanitize(user) });
  } catch (err) {
    res.status(500).json({ message: 'Server error.', error: err.message });
  }
});

// POST /api/users/logout
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ message: 'Logged out.' });
  });
});

// GET /api/users/me — get current logged-in user
router.get('/me', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: 'Not logged in.' });
  try {
    const user = await User.findById(req.session.userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json(sanitize(user));
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

// POST /api/users/upload-pic
router.post('/upload-pic', uploadPic.single('profilePic'), async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: 'Not logged in.' });
  if (!req.file) return res.status(400).json({ message: 'Image file required.' });
  try {
    const picUrl = 'uploads/profiles/' + req.file.filename;
    const user = await User.findByIdAndUpdate(req.session.userId, { profilePic: picUrl }, { new: true });
    res.json({ message: 'Profile picture updated!', profilePic: picUrl, user: sanitize(user) });
  } catch (err) {
    res.status(500).json({ message: 'Server error.', error: err.message });
  }
});

function sanitize(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    rollNumber: user.rollNumber,
    department: user.department,
    batch: user.batch,
    university: user.university,
    validUpto: user.validUpto,
    profilePic: user.profilePic
  };
}

module.exports = router;
