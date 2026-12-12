import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAiStatus, translateText } from '../../utils/aiApi';
import { canRecognise, createRecogniser, speak, stopSpeaking } from '../../utils/speech';
import { getPatient } from '../../utils/patientStore';
import { INTERPRETER_LANGUAGES, languageOf } from '../../data/interpreterLanguages';
import { AlertIcon, MicIcon, SpeakerIcon, SwapIcon } from '../../components/Icons';
import './Interpreter.css';

const DOCTOR_LANGUAGE_KEY = 'resortClinicInterpreterLanguage';

/** Opened from a visit: /interpreter?patient=7 -> the patient's language is chosen. */
function patientFromUrl() {
  const id = new URLSearchParams(window.location.search).get('patient');
  return id ? getPatient(id) : null;
}

const SIDE_LABEL = { doctor: 'Doctor', patient: 'Patient' };

/** Plain text of the conversation (for the visit notes), e.g. "Doctor (Arabic): … / → English: …". */
export function transcriptOf(messages) {
  return messages.filter((m) => m.state === 'done').map((m) => [
    `${SIDE_LABEL[m.side]} (${languageOf(m.from).name}): ${m.original}`,
    `→ ${languageOf(m.to).name}: ${m.translation}`,
  ].join('\n')).join('\n\n');
}

/** Recognised speech that should be checked by a person before it is translated. */
export const needsCheck = (text, confidence = 1) =>
  (confidence > 0 && confidence < 0.6) || String(text).trim().split(/\s+/).length < 2;

/**
 * Sila – medical interpreter (owner: Hagar). "Sila" (صلة) means connection: doctor and patient speak their own language.
 * Speech-to-text and the voice come from the browser (free); the translation comes from the server
 * (Azure Translator or Gemini – the keys stay on the server). Nothing is recorded or stored.
 */
export default function Interpreter() {
  const [patient] = useState(patientFromUrl);
  const [status, setStatus] = useState(null);
  const [doctorLang, setDoctorLang] = useState(() => localStorage.getItem(DOCTOR_LANGUAGE_KEY) || 'en');
  const [patientLang, setPatientLang] = useState(() => (
    patient?.language && INTERPRETER_LANGUAGES.some((l) => l.code === patient.language) ? patient.language : 'ru'));
  const [messages, setMessages] = useState([]);
  const [listening, setListening] = useState(null); // 'doctor' | 'patient' | null
  const [liveText, setLiveText] = useState('');
  const [drafts, setDrafts] = useState({ doctor: '', patient: '' });
  const [speakingId, setSpeakingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ended, setEnded] = useState(false);
  const [copied, setCopied] = useState(false);
  const recogniser = useRef(null);
  const heard = useRef('');
  const confidenceRef = useRef(1);
  const nextId = useRef(1);
  const chatEnd = useRef(null);

  useEffect(() => {
    let alive = true;
    getAiStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
      recogniser.current?.abort?.();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(DOCTOR_LANGUAGE_KEY, doctorLang);
  }, [doctorLang]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const ready = Boolean(status?.interpreter);
  const langsOf = (side) => (side === 'doctor'
    ? { from: doctorLang, to: patientLang }
    : { from: patientLang, to: doctorLang });

  const update = useCallback((id, changes) => setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...changes } : m))), []);

  const play = useCallback(async (message) => {
    setNotice('');
    setSpeakingId(message.id);
    const spoken = await speak(message.translation, languageOf(message.to).speech);
    setSpeakingId(null);
    if (!spoken) {
      setNotice(`This device has no ${languageOf(message.to).name} voice – please show the text to the ${message.side === 'doctor' ? 'patient' : 'doctor'}.`);
    }
  }, []);

  const runTranslation = useCallback(async (id, text, from, to, side) => {
    update(id, { state: 'translating', error: '', original: text });
    try {
      const result = await translateText({ text, from, to });
      const done = { state: 'done', translation: result.translation, backTranslation: result.backTranslation, warnings: result.warnings || [] };
      update(id, done);
      play({ id, side, to, ...done });
    } catch (error) {
      update(id, { state: 'error', error: error.message });
    }
  }, [play, update]);

  const send = useCallback((side, rawText) => {
    const text = rawText.trim();
    if (!text) return;
    const { from, to } = langsOf(side);
    const id = nextId.current;
    nextId.current += 1;
    setEnded(false);
    setMessages((list) => [...list, { id, side, from, to, original: text, state: 'translating', warnings: [] }]);
    runTranslation(id, text, from, to, side);
  }, [doctorLang, patientLang, runTranslation]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Push-to-talk ----------
  const startListening = (side) => {
    setNotice('');
    stopSpeaking();
    heard.current = '';
    setLiveText('');
    const r = createRecogniser(languageOf(langsOf(side).from).speech, {
      onText: (text, _final, confidence = 1) => {
        heard.current = text;
        confidenceRef.current = confidence;
        setLiveText(text);
      },
      onError: (message) => setNotice(message),
      onEnd: () => {
        recogniser.current = null;
        setListening(null);
        setLiveText('');
        if (!heard.current) return;
        // Unclear speech (noise, accent, a cut-off sentence): nothing is translated yet – the text goes into the box
        // so the doctor can check or correct it first, then press Translate (clinical feedback, Dec 2026).
        if (needsCheck(heard.current, confidenceRef.current)) {
          setDrafts((d) => ({ ...d, [side]: heard.current }));
          setNotice('The speech was not clear – check or correct the text in the box, then translate it (or speak again).');
        } else {
          send(side, heard.current);
        }
      },
    });
    if (!r) return;
    recogniser.current = r;
    setListening(side);
    try {
      r.start();
    } catch {
      setListening(null);
      setNotice('The microphone could not be started. Type the message instead.');
    }
  };

  const toggleMic = (side) => {
    if (listening === side) {
      recogniser.current?.stop();
      return;
    }
    if (listening) recogniser.current?.abort?.();
    startListening(side);
  };

  const submitDraft = (side) => (event) => {
    event.preventDefault();
    send(side, drafts[side]);
    setDrafts((d) => ({ ...d, [side]: '' }));
  };

  const swap = () => {
    setDoctorLang(patientLang);
    setPatientLang(doctorLang);
  };

  const micSupported = canRecognise();

  // ---------- End of the conversation: nothing is kept ----------
  const copyConversation = async () => {
    try {
      await navigator.clipboard.writeText(transcriptOf(messages));
      setCopied(true);
    } catch {
      setNotice('Copying is not allowed in this browser – select the text with the mouse instead.');
    }
  };

  const endConversation = () => {
    recogniser.current?.abort?.();
    recogniser.current = null;
    stopSpeaking();
    setListening(null);
    setLiveText('');
    setMessages([]);
    setDrafts({ doctor: '', patient: '' });
    setNotice('');
    setConfirmEnd(false);
    setCopied(false);
    setEnded(true);
  };

  const panel = (side) => {
    const lang = languageOf(langsOf(side).from);
    const isOn = listening === side;
    return (
      <div className={`int-speaker int-speaker-${side}`}>
        <button type="button" className={`int-mic ${isOn ? 'is-on' : ''}`} onClick={() => toggleMic(side)}
                disabled={!ready || !micSupported || (listening && !isOn)} aria-pressed={isOn}>
          <MicIcon size={22} />
          <span>{isOn ? 'Stop & translate' : `${SIDE_LABEL[side]} speaks`}</span>
          <small>{lang.native}</small>
        </button>
        <form className="int-type" onSubmit={submitDraft(side)}>
          <input type="text" value={drafts[side]} dir={lang.rtl ? 'rtl' : 'ltr'} disabled={!ready}
                 onChange={(e) => setDrafts((d) => ({ ...d, [side]: e.target.value }))}
                 placeholder={`Or type (${lang.name})…`} aria-label={`${SIDE_LABEL[side]} types a message`} />
          <button type="submit" className="btn btn-outline btn-sm" disabled={!ready || !drafts[side].trim()}>Translate</button>
        </form>
      </div>
    );
  };

  return (
    <div className="int-page">
      <section className="int-head">
        <h2>Sila <span className="int-subtitle">· medical interpreter</span></h2>
        <p>
          Doctor and patient speak their own language. Press the microphone, speak, press again – the translation is shown and read aloud.
          {patient && <> Patient: <strong>{patient.name}</strong>.</>}
        </p>
      </section>

      <div className="int-safety" role="note">
        <AlertIcon size={18} />
        <p>
          Machine translation can be wrong. Check the <strong>back-translation</strong> under each message, and use a
          <strong> human interpreter</strong> for consent, emergencies or anything unclear.
          {status?.translator === 'gemini' && ' Free AI tier: use made-up (synthetic) conversations only.'}
        </p>
      </div>

      {status && !ready && <p className="int-error" role="alert">{status.message}</p>}

      <section className="card int-languages" aria-label="Languages">
        <label>
          <span>Doctor</span>
          <select value={doctorLang} onChange={(e) => setDoctorLang(e.target.value)} aria-label="Doctor language">
            {INTERPRETER_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} – {l.native}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-outline int-swap" onClick={swap} aria-label="Swap languages" title="Swap languages">
          <SwapIcon size={18} />
        </button>
        <label>
          <span>Patient</span>
          <select value={patientLang} onChange={(e) => setPatientLang(e.target.value)} aria-label="Patient language">
            {INTERPRETER_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} – {l.native}</option>)}
          </select>
        </label>
      </section>

      <section className="card int-chat" aria-label="Conversation" aria-live="polite">
        <div className="int-chat-bar">
          <span>{messages.length ? `${messages.length} message${messages.length === 1 ? '' : 's'}` : 'Conversation'}</span>
          <button type="button" className="btn btn-outline btn-sm int-end" onClick={() => { setCopied(false); setConfirmEnd(true); }}
                  disabled={messages.length === 0 && !listening}>
            End conversation
          </button>
        </div>
        {confirmEnd && (
          <div className="int-confirm" role="alertdialog" aria-label="End the conversation?">
            <p><strong>End the conversation?</strong> All messages are removed from this screen – nothing is saved.
              Copy the conversation first if you want to add it to the visit notes.</p>
            <div>
              <button type="button" className="btn btn-outline btn-sm" onClick={copyConversation}>
                {copied ? 'Copied ✓' : 'Copy conversation'}
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={endConversation}>End conversation</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmEnd(false)}>Keep talking</button>
            </div>
          </div>
        )}
        {messages.length === 0 && !listening && (
          <p className="int-empty">
            {ended ? 'Conversation ended. Nothing was saved – you can start a new one.' : 'The conversation appears here. Nothing is recorded or saved.'}
          </p>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} speaking={speakingId === m.id} onReplay={() => play(m)}
                  onRetranslate={(text) => runTranslation(m.id, text, m.from, m.to, m.side)} />
        ))}
        {listening && (
          <div className={`int-bubble int-${listening} is-live`}>
            <span className="int-who">{SIDE_LABEL[listening]} · listening…</span>
            <p dir={languageOf(langsOf(listening).from).rtl ? 'rtl' : 'ltr'}>{liveText || '…'}</p>
          </div>
        )}
        <div ref={chatEnd} />
      </section>

      {notice && <p className="int-notice" role="status">{notice}</p>}
      {!micSupported && ready && (
        <p className="int-notice">This browser has no speech recognition (use Chrome or Edge) – type the messages instead.</p>
      )}

      <section className="int-controls">
        {panel('doctor')}
        {panel('patient')}
      </section>
    </div>
  );
}

function Bubble({ message: m, speaking, onReplay, onRetranslate }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.original);
  const from = languageOf(m.from);
  const to = languageOf(m.to);

  const retranslate = (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setEditing(false);
    onRetranslate(text.trim());
  };

  return (
    <article className={`int-bubble int-${m.side}`}>
      <span className="int-who">{SIDE_LABEL[m.side]} · {from.name} → {to.name}</span>

      {editing ? (
        <form className="int-edit" onSubmit={retranslate}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} dir={from.rtl ? 'rtl' : 'ltr'} rows={2}
                    aria-label="Correct the recognised text" />
          <div>
            <button type="submit" className="btn btn-primary btn-sm">Translate again</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditing(false); setText(m.original); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <p className="int-original" dir={from.rtl ? 'rtl' : 'ltr'}>{m.original}</p>
      )}

      {m.state === 'translating' && <p className="int-state">Translating…</p>}
      {m.state === 'error' && <p className="int-error" role="alert">{m.error}</p>}
      {m.state === 'done' && (
        <>
          <p className="int-translation" dir={to.rtl ? 'rtl' : 'ltr'} lang={m.to}>{m.translation}</p>
          {m.backTranslation && (
            <p className="int-back" dir="ltr">
              <span>Back-translation:</span> <bdi dir={from.rtl ? 'rtl' : 'ltr'}>{m.backTranslation}</bdi>
            </p>
          )}
          {m.warnings.map((w) => <p key={w} className="int-warning">⚠ {w}</p>)}
        </>
      )}

      {!editing && (
        <div className="int-actions">
          {m.state === 'done' && (
            <button type="button" className="btn btn-outline btn-sm" onClick={onReplay} disabled={speaking}>
              <SpeakerIcon size={15} /> {speaking ? 'Speaking…' : 'Replay'}
            </button>
          )}
          {m.state !== 'translating' && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>Edit text</button>
          )}
        </div>
      )}
    </article>
  );
}
