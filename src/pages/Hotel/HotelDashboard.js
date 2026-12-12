import { useState } from 'react';
import { useMonthlyStats } from '../../utils/statisticsStore';
import { currentMonth } from '../Statistics/statisticsUtils';
import MonthlyReport from '../Statistics/MonthlyReport';
import '../Statistics/Statistics.css';

/** "2026-12" in the reception's language: "December 2026" / "ديسمبر 2026". */
const monthName = (month, locale) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
};

/**
 * The hotels' dashboard: the clinic's Monthly Statistics – the SAME report the doctor sees, loaded from the clinic
 * database (GET /api/hotel/statistics, one calculation with GET /api/statistics/monthly). A reception also sees
 * its own guests' share. Counts only: no guest can be recognised.
 */
export default function HotelDashboard({ t }) {
  const [month, setMonth] = useState(currentMonth());
  const stats = useMonthlyStats(month);

  return (
    <main className="statistics-page hd-dashboard" aria-label={t.dashboardTitle}>
      <header className="statistics-header">
        <div>
          <p className="eyebrow">{t.dashboardEyebrow}</p>
          <h2 className="hd-dash-title">{t.dashboardTitle}</h2>
          <p className="page-subtitle report-title">{monthName(month, t.locale || 'en-GB')}</p>
        </div>
        <div className="statistics-controls">
          <label className="period-pill">
            <span>{t.month}</span>
            <input type="month" value={month} max={currentMonth()} aria-label={t.month}
                   onChange={(e) => setMonth(e.target.value || currentMonth())} />
          </label>
          <button className="text-button" type="button" onClick={() => window.print()}>{t.print}</button>
        </div>
      </header>

      {stats === undefined && <p className="empty-note">{t.loading}</p>}
      {stats === null && <p className="form-error" role="alert">{t.noConnection}</p>}
      {stats && <MonthlyReport stats={stats} text={t.report} />}

      <p className="demo-note">{t.privacyNote}</p>
    </main>
  );
}
