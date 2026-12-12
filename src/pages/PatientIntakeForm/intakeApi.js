// Saving the intake answers in the database (owner: Marvey).
// The page counts the questions from 0, the backend from 1 (IntakeRules.java): question 1 = index 0.
import { apiFetch } from '../../utils/api';
import { QUESTION_COUNT, appliesTo } from './intakeRules';

/** answers { 0: 'yes', 1: 'no', ... } + details -> the SaveRequest of POST /api/patients/{id}/intake-forms. */
export function intakeToApi({ answers, details, sex, language, signedDate }) {
  const map = {};
  for (let i = 0; i < QUESTION_COUNT; i += 1) {
    if (!appliesTo(i, sex) || !answers[i]) continue; // women-only questions are not asked for men
    map[i + 1] = { answer: answers[i].toUpperCase(), details: (details[i] || '').trim() || null };
  }
  return { language, sex: String(sex).toUpperCase(), signedDate, answers: map };
}

/**
 * Saves the form; the backend checks the answers again and updates the patient record.
 * Returns { allergies, chronicDiseases, currentMedicines, warnings, suggestedClassification }.
 */
export function submitIntake(patientId, form) {
  return apiFetch(`/api/patients/${patientId}/intake-forms`, { method: 'POST', body: intakeToApi(form) });
}
