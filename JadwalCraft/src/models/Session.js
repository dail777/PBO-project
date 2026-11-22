const db = require('../config/database');

class Session {
  static async create({ userId, tokenId, expiresAt }) {
    await db.query(
      'INSERT INTO user_sessions (user_id, token_id, expires_at) VALUES ($1, $2, $3)',
      [userId, tokenId, expiresAt]
    );
  }

  static async isActive(tokenId) {
    const { rows } = await db.query(
      `SELECT id FROM user_sessions
       WHERE token_id = $1 AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1`, [tokenId]
    );
    return rows.length > 0;
  }

  static async revoke(tokenId) {
    await db.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE token_id = $1 AND revoked_at IS NULL', [tokenId]
    );
  }

  static async revokeAllForUser(userId) {
    await db.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]
    );
  }
}

module.exports = Session;
