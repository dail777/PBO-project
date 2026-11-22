require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../src/config/database');

async function main() {
  try {
    const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    await db.query(sql);
    console.log('Tabel database ARAHIN berhasil dibuat.');
  } catch (error) {
    console.error('Gagal membuat tabel:', error.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

main();
