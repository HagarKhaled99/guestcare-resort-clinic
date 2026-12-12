import { localISO } from '../../utils/dates';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Encounter from './Encounter';
import { login } from '../../utils/auth';
import { getTotalStock, getStockMovements } from '../../utils/medicationStore';
import { getEncountersForPatient } from '../../utils/encounterStore';
import { addFollowUp, getFollowUp, getFollowUpsForPatient } from '../../utils/followUpStore';

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
};

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Encounter />
    </MemoryRouter>
  );
}

/** Fills the mandatory parts: a symptom and a diagnosis. */
function fillMinimum(container) {
  fireEvent.click(screen.getByRole('button', { name: 'Fever' }));
  const diagnosis = container.querySelector('select[name="diagnosis"]');
  fireEvent.change(diagnosis, { target: { value: diagnosis.options[1].value } });
}

function prescribe(container, medicineName, quantity) {
  const select = container.querySelector('.enc-rx select');
  const option = [...select.options].find((o) => o.textContent.startsWith(medicineName));
  fireEvent.change(select, { target: { value: option.value } });
  fireEvent.change(screen.getByLabelText('Quantity (units)'), { target: { value: String(quantity) } });
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  await login('doctor', '1234', 'doctor');
});

test('saving a prescription takes the units out of stock (TA comment 7)', () => {
  const { container } = renderAt('/encounter?patient=2');
  const before = getTotalStock(1); // Paracetamol
  fillMinimum(container);
  prescribe(container, 'Paracetamol', 10);
  fireEvent.click(screen.getByRole('button', { name: 'Add medicine' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));

  expect(screen.getByText(/visit saved – stock updated/i)).toBeInTheDocument();
  expect(getTotalStock(1)).toBe(before - 10);
  expect(getStockMovements()[0]).toEqual(expect.objectContaining({ type: 'DISPENSED', quantity: -10 }));
  expect(getEncountersForPatient(2)[0].prescriptions[0]).toEqual(
    expect.objectContaining({ name: 'Paracetamol 500mg', quantity: 10 })
  );
});

test('more than the stock cannot be prescribed', () => {
  const { container } = renderAt('/encounter?patient=2');
  prescribe(container, 'Ibuprofen', 9999);
  fireEvent.click(screen.getByRole('button', { name: 'Add medicine' }));
  expect(screen.getByText(/only \d+ units of Ibuprofen/i)).toBeInTheDocument();
});

test('the doctor is warned about an allergy (Anna is allergic to penicillin)', () => {
  const { container } = renderAt('/encounter?patient=1');
  prescribe(container, 'Amoxicillin', 2);
  expect(screen.getByRole('alert')).toHaveTextContent(/penicillin/i);
});

test('the follow-up is saved once, in the shared list, and double booking is refused', () => {
  addFollowUp({ patientId: 4, date: inDays(9), time: '10:00', reason: 'Taken slot' });
  const { container } = renderAt('/encounter?patient=2');
  fillMinimum(container);
  fireEvent.click(screen.getByLabelText('Yes'));
  fireEvent.change(container.querySelector('input[name="followUpDate"]'), { target: { value: inDays(9) } });
  fireEvent.change(container.querySelector('select[name="followUpTime"]'), { target: { value: '10:00' } });
  fireEvent.change(container.querySelector('input[name="followUpReason"]'), { target: { value: 'Throat re-check' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));
  expect(screen.getByText(/already booked/i)).toBeInTheDocument();

  fireEvent.change(container.querySelector('select[name="followUpTime"]'), { target: { value: '10:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));
  const planned = getFollowUpsForPatient(2).find((f) => f.reason === 'Throat re-check');
  expect(planned).toEqual(expect.objectContaining({ source: 'ENCOUNTER', status: 'Upcoming', time: '10:30' }));
});

test('"Start visit" link: saving the encounter completes the follow-up', () => {
  const { container } = renderAt('/encounter?patient=2&followUp=1');
  expect(screen.getByText(/saving this visit marks the follow-up as completed/i)).toBeInTheDocument();
  fillMinimum(container);
  fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));
  expect(getFollowUp(1).status).toBe('Completed');
});

test('a nurse cannot save a visit', async () => {
  sessionStorage.clear();
  await login('nurse', '1234', 'nurse');
  renderAt('/encounter?patient=2');
  expect(screen.getByRole('button', { name: 'Save visit' })).toBeDisabled();
});

test('each part of the form opens and closes with the arrow next to its title', async () => {
  await login('doctor', '1234', 'doctor');
  renderAt('/encounter');
  const toggle = screen.getByRole('button', { name: 'Treatment & instructions' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('button', { name: 'Add medicine' })).not.toBeInTheDocument(); // hidden part

  fireEvent.click(screen.getByRole('button', { name: 'Close all' }));
  expect(screen.getByRole('button', { name: 'Chief complaint' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Open all' }));
  expect(screen.getByRole('button', { name: 'Add medicine' })).toBeInTheDocument();
});

test('the nurse can prepare a visit but sees no diagnosis, treatment or prescription fields', async () => {
  await login('nurse', '1234', 'nurse');
  const { container } = renderAt('/encounter?patient=1');
  expect(container.querySelector('select[name="diagnosis"]')).toBeNull();
  expect(container.querySelector('select[name="investigation"]')).toBeNull();
  expect(screen.getByText(/entered by the doctor/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save visit' })).toBeDisabled();
});

test('"Other" in investigations and management lets the doctor write the detail', async () => {
  await login('doctor', '1234', 'doctor');
  const { container } = renderAt('/encounter?patient=1');
  fireEvent.change(container.querySelector('select[name="investigation"]'), { target: { value: 'Other (specify)' } });
  fireEvent.change(container.querySelector('select[name="disposition"]'), { target: { value: 'Other (specify)' } });
  expect(screen.getByLabelText('Investigations - other')).toBeInTheDocument();
  expect(screen.getByLabelText('Management - other')).toBeInTheDocument();
});
