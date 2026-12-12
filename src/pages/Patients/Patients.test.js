import { localISO } from '../../utils/dates';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Patients, { missingPatientFields } from './Patients';
import { login } from '../../utils/auth';
import { getPatients, savePatient } from '../../utils/patientStore';
import { addEncounter } from '../../utils/encounterStore';
import { isValidPhone } from './formOptions';

function IntakeTarget() {
  return <p data-testid="intake-target">{useLocation().search}</p>;
}

function renderPage(entry = '/patients') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Patients />
    </MemoryRouter>
  );
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  await login('nurse', '1234', 'nurse');
});

// The patient details form is opened with /patients?new=1 (the "Register patient details" link of the intake form)
function openNewPatientForm(container, { name, dob, phone }) {
  fireEvent.change(container.querySelector('input[name="name"]'), { target: { value: name } });
  fireEvent.change(container.querySelector('input[name="dateOfBirth"]'), { target: { value: dob } });
  fireEvent.change(container.querySelector('input[name="nationality"]'), { target: { value: 'Egyptian' } });
  fireEvent.change(container.querySelector('select[name="gender"]'), { target: { value: 'Female' } });
  fireEvent.change(container.querySelector('input[name="room"]'), { target: { value: '501' } });
  fireEvent.change(screen.getByLabelText('Telephone - number'), { target: { value: phone } });
}

test('there is no age input: the age is calculated from the date of birth (TA comment 3)', () => {
  const { container } = renderPage('/patients?new=1');
  expect(container.querySelector('[name="age"]')).toBeNull();
  const dob = new Date();
  dob.setFullYear(dob.getFullYear() - 40);
  dob.setDate(dob.getDate() - 1);
  fireEvent.change(container.querySelector('input[name="dateOfBirth"]'), { target: { value: localISO(dob) } });
  expect(screen.getByLabelText('Calculated age')).toHaveTextContent('40 (calculated)');
});

test('a date of birth in the future is refused', () => {
  const { container } = renderPage('/patients?new=1');
  openNewPatientForm(container, { name: 'Baby Test', dob: '2099-01-01', phone: '1001234567' });
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/cannot be in the future/i);
});

test('the phone number must match the country code', () => {
  const { container } = renderPage('/patients?new=1');
  openNewPatientForm(container, { name: 'Omar Test', dob: '1990-05-05', phone: '12345' });
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/does not match \+20/);
  expect(isValidPhone('+20', '1001234567')).toBe(true);
  expect(isValidPhone('+48', '501234567')).toBe(true);
});

test('a new patient is saved in the shared store and shows the calculated age', async () => {
  const { container, unmount } = renderPage('/patients?new=1');
  openNewPatientForm(container, { name: 'Omar Test', dob: '1990-05-05', phone: '1001234567' });
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  await waitFor(() => expect(getPatients().some((p) => p.name === 'Omar Test' && p.age === undefined)).toBe(true));
  unmount();

  // Back on Patient Records later: the new patient is in the list with the age calculated
  renderPage();
  fireEvent.click(screen.getAllByText('Omar Test')[0]);
  expect(screen.getByRole('heading', { name: 'Omar Test' })).toBeInTheDocument();
  expect(screen.getByText(/^\d+ years$/)).toBeInTheDocument();
});

test('the record shows the visit history from the encounter store', () => {
  addEncounter({ patientId: 1, complaint: 'Ear pain', classification: 'Other', diagnosis: 'Otitis externa' });
  renderPage(); // Anna Müller is selected first
  expect(screen.getByText('Otitis externa')).toBeInTheDocument();
});

test('the record shows the room login read-only – the hotel opens and closes it, not the clinic', async () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: /Anna Müller/ }));
  expect(await screen.findByText(/Room login/)).toHaveTextContent(/SR-214 until .* opened by the hotel at check-in/);
  expect(screen.queryByRole('button', { name: /check in|check out/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Ivan Petrov/ }));
  expect(await screen.findByText(/No room login/)).toHaveTextContent(/same name and date of birth is\s+linked/);
});

test('a resort employee: the hotel registers the phone account, the clinic cannot create one', async () => {
  savePatient({ id: 3, name: 'Sara Hassan', patientType: 'Staff', phone: '+20 1001234567', nationality: 'Egyptian', room: '305' });
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: /Sara Hassan/ }));
  expect(screen.getByText(/The hotel registers employees/)).toHaveTextContent('+201001234567');
  expect(screen.queryByRole('button', { name: /create portal account/i })).not.toBeInTheDocument();
});

test('saving a new patient goes straight to the intake form of that patient', async () => {
  const { container } = render(
    <MemoryRouter initialEntries={['/patients?new=1']}>
      <Routes>
        <Route path="/patients" element={<Patients />} />
        <Route path="/patient-intake" element={<IntakeTarget />} />
      </Routes>
    </MemoryRouter>
  );
  openNewPatientForm(container, { name: 'Lina Test', dob: '1990-05-05', phone: '1001234567' });
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  const target = await screen.findByTestId('intake-target');
  const saved = getPatients().find((p) => p.name === 'Lina Test');
  expect(target).toHaveTextContent(`?patient=${saved.id}&mode=print&new=1`);
});

test('the New patient button opens the intake form (print it blank or register the patient)', () => {
  render(
    <MemoryRouter initialEntries={['/patients']}>
      <Routes>
        <Route path="/patients" element={<Patients />} />
        <Route path="/patient-intake" element={<IntakeTarget />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: /new patient/i }));
  expect(screen.getByTestId('intake-target')).toHaveTextContent('?mode=print&new=1');
});

test('mandatory fields are marked with * and listed when missing; optional ones may stay empty', async () => {
  const { container } = renderPage('/patients?new=1');
  expect(screen.getByText(/Fields with/)).toHaveTextContent('Fields with * must be filled; everything else is optional.');
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please fill in: Full name, Date of birth, Gender, Nationality.');
  expect(container.querySelector('input[name="name"]')).toHaveAttribute('aria-invalid', 'true');
  expect(container.querySelector('input[name="passport"]')).not.toHaveAttribute('required'); // optional

  // a place of stay needs a room; a "Yes" needs its details
  openNewPatientForm(container, { name: 'Lina Test', dob: '1990-05-05', phone: '' });
  fireEvent.change(container.querySelector('input[name="room"]'), { target: { value: '' } });
  fireEvent.change(container.querySelector('input[name="placeOfStay"]'), { target: { value: 'Sunrise Resort' } });
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Allergic to any medicine?' })).getByLabelText('Yes'));
  fireEvent.click(screen.getByRole('button', { name: 'Save patient' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please fill in: Room number, Medicine allergy – specify.');
});

test('missingPatientFields: only identity, the room of a place of stay and the details of a Yes', () => {
  const ok = { name: 'A B', dateOfBirth: '1990-01-01', gender: 'Male', nationality: 'German', patientType: 'Guest', placeOfStay: '', room: '' };
  expect(missingPatientFields(ok)).toEqual([]); // phone, address, stay dates … are optional
  expect(missingPatientFields({ ...ok, insurance: true, insuranceDetails: ' ' })).toEqual(['Insurance – specify']);
});

test('a non-guest needs a stay place name or an address, but no room', () => {
  const base = { name: 'Karim Saleh', dateOfBirth: '1985-03-02', gender: 'Male', nationality: 'Egyptian', patientType: 'Non-guest' };
  expect(missingPatientFields(base)).toEqual(['Stay place name or current address']);
  expect(missingPatientFields({ ...base, placeOfStay: 'Blue Lagoon Apartments' })).toEqual([]); // no room number needed
  expect(missingPatientFields({ ...base, address: 'El Kawther, Hurghada' })).toEqual([]);
  expect(missingPatientFields({ ...base, gender: '' })).toContain('Gender');
});

test('the hotel owns the stay: checked-in guests are filtered and their stay dates cannot be edited here', async () => {
  const { container } = renderPage('/patients?patient=1'); // Anna Müller is checked in to SR-214 (demo stays)
  const list = container.querySelector('.pt-list');
  fireEvent.click(screen.getByRole('button', { name: 'In the hotel' }));
  expect(await within(list).findByText('Anna Müller')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Checked out' }));
  expect(within(list).queryByText('Anna Müller')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));

  // her stays (this one and last year's, checked out) are shown on the record
  const stays = screen.getByRole('region', { name: 'Hotel stays' });
  expect(within(stays).getByText('In the hotel now')).toBeInTheDocument();
  expect(within(stays).getByText(/Checked out .* left early/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(screen.getByRole('note')).toHaveTextContent(/come from the reception/);
  expect(container.querySelector('input[name="departureDate"]')).toHaveAttribute('readonly');
  expect(container.querySelector('input[name="room"]')).toHaveAttribute('readonly');
  expect(container.querySelector('select[name="patientType"]')).toBeDisabled();
  expect(container.querySelector('input[name="name"]')).not.toHaveAttribute('readonly'); // the clinic still edits the rest
});
