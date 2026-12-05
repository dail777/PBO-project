function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Kamu tidak memiliki izin untuk mengakses fitur ini.' });
    }
    next();
  };
}

module.exports = requireRole;
