import React, { useEffect, useState } from 'react';
import { intakeTranslations } from '../../data/intakeTranslations';
import { getPatients, getPatient, updatePatient, persistPatient } from '../../utils/patientStore';
import { isBackendEnabled } from '../../utils/api';
import useClinicData from '../../utils/useClinicData';
import { submitIntake } from './intakeApi';
import { ScanUpload, ScanPreview, applyScan, DATE_KEYS, PERSONAL_KEYS, findPatientByName, patientFromScan } from './IntakeScan';
import { ScanIcon } from '../../components/Icons';
import {
  PERSONAL_FIELDS, RECORD_VALUE, SECTIONS, DETAIL_QUESTIONS, appliesTo, validateAnswers, recordUpdate, safetyWarnings, suggestedClassification,
} from './intakeRules';
import './PatientIntakeForm.css';
import IntakeReviewList from './IntakeReviewList';
import { localISO } from '../../utils/dates';
import { listStays } from '../../utils/stayStore';

const FORM_NUMBER = 'RC-INT-02';

/** Opened from Patient Records: /patient-intake?patient=7&mode=print (or mode=entry). */
function linkFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const patient = params.get('patient') ? getPatient(params.get('patient')) : null;
  return { patient, mode: params.get('mode') === 'entry' ? 'entry' : 'print', isNew: params.get('new') === '1' };
}

const sexOf = (p) => (p?.gender === 'Male' ? 'male' : p?.gender === 'Female' ? 'female' : '');

/**
 * Multilingual patient intake form (owner: Marvey).
 *  - "Print blank form": the paper form the patient fills in and signs, in their language.
 *  - "Enter answers": the nurse types in the ticked answers of the signed paper form.
 *  - "Scan completed form": the AI reads the signed form and fills in the answers as suggestions;
 *    unclear / empty answers are highlighted and must be checked before saving (IntakeScan.js).
 *    Every Yes/No is mandatory (TA comment 2); the answers are saved in the patient record.
 */
export default function PatientIntakeForm() {
  const [link] = useState(linkFromUrl);
  const [language, setLanguage] = useState(() => (
    link.patient?.language && intakeTranslations[link.patient.language] ? link.patient.language : 'en'));
  const [mode, setMode] = useState(link.mode); // 'print' | 'entry'
  const [patientId, setPatientId] = useState(link.patient ? String(link.patient.id) : '');
  const [newDismissed, setNewDismissed] = useState(false);
  const [answers, setAnswers] = useState({});
  const [details, setDetails] = useState({});
  const [sex, setSex] = useState(() => sexOf(link.patient));
  const [problems, setProblems] = useState([]);
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scan, setScan] = useState(null); // { pages: [{ url, isPdf, fileName }], flags, warnings }
  const [signedDate, setSignedDate] = useState('');
  useClinicData(); // backend on: the patient list arrives from the database

  const t = intakeTranslations[language];
  const isArabic = language === 'ar';
  const entry = mode === 'entry';
  const patient = patientId ? getPatient(patientId) : null;
  // Guests checked in by the hotel come first: their record (name, hotel, room, dates) is already in the clinic
  const [openStays, setOpenStays] = useState([]);
  useEffect(() => {
    let alive = true;
    listStays('current').then((list) => alive && setOpenStays(Array.isArray(list) ? list : []));
    return () => { alive = false; };
  }, []);
  const inHotelIds = new Set(openStays.map((st) => String(st.patientId)));
  const inHotel = getPatients().filter((p) => inHotelIds.has(String(p.id)));
  const otherPatients = getPatients().filter((p) => !inHotelIds.has(String(p.id)));
  const missing = new Set(problems.map((p) => p.index));
  const warnings = entry ? safetyWarnings(answers) : [];
  const flags = scan && entry ? scan.flags : {};
  const openFlags = Object.keys(flags).map(Number).filter((index) => appliesTo(index, sex));

  // The preview uses local browser links to the files: free them when the scan is closed
  const scanPages = scan?.pages;
  useEffect(() => () => {
    (scanPages || []).forEach((p) => p.url && window.URL?.revokeObjectURL && window.URL.revokeObjectURL(p.url));
  }, [scanPages]);

  const resolveFlag = (index) => setScan((current) => {
    if (!current?.flags[index]) return current;
    const { [index]: _done, ...rest } = current.flags;
    return { ...current, flags: rest };
  });

  const openScanner = () => {
    setMode('entry');
    setScanOpen(true);
    setSaved('');
  };

  const handleScanResult = (result, files) => {
    // No patient chosen yet: the name on the form may belong to a patient who is already in Patient Records
    const match = patient ? null : findPatientByName(result.personal?.fullName || result.fullName, getPatients());
    const chosen = patient || match;
    if (match) setPatientId(String(match.id));
    const applied = applyScan(result, { patient: chosen, sex: match ? sexOf(match) : sex });
    if (match) applied.warnings.unshift(`The name on the form fits ${match.name} (Room ${match.room}) – this patient was chosen. Change it above if this is wrong.`);
    setAnswers(applied.answers);
    setDetails(applied.details);
    setSex(applied.sex);
    setSignedDate(applied.signedDate);
    setProblems([]);
    setSaved('');
    setScan({
      pages: [].concat(files).map((file) => ({
        url: window.URL?.createObjectURL ? window.URL.createObjectURL(file) : '',
        isPdf: file.type === 'application/pdf',
        fileName: file.name,
      })),
      flags: applied.flags,
      warnings: applied.warnings,
      personal: applied.personal,
    });
    setScanOpen(false);
  };

  const [registering, setRegistering] = useState(false);
  const [registerProblem, setRegisterProblem] = useState('');
  const setPersonal = (key, value) => setScan((current) => ({ ...current, personal: { ...current.personal, [key]: value } }));

  // The patient written on the scanned form is not in Patient Records yet: create the record from the form
  const registerFromScan = async () => {
    const { patient: fresh, problem } = patientFromScan(scan.personal, sex, language);
    if (problem) return setRegisterProblem(problem);
    setRegistering(true);
    setRegisterProblem('');
    try {
      const created = await persistPatient(fresh);
      setPatientId(String(created.id));
      setScan((current) => ({
        ...current,
        warnings: [`${created.name} was added to Patient Records.${fresh.phone || !scan.personal.telephone ? '' : ' The telephone number did not fit the country – add it in Patient Records.'}`,
          ...current.warnings.filter((w) => !w.startsWith('The name on the form is'))],
      }));
    } catch (error) {
      setRegisterProblem(error.message);
    } finally {
      setRegistering(false);
    }
    return undefined;
  };

  const discardScan = () => {
    setScan(null);
    setSignedDate('');
    handleReset();
  };
  const suggestion = entry ? suggestedClassification(answers) : '';

  const choosePatient = (id) => {
    setPatientId(id);
    const p = getPatient(id);
    setSex(sexOf(p));
    if (p?.language && intakeTranslations[p.language]) setLanguage(p.language);
    setSaved('');
  };

  const updateAnswer = (index, value) => {
    setAnswers((current) => ({ ...current, [index]: value }));
    resolveFlag(index); // the nurse chose the answer herself
    setSaved('');
  };

  const handleReset = () => {
    setAnswers({});
    setDetails({});
    setProblems([]);
    setSaved('');
  };

  const handleSave = async () => {
    if (!patient) {
      setProblems([{ index: -1, message: 'Choose the patient first.' }]);
      return;
    }
    const found = validateAnswers(answers, details, sex);
    const unchecked = openFlags
      .filter((index) => !found.some((p) => p.index === index))
      .map((index) => ({ index, message: `Question ${index + 1}: compare it with the scan, then correct it or press "Answer checked".` }));
    setProblems([...found, ...unchecked]);
    if (found.length || unchecked.length) return;

    let update = recordUpdate(answers, details);
    const signedOn = signedDate || localISO();
    if (isBackendEnabled()) {
      // saved in the database; the backend updates the patient record with the same rules
      setSaving(true);
      try {
        const result = await submitIntake(patient.id, { answers, details, sex, language, signedDate: signedOn });
        update = {
          allergies: result.allergies ?? update.allergies,
          chronicDiseases: result.chronicDiseases ?? update.chronicDiseases,
          currentMedicines: result.currentMedicines ?? update.currentMedicines,
        };
      } catch (error) {
        setSaving(false);
        setProblems([{ index: -1, message: error.message }]);
        return;
      }
      setSaving(false);
    }
    updatePatient(patient.id, { ...update, lastIntake: { language, sex, answers, details, signedDate: signedOn, source: scan ? 'scan' : 'manual' } });
    setSaved(`Saved in ${patient.name}'s record: allergies "${update.allergies}"${update.chronicDiseases ? `, chronic diseases "${update.chronicDiseases}"` : ''}.`);
  };

  return (
    <main className={`intake-page ${entry ? 'is-entry' : 'is-print'} ${scan && entry ? 'with-scan' : ''}`} dir={isArabic ? 'rtl' : 'ltr'}>
      <IntakeReviewList />
      {scan && entry && (
        <ScanPreview scan={scan} onRescan={() => { setScan(null); setScanOpen(true); }} onDiscard={discardScan} />
      )}
      {link.isNew && !newDismissed && (
        <section className="intake-new no-print" role="status">
          {link.patient ? (
            <p>
              <strong>{link.patient.name} was added.</strong> Next step: print this form for the patient to tick and sign,
              then press <em>Enter answers</em> or <em>Scan completed form</em>.
            </p>
          ) : (
            <p>
              <strong>New patient.</strong> Print the blank form for the patient to fill in and sign. To fill it in on
              screen, register the patient's details first.
            </p>
          )}
          <div className="intake-new-actions">
            {!link.patient && <a className="btn btn-primary btn-sm" href="/patients?new=1">Register patient details</a>}
            <button type="button" className="icon-btn" onClick={() => setNewDismissed(true)} aria-label="Close">×</button>
          </div>
        </section>
      )}
      <header className="intake-header no-print">
        <div>
          <span className="intake-eyebrow">RESORT CLINIC</span>
          <h1>{t.title}</h1>
          <p>{entry ? 'Enter the ticked answers of the signed paper form.' : t.instruction}</p>
        </div>

        <div className="intake-controls">
          <div className="intake-mode" role="group" aria-label="Form mode">
            <button type="button" className={!entry ? 'active' : ''} aria-pressed={!entry} onClick={() => setMode('print')}>
              Print blank form
            </button>
            <button type="button" className={entry ? 'active' : ''} aria-pressed={entry} onClick={() => setMode('entry')}>
              Enter answers
            </button>
          </div>
          <button type="button" className="intake-scan-button" onClick={openScanner}>
            <ScanIcon size={18} /> Scan completed form
          </button>
          <select className="intake-language" value={language} onChange={(e) => setLanguage(e.target.value)}
                  aria-label="Select language">
            {Object.entries(intakeTranslations).map(([code, item]) => (
              <option value={code} key={code}>{item.languageName}</option>
            ))}
          </select>
        </div>
      </header>

      {/* ---------- Printed header: clinic, form number, language ---------- */}
      <div className="intake-print-header print-only">
        <div>
          <strong>Resort Clinic</strong>
          <span>General medical clinic · {t.title}</span>
        </div>
        <div className="intake-form-number">
          <span>Form {FORM_NUMBER}</span>
          <span>{t.languageName}</span>
        </div>
      </div>
      <p className="intake-instruction print-only">{t.instruction}</p>

      <section className="intake-card no-print">
          <h2>Patient</h2>
          {!entry && (
            <p className="intake-hint">
              Choose the patient to print the form with their details filled in, or leave it empty for a blank form.
            </p>
          )}
          <div className="intake-patient-grid">
            <label className="intake-field">
              <span>Patient (from Patient Records)</span>
              <select value={patientId} onChange={(e) => choosePatient(e.target.value)} aria-label="Patient">
                <option value="">{entry ? 'Choose the patient…' : 'Blank form (no patient)'}</option>
                {inHotel.length > 0 && (
                  <optgroup label="In the hotel now">
                    {inHotel.map((p) => <option key={p.id} value={p.id}>{p.name} – {[p.placeOfStay, p.room && `Room ${p.room}`].filter(Boolean).join(', ')}</option>)}
                  </optgroup>
                )}
                <optgroup label={inHotel.length ? 'Other patients (checked out, staff, non-guests)' : 'Patients'}>
                  {otherPatients.map((p) => <option key={p.id} value={p.id}>{p.name}{p.patientType === 'Staff' ? ' – resort staff' : ''}</option>)}
                </optgroup>
              </select>
            </label>
            {entry && (
              <label className="intake-field">
                <span>{t.fields.sex}</span>
                <select value={sex} onChange={(e) => setSex(e.target.value)} aria-label="Sex">
                  <option value="">—</option>
                  <option value="male">{t.fields.male}</option>
                  <option value="female">{t.fields.female}</option>
                </select>
              </label>
            )}
          </div>
          <p className="intake-hint">Not in the list? <a href="/patients?new=1">Add a new patient</a> first.</p>
        </section>

      {entry && scanOpen && (
        <ScanUpload
          language={language}
          languageName={t.languageName}
          questions={t.questions.map((text, index) => ({ number: index + 1, text, english: intakeTranslations.en.questions[index] }))}
          onResult={handleScanResult}
          onClose={() => setScanOpen(false)}
        />
      )}

      {scan && entry && (
        <section className="intake-card intake-scan-summary no-print" aria-live="polite">
          <h2>Check the scanned answers</h2>
          <p className="intake-hint">
            The answers below were read by AI. <strong>Compare every highlighted question with the scan</strong>
            {openFlags.length ? ` (${openFlags.length} left)` : ' – all highlighted answers are checked'}. Nothing is saved until you press Save.
          </p>
          {scan.warnings.map((w) => <p key={w} className="intake-warning">⚠ {w}</p>)}

          {scan.personal && (
            <div className="intake-scan-personal">
              <h3>{t.fields.fullName} &amp; {t.fields.nationality} <small>– read from the form, correct it if needed</small></h3>
              <div className="intake-patient-grid">
                {PERSONAL_KEYS.map((key) => (
                  <label className="intake-field" key={key}>
                    <span>{t.fields[key]}</span>
                    <input type={DATE_KEYS.includes(key) ? 'date' : 'text'} value={scan.personal[key] || ''}
                           onChange={(e) => setPersonal(key, e.target.value)} aria-label={`Scanned ${t.fields[key]}`} />
                  </label>
                ))}
              </div>
              {!patient && (
                <div className="intake-scan-register">
                  <p><strong>{scan.personal.fullName || 'This patient'}</strong> is not chosen above. Choose the patient,
                    or register a new patient with the details read from the form.</p>
                  <button type="button" className="intake-primary" onClick={registerFromScan} disabled={registering}>
                    {registering ? 'Saving…' : 'Register as new patient'}
                  </button>
                  {registerProblem && <p className="intake-scan-error" role="alert">{registerProblem}</p>}
                </div>
              )}
            </div>
          )}

          <label className="intake-field intake-signed">
            <span>Date next to the signature</span>
            <input type="date" value={signedDate} onChange={(e) => setSignedDate(e.target.value)} aria-label="Signed on" />
            {!signedDate && <small>No date was written next to the signature – fill it in if you know it.</small>}
          </label>
        </section>
      )}

      {(!entry || patient) && (
        <section className="intake-card" aria-label="Patient details">
          <h2>{t.fields.fullName} &amp; {t.fields.nationality}</h2>
          {entry && <p className="intake-hint no-print">From the patient record (hotel check-in) – change them in Patient Records.</p>}
          <div className="intake-patient-grid">
            {PERSONAL_FIELDS.map((key) => (
              <div className="intake-field intake-line-field" key={key}>
                <span>{t.fields[key]}</span>
                {patient && RECORD_VALUE[key](patient)
                  ? <div className="intake-line is-filled">{RECORD_VALUE[key](patient)}</div>
                  : <div className="intake-line" />}
              </div>
            ))}
            <div className="intake-field">
              <span>{t.fields.sex}</span>
              <div className="intake-tick-row">
                <span className={`intake-box ${patient && sexOf(patient) === 'male' ? 'is-ticked' : ''}`} aria-hidden="true" /> {t.fields.male}
                <span className={`intake-box ${patient && sexOf(patient) === 'female' ? 'is-ticked' : ''}`} aria-hidden="true" /> {t.fields.female}
              </div>
            </div>
          </div>
        </section>
      )}

      {SECTIONS.map((section) => {
        const visible = t.questions.slice(section.start, section.end)
          .map((question, offset) => ({ question, index: section.start + offset }))
          .filter(({ index }) => !entry || appliesTo(index, sex));
        if (visible.length === 0) return null;

        return (
          <section className="intake-card intake-section" key={section.key}>
            <h2>{t.sections[section.key]}</h2>

            {visible.map(({ question, index }) => {
              const needsDetail = DETAIL_QUESTIONS.includes(index);
              const flag = flags[index];
              return (
                <div className={`intake-question ${missing.has(index) ? 'missing' : ''} ${flag ? `scan-${flag.status}` : ''}`} key={index}>
                  <div className="intake-question-text">
                    <span className="intake-number">{index + 1}</span>
                    <span>{question}</span>
                  </div>

                  {entry ? (
                    <div className="intake-options" role="radiogroup" aria-label={`Question ${index + 1}`}>
                      <label>
                        <input type="radio" name={`question-${index}`} checked={answers[index] === 'yes'}
                               onChange={() => updateAnswer(index, 'yes')} />
                        {t.yes}
                      </label>
                      <label>
                        <input type="radio" name={`question-${index}`} checked={answers[index] === 'no'}
                               onChange={() => updateAnswer(index, 'no')} />
                        {t.no}
                      </label>
                    </div>
                  ) : (
                    <div className="intake-options intake-tick-row">
                      <span className="intake-box" aria-hidden="true" /> {t.yes}
                      <span className="intake-box" aria-hidden="true" /> {t.no}
                    </div>
                  )}

                  {flag && (
                    <div className="intake-scan-flag">
                      <span>{flag.status === 'empty' ? 'No answer read' : 'Unclear'}{flag.note ? ` – ${flag.note}` : ''}</span>
                      <button type="button" className="intake-secondary" onClick={() => resolveFlag(index)}
                              disabled={!answers[index]} title={answers[index] ? '' : 'Choose Yes or No first'}>
                        Answer checked
                      </button>
                    </div>
                  )}

                  {needsDetail && entry && answers[index] === 'yes' && (
                    <input className="intake-detail" type="text" value={details[index] || ''}
                           onChange={(e) => setDetails((d) => ({ ...d, [index]: e.target.value }))}
                           placeholder={t.fields.specify} aria-label={`Question ${index + 1} - specify`} />
                  )}
                  {needsDetail && !entry && (
                    <div className="intake-specify">
                      <span>{t.fields.specify}</span>
                      <div className="intake-line" />
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      <section className="intake-card intake-signature">
        <h2>{t.fields.confirmation}</h2>
        <div className="intake-signature-grid">
          <div className="intake-field">
            <span>{t.fields.patientSignature}</span>
            <div className="intake-line tall" />
          </div>
          <div className="intake-field">
            <span>{t.fields.date}</span>
            <div className="intake-line tall" />
          </div>
        </div>
      </section>

      {entry && (warnings.length > 0 || suggestion) && (
        <section className="intake-card intake-warnings no-print" aria-live="polite">
          {warnings.map((w) => <p key={w} className="intake-warning">⚠ {w}</p>)}
          {suggestion && <p className="intake-suggestion">Suggested classification: <strong>{suggestion}</strong></p>}
        </section>
      )}

      {problems.length > 0 && (
        <div className="intake-errors no-print" role="alert">
          <strong>The form cannot be saved yet:</strong>
          <ul>{problems.map((p) => <li key={`${p.index}-${p.message}`}>{p.message}</li>)}</ul>
        </div>
      )}
      {saved && <p className="intake-saved no-print" role="status">{saved}</p>}

      <div className="intake-actions no-print">
        {entry ? (
          <>
            <button type="button" onClick={handleReset} className="intake-secondary">Reset</button>
            <button type="button" onClick={handleSave} className="intake-primary" disabled={saving}>{saving ? 'Saving…' : 'Save to patient record'}</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setMode('entry')} className="intake-secondary">
              Fill in on screen instead
            </button>
            <button type="button" onClick={() => window.print()} className="intake-primary">
              {patient ? `Print form for ${patient.name}` : 'Print Form'}
            </button>
          </>
        )}
      </div>

      {/* Printed footer in the page margin of every page (next to "Page 1 / 3"), so it never covers a question */}
      <style>{`@media print { @page { @bottom-left { content: ${JSON.stringify(`Resort Clinic · Form ${FORM_NUMBER} · ${t.languageName}`)}; font-size: 9px; color: #444; } } }`}</style>
    </main>
  );
}
