// The clinic's monthly report – ONE component for the doctor's Statistics page and the hotels' dashboard,
// so both show the same figures with the same cards and charts. The numbers come from loadMonthlyStats
// (the database when the backend is on). Texts can be translated (the hotel page passes Arabic).
import React from 'react';
import { BarChart, DayChart, DonutChart, GroupTable, MetricCard } from './StatsCharts';

export const REPORT_TEXT = {
  keyFigures: 'Monthly key figures',
  totalCases: 'Total cases', differentPatients: 'different patients',
  followUps: 'Follow-ups completed', missed: 'missed',
  emergencies: 'Emergencies', reportedThisMonth: 'Reported this month',
  guestsStaff: 'Guests / staff', casesByType: 'Cases by patient type',
  perDay: 'Clinic visits per day', perDayHint: 'Every visit to the clinic this month',
  byClassification: 'Cases by classification', byClassificationHint: 'Number and percentage of all cases',
  byNationality: 'Cases by nationality', share: 'Share of all cases', casesUnit: 'cases',
  placeOfStay: 'Place of stay', patientType: 'Patient type (guest / staff / non-guest)',
  topMedicines: 'Top prescribed medicines', units: 'Units', cases: 'Cases', group: 'Group',
  noVisits: 'No visits in this month.',
  yourGuests: 'Your guests', ofAllVisits: 'of all clinic visits', yourGuestsByClassification: 'Your guests by classification',
  typeNames: {},
};

export default function MonthlyReport({ stats, text }) {
  const t = { ...REPORT_TEXT, ...text };
  const count = (label) => stats.byPatientType.find((g) => g.label === label)?.count || 0;
  const empty = stats.totalCases === 0;
  const typeGroups = stats.byPatientType.map((g) => ({ ...g, label: t.typeNames[g.label] || g.label }));
  const share = stats.totalCases ? Math.round(((stats.ownHotelCases || 0) * 1000) / stats.totalCases) / 10 : 0;

  return (
    <>
      <section className="metrics-grid" aria-label={t.keyFigures}>
        <MetricCard title={t.totalCases} value={stats.totalCases} caption={`${stats.patientsSeen} ${t.differentPatients}`} tone="blue" />
        <MetricCard title={t.followUps} value={stats.followUpsCompleted} caption={`${stats.followUpsMissed} ${t.missed}`} tone="green" />
        <MetricCard title={t.emergencies} value={stats.emergencies} caption={t.reportedThisMonth} tone="orange" />
        <MetricCard title={t.guestsStaff} value={`${count('Guest')} / ${count('Staff')}`} caption={t.casesByType} tone="purple" />
      </section>

      {stats.ownHotel && (
        <section className="own-hotel-grid">
          <MetricCard title={`${t.yourGuests} – ${stats.ownHotel}`} value={stats.ownHotelCases}
                      caption={`${share}% ${t.ofAllVisits}`} tone="purple" />
          <GroupTable title={t.yourGuestsByClassification} groups={stats.ownHotelByClassification}
                      unit={t.cases} empty={t.noVisits} groupLabel={t.group} />
        </section>
      )}

      <article className="panel day-panel">
        <div className="panel-heading"><div><h2>{t.perDay}</h2><p>{t.perDayHint}</p></div></div>
        {empty ? <p className="empty-note">{t.noVisits}</p>
          : <DayChart month={stats.month} days={stats.casesPerDay} label={t.perDay} />}
      </article>

      <section className="analytics-grid">
        <article className="panel">
          <div className="panel-heading"><div><h2>{t.byClassification}</h2><p>{t.byClassificationHint}</p></div></div>
          {empty ? <p className="empty-note">{t.noVisits}</p> : <BarChart groups={stats.byClassification} label={t.byClassification} />}
        </article>
        <article className="panel">
          <div className="panel-heading"><div><h2>{t.byNationality}</h2><p>{t.share}</p></div></div>
          {empty ? <p className="empty-note">{t.noVisits}</p>
            : <DonutChart groups={stats.byNationality} total={stats.totalCases} label="nationality" unit={t.casesUnit} />}
        </article>
      </section>

      <section className="report-grid">
        <GroupTable title={t.placeOfStay} groups={stats.byPlaceOfStay} unit={t.cases} empty={t.noVisits} groupLabel={t.group} />
        <GroupTable title={t.patientType} groups={typeGroups} unit={t.cases} empty={t.noVisits} groupLabel={t.group} />
        <GroupTable title={t.topMedicines} groups={stats.topMedicines} unit={t.units} empty={t.noVisits} groupLabel={t.group} />
      </section>
    </>
  );
}
