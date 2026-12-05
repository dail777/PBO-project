require('dotenv').config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET wajib diisi dan minimal 32 karakter. Salin .env.example menjadi .env lalu atur nilainya.');
  process.exit(1);
}

const app = require('./app');
const db = require('./config/database');
const PushNotificationService = require('./services/PushNotificationService');
const port = Number(process.env.PORT || 3000);

async function start() {
  try {
    await db.query('SELECT 1');
    const server = app.listen(port, () => {
      console.log(`ARAHIN API berjalan di http://localhost:${port}`);
    });
    const pushTimer = setInterval(() => {
      PushNotificationService.dispatchDueReminders()
        .catch((error) => console.error('Gagal memeriksa pengingat Web Push:', error.message));
    }, 30_000);

    const shutdown = async (signal) => {
      console.log(`${signal} diterima. Menutup server...`);
      clearInterval(pushTimer);
      server.close(async () => {
        await db.close();
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('Gagal menghubungkan ke PostgreSQL:', error.message);
    process.exit(1);
  }
}

start();
