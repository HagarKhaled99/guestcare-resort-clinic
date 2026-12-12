// Rules of the 31-question intake form (owner: Marvey).
// Indexes are 0-based (index 0 = question 1), like intakeTranslations.questions.
// Same rules as IntakeRules.java in the backend (which uses 1-based numbers).

export const QUESTION_COUNT = 31;

export const SECTIONS = [
  { key: 'complaint', start: 0, end: 13 },
  { key: 'allergies', start: 13, end: 18 },
  { key: 'medicines', start: 18, end: 20 },
  { key: 'history', start: 20, end: 28 },
  { key: 'womenOnly', start: 28, end: 30 },
  { key: 'insurance', start: 30, end: 31 },
];

/** "If yes, please specify" is required for these questions (TA comment 2). */
export const DETAIL_QUESTIONS = [12, 13, 16, 18, 26, 27, 30];

/** Only asked (and only mandatory) for women. */
export const WOMEN_ONLY = [28, 29];

const HISTORY_LABELS = {
  20: 'High blood pressure', 21: 'Diabetes', 22: 'Heart disease',
  23: 'Asthma or lung disease', 24: 'Epilepsy or seizures', 25: 'Kidney or liver disease',
};

// Today's complaint -> suggested case classification (first match wins)
const CLASSIFICATION_BY_COMPLAINT = [
  [3, 'Cardiac'], [2, 'Respiratory'], [0, 'Respiratory'], [1, 'Respiratory'],
  [4, 'Gastrointestinal'], [5, 'Gastrointestinal'], [6, 'Gastrointestinal'],
  [10, 'Injury / Trauma'], [8, 'Heat-related'], [9, 'Skin & Allergy'],
];

const yes = (answers, i) => answers[i] === 'yes';
const detail = (details, i, fallback) => (details[i] || '').trim() || fallback;

/** Questions that apply: women-only questions are skipped for men. */
export const appliesTo = (index, sex) => !(WOMEN_ONLY.includes(index) && sex === 'male');

/**
 * Every problem that stops the form from being saved: [{ index, message }].
 * Empty array = the form is complete.
 */
export function validateAnswers(answers, details, sex) {
  const problems = [];
  if (!sex) problems.push({ index: -1, message: 'Choose the gender of the patient.' });
  for (let i = 0; i < QUESTION_COUNT; i += 1) {
    if (!appliesTo(i, sex)) continue;
    if (answers[i] !== 'yes' && answers[i] !== 'no') {
      problems.push({ index: i, message: `Question ${i + 1} needs Yes or No.` });
    } else if (yes(answers, i) && DETAIL_QUESTIONS.includes(i) && !(details[i] || '').trim()) {
      problems.push({ index: i, message: `Question ${i + 1}: please specify.` });
    }
  }
  return problems;
}

/** What is saved in the patient record (link "Intake form -> Patient record"). */
export function recordUpdate(answers, details) {
  const allergies = [];
  if (yes(answers, 13)) allergies.push(detail(details, 13, 'Medicine allergy'));
  if (yes(answers, 14)) allergies.push('Penicillin / antibiotics');
  if (yes(answers, 15)) allergies.push('Aspirin / painkillers');
  if (yes(answers, 16)) allergies.push(`Food: ${detail(details, 16, 'unspecified')}`);
  if (yes(answers, 17)) allergies.push('History of severe allergic reaction');

  const chronic = Object.entries(HISTORY_LABELS).filter(([i]) => yes(answers, Number(i))).map(([, label]) => label);
  if (yes(answers, 26)) chronic.push(detail(details, 26, 'Other long-term illness'));
  if (yes(answers, 27)) chronic.push(`Surgery: ${detail(details, 27, 'unspecified')}`);

  const medicines = [];
  if (yes(answers, 18)) medicines.push(detail(details, 18, 'Yes'));
  if (yes(answers, 19)) medicines.push('Takes blood thinners');

  return {
    allergies: allergies.length ? allergies.join(', ') : 'None',
    chronicDiseases: chronic.join(', '),
    medications: medicines.join(', '),
  };
}

/** Safety warnings shown while the nurse enters the answers. */
export function safetyWarnings(answers) {
  const warnings = [];
  if ([13, 14, 15, 16, 17].some((i) => yes(answers, i))) warnings.push('Allergy reported – check before prescribing.');
  if (yes(answers, 17)) warnings.push('History of severe allergic reaction.');
  if (yes(answers, 19)) warnings.push('Takes blood thinners – bleeding risk.');
  if (yes(answers, 28)) warnings.push('May be pregnant – check medicines and X-rays.');
  return warnings;
}

export function suggestedClassification(answers) {
  const match = CLASSIFICATION_BY_COMPLAINT.find(([i]) => yes(answers, i));
  return match ? match[1] : '';
}

// No hotel name (TA comment 4): the clinic serves several hotels – the place of stay is in the patient record.
export const PERSONAL_FIELDS = [
  'fullName', 'dateOfBirth', 'nationality', 'roomNumber', 'telephone', 'homeAddress',
  'arrivalDate', 'departureDate', 'travelCompany', 'tourGuideTelephone',
];

// Printed form for a chosen patient: the personal part is filled in from the patient record.
export const RECORD_VALUE = {
  fullName: (p) => p.name,
  dateOfBirth: (p) => p.dateOfBirth || p.dob,
  nationality: (p) => p.nationality,
  roomNumber: (p) => [p.placeOfStay, p.room].filter(Boolean).join(', '),
  telephone: (p) => p.phone,
  homeAddress: (p) => p.address,
  arrivalDate: (p) => p.arrivalDate,
  departureDate: (p) => p.departureDate,
  travelCompany: (p) => p.travelCompany,
  tourGuideTelephone: (p) => p.guidePhone,
};
