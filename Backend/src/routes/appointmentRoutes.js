// appointmentRoutes.js — Full routes
const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const { authenticateToken } = require('../middleware/auth');

// Public / resident routes
router.get('/booked-slots', appointmentController.getBookedSlots);
router.post('/book', authenticateToken, appointmentController.bookAppointment);
router.get('/resident', authenticateToken, appointmentController.getResidentAppointments);

// Officer / admin routes
router.get('/officer/pending', authenticateToken, appointmentController.getOfficerPendingAppointments);
router.get('/officer/approved', authenticateToken, appointmentController.getOfficerApprovedAppointments);
router.get('/officer/tomorrow', authenticateToken, appointmentController.getAppointmentsForTomorrow);
router.put('/officer/:id/approve', authenticateToken, appointmentController.approveAppointment);
router.put('/officer/:id/reject', authenticateToken, appointmentController.rejectAppointment);
router.put('/officer/:id/complete', authenticateToken, appointmentController.completeAppointment);

module.exports = router;
