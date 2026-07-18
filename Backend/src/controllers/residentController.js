// residentController.js — Full implementation
const db = require('../config/database');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const JWT_SECRET = process.env.JWT_SECRET || 'smartgn_jwt_secret_key_987654321';

const getUserFromToken = (req) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return null;
    try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
};

// ============================================================
// RESIDENT PROFILE
// ============================================================

// GET /api/residents/profile
exports.getProfile = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    try {
        const [rows] = await db.query(`
            SELECT r.r_nic, r.first_name, r.last_name, r.full_name, r.date_of_birth,
                   r.gender, r.mobile_no, r.email, r.occupation,
                   r.permanent_address, r.current_address,
                   r.profile_photo_path, r.nic_front_path, r.nic_back_path,
                   r.profile_photo_filename, r.nic_front_filename, r.nic_back_filename,
                   r.status, r.email_verified, r.nic_verified, r.household_number,
                   r.created_at, r.is_2fa_enabled,
                   h.address AS household_address,
                   d.name AS division_name, d.district, d.province,
                   d.divisional_secretariat
            FROM resident r
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE r.r_nic = ?
        `, [user.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Resident profile not found.' });
        }

        return res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching resident profile:', error);
        return res.status(500).json({ error: 'Server error fetching profile.' });
    }
};

// PUT /api/residents/profile
exports.updateProfile = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied. Residents only.' });
    }

    const { firstName, lastName, mobile, occupation, permanentAddress, currentAddress } = req.body;

    try {
        const [result] = await db.query(`
            UPDATE resident
            SET first_name = ?, last_name = ?, mobile_no = ?, occupation = ?,
                permanent_address = ?, current_address = ?
            WHERE r_nic = ?
        `, [firstName, lastName, mobile, occupation || null,
            permanentAddress || null, currentAddress || null, user.id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Resident not found.' });
        }

        return res.json({ message: 'Profile updated successfully.' });
    } catch (error) {
        console.error('Error updating profile:', error);
        return res.status(500).json({ error: 'Server error updating profile.' });
    }
};

// ============================================================
// DASHBOARD STATS
// ============================================================

// GET /api/residents/dashboard-stats
exports.getDashboardStats = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const nic = user.id;

    try {
        const [[pendingCerts]] = await db.query(
            'SELECT COUNT(*) AS count FROM certificate_pending WHERE resident_nic = ?', [nic]);
        const [[approvedCerts]] = await db.query(
            'SELECT COUNT(*) AS count FROM certificate_approved WHERE resident_nic = ?', [nic]);
        const [[pendingAppts]] = await db.query(
            'SELECT COUNT(*) AS count FROM appointment_pending WHERE resident_nic = ?', [nic]);
        const [[approvedAppts]] = await db.query(
            'SELECT COUNT(*) AS count FROM appointment_approved WHERE resident_nic = ?', [nic]);
        const [[pendingAllowances]] = await db.query(
            'SELECT COUNT(*) AS count FROM allowance_pending WHERE resident_nic = ?', [nic]);
        const [[approvedAllowances]] = await db.query(
            'SELECT COUNT(*) AS count FROM allowance_approved WHERE resident_nic = ?', [nic]);
        const [[pendingDisasters]] = await db.query(
            'SELECT COUNT(*) AS count FROM disaster_pending WHERE resident_nic = ?', [nic]);
        const [[familyCount]] = await db.query(
            'SELECT COUNT(*) AS count FROM family_member WHERE resident_nic = ? AND is_active = TRUE', [nic]);

        return res.json({
            certificates: {
                pending: pendingCerts.count,
                approved: approvedCerts.count
            },
            appointments: {
                pending: pendingAppts.count,
                approved: approvedAppts.count
            },
            allowances: {
                pending: pendingAllowances.count,
                approved: approvedAllowances.count
            },
            disasters: {
                pending: pendingDisasters.count
            },
            familyMembers: familyCount.count
        });
    } catch (error) {
        console.error('Error fetching dashboard stats:', error);
        return res.status(500).json({ error: 'Server error.' });
    }
};

// ============================================================
// HOUSEHOLD & FAMILY
// ============================================================

// GET /api/residents/household
exports.getHouseholdAndFamily = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied.' });
    }

    try {
        const [residentRows] = await db.query(
            'SELECT household_number FROM resident WHERE r_nic = ?', [user.id]);
        if (residentRows.length === 0) return res.status(404).json({ error: 'Resident not found.' });

        const householdNumber = residentRows[0].household_number;

        const [household] = await db.query(`
            SELECT h.*, d.name AS division_name, d.district, d.province
            FROM household h
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE h.household_number = ?
        `, [householdNumber]);

        const [members] = await db.query(
            'SELECT * FROM family_member WHERE resident_nic = ? AND is_active = TRUE ORDER BY created_at ASC',
            [user.id]
        );

        return res.json({
            household: household.length > 0 ? household[0] : null,
            familyMembers: members
        });
    } catch (error) {
        console.error('Error fetching household:', error);
        return res.status(500).json({ error: 'Server error fetching household.' });
    }
};

// POST /api/residents/family
exports.addFamilyMember = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { name, age, relationship, nic, gender, dateOfBirth, occupation } = req.body;

    if (!name || !age || !relationship) {
        return res.status(400).json({ error: 'name, age, and relationship are required.' });
    }

    try {
        await db.query(`
            INSERT INTO family_member (name, age, relationship, nic, gender, date_of_birth, occupation, resident_nic)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [name, age, relationship, nic || null, gender || null, dateOfBirth || null, occupation || null, user.id]);

        return res.status(201).json({ message: 'Family member added successfully.' });
    } catch (error) {
        console.error('Error adding family member:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'A family member with this NIC already exists.' });
        }
        return res.status(500).json({ error: 'Server error adding family member.' });
    }
};

// PUT /api/residents/family/:id
exports.updateFamilyMember = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;
    const { name, age, relationship, nic, gender, dateOfBirth, occupation } = req.body;

    try {
        const [result] = await db.query(`
            UPDATE family_member
            SET name = ?, age = ?, relationship = ?, nic = ?, gender = ?, date_of_birth = ?, occupation = ?
            WHERE member_id = ? AND resident_nic = ?
        `, [name, age, relationship, nic || null, gender || null, dateOfBirth || null, occupation || null, id, user.id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Family member not found or access denied.' });
        }

        return res.json({ message: 'Family member updated successfully.' });
    } catch (error) {
        console.error('Error updating family member:', error);
        return res.status(500).json({ error: 'Server error updating family member.' });
    }
};

// DELETE /api/residents/family/:id
exports.deleteFamilyMember = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || user.role !== 'RESIDENT') {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { id } = req.params;

    try {
        const [result] = await db.query(
            'UPDATE family_member SET is_active = FALSE WHERE member_id = ? AND resident_nic = ?',
            [id, user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Family member not found or access denied.' });
        }

        return res.json({ message: 'Family member removed successfully.' });
    } catch (error) {
        console.error('Error deleting family member:', error);
        return res.status(500).json({ error: 'Server error deleting family member.' });
    }
};

// ============================================================
// ANNOUNCEMENTS (for residents to view)
// ============================================================

// GET /api/residents/announcements
exports.getAnnouncements = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user) {
        return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
        let divisionId = null;

        if (user.role === 'RESIDENT') {
            const [rows] = await db.query(`
                SELECT h.division_id
                FROM resident r
                JOIN household h ON r.household_number = h.household_number
                WHERE r.r_nic = ?
            `, [user.id]);
            if (rows.length > 0) divisionId = rows[0].division_id;
        }

        const params = divisionId ? [divisionId] : [];
        const filter = divisionId ? 'AND a.gn_id IN (SELECT gn_id FROM grama_niladhari WHERE division_id = ?)' : '';

        const [announcements] = await db.query(`
            SELECT a.*, CONCAT(g.full_name) AS officer_name, d.name AS division_name
            FROM announcement a
            JOIN grama_niladhari g ON a.gn_id = g.gn_id
            JOIN gn_division d ON g.division_id = d.division_id
            WHERE a.is_active = TRUE ${filter}
            ORDER BY a.date DESC
            LIMIT 20
        `, params);

        return res.json(announcements);
    } catch (error) {
        console.error('Error fetching announcements:', error);
        return res.status(500).json({ error: 'Server error fetching announcements.' });
    }
};

// ============================================================
// OFFICER: View residents in their division
// ============================================================

// GET /api/residents/officer/list
exports.getResidentsForOfficer = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    try {
        let divisionId = null;
        if (user.role === 'OFFICER') {
            const [officer] = await db.query(
                'SELECT division_id FROM grama_niladhari WHERE officer_id = ?', [user.id]);
            if (officer.length === 0) return res.status(404).json({ error: 'Officer not found.' });
            divisionId = officer[0].division_id;
        }

        const filter = divisionId ? 'WHERE h.division_id = ?' : '';
        const params = divisionId ? [divisionId] : [];

        const [rows] = await db.query(`
            SELECT r.r_nic, r.full_name AS name, r.email, r.mobile_no,
                   r.gender, r.occupation, r.status, r.created_at,
                   r.household_number, h.address,
                   d.name AS division_name
            FROM resident r
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            ${filter}
            ORDER BY r.full_name ASC
        `, params);

        return res.json(rows);
    } catch (error) {
        console.error('Error fetching residents for officer:', error);
        return res.status(500).json({ error: 'Server error fetching residents.' });
    }
};

// GET /api/residents/:nic
exports.getResidentByNicForOfficer = async (req, res) => {
    const user = getUserFromToken(req);
    if (!user || (user.role !== 'OFFICER' && user.role !== 'ADMIN')) {
        return res.status(403).json({ error: 'Access denied.' });
    }

    const { nic } = req.params;

    try {
        const [rows] = await db.query(`
            SELECT r.r_nic, r.first_name, r.last_name, r.full_name, r.date_of_birth,
                   r.gender, r.mobile_no, r.email, r.occupation,
                   r.permanent_address, r.current_address, r.status,
                   r.profile_photo_path, r.household_number, r.created_at,
                   h.address AS household_address,
                   d.name AS division_name, d.district
            FROM resident r
            JOIN household h ON r.household_number = h.household_number
            JOIN gn_division d ON h.division_id = d.division_id
            WHERE r.r_nic = ?
        `, [nic]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Resident not found.' });
        }

        const [familyMembers] = await db.query(
            'SELECT * FROM family_member WHERE resident_nic = ? AND is_active = TRUE', [nic]);

        return res.json({ ...rows[0], familyMembers });
    } catch (error) {
        console.error('Error fetching resident by NIC:', error);
        return res.status(500).json({ error: 'Server error.' });
    }
};
