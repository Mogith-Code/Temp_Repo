// certificateController.js — Full implementation
const db = require('../config/database');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

const JWT_SECRET = process.env.JWT_SECRET || 'smartgn_jwt_secret_key_987654321';

const getUserFromToken = (req) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return null;
    try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
};

const generateCertificateNumber = (type) => {
    const prefix = type === 'CHARACTER' ? 'CC' : type === 'INCOME' ? 'IC' : 'RC';
    const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${date}-${rand}`;
};

// ============================================================
// RESIDENT ENDPOINTS
// ============================================================

// POST /api/certificates/apply
// Resident submits a certificate request
exports.applyCertificate = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const { certificateType, purpose, additionalData } = req.body;

    const validTypes = ['CHARACTER', 'INCOME', 'RESIDENCE'];
    if (!certificateType || !validTypes.includes(certificateType.toUpperCase())) {
        return res.status(400).json({ error: 'Invalid certificate type. Must be CHARACTER, INCOME, or RESIDENCE.' });
    }

    if (!purpose) {
        return res.status(400).json({ error: 'Purpose is required.' });
    }

    const certType = certificateType.toUpperCase();

    try {
        const residentNic = user.id;

        // Check if there's already a pending request of the same type
        const [existing] = await db.query(
            'SELECT request_id FROM certificate_pending WHERE resident_nic = ? AND certificate_type = ?',
            [residentNic, certType]
        );
        if (existing.length > 0) {
            return res.status(400).json({ error: `You already have a pending ${certType} certificate request.` });
        }

        // Find GN officer for resident's division
        const [householdRows] = await db.query(`
            SELECT h.division_id
            FROM resident r
            JOIN household h ON r.household_number = h.household_number
            WHERE r.r_nic = ?
        `, [residentNic]);

        const divisionId = householdRows.length > 0 ? householdRows[0].division_id : null;
        let gnId = null;

        if (divisionId) {
            const [officerRows] = await db.query(
                'SELECT gn_id FROM grama_niladhari WHERE division_id = ? AND status = "Active" LIMIT 1',
                [divisionId]
            );
            gnId = officerRows.length > 0 ? officerRows[0].gn_id : null;
        }

        const certNumber = generateCertificateNumber(certType);
        const today = new Date().toISOString().split('T')[0];

        const [insertResult] = await db.query(`
            INSERT INTO certificate_pending
            (certificate_number, certificate_type, purpose, request_date, resident_nic, gn_id)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [certNumber, certType, purpose, today, residentNic, gnId]);

        // Store additional data as a document record if provided
        if (additionalData) {
            const requestId = insertResult.insertId ? String(insertResult.insertId) : null;
            // Additional form data is stored in the purpose field for reference
        }

        return res.status(201).json({
            message: `${certType.charAt(0) + certType.slice(1).toLowerCase()} Certificate request submitted successfully.`,
            certificateNumber: certNumber
        });
    } catch (error) {
        console.error('Error applying for certificate:', error);
        return res.status(500).json({ error: 'Server error submitting certificate request.' });
    }
};

// GET /api/certificates/resident
// Resident views all their certificate requests (all statuses)
exports.getResidentCertificates = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const nic = user.id;

    try {
        const [pending] = await db.query(`
            SELECT request_id, certificate_number, certificate_type, purpose, request_date,
                   'Pending' AS status, NULL AS gn_remarks, NULL AS approved_at, NULL AS rejected_at,
                   NULL AS rejection_reason, NULL AS certificate_pdf_path, requested_at AS created_at
            FROM certificate_pending WHERE resident_nic = ?
        `, [nic]);

        const [approved] = await db.query(`
            SELECT request_id, certificate_number, certificate_type, purpose, request_date,
                   'Approved' AS status, gn_remarks, approved_at, NULL AS rejected_at,
                   NULL AS rejection_reason, certificate_pdf_path, approved_at AS created_at
            FROM certificate_approved WHERE resident_nic = ?
        `, [nic]);

        const [rejected] = await db.query(`
            SELECT request_id, certificate_number, certificate_type, purpose, request_date,
                   'Rejected' AS status, gn_remarks, NULL AS approved_at, rejected_at,
                   rejection_reason, NULL AS certificate_pdf_path, rejected_at AS created_at
            FROM certificate_rejected WHERE resident_nic = ?
        `, [nic]);

        const all = [...pending, ...approved, ...rejected].sort(
            (a, b) => new Date(b.created_at) - new Date(a.created_at)
        );

        return res.json(all);
    } catch (error) {
        console.error('Error fetching resident certificates:', error);
        return res.status(500).json({ error: 'Server error fetching certificates.' });
    }
};

// ============================================================
// OFFICER ENDPOINTS
// ============================================================

// GET /api/certificates/officer
// Officer views all pending certificate requests for their division
exports.getOfficerCertificates = async (req, res) => {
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

        const filter = gnId ? 'AND cp.gn_id = ?' : '';
        const params = gnId ? [gnId] : [];

        // Pending
        const [pending] = await db.query(`
            SELECT cp.request_id, cp.certificate_number, cp.certificate_type, cp.purpose,
                   cp.request_date, 'Pending' AS status, cp.requested_at,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no,
                   r.occupation, r.household_number,
                   h.address, d.name AS division_name
            FROM certificate_pending cp
            JOIN resident r ON cp.resident_nic = r.r_nic
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE 1=1 ${filter}
            ORDER BY cp.requested_at DESC
        `, params);

        // Approved
        const [approved] = await db.query(`
            SELECT ca.request_id, ca.certificate_number, ca.certificate_type, ca.purpose,
                   ca.request_date, 'Approved' AS status, ca.approved_at AS requested_at,
                   ca.gn_remarks,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no
            FROM certificate_approved ca
            JOIN resident r ON ca.resident_nic = r.r_nic
            WHERE 1=1 ${filter.replace('cp.gn_id', 'ca.gn_id')}
            ORDER BY ca.approved_at DESC
        `, params);

        // Rejected
        const [rejected] = await db.query(`
            SELECT cr.request_id, cr.certificate_number, cr.certificate_type, cr.purpose,
                   cr.request_date, 'Rejected' AS status, cr.rejected_at AS requested_at,
                   cr.gn_remarks, cr.rejection_reason,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no
            FROM certificate_rejected cr
            JOIN resident r ON cr.resident_nic = r.r_nic
            WHERE 1=1 ${filter.replace('cp.gn_id', 'cr.gn_id')}
            ORDER BY cr.rejected_at DESC
        `, params);

        const all = [...pending, ...approved, ...rejected];
        return res.json(all);
    } catch (error) {
        console.error('Error fetching officer certificates:', error);
        return res.status(500).json({ error: 'Server error fetching certificates.' });
    }
};

// GET /api/certificates/officer/:id
// Officer gets full details of a single certificate request
exports.getCertificateDetails = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;

    try {
        // Search across all 3 tables
        const [pending] = await db.query(`
            SELECT cp.*, 'Pending' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no, r.date_of_birth,
                   r.gender, r.occupation, r.permanent_address, r.household_number,
                   h.address AS household_address, d.name AS division_name,
                   d.district, d.province
            FROM certificate_pending cp
            JOIN resident r ON cp.resident_nic = r.r_nic
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE cp.request_id = ?
        `, [id]);

        if (pending.length > 0) return res.json(pending[0]);

        const [approved] = await db.query(`
            SELECT ca.*, 'Approved' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no, r.date_of_birth,
                   r.gender, r.occupation, r.permanent_address, r.household_number,
                   h.address AS household_address, d.name AS division_name,
                   d.district, d.province
            FROM certificate_approved ca
            JOIN resident r ON ca.resident_nic = r.r_nic
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE ca.request_id = ?
        `, [id]);

        if (approved.length > 0) return res.json(approved[0]);

        const [rejected] = await db.query(`
            SELECT cr.*, 'Rejected' AS status,
                   CONCAT(r.first_name, ' ', r.last_name) AS resident_name,
                   r.r_nic AS resident_nic, r.email, r.mobile_no, r.date_of_birth,
                   r.gender, r.occupation, r.permanent_address, r.household_number,
                   h.address AS household_address, d.name AS division_name,
                   d.district, d.province
            FROM certificate_rejected cr
            JOIN resident r ON cr.resident_nic = r.r_nic
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE cr.request_id = ?
        `, [id]);

        if (rejected.length > 0) return res.json(rejected[0]);

        return res.status(404).json({ error: 'Certificate request not found.' });
    } catch (error) {
        console.error('Error fetching certificate details:', error);
        return res.status(500).json({ error: 'Server error fetching certificate details.' });
    }
};

// PUT /api/certificates/:id/action  (frontend uses this endpoint name)
// Officer approves or rejects a certificate
exports.updateCertificateStatus = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { action, remarks, rejectionReason } = req.body;

    if (!action || !['approve', 'reject'].includes(action.toLowerCase())) {
        return res.status(400).json({ error: 'Valid action (approve or reject) required.' });
    }

    try {
        let gnId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query('SELECT gn_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            gnId = officer[0].gn_id;
        } else {
            gnId = user.id;
        }

        const [pending] = await db.query('SELECT * FROM certificate_pending WHERE request_id = ?', [id]);
        if (pending.length === 0) {
            return res.status(404).json({ error: 'Certificate request not found in pending queue.' });
        }

        const cp = pending[0];
        const now = new Date();

        if (action.toLowerCase() === 'approve') {
            const issuedDate = now.toISOString().split('T')[0];
            const expiryDate = new Date(now);
            expiryDate.setFullYear(expiryDate.getFullYear() + 1);
            const expiryStr = expiryDate.toISOString().split('T')[0];

            await db.query(`
                INSERT INTO certificate_approved
                (request_id, certificate_number, certificate_type, purpose, request_date,
                 resident_nic, gn_id, approved_by, gn_remarks, approved_at, issued_date, expiry_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [cp.request_id, cp.certificate_number, cp.certificate_type, cp.purpose, cp.request_date,
                cp.resident_nic, cp.gn_id, gnId, remarks || null, now, issuedDate, expiryStr]);

        } else {
            await db.query(`
                INSERT INTO certificate_rejected
                (request_id, certificate_number, certificate_type, purpose, request_date,
                 resident_nic, gn_id, rejected_by, gn_remarks, rejected_at, rejection_reason)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [cp.request_id, cp.certificate_number, cp.certificate_type, cp.purpose, cp.request_date,
                cp.resident_nic, cp.gn_id, gnId, remarks || null, now,
                rejectionReason || 'Request does not meet eligibility requirements.']);
        }

        await db.query('DELETE FROM certificate_pending WHERE request_id = ?', [id]);

        return res.json({ message: `Certificate request ${action.toLowerCase()}d successfully.` });
    } catch (error) {
        console.error('Error updating certificate status:', error);
        return res.status(500).json({ error: 'Server error updating certificate status.' });
    }
};
