import { hotelCheckIn, hotelCheckOut } from './hotel';
import { listStays } from './stayStore';
import { localISOInDays } from './dates';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete process.env.REACT_APP_API_URL; // demo mode
});

const lea = { name: 'Lea Wagner', dateOfBirth: '1990-04-12', gender: 'Female', nationality: 'Austrian', phone: '+43 6641234567' };
const stay = (roomId, departure) => ({ roomId, guest: lea, arrivalDate: localISOInDays(0), departureDate: departure, password: 'sunny' });

test('the demo starts with Anna in SR-214 and her stay from last year', async () => {
  expect((await listStays('current')).map((s) => s.room)).toEqual(['SR-214']);
  expect(await listStays('checked-out')).toEqual([expect.objectContaining({ room: 'SR-118', guestName: 'Anna Müller' })]);
});

test('check-out keeps the stay as a checked-out guest; a returning guest gets a second stay', async () => {
  await hotelCheckIn(stay('DR-501', localISOInDays(5)));
  expect((await listStays('current')).map((s) => s.room)).toContain('DR-501');

  await hotelCheckOut('DR-501'); // five days early
  const [left] = await listStays('checked-out');
  expect(left).toEqual(expect.objectContaining({ room: 'DR-501', guestName: 'Lea Wagner', checkOutType: 'EARLY' }));

  const again = await hotelCheckIn(stay('CB-230', localISOInDays(2)));
  const leas = (await listStays('all')).filter((s) => String(s.patientId) === String(again.patientId));
  expect(leas.map((s) => s.room).sort()).toEqual(['CB-230', 'DR-501']);
});
