import { uniqueNames } from './medicineApi';

test('the same medicine in other spellings is shown once, starting with a capital letter', () => {
  expect(uniqueNames(['paracetamol', 'codeine and paracetamol', 'Paracetamol', 'Paracétamol', null, 'OMEPRAZOLE', 'omeprazole']))
    .toEqual(['Paracetamol', 'Codeine and paracetamol', 'OMEPRAZOLE']);
});
