import { render, screen } from '@testing-library/react';
import App from './App';
import { login } from './utils/auth';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/login');
});

test('renders the clinic login page', () => {
  render(<App />);

  expect(screen.getByText(/welcome back/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/enter your username/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/enter your password/i)).toBeInTheDocument();
});

test('a patient who opens a staff page is sent to the patient portal', async () => {
  await login('SR-214', '1234', 'patient');
  window.history.replaceState({}, '', '/patients');
  render(<App />);

  expect(await screen.findByText('Hello, Anna', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.queryByText('Patient Records')).not.toBeInTheDocument(); // not in the menu either
});

test('a nurse cannot open the monthly statistics', async () => {
  await login('nurse', '1234', 'nurse');
  window.history.replaceState({}, '', '/statistics');
  render(<App />);

  expect(await screen.findByText(/planned today/i, {}, { timeout: 5000 })).toBeInTheDocument();
});
