import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Interpreter, { needsCheck, transcriptOf } from './Interpreter';
import fakeBackend from '../../utils/fakeBackend';

// ---------- Browser speech, faked ----------
class FakeRecognition {
  constructor() {
    FakeRecognition.last = this;
  }

  start() {
    this.started = true;
  }

  stop() {
    this.onend();
  }

  abort() {}

  say(text, confidence) {
    const result = [{ transcript: text, confidence }];
    result.isFinal = true;
    this.onresult({ resultIndex: 0, results: [result] });
  }
}

let spoken;
beforeEach(() => {
  localStorage.clear();
  spoken = [];
  window.SpeechRecognition = FakeRecognition;
  window.SpeechSynthesisUtterance = function Utterance(text) {
    this.text = text;
  };
  window.speechSynthesis = {
    getVoices: () => [{ lang: 'ru-RU', name: 'Irina' }, { lang: 'en-GB', name: 'Hazel' }],
    speak: (u) => {
      spoken.push({ text: u.text, lang: u.lang });
      u.onend();
    },
    cancel: () => {},
  };
});

afterEach(() => {
  delete window.SpeechRecognition;
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
});

const STATUS = { 'GET /api/ai/status': { scan: true, interpreter: true, translator: 'gemini' } };

test('without the clinic server the page explains what is needed', async () => {
  render(<Interpreter />);
  expect(await screen.findByText(/need the clinic server/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /doctor speaks/i })).toBeDisabled();
});

test('the doctor types a message: translation, back-translation, number warning and voice', async () => {
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': {
      translation: 'Принимайте 50 мг', backTranslation: 'Take 50 mg', provider: 'gemini',
      warnings: ['Check the numbers: the original has 500, the translation has 50.'],
    },
  });
  try {
    render(<Interpreter />);
    const input = screen.getByLabelText('Doctor types a message');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'Take 500 mg' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Translate' })[0]);

    expect(await screen.findByText('Принимайте 50 мг')).toBeInTheDocument();
    expect(api.calls.find((c) => c.path === '/api/interpreter/translate').body)
      .toEqual({ text: 'Take 500 mg', from: 'en', to: 'ru' });
    expect(screen.getByText('Take 50 mg')).toBeInTheDocument();
    expect(screen.getByText(/Check the numbers/)).toBeInTheDocument();
    await waitFor(() => expect(spoken).toEqual([{ text: 'Принимайте 50 мг', lang: 'ru-RU' }]));
    expect(screen.getByText(/synthetic/)).toBeInTheDocument(); // free Gemini tier: test data only
  } finally {
    api.stop();
  }
});

test('push-to-talk: the patient speaks Russian and the doctor hears English', async () => {
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': (body) => ({ translation: 'My stomach hurts', backTranslation: body.text, provider: 'gemini', warnings: [] }),
  });
  try {
    render(<Interpreter />);
    const mic = screen.getByRole('button', { name: /patient speaks/i });
    await waitFor(() => expect(mic).toBeEnabled());
    fireEvent.click(mic);
    expect(FakeRecognition.last.lang).toBe('ru-RU');
    act(() => FakeRecognition.last.say('У меня болит живот'));
    expect(screen.getByText('У меня болит живот')).toBeInTheDocument(); // shown while listening
    fireEvent.click(screen.getByRole('button', { name: /stop & translate/i }));

    expect(await screen.findByText('My stomach hurts')).toBeInTheDocument();
    expect(api.calls.find((c) => c.path === '/api/interpreter/translate').body)
      .toEqual({ text: 'У меня болит живот', from: 'ru', to: 'en' });
    await waitFor(() => expect(spoken[0]).toEqual({ text: 'My stomach hurts', lang: 'en-GB' }));
  } finally {
    api.stop();
  }
});

test('wrongly recognised text can be corrected and translated again', async () => {
  let answer = 'Это болит?';
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': () => ({ translation: answer, backTranslation: '', provider: 'gemini', warnings: [] }),
  });
  try {
    render(<Interpreter />);
    const input = screen.getByLabelText('Doctor types a message');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'Does this hurt' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Translate' })[0]);
    await screen.findByText('Это болит?');

    answer = 'Здесь болит?';
    fireEvent.click(screen.getByRole('button', { name: 'Edit text' }));
    fireEvent.change(screen.getByLabelText('Correct the recognised text'), { target: { value: 'Does it hurt here' } });
    fireEvent.click(screen.getByRole('button', { name: 'Translate again' }));
    expect(await screen.findByText('Здесь болит?')).toBeInTheDocument();
    expect(api.calls.filter((c) => c.path === '/api/interpreter/translate')[1].body.text).toBe('Does it hurt here');
  } finally {
    api.stop();
  }
});

test('swap languages, Arabic right-to-left, and a clear message when there is no voice', async () => {
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': { translation: 'أين الألم؟', backTranslation: 'Where is the pain?', provider: 'azure', warnings: [] },
  });
  try {
    render(<Interpreter />);
    fireEvent.change(screen.getByLabelText('Patient language'), { target: { value: 'ar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Swap languages' }));
    expect(screen.getByLabelText('Doctor language')).toHaveValue('ar');
    expect(screen.getByLabelText('Patient language')).toHaveValue('en');
    fireEvent.click(screen.getByRole('button', { name: 'Swap languages' }));

    const input = screen.getByLabelText('Doctor types a message');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'Where is the pain?' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Translate' })[0]);

    const arabic = await screen.findByText('أين الألم؟');
    expect(arabic).toHaveAttribute('dir', 'rtl');
    expect(await screen.findByText(/no Arabic voice/)).toBeInTheDocument(); // the fake device has no Arabic voice
  } finally {
    api.stop();
  }
});

test('a server error is shown on the message', async () => {
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': { status: 429, message: 'The free AI quota is used up for now.' },
  });
  try {
    render(<Interpreter />);
    const input = screen.getByLabelText('Doctor types a message');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'Hello' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Translate' })[0]);
    expect(await screen.findByText(/free AI quota is used up/)).toBeInTheDocument();
  } finally {
    api.stop();
  }
});

test('Sila: the doctor ends the conversation – copy first, then everything is cleared', async () => {
  const api = fakeBackend({
    ...STATUS,
    'POST /api/interpreter/translate': { translation: 'Здравствуйте', backTranslation: 'Hello', provider: 'gemini', warnings: [] },
  });
  const copied = [];
  Object.assign(navigator, { clipboard: { writeText: async (t) => { copied.push(t); } } });
  try {
    render(<Interpreter />);
    expect(screen.getByRole('heading', { name: /Sila/ })).toBeInTheDocument();
    const end = screen.getByRole('button', { name: 'End conversation' });
    expect(end).toBeDisabled(); // nothing to end yet

    const input = screen.getByLabelText('Doctor types a message');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'Hello' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Translate' })[0]);
    await screen.findByText('Здравствуйте');

    fireEvent.click(end);
    const dialog = screen.getByRole('alertdialog', { name: /end the conversation/i });
    expect(dialog).toHaveTextContent(/nothing is saved/i);

    // "Keep talking" closes the question and keeps the messages
    fireEvent.click(screen.getByRole('button', { name: 'Keep talking' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Здравствуйте')).toBeInTheDocument();

    fireEvent.click(end);
    fireEvent.click(screen.getByRole('button', { name: 'Copy conversation' }));
    expect(await screen.findByRole('button', { name: 'Copied ✓' })).toBeInTheDocument();
    expect(copied[0]).toBe('Doctor (English): Hello\n→ Russian: Здравствуйте');

    fireEvent.click(screen.getAllByRole('button', { name: 'End conversation' })[1]);
    expect(screen.queryByText('Здравствуйте')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText(/Conversation ended/)).toBeInTheDocument();
  } finally {
    api.stop();
    delete navigator.clipboard;
  }
});

test('ending while the microphone is on stops listening', async () => {
  const api = fakeBackend(STATUS);
  try {
    render(<Interpreter />);
    const mic = screen.getByRole('button', { name: /doctor speaks/i });
    await waitFor(() => expect(mic).toBeEnabled());
    fireEvent.click(mic);
    const rec = FakeRecognition.last;
    rec.abort = jest.fn();
    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'End conversation' })[1]);
    expect(rec.abort).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /doctor speaks/i })).toBeInTheDocument();
  } finally {
    api.stop();
  }
});

test('transcriptOf skips messages that failed or are still translating', () => {
  expect(transcriptOf([
    { side: 'patient', from: 'ar', to: 'en', original: 'مرحبا', translation: 'Hello', state: 'done' },
    { side: 'doctor', from: 'en', to: 'ar', original: 'x', translation: '', state: 'error' },
  ])).toBe('Patient (Arabic): مرحبا\n→ English: Hello');
});

test('unclear speech is not translated: it goes into the box to be checked first', () => {
  expect(needsCheck('My stomach hurts since yesterday', 0.92)).toBe(false);
  expect(needsCheck('My stomach hurts since yesterday', 0.4)).toBe(true); // noise, accent
  expect(needsCheck('Stomach', 0)).toBe(true); // one word: probably cut off
  expect(needsCheck('My stomach hurts', 0)).toBe(false); // 0 = the browser gives no confidence
});
