// userRoutes.js — Officer profile + dashboard stats routes
const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticateToken } = require('../middleware/auth');

// Officer profile
router.get('/officer/profile', authenticateToken, userController.getOfficerProfile);
router.put('/officer/profile', authenticateToken, userController.updateOfficerProfile);

// Officer dashboard stats
router.get('/officer/dashboard-stats', authenticateToken, userController.getOfficerDashboardStats);

module.exports = router;
