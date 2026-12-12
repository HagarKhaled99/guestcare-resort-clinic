import { render, screen, fireEvent, within } from '@testing-library/react';
import PatientIntakeForm from './PatientIntakeForm';
import { validateAnswers, recordUpdate, suggestedClassification } from './intakeRules';
import { getPatient, getPatients } from '../../utils/patientStore';

beforeEach(() => localStorage.clear());

const allNo = (count = 31) => Object.fromEntries(Array.from({ length: count }, (_, i) => [i, 'no']));

describe('rules', () => {
  test('every question needs Yes or No', () => {
    const answers = allNo();
    delete answers[6];
    expect(validateAnswers(answers, {}, 'female').map((p) => p.message)).toEqual(['Question 7 needs Yes or No.']);
  });

  test('"specify" is required when Yes is chosen', () => {
    const answers = { ...allNo(), 16: 'yes' };
    expect(validateAnswers(answers, {}, 'female')[0].message).toBe('Question 17: please specify.');
    expect(validateAnswers(answers, { 16: 'Peanuts' }, 'female')).toEqual([]);
  });

  test('women-only questions are not required for men', () => {
    const answers = allNo();
    delete answers[28];
    delete answers[29];
    expect(validateAnswers(answers, {}, 'male')).toEqual([]);
    expect(validateAnswers(answers, {}, 'female')).toHaveLength(2);
  });

  test('answers become the allergy / chronic disease text of the record', () => {
    const update = recordUpdate({ ...allNo(), 14: 'yes', 20: 'yes', 19: 'yes' }, {});
    expect(update.allergies).toBe('Penicillin / antibiotics');
    expect(update.chronicDiseases).toBe('High blood pressure');
    expect(update.medications).toBe('Takes blood thinners');
  });

  test('symptoms suggest a classification', () => {
    expect(suggestedClassification({ 4: 'yes' })).toBe('Gastrointestinal');
    expect(suggestedClassification({ 3: 'yes', 0: 'yes' })).toBe('Cardiac');
  });
});

describe('page', () => {
  test('print mode shows all 31 questions without the hotel name', () => {
    render(<PatientIntakeForm />);
    expect(screen.getByText('31')).toBeInTheDocument();
    expect(screen.queryByText(/hotel name/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print Form' })).toBeInTheDocument();
  });

  test('switching language shows the Arabic form right-to-left', () => {
    const { container } = render(<PatientIntakeForm />);
    fireEvent.change(screen.getByLabelText('Select language'), { target: { value: 'ar' } });
    expect(container.querySelector('main')).toHaveAttribute('dir', 'rtl');
  });

  test('entry mode refuses an incomplete form and saves a complete one into the patient record', () => {
    render(<PatientIntakeForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter answers' }));
    fireEvent.change(screen.getByLabelText('Patient'), { target: { value: '2' } }); // Ivan Petrov, male

    fireEvent.click(screen.getByRole('button', { name: 'Save to patient record' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Question 1 needs Yes or No.');

    for (let i = 1; i <= 31; i += 1) {
      if (i === 29 || i === 30) continue; // women-only questions are hidden for a man
      const group = screen.getByRole('radiogroup', { name: `Question ${i}` });
      const [yes, no] = within(group).getAllByRole('radio'); // labels are in Russian now
      fireEvent.click(i === 15 ? yes : no);
    }
    expect(screen.getByText(/allergy reported/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save to patient record' }));
    expect(screen.getByRole('status')).toHaveTextContent(/saved in ivan petrov's record/i);
    expect(getPatient(2).allergies).toBe('Penicillin / antibiotics');
    expect(getPatient(2).lastIntake.language).toBe('ru'); // the patient's language was chosen automatically
  });
});

describe('opened from Patient Records', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  test('the printed form is filled in with the patient details', () => {
    const anna = getPatients()[0];
    window.history.replaceState(null, '', `/patient-intake?patient=${anna.id}&mode=print`);
    render(<PatientIntakeForm />);
    expect(screen.getByLabelText('Patient')).toHaveValue(String(anna.id));
    expect(screen.getByText(anna.name, { selector: '.intake-line' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Print form for ${anna.name}` })).toBeInTheDocument();
  });

  test('mode=entry opens "Enter answers" for that patient', () => {
    const anna = getPatients()[0];
    window.history.replaceState(null, '', `/patient-intake?patient=${anna.id}&mode=entry`);
    render(<PatientIntakeForm />);
    expect(screen.getByRole('button', { name: 'Enter answers' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Save to patient record' })).toBeInTheDocument();
  });

  test('right after "New patient" a note says the patient was added and what comes next', () => {
    const anna = getPatients()[0];
    window.history.replaceState(null, '', `/patient-intake?patient=${anna.id}&mode=print&new=1`);
    render(<PatientIntakeForm />);
    expect(screen.getByRole('status')).toHaveTextContent(`${anna.name} was added.`);
    expect(screen.getByRole('button', { name: 'Print blank form' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/was added/)).not.toBeInTheDocument();
  });

  test('from the New patient button: blank form, with a link to register the patient', () => {
    window.history.replaceState(null, '', '/patient-intake?mode=print&new=1');
    render(<PatientIntakeForm />);
    expect(screen.getByRole('status')).toHaveTextContent(/New patient/);
    expect(screen.getByRole('link', { name: 'Register patient details' })).toHaveAttribute('href', '/patients?new=1');
    expect(screen.getByRole('button', { name: 'Print blank form' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test('guests checked in by the hotel come first, and entering answers shows their details from the record', async () => {
  const anna = getPatient(1); // checked in to SR-214 (demo stays)
  window.history.replaceState(null, '', `/patient-intake?patient=${anna.id}&mode=entry`);
  render(<PatientIntakeForm />);
  const select = screen.getByLabelText('Patient');
  const group = await within(select).findByRole('group', { name: 'In the hotel now' });
  expect(within(group).getByRole('option', { name: /Anna Müller – Sunrise Resort, Room 214/ })).toBeInTheDocument();
  const details = screen.getByRole('region', { name: 'Patient details' });
  expect(within(details).getByText(anna.name)).toBeInTheDocument();
  expect(details).toHaveTextContent(/From the patient record \(hotel check-in\)/);
});
