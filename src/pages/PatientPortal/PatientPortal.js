import { useEffect, useState } from 'react';
import MyIntakeForm from './MyIntakeForm';
import { intakeTranslations } from '../../data/intakeTranslations';
import { getCurrentUser } from '../../utils/auth';
import { getPatient } from '../../utils/patientStore';
import { getFollowUpsForPatient, getMissedToRebook, displayStatus, syncFollowUps } from '../../utils/followUpStore';
import { todayISO } from '../../data/mockData';
import BookAppointmentForm from '../FollowUps/BookAppointmentForm';
import EmergencyReportForm from '../Emergency/EmergencyReportForm';
import MyEmergencyReports from '../Emergency/MyEmergencyReports';
import BeachScene from '../Login/BeachScene';
import { AlertIcon, CalendarIcon, ChevronLeftIcon, ClockIcon, EncounterIcon, KeyIcon } from '../../components/Icons';
import { DATE_LOCALE, PORTAL_LANGUAGES, PORTAL_TEXT, savedLanguage, saveLanguage } from './portalText';
import './PatientPortal.css';
import useClinicData from '../../utils/useClinicData';

const statusBadge = {
  Requested: 'warning', Upcoming: 'info', Today: 'info', Overdue: 'danger',
  Completed: 'success', Missed: 'danger', Declined: 'muted',
};

const dateOf = (iso) => new Date(`${iso}T12:00:00`);

/** The language pills (same languages as the login page; the choice is remembered). */
function LanguagePills({ lang, onChange, label }) {
  return (
    <div className="portal-languages" role="group" aria-label={label}>
      {PORTAL_LANGUAGES.map((l) => (
        <button key={l.code} type="button" className={lang === l.code ? 'active' : ''} aria-pressed={lang === l.code}
                title={l.name} lang={l.code} onClick={() => onChange(l.code)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Patient portal (owner: Hagar; booking form by Ahmed, emergency form by Salma).
 * Phone-style design (two columns on a laptop): a home screen with two big buttons and
 * "Your appointments"; booking and the emergency report open as their own screen with a back arrow.
 * The patient chooses the language (EN · ع · DE · IT · RU · PL). Missed appointments can be booked again.
 * TA comment 1: a patient can only book an appointment, report an emergency
 * and see their OWN appointments – never other patients or medical notes.
 */
function PatientPortal() {
  useClinicData(); // backend on: draw again when new data arrives from the database
  const user = getCurrentUser();
  const patient = getPatient(user?.patientId);
  const [lang, setLang] = useState(savedLanguage);
  const [screen, setScreen] = useState(''); // '' (home) | 'book' | 'emergency'
  const [rebook, setRebook] = useState(null); // the missed appointment booked again
  const [notice, setNotice] = useState('');
  const [, setRefresh] = useState(0);

  const t = PORTAL_TEXT[lang] || PORTAL_TEXT.en;
  const locale = DATE_LOCALE[lang] || 'en-GB';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const longDate = (iso) => dateOf(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  // Backend on: the appointments come from the database
  useEffect(() => {
    const refresh = () => setRefresh((n) => n + 1);
    window.addEventListener('follow-ups-changed', refresh);
    syncFollowUps('patient');
    return () => window.removeEventListener('follow-ups-changed', refresh);
  }, []);

  const chooseLanguage = (code) => {
    setLang(code);
    saveLanguage(code);
  };

  const today = todayISO();
  const myAppointments = getFollowUpsForPatient(user?.patientId)
    .filter((f) => f.date >= today || f.status === 'Requested')
    .filter((f) => f.status !== 'Missed');
  const missed = getMissedToRebook(user?.patientId);
  // The next confirmed visit – e.g. the follow-up the doctor planned at the first visit – shown big on the home screen
  const nextVisit = myAppointments.find((f) => f.status === 'Upcoming' && displayStatus(f) !== 'Overdue');
  const firstName = (patient?.name || user?.name || '').split(' ')[0];

  const open = (name, missedOne = null) => {
    setNotice('');
    setRebook(missedOne);
    setScreen(name);
  };
  const home = () => { setScreen(''); setRebook(null); };

  const header = (
    <div className="portal-bar">
      <LanguagePills lang={lang} onChange={chooseLanguage} label={t.language} />
    </div>
  );

  if (screen === 'book') {
    return (
      <div className="portal portal-single" dir={dir} lang={lang}>
        {header}
        <section className="card portal-screen">
          <header className="portal-screen-head">
            <button type="button" className="portal-back" onClick={home} aria-label={t.back}><ChevronLeftIcon /></button>
            <h2>{rebook ? t.bookAgain : t.book}</h2>
          </header>
          <BookAppointmentForm
            patientId={user?.patientId}
            rebook={rebook}
            text={t.booking}
            locale={locale}
            onBooked={(f) => {
              setNotice(t.requestSent(longDate(f.date), f.time));
              home();
            }}
          />
        </section>
      </div>
    );
  }

  if (screen === 'intake') {
    return (
      <div className="portal portal-single" dir={dir} lang={lang}>
        {header}
        <section className="card portal-screen">
          <header className="portal-screen-head">
            <button type="button" className="portal-back" onClick={home} aria-label={t.back}><ChevronLeftIcon /></button>
            <h2>{intakeTranslations[lang]?.title || intakeTranslations.en.title}</h2>
          </header>
          <MyIntakeForm key={lang} patientId={user?.patientId} lang={lang}
                        defaultSex={patient?.gender ? patient.gender.toLowerCase() : ''} />
        </section>
      </div>
    );
  }

  if (screen === 'emergency') {
    return (
      <div className="portal portal-single" dir={dir} lang={lang}>
        {header}
        <section className="card portal-screen">
          <header className="portal-screen-head is-danger">
            <button type="button" className="portal-back" onClick={home} aria-label={t.back}><ChevronLeftIcon /></button>
            <div>
              <h2>{t.emergency}</h2>
              <p>{t.emergencyNote}</p>
            </div>
          </header>
          <EmergencyReportForm
            reporter={{ name: user?.name, role: 'patient', patientId: user?.patientId }}
            showPhone
            text={t.form}
            submitLabel={t.sendToDoctor}
            onSent={() => setRefresh((n) => n + 1)}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="portal" dir={dir} lang={lang}>
      {header}

      <div className="portal-columns">
        {/* ---------- Left (laptop) / top (phone): greeting and the two big buttons ---------- */}
        <div className="portal-main">
          <section className="portal-hero">
            <BeachScene />
            <div className="portal-hero-card">
              {user?.roomId && (
                <p className="portal-room">
                  <KeyIcon size={14} /> {t.room} <code>{user.roomId}</code>
                  {patient?.placeOfStay && <span> · {patient.placeOfStay}</span>}
                </p>
              )}
              <h2>{t.hello(firstName)}</h2>
            </div>
          </section>

          {nextVisit && (
            <section className="portal-next" aria-label={t.nextVisit}>
              <span className="portal-date" aria-hidden="true">
                <small>{dateOf(nextVisit.date).toLocaleDateString(locale, { weekday: 'short' })}</small>
                <strong>{dateOf(nextVisit.date).getDate()}</strong>
              </span>
              <div>
                <h3>
                  {t.nextVisit}
                  {displayStatus(nextVisit) === 'Today' && <span className="badge badge-info">{t.status.Today}</span>}
                </h3>
                <p className="portal-next-when"><ClockIcon size={15} /> {longDate(nextVisit.date)} · {nextVisit.time}</p>
                <p className="portal-next-reason">{nextVisit.reason}</p>
                <small>{nextVisit.source === 'PATIENT_BOOKING' ? t.nextVisitConfirmed : t.nextVisitPlanned}</small>
              </div>
            </section>
          )}

          <section className="portal-actions">
            <button type="button" className="portal-action" onClick={() => open('book')}>
              <CalendarIcon size={26} />
              <span>
                <strong>{t.book}</strong>
                <small>{t.bookHint}</small>
              </span>
            </button>
            <button type="button" className="portal-action" onClick={() => open('intake')}>
              <EncounterIcon size={26} />
              <span>
                <strong>{intakeTranslations[lang]?.title || intakeTranslations.en.title}</strong>
                <small>{intakeTranslations[lang]?.instruction || intakeTranslations.en.instruction}</small>
              </span>
            </button>
            <button type="button" className="portal-action is-danger" onClick={() => open('emergency')}>
              <AlertIcon size={26} />
              <span>
                <strong>{t.emergency}</strong>
                <small>{t.emergencyHint}</small>
              </span>
            </button>
          </section>

          {notice && <p className="portal-notice" role="status">{notice}</p>}
        </div>

        {/* ---------- Right (laptop) / below (phone): appointments and reports ---------- */}
        <div className="portal-side">
          {missed.length > 0 && (
            <section className="portal-list portal-missed">
              <h3>{t.missedTitle}</h3>
              <p className="portal-missed-text">{t.missedText}</p>
              <ul>
                {missed.map((f) => (
                  <li key={f.id} className="portal-appt is-missed">
                    <span className="portal-date is-missed" aria-label={longDate(f.date)}>
                      <small>{dateOf(f.date).toLocaleDateString(locale, { weekday: 'short' })}</small>
                      <strong>{dateOf(f.date).getDate()}</strong>
                    </span>
                    <span className="portal-appt-text">
                      <strong>{f.time} · {f.reason}</strong>
                      <small>{t.status.Missed}</small>
                    </span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => open('book', f)}>
                      {t.bookAgain}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="portal-list">
            <h3>{t.yourAppointments}</h3>
            {myAppointments.length === 0 ? (
              <p className="portal-empty">{t.noAppointments}</p>
            ) : (
              <ul>
                {myAppointments.map((f) => {
                  const status = displayStatus(f);
                  const waiting = status === 'Requested';
                  return (
                    <li key={f.id} className="portal-appt">
                      <span className={`portal-date${waiting ? ' is-waiting' : ''}`} aria-label={longDate(f.date)}>
                        <small>{dateOf(f.date).toLocaleDateString(locale, { weekday: 'short' })}</small>
                        <strong>{dateOf(f.date).getDate()}</strong>
                      </span>
                      <span className="portal-appt-text">
                        <strong>{f.time} · {f.reason}</strong>
                        <small>{t.statusText[status] || (f.source === 'PATIENT_BOOKING' ? t.yourRequest : t.plannedByClinic)}</small>
                      </span>
                      <span className={`badge badge-${statusBadge[status] || 'muted'}`}>
                        {waiting && <ClockIcon size={12} />} {t.status[status] || status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* The nurse checks every report first; her answer appears here */}
          <MyEmergencyReports patientId={user?.patientId} text={t.reports} typeLabels={t.form.types} />
        </div>
      </div>
    </div>
  );
}

export default PatientPortal;
