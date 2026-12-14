const Schedule = require('../models/Schedule');
const ActivityType = require('../models/ActivityType');
const ConflictService = require('./ConflictService');
const db = require('../config/database');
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
    const [rows, overrides] = await Promise.all([
      Schedule.listByUser({ userId, from, to, activityTypeId, q }),
      Schedule.listOverridesForUser({ userId, from, to }),
    ]);
    return this.expandRows(rows, overrides, from, to);
  }

  static async search(userId, query) {
    const [allRows, overrides] = await Promise.all([
      Schedule.listAllForUser(userId),
      Schedule.listAllOverridesForUser(userId),
    ]);
    const normalizedQuery = query.toLowerCase();
    const rows = allRows.filter((item) => !normalizedQuery
      || `${item.title} ${item.description || ''} ${item.activity_type_name}`.toLowerCase().includes(normalizedQuery));
    return this.expandRows(rows, overrides);
  }

  static expandRows(rows, overrides, from, to) {
    const overrideMap = new Map(overrides.map((override) => [
      `${override.schedule_id}:${override.occurrence_date}`,
      override,
    ]));
    const result = [];
    const seen = new Set();
    for (const row of rows) {
      const rangeFrom = from || row.schedule_date;
      const rangeTo = to || (row.repeat_type === 'none' ? row.schedule_date : row.repeat_until);
      for (const occurrence of expandSchedule(row, rangeFrom, rangeTo)) {
        const key = `${row.id}:${occurrence.occurrence_date}`;
        const override = overrideMap.get(key);
        if (override && ((from && override.actual_date < from) || (to && override.actual_date > to))) continue;
        const item = override ? {
          ...occurrence,
          original_occurrence_date: occurrence.occurrence_date,
          occurrence_date: override.actual_date,
          start_time: override.start_time,
          end_time: override.end_time,
        } : occurrence;
        item.occurrence_id = `${row.id}:${item.original_occurrence_date || item.occurrence_date}`;
        result.push(item);
        seen.add(key);
      }
    }
    for (const override of overrides) {
      const key = `${override.schedule_id}:${override.occurrence_date}`;
      if (seen.has(key) || (from && override.actual_date < from) || (to && override.actual_date > to)) continue;
      const row = rows.find((item) => item.id === override.schedule_id);
      if (!row) continue;
      result.push({
        ...row,
        occurrence_date: override.actual_date,
        original_occurrence_date: override.occurrence_date,
        occurrence_id: key,
        start_time: override.start_time,
        end_time: override.end_time,
      });
    }
    return result.sort((a, b) => `${a.occurrence_date} ${a.start_time}`.localeCompare(`${b.occurrence_date} ${b.start_time}`));
  }

  static async create(userId, body) {
    const data = this.normalizeInput(body, userId);
    const type = await ActivityType.findById(data.activity_type_id, userId);
    if (!type) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    data.color = type.color;
    data.priority = Number(type.priority);
    const client = await db.connect();
    let schedule;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [userId]);
      const schedules = await Schedule.listAllForUser(userId, client);
      const planningEnd = addDays(data.repeat_type === 'none' ? data.schedule_date : data.repeat_until, 14);
      const overrides = await Schedule.listOverridesForUser({
        userId, from: data.schedule_date, to: planningEnd,
      }, client);
      const plan = ConflictService.plan(data, schedules, overrides, body.allow_next_day === true);
      if (plan.unresolved) {
        throw new HttpError(409, 'Bentrok tidak dapat diselesaikan dalam rentang penjadwalan yang tersedia.', plan);
      }
      if (plan.requires_confirmation) {
        throw new HttpError(409, 'Jadwal perlu dipindahkan ke hari berikutnya.', plan);
      }
      schedule = await Schedule.create(data, client);
      for (const shift of plan.shifts) {
        await Schedule.upsertOccurrenceOverride(
          shift.schedule_id || schedule.id,
          shift.original_date,
          shift.actual_date,
          shift.start_time,
          shift.end_time,
          client
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof HttpError) throw error;
      throw error;
    } finally {
      client.release();
    }
    return Schedule.findById(schedule.id, userId);
  }

  static async update(userId, id, body) {
    const existing = await Schedule.findById(id, userId);
    if (!existing) throw new HttpError(404, 'Jadwal tidak ditemukan.');
    const data = this.normalizeInput(body, userId);
    const type = await ActivityType.findById(data.activity_type_id, userId);
    if (!type) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    data.color = type.color;
    data.priority = Number(type.priority);
    data.id = id;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [userId]);
      await Schedule.deleteOccurrenceOverrides(id, client);
      const schedules = await Schedule.listAllForUser(userId, client);
      const planningEnd = addDays(data.repeat_type === 'none' ? data.schedule_date : data.repeat_until, 14);
      const overrides = await Schedule.listOverridesForUser({
        userId, from: data.schedule_date, to: planningEnd,
      }, client);
      const plan = ConflictService.plan(data, schedules, overrides, body.allow_next_day === true);
      if (plan.unresolved) {
        throw new HttpError(409, 'Bentrok tidak dapat diselesaikan dalam rentang penjadwalan yang tersedia.', plan);
      }
      if (plan.requires_confirmation) {
        throw new HttpError(409, 'Jadwal perlu dipindahkan ke hari berikutnya.', plan);
      }
      const updated = await Schedule.update(id, userId, data, client);
      if (!updated) throw new HttpError(404, 'Jadwal tidak ditemukan.');
      for (const shift of plan.shifts) {
        await Schedule.upsertOccurrenceOverride(
          shift.schedule_id || id,
          shift.original_date,
          shift.actual_date,
          shift.start_time,
          shift.end_time,
          client
        );
      }
      await client.query('COMMIT');
      return Schedule.findById(id, userId);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

module.exports = ScheduleService;
