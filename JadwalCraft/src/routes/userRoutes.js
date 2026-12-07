const express = require('express');
const UserController = require('../controllers/UserController');
const auth = require('../middlewares/authMiddleware');
const requireRole = require('../middlewares/roleMiddleware');

const router = express.Router();
router.use(auth);
router.patch('/me/username', UserController.changeUsername);
router.patch('/me/password', UserController.changePassword);
router.delete('/me', UserController.deleteAccount);
router.delete('/me/data', UserController.resetData);
router.get('/admin/users', requireRole('admin'), UserController.adminList);
router.patch('/admin/users/:id/role', requireRole('admin'), UserController.adminChangeRole);
router.patch('/admin/users/:id/password', requireRole('admin'), UserController.adminChangePassword);
router.delete('/admin/users/:id', requireRole('admin'), UserController.adminDelete);

module.exports = router;
