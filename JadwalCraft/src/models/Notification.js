const db = require('../config/database');

class Notification {
  static async getSettings(userId) {
    const { rows } = await db.query(
      `INSERT INTO notification_settings (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING user_id, enabled, reminder_minutes, updated_at`, [userId]
    );
    return rows[0];
  }

  static async updateSettings(userId, { enabled, reminderMinutes }) {
    const { rows } = await db.query(
      `INSERT INTO notification_settings (user_id, enabled, reminder_minutes)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         reminder_minutes = EXCLUDED.reminder_minutes,
         updated_at = NOW()
       RETURNING user_id, enabled, reminder_minutes, updated_at`,
      [userId, enabled, reminderMinutes]
    );
    return rows[0];
  }

  static async log({ userId, scheduleId, occurrenceDate, status, message }) {
    const { rows } = await db.query(
      `INSERT INTO notification_logs (user_id, schedule_id, occurrence_date, status, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, schedule_id, occurrence_date, sent_at, status, message`,
      [userId, scheduleId || null, occurrenceDate, status || 'shown', message || null]
    );
    return rows[0];
  }

  static async listLogs(userId, limit = 30) {
    const { rows } = await db.query(
      `SELECT * FROM notification_logs WHERE user_id = $1
       ORDER BY sent_at DESC LIMIT $2`, [userId, limit]
    );
    return rows;
  }

  static async upsertPushSubscription({ userId, endpoint, p256dh, auth, timezone }) {
    const { rows } = await db.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, timezone)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
         timezone = EXCLUDED.timezone, updated_at = NOW()
       RETURNING id, user_id, timezone`,
      [userId, endpoint, p256dh, auth, timezone]
    );
    return rows[0];
  }

  static async deletePushSubscription(userId, endpoint) {
    const { rowCount } = await db.query(
      'DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2',
      [userId, endpoint]
    );
    return rowCount > 0;
  }

  static async listPushRecipients() {
    const { rows } = await db.query(
      `SELECT ps.id AS subscription_id, ps.user_id, ps.endpoint, ps.p256dh, ps.auth,
              ps.timezone, ns.reminder_minutes
       FROM push_subscriptions ps
       JOIN notification_settings ns ON ns.user_id = ps.user_id
       WHERE ns.enabled = TRUE`
    );
    return rows;
  }

  static async reservePushDelivery(subscriptionId, scheduleId, occurrenceDate) {
    const { rows } = await db.query(
      `INSERT INTO push_notification_deliveries (subscription_id, schedule_id, occurrence_date)
       VALUES ($1, $2, $3)
       ON CONFLICT (subscription_id, schedule_id, occurrence_date) DO UPDATE SET
         status = 'sending', updated_at = NOW()
       WHERE (
         push_notification_deliveries.status = 'sending'
         AND push_notification_deliveries.updated_at < NOW() - INTERVAL '5 minutes'
       ) OR (
         push_notification_deliveries.status = 'failed'
         AND push_notification_deliveries.updated_at < NOW() - INTERVAL '5 minutes'
       )
       RETURNING id`,
      [subscriptionId, scheduleId, occurrenceDate]
    );
    return rows[0] || null;
  }

  static async updatePushDelivery(id, status) {
    await db.query(
      'UPDATE push_notification_deliveries SET status = $2, updated_at = NOW() WHERE id = $1',
      [id, status]
    );
  }
}

module.exports = Notification;
