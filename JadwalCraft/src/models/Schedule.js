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
        )`;
    if (activityTypeId) {
      values.push(activityTypeId);
      sql += ` AND s.activity_type_id = $${values.length}`;
    }
    if (q) {
      values.push(`%${q}%`);
      sql += ` AND (s.title ILIKE $${values.length} OR COALESCE(s.description, '') ILIKE $${values.length})`;
    }
    sql += ' ORDER BY s.schedule_date ASC, s.start_time ASC';
    const { rows } = await db.query(sql, values);
    return rows;
  }

  static async listAllForUser(userId) {
    const { rows } = await db.query(
      `SELECT s.*, at.name AS activity_type_name, at.color AS activity_type_color,
              at.priority AS priority
       FROM schedules s
       JOIN activity_types at ON at.id = s.activity_type_id AND at.user_id = s.user_id
       WHERE s.user_id = $1`, [userId]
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

  static async create(data) {
    const { rows } = await db.query(
      `INSERT INTO schedules
       (user_id, activity_type_id, title, description, schedule_date, start_time, end_time,
        is_routine, repeat_type, repeat_days, repeat_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [data.user_id, data.activity_type_id, data.title, data.description, data.schedule_date,
       data.start_time, data.end_time, data.is_routine, data.repeat_type, data.repeat_days, data.repeat_until]
    );
    return rows[0];
  }

  static async update(id, userId, data) {
    const { rows } = await db.query(
      `UPDATE schedules SET
        activity_type_id = $3, title = $4, description = $5,
        schedule_date = $6, start_time = $7, end_time = $8,
        is_routine = $9, repeat_type = $10, repeat_days = $11,
        repeat_until = $12, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, userId, data.activity_type_id, data.title, data.description, data.schedule_date,
       data.start_time, data.end_time, data.is_routine, data.repeat_type, data.repeat_days, data.repeat_until]
    );
    return rows[0] || null;
  }

  static async delete(id, userId) {
    const { rowCount } = await db.query(
      'DELETE FROM schedules WHERE id = $1 AND user_id = $2', [id, userId]
    );
    return rowCount > 0;
  }
}

module.exports = Schedule;
