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
}

module.exports = Notification;
