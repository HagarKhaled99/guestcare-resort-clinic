import { localISO } from '../../utils/dates';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import FollowUps from './FollowUps';
import BookAppointmentForm from './BookAppointmentForm';
import { requestAppointment, getFollowUps, addFollowUp, markMissed, getFollowUp, bookableSlots } from '../../utils/followUpStore';
import fakeBackend from '../../utils/fakeBackend';

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
};

function ShowLocation() {
  const location = useLocation();
  return <p>Now at {location.pathname}{location.search}</p>;
}

function renderPage(url = '/follow-ups') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/follow-ups" element={<FollowUps />} />
        <Route path="/encounter" element={<ShowLocation />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => localStorage.clear());

test('displays follow-up appointments from the shared store', () => {
  renderPage();
  expect(screen.getByText('Ivan Petrov')).toBeInTheDocument();
  expect(screen.getByText('Sara Hassan')).toBeInTheDocument();
});

test('filters upcoming appointments', () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: /^Upcoming/ }));
  expect(screen.getByText('Anna Müller')).toBeInTheDocument();
  expect(screen.queryByText('Ivan Petrov')).not.toBeInTheDocument();
});

test('adds a new follow-up and refuses double booking', () => {
  renderPage();
  const addOne = (patientId, reason) => {
    fireEvent.click(screen.getByRole('button', { name: /new follow-up/i }));
    fireEvent.change(screen.getByLabelText('Patient'), { target: { value: patientId } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: inDays(20) } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('Reason for follow-up'), { target: { value: reason } });
    fireEvent.click(screen.getByRole('button', { name: 'Add follow-up' }));
  };

  addOne('5', 'Recovery check');
  expect(screen.getByText('Recovery check')).toBeInTheDocument();

  addOne('4', 'Second one');
  expect(screen.getByRole('status')).toHaveTextContent(/already booked/);
  expect(screen.queryByRole('cell', { name: 'Second one' })).not.toBeInTheDocument(); // not in the table
});

test('mark missed is saved in the shared list', () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Mark Ivan Petrov as missed' }));
  fireEvent.click(screen.getByRole('button', { name: /^Missed/ }));
  expect(screen.getByText('Ivan Petrov')).toBeInTheDocument();
  expect(getFollowUps().find((f) => f.patientId === 2).status).toBe('Missed');
});

test('start visit opens the encounter linked to the follow-up', () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Start visit for Ivan Petrov' }));
  expect(screen.getByText(/Now at \/encounter\?patient=2&followUp=1/)).toBeInTheDocument();
});

test('the nurse confirms a patient booking request', () => {
  requestAppointment({ patientId: 1, date: inDays(6), time: '09:30', reason: 'Sunburn' });
  renderPage('/follow-ups?tab=Requested');
  expect(screen.getByText('Sunburn')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm request of Anna Müller' }));
  expect(screen.getByRole('status')).toHaveTextContent(/confirmed/i);
  expect(screen.queryByText('Sunburn')).not.toBeInTheDocument(); // left the Requested tab
});

// the day buttons are named like "Monday 7 December"
const dayName = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

test('booking: tap a day and a free time, write the reason, send the request', () => {
  const onBooked = jest.fn();
  render(<BookAppointmentForm patientId={1} onBooked={onBooked} />);
  fireEvent.click(screen.getByRole('button', { name: dayName(inDays(3)) }));
  fireEvent.click(screen.getByRole('button', { name: '09:00' }));
  expect(screen.getByRole('button', { name: /send request · .* 09:00/i })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Ear pain' } });
  fireEvent.click(screen.getByRole('button', { name: /send request/i }));

  expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ status: 'Requested', time: '09:00', date: inDays(3) }));
  // the time is now crossed out and cannot be chosen again
  expect(screen.getByRole('button', { name: '09:00 (taken)' })).toBeDisabled();
});

test('booking: taken times are crossed out and a time must be chosen', () => {
  requestAppointment({ patientId: 2, date: inDays(2), time: '10:30', reason: 'Someone else' });
  render(<BookAppointmentForm patientId={1} />);
  expect(screen.getAllByRole('button', { name: /^(mon|tue|wed|thu|fri|sat|sun)/i })).toHaveLength(7);
  fireEvent.click(screen.getByRole('button', { name: dayName(inDays(2)) }));
  expect(screen.getByRole('button', { name: '10:30 (taken)' })).toBeDisabled();
  expect(screen.getByText('Free times on ' + dayName(inDays(2)).split(' ')[0])).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /send request/i }));
  expect(screen.getByRole('status')).toHaveTextContent('Please tap one of the free times.');
});

test('a missed appointment can still be changed: undo or move it', () => {
  const { followUp } = addFollowUp({ patientId: 2, date: inDays(-1), time: '19:00', reason: 'Blood pressure check' });
  markMissed(followUp.id);
  renderPage('/follow-ups?tab=Missed');
  fireEvent.click(screen.getByRole('button', { name: 'Undo missed for Ivan Petrov' }));
  expect(screen.getByRole('status')).toHaveTextContent(/upcoming again/i);
  expect(getFollowUp(followUp.id).status).toBe('Upcoming');
});

test('just after midnight the booking starts today, not yesterday (local time, not UTC)', () => {
  jest.useFakeTimers('modern');
  jest.setSystemTime(new Date(2026, 11, 5, 0, 9)); // Saturday 5 December, 00:09
  try {
    render(<BookAppointmentForm patientId={1} />);
    const days = screen.getAllByRole('button', { name: /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i });
    expect(days[0]).toHaveAccessibleName('Saturday 5 December');
    expect(screen.queryByRole('button', { name: 'Friday 4 December' })).not.toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test('times that are already over today cannot be booked', () => {
  jest.useFakeTimers('modern');
  jest.setSystemTime(new Date(2026, 11, 5, 18, 10)); // 18:10 – evening period
  try {
    render(<BookAppointmentForm patientId={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Saturday 5 December' }));
    expect(screen.queryByRole('button', { name: '18:00' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '09:00' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '18:30' })).toBeEnabled();
  } finally {
    jest.useRealTimers();
  }
});

describe('booking with the backend: the free times come from the database', () => {
  // The patient's browser only holds her/his OWN bookings. Other patients' times are known only to the database,
  // so the portal must ask it – otherwise a time already on the doctor's schedule would look free.
  let api;
  afterEach(() => api.stop());

  test('times other patients booked are crossed out, a time taken meanwhile is refused', async () => {
    let taken = ['09:30', '10:00', '10:30'];
    api = fakeBackend({
      'GET /api/appointments/free-slots': (_, path) => {
        const date = path.split('date=')[1];
        return bookableSlots(date).filter((t) => !taken.includes(t));
      },
      'POST /api/appointments': () => ({ status: 409, message: 'The time is already booked. Please choose another time.' }),
      'GET /api/appointments/mine': [],
    });
    render(<BookAppointmentForm patientId={1} />);
    fireEvent.click(await screen.findByRole('button', { name: dayName(inDays(2)) }));
    expect(await screen.findByRole('button', { name: '09:30 (taken)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:00 (taken)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:30 (taken)' })).toBeDisabled();
    expect(api.calls.some((c) => c.path === `/api/appointments/free-slots?date=${inDays(2)}`)).toBe(true);

    // 09:00 looks free, but another patient takes it before this one presses "Send"
    fireEvent.click(screen.getByRole('button', { name: '09:00' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Ear pain' } });
    taken = [...taken, '09:00'];
    fireEvent.click(screen.getByRole('button', { name: /send request/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/already booked/i);
    expect(await screen.findByRole('button', { name: '09:00 (taken)' })).toBeDisabled();
  });

  test('a request counts as sent only when the database saved it', async () => {
    api = fakeBackend({
      'GET /api/appointments/free-slots': (_, path) => bookableSlots(path.split('date=')[1]),
      'POST /api/appointments': (body) => ({ id: 77, patientId: 1, source: 'PATIENT_BOOKING', status: 'REQUESTED', ...body }),
      'GET /api/appointments/mine': [],
    });
    const onBooked = jest.fn();
    render(<BookAppointmentForm patientId={1} onBooked={onBooked} />);
    fireEvent.click(await screen.findByRole('button', { name: dayName(inDays(3)) }));
    fireEvent.click(await screen.findByRole('button', { name: '18:30' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Ear pain' } });
    fireEvent.click(screen.getByRole('button', { name: /send request/i }));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ id: 77, status: 'Requested', time: '18:30' })));
    expect(api.calls).toContainEqual(expect.objectContaining({ method: 'POST', path: '/api/appointments', body: { date: inDays(3), time: '18:30', reason: 'Ear pain' } }));
  });
});
