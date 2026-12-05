const express = require('express');
const BackupController = require('../controllers/BackupController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
router.use(auth);
router.get('/export', BackupController.exportData);
router.post('/import', BackupController.importData);

module.exports = router;
