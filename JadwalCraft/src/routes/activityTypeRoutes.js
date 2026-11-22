const express = require('express');
const ActivityTypeController = require('../controllers/ActivityTypeController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
router.use(auth);
router.get('/', ActivityTypeController.list);
router.post('/', ActivityTypeController.create);
router.put('/:id', ActivityTypeController.update);
router.delete('/:id', ActivityTypeController.delete);

module.exports = router;
