import { useState } from 'react';
import { intakeTranslations } from '../../data/intakeTranslations';
import { DETAIL_QUESTIONS, PERSONAL_FIELDS, RECORD_VALUE, SECTIONS, appliesTo } from '../PatientIntakeForm/intakeRules';
import { getPatient } from '../../utils/patientStore';
import { submitOwnIntake } from '../../utils/intakeSelfStore';

// Short texts of this screen (the questions themselves come from the multilingual intake form)
const TEXT = {
  en: { details: 'Your details from the hotel check-in. Wrong? Tell the clinic or the reception.', intro: 'Fill this in before your visit – it saves time at the clinic. The nurse or the doctor goes through it with you, and you sign the paper form at the clinic.', send: 'Send to the clinic', sent: 'Thank you – the clinic has your answers and will check them with you.', missing: 'Please answer the marked questions.' },
  ar: { details: 'بياناتك من تسجيل الوصول في الفندق. هل هناك خطأ؟ أخبر العيادة أو الاستقبال.', intro: 'املأ هذه الاستمارة قبل زيارتك لتوفير الوقت. ستراجعها الممرضة أو الطبيب معك، وتوقّع النسخة الورقية في العيادة.', send: 'إرسال إلى العيادة', sent: 'شكرًا – وصلت إجاباتك إلى العيادة وسيتم مراجعتها معك.', missing: 'يرجى الإجابة عن الأسئلة المحددة.' },
  de: { details: 'Ihre Daten vom Hotel-Check-in. Etwas falsch? Sagen Sie es der Klinik oder der Rezeption.', intro: 'Füllen Sie dies vor Ihrem Besuch aus – das spart Zeit. Die Pflegekraft oder der Arzt geht es mit Ihnen durch; das Papierformular unterschreiben Sie in der Klinik.', send: 'An die Klinik senden', sent: 'Danke – die Klinik hat Ihre Antworten und bespricht sie mit Ihnen.', missing: 'Bitte beantworten Sie die markierten Fragen.' },
  it: { details: 'I suoi dati dal check-in dell’hotel. Qualcosa non va? Lo dica alla clinica o alla reception.', intro: 'Compili il modulo prima della visita – fa risparmiare tempo. L’infermiere o il medico lo controlla con lei; il modulo cartaceo si firma in clinica.', send: 'Invia alla clinica', sent: 'Grazie – la clinica ha le sue risposte e le controllerà con lei.', missing: 'Risponda alle domande segnate.' },
  ru: { details: 'Ваши данные с заселения в отеле. Есть ошибка? Сообщите клинике или на ресепшен.', intro: 'Заполните анкету до визита – это экономит время. Медсестра или врач проверит её вместе с вами; бумажную форму вы подпишете в клинике.', send: 'Отправить в клинику', sent: 'Спасибо – клиника получила ваши ответы и проверит их вместе с вами.', missing: 'Пожалуйста, ответьте на отмеченные вопросы.' },
  pl: { details: 'Twoje dane z zameldowania w hotelu. Coś się nie zgadza? Powiedz klinice lub recepcji.', intro: 'Wypełnij przed wizytą – to oszczędza czas. Pielęgniarka lub lekarz sprawdzi to z Tobą; papierowy formularz podpiszesz w klinice.', send: 'Wyślij do kliniki', sent: 'Dziękujemy – klinika ma Twoje odpowiedzi i sprawdzi je z Tobą.', missing: 'Odpowiedz na zaznaczone pytania.' },
};

/** The intake form for the patient, in the language chosen in the portal. */
function MyIntakeForm({ patientId, lang, defaultSex = '' }) {
  const f = intakeTranslations[lang] || intakeTranslations.en;
  const t = TEXT[lang] || TEXT.en;
  const [sex, setSex] = useState(defaultSex);
  const [answers, setAnswers] = useState({});
  const [details, setDetails] = useState({});
  const [problems, setProblems] = useState([]);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const wrong = new Set(problems.map((p) => p.index));
  const me = getPatient(patientId); // the guest's own record – made by the hotel check-in
  const myDetails = me ? PERSONAL_FIELDS.map((key) => [key, RECORD_VALUE[key](me)]).filter(([, value]) => value) : [];

  const send = async (e) => {
    e.preventDefault();
    const result = await submitOwnIntake({ patientId, language: lang, sex, answers, details });
    if (result.ok) return setSent(true);
    setProblems(result.problems || []);
    return setError(result.problems ? t.missing : result.message);
  };

  if (sent) return <p className="portal-notice" role="status">{t.sent}</p>;

  return (
    <form className="intake-self" onSubmit={send} noValidate>
      <p className="intake-self-intro">{t.intro}</p>
      {myDetails.length > 0 && (
        <section className="intake-self-details" aria-label={`${f.fields.fullName} & ${f.fields.nationality}`}>
          <h3>{f.fields.fullName} &amp; {f.fields.nationality}</h3>
          <dl>
            {myDetails.map(([key, value]) => (
              <div key={key}><dt>{f.fields[key]}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <small>{t.details}</small>
        </section>
      )}
      <fieldset className={`intake-self-q${wrong.has(-1) ? ' is-wrong' : ''}`}>
        <legend>{f.fields.sex}</legend>
        {[['female', f.fields.female], ['male', f.fields.male]].map(([value, label]) => (
          <label key={value}><input type="radio" name="sex" checked={sex === value} onChange={() => setSex(value)} /> {label}</label>
        ))}
      </fieldset>
      {SECTIONS.map((section) => {
        const indexes = Array.from({ length: section.end - section.start }, (_, i) => section.start + i).filter((i) => appliesTo(i, sex));
        if (!indexes.length) return null;
        return (
          <section key={section.key} className="intake-self-section">
            <h3>{f.sections[section.key]}</h3>
            {indexes.map((i) => (
              <fieldset key={i} className={`intake-self-q${wrong.has(i) ? ' is-wrong' : ''}`}>
                <legend>{i + 1}. {f.questions[i]}</legend>
                {[['yes', f.yes], ['no', f.no]].map(([value, label]) => (
                  <label key={value}>
                    <input type="radio" name={`q${i}`} checked={answers[i] === value} onChange={() => setAnswers({ ...answers, [i]: value })} /> {label}
                  </label>
                ))}
                {answers[i] === 'yes' && DETAIL_QUESTIONS.includes(i) && (
                  <input className="intake-self-detail" aria-label={`${i + 1}. ${f.fields.specify}`} placeholder={f.fields.specify}
                         value={details[i] || ''} onChange={(e) => setDetails({ ...details, [i]: e.target.value })} />
                )}
              </fieldset>
            ))}
          </section>
        );
      })}
      {error && <p className="portal-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary">{t.send}</button>
    </form>
  );
}

export default MyIntakeForm;
