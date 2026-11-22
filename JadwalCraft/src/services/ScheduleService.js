const Schedule = require('../models/Schedule');
const ActivityType = require('../models/ActivityType');
const ConflictService = require('./ConflictService');
const HttpError = require('../utils/httpError');
const { isValidDateString, addDays, expandSchedule } = require('../utils/date');

class ScheduleService {
  static normalizeInput(body, userId) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 150) throw new HttpError(400, 'Nama kegiatan wajib diisi (maksimal 150 karakter).');
    if (!body.activity_type_id) throw new HttpError(400, 'Tipe kegiatan wajib dipilih.');
    if (!isValidDateString(body.schedule_date)) throw new HttpError(400, 'Tanggal harus menggunakan format YYYY-MM-DD.');

    const startTime = String(body.start_time || '');
    const endTime = String(body.end_time || '');
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
    if (!timePattern.test(startTime) || !timePattern.test(endTime) || startTime >= endTime) {
      throw new HttpError(400, 'Waktu mulai dan selesai tidak valid. Waktu selesai harus setelah waktu mulai.');
    }

    const isRoutine = body.is_routine === true || body.is_routine === 'true';
    let repeatType = isRoutine ? (body.repeat_type || 'weekly') : 'none';
    if (!['none', 'daily', 'weekly', 'monthly'].includes(repeatType)) {
      throw new HttpError(400, 'repeat_type harus none, daily, weekly, atau monthly.');
    }
    if (isRoutine && repeatType === 'none') throw new HttpError(400, 'Jadwal rutinitas harus memiliki jenis pengulangan.');
    let repeatUntil = null;
    let repeatDays = [];
    if (isRoutine) {
      repeatUntil = body.repeat_until || addDays(body.schedule_date, 365);
      if (!isValidDateString(repeatUntil) || repeatUntil < body.schedule_date) {
        throw new HttpError(400, 'Tanggal akhir rutinitas tidak valid.');
      }
      const maxDate = addDays(body.schedule_date, 730);
      if (repeatUntil > maxDate) throw new HttpError(400, 'Rentang rutinitas maksimal 2 tahun.');
      if (repeatType === 'weekly' && body.repeat_days !== undefined) {
        if (!Array.isArray(body.repeat_days) || body.repeat_days.some((day) => !Number.isInteger(Number(day)) || Number(day) < 1 || Number(day) > 7)) {
          throw new HttpError(400, 'repeat_days harus berupa array angka 1 sampai 7 (Senin sampai Minggu).');
        }
        repeatDays = [...new Set(body.repeat_days.map(Number))];
      }
    }

    return {
      user_id: userId,
      activity_type_id: body.activity_type_id,
      title,
      description: body.description ? String(body.description).trim().slice(0, 2000) : null,
      schedule_date: body.schedule_date,
      start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
      end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
      is_routine: isRoutine,
      repeat_type: repeatType,
      repeat_days: repeatDays,
      repeat_until: repeatUntil,
    };
  }

  static async list(userId, { from, to, activityTypeId, q }) {
    if (!isValidDateString(from) || !isValidDateString(to) || from > to) {
      throw new HttpError(400, 'Parameter from dan to wajib valid dengan format YYYY-MM-DD.');
    }
    const rows = await Schedule.listByUser({ userId, from, to, activityTypeId, q });
    return rows.flatMap((row) => expandSchedule(row, from, to))
      .sort((a, b) => `${a.occurrence_date} ${a.start_time}`.localeCompare(`${b.occurrence_date} ${b.start_time}`));
  }

  static async create(userId, body) {
    const data = this.normalizeInput(body, userId);
    const type = await ActivityType.findById(data.activity_type_id, userId);
    if (!type) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    const conflicts = await ConflictService.findConflicts(userId, data);
    if (conflicts.length) throw new HttpError(409, 'Jadwal bertabrakan dengan kegiatan lain.', { conflicts });
    const schedule = await Schedule.create(data);
    return Schedule.findById(schedule.id, userId);
  }

  static async update(userId, id, body) {
    const existing = await Schedule.findById(id, userId);
    if (!existing) throw new HttpError(404, 'Jadwal tidak ditemukan.');
    const data = this.normalizeInput(body, userId);
    const type = await ActivityType.findById(data.activity_type_id, userId);
    if (!type) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    const conflicts = await ConflictService.findConflicts(userId, data, id);
    if (conflicts.length) throw new HttpError(409, 'Perubahan jadwal menyebabkan bentrok dengan kegiatan lain.', { conflicts });
    const updated = await Schedule.update(id, userId, data);
    return updated ? Schedule.findById(id, userId) : null;
  }
}

module.exports = ScheduleService;
