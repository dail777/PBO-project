const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

const app = express();

const allowedOrigins = (process.env.FRONTEND_ORIGIN
  || 'http://127.0.0.1:5500,http://localhost:5500,http://127.0.0.1:5510,http://localhost:5510')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
function isLocalDevelopmentOrigin(origin) {
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const { protocol, hostname } = new URL(origin);
    return ['http:', 'https:'].includes(protocol)
      && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
  } catch {
    return false;
  }
}

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (
      !origin
      || allowedOrigins.includes('*')
      || allowedOrigins.includes(origin)
      || isLocalDevelopmentOrigin(origin)
    ) return callback(null, true);
    return callback(new Error('Origin tidak diizinkan oleh konfigurasi CORS.'));
  },
  credentials: false,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'ARAHIN API aktif.', timestamp: new Date().toISOString() });
});
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/activity-types', require('./routes/activityTypeRoutes'));
app.use('/api/schedules', require('./routes/scheduleRoutes'));
app.use('/api/recap', require('./routes/recapRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/backup', require('./routes/backupRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
