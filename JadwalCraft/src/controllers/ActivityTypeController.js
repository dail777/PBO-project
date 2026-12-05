const ActivityType = require('../models/ActivityType');
const HttpError = require('../utils/httpError');

class ActivityTypeController {
  static async list(req, res) {
    const activityTypes = await ActivityType.listByUser(req.user.id);
    res.json({ success: true, data: { activity_types: activityTypes } });
  }

  static validate(body) {
    const name = String(body.name || '').trim();
    const color = body.color || '#2563EB';
    const priority = Number(body.priority ?? 2);
    if (!name || name.length > 80) throw new HttpError(400, 'Nama tipe kegiatan wajib diisi (maksimal 80 karakter).');
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new HttpError(400, 'Warna harus dalam format hex, misalnya #2563EB.');
    if (!Number.isInteger(priority) || priority < 1 || priority > 20) {
      throw new HttpError(400, 'Prioritas harus berupa bilangan bulat dari 1 sampai 20.');
    }
    return { name, color, priority };
  }

  static async create(req, res) {
    const data = ActivityTypeController.validate(req.body || {});
    try {
      const activityType = await ActivityType.create({ userId: req.user.id, ...data });
      res.status(201).json({ success: true, message: 'Tipe kegiatan berhasil ditambahkan.', data: { activity_type: activityType } });
    } catch (error) {
      if (error.code === 'ACTIVITY_TYPE_LIMIT') throw new HttpError(409, error.message);
      if (error.code === '23505' && error.constraint === 'uq_activity_types_user_priority') {
        throw new HttpError(409, 'Prioritas tersebut sudah digunakan kategori lain.');
      }
      throw error;
    }
  }

  static async update(req, res) {
    const data = ActivityTypeController.validate(req.body || {});
    const activityType = await ActivityType.update({ id: req.params.id, userId: req.user.id, ...data });
    if (!activityType) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    res.json({ success: true, message: 'Tipe kegiatan berhasil diperbarui.', data: { activity_type: activityType } });
  }

  static async delete(req, res) {
    try {
      const deleted = await ActivityType.delete(req.params.id, req.user.id);
      if (!deleted) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
      res.json({ success: true, message: 'Tipe kegiatan berhasil dihapus.' });
    } catch (error) {
      if (error.code === '23503') throw new HttpError(409, 'Tipe kegiatan tidak dapat dihapus karena masih digunakan oleh jadwal.');
      throw error;
    }
  }
}

module.exports = ActivityTypeController;
