import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import PatientIntakeForm from './PatientIntakeForm';
import { applyScan, sameName, normalisePhone, findPatientByName, patientFromScan } from './IntakeScan';
import fakeBackend from '../../utils/fakeBackend';

// What the server sends back after reading a form (31 questions). Everything clear and NO, except:
const scanResult = () => {
  const answers = Array.from({ length: 31 }, (_, i) => ({ question: i + 1, answer: 'NO', status: 'clear', details: null, note: null }));
  answers[0] = { question: 1, answer: null, status: 'empty', details: null, note: 'No answer ticked.' };
  answers[1] = { question: 2, answer: 'YES', status: 'unclear', details: null, note: 'Both boxes marked.' };
  answers[14] = { question: 15, answer: 'YES', status: 'clear', details: null, note: null };
  answers[16] = { question: 17, answer: 'YES', status: 'clear', details: 'Арахис', note: null };
  return { fullName: 'Ivan Petrov', sex: 'male', signedDate: '2026-12-03', answers, warnings: ['2 answer(s) are highlighted – compare them with the scan.'] };
};

describe('applyScan', () => {
  test('an empty answer stays empty – it is never turned into "no"', () => {
    const applied = applyScan(scanResult(), { patient: { name: 'Ivan Petrov' }, sex: 'male' });
    expect(applied.answers[0]).toBeUndefined();
    expect(applied.flags[0]).toEqual({ status: 'empty', note: 'No answer ticked.' });
    expect(applied.answers[1]).toBe('yes');
    expect(applied.flags[1].status).toBe('unclear');
    expect(applied.answers[14]).toBe('yes');
    expect(applied.flags[14]).toBeUndefined();
    expect(applied.details[16]).toBe('Арахис'); // handwriting kept in the patient's language
    expect(applied.signedDate).toBe('2026-12-03');
  });

  test('a different name or sex on the form is pointed out', () => {
    const result = { ...scanResult(), fullName: 'Olga Smirnova', sex: 'female' };
    const applied = applyScan(result, { patient: { name: 'Ivan Petrov' }, sex: 'male' });
    expect(applied.warnings[0]).toMatch(/name on the form is "Olga Smirnova"/);
    expect(applied.warnings.join(' ')).toMatch(/the form says female, the patient record says male/i);
  });

  test('names match in any order and without accents', () => {
    expect(sameName('PETROV Ivan', 'Ivan Petrov')).toBe(true);
    expect(sameName('Anna Muller', 'Anna Müller')).toBe(true);
    expect(sameName('Olga Smirnova', 'Ivan Petrov')).toBe(false);
  });

  test('handwriting next to a question without a "specify" line is shown in the note', () => {
    const result = scanResult();
    result.answers[3] = { question: 4, answer: 'NO', status: 'unclear', details: 'sometimes', note: 'Crossed out.' };
    expect(applyScan(result, { patient: null, sex: '' }).flags[3].note).toBe('Crossed out. Written next to it: "sometimes".');
  });
});

/** The chosen photos are prepared asynchronously: wait until the button can be pressed. */
async function readTheForm() {
  const button = screen.getByRole('button', { name: /^Read the form/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe('Scan completed form', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));
  beforeEach(() => localStorage.clear());

  test('without the clinic server the scanner explains what is needed', async () => {
    render(<PatientIntakeForm />);
    fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
    expect(await screen.findByText(/need the clinic server/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Completed form file')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enter by hand instead' })).toBeEnabled();
  });

  test('the nurse checks the highlighted answers before the scanned form can be saved', async () => {
    const api = fakeBackend({
      'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' },
      'POST /api/intake-scans': scanResult(),
      'POST /api/patients/2/intake-forms': { allergies: 'Penicillin / antibiotics; Food: Арахис' },
      'GET /api/patients': [],
    });
    try {
      window.history.replaceState(null, '', '/patient-intake?patient=2&mode=entry'); // Ivan Petrov, Russian form
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));

      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());
      fireEvent.change(input, { target: { files: [new File(['%PDF-1.4'], 'ivan-form.pdf', { type: 'application/pdf' })] } });
      await readTheForm();

      expect(await screen.findByText('Check the scanned answers')).toBeInTheDocument();
      const sent = api.calls.find((c) => c.path === '/api/intake-scans').body;
      expect(sent.language).toBe('ru');
      expect(JSON.parse(sent.questions)).toHaveLength(31);
      expect(screen.getByTitle('Scanned form')).toBeInTheDocument(); // the PDF next to the form

      // Question 1 was empty on the paper: nothing is chosen for the nurse
      const [q1yes, q1no] = within(screen.getByRole('radiogroup', { name: 'Question 1' })).getAllByRole('radio');
      expect(q1yes).not.toBeChecked();
      expect(q1no).not.toBeChecked();
      expect(screen.getByText(/No answer read/)).toBeInTheDocument();
      expect(screen.getByText(/Unclear – Both boxes marked/)).toBeInTheDocument();
      expect(screen.getByLabelText('Signed on')).toHaveValue('2026-12-03');

      // Saving is refused until both highlighted answers are checked
      fireEvent.click(screen.getByRole('button', { name: 'Save to patient record' }));
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Question 1 needs Yes or No.');
      expect(alert).toHaveTextContent('Question 2: compare it with the scan');
      expect(api.calls.some((c) => c.path === '/api/patients/2/intake-forms')).toBe(false);

      fireEvent.click(q1no); // the nurse looks at the scan and decides
      fireEvent.click(screen.getByRole('button', { name: 'Answer checked' })); // question 2: the AI's YES is right

      fireEvent.click(screen.getByRole('button', { name: 'Save to patient record' }));
      expect(await screen.findByText(/saved in ivan petrov's record/i)).toBeInTheDocument();
      const saved = api.calls.find((c) => c.path === '/api/patients/2/intake-forms').body;
      expect(saved.answers[1]).toEqual({ answer: 'NO', details: null });
      expect(saved.answers[2]).toEqual({ answer: 'YES', details: null });
      expect(saved.answers[17]).toEqual({ answer: 'YES', details: 'Арахис' });
      expect(saved.signedDate).toBe('2026-12-03');
    } finally {
      api.stop();
    }
  });

  test('a failed scan shows the reason and keeps manual entry possible', async () => {
    const api = fakeBackend({
      'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' },
      'POST /api/intake-scans': { status: 429, message: 'The free AI quota is used up for now.' },
      'GET /api/patients': [],
    });
    try {
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());
      fireEvent.change(input, { target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] } });
      await readTheForm();
      expect(await screen.findByText(/free AI quota is used up/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Enter by hand instead' }));
      expect(screen.getByRole('radiogroup', { name: 'Question 1' })).toBeInTheDocument();
    } finally {
      api.stop();
    }
  });

  test('a wrong file type is refused before anything is sent', async () => {
    const api = fakeBackend({ 'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' }, 'GET /api/patients': [] });
    try {
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());
      fireEvent.change(input, { target: { files: [new File(['x'], 'notes.docx', { type: 'application/msword' })] } });
      expect(screen.getByText(/Choose a PDF, JPG or PNG file/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Read the form' })).toBeDisabled();
    } finally {
      api.stop();
    }
  });

  test('a form photographed page by page: several photos are sent together, in order, and shown as pages', async () => {
    const api = fakeBackend({
      'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' },
      'POST /api/intake-scans': scanResult(),
      'GET /api/patients': [],
    });
    const photo = (name) => new File(['x'], name, { type: 'image/jpeg' });
    try {
      window.history.replaceState(null, '', '/patient-intake?patient=2&mode=entry');
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());

      fireEvent.change(input, { target: { files: [photo('page-2.jpg'), photo('extra.jpg')] } });
      await screen.findByText('extra.jpg');
      fireEvent.change(input, { target: { files: [photo('page-1.jpg')] } }); // a photo is ADDED, not replaced
      await screen.findByText('page-1.jpg');
      fireEvent.click(screen.getByRole('button', { name: 'Remove page 2' }));            // extra.jpg
      fireEvent.click(screen.getByRole('button', { name: 'Move page 2 up' }));           // page-1 first
      const pages = within(screen.getByRole('list', { name: 'Chosen pages' })).getAllByRole('listitem');
      expect(pages.map((li) => li.textContent)).toEqual([expect.stringContaining('page-1.jpg'), expect.stringContaining('page-2.jpg')]);

      fireEvent.click(screen.getByRole('button', { name: 'Read the form (2 pages)' }));
      expect(await screen.findByText('Check the scanned answers')).toBeInTheDocument();
      const sent = api.calls.find((c) => c.path === '/api/intake-scans').body;
      expect(sent.file.map((f) => f.name)).toEqual(['page-1.jpg', 'page-2.jpg']);

      // the nurse can look at each page next to the answers
      expect(screen.getByAltText('Scanned form, page 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Page 2' }));
      expect(screen.getByAltText('Scanned form, page 2')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-pressed', 'true');
    } finally {
      api.stop();
    }
  });

  test('at most 6 photos per form', async () => {
    const api = fakeBackend({ 'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' }, 'GET /api/patients': [] });
    try {
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());
      const seven = Array.from({ length: 7 }, (_, i) => new File(['x'], `p${i}.png`, { type: 'image/png' }));
      fireEvent.change(input, { target: { files: seven } });
      expect(screen.getByText(/At most 6 photos/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Read the form/ })).toBeDisabled();
    } finally {
      api.stop();
    }
  });
});

describe('personal part of the scanned form', () => {
  const personal = {
    fullName: 'Salma Mohamed Abuhagar', dateOfBirth: '2006-06-26', nationality: 'Egyptian', roomNumber: '119',
    telephone: '01112463151', homeAddress: '', arrivalDate: '2026-12-02', departureDate: '', travelCompany: 'Gobb', tourGuideTelephone: '',
  };

  test('a local phone number gets the country code of the nationality', () => {
    expect(normalisePhone('01112463151', 'Egyptian')).toBe('+20 1112463151');
    expect(normalisePhone('+49 1512 2334455', 'German')).toBe('+49 15122334455');
    expect(normalisePhone('123', 'Egyptian')).toBe(''); // does not fit: left for the nurse
  });

  test('the written name finds the patient only when exactly one fits', () => {
    const patients = [{ id: 1, name: 'Anna Müller' }, { id: 2, name: 'Ivan Petrov' }];
    expect(findPatientByName('PETROV Ivan', patients)).toEqual(patients[1]);
    expect(findPatientByName('Salma Abuhagar', patients)).toBeNull();
    expect(findPatientByName('Ivan', patients)).toBeNull(); // one word is not enough
  });

  test('a new patient record is built from the form, and missing required details are named', () => {
    const { patient } = patientFromScan(personal, 'female', 'en');
    expect(patient).toMatchObject({ name: 'Salma Mohamed Abuhagar', dateOfBirth: '2006-06-26', gender: 'Female', nationality: 'Egyptian',
      room: '119', phone: '+20 1112463151', arrivalDate: '2026-12-02', travelCompany: 'Gobb', patientType: 'Guest', language: 'en' });
    expect(patientFromScan({ ...personal, dateOfBirth: '' }, '', 'en').problem).toBe('Fill in the date of birth, sex first.');
  });

  test('scan without a chosen patient: the details are shown and the patient can be registered from them', async () => {
    const api = fakeBackend({
      'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' },
      'POST /api/intake-scans': { ...scanResult(), fullName: personal.fullName, sex: 'female', personal },
      'POST /api/patients': { id: 77, fullName: personal.fullName, dateOfBirth: personal.dateOfBirth, sex: 'FEMALE',
        nationality: 'Egyptian', room: '119', phone: '+20 1112463151', patientType: 'GUEST', language: 'en' },
      'GET /api/patients': [],
    });
    try {
      window.history.replaceState(null, '', '/patient-intake?mode=entry');
      render(<PatientIntakeForm />);
      fireEvent.click(screen.getByRole('button', { name: /scan completed form/i }));
      const input = await screen.findByLabelText('Completed form file');
      await waitFor(() => expect(input).toBeEnabled());
      fireEvent.change(input, { target: { files: [new File(['x'], 'fr1.jpg', { type: 'image/jpeg' })] } });
      await readTheForm();

      expect(await screen.findByLabelText('Scanned Full name')).toHaveValue('Salma Mohamed Abuhagar');
      expect(screen.getByLabelText('Scanned Date of birth')).toHaveValue('2006-06-26');
      expect(screen.getByLabelText('Scanned Room number')).toHaveValue('119');
      fireEvent.change(screen.getByLabelText('Scanned Travel company'), { target: { value: 'Gobb Tours' } }); // the nurse corrects it

      fireEvent.click(screen.getByRole('button', { name: 'Register as new patient' }));
      expect(await screen.findByText(/Salma Mohamed Abuhagar was added to Patient Records/)).toBeInTheDocument();
      const sent = api.calls.find((c) => c.method === 'POST' && c.path === '/api/patients').body;
      expect(sent).toMatchObject({ fullName: 'Salma Mohamed Abuhagar', dateOfBirth: '2006-06-26', sex: 'FEMALE', nationality: 'Egyptian',
        room: '119', phone: '+20 1112463151', arrivalDate: '2026-12-02', patientType: 'GUEST' });
      expect(screen.getByLabelText('Patient')).toHaveValue('77');
      expect(screen.queryByRole('button', { name: 'Register as new patient' })).not.toBeInTheDocument();
    } finally {
      api.stop();
      window.history.replaceState(null, '', '/');
    }
  });
});
