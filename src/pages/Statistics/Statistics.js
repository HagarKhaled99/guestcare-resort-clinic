import React, { useState } from 'react';
import './Statistics.css';
import { useMonthlyStats } from '../../utils/statisticsStore';
import { currentMonth, reportTitle } from './statisticsUtils';
import MonthlyReport from './MonthlyReport';

/**
 * Monthly statistics and printable report (owner: Marvey). Doctor only.
 * Backend on: the figures come from the database (GET /api/statistics/monthly) – the same report the hotels see
 * on their dashboard. Demo mode: calculated from the data in this browser with the same rules.
 */
export default function Statistics() {
  const [month, setMonth] = useState(currentMonth());
  const stats = useMonthlyStats(month);

  return (
    <main className="statistics-page">
      <header className="statistics-header">
        <div>
          <p className="eyebrow">CLINIC OVERVIEW</p>
          <h1>Monthly Statistics</h1>
          <p className="page-subtitle report-title">{stats?.title || reportTitle(month)}</p>
        </div>
        <div className="statistics-controls">
          <label className="period-pill">
            <span>Month</span>
            <input type="month" value={month} max={currentMonth()} onChange={(e) => setMonth(e.target.value || currentMonth())}
                   aria-label="Month" />
          </label>
          <button className="text-button" type="button" onClick={() => window.print()}>Print report</button>
        </div>
      </header>

      {stats === undefined && <p className="empty-note">Loading the figures from the database…</p>}
      {stats === null && <p className="form-error" role="alert">The figures could not be loaded from the database. Try again in a moment.</p>}
      {stats && <MonthlyReport stats={stats} />}

      <p className="demo-note">
        Calculated automatically from the saved visits, follow-ups and emergency reports in the clinic database –
        the hotels' dashboard shows the same report. Percentage = cases in a group ÷ total cases × 100, rounded to one decimal.
      </p>
    </main>
  );
}
