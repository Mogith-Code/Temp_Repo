import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { translations, useLanguage } from '../utils/translate';
import { getAuthHeaders } from '../utils/api';
import OfficerNavbar from '../Components/Common/OfficerNavbar';
import OSidebar from '../Components/Common/OSidebar';
import Footer from '../Components/Common/Footer';

function OfficerDisasterReports({ onOpenHelp }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang } = useLanguage();
  const t = translations[lang];

  const successUser =
    location.state?.successUser ||
    localStorage.getItem('smartgn_user_name') ||
    'Kamal Perera';

  // ─── State ───────────────────────────────────────────────
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterSeverity, setFilterSeverity] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  // Modal state
  const [modalType, setModalType] = useState(null); // 'approve' | 'reject'
  const [actionTarget, setActionTarget] = useState(null);
  const [officerRemarks, setOfficerRemarks] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reliefProvided, setReliefProvided] = useState('');
  const [estimatedDamage, setEstimatedDamage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // ─── Load ─────────────────────────────────────────────────
  const loadReports = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/disasters/officer', {
        headers: getAuthHeaders()
      });
      if (!response.ok) throw new Error('Failed to load disaster reports.');
      const data = await response.json();
      setReports(data);
    } catch (err) {
      console.error(err);
      // Fallback mock
      setReports([
        {
          disaster_id: 'mock-1',
          request_number: 'DSR-20260718-0001',
          disaster_type: 'Flood',
          request_date: '2026-07-18',
          description: 'Heavy flooding in the Borella area. Several houses submerged.',
          severity: 'HIGH',
          location: '45/2 Temple Road, Borella',
          contact_number: '0771234567',
          aid_requested: 'Evacuation, Food, Medical',
          status: 'Pending',
          resident_name: 'Nimal Perera',
          resident_nic: '789456123V',
          created_at: new Date().toISOString()
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  // ─── Filtering ────────────────────────────────────────────
  const filtered = reports.filter(r => {
    const matchesStatus = filterStatus === 'All' || r.status === filterStatus;
    const matchesSeverity = filterSeverity === 'All' || r.severity === filterSeverity;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      (r.resident_name || '').toLowerCase().includes(q) ||
      (r.resident_nic || '').toLowerCase().includes(q) ||
      (r.location || '').toLowerCase().includes(q) ||
      (r.request_number || '').toLowerCase().includes(q);
    return matchesStatus && matchesSeverity && matchesSearch;
  });

  const pending = reports.filter(r => r.status === 'Pending').length;
  const approved = reports.filter(r => r.status === 'Approved').length;
  const rejected = reports.filter(r => r.status === 'Rejected').length;

  // ─── Actions ─────────────────────────────────────────────
  const openModal = (type, report) => {
    setActionTarget(report);
    setModalType(type);
    setOfficerRemarks('');
    setRejectionReason('');
    setReliefProvided('');
    setEstimatedDamage('');
  };

  const closeModal = () => {
    setModalType(null);
    setActionTarget(null);
  };

  const handleApprove = async () => {
    if (!actionTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/disasters/officer/${actionTarget.disaster_id}/approve`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          officerRemarks,
          reliefProvided,
          estimatedDamage: estimatedDamage ? parseFloat(estimatedDamage) : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to approve.');
      closeModal();
      loadReports();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!actionTarget) return;
    if (!rejectionReason.trim()) {
      alert('Please provide a rejection reason.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/disasters/officer/${actionTarget.disaster_id}/reject`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ rejectionReason, officerRemarks })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reject.');
      closeModal();
      loadReports();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Helpers ─────────────────────────────────────────────
  const severityColor = (sev) => {
    switch (sev) {
      case 'CRITICAL': return 'bg-red-100 text-red-700 border-red-300';
      case 'HIGH': return 'bg-orange-100 text-orange-700 border-orange-300';
      case 'MEDIUM': return 'bg-yellow-100 text-yellow-700 border-yellow-300';
      default: return 'bg-green-100 text-green-700 border-green-300';
    }
  };

  const statusColor = (st) => {
    switch (st) {
      case 'Approved': return 'bg-green-100 text-green-700 border-green-300';
      case 'Rejected': return 'bg-red-100 text-red-700 border-red-300';
      default: return 'bg-yellow-100 text-yellow-700 border-yellow-300';
    }
  };

  const disasterEmoji = (type) => {
    const map = { Flood: '🌊', Fire: '🔥', Earthquake: '🌍', Landslide: '⛰️', Cyclone: '🌀', Drought: '☀️', Pandemic: '🦠', Other: '⚠️' };
    return map[type] || '⚠️';
  };

  // ─── Render ───────────────────────────────────────────────
  return (
    <div className="w-full min-h-screen bg-[#F7FAFC] text-[#2D3748] flex flex-col">
      <OfficerNavbar />

      <div className="flex flex-1 flex-col md:flex-row gap-0 md:gap-[20px]">
        <div className="hidden md:block bg-white">
          <OSidebar />
        </div>

        <div className="w-full bg-white border-l-0 md:border-l border-[#2D37482D]">
          {/* ── Page Header ── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#2D37482D] pb-3 mt-12 sm:mt-14 md:mt-16 lg:mt-[60px] mx-4 sm:mx-6 lg:mx-[30px]">
            <div>
              <h1 className="text-xl sm:text-2xl lg:text-[24px] font-medium text-[#1B365D]">
                🌊 Disaster Report Management
              </h1>
              <p className="text-sm text-[#2D3748CC] mt-1">
                Review and manage disaster relief requests from residents in your division.
              </p>
            </div>
          </div>

          {/* ── Stats Cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mx-4 sm:mx-6 lg:mx-[30px] mt-6">
            {[
              { label: 'Pending', count: pending, color: 'bg-yellow-50 border-yellow-200', textColor: 'text-yellow-700', icon: '⏳' },
              { label: 'Approved', count: approved, color: 'bg-green-50 border-green-200', textColor: 'text-green-700', icon: '✅' },
              { label: 'Rejected', count: rejected, color: 'bg-red-50 border-red-200', textColor: 'text-red-700', icon: '❌' }
            ].map(card => (
              <div key={card.label} className={`${card.color} border rounded-xl p-4 flex items-center gap-3`}>
                <span className="text-3xl">{card.icon}</span>
                <div>
                  <div className={`text-2xl font-bold ${card.textColor}`}>{card.count}</div>
                  <div className="text-sm text-[#2D3748CC]">{card.label} Reports</div>
                </div>
              </div>
            ))}
          </div>

          {/* ── Filters ── */}
          <div className="flex flex-col sm:flex-row gap-3 mx-4 sm:mx-6 lg:mx-[30px] mt-6">
            <input
              type="text"
              placeholder="Search by name, NIC, location or request number..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="flex-1 bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
            />
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
            >
              <option value="All">All Status</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
            <select
              value={filterSeverity}
              onChange={e => setFilterSeverity(e.target.value)}
              className="bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
            >
              <option value="All">All Severity</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          {/* ── Reports List ── */}
          <div className="mx-4 sm:mx-6 lg:mx-[30px] mt-4 mb-10 flex flex-col gap-3">
            {loading ? (
              <div className="text-center py-10 text-[#2D3748CC]">Loading disaster reports...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16 text-[#2D374880] border border-[#2D37482D] rounded-xl bg-[#F7FAFC]">
                <div className="text-4xl mb-3">🏞️</div>
                <div className="font-medium text-[#2D3748]">No disaster reports found</div>
                <div className="text-sm mt-1">No reports match your current filters.</div>
              </div>
            ) : (
              filtered.map(report => (
                <div
                  key={report.disaster_id}
                  className="border border-[#2D37482D] rounded-xl bg-white shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden"
                >
                  {/* Card Header */}
                  <div
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-4 cursor-pointer"
                    onClick={() => setExpandedId(expandedId === report.disaster_id ? null : report.disaster_id)}
                  >
                    <div className="flex items-start gap-3 flex-1">
                      <span className="text-2xl mt-0.5">{disasterEmoji(report.disaster_type)}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#1B365D]">{report.disaster_type}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${severityColor(report.severity)}`}>
                            {report.severity}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${statusColor(report.status)}`}>
                            {report.status}
                          </span>
                        </div>
                        <div className="text-sm text-[#2D3748CC] mt-0.5">
                          <span className="font-medium text-[#2D3748]">{report.resident_name}</span>
                          {' · '}{report.resident_nic}
                          {' · '}{report.request_number}
                        </div>
                        <div className="text-xs text-[#2D374880] mt-0.5">
                          📍 {report.location} · 📅 {report.request_date}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-3 sm:mt-0">
                      {report.status === 'Pending' && (
                        <>
                          <button
                            onClick={e => { e.stopPropagation(); openModal('approve', report); }}
                            className="px-3 py-1.5 bg-[#1B365D] text-white text-xs rounded-lg hover:bg-[#005BBD] transition-all duration-200 shadow-sm"
                          >
                            ✅ Approve
                          </button>
                          <button
                            onClick={e => { e.stopPropagation(); openModal('reject', report); }}
                            className="px-3 py-1.5 bg-[#E7000B] text-white text-xs rounded-lg hover:bg-[#FF000C] transition-all duration-200 shadow-sm"
                          >
                            ❌ Reject
                          </button>
                        </>
                      )}
                      <span className="text-[#2D374860] text-xs">
                        {expandedId === report.disaster_id ? '▲' : '▼'}
                      </span>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {expandedId === report.disaster_id && (
                    <div className="border-t border-[#2D37482D] p-4 bg-[#F7FAFC]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="text-xs text-[#2D374880] uppercase font-semibold mb-1">Description</div>
                          <p className="text-sm text-[#2D3748]">{report.description}</p>
                        </div>
                        <div>
                          <div className="text-xs text-[#2D374880] uppercase font-semibold mb-1">Aid Requested</div>
                          <p className="text-sm text-[#2D3748]">{report.aid_requested || 'None specified'}</p>
                        </div>
                        <div>
                          <div className="text-xs text-[#2D374880] uppercase font-semibold mb-1">Contact</div>
                          <p className="text-sm text-[#2D3748]">{report.contact_number}</p>
                        </div>
                        {report.officer_remarks && (
                          <div>
                            <div className="text-xs text-[#2D374880] uppercase font-semibold mb-1">Officer Remarks</div>
                            <p className="text-sm text-[#2D3748]">{report.officer_remarks}</p>
                          </div>
                        )}
                        {report.rejection_reason && (
                          <div className="sm:col-span-2">
                            <div className="text-xs text-red-500 uppercase font-semibold mb-1">Rejection Reason</div>
                            <p className="text-sm text-red-600">{report.rejection_reason}</p>
                          </div>
                        )}
                        {report.relief_provided && (
                          <div>
                            <div className="text-xs text-[#2D374880] uppercase font-semibold mb-1">Relief Provided</div>
                            <p className="text-sm text-[#2D3748]">{report.relief_provided}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ── Floating Help ── */}
      <button
        className="fixed bottom-6 right-6 w-12 h-12 rounded-full bg-[#D69E2E] text-white border-0 text-[20px] font-bold cursor-pointer shadow-lg flex items-center justify-center transition-all duration-200 hover:scale-110 hover:bg-[#FFAA00]"
        aria-label="Help Trigger"
        onClick={onOpenHelp}
      >
        ?
      </button>

      <Footer />

      {/* ── Approve Modal ── */}
      {modalType === 'approve' && actionTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="bg-[#1B365D] text-white p-5 rounded-t-2xl">
              <h2 className="text-lg font-semibold">✅ Approve Disaster Report</h2>
              <p className="text-sm text-blue-200 mt-1">{actionTarget.request_number} — {actionTarget.resident_name}</p>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <div>
                <label className="text-sm font-medium text-[#2D3748] block mb-1">Officer Remarks (optional)</label>
                <textarea
                  value={officerRemarks}
                  onChange={e => setOfficerRemarks(e.target.value)}
                  rows={3}
                  placeholder="Add any remarks about the approval..."
                  className="w-full bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-[#2D3748] block mb-1">Relief Provided (optional)</label>
                <input
                  type="text"
                  value={reliefProvided}
                  onChange={e => setReliefProvided(e.target.value)}
                  placeholder="e.g., Food parcels, Temporary shelter"
                  className="w-full bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-[#2D3748] block mb-1">Estimated Damage (LKR, optional)</label>
                <input
                  type="number"
                  value={estimatedDamage}
                  onChange={e => setEstimatedDamage(e.target.value)}
                  placeholder="e.g., 500000"
                  className="w-full bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
                />
              </div>
              <div className="flex gap-3 justify-end mt-2">
                <button
                  onClick={closeModal}
                  className="px-4 py-2 text-sm border border-[#2D37484D] rounded-lg hover:bg-[#E2E8F0] transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApprove}
                  disabled={submitting}
                  className="px-5 py-2 bg-[#1B365D] text-white text-sm rounded-lg hover:bg-[#005BBD] transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Approving...' : 'Confirm Approval'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Reject Modal ── */}
      {modalType === 'reject' && actionTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="bg-[#E7000B] text-white p-5 rounded-t-2xl">
              <h2 className="text-lg font-semibold">❌ Reject Disaster Report</h2>
              <p className="text-sm text-red-200 mt-1">{actionTarget.request_number} — {actionTarget.resident_name}</p>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <div>
                <label className="text-sm font-medium text-[#2D3748] block mb-1">Rejection Reason <span className="text-red-500">*</span></label>
                <textarea
                  value={rejectionReason}
                  onChange={e => setRejectionReason(e.target.value)}
                  rows={3}
                  placeholder="Explain why this report is being rejected..."
                  className="w-full bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-[#2D3748] block mb-1">Additional Remarks (optional)</label>
                <input
                  type="text"
                  value={officerRemarks}
                  onChange={e => setOfficerRemarks(e.target.value)}
                  placeholder="Any additional comments..."
                  className="w-full bg-[#E2E8F0] border border-[#2D37484D] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>
              <div className="flex gap-3 justify-end mt-2">
                <button
                  onClick={closeModal}
                  className="px-4 py-2 text-sm border border-[#2D37484D] rounded-lg hover:bg-[#E2E8F0] transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleReject}
                  disabled={submitting}
                  className="px-5 py-2 bg-[#E7000B] text-white text-sm rounded-lg hover:bg-[#FF000C] transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OfficerDisasterReports;
