import { render, screen } from '@testing-library/react';
import FollowUpReach, { followUpReach } from './FollowUpReach';
import { localISOInDays } from '../../utils/dates';

const anna = { id: 1, name: 'Anna Müller', patientType: 'Guest' };
const rooms = [{ roomId: 'SR-214', occupied: true, patientId: 1, checkOutDate: '2026-12-20' }];

test('a checked-in guest sees the follow-up in the room login', () => {
  expect(followUpReach(anna, rooms, '2026-12-18')).toEqual({ kind: 'success', text: expect.stringMatching(/room login SR-214/) });
});

test('a follow-up after the departure is a warning', () => {
  expect(followUpReach(anna, rooms, '2026-12-21')).toEqual({ kind: 'warning', text: expect.stringMatching(/leaves on 2026-12-20/) });
});

test('a guest without a room login gets it when the hotel checks them in', () => {
  expect(followUpReach({ ...anna, id: 9 }, rooms, '2026-12-18').text).toMatch(/as soon as the hotel checks Anna in/);
  expect(followUpReach({ id: 3, name: 'Sara Hassan', patientType: 'Staff' }, rooms, '').text).toMatch(/employee portal/);
});

test('on the visit form (demo data: Anna is in SR-214)', async () => {
  localStorage.clear();
  render(<FollowUpReach patient={anna} date={localISOInDays(2)} />);
  expect(await screen.findByRole('note')).toHaveTextContent('Anna sees this follow-up in room login SR-214');
});
