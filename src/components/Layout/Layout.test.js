import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './Layout';
import { login } from '../../utils/auth';
import { addEmergencyAlert } from '../../utils/emergencyStorage';
import * as sound from '../../utils/emergencySound';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('resortClinicEmergencyAlerts', '[]'); // no demo alerts: only the ones of the test
});
afterEach(() => jest.restoreAllMocks());

const renderLayout = (path = '/dashboard') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<Layout />}><Route path="*" element={<p>page</p>} /></Route></Routes>
  </MemoryRouter>,
);

test('several emergencies are listed one under the other, each with what happened and where', async () => {
  await login('doctor', '1234', 'doctor');
  addEmergencyAlert({ type: 'Near drowning', location: 'Sunrise Resort – main pool', description: 'Child pulled from the water', reporterRole: 'nurse', reportedBy: 'Nurse Mona Ali' });
  addEmergencyAlert({ type: 'Medical emergency', location: 'Sunrise Resort – room SR-305', description: 'Shaky and sweaty, low sugar?', reporterRole: 'patient', reporterPatientId: 2, reportedBy: 'Hans Becker' });
  renderLayout();

  const banner = screen.getByRole('alert', { name: 'Active emergencies' });
  expect(within(banner).getByText('2 active emergencies')).toBeInTheDocument();
  const items = within(banner).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('Medical emergency – Shaky and sweaty, low sugar?');
  expect(items[0]).toHaveTextContent('Sunrise Resort – room SR-305');
  expect(items[0]).toHaveTextContent('reported by patient');
  expect(items[1]).toHaveTextContent('Near drowning – Child pulled from the water');
  expect(items[1]).toHaveTextContent('Sunrise Resort – main pool');
});

test('a new emergency sounds the alarm for the doctor; he has an alarm button', async () => {
  const alarm = jest.spyOn(sound, 'soundEmergencyAlarm');
  await login('doctor', '1234', 'doctor');
  addEmergencyAlert({ type: 'Chest pain', location: 'Lobby', reporterRole: 'nurse', reportedBy: 'Nurse Mona Ali' });
  renderLayout();
  expect(alarm).toHaveBeenCalledWith(expect.objectContaining({ type: 'Chest pain' }));
  expect(screen.getByRole('button', { name: /turn on alarm/i })).toBeInTheDocument();
});

test('the nurse gets no alarm and no doctor banner', async () => {
  const alarm = jest.spyOn(sound, 'soundEmergencyAlarm');
  await login('nurse', '1234', 'nurse');
  addEmergencyAlert({ type: 'Chest pain', location: 'Lobby', reporterRole: 'nurse', reportedBy: 'Nurse Mona Ali' });
  renderLayout();
  expect(alarm).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert', { name: 'Active emergencies' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /alarm/i })).not.toBeInTheDocument();
});
