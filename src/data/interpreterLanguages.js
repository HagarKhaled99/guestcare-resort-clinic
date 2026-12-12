// Languages of the medical interpreter (same codes as the backend, ai/Languages.java).
// speech: the browser's speech-recognition / voice language. rtl: written right to left.
export const INTERPRETER_LANGUAGES = [
  { code: 'ar', name: 'Arabic', native: 'العربية', speech: 'ar-EG', rtl: true },
  { code: 'en', name: 'English', native: 'English', speech: 'en-GB' },
  { code: 'ru', name: 'Russian', native: 'Русский', speech: 'ru-RU' },
  { code: 'de', name: 'German', native: 'Deutsch', speech: 'de-DE' },
  { code: 'fr', name: 'French', native: 'Français', speech: 'fr-FR' },
  { code: 'it', name: 'Italian', native: 'Italiano', speech: 'it-IT' },
  { code: 'pl', name: 'Polish', native: 'Polski', speech: 'pl-PL' },
  { code: 'es', name: 'Spanish', native: 'Español', speech: 'es-ES' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', speech: 'uk-UA' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', speech: 'tr-TR' },
  { code: 'cs', name: 'Czech', native: 'Čeština', speech: 'cs-CZ' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', speech: 'nl-NL' },
  { code: 'zh', name: 'Chinese', native: '中文', speech: 'zh-CN' },
];

export const languageOf = (code) => INTERPRETER_LANGUAGES.find((l) => l.code === code) || INTERPRETER_LANGUAGES[1];
