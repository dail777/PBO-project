const express = require('express');
const { rateLimit } = require('express-rate-limit');
const AuthController = require('../controllers/AuthController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' },
});

router.post('/register', authLimiter, AuthController.register);
router.post('/login', authLimiter, AuthController.login);
router.post('/logout', auth, AuthController.logout);
router.get('/me', auth, AuthController.me);

module.exports = router;
