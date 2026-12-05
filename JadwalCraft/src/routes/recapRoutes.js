const express = require('express');
const RecapController = require('../controllers/RecapController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
router.use(auth);
router.get('/', RecapController.get);
router.get('/export', RecapController.export);

module.exports = router;
