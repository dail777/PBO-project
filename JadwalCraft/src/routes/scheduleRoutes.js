const express = require('express');
const ScheduleController = require('../controllers/ScheduleController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
router.use(auth);
router.post('/check-conflicts', ScheduleController.checkConflicts);
router.get('/search', ScheduleController.search);
router.get('/', ScheduleController.list);
router.post('/', ScheduleController.create);
router.get('/:id', ScheduleController.getOne);
router.put('/:id', ScheduleController.update);
router.delete('/:id', ScheduleController.delete);

module.exports = router;
