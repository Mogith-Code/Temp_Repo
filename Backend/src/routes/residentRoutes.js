// residentRoutes.js — Full routes
const express = require('express');
const router = express.Router();
const residentController = require('../controllers/residentController');
const { authenticateToken } = require('../middleware/auth');

// Resident profile
router.get('/profile', authenticateToken, residentController.getProfile);
router.put('/profile', authenticateToken, residentController.updateProfile);

// Dashboard stats
router.get('/dashboard-stats', authenticateToken, residentController.getDashboardStats);

// Household & Family
router.get('/household', authenticateToken, residentController.getHouseholdAndFamily);
router.post('/family', authenticateToken, residentController.addFamilyMember);
router.put('/family/:id', authenticateToken, residentController.updateFamilyMember);
router.delete('/family/:id', authenticateToken, residentController.deleteFamilyMember);

// Announcements (for residents to view)
router.get('/announcements', authenticateToken, residentController.getAnnouncements);

// Officer: view division residents
router.get('/officer/list', authenticateToken, residentController.getResidentsForOfficer);
router.get('/:nic', authenticateToken, residentController.getResidentByNicForOfficer);

module.exports = router;
