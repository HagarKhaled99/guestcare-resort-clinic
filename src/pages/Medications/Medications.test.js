import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import Medications from './Medications';
import { login } from '../../utils/auth';
import { getTotalStock } from '../../utils/medicationStore';
import { searchMedicines } from './medicineApi';

jest.mock('./medicineApi', () => ({ searchMedicines: jest.fn() }));

beforeEach(async () => {
  // CRA resets mocks before every test, so the empty search answer is set here
  searchMedicines.mockResolvedValue([]);
  localStorage.clear();
  sessionStorage.clear();
});

test('the doctor can view the stock but has no Add button', async () => {
  await login('doctor', '1234', 'doctor');
  render(<Medications />);
  expect(screen.getByText('Stock overview')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /add medication/i })).not.toBeInTheDocument();
});

const openDrawer = () => {
  fireEvent.click(screen.getByRole('button', { name: /add medication/i }));
  return screen.getByRole('dialog', { name: 'Add medication' });
};

test('the side panel marks what is mandatory and does not save until it is filled', async () => {
  await login('nurse', '1234', 'nurse');
  render(<Medications />);
  const panel = openDrawer();
  fireEvent.click(within(panel).getByRole('button', { name: /receive into stock/i }));
  expect(within(panel).getByRole('alert')).toHaveTextContent('Please fill in: name, type, batch number, expiry date, quantity.');
  expect(within(panel).getByLabelText('Minimum stock')).not.toHaveAttribute('aria-required'); // optional

  fireEvent.change(within(panel).getByLabelText(/^Name/), { target: { value: 'Omeprazole 20mg' } });
  fireEvent.change(within(panel).getByLabelText('Batch number'), { target: { value: 'OME-001' } });
  fireEvent.change(within(panel).getByLabelText('Quantity'), { target: { value: '40' } });
  fireEvent.change(within(panel).getByLabelText('Expiry date'), { target: { value: '2030-01' } });
  fireEvent.click(within(panel).getByRole('button', { name: /receive into stock/i }));
  expect(within(panel).getByRole('alert')).toHaveTextContent('Please fill in: type.');

  fireEvent.click(within(panel).getByRole('checkbox', { name: 'Capsule' }));
  fireEvent.click(within(panel).getByRole('button', { name: /receive into stock/i }));
  expect(await screen.findByText(/40 units of Omeprazole 20mg/, {}, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getAllByText('OME-001').length).toBeGreaterThan(0);
});

test('a known medicine shows its batches ("140 left · May 2027"); ticking one adds to that batch', async () => {
  await login('nurse', '1234', 'nurse');
  render(<Medications />);
  const before = getTotalStock(2);
  const panel = openDrawer();

  fireEvent.change(within(panel).getByLabelText(/^Name/), { target: { value: 'Ibuprofen 400mg' } });
  expect(within(panel).getByText(/Already in stock/)).toBeInTheDocument();
  expect(within(panel).getByRole('checkbox', { name: 'Tablet' })).toBeChecked(); // type comes from the medicine
  const batches = within(panel).getByRole('group', { name: /Batch/ });
  fireEvent.click(within(batches).getByRole('checkbox', { name: /IBU-004 · \d+ left/ }));
  expect(within(panel).queryByLabelText('Batch number')).not.toBeInTheDocument();
  fireEvent.change(within(panel).getByLabelText('Quantity'), { target: { value: '12' } });
  fireEvent.click(within(panel).getByRole('button', { name: /receive into stock/i }));

  await waitFor(() => expect(getTotalStock(2)).toBe(before + 12));
});

test('Cancel and Esc close the panel', async () => {
  await login('nurse', '1234', 'nurse');
  render(<Medications />);
  fireEvent.click(within(openDrawer()).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  openDrawer();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('filters by status', async () => {
  await login('doctor', '1234', 'doctor');
  render(<Medications />);
  fireEvent.click(screen.getByRole('button', { name: /^Expired/ }));
  expect(screen.getByText('Hydrocortisone Cream 1%')).toBeInTheDocument();
  expect(screen.queryByText('Cetirizine 10mg')).not.toBeInTheDocument();
});

test('a suggested medicine name is chosen with one press, even while a new search is running', async () => {
  searchMedicines.mockResolvedValue(['Paracetamol', 'Codeine and paracetamol']);
  await login('nurse', '1234', 'nurse');
  render(<Medications />);
  const input = within(openDrawer()).getByLabelText(/^Name/);
  fireEvent.change(input, { target: { value: 'paractamol' } });
  const option = await screen.findByRole('option', { name: 'Paracetamol' });
  expect(screen.getByText('Suggestions from RxNav')).toBeInTheDocument();
  fireEvent.mouseDown(option); // chosen on press, before the list can change
  expect(input).toHaveValue('Paracetamol');
  expect(screen.queryByRole('listbox', { name: 'Medicine suggestions' })).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument(); // choosing a name does not close the panel
});
