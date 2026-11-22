const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Session = require('../models/Session');

async function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ success: false, message: 'Token autentikasi tidak ditemukan.' });
    }
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload.jti || !(await Session.isActive(payload.jti))) {
      return res.status(401).json({ success: false, message: 'Sesi tidak aktif. Silakan login kembali.' });
    }
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ success: false, message: 'Akun tidak ditemukan.' });
    req.user = user;
    req.tokenId = payload.jti;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError' || error.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Token tidak valid atau sudah kedaluwarsa.' });
    }
    next(error);
  }
}

module.exports = authMiddleware;
