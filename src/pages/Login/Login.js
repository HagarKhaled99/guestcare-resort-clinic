import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { login, getCurrentUser, homePathFor, requestPasswordReset, DEMO_LOGINS } from '../../utils/auth';
import EmergencyReportForm from '../Emergency/EmergencyReportForm';
import {
  UserIcon, LockIcon, EyeIcon, EyeOffIcon, ShieldIcon,
  PatientsIcon, PillIcon, AlertIcon, ChartIcon, CloseIcon, KeyIcon, MoonIcon, SunIcon,
} from '../../components/Icons';
import BeachScene from './BeachScene';
import { LOGIN_LANGUAGES, LOGIN_TEXT, savedLanguage, saveLanguage } from './loginText';
import GuestCareLogo from '../../components/GuestCareLogo';
import './Login.css';

const FEATURE_ICONS = [PatientsIcon, PillIcon, AlertIcon, ChartIcon];
const ROLES = ['doctor', 'nurse', 'patient'];
const THEME_KEY = 'resortClinicTheme'; // same key as the Night shift button in the app (Layout.js)

/** Night picture from 19:00 to 05:59, or when Night shift was chosen in the app. */
export function isNightTime(now = new Date(), savedTheme = localStorage.getItem(THEME_KEY)) {
  const hour = now.getHours();
  return savedTheme === 'dark' || hour >= 19 || hour < 6;
}

/** The three steps of a password reset, so the user knows what happens after sending. */
function ResetSteps({ t }) {
  return (
    <div className="login-reset-steps">
      <strong>{t.resetNext}</strong>
      <ol>
        {t.resetSteps.map((step) => <li key={step}>{step}</li>)}
      </ol>
    </div>
  );
}

const looksLikeRoom = (typed) => /^[a-z]{2}[\s-]*\d{2,4}$/i.test(typed.trim());
const looksLikePhone = (typed) => /^\+?[\d\s()-]{6,}$/.test(typed.trim());

/**
 * "Forgot password?" – sends a reset request to the clinic (no login needed). Room guests also give the phone number
 * they gave the hotel and the check-in date, so a guest who already left cannot ask for the next guest's room.
 * Employees sign in with their phone number: nothing more to ask.
 */
function ForgotPassword({ t, role, onClose }) {
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const asksIdentity = (role === 'patient' || looksLikeRoom(username)) && !looksLikePhone(username);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (asksIdentity && (!phone.trim() || !checkInDate)) {
      setError(t.resetIdentityMissing);
      return;
    }
    setSending(true);
    const result = await requestPasswordReset(username, asksIdentity ? { phone, checkInDate } : {});
    setSending(false);
    if (result.ok) setMessage(result.message);
    else setError(result.message);
  };

  return (
    <div className="login-modal-backdrop" role="dialog" aria-modal="true" aria-label={t.resetTitle}>
      <div className="login-modal login-modal-sm">
        <div className="login-modal-head">
          <h2 className="is-plain"><KeyIcon size={20} /> {t.resetTitle}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close}><CloseIcon /></button>
        </div>
        {message ? (
          <>
            <p className="login-reset-sent" role="status">{message}</p>
            <ResetSteps t={t} />
            <button type="button" className="btn btn-primary login-submit" onClick={onClose}>{t.resetBack}</button>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <p className="login-modal-note">{t.resetIntro}</p>
            <ResetSteps t={t} />
            <label className="field">
              <span>{t.resetField}</span>
              <div className="input-wrap">
                <UserIcon size={18} />
                <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus
                       placeholder={role === 'patient' ? t.roomPlaceholder : t.usernamePlaceholder} />
              </div>
            </label>
            {asksIdentity && (
              <>
                <p className="login-modal-note login-identity-note">{t.resetIdentityNote}</p>
                <div className="login-identity">
                  <label className="field">
                    <span>{t.resetPhone} <span className="required" aria-hidden="true">*</span></span>
                    <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel"
                           placeholder="+49 1701234567" aria-required="true" aria-label={t.resetPhone} />
                  </label>
                  <label className="field">
                    <span>{t.resetCheckIn} <span className="required" aria-hidden="true">*</span></span>
                    <input type="date" value={checkInDate} onChange={(e) => setCheckInDate(e.target.value)}
                           aria-required="true" aria-label={t.resetCheckIn} max={new Date().toLocaleDateString('sv-SE')} />
                  </label>
                </div>
              </>
            )}
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="btn btn-primary login-submit" type="submit" disabled={sending}>{t.resetSend}</button>
          </form>
        )}
      </div>
    </div>
  );
}

function Login() {
  const navigate = useNavigate();
  const [lang, setLang] = useState(savedLanguage);
  const [role, setRole] = useState('doctor');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showEmergency, setShowEmergency] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [night, setNight] = useState(() => isNightTime());

  const t = LOGIN_TEXT[lang];
  const rtl = lang === 'ar';

  // Already logged in? Go straight to the right home page.
  const current = getCurrentUser();
  if (current) return <Navigate to={homePathFor(current.role)} replace />;

  const chooseLanguage = (code) => {
    setLang(code);
    saveLanguage(code);
  };

  // The moon/sun button also switches the app's Night shift, so the choice carries on after sign-in.
  const toggleNight = () => {
    setNight((n) => {
      localStorage.setItem(THEME_KEY, n ? 'light' : 'dark');
      return !n;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError(role === 'patient' ? t.missingRoom : t.missingStaff);
      return;
    }

    setLoading(true);
    const result = await login(username, password, role);
    setLoading(false);
    if (result.ok) navigate(result.user.mustChangePassword ? '/change-password' : homePathFor(result.user.role), { replace: true });
    else setError(result.message);
  };

  const fillDemo = (demoRole) => {
    setRole(demoRole);
    setUsername(DEMO_LOGINS[demoRole]);
    setPassword('1234');
    setError('');
  };

  return (
    // data-theme="light": the sign-in side always uses the Day colours; only the picture on the left
    // changes to the night scene (is-night).
    <div className={`login-page${night ? ' is-night' : ''}`} data-theme="light" dir={rtl ? 'rtl' : 'ltr'} lang={lang}>
      {/* ---------- Left: the clinic's story with the beach scene ---------- */}
      <section className="login-hero">
        <div className="hero-sun" aria-hidden="true" />
        <div className="hero-cloud hero-cloud-1" aria-hidden="true" />
        <div className="hero-cloud hero-cloud-2" aria-hidden="true" />

        <div className="hero-top">
          <div className="hero-brand">
            {/* dark text on the day beach, white text on the night beach */}
            <GuestCareLogo tone={night ? 'dark' : 'light'} />
          </div>
          <span className="hero-oncall"><i aria-hidden="true" /> {t.onCall}</span>
        </div>

        <div className="hero-text">
          <h1>{t.headline[0]} <br /><em>{t.headline[1]}</em> <br />{t.headline[2]}</h1>
          <p>{t.intro}</p>
        </div>

        <ul className="hero-features">
          {t.features.map((text, i) => {
            const Icon = FEATURE_ICONS[i];
            return (
              <li key={text}>
                <span><Icon size={18} /></span>
                {text}
              </li>
            );
          })}
        </ul>

        <small className="hero-foot"><ShieldIcon size={15} /> {t.privacy}</small>

        <BeachScene night={night} />
      </section>

      {/* ---------- Right: sign in ---------- */}
      <section className="login-panel">
        <div className="login-topbar">
          <button type="button" className="login-daynight" onClick={toggleNight}
                  aria-label={night ? t.dayView : t.nightView} title={night ? t.dayView : t.nightView}>
            {night ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>
          <div className="login-languages" role="group" aria-label={t.language}>
            {LOGIN_LANGUAGES.map((l) => (
              <button key={l.code} type="button" className={lang === l.code ? 'active' : ''}
                      aria-pressed={lang === l.code} title={l.name} lang={l.code} onClick={() => chooseLanguage(l.code)}>
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="login-card">
          <div className="login-mobile-brand"><GuestCareLogo /></div>

          {/* TA comment 1: a guest without an account can still call for help */}
          <button type="button" className="btn btn-danger login-emergency" onClick={() => setShowEmergency(true)}>
            <AlertIcon size={20} /> {t.emergency}
          </button>

          <form onSubmit={handleSubmit} noValidate>
            <h2>{t.welcome}</h2>
            <p className="login-sub">{t.signInSub}</p>

            <div className="role-switch role-switch-3" role="tablist" aria-label="Sign in as">
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={role === r}
                  className={role === r ? 'active' : ''}
                  onClick={() => { setRole(r); setError(''); }}
                >
                  {t.roles[r]}
                </button>
              ))}
            </div>

            <label className="field">
              <span>{role === 'patient' ? t.room : t.username}</span>
              <div className="input-wrap">
                <UserIcon size={18} />
                <input
                  type="text"
                  placeholder={role === 'patient' ? t.roomPlaceholder : t.usernamePlaceholder}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </label>

            <label className="field">
              <span>{t.password}</span>
              <div className="input-wrap">
                <LockIcon size={18} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="toggle-pass"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                >
                  {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
            </label>
            <button type="button" className="login-forgot" onClick={() => setShowForgot(true)}>{t.forgot}</button>

            {error && <div className="login-error" role="alert">{error}</div>}

            <button className="btn btn-primary login-submit" type="submit" disabled={loading}>
              {loading ? <span className="spinner" /> : t.signInAs(t.roles[role])}
            </button>

            <div className="demo-box">
              <span>{t.demo}</span>
              <div>
                {ROLES.map((r) => (
                  <button key={r} type="button" lang="en" onClick={() => fillDemo(r)}>{DEMO_LOGINS[r]}</button>
                ))}
              </div>
            </div>
            <Link to="/hotel" className="login-hotel-link" lang="en">Hotel reception? Open the front desk →</Link>
          </form>
        </div>
      </section>

      {showEmergency && (
        <div className="login-modal-backdrop" role="dialog" aria-modal="true" aria-label="Report an emergency">
          <div className="login-modal" dir="ltr">
            <div className="login-modal-head">
              <h2><AlertIcon size={20} /> {t.emergency}</h2>
              <button type="button" className="icon-btn" onClick={() => setShowEmergency(false)} aria-label={t.close}>
                <CloseIcon />
              </button>
            </div>
            <p className="login-modal-note" dir={rtl ? 'rtl' : 'ltr'}>{t.emergencyNote}</p>
            <EmergencyReportForm reporter={{ name: 'Guest (login page)', role: 'guest' }} showPhone />
          </div>
        </div>
      )}

      {showForgot && <ForgotPassword t={t} role={role} onClose={() => setShowForgot(false)} />}
    </div>
  );
}

export default Login;
