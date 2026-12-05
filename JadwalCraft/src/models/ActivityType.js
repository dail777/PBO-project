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
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [userId]);
      const { rows: countRows } = await client.query(
        'SELECT COUNT(*)::int AS count FROM activity_types WHERE user_id = $1',
        [userId]
      );
      if (countRows[0].count >= 20) {
        const error = new Error('Maksimal kategori yang dapat dibuat adalah 20.');
        error.code = 'ACTIVITY_TYPE_LIMIT';
        throw error;
      }
      const { rows } = await client.query(
        `INSERT INTO activity_types (user_id, name, color, priority)
         VALUES ($1, $2, $3, $4)
         RETURNING id, user_id, name, color, priority, created_at`,
        [userId, name, color, priority]
      );
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async update({ id, userId, name, color, priority }) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [userId]);
      await client.query('SET CONSTRAINTS uq_activity_types_user_priority DEFERRED');
      const { rows: currentRows } = await client.query(
        'SELECT id, priority FROM activity_types WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, userId]
      );
      const current = currentRows[0];
      if (!current) {
        await client.query('COMMIT');
        return null;
      }

      const { rows: conflictingRows } = await client.query(
        `SELECT id FROM activity_types
         WHERE user_id = $1 AND priority = $2 AND id <> $3 FOR UPDATE`,
        [userId, priority, id]
      );
      if (conflictingRows[0]) {
        await client.query(
          'UPDATE activity_types SET priority = $2, updated_at = NOW() WHERE id = $1',
          [conflictingRows[0].id, current.priority]
        );
      }

      const { rows } = await client.query(
        `UPDATE activity_types SET name = $3, color = $4, priority = $5, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, name, color, priority, created_at, updated_at`,
        [id, userId, name, color, priority]
      );
      await client.query('COMMIT');
      return rows[0] || null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async delete(id, userId) {
    const { rowCount } = await db.query(
      'DELETE FROM activity_types WHERE id = $1 AND user_id = $2', [id, userId]
    );
    return rowCount > 0;
  }
}

module.exports = ActivityType;
