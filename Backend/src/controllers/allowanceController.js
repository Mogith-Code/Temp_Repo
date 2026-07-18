// allowanceController.js — Full implementation
const db = require('../config/database');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'smartgn_jwt_secret_key_987654321';

// Helper: decode token to get user info without middleware
const getUserFromToken = (req) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return null;
    try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
};

// Helper: generate a unique allowance number
const generateAllowanceNumber = () => {
    const prefix = 'ALW';
    const now = Date.now().toString().slice(-8);
    const rand = Math.floor(100 + Math.random() * 900);
    return `${prefix}-${now}-${rand}`;
};

// ============================================================
// RESIDENT ENDPOINTS
// ============================================================

// POST /api/allowances/apply
// Resident submits a new allowance application
exports.applyAllowance = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const { allowanceType, incomeDetails, bankDetails } = req.body;

    if (!allowanceType || !incomeDetails) {
        return res.status(400).json({ error: 'allowanceType and incomeDetails are required.' });
    }

    const validTypes = ['Aswesuma', 'Samurdhi', 'Disability', 'Elderly', 'Widow', 'Other'];
    if (!validTypes.includes(allowanceType)) {
        return res.status(400).json({ error: 'Invalid allowance type.' });
    }

    try {
        const residentNic = user.id;

        // Get the resident's household and division to find the GN officer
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

        // Find the GN officer for this division
        const [officerRows] = await db.query(
            'SELECT gn_id FROM grama_niladhari WHERE division_id = ? AND status = "Active" LIMIT 1',
            [divisionId]
        );
        const gnId = officerRows.length > 0 ? officerRows[0].gn_id : null;

        // Check for existing pending application of the same type
        const [existing] = await db.query(
            'SELECT allowance_id FROM allowance_pending WHERE resident_nic = ? AND allowance_type = ?',
            [residentNic, allowanceType]
        );
        if (existing.length > 0) {
            return res.status(400).json({ error: `You already have a pending ${allowanceType} application.` });
        }

        const allowanceNumber = generateAllowanceNumber();
        const today = new Date().toISOString().split('T')[0];

        await db.query(`
            INSERT INTO allowance_pending 
            (allowance_number, allowance_type, application_date, income_details, resident_nic, gn_id)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [allowanceNumber, allowanceType, today, incomeDetails, residentNic, gnId]);

        return res.status(201).json({
            message: `${allowanceType} allowance application submitted successfully.`,
            allowanceNumber
        });
    } catch (error) {
        console.error('Error applying for allowance:', error);
        return res.status(500).json({ error: 'Server error submitting allowance application.' });
    }
};

// GET /api/allowances/resident
// Resident views all their allowance applications (all statuses)
exports.getResidentAllowances = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const nic = user.id;

    try {
        const [pending] = await db.query(
            `SELECT allowance_id, allowance_number, allowance_type, application_date, income_details,
                    'PENDING' AS status, NULL AS gn_remarks, NULL AS approved_at, NULL AS rejected_at,
                    NULL AS rejection_reason, payment_status, cleared_amount, cleared_time, txn_reference
             FROM allowance_pending WHERE resident_nic = ?`, [nic]);

        const [approved] = await db.query(
            `SELECT allowance_id, allowance_number, allowance_type, application_date, income_details,
                    'APPROVED' AS status, gn_remarks, approved_at, NULL AS rejected_at,
                    NULL AS rejection_reason, payment_status, cleared_amount, cleared_time, txn_reference
             FROM allowance_approved WHERE resident_nic = ?`, [nic]);

        const [rejected] = await db.query(
            `SELECT allowance_id, allowance_number, allowance_type, application_date, income_details,
                    'REJECTED' AS status, gn_remarks, NULL AS approved_at, rejected_at,
                    rejection_reason, 'UNPAID' AS payment_status, 0 AS cleared_amount,
                    NULL AS cleared_time, NULL AS txn_reference
             FROM allowance_rejected WHERE resident_nic = ?`, [nic]);

        const all = [...pending, ...approved, ...rejected].sort(
            (a, b) => new Date(b.application_date) - new Date(a.application_date)
        );

        return res.json(all);
    } catch (error) {
        console.error('Error fetching resident allowances:', error);
        return res.status(500).json({ error: 'Server error fetching allowances.' });
    }
};

// ============================================================
// OFFICER ENDPOINTS
// ============================================================

// GET /api/allowances/officer
// Officer views all allowances across all statuses for their division
exports.getOfficerAllowances = async (req, res) => {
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

        const gnFilter = gnId ? 'AND ap.gn_id = ?' : '';
        const params = gnId ? [gnId] : [];

        const [pending] = await db.query(`
            SELECT ap.allowance_id, ap.allowance_number, ap.allowance_type, ap.application_date,
                   ap.income_details, 'PENDING' AS status, NULL AS gn_remarks, ap.requested_at,
                   NULL AS payment_status, 0 AS cleared_amount,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name, r.r_nic AS resident_nic,
                   r.mobile_no
            FROM allowance_pending ap
            JOIN resident r ON ap.resident_nic = r.r_nic
            WHERE 1=1 ${gnFilter}
            ORDER BY ap.requested_at DESC
        `, params);

        const [approved] = await db.query(`
            SELECT aa.allowance_id, aa.allowance_number, aa.allowance_type, aa.application_date,
                   aa.income_details, 'APPROVED' AS status, aa.gn_remarks, aa.approved_at AS requested_at,
                   aa.payment_status, aa.cleared_amount, aa.cleared_time, aa.txn_reference, aa.bank_details,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name, r.r_nic AS resident_nic,
                   r.mobile_no
            FROM allowance_approved aa
            JOIN resident r ON aa.resident_nic = r.r_nic
            WHERE 1=1 ${gnFilter.replace('ap.gn_id', 'aa.gn_id')}
            ORDER BY aa.approved_at DESC
        `, params);

        const [rejected] = await db.query(`
            SELECT ar.allowance_id, ar.allowance_number, ar.allowance_type, ar.application_date,
                   ar.income_details, 'REJECTED' AS status, ar.gn_remarks, ar.rejected_at AS requested_at,
                   'UNPAID' AS payment_status, 0 AS cleared_amount,
                   ar.rejection_reason,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name, r.r_nic AS resident_nic,
                   r.mobile_no
            FROM allowance_rejected ar
            JOIN resident r ON ar.resident_nic = r.r_nic
            WHERE 1=1 ${gnFilter.replace('ap.gn_id', 'ar.gn_id')}
            ORDER BY ar.rejected_at DESC
        `, params);

        const all = [...pending, ...approved, ...rejected];
        return res.json(all);
    } catch (error) {
        console.error('Error fetching officer allowances:', error);
        return res.status(500).json({ error: 'Server error fetching allowances.' });
    }
};

// PUT /api/allowances/:id/status
// Officer approves or rejects an allowance (moves between tables)
exports.updateAllowanceStatus = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { status, remarks, rejectionReason, bankDetails } = req.body;

    if (!status || !['APPROVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ error: 'Valid status (APPROVED or REJECTED) is required.' });
    }

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        } else {
            // Admin — get any officer id for approval tracking
            gnId = user.id;
        }

        // Fetch from pending
        const [pending] = await db.query('SELECT * FROM allowance_pending WHERE allowance_id = ?', [id]);
        if (pending.length === 0) {
            return res.status(404).json({ error: 'Allowance application not found in pending queue.' });
        }

        const ap = pending[0];
        const now = new Date();

        if (status === 'APPROVED') {
            await db.query(`
                INSERT INTO allowance_approved 
                (allowance_id, allowance_number, allowance_type, application_date, income_details,
                 resident_nic, gn_id, approved_by, gn_remarks, approved_at, bank_details)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [ap.allowance_id, ap.allowance_number, ap.allowance_type, ap.application_date,
                ap.income_details, ap.resident_nic, ap.gn_id, gnId,
                remarks || null, now, bankDetails ? JSON.stringify(bankDetails) : null]);
        } else {
            await db.query(`
                INSERT INTO allowance_rejected
                (allowance_id, allowance_number, allowance_type, application_date, income_details,
                 resident_nic, gn_id, rejected_by, gn_remarks, rejected_at, rejection_reason)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [ap.allowance_id, ap.allowance_number, ap.allowance_type, ap.application_date,
                ap.income_details, ap.resident_nic, ap.gn_id, gnId,
                remarks || null, now, rejectionReason || 'Application does not meet eligibility criteria.']);
        }

        await db.query('DELETE FROM allowance_pending WHERE allowance_id = ?', [id]);

        return res.json({ message: `Allowance application ${status.toLowerCase()} successfully.` });
    } catch (error) {
        console.error('Error updating allowance status:', error);
        return res.status(500).json({ error: 'Server error updating allowance status.' });
    }
};

// POST /api/allowances/:id/disburse
// Officer records a disbursement/payment for an approved allowance
exports.disburseAllowance = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { disburseAmount } = req.body;

    if (!disburseAmount || isNaN(parseFloat(disburseAmount))) {
        return res.status(400).json({ error: 'A valid disburseAmount is required.' });
    }

    try {
        const txnRef = `TXN-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const now = new Date();

        const [result] = await db.query(`
            UPDATE allowance_approved
            SET payment_status = 'PAID',
                cleared_amount = ?,
                cleared_time = ?,
                txn_reference = ?
            WHERE allowance_id = ?
        `, [parseFloat(disburseAmount), now, txnRef, id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Approved allowance not found.' });
        }

        return res.json({
            message: 'Allowance disbursement recorded successfully.',
            txnReference: txnRef,
            amount: disburseAmount
        });
    } catch (error) {
        console.error('Error recording disbursement:', error);
        return res.status(500).json({ error: 'Server error recording disbursement.' });
    }
};
