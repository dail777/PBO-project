const db = require('../config/database');

class ActivityType {
  static async listByUser(userId) {
    const { rows } = await db.query(
      `SELECT id, user_id, name, color, priority, created_at, updated_at
       FROM activity_types WHERE user_id = $1 ORDER BY priority ASC, name ASC`, [userId]
    );
    return rows;
  }

  static async findById(id, userId) {
    const { rows } = await db.query(
      'SELECT * FROM activity_types WHERE id = $1 AND user_id = $2', [id, userId]
    );
    return rows[0] || null;
  }

  static async create({ userId, name, color, priority }) {
    const { rows } = await db.query(
      `INSERT INTO activity_types (user_id, name, color, priority)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, name, color, priority, created_at`,
      [userId, name, color, priority]
    );
    return rows[0];
  }

  static async update({ id, userId, name, color, priority }) {
    const { rows } = await db.query(
      `UPDATE activity_types SET name = $3, color = $4, priority = $5, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, user_id, name, color, priority, created_at, updated_at`,
      [id, userId, name, color, priority]
    );
    return rows[0] || null;
  }

  static async delete(id, userId) {
    const { rowCount } = await db.query(
      'DELETE FROM activity_types WHERE id = $1 AND user_id = $2', [id, userId]
    );
    return rowCount > 0;
  }
}

module.exports = ActivityType;
