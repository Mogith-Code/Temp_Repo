// allowanceRoutes.js — Full routes
const express = require('express');
const router = express.Router();
const allowanceController = require('../controllers/allowanceController');
const { authenticateToken } = require('../middleware/auth');

// Resident routes
router.post('/apply', authenticateToken, allowanceController.applyAllowance);
router.get('/resident', authenticateToken, allowanceController.getResidentAllowances);

// Officer / Admin routes
router.get('/officer', authenticateToken, allowanceController.getOfficerAllowances);
router.put('/:id/status', authenticateToken, allowanceController.updateAllowanceStatus);
router.post('/:id/disburse', authenticateToken, allowanceController.disburseAllowance);

module.exports = router;
