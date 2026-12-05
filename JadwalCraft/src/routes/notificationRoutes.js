const express = require('express');
const NotificationController = require('../controllers/NotificationController');
const auth = require('../middlewares/authMiddleware');

const router = express.Router();
router.use(auth);
router.get('/push-config', NotificationController.pushConfig);
router.post('/push-subscriptions', NotificationController.savePushSubscription);
router.delete('/push-subscriptions', NotificationController.removePushSubscription);
router.get('/settings', NotificationController.getSettings);
router.put('/settings', NotificationController.updateSettings);
router.get('/upcoming', NotificationController.upcoming);
router.get('/logs', NotificationController.logs);
router.post('/logs', NotificationController.createLog);

module.exports = router;
