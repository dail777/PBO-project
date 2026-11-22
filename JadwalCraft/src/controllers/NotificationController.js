const Notification = require('../models/Notification');
const Schedule = require('../models/Schedule');
const ScheduleService = require('../services/ScheduleService');
const HttpError = require('../utils/httpError');
const { addDays, isValidDateString } = require('../utils/date');

class NotificationController {
  static async getSettings(req, res) {
    const settings = await Notification.getSettings(req.user.id);
    res.json({ success: true, data: { settings } });
  }

  static async updateSettings(req, res) {
    const enabled = req.body.enabled;
    const reminderMinutes = Number(req.body.reminder_minutes ?? 15);
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled harus bernilai true atau false.');
    if (!Number.isInteger(reminderMinutes) || reminderMinutes < 0 || reminderMinutes > 10080) {
      throw new HttpError(400, 'reminder_minutes harus berupa angka 0 sampai 10080.');
    }
    const settings = await Notification.updateSettings(req.user.id, { enabled, reminderMinutes });
    res.json({ success: true, message: 'Pengaturan notifikasi berhasil disimpan.', data: { settings } });
  }

  static async upcoming(req, res) {
    const now = new Date();
    const from = now.toISOString().slice(0, 10);
    const to = addDays(from, Math.min(30, Math.max(1, Number(req.query.days || 7))));
    const schedules = await ScheduleService.list(req.user.id, { from, to });
    const settings = await Notification.getSettings(req.user.id);
    res.json({
      success: true,
      data: {
        enabled: settings.enabled,
        reminder_minutes: settings.reminder_minutes,
        schedules,
        note: 'Frontend perlu memeriksa waktu mulai dan menampilkan Browser Notification. Endpoint ini tidak mengirim push notification dengan sendirinya.',
      },
    });
  }

  static async createLog(req, res) {
    const { schedule_id, occurrence_date, status, message } = req.body || {};
    if (!isValidDateString(occurrence_date)) throw new HttpError(400, 'occurrence_date harus berformat YYYY-MM-DD.');
    if (!['shown', 'failed', 'dismissed'].includes(status || 'shown')) throw new HttpError(400, 'Status notifikasi tidak valid.');
    if (schedule_id && !(await Schedule.findById(schedule_id, req.user.id))) {
      throw new HttpError(404, 'Jadwal untuk notifikasi tidak ditemukan.');
    }
    const log = await Notification.log({
      userId: req.user.id, scheduleId: schedule_id, occurrenceDate: occurrence_date,
      status: status || 'shown', message,
    });
    res.status(201).json({ success: true, message: 'Riwayat notifikasi dicatat.', data: { log } });
  }

  static async logs(req, res) {
    const logs = await Notification.listLogs(req.user.id, Math.min(100, Math.max(1, Number(req.query.limit || 30))));
    res.json({ success: true, data: { logs } });
  }
}

module.exports = NotificationController;
