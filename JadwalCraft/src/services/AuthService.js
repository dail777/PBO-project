const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const User = require('../models/User');
const Session = require('../models/Session');
const HttpError = require('../utils/httpError');

class AuthService {
  static async register({ username, email, password }) {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(cleanUsername)) {
      throw new HttpError(400, 'Username harus 3-40 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) throw new HttpError(400, 'Format email tidak valid.');
    if (typeof password !== 'string' || password.length < 8) {
      throw new HttpError(400, 'Password minimal 8 karakter.');
    }
    if (await User.findByEmail(cleanEmail)) throw new HttpError(409, 'Email sudah terdaftar.');
    if (await User.findByUsername(cleanUsername)) throw new HttpError(409, 'Username sudah digunakan.');

    const rounds = Math.min(15, Math.max(10, Number(process.env.BCRYPT_ROUNDS || 12)));
    const passwordHash = await bcrypt.hash(password, rounds);
    let user;
    try {
      user = await User.create({ username: cleanUsername, email: cleanEmail, passwordHash });
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'Email atau username sudah digunakan.');
      throw error;
    }
    const token = await this.createSessionToken(user);
    return { user, token };
  }

  static async login({ identity, password }) {
    const value = identity.trim();
    const user = value.includes('@') ? await User.findByEmail(value) : await User.findByUsername(value);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new HttpError(401, 'Username/email atau password salah.');
    }
    const safeUser = { id: user.id, username: user.username, email: user.email, role: user.role, created_at: user.created_at };
    const token = await this.createSessionToken(safeUser);
    return { user: safeUser, token };
  }

  static async createSessionToken(user) {
    const tokenId = randomUUID();
    const secret = process.env.JWT_SECRET;
    const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
    const token = jwt.sign(
      { sub: user.id, username: user.username, role: user.role, jti: tokenId },
      secret,
      { expiresIn }
    );
    const decoded = jwt.decode(token);
    await Session.create({ userId: user.id, tokenId, expiresAt: new Date(decoded.exp * 1000) });
    return token;
  }

  static async logout(tokenId) {
    await Session.revoke(tokenId);
  }
}

module.exports = AuthService;
