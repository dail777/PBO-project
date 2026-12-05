function notFound(req, res) {
  res.status(404).json({ success: false, message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.` });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.status || (error.code === '23505' ? 409 : 500);
  let message = error.message || 'Terjadi kesalahan pada server.';
  if (error.code === '23505') message = 'Data tersebut sudah digunakan.';
  if (error.code === '23503') message = 'Data masih digunakan oleh jadwal lain atau relasi tidak valid.';
  if (error.code === '23514' || error.code === '22P02') message = 'Format data tidak valid.';
  if (status >= 500) console.error(error);
  res.status(status).json({
    success: false,
    message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Terjadi kesalahan pada server.' : message,
    ...(error.details ? { details: error.details } : {}),
  });
}

module.exports = { notFound, errorHandler };
