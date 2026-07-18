import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../../utils/translate";
import { getAuthHeaders } from "../../utils/api";
import ResidentCardLayout from "./ResidentCardLayout";
import QuickActions from "./QuickActions";
import Announcements from "./Announcements";

function ResidentDashboardLayout() {
  const navigate = useNavigate();
  const { lang } = useLanguage();

  const [showAlert, setShowAlert] = useState(true);

  // Dynamic stats from API
  const [totalPendingCount, setTotalPendingCount] = useState(0);
  const [totalApprovedCount, setTotalApprovedCount] = useState(0);
  const [upcomingAppointmentsCount, setUpcomingAppointmentsCount] = useState(0);
  const [recentActivities, setRecentActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  // Get name from localStorage
  const storedName = localStorage.getItem("smartgn_user_name") || "Resident";
  const firstName = storedName.split(" ")[0];

  const DashboardLayoutTranslations = {
    EN: { greeting: `Have a Nice Day, ${firstName}!` },
    SI: { greeting: `සුභ දවසක්, ${firstName}!` },
    TA: { greeting: `இனிய நாள், ${firstName}!` },
  };
  const t = DashboardLayoutTranslations[lang] || DashboardLayoutTranslations.EN;

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const headers = getAuthHeaders();

        // Fetch stats from dedicated endpoint
        const statsRes = await fetch("/api/residents/dashboard-stats", { headers });
        if (statsRes.ok) {
          const stats = await statsRes.json();
          const pending =
            (stats.certificates?.pending || 0) +
            (stats.appointments?.pending || 0) +
            (stats.allowances?.pending || 0) +
            (stats.disasters?.pending || 0);
          const approved =
            (stats.certificates?.approved || 0) +
            (stats.allowances?.approved || 0);
          setTotalPendingCount(pending);
          setTotalApprovedCount(approved);
          setUpcomingAppointmentsCount(stats.appointments?.approved || 0);
        } else {
          // Fallback: sum up individual fetches
          const [certRes, allowRes, apptRes] = await Promise.all([
            fetch("/api/certificates/resident", { headers }),
            fetch("/api/allowances/resident", { headers }),
            fetch("/api/appointments/resident", { headers }),
          ]);
          const certs = certRes.ok ? await certRes.json() : [];
          const allows = allowRes.ok ? await allowRes.json() : [];
          const appts = apptRes.ok ? await apptRes.json() : [];

          const pending =
            certs.filter((c) => c.status === "Pending").length +
            allows.filter((a) => a.status === "PENDING").length +
            appts.filter((a) => a.status === "Pending").length;
          const approved =
            certs.filter((c) => c.status === "Approved").length +
            allows.filter((a) => a.status === "APPROVED").length;
          const upcoming = appts.filter((a) => a.status === "Approved").length;

          setTotalPendingCount(pending);
          setTotalApprovedCount(approved);
          setUpcomingAppointmentsCount(upcoming);

          // Build recent activity list
          const activities = [
            ...certs.slice(0, 3).map((c) => ({
              id: c.request_id,
              label: `${c.certificate_type} Certificate`,
              status: c.status,
              date: c.request_date,
              type: "Certificate",
            })),
            ...appts.slice(0, 3).map((a) => ({
              id: a.appointment_id,
              label: `Appointment — ${a.purpose}`,
              status: a.status,
              date: a.date,
              type: "Appointment",
            })),
            ...allows.slice(0, 2).map((al) => ({
              id: al.allowance_id,
              label: `${al.allowance_type} Allowance`,
              status: al.status,
              date: al.application_date,
              type: "Allowance",
            })),
          ]
            .sort((a, b) => new Date(b.date) - new Date(a.date))
            .slice(0, 5);
          setRecentActivities(activities);
        }
      } catch (err) {
        console.error("Error loading dashboard stats:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  const statusColor = (status) => {
    const s = (status || "").toLowerCase();
    if (s === "approved") return "text-green-600 bg-green-50 border-green-200";
    if (s === "rejected") return "text-red-600 bg-red-50 border-red-200";
    return "text-yellow-600 bg-yellow-50 border-yellow-200";
  };

  return (
    <>
      {/* ── Header ── */}
      <div className="flex justify-between mt-12 sm:mt-14 md:mt-16 lg:mt-[60px] mx-4 sm:mx-6 md:mx-8 lg:mx-[30px] border-b border-[#2D37482D] pb-[10px] items-center">
        <h2 className="flex text-xl sm:text-2xl md:text-3xl lg:text-[24px] font-medium text-[#1B365D]">
          {t.greeting}
        </h2>

        {/* NIC upload alert */}
        <div className="flex justify-end -mt-[70px]">
          {showAlert && (
            <div className="flex justify-between items-center p-[10px] bg-[#fef3c7] border border-[#fde68a] rounded-xl text-[#d97706] font-medium text-[14px] text-left z-1">
              <div className="flex items-center gap-2">
                <span>
                  Please upload a high-quality image of your National Identity Card
                </span>
              </div>
              <button
                className="bg-transparent border-0 text-[#d97706] cursor-pointer p-1 rounded flex items-center justify-center transition-all duration-200 hover:bg-[#fde68a] z-1 ml-3"
                onClick={() => setShowAlert(false)}
                aria-label="Close Warning"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Stats Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 md:gap-6 sm:mx-6 md:mx-8 lg:mx-[30px] mt-4 sm:mt-5 md:mt-6 lg:mt-[30px] justify-center">
        <ResidentCardLayout
          totalPendingCount={loading ? "—" : totalPendingCount}
          totalApprovedCount={loading ? "—" : totalApprovedCount}
          upcomingAppointmentsCount={loading ? "—" : upcomingAppointmentsCount}
        />
      </div>

      {/* ── Quick Actions ── */}
      <div className="flex mx-[30px] justify-center border border-[#2D37482D] rounded-[15px] bg-[#FDF5E6] mt-[30px] p-[20px]">
        <QuickActions />
      </div>

      {/* ── Recent Activity ── */}
      {recentActivities.length > 0 && (
        <div className="mx-[30px] border border-[#2D37482D] rounded-[15px] mt-[20px] p-[20px]">
          <h3 className="text-[18px] font-medium text-[#1B365D] mb-4">Recent Activity</h3>
          <div className="flex flex-col gap-2">
            {recentActivities.map((act) => (
              <div key={act.id} className="flex justify-between items-center p-3 bg-[#F7FAFC] rounded-lg border border-[#2D37482D]">
                <div>
                  <div className="text-sm font-medium text-[#2D3748]">{act.label}</div>
                  <div className="text-xs text-[#2D374880]">{act.type} · {act.date}</div>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusColor(act.status)}`}>
                  {act.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Announcements ── */}
      <div className="flex mx-[30px] border border-[#2D37482D] rounded-[15px] my-[30px] p-[20px]">
        <Announcements />
      </div>
    </>
  );
}

export default ResidentDashboardLayout;
