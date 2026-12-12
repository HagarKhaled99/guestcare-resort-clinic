import { intakeToApi, submitIntake } from './intakeApi';
import fakeBackend from '../../utils/fakeBackend';

const allNo = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i, 'no']));

test('questions are numbered from 1 for the backend; women-only questions are left out for men', () => {
  const request = intakeToApi({
    answers: { ...allNo, 13: 'yes' }, details: { 13: ' Penicillin ' }, sex: 'male', language: 'de', signedDate: '2026-12-04',
  });
  expect(request.sex).toBe('MALE');
  expect(request.answers[14]).toEqual({ answer: 'YES', details: 'Penicillin' }); // question 14 = index 13
  expect(request.answers[1]).toEqual({ answer: 'NO', details: null });
  expect(request.answers[29]).toBeUndefined(); // pregnancy – not asked for men
  expect(Object.keys(request.answers)).toHaveLength(29);
});

test('submitIntake posts to the patient and passes on the backend answer', async () => {
  const api = fakeBackend({ 'POST /api/patients/3/intake-forms': { allergies: 'Penicillin', chronicDiseases: '', currentMedicines: '' } });
  const result = await submitIntake(3, { answers: allNo, details: {}, sex: 'female', language: 'ar', signedDate: '2026-12-04' });
  expect(result.allergies).toBe('Penicillin');
  expect(api.calls[0]).toEqual(expect.objectContaining({ method: 'POST', path: '/api/patients/3/intake-forms' }));
  expect(Object.keys(api.calls[0].body.answers)).toHaveLength(31);
  api.stop();
});
