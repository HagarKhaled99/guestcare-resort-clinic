import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Login, { isNightTime } from './Login';
import { getCurrentUser, listPasswordResetRequests, login, logout } from '../../utils/auth';
import { getActiveEmergencies } from '../../utils/emergencyStorage';
import { getPatient } from '../../utils/patientStore';

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<p>Staff dashboard</p>} />
        <Route path="/portal" element={<p>Patient portal</p>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete process.env.REACT_APP_API_URL; // demo mode
});

test('has Doctor, Nurse and Patient tabs', () => {
  renderLogin();
  ['Doctor', 'Nurse', 'Patient'].forEach((name) => expect(screen.getByRole('tab', { name })).toBeInTheDocument());
});

test('the doctor lands on the dashboard', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'doctor' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in as Doctor' }));
  expect(await screen.findByText('Staff dashboard', {}, { timeout: 5000 })).toBeInTheDocument();
});

test('the guest logs in with the room number and lands on the patient portal', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'SR-214' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in as Patient' }));
  expect(await screen.findByText('Patient portal', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(getCurrentUser().role).toBe('patient');
});

test('a wrong role is rejected', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'nurse' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Doctor' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in as Doctor' }));
  expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(/not a doctor account/i);
});

test('a guest can report an emergency from the login page without an account', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: /report an emergency/i }));
  const dialog = screen.getByRole('dialog', { name: /report an emergency/i });
  expect(dialog).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: 'Near drowning' } });
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Coral Bay pool' } });
  fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '+49 1511234567' } });
  // near drowning: no photo needed – the report goes straight away
  fireEvent.click(screen.getByRole('button', { name: /send alert/i }));

  // a guest's report goes straight to the doctor, like everyone's
  await waitFor(() => expect(getActiveEmergencies()[0]).toEqual(expect.objectContaining({
    status: 'Sent',
    location: 'Coral Bay pool', reporterRole: 'guest', reportedByPatient: true, phone: '+49 1511234567',
  })));
  expect(getCurrentUser()).toBeNull();
});

test('the language pills translate the page; Arabic is right to left', () => {
  const { container } = renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'DE' }));
  expect(screen.getByRole('heading', { name: 'Willkommen zurück' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Arzt' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'ع' }));
  expect(screen.getByRole('heading', { name: 'مرحبًا بعودتك' })).toBeInTheDocument();
  // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
  expect(container.querySelector('.login-page')).toHaveAttribute('dir', 'rtl');
  expect(localStorage.getItem('resortClinicLanguage')).toBe('ar');
});

test('"Forgot password?" sends a reset request that the doctor sees', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.change(screen.getByLabelText('Username or room number'), { target: { value: 'nurse' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  expect(await screen.findByRole('status')).toHaveTextContent(/request was sent/i);
  // the user sees what happens next, and can go back to the sign-in
  expect(screen.getByText(/6-digit temporary password/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
  expect(screen.queryByRole('dialog', { name: /forgot your password/i })).not.toBeInTheDocument();

  await login('doctor', '1234', 'doctor');
  expect(await listPasswordResetRequests()).toEqual([expect.objectContaining({ username: 'nurse', role: 'nurse' })]);
  logout();
});

test('the night picture shows from 19:00 to 06:00 or when Night shift was chosen', () => {
  const at = (hour) => new Date(2026, 11, 4, hour, 30);
  expect(isNightTime(at(13), 'light')).toBe(false);
  expect(isNightTime(at(6), null)).toBe(false);
  expect(isNightTime(at(19), 'light')).toBe(true);
  expect(isNightTime(at(2), 'light')).toBe(true);
  expect(isNightTime(at(13), 'dark')).toBe(true);
});

test('the moon/sun button switches the picture and the Night shift of the app', () => {
  const { container } = renderLogin();
  const scene = () => container.querySelector('.beach-scene').dataset.scene;
  const before = scene();
  fireEvent.click(screen.getByRole('button', { name: before === 'day' ? 'Night view' : 'Day view' }));
  expect(scene()).toBe(before === 'day' ? 'night' : 'day');
  expect(localStorage.getItem('resortClinicTheme')).toBe(before === 'day' ? 'dark' : 'light');
});

test('"Forgot password?" for a room asks for the phone number given to the hotel and the check-in date', async () => {
  renderLogin();
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.change(screen.getByLabelText('Username or room number'), { target: { value: 'SR-214' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please enter your phone number and your check-in date.');

  fireEvent.change(screen.getByLabelText('Phone number you gave the hotel'), { target: { value: '0151 22334455' } });
  fireEvent.change(screen.getByLabelText('Check-in date at the hotel'), { target: { value: getPatient(1).arrivalDate } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  expect(await screen.findByRole('status')).toHaveTextContent(/request was sent/i);

  await login('sunrise', '1234', 'hotel'); // the hotel reception handles guest requests
  expect(await listPasswordResetRequests()).toEqual([expect.objectContaining({ username: 'SR-214', identityChecked: true })]);
  logout();
});
