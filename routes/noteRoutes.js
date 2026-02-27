const express = require('express');
const router = express.Router();
const multer = require('multer');
const Note = require('../models/Note');
const User = require('../models/User');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});

const fileFilter = (req, file, cb) => {
  file.mimetype === 'application/pdf' ? cb(null, true) : cb(new Error('Only PDF files allowed.'), false);
};

const upload = multer({ storage, fileFilter });

// POST /api/notes/upload — must be logged in
router.post('/upload', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.session.userId) {
      return res.status(401).json({ message: 'Please login to upload notes.' });
    }

    const { title, subject, description } = req.body;
    if (!title || !subject || !description) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'PDF file is required.' });
    }

    // Get uploader details from DB
    const user = await User.findById(req.session.userId);

    const note = new Note({
      title,
      subject,
      description,
      fileUrl: 'uploads/' + req.file.filename,
      uploadedBy: user.name,
      uploaderRoll: user.rollNumber,
      uploaderDept: user.department,
      uploaderUniversity: user.university,
      uploaderBatch: user.batch,
      uploaderValid: user.validUpto,
      uploaderPic: user.profilePic || '',
      uploaderId: user._id
    });

    await note.save();
    res.status(201).json({ message: 'Note uploaded successfully!', note });
  } catch (err) {
    res.status(500).json({ message: 'Server error.', error: err.message });
  }
});

// GET /api/notes
router.get('/', async (req, res) => {
  try {
    const notes = await Note.find().sort({ createdAt: -1 });
    res.json(notes);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
