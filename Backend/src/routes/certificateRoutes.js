// certificateRoutes.js — Full routes
const express = require('express');
const router = express.Router();
const certificateController = require('../controllers/certificateController');
const { authenticateToken } = require('../middleware/auth');

// Resident routes
router.post('/apply', authenticateToken, certificateController.applyCertificate);
router.get('/resident', authenticateToken, certificateController.getResidentCertificates);

// Officer / Admin routes
router.get('/officer', authenticateToken, certificateController.getOfficerCertificates);
router.get('/officer/:id', authenticateToken, certificateController.getCertificateDetails);
router.put('/:id/action', authenticateToken, certificateController.updateCertificateStatus);

module.exports = router;
