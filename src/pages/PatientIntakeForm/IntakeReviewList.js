import { useCallback, useEffect, useState } from 'react';
import { getPatient } from '../../utils/patientStore';
import { listIntakeToReview, verifyIntake } from '../../utils/intakeSelfStore';
import { intakeTranslations } from '../../data/intakeTranslations';
import { AlertIcon } from '../../components/Icons';

/**
 * Forms patients filled in the app, waiting for the nurse or doctor (clinical feedback, Dec 2026). Staff go through
 * the answers with the patient, then press "Reviewed": only then the allergies, illnesses and medicines reach the
 * patient record. The signed paper form is still printed and signed for the legal file.
 */
function IntakeReviewList() {
  const [forms, setForms] = useState([]);
  const [message, setMessage] = useState('');
  const reload = useCallback(() => listIntakeToReview().then(setForms), []);
  useEffect(() => {
    reload();
  }, [reload]);

  if (forms.length === 0) return null;

  const review = async (form) => {
    const result = await verifyIntake(form.id);
    setMessage(result.ok ? `${getPatient(form.patientId)?.name || 'Patient'}: answers reviewed and saved in the record.` : result.message);
    reload();
  };

  return (
    <section className="card intake-review no-print" aria-label="Filled in by patients">
      <h2>Filled in by patients – to review <span className="nav-count">{forms.length}</span></h2>
      <p className="intake-review-hint">Check the answers with the patient, then press Reviewed. Print the form for the signature.</p>
      {message && <p className="intake-review-msg" role="status">{message}</p>}
      <ul>
        {forms.map((form) => (
          <li key={form.id}>
            <div>
              <strong>{getPatient(form.patientId)?.name || `Patient ${form.patientId}`}</strong>
              <small> · {intakeTranslations[form.language]?.languageName || form.language} · {String(form.createdAt).slice(0, 10)}</small>
              <p>Allergies: {form.allergies || 'None'}{form.chronicDiseases && <> · Illnesses: {form.chronicDiseases}</>}
                {form.medications && <> · Medicines: {form.medications}</>}</p>
              {form.warnings.map((w) => <p key={w} className="intake-review-warning"><AlertIcon size={13} /> {w}</p>)}
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => review(form)}
                    aria-label={`Reviewed – ${getPatient(form.patientId)?.name || form.patientId}`}>Reviewed</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default IntakeReviewList;
