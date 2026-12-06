const webPush = require('web-push');
const Notification = require('../models/Notification');
const ScheduleService = require('./ScheduleService');
const { addDays } = require('../utils/date');

const publicKey = process.env.VAPID_PUBLIC_KEY || '';
const privateKey = process.env.VAPID_PRIVATE_KEY || '';
const subject = process.env.VAPID_SUBJECT || '';
const enabled = Boolean(publicKey && privateKey && subject);

if (enabled) webPush.setVapidDetails(subject, publicKey, privateKey);

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  };
}

function scheduleTimestamp(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = String(time).split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour, minute);
}

class PushNotificationService {
  static running = false;

  static getConfig() {
    return { available: enabled, public_key: enabled ? publicKey : null };
  }

  static async dispatchDueReminders() {
    if (!enabled || this.running) return;
    this.running = true;
    try {
      const recipients = await Notification.listPushRecipients();
      for (const recipient of recipients) {
        try {
          await this.dispatchForRecipient(recipient);
        } catch (error) {
          console.error(`Gagal memeriksa pengingat untuk user ${recipient.user_id}:`, error.message);
        }
      }
    } finally {
      this.running = false;
    }
  }

  static async dispatchForRecipient(recipient) {
    const now = new Date();
    const localNow = localParts(now, recipient.timezone);
    const from = localNow.date;
    const to = addDays(from, 8);
    const schedules = await ScheduleService.list(recipient.user_id, { from, to });
    const wallClockNow = scheduleTimestamp(localNow.date, `${String(Math.floor(localNow.minutes / 60)).padStart(2, '0')}:${String(localNow.minutes % 60).padStart(2, '0')}`);
    for (const schedule of schedules) {
      const minutesUntil = Math.floor((scheduleTimestamp(schedule.occurrence_date, schedule.start_time) - wallClockNow) / 60_000);
      if (minutesUntil < 0 || minutesUntil > Number(recipient.reminder_minutes)) continue;
      const delivery = await Notification.reservePushDelivery(
        recipient.subscription_id,
        schedule.id,
        schedule.original_occurrence_date || schedule.occurrence_date
      );
      if (!delivery) continue;

      try {
        await webPush.sendNotification({
          endpoint: recipient.endpoint,
          keys: { p256dh: recipient.p256dh, auth: recipient.auth },
        }, JSON.stringify({
          title: schedule.title,
          body: `${schedule.activity_type_name} · ${String(schedule.start_time).slice(0, 5)} mulai`,
          url: '/',
        }));
        await Notification.updatePushDelivery(delivery.id, 'sent');
      } catch (error) {
        await Notification.updatePushDelivery(delivery.id, 'failed');
        if (error.statusCode === 404 || error.statusCode === 410) {
          await Notification.deletePushSubscription(recipient.user_id, recipient.endpoint);
        }
        const cause = error.code ? `${error.code}${error.hostname ? ` (${error.hostname})` : ''}: ` : '';
        const guidance = ['ENOTFOUND', 'EAI_AGAIN'].includes(error.code)
          ? ' Periksa koneksi internet, DNS, firewall, atau proxy pada server.'
          : '';
        const status = error.statusCode ? `HTTP ${error.statusCode}: ` : '';
        const response = typeof error.body === 'string'
          ? ` Respons provider: ${error.body.replace(/\s+/g, ' ').slice(0, 300)}`
          : '';
        console.error(`Gagal mengirim Web Push: ${status}${cause}${error.message}.${response}${guidance}`);
      }
    }
  }
}

module.exports = PushNotificationService;
