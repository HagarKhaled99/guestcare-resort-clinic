import React, { useEffect, useState } from 'react';
import { getAiStatus, scanIntakeForm } from '../../utils/aiApi';
import { ScanIcon } from '../../components/Icons';
import { DETAIL_QUESTIONS } from './intakeRules';
import { findCountry, isValidPhone, splitPhone } from '../Patients/formOptions';

// =============================================================
//  "Scan completed form" (owner: Marvey + Hagar): the AI reads the ticked answers of the signed paper
//  form and fills in the on-screen form as SUGGESTIONS. The nurse compares every highlighted answer with
//  the scan; nothing is saved before she presses Save. The scan itself is never uploaded for storage.
// =============================================================

const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_MB = 10;        // one file
const MAX_TOTAL_MB = 14;  // all files together
export const MAX_FILES = 6;
const MB = 1024 * 1024;
const BIG_PHOTO = 1.5 * MB;
const MAX_SIDE = 2200;     // pixels: ticks and handwriting stay readable

/** Big phone photos are made smaller in the browser before upload (JPG, longest side 2200 px). */
export async function shrinkPhoto(file) {
  if (file.type === 'application/pdf' || file.size <= BIG_PHOTO || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file; // the server still checks the size
  }
}

const sizeText = (bytes) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const words = (name) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .split(/[^\p{L}]+/u).filter((w) => w.length > 1);

/** True when the name read on the form fits the chosen patient (word order and accents ignored). */
export function sameName(a, b) {
  const x = words(a);
  const y = new Set(words(b));
  if (!x.length || !y.size) return true; // nothing to compare
  return x.filter((w) => y.has(w)).length >= Math.min(2, x.length, y.size);
}

/** The handwritten lines of the personal part of the form (as the server sends them). */
export const PERSONAL_KEYS = ['fullName', 'dateOfBirth', 'nationality', 'roomNumber', 'telephone', 'homeAddress',
  'arrivalDate', 'departureDate', 'travelCompany', 'tourGuideTelephone'];
export const DATE_KEYS = ['dateOfBirth', 'arrivalDate', 'departureDate'];

/** "01112463151" (Egyptian) -> "+20 1112463151"; "" when the number does not fit the country. */
export function normalisePhone(raw, nationality) {
  if (!raw) return '';
  let { code, number } = splitPhone(raw);
  if (!code) {
    code = findCountry(nationality || '')?.dial || '+20';
    number = number.replace(/^0+/, '');
  }
  return number && isValidPhone(code, number) ? `${code} ${number}` : '';
}

/** The patient in Patient Records with the name written on the form (only when exactly one fits). */
export function findPatientByName(name, patients) {
  if (!name || name.trim().split(/\s+/).length < 2) return null;
  const found = patients.filter((p) => p.name && sameName(name, p.name));
  return found.length === 1 ? found[0] : null;
}

/** A new patient record from the personal part of the scanned form. -> { patient } or { problem } */
export function patientFromScan(personal, sex, language) {
  const missing = [
    !personal.fullName && 'full name', !personal.dateOfBirth && 'date of birth', !sex && 'sex', !personal.nationality && 'nationality',
  ].filter(Boolean);
  if (missing.length) return { problem: `Fill in the ${missing.join(', ')} first.` };
  return {
    patient: {
      name: personal.fullName.trim(),
      dateOfBirth: personal.dateOfBirth,
      gender: sex === 'male' ? 'Male' : 'Female',
      nationality: personal.nationality.trim(),
      room: personal.roomNumber || '',
      phone: normalisePhone(personal.telephone, personal.nationality),
      address: personal.homeAddress || '',
      arrivalDate: personal.arrivalDate || '',
      departureDate: personal.departureDate || '',
      travelCompany: personal.travelCompany || '',
      guidePhone: normalisePhone(personal.tourGuideTelephone, 'Egyptian'),
      patientType: 'Guest',
      language,
      allergies: '',
      chronicDiseases: '',
    },
  };
}

/**
 * Turns the scan result into the form's state. Unclear and empty answers are flagged; an empty answer
 * stays empty (never "no"). -> { answers, details, flags: { index: { status, note } }, warnings, sex, signedDate }
 */
export function applyScan(result, { patient, sex }) {
  const answers = {};
  const details = {};
  const flags = {};
  const warnings = [...(result.warnings || [])];

  (result.answers || []).forEach((a) => {
    const index = a.question - 1;
    if (a.answer === 'YES' || a.answer === 'NO') answers[index] = a.answer.toLowerCase();
    let note = a.note || '';
    if (a.details) {
      if (DETAIL_QUESTIONS.includes(index)) details[index] = a.details;
      else note = `${note ? `${note} ` : ''}Written next to it: "${a.details}".`;
    }
    if (a.status !== 'clear') flags[index] = { status: a.status === 'empty' ? 'empty' : 'unclear', note };
  });

  if (patient && result.fullName && !sameName(result.fullName, patient.name)) {
    warnings.unshift(`The name on the form is "${result.fullName}", the chosen patient is "${patient.name}" – make sure this is the right patient.`);
  }
  let scannedSex = '';
  if (result.sex === 'male' || result.sex === 'female') {
    if (sex && sex !== result.sex) warnings.push(`The form says ${result.sex}, the patient record says ${sex} – check the sex.`);
    scannedSex = result.sex;
  }
  const personal = {};
  PERSONAL_KEYS.forEach((key) => { personal[key] = result.personal?.[key] || (key === 'fullName' ? result.fullName || '' : ''); });
  return { answers, details, flags, warnings, personal, sex: sex || scannedSex, signedDate: result.signedDate || '' };
}

/** Upload panel: choose / photograph the form, then the AI reads it. */
export function ScanUpload({ language, languageName, questions, onResult, onClose }) {
  const [status, setStatus] = useState(null);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  useEffect(() => {
    let alive = true;
    getAiStatus().then((s) => alive && setStatus(s));
    return () => { alive = false; };
  }, []);

  // Every choice ADDS photos: a form with several pages can be photographed page by page
  const choose = async (event) => {
    const chosen = [...(event.target.files || [])];
    event.target.value = ''; // the same photo can be chosen again after removing it
    setError('');
    if (!chosen.length) return;
    if (chosen.some((f) => !ACCEPTED.includes(f.type))) {
      setError('Choose a PDF, JPG or PNG file.');
      return;
    }
    if (files.length + chosen.length > MAX_FILES) {
      setError(`At most ${MAX_FILES} photos or files per form.`);
      return;
    }
    const ready = await Promise.all(chosen.map(shrinkPhoto));
    if (ready.some((f) => f.size > MAX_MB * MB)) {
      setError(`A file is larger than ${MAX_MB} MB. Scan with a lower resolution.`);
      return;
    }
    const all = [...files, ...ready];
    if (all.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_MB * MB) {
      setError(`The files together are larger than ${MAX_TOTAL_MB} MB. Use fewer photos or a lower resolution.`);
      return;
    }
    setFiles(all);
  };

  const remove = (index) => setFiles((list) => list.filter((_, i) => i !== index));
  const move = (index, step) => setFiles((list) => {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
  });

  const read = async () => {
    if (!files.length) return;
    setReading(true);
    setError('');
    try {
      const result = await scanIntakeForm({ files, language, questions });
      onResult(result, files);
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  };

  const ready = Boolean(status?.scan);

  return (
    <section className="intake-card intake-scan no-print" aria-label="Scan completed form">
      <h2><ScanIcon size={20} /> Scan completed form</h2>
      <p className="intake-hint">
        Upload the signed paper form (PDF, JPG or PNG – phone photos work). A form with several pages: add one photo
        per page, in order (up to {MAX_FILES}). The AI fills in the answers below as
        <strong> suggestions</strong>: you check every highlighted answer against the scan before saving.
        Form language: <strong>{languageName}</strong> (change it above if the patient used another language).
      </p>
      <p className="intake-scan-privacy">Free AI tier: use made-up (synthetic) test forms only, no real patient data.</p>

      {status && !ready && <p className="intake-scan-error" role="alert">{status.message || 'The scanner is not set up on the server.'}</p>}

      <div className="intake-scan-row">
        <label className="intake-scan-file">
          <span>{files.length ? 'Add another page or photo' : 'Files or photos of the form'}</span>
          <input type="file" accept={ACCEPT} multiple onChange={choose}
                 disabled={!ready || reading || files.length >= MAX_FILES} aria-label="Completed form file" />
        </label>
        <button type="button" className="intake-primary" onClick={read} disabled={!ready || !files.length || reading}>
          {reading ? 'Reading the form…' : files.length > 1 ? `Read the form (${files.length} pages)` : 'Read the form'}
        </button>
        <button type="button" className="intake-secondary" onClick={onClose} disabled={reading}>
          Enter by hand instead
        </button>
      </div>
      {files.length > 0 && (
        <ol className="intake-scan-files" aria-label="Chosen pages">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span className="intake-scan-page">Page {i + 1}</span>
              <span className="intake-scan-name" title={f.name}>{f.name}</span>
              <span className="intake-scan-size">{sizeText(f.size)}</span>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0 || reading} aria-label={`Move page ${i + 1} up`}>↑</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === files.length - 1 || reading} aria-label={`Move page ${i + 1} down`}>↓</button>
              <button type="button" onClick={() => remove(i)} disabled={reading} aria-label={`Remove page ${i + 1}`}>×</button>
            </li>
          ))}
        </ol>
      )}
      {reading && <p className="intake-hint" role="status">This can take up to a minute.</p>}
      {error && (
        <p className="intake-scan-error" role="alert">
          {error}{/by hand/i.test(error) ? '' : ' You can also enter the answers by hand.'}
        </p>
      )}
    </section>
  );
}

/** The scan on the left while the nurse checks the answers on the right (one page at a time). */
export function ScanPreview({ scan, onRescan, onDiscard }) {
  const pages = scan.pages || [scan];
  const [shown, setShown] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(false);
  const page = pages[Math.min(shown, pages.length - 1)];
  const show = (i) => { setShown(i); setRotation(0); };
  return (
    <aside className="intake-scan-preview no-print" aria-label="Scanned form">
      {pages.length > 1 && (
        <div className="intake-scan-tabs" role="group" aria-label="Pages">
          {pages.map((p, i) => (
            <button key={p.url || i} type="button" className={i === shown ? 'active' : ''} aria-pressed={i === shown}
                    onClick={() => show(i)} title={p.fileName}>
              Page {i + 1}
            </button>
          ))}
        </div>
      )}
      <div className="intake-scan-toolbar">
        <strong title={page.fileName}>{page.fileName}</strong>
        {!page.isPdf && (
          <>
            <button type="button" className="intake-secondary" onClick={() => setRotation((r) => (r + 90) % 360)}>Rotate</button>
            <button type="button" className="intake-secondary" onClick={() => setZoom((z) => !z)}>{zoom ? 'Fit' : 'Zoom'}</button>
          </>
        )}
        <button type="button" className="intake-secondary" onClick={onRescan}>Scan again</button>
        <button type="button" className="intake-secondary" onClick={onDiscard}>Discard scan</button>
      </div>
      <div className={`intake-scan-view ${zoom ? 'is-zoomed' : ''}`}>
        {page.isPdf
          ? <iframe src={page.url} title="Scanned form" />
          : <img src={page.url} alt={pages.length > 1 ? `Scanned form, page ${shown + 1}` : 'Scanned form'}
                 style={{ transform: `rotate(${rotation}deg)` }} />}
      </div>
    </aside>
  );
}
