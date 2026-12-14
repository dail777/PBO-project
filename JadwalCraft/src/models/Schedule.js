const db = require('../config/database');

class Schedule {
  static async listByUser({ userId, from, to, activityTypeId, q }) {
    const values = [userId, to, from];
    let sql = `
      SELECT s.*, at.name AS activity_type_name, at.color AS activity_type_color,
             at.priority AS priority
      FROM schedules s
      JOIN activity_types at ON at.id = s.activity_type_id AND at.user_id = s.user_id
      WHERE s.user_id = $1
        AND (
          (s.repeat_type = 'none' AND s.schedule_date BETWEEN $3::date AND $2::date)
          OR
          (s.repeat_type <> 'none' AND s.schedule_date <= $2::date AND s.repeat_until >= $3::date)
          OR EXISTS (
            SELECT 1 FROM schedule_occurrence_overrides so
            WHERE so.schedule_id = s.id
              AND so.actual_date BETWEEN $3::date AND $2::date
          )
        )`;
    if (activityTypeId) {
      values.push(activityTypeId);
      sql += ` AND s.activity_type_id = $${values.length}`;
    }
    if (q) {
      values.push(`%${q}%`);
      sql += ` AND (
        s.title ILIKE $${values.length}
        OR COALESCE(s.description, '') ILIKE $${values.length}
        OR at.name ILIKE $${values.length}
      )`;
    }
    sql += ' ORDER BY s.schedule_date ASC, s.start_time ASC';
    const { rows } = await db.query(sql, values);
    return rows;
  }

  static async listAllForUser(userId, client = db) {
    const { rows } = await client.query(
      `SELECT s.*, at.name AS activity_type_name, at.color AS activity_type_color,
              at.priority AS priority
       FROM schedules s
       JOIN activity_types at ON at.id = s.activity_type_id AND at.user_id = s.user_id
       WHERE s.user_id = $1`, [userId]
    );
    return rows;
  }

  static async listAllOverridesForUser(userId) {
    const { rows } = await db.query(
      `SELECT so.schedule_id, so.occurrence_date, so.actual_date, so.start_time, so.end_time
       FROM schedule_occurrence_overrides so
       JOIN schedules s ON s.id = so.schedule_id AND s.user_id = $1`,
      [userId]
    );
    return rows;
  }

  static async listOverridesForUser({ userId, from, to }, client = db) {
    const { rows } = await client.query(
      `SELECT so.schedule_id, so.occurrence_date, so.actual_date, so.start_time, so.end_time,
              s.title, s.activity_type_id, s.schedule_date, s.repeat_type, s.repeat_days,
              s.repeat_until, s.is_routine, s.description, s.color,
              at.name AS activity_type_name, at.color AS activity_type_color, at.priority
       FROM schedule_occurrence_overrides so
       JOIN schedules s ON s.id = so.schedule_id AND s.user_id = $1
       JOIN activity_types at ON at.id = s.activity_type_id AND at.user_id = s.user_id
       WHERE so.actual_date BETWEEN $2::date AND $3::date
          OR (s.user_id = $1 AND so.occurrence_date BETWEEN $2::date AND $3::date)`,
      [userId, from, to]
    );
    return rows;
  }

  static async findById(id, userId) {
    const { rows } = await db.query(
      `SELECT s.*, at.name AS activity_type_name, at.color AS activity_type_color,
              at.priority AS priority
       FROM schedules s
       JOIN activity_types at ON at.id = s.activity_type_id AND at.user_id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2`, [id, userId]
    );
    return rows[0] || null;
  }

  static async create(data, client = db) {
    const { rows } = await client.query(
      `INSERT INTO schedules
       (user_id, activity_type_id, title, description, color, schedule_date, start_time, end_time,
        is_routine, repeat_type, repeat_days, repeat_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [data.user_id, data.activity_type_id, data.title, data.description, data.color, data.schedule_date,
       data.start_time, data.end_time, data.is_routine, data.repeat_type, data.repeat_days, data.repeat_until]
    );
    return rows[0];
  }

  static async update(id, userId, data, client = db) {
    const { rows } = await client.query(
      `UPDATE schedules SET
        activity_type_id = $3, title = $4, description = $5,
        color = $6, schedule_date = $7, start_time = $8, end_time = $9,
        is_routine = $10, repeat_type = $11, repeat_days = $12,
        repeat_until = $13, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, userId, data.activity_type_id, data.title, data.description, data.color, data.schedule_date,
       data.start_time, data.end_time, data.is_routine, data.repeat_type, data.repeat_days, data.repeat_until]
    );
    return rows[0] || null;
  }

  static async upsertOccurrenceOverride(scheduleId, occurrenceDate, actualDate, startTime, endTime, client = db) {
    await client.query(
      `INSERT INTO schedule_occurrence_overrides
         (schedule_id, occurrence_date, actual_date, start_time, end_time)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (schedule_id, occurrence_date) DO UPDATE SET
         actual_date = EXCLUDED.actual_date, start_time = EXCLUDED.start_time,
         end_time = EXCLUDED.end_time, updated_at = NOW()`,
      [scheduleId, occurrenceDate, actualDate, startTime, endTime]
    );
  }

  static async deleteOccurrenceOverrides(scheduleId, client = db) {
    await client.query(
      'DELETE FROM schedule_occurrence_overrides WHERE schedule_id = $1',
      [scheduleId]
    );
  }

  static async delete(id, userId) {
    const { rowCount } = await db.query(
      'DELETE FROM schedules WHERE id = $1 AND user_id = $2', [id, userId]
    );
    return rowCount > 0;
  }
}

module.exports = Schedule;
