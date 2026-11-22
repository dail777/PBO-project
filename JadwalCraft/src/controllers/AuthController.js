const AuthService = require('../services/AuthService');
const Session = require('../models/Session');
const HttpError = require('../utils/httpError');

class AuthController {
  static async register(req, res) {
    const { username, email, password } = req.body || {};
    if (!username || !email || !password) throw new HttpError(400, 'Username, email, dan password wajib diisi.');
    const result = await AuthService.register({ username, email, password });
    res.status(201).json({ success: true, message: 'Registrasi berhasil.', data: result });
  }

  static async login(req, res) {
    const { identity, username, email, password } = req.body || {};
    const loginIdentity = identity || username || email;
    if (!loginIdentity || !password) throw new HttpError(400, 'Username/email dan password wajib diisi.');
    const result = await AuthService.login({ identity: loginIdentity, password });
    res.json({ success: true, message: 'Login berhasil.', data: result });
  }

  static async logout(req, res) {
    await AuthService.logout(req.tokenId);
    res.json({ success: true, message: 'Logout berhasil.' });
  }

  static async me(req, res) {
    res.json({ success: true, data: { user: req.user } });
  }
}

module.exports = AuthController;
