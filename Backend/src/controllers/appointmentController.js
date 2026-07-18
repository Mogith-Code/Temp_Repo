// appointmentController.js — Full implementation
const db = require('../config/database');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'smartgn_jwt_secret_key_987654321';

const getUserFromToken = (req) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return null;
    try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
};

// Generate appointment number e.g. APT-20260718-123
const generateAppointmentNumber = () => {
    const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const rand = Math.floor(100 + Math.random() * 900);
    return `APT-${date}-${rand}`;
};

// Convert "9:00 AM" → "09:00:00"
const parseTime = (timeStr) => {
    try {
        const [time, period] = timeStr.split(' ');
        let [hours, minutes] = time.split(':').map(Number);
        if (period === 'PM' && hours !== 12) hours += 12;
        if (period === 'AM' && hours === 12) hours = 0;
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
    } catch {
        return '09:00:00';
    }
};

// ============================================================
// RESIDENT ENDPOINTS
// ============================================================

// GET /api/appointments/booked-slots
// Returns dates that already have 5+ appointments (for calendar blocking)
exports.getBookedSlots = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT date, COUNT(*) AS count
            FROM appointment_pending
            GROUP BY date
            HAVING count >= 5
        `);
        const [approvedRows] = await db.query(`
            SELECT date, COUNT(*) AS count
            FROM appointment_approved
            GROUP BY date
            HAVING count >= 5
        `);
        const bookedDates = [...rows, ...approvedRows].map(r => r.date);
        return res.json({ bookedDates });
    } catch (error) {
        console.error('Error fetching booked slots:', error);
        return res.status(500).json({ error: 'Server error fetching booked slots.' });
    }
};

// POST /api/appointments/book
// Resident books a new appointment
exports.bookAppointment = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const { purpose, date, time, notes } = req.body;

    if (!purpose || !date || !time) {
        return res.status(400).json({ error: 'purpose, date and time are required.' });
    }

    try {
        const residentNic = user.id;

        // Find GN officer for this resident's division
        const [householdRows] = await db.query(`
            SELECT h.division_id
            FROM resident r
            JOIN household h ON r.household_number = h.household_number
            WHERE r.r_nic = ?
        `, [residentNic]);

        if (householdRows.length === 0) {
            return res.status(404).json({ error: 'Resident household not found.' });
        }

        const divisionId = householdRows[0].division_id;

        const [officerRows] = await db.query(
            'SELECT gn_id FROM grama_niladhari WHERE division_id = ? AND status = "Active" LIMIT 1',
            [divisionId]
        );

        if (officerRows.length === 0) {
            return res.status(404).json({ error: 'No active GN Officer found for your division.' });
        }

        const gnId = officerRows[0].gn_id;
        const appointmentNumber = generateAppointmentNumber();
        const timeFormatted = parseTime(time);

        await db.query(`
            INSERT INTO appointment_pending
            (appointment_number, date, time, purpose, notes, resident_nic, gn_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [appointmentNumber, date, timeFormatted, purpose, notes || null, residentNic, gnId]);

        return res.status(201).json({
            message: 'Appointment request submitted successfully. Awaiting officer confirmation.',
            appointmentNumber
        });
    } catch (error) {
        console.error('Error booking appointment:', error);
        return res.status(500).json({ error: 'Server error booking appointment.' });
    }
};

// GET /api/appointments/resident
// Resident views all their appointments across all statuses
exports.getResidentAppointments = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const nic = user.id;

    try {
        const [pending] = await db.query(`
            SELECT appointment_id, appointment_number, date, time, purpose, notes,
                   'Pending' AS status, NULL AS rejection_reason, requested_at AS created_at
            FROM appointment_pending WHERE resident_nic = ?
        `, [nic]);

        const [approved] = await db.query(`
            SELECT appointment_id, appointment_number, date, time, purpose, notes,
                   'Approved' AS status, NULL AS rejection_reason, approved_at AS created_at
            FROM appointment_approved WHERE resident_nic = ?
        `, [nic]);

        const [rejected] = await db.query(`
            SELECT appointment_id, appointment_number, date, time, purpose, notes,
                   'Rejected' AS status, rejection_reason, rejected_at AS created_at
            FROM appointment_rejected WHERE resident_nic = ?
        `, [nic]);

        const [completed] = await db.query(`
            SELECT appointment_id, appointment_number, date, time, purpose, notes,
                   'Completed' AS status, NULL AS rejection_reason, completed_at AS created_at
            FROM appointment_completed WHERE resident_nic = ?
        `, [nic]);

        const all = [...pending, ...approved, ...rejected, ...completed].sort(
            (a, b) => new Date(b.created_at) - new Date(a.created_at)
        );

        return res.json(all);
    } catch (error) {
        console.error('Error fetching resident appointments:', error);
        return res.status(500).json({ error: 'Server error fetching appointments.' });
    }
};

// ============================================================
// OFFICER ENDPOINTS
// ============================================================

// GET /api/appointments/officer/pending
exports.getOfficerPendingAppointments = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        }

        const params = gnId ? [gnId] : [];
        const filter = gnId ? 'AND ap.gn_id = ?' : '';

        const [rows] = await db.query(`
            SELECT ap.appointment_id, ap.appointment_number, ap.date, ap.time, ap.purpose, ap.notes,
                   ap.requested_at, 'Pending' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.mobile_no AS contact
            FROM appointment_pending ap
            JOIN resident r ON ap.resident_nic = r.r_nic
            WHERE 1=1 ${filter}
            ORDER BY ap.date ASC, ap.time ASC
        `, params);

        return res.json(rows);
    } catch (error) {
        console.error('Error fetching pending appointments:', error);
        return res.status(500).json({ error: 'Server error.' });
    }
};

// GET /api/appointments/officer/approved
exports.getOfficerApprovedAppointments = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        }

        const params = gnId ? [gnId] : [];
        const filter = gnId ? 'AND aa.gn_id = ?' : '';

        const [rows] = await db.query(`
            SELECT aa.appointment_id, aa.appointment_number, aa.date, aa.time, aa.purpose, aa.notes,
                   aa.approved_at, 'Approved' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.mobile_no AS contact
            FROM appointment_approved aa
            JOIN resident r ON aa.resident_nic = r.r_nic
            WHERE 1=1 ${filter}
            ORDER BY aa.date ASC, aa.time ASC
        `, params);

        return res.json(rows);
    } catch (error) {
        console.error('Error fetching approved appointments:', error);
        return res.status(500).json({ error: 'Server error.' });
    }
};

// GET /api/appointments/officer/tomorrow
exports.getAppointmentsForTomorrow = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        }

        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = tomorrow.toISOString().split('T')[0];

        const params = gnId ? [tomorrowStr, gnId] : [tomorrowStr];
        const filter = gnId ? 'AND aa.gn_id = ?' : '';

        const [rows] = await db.query(`
            SELECT aa.appointment_id, aa.appointment_number, aa.date, aa.time, aa.purpose, aa.notes,
                   'Approved' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.mobile_no AS contact
            FROM appointment_approved aa
            JOIN resident r ON aa.resident_nic = r.r_nic
            WHERE aa.date = ? ${filter}
            ORDER BY aa.time ASC
        `, params);

        // Also include pending for tomorrow
        const pendingParams = gnId ? [tomorrowStr, gnId] : [tomorrowStr];
        const [pendingRows] = await db.query(`
            SELECT ap.appointment_id, ap.appointment_number, ap.date, ap.time, ap.purpose, ap.notes,
                   'Pending' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.mobile_no AS contact
            FROM appointment_pending ap
            JOIN resident r ON ap.resident_nic = r.r_nic
            WHERE ap.date = ? ${filter.replace('aa.gn_id', 'ap.gn_id')}
            ORDER BY ap.time ASC
        `, pendingParams);

        return res.json([...rows, ...pendingRows]);
    } catch (error) {
        console.error('Error fetching tomorrow appointments:', error);
        return res.status(500).json({ error: 'Server error.' });
    }
};

// PUT /api/appointments/officer/:id/approve
exports.approveAppointment = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        } else {
            gnId = user.id;
        }

        const [pending] = await db.query('SELECT * FROM appointment_pending WHERE appointment_id = ?', [id]);
        if (pending.length === 0) {
            return res.status(404).json({ error: 'Appointment not found in pending queue.' });
        }

        const ap = pending[0];
        const now = new Date();

        await db.query(`
            INSERT INTO appointment_approved
            (appointment_id, appointment_number, date, time, purpose, notes,
             resident_nic, gn_id, approved_by, approved_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [ap.appointment_id, ap.appointment_number, ap.date, ap.time, ap.purpose, ap.notes,
            ap.resident_nic, ap.gn_id, gnId, now]);

        await db.query('DELETE FROM appointment_pending WHERE appointment_id = ?', [id]);

        return res.json({ message: 'Appointment approved successfully.' });
    } catch (error) {
        console.error('Error approving appointment:', error);
        return res.status(500).json({ error: 'Server error approving appointment.' });
    }
};

// PUT /api/appointments/officer/:id/reject
exports.rejectAppointment = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { rejectionReason } = req.body;

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        } else {
            gnId = user.id;
        }

        const [pending] = await db.query('SELECT * FROM appointment_pending WHERE appointment_id = ?', [id]);
        if (pending.length === 0) {
            return res.status(404).json({ error: 'Appointment not found in pending queue.' });
        }

        const ap = pending[0];
        const now = new Date();

        await db.query(`
            INSERT INTO appointment_rejected
            (appointment_id, appointment_number, date, time, purpose, notes,
             resident_nic, gn_id, rejected_by, rejection_reason, rejected_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [ap.appointment_id, ap.appointment_number, ap.date, ap.time, ap.purpose, ap.notes,
            ap.resident_nic, ap.gn_id, gnId,
            rejectionReason || 'Appointment could not be accommodated.', now]);

        await db.query('DELETE FROM appointment_pending WHERE appointment_id = ?', [id]);

        return res.json({ message: 'Appointment rejected.' });
    } catch (error) {
        console.error('Error rejecting appointment:', error);
        return res.status(500).json({ error: 'Server error rejecting appointment.' });
    }
};

// PUT /api/appointments/officer/:id/complete
exports.completeAppointment = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { feedback } = req.body;

    try {
        const [approved] = await db.query('SELECT * FROM appointment_approved WHERE appointment_id = ?', [id]);
        if (approved.length === 0) {
            return res.status(404).json({ error: 'Approved appointment not found.' });
        }

        const aa = approved[0];
        const now = new Date();

        await db.query(`
            INSERT INTO appointment_completed
            (appointment_id, appointment_number, date, time, purpose, notes,
             resident_nic, gn_id, completed_at, feedback)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [aa.appointment_id, aa.appointment_number, aa.date, aa.time, aa.purpose, aa.notes,
            aa.resident_nic, aa.gn_id, now, feedback || null]);

        await db.query('DELETE FROM appointment_approved WHERE appointment_id = ?', [id]);

        return res.json({ message: 'Appointment marked as completed.' });
    } catch (error) {
        console.error('Error completing appointment:', error);
        return res.status(500).json({ error: 'Server error completing appointment.' });
    }
};
