// =============================================================
//  Intake form filled in by the PATIENT in the app, in their language (clinical feedback, Dec 2026).
//  It waits for the clinic: a nurse or the doctor reviews it with the patient, and only then are the allergies,
//  illnesses and medicines copied to the patient record. The signed paper form is still signed at the clinic.
//  Backend: POST /api/patients/me/intake-forms, GET /api/intake-forms/to-review, PATCH /api/intake-forms/{id}/verify.
// =============================================================
import { apiFetch, isBackendEnabled, notifyDataChanged } from './api';
import { getPatient, savePatient } from './patientStore';
import { intakeToApi } from '../pages/PatientIntakeForm/intakeApi';
import { recordUpdate, safetyWarnings, validateAnswers } from '../pages/PatientIntakeForm/intakeRules';

const KEY = 'patientIntakeForms';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
};
const save = (list) => localStorage.setItem(KEY, JSON.stringify(list));

/** API form -> { id, patientId, language, createdAt, allergies, chronicDiseases, medications, warnings }. */
const fromApi = (d) => ({
  id: d.id, patientId: d.patientId, language: d.language, createdAt: d.createdAt,
  allergies: d.allergies || 'None', chronicDiseases: d.chronicDiseases || '', medications: d.currentMedicines || '',
  warnings: d.warnings || [],
});

/** The patient sends the form. answers { 0: 'yes' | 'no', … }, details { 12: 'text' }, sex 'female' | 'male'. */
export async function submitOwnIntake({ patientId, language, sex, answers, details }) {
  const problems = validateAnswers(answers, details, sex);
  if (problems.length) return { ok: false, problems };
  if (isBackendEnabled()) {
    try {
      const { signedDate: _paper, ...body } = intakeToApi({ answers, details, sex, language, signedDate: null });
      await apiFetch('/api/patients/me/intake-forms', { method: 'POST', body });
    } catch (error) {
      return { ok: false, message: error.message };
    }
  } else {
    save([...load(), {
      id: Date.now(), patientId, language, sex, answers, details, createdAt: new Date().toISOString(), verified: false,
    }]);
  }
  notifyDataChanged();
  return { ok: true };
}

/** Forms patients filled in that wait for the nurse / doctor (oldest first). */
export async function listIntakeToReview() {
  if (isBackendEnabled()) {
    try {
      return (await apiFetch('/api/intake-forms/to-review')).map(fromApi);
    } catch {
      return [];
    }
  }
  return load().filter((f) => !f.verified).map((f) => ({
    id: f.id, patientId: f.patientId, language: f.language, createdAt: f.createdAt,
    ...recordUpdate(f.answers, f.details), warnings: safetyWarnings(f.answers),
  }));
}

/** Reviewed with the patient: the answers go to the patient record. */
export async function verifyIntake(id) {
  if (isBackendEnabled()) {
    try {
      await apiFetch(`/api/intake-forms/${id}/verify`, { method: 'PATCH' });
    } catch (error) {
      return { ok: false, message: error.message };
    }
  } else {
    const list = load();
    const form = list.find((f) => String(f.id) === String(id));
    if (!form || form.verified) return { ok: false, message: 'This form was already reviewed.' };
    const patient = getPatient(form.patientId);
    const update = recordUpdate(form.answers, form.details);
    if (patient) {
      savePatient({ ...patient, allergies: update.allergies, chronicDiseases: update.chronicDiseases, currentMedicines: update.medications });
    }
    form.verified = true;
    save(list);
  }
  notifyDataChanged();
  return { ok: true };
}
