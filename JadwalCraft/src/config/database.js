const { Pool, types } = require('pg');

types.setTypeParser(types.builtins.DATE, (value) => value);

/** Singleton: satu pool koneksi PostgreSQL digunakan oleh seluruh model. */
class Database {
  static instance;

  constructor() {
    if (Database.instance) return Database.instance;

    const sslEnabled = String(process.env.DB_SSL).toLowerCase() === 'true';
    this.pool = new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: sslEnabled ? { rejectUnauthorized: false } : false,
      max: process.env.VERCEL ? 1 : 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    this.pool.on('error', (error) => {
      console.error('Unexpected PostgreSQL pool error:', error.message);
    });

    Database.instance = this;
  }

  query(text, params = []) {
    return this.pool.query(text, params);
  }

  connect() {
    return this.pool.connect();
  }

  async close() {
    await this.pool.end();
  }
}

module.exports = new Database();
