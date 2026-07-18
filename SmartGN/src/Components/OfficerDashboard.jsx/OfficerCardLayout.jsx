import React, { useState, useEffect } from "react";
import { useLanguage } from "../../utils/translate";
import { getAuthHeaders } from "../../utils/api";
import totalResidentsIcon from "../../assets/location_away_24dp_D69E2E_FILL0_wght400_GRAD0_opsz24.svg";
import totalPendingIcon from "../../assets/pending_actions_24dp_D69E2E_FILL0_wght400_GRAD0_opsz24.svg";
import disasterIcon from "../../assets/flood_24dp_D69E2E_FILL0_wght400_GRAD0_opsz24.svg";

function OfficerCardLayout() {
  const { lang } = useLanguage();

  const CardLayoutTranslations = {
    EN: {
      Card1Title: "Total Residents",
      Card2Title: "Pending Requests",
      Card3Title: "Active Disasters",
    },
    SI: {
      Card1Title: "මුළු පදිංචිකරුවන්",
      Card2Title: "නිරවුල් නොකළ ඉල්ලීම්",
      Card3Title: "ක්‍රියාශීලී ආපදා",
    },
    TA: {
      Card1Title: "மொத்த குடியிருப்பாளர்கள்",
      Card2Title: "நிலுவையிலுள்ள கோரிக்கைகள்",
      Card3Title: "செயலில் உள்ள பேரிடர்கள்",
    },
  };

  const t = CardLayoutTranslations[lang] || CardLayoutTranslations.EN;

  const [stats, setStats] = useState({
    totalResidents: "—",
    pendingRequests: "—",
    activeDisasters: "—",
  });

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch("/api/users/officer/dashboard-stats", {
          headers: getAuthHeaders(),
        });
        if (!res.ok) return;
        const data = await res.json();
        const pending =
          (data.pendingCertificates || 0) +
          (data.pendingAppointments || 0) +
          (data.pendingAllowances || 0);
        setStats({
          totalResidents: data.totalResidents ?? "—",
          pendingRequests: pending,
          activeDisasters: data.pendingDisasters ?? "—",
        });
      } catch (err) {
        console.error("Failed to load officer stats:", err);
      }
    };
    fetchStats();
  }, []);

  const cards = [
    {
      id: 1,
      icon: totalResidentsIcon,
      title: t.Card1Title,
      count: stats.totalResidents,
    },
    {
      id: 2,
      icon: totalPendingIcon,
      title: t.Card2Title,
      count: stats.pendingRequests,
    },
    {
      id: 3,
      icon: disasterIcon,
      title: t.Card3Title,
      count: stats.activeDisasters,
    },
  ];

  return (
    <>
      {cards.map((card) => (
        <div
          key={card.id}
          className="bg-[#E2E8F0] gap-[5px] rounded-2xl p-[15px] flex flex-col items-center border border-[#2D37482D] transition-all duration-200 hover:shadow-md hover:scale-[1.02]"
        >
          <img src={card.icon} alt="card icon" className="w-[50px]" />
          <div className="flex flex-col items-center">
            <span className="text-[16px] font-regular text-[#2D3748] text-center">
              {card.title}
            </span>
            <span className="text-[24px] font-bold text-[#1B365D] mt-1">
              {card.count}
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

export default OfficerCardLayout;
