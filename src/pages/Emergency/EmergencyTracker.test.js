import { render, screen } from '@testing-library/react';
import EmergencyTracker, { stepTimes } from './EmergencyTracker';

const report = (status, history) => ({
  id: 1, type: 'Chest pain', location: 'Sunrise Resort · SR-214', status, reportedByPatient: true, date: '2026-12-04', time: '09:31', history,
});
const at = (hhmm) => new Date(`2026-12-04T${hhmm}:00`).toISOString();

test('sent to the doctor: Sent is done with its time, Acknowledge is the step being waited for', () => {
  render(<EmergencyTracker report={report('Sent', [{ status: 'Sent', at: at('09:31') }])} />);
  expect(screen.getByLabelText('Emergency status: Sent to the doctor')).toBeInTheDocument();
  expect(screen.getByText('Chest pain')).toBeInTheDocument();
  expect(screen.getByText('· Sunrise Resort · SR-214')).toBeInTheDocument();
  const steps = screen.getAllByRole('listitem');
  expect(steps.map((s) => s.className.match(/is-(\w+)/)[1])).toEqual(['done', 'current', 'todo', 'todo']);
  expect(steps[0]).toHaveTextContent('Sent09:31'); // straight to the doctor: the time of the report
  expect(steps[1]).toHaveTextContent('Acknowledge');
  expect(steps[1]).toHaveAttribute('aria-current', 'step');
});

test('there is no nurse step – the report is with the doctor from the start', () => {
  render(<EmergencyTracker report={report('Sent', [])} />);
  expect(screen.queryByText(/nurse/i)).not.toBeInTheDocument();
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Sent09:31');
});

test('completed: every step is done with its time', () => {
  const r = report('Completed', [
    { status: 'Sent', at: at('09:31') },
    { status: 'Acknowledged', at: at('09:42') }, { status: 'On the Way', at: at('09:45') }, { status: 'Completed', at: at('10:05') },
  ]);
  render(<EmergencyTracker report={r} />);
  expect(screen.getAllByRole('listitem').every((s) => s.classList.contains('is-done'))).toBe(true);
  expect(screen.getByText('10:05')).toBeInTheDocument();
  expect(stepTimes(r).Acknowledged).toBe(at('09:42'));
});

test('labels in the patient language', () => {
  const names = { Sent: 'تم الإرسال', Acknowledged: 'تم الاستلام', 'On the Way': 'في الطريق', Completed: 'اكتمل' };
  render(<EmergencyTracker report={report('On the Way', [])} text={{ names, steps: names }} />);
  expect(screen.getAllByText('في الطريق')).toHaveLength(2); // badge and current step
});
