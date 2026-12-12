import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Emergency from './Emergency';
import { login } from '../../utils/auth';
import { addEmergencyAlert } from '../../utils/emergencyStorage';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

const PHOTO = 'data:image/png;base64,iVBORw0KGgo='; // a photo of the incident (optional for patients and guests)

/** Patients and guests: take/choose a photo and wait until it is shown. */
async function addPhoto() {
  fireEvent.change(screen.getByLabelText('Photo of the incident'),
    { target: { files: [new File(['photo'], 'incident.png', { type: 'image/png' })] } });
  await waitFor(() => expect(screen.getByRole('img', { name: 'The incident' })).toBeInTheDocument());
}

async function sendReport(type, location) {
  if (screen.queryByLabelText('Photo of the incident')) await addPhoto();
  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: type } });
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: location } });
  fireEvent.click(screen.getByRole('button', { name: /send alert/i }));
  await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
}

test('location is mandatory', async () => {
  await login('nurse', '1234', 'nurse');
  render(<Emergency />);
  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: 'Fall / injury' } });
  fireEvent.click(screen.getByRole('button', { name: /send alert/i }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/enter the location/i));
});

test('a nurse report appears in the list with status Sent', async () => {
  await login('nurse', '1234', 'nurse');
  render(<Emergency />);
  await sendReport('Heat stroke', 'Beach bar');
  expect(screen.getByText('Location: Beach bar')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /update to/i })).not.toBeInTheDocument(); // nurse cannot move it
});

test('only the doctor moves the alert forward – and the doctor only receives, he has no send form', async () => {
  addEmergencyAlert({ type: 'Chest pain', location: 'Lobby', reportedBy: 'Nurse Mona Ali', reporterRole: 'nurse' });
  await login('doctor', '1234', 'doctor');
  render(<Emergency />);
  expect(screen.queryByRole('button', { name: /send alert/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Update to Acknowledged' })[0]);
  await waitFor(() => expect(screen.getAllByText('Acknowledged').length).toBeGreaterThan(0));
});

test('a patient report is marked and the patient sees only their own reports', async () => {
  addEmergencyAlert({ type: 'Chest pain', location: 'Lobby', reportedBy: 'Nurse Mona Ali', reporterRole: 'nurse' });
  // an earlier guest of the same room (another patient) – must not be visible
  addEmergencyAlert({ type: 'Fall / injury', location: 'Old guest room', reporterRole: 'patient', reporterPatientId: 99, photo: PHOTO });
  // logged-in patient Anna Müller (patient 1)
  sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'sr-214', name: 'Anna Müller', role: 'patient', patientId: 1 }));
  render(<Emergency />);
  expect(screen.queryByText('Location: Lobby')).not.toBeInTheDocument();
  expect(screen.queryByText('Location: Old guest room')).not.toBeInTheDocument();

  await sendReport('Allergic reaction', 'Sunrise Resort room 214');
  expect(screen.getByRole('status')).toHaveTextContent(/sent to the doctor/i);
  expect(screen.getByText(/your report reached the doctor/i)).toBeInTheDocument();
});

const patientReport = () => addEmergencyAlert({
  type: 'Sunburn', location: 'Sunrise Resort room 214', reportedBy: 'Anna Müller', reporterRole: 'patient', reporterPatientId: 1, photo: PHOTO,
});

test('a patient report goes straight to the doctor – the nurse cannot approve or decline it', async () => {
  patientReport();
  await login('nurse', '1234', 'nurse');
  const { unmount } = render(<Emergency />);
  expect(screen.getByText('Sunburn')).toBeInTheDocument(); // she sees it in the list
  expect(screen.queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /not an emergency/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /update to/i })).not.toBeInTheDocument();
  unmount();

  sessionStorage.clear();
  await login('doctor', '1234', 'doctor');
  render(<Emergency />);
  const card = within(screen.getByText('Sunburn').closest('article'));
  expect(card.getByRole('button', { name: 'Update to Acknowledged' })).toBeInTheDocument();
  expect(card.getByRole('button', { name: /not an emergency – answer/i })).toBeInTheDocument();
});

test('the doctor answers "not an emergency" with his advice and the patient reads it', async () => {
  patientReport();
  await login('doctor', '1234', 'doctor');
  const { unmount } = render(<Emergency />);
  const card = within(screen.getByText('Sunburn').closest('article'));
  fireEvent.click(card.getByRole('button', { name: /not an emergency – answer/i }));
  fireEvent.click(screen.getByRole('button', { name: /send the answer to the patient/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/write what the patient should do/i);
  fireEvent.change(screen.getByLabelText('Answer for the patient'), { target: { value: 'Use after-sun cream and come to the clinic at 18:00.' } });
  fireEvent.click(screen.getByRole('button', { name: /send the answer to the patient/i }));
  expect(await screen.findByText(/not an emergency – answer from/i)).toBeInTheDocument();
  expect(within(screen.getByText('Sunburn').closest('article')).queryByRole('button', { name: /update to|not an emergency/i })).not.toBeInTheDocument();
  unmount();

  sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'sr-214', name: 'Anna Müller', role: 'patient', patientId: 1 }));
  render(<Emergency />);
  expect(screen.getByText('Use after-sun cream and come to the clinic at 18:00.')).toBeInTheDocument();
  expect(screen.getByText('Answered by the doctor')).toBeInTheDocument();
});

test('injury: the photo box is shown big and the doctor sees the photo', async () => {
  sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'sr-214', name: 'Anna Müller', role: 'patient', patientId: 1 }));
  const { unmount } = render(<Emergency />);
  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: 'Fall / injury' } });
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Sunrise Resort room 214' } });
  expect(screen.getByText('A photo helps the doctor judge this faster.')).toBeInTheDocument();
  await addPhoto();
  fireEvent.click(screen.getByRole('button', { name: /send alert/i }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/sent to the doctor/i));
  unmount();

  sessionStorage.clear();
  await login('doctor', '1234', 'doctor');
  render(<Emergency />);
  expect(screen.getAllByRole('img', { name: 'The incident' })[0]).toHaveAttribute('src', expect.stringMatching(/^data:image\//));
});

test('chest pain: only a small "Add photo" link, the report goes without a photo and the doctor sees "No photo"', async () => {
  sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'sr-305', name: 'Hans Becker', role: 'patient', patientId: 1 }));
  const { unmount } = render(<Emergency />);
  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: 'Chest pain' } });
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Sunrise Resort room 305' } });
  expect(screen.queryByLabelText('Photo of the incident')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add photo (optional)' }));
  expect(screen.getByLabelText('Photo of the incident')).toBeInTheDocument(); // the link opens the picker
  fireEvent.click(screen.getByRole('button', { name: /send alert/i }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/sent to the doctor/i));
  unmount();

  sessionStorage.clear();
  await login('doctor', '1234', 'doctor');
  render(<Emergency />);
  expect(screen.getAllByText('No photo').length).toBeGreaterThan(0);
});

test('a patient sees "Call the doctor" first; the written report is step 2, optional and can be sent at once', async () => {
  sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'sr-214', name: 'Anna Müller', role: 'patient', patientId: 1 }));
  render(<Emergency />);
  const callBox = screen.getByRole('group', { name: 'Call the doctor first' });
  const step2 = screen.getByText('No answer? Send a written report');
  // the call comes first in the page, the report form after it
  expect(callBox.compareDocumentPosition(step2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText(/optional, but recommended/i)).toBeInTheDocument();
  const call = screen.getByRole('link', { name: /call dr\. mena/i });
  expect(call).toHaveAttribute('href', 'tel:+201000000001');
  fireEvent.click(screen.getByLabelText(/the doctor did not answer/i));
  fireEvent.change(screen.getByLabelText('Emergency type'), { target: { value: 'Chest pain' } });
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Sunrise Resort room 214' } });
  fireEvent.click(screen.getByRole('button', { name: /send/i }));
  const saved = JSON.parse(localStorage.getItem('resortClinicEmergencyAlerts') || '[]');
  expect(JSON.stringify(saved)).toMatch(/Called the doctor – no answer/);
});
