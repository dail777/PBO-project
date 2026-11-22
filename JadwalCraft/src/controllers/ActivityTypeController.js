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
    if (![1, 2, 3].includes(priority)) throw new HttpError(400, 'Prioritas harus 1 (tinggi), 2 (sedang), atau 3 (rendah).');
    return { name, color, priority };
  }

  static async create(req, res) {
    const data = ActivityTypeController.validate(req.body || {});
    const activityType = await ActivityType.create({ userId: req.user.id, ...data });
    res.status(201).json({ success: true, message: 'Tipe kegiatan berhasil ditambahkan.', data: { activity_type: activityType } });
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
