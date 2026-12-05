const Notification = require('../models/Notification');
const Schedule = require('../models/Schedule');
const ScheduleService = require('../services/ScheduleService');
const PushNotificationService = require('../services/PushNotificationService');
const HttpError = require('../utils/httpError');
const { addDays, isValidDateString } = require('../utils/date');

class NotificationController {
  static pushConfig(req, res) {
    res.json({ success: true, data: PushNotificationService.getConfig() });
  }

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

  static async savePushSubscription(req, res) {
    if (!PushNotificationService.getConfig().available) {
      throw new HttpError(503, 'Web Push belum dikonfigurasi pada server.');
    }
    const subscription = req.body?.subscription;
    const endpoint = subscription?.endpoint;
    const keys = subscription?.keys;
    if (typeof endpoint !== 'string' || endpoint.length > 4096 || !keys
      || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string'
      || !/^[A-Za-z0-9_-]+$/.test(keys.p256dh) || !/^[A-Za-z0-9_-]+$/.test(keys.auth)) {
      throw new HttpError(400, 'Data subscription notifikasi tidak valid.');
    }
    let url;
    try { url = new URL(endpoint); } catch { throw new HttpError(400, 'Endpoint notifikasi tidak valid.'); }
    const allowedHosts = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
    if (url.protocol !== 'https:' || (url.port && url.port !== '443')
      || url.username || url.password || !allowedHosts.includes(url.hostname)) {
      throw new HttpError(400, 'Endpoint push tidak didukung.');
    }
    const timezone = String(req.body.timezone || 'UTC');
    if (timezone.length > 80) throw new HttpError(400, 'Zona waktu perangkat tidak valid.');
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(); }
    catch { throw new HttpError(400, 'Zona waktu perangkat tidak valid.'); }

    const saved = await Notification.upsertPushSubscription({
      userId: req.user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, timezone,
    });
    res.status(201).json({ success: true, message: 'Notifikasi perangkat berhasil diaktifkan.', data: { subscription: saved } });
  }

  static async removePushSubscription(req, res) {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint) throw new HttpError(400, 'Endpoint notifikasi wajib diisi.');
    await Notification.deletePushSubscription(req.user.id, endpoint);
    res.json({ success: true, message: 'Notifikasi perangkat berhasil dinonaktifkan.' });
  }

  static async upcoming(req, res) {
    const now = new Date();
    const from = req.query.from || now.toISOString().slice(0, 10);
    if (!isValidDateString(from)) throw new HttpError(400, 'from harus berformat YYYY-MM-DD.');
    const to = addDays(from, Math.min(30, Math.max(1, Number(req.query.days || 7))));
    const schedules = await ScheduleService.list(req.user.id, { from, to });
    const settings = await Notification.getSettings(req.user.id);
    res.json({
      success: true,
      data: {
        enabled: settings.enabled,
        reminder_minutes: settings.reminder_minutes,
        schedules,
        note: 'Web Push memerlukan subscription perangkat dan konfigurasi VAPID pada server.',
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
