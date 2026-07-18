import React, { useState, useEffect } from "react";
import { getAuthHeaders } from "../../utils/api";
import announcementIcon from "../../assets/brand_awareness_24dp_D69E2E_FILL0_wght400_GRAD0_opsz24.svg";
import { useNavigate } from "react-router-dom";

function Announcement() {
  const navigate = useNavigate();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/announcements/officer", {
          headers: getAuthHeaders(),
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        setAnnouncements(data.slice(0, 5));
      } catch {
        // Fallback
        setAnnouncements([]);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  };

  return (
    <>
      <div className="flex flex-col w-full gap-[20px]">
        <div className="flex w-full justify-between items-center">
          <div className="flex text-[white] text-[16px]">
            <span>View all</span>
          </div>
          <div className="flex text-[#1B365D] font-medium text-[20px]">
            Announcements
          </div>
          <div
            className="flex text-[#D69E2E] text-[16px] cursor-pointer hover:underline hover:font-medium"
            onClick={() => navigate("/OfficerDashboard/OfficerAnnouncements")}
          >
            <span>View all</span>
          </div>
        </div>

        <div className="flex flex-col gap-[10px] w-full justify-between items-center">
          {loading ? (
            <div className="text-sm text-[#2D374880] text-center py-4">Loading announcements...</div>
          ) : announcements.length === 0 ? (
            <div className="text-sm text-[#2D374880] text-center py-4">No announcements yet.</div>
          ) : (
            announcements.map((announcement) => (
              <div
                key={announcement.announcement_id}
                className="flex justify-between w-full border border-[#2D37484D] rounded-[15px] p-[20px] hover:bg-[#F7FAFC] transition-colors duration-150"
              >
                <div className="flex gap-[10px] items-center">
                  <img
                    src={announcementIcon}
                    alt="announcement icon"
                    className="h-[20px]"
                  />
                  <span className="text-[#2D3748] text-[16px]">
                    {announcement.title}
                  </span>
                </div>

                <div className="flex w-[40%] justify-between items-center">
                  <span className="text-[#2D3748] text-[14px]">
                    {formatDate(announcement.date)}
                  </span>
                  <span className={`text-[13px] px-2 py-0.5 rounded-full font-medium ${
                    announcement.priority === "HIGH"
                      ? "bg-red-100 text-red-700"
                      : announcement.priority === "MEDIUM"
                      ? "bg-yellow-100 text-yellow-700"
                      : "bg-green-100 text-green-700"
                  }`}>
                    {announcement.type || announcement.category}
                  </span>
                </div>
              </div>
            ))
          )}

          <div
            className="flex justify-center w-full border border-[#2D37484D] rounded-[15px] p-[20px] cursor-pointer hover:bg-[#FDF5E6] text-[#1B365D] font-medium transition-colors duration-150"
            onClick={() => navigate("/OfficerDashboard/OfficerAnnouncements")}
          >
            + Add New Announcement
          </div>
        </div>
      </div>
    </>
  );
}

export default Announcement;
