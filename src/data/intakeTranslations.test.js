import { intakeTranslations } from './intakeTranslations';

const languages = Object.keys(intakeTranslations);
const english = intakeTranslations.en;

test('the form exists in all 6 languages', () => {
  expect(languages.sort()).toEqual(['ar', 'de', 'en', 'it', 'pl', 'ru']);
});

test.each(languages)('%s has all 31 questions', (code) => {
  expect(intakeTranslations[code].questions).toHaveLength(31);
  intakeTranslations[code].questions.forEach((q) => expect(q.trim()).not.toBe(''));
});

test.each(languages)('%s has no hotel name field (TA comment 4)', (code) => {
  expect(intakeTranslations[code].fields.hotelName).toBeUndefined();
});

test.each(languages)('%s has every field and section label of the English form', (code) => {
  const t = intakeTranslations[code];
  Object.keys(english.fields).forEach((key) => expect(t.fields[key]).toBeTruthy());
  Object.keys(english.sections).forEach((key) => expect(t.sections[key]).toBeTruthy());
  expect(t.yes).toBeTruthy();
  expect(t.no).toBeTruthy();
});
