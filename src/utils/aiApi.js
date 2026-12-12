// =============================================================
//  AI features (owner: Hagar): the medical interpreter and the intake-form scanner.
//  React never sees an API key: the backend calls Gemini / Azure Translator (see docs/AI-FEATURES.md).
// =============================================================
import { apiFetch, isBackendEnabled } from './api';

const NOT_CONNECTED = {
  scan: false,
  interpreter: false,
  translator: 'none',
  message: 'The AI features need the clinic server: set REACT_APP_API_URL in .env.local and start the backend.',
};

/** { scan, interpreter, translator, message? } – which AI features are set up on the server. */
export async function getAiStatus() {
  if (!isBackendEnabled()) return NOT_CONNECTED;
  try {
    const status = await apiFetch('/api/ai/status');
    if (!status.scan && !status.interpreter) {
      return { ...status, message: 'The AI features are not set up on the server yet: add GEMINI_API_KEY to backend/.env (see docs/AI-FEATURES.md).' };
    }
    return status;
  } catch (error) {
    return { ...NOT_CONNECTED, message: error.message };
  }
}

/** -> { translation, backTranslation, provider, warnings } */
export function translateText({ text, from, to }) {
  return apiFetch('/api/interpreter/translate', { method: 'POST', body: { text, from, to } });
}

/**
 * Reads a completed paper form. questions: [{ number, text, english }].
 * -> { fullName, sex, signedDate, answers: [{ question, answer: 'YES'|'NO'|null, status, details, note }], warnings }
 * These are SUGGESTIONS – nothing is saved until the nurse checks them and presses Save.
 */
export function scanIntakeForm({ file, files, language, questions }) {
  const form = new FormData();
  (files || [file]).forEach((f) => form.append('file', f)); // several photos / pages of ONE form, in order
  form.append('language', language);
  form.append('questions', JSON.stringify(questions));
  return apiFetch('/api/intake-scans', { method: 'POST', body: form });
}
