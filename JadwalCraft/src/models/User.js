const db = require('../config/database');

class User {
  static async findByEmail(email) {
    const { rows } = await db.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [email]);
    return rows[0] || null;
  }

  static async findByUsername(username) {
    const { rows } = await db.query('SELECT * FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1', [username]);
    return rows[0] || null;
  }

  static async findById(id) {
    const { rows } = await db.query(
      'SELECT id, username, email, role, created_at FROM users WHERE id = $1', [id]
    );
    return rows[0] || null;
  }

  static async create({ username, email, passwordHash }) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO users (username, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, username, email, role, created_at`,
        [username, email, passwordHash]
      );
      const user = result.rows[0];
      await client.query(
        'INSERT INTO notification_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING',
        [user.id]
      );
      const defaults = [
        ['Kuliah', '#2563EB', 1],
        ['Kerja', '#16A34A', 2],
        ['Olahraga', '#F97316', 3],
        ['Organisasi', '#9333EA', 4],
        ['Lomba', '#DC2626', 5],
        ['Pribadi', '#0D9488', 6],
      ];
      for (const [name, color, priority] of defaults) {
        await client.query(
          `INSERT INTO activity_types (user_id, name, color, priority)
           VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, name) DO NOTHING`,
          [user.id, name, color, priority]
        );
      }
      await client.query('COMMIT');
      return user;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async updateUsername(id, username) {
    const { rows } = await db.query(
      `UPDATE users SET username = $2, updated_at = NOW()
       WHERE id = $1 RETURNING id, username, email, role, created_at`, [id, username]
    );
    return rows[0] || null;
  }

  static async updatePassword(id, passwordHash) {
    const { rows } = await db.query(
      `UPDATE users SET password_hash = $2, updated_at = NOW()
       WHERE id = $1 RETURNING id, username, email, role, created_at`, [id, passwordHash]
    );
    return rows[0] || null;
  }

  static async delete(id) {
    await db.query('DELETE FROM users WHERE id = $1', [id]);
  }

  static async listUsers({ limit = 50, offset = 0 }) {
    const { rows } = await db.query(
      `SELECT u.id, u.username, u.email, u.role, u.created_at,
              EXISTS (
                SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = u.id
              ) AS push_notifications_enabled
       FROM users u
       ORDER BY u.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]
    );
    return rows;
  }

  static async adminSummary() {
    const { rows } = await db.query(
      `SELECT COUNT(DISTINCT u.id) AS total_users,
              COUNT(DISTINCT ps.user_id) AS push_enabled_users
       FROM users u
       LEFT JOIN push_subscriptions ps ON ps.user_id = u.id`
    );
    return {
      totalUsers: Number(rows[0].total_users),
      pushEnabledUsers: Number(rows[0].push_enabled_users),
    };
  }

  static async deleteById(id) {
    const { rows } = await db.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, username, email', [id]
    );
    return rows[0] || null;
  }

  static async updateRole(id, role) {
    const { rows } = await db.query(
      `UPDATE users SET role = $2, updated_at = NOW()
       WHERE id = $1 RETURNING id, username, email, role, created_at`, [id, role]
    );
    return rows[0] || null;
  }
}

module.exports = User;
