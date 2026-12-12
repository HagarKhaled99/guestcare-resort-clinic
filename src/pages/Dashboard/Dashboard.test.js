import { localISO } from '../../utils/dates';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';
import { login } from '../../utils/auth';
import { addFollowUp, requestAppointment } from '../../utils/followUpStore';
import { addEmergencyAlert } from '../../utils/emergencyStorage';
import { dispense } from '../../utils/medicationStore';

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
};

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('overdue follow-ups are counted from the shared follow-up list', async () => {
  await login('doctor', '1234', 'doctor');
  addFollowUp({ patientId: 5, date: inDays(-30), time: '09:00', reason: 'Missed wound check' });
  renderDashboard();
  const card = screen.getByText('Overdue follow-ups').closest('a');
  expect(within(card).getByText('1')).toBeInTheDocument();
  expect(card).toHaveAttribute('href', '/follow-ups?tab=Overdue');
});

test('the schedule shows the week; a click opens the visit with the patient\'s allergies', async () => {
  await login('doctor', '1234', 'doctor');
  renderDashboard();
  expect(screen.getByRole('button', { name: 'Week', pressed: true })).toBeInTheDocument();
  // Seed data: Anna Müller (Penicillin allergy) has an ankle review tomorrow
  fireEvent.click(screen.getByRole('button', { name: /10:00 AM Anna Müller – Waiting/ }));
  const panel = screen.getByRole('complementary', { name: 'Selected visit' });
  expect(within(panel).getByText('Ankle swelling review')).toBeInTheDocument();
  expect(within(panel).getByText(/Penicillin/)).toBeInTheDocument();
  expect(within(panel).getByRole('button', { name: /Start visit/ })).toBeInTheDocument();
});

test('the day view and the arrows move through the days', async () => {
  await login('doctor', '1234', 'doctor');
  renderDashboard();
  fireEvent.click(screen.getByRole('button', { name: 'Day' }));
  expect(screen.getByRole('button', { name: /Anna Müller/ }) ).toBeInTheDocument(); // today: the waiting ankle visit
  fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
  expect(screen.getByRole('button', { name: /10:00 AM Anna Müller – Waiting/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  expect(screen.queryByRole('button', { name: /10:00 AM Anna Müller – Waiting/ })).not.toBeInTheDocument();
});

test('the doctor can confirm a patient booking from the selected visit', async () => {
  await login('doctor', '1234', 'doctor');
  requestAppointment({ patientId: 1, date: inDays(0), time: '19:30', reason: 'Booked online' });
  renderDashboard();
  fireEvent.click(screen.getByRole('button', { name: /7:30 PM Anna Müller – Requested/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(screen.getByRole('status')).toHaveTextContent('Appointment confirmed.');
  expect(screen.getByRole('button', { name: /7:30 PM Anna Müller – (Waiting|Late)/ })).toBeInTheDocument();
});

test('the nurse sees pending appointment requests from the patient portal', async () => {
  await login('nurse', '1234', 'nurse');
  requestAppointment({ patientId: 1, date: inDays(4), time: '10:30', reason: 'Booked online' });
  renderDashboard();
  expect(screen.getByText('Appointment requests')).toBeInTheDocument();
  expect(screen.getByText(/Booked online/)).toBeInTheDocument();
});

test('the doctor does not get the nurse-only requests panel', async () => {
  await login('doctor', '1234', 'doctor');
  renderDashboard();
  expect(screen.queryByText('Appointment requests')).not.toBeInTheDocument();
});

test('medication alerts come from the same inventory as the Medications page', async () => {
  await login('doctor', '1234', 'doctor');
  dispense(3, 50); // Amoxicillin 60 -> 10, below the minimum of 25
  renderDashboard();
  expect(screen.getByText('Amoxicillin 500mg')).toBeInTheDocument();
});

test('the doctor acknowledges an active emergency right on the dashboard', async () => {
  await login('doctor', '1234', 'doctor');
  addEmergencyAlert({ type: 'Heat stroke', location: 'Tennis court', reporterRole: 'nurse' });
  renderDashboard();
  expect(screen.getByText('Heat stroke')).toBeInTheDocument();
  expect(screen.getByText(/emergenc(y|ies) needs? you first/)).toBeInTheDocument();
  const row = () => screen.getByText('Heat stroke').closest('li');
  fireEvent.click(within(row()).getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(within(row()).getByRole('button', { name: 'On the way' })).toBeInTheDocument());
});
