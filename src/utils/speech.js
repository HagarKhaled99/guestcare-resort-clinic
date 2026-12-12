// =============================================================
//  Browser speech (free, no key): speech-to-text with the Web Speech API (Chrome, Edge, Safari)
//  and text-to-speech with speechSynthesis (every modern browser, voices depend on the device).
//  Nothing is recorded or stored by our app. Note: Chrome sends the audio to Google for recognition.
// =============================================================

const Recognition = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

export const canRecognise = () => Boolean(Recognition());
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

const ERRORS = {
  'not-allowed': 'Microphone access was blocked. Allow the microphone in the browser (lock icon in the address bar) or type the message.',
  'service-not-allowed': 'Microphone access was blocked. Allow the microphone in the browser or type the message.',
  'no-speech': 'No speech was heard. Hold the microphone closer and try again.',
  'audio-capture': 'No microphone was found. Connect one or type the message.',
  network: 'Speech recognition needs an internet connection. Type the message instead.',
  'language-not-supported': 'This browser cannot recognise this language. Type the message instead.',
};

/**
 * Push-to-talk: start() listens until stop() is called (or the speaker is silent for a while).
 * onText(text, isFinal) receives the words as they are recognised; onEnd() when listening stops.
 */
export function createRecogniser(lang, { onText, onError, onEnd }) {
  const Ctor = Recognition();
  if (!Ctor) return null;
  const recogniser = new Ctor();
  recogniser.lang = lang;
  recogniser.continuous = true;
  recogniser.interimResults = true;
  recogniser.maxAlternatives = 1;
  let finalText = '';
  let lowest = 1; // the lowest confidence of the recognised parts (0 = the browser does not say)
  recogniser.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const { transcript: piece, confidence } = event.results[i][0];
      if (event.results[i].isFinal) {
        finalText += `${piece} `;
        if (confidence > 0) lowest = Math.min(lowest, confidence);
      } else interim += piece;
    }
    onText((finalText + interim).trim(), !interim, lowest);
  };
  recogniser.onerror = (event) => {
    if (event.error === 'aborted') return;
    onError(ERRORS[event.error] || `Speech recognition failed (${event.error}). Type the message instead.`);
  };
  recogniser.onend = () => onEnd();
  return recogniser;
}

/** The best voice of the device for a language ("ru-RU" -> a Russian voice), or null. */
export function voiceFor(lang) {
  if (!canSpeak()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const base = lang.slice(0, 2).toLowerCase();
  return voices.find((v) => v.lang?.toLowerCase() === lang.toLowerCase())
    || voices.find((v) => v.lang?.toLowerCase().startsWith(base))
    || null;
}

/** Reads the text aloud. Resolves true when it was spoken, false when the device has no voice for it. */
export function speak(text, lang) {
  return new Promise((resolve) => {
    if (!canSpeak() || !text) {
      resolve(false);
      return;
    }
    const voice = voiceFor(lang);
    const voicesLoaded = (window.speechSynthesis.getVoices() || []).length > 0;
    if (!voice && voicesLoaded) {
      resolve(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    utterance.rate = 0.95; // a little slower: clearer for patients
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(false);
    window.speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
