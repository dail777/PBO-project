const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Session = require('../models/Session');
const HttpError = require('../utils/httpError');

class UserController {
  static async changeUsername(req, res) {
    const username = String(req.body.username || '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) {
      throw new HttpError(400, 'Username harus 3-40 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
    }
    try {
      const user = await User.updateUsername(req.user.id, username);
      if (!user) throw new HttpError(404, 'Akun tidak ditemukan.');
      res.json({ success: true, message: 'Username berhasil diubah.', data: { user } });
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'Username sudah digunakan.');
      throw error;
    }
  }

  static async changePassword(req, res) {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new HttpError(400, 'Password saat ini wajib diisi dan password baru minimal 8 karakter.');
    }
    const { rows } = await require('../config/database').query(
      'SELECT password_hash FROM users WHERE id = $1', [req.user.id]
    );
    if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      throw new HttpError(401, 'Password saat ini salah.');
    }
    const rounds = Math.min(15, Math.max(10, Number(process.env.BCRYPT_ROUNDS || 12)));
    await User.updatePassword(req.user.id, await bcrypt.hash(newPassword, rounds));
    await Session.revokeAllForUser(req.user.id);
    res.json({ success: true, message: 'Password berhasil diubah. Silakan login kembali.' });
  }

  static async deleteAccount(req, res) {
    const { password } = req.body || {};
    if (!password) throw new HttpError(400, 'Password wajib diisi untuk menghapus akun.');
    const db = require('../config/database');
    const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
      throw new HttpError(401, 'Password salah. Akun tidak dihapus.');
    }
    await User.delete(req.user.id);
    res.json({ success: true, message: 'Akun dan seluruh data terkait berhasil dihapus.' });
  }


  static async resetData(req, res) {
    const db = require('../config/database');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM notification_logs WHERE user_id = $1', [req.user.id]);
      await client.query('DELETE FROM schedules WHERE user_id = $1', [req.user.id]);
      await client.query('DELETE FROM activity_types WHERE user_id = $1', [req.user.id]);
      const defaults = [
        ['Kuliah', '#2563EB', 1], ['Kerja', '#16A34A', 1],
        ['Olahraga', '#F97316', 2], ['Organisasi', '#9333EA', 2],
        ['Lomba', '#DC2626', 1], ['Pribadi', '#0D9488', 3],
      ];
      for (const [name, color, priority] of defaults) {
        await client.query(
          'INSERT INTO activity_types (user_id, name, color, priority) VALUES ($1, $2, $3, $4)',
          [req.user.id, name, color, priority]
        );
      }
      await client.query('COMMIT');
      res.json({ success: true, message: 'Data jadwal, tipe kegiatan, dan riwayat notifikasi berhasil direset. Akun tetap aktif.' });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async adminList(req, res) {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const offset = Math.max(0, Number(req.query.offset || 0));
    const [users, summary] = await Promise.all([
      User.listUsers({ limit, offset }),
      User.adminSummary(),
    ]);
    res.json({
      success: true,
      data: {
        users,
        summary,
        pagination: { limit, offset, hasMore: offset + users.length < summary.totalUsers },
      },
    });
  }

  static async adminChangeRole(req, res) {
    const role = req.body.role;
    if (!['user', 'admin'].includes(role)) throw new HttpError(400, 'Role hanya boleh user atau admin.');
    if (req.params.id === req.user.id) throw new HttpError(400, 'Admin tidak dapat mengubah role akunnya sendiri melalui endpoint ini.');
    const user = await User.updateRole(req.params.id, role);
    if (!user) throw new HttpError(404, 'Pengguna tidak ditemukan.');
    await Session.revokeAllForUser(user.id);
    res.json({ success: true, message: 'Role pengguna berhasil diubah. Pengguna perlu login kembali.', data: { user } });
  }

  static async adminChangePassword(req, res) {
    const { newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new HttpError(400, 'Password baru minimal 8 karakter.');
    }
    if (req.params.id === req.user.id) {
      throw new HttpError(400, 'Gunakan pengaturan akun untuk mengganti password sendiri.');
    }
    const rounds = Math.min(15, Math.max(10, Number(process.env.BCRYPT_ROUNDS || 12)));
    const user = await User.updatePassword(req.params.id, await bcrypt.hash(newPassword, rounds));
    if (!user) throw new HttpError(404, 'Pengguna tidak ditemukan.');
    await Session.revokeAllForUser(user.id);
    res.json({ success: true, message: 'Password pengguna berhasil diubah. Semua sesi pengguna tersebut telah dinonaktifkan.' });
  }

  static async adminDelete(req, res) {
    if (req.params.id === req.user.id) {
      throw new HttpError(400, 'Gunakan pengaturan akun untuk menghapus akun sendiri.');
    }
    const user = await User.deleteById(req.params.id);
    if (!user) throw new HttpError(404, 'Pengguna tidak ditemukan.');
    res.json({ success: true, message: `Akun ${user.username} dan seluruh datanya berhasil dihapus.` });
  }
}

module.exports = UserController;
