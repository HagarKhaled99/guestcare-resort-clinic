import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Statistics from './Statistics';
import { buildMonthlyStats, percent, reportTitle, currentMonth } from './statisticsUtils';
import { addEncounter } from '../../utils/encounterStore';

beforeEach(() => localStorage.clear());

describe('calculations', () => {
  test('percentage is rounded to one decimal', () => {
    expect(percent(1, 3)).toBe(33.3);
    expect(percent(2, 3)).toBe(66.7);
    expect(percent(0, 0)).toBe(0);
  });

  test('report title', () => {
    expect(reportTitle('2026-11')).toBe('November 2026 Clinic Report');
  });

  test('monthly numbers come from the saved data of that month only', () => {
    const stats = buildMonthlyStats('2026-11', {
      encounters: [
        { patientId: 1, date: '2026-11-03', classification: 'Respiratory', prescriptions: [{ name: 'Paracetamol 500mg', quantity: 10 }] },
        { patientId: 1, date: '2026-11-20', classification: 'Respiratory', prescriptions: [] },
        { patientId: 2, date: '2026-11-21', classification: 'Heat-related', prescriptions: [{ name: 'ORS', quantity: 4 }] },
        { patientId: 2, date: '2026-10-30', classification: 'Cardiac' },
      ],
      patients: [
        { id: 1, nationality: 'German', placeOfStay: 'Sunrise Resort', room: '214', patientType: 'Guest' },
        { id: 2, nationality: 'Egyptian', placeOfStay: 'Staff housing', room: '305', patientType: 'Staff' },
      ],
      followUps: [
        { date: '2026-11-04', status: 'Completed' },
        { date: '2026-11-05', status: 'Missed' },
        { date: '2026-12-01', status: 'Completed' },
      ],
      emergencies: [{ date: '2026-11-10' }, { date: '2026-10-10' }],
    });

    expect(stats.totalCases).toBe(3);
    expect(stats.byClassification[0]).toEqual({ label: 'Respiratory', count: 2, percent: 66.7 });
    expect(stats.byNationality.map((g) => g.label)).toEqual(['German', 'Egyptian']);
    expect(stats.byPatientType).toEqual(expect.arrayContaining([{ label: 'Staff', count: 1, percent: 33.3 }]));
    expect(stats.followUpsCompleted).toBe(1);
    expect(stats.followUpsMissed).toBe(1);
    expect(stats.emergencies).toBe(1);
    expect(stats.topMedicines[0]).toEqual({ label: 'Paracetamol 500mg', count: 10, percent: 71.4 });
  });
});

describe('page', () => {
  test('renders the report with SVG charts that can be printed', () => {
    addEncounter({ patientId: 1, complaint: 'Cough', classification: 'Respiratory', diagnosis: 'URTI' });
    const { container } = render(<Statistics />);
    expect(screen.getByRole('heading', { name: /Monthly Statistics/i })).toBeInTheDocument();
    expect(screen.getByText(/Clinic Report$/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /bar chart/i })).toBeInTheDocument();
    expect(container.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: /print report/i })).toBeInTheDocument();
  });

  test('changing the month recalculates', () => {
    render(<Statistics />);
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2020-01' } });
    expect(screen.getByText('January 2020 Clinic Report')).toBeInTheDocument();
    expect(screen.getAllByText(/no visits in this month/i).length).toBe(6); // every chart and table of the report
    expect(currentMonth()).toMatch(/^\d{4}-\d{2}$/);
  });
});
