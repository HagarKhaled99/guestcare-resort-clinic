import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getCurrentUser, logout, hasRole, isDoctor, ROLE_LABELS, listPasswordResetRequests, RESET_REQUESTS_CHANGED } from '../../utils/auth';
import { getActiveEmergencies } from '../../utils/emergencyStorage';
import { DATA_CHANGED, SYNC_ERROR, isBackendEnabled } from '../../utils/api';
import { SYNC_EVERY_MS, syncAll } from '../../utils/syncAll';
import { isAlarmMuted, isAlarmReady, setAlarmMuted, soundEmergencyAlarm, unlockAlarm } from '../../utils/emergencySound';
import {
  DashboardIcon, PatientsIcon, EncounterIcon, PillIcon, AlertIcon,
  ChartIcon, PrinterIcon, LogoutIcon, MenuIcon, CloseIcon,
  CalendarIcon, ArrowRightIcon, KeyIcon, LanguagesIcon, BellIcon, BellOffIcon, MoonIcon, SunIcon,
} from '../Icons';
import guestCareMark from '../../assets/guestcare-mark.png';
import './Layout.css';

const STAFF = ['doctor', 'nurse'];

// The Sidebar links. To add a page: add one line here + one <Route> in App.js
// "roles" = who sees the link (the route in App.js blocks the others too).
export const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon, roles: STAFF },
  { to: '/portal', label: 'My Portal', icon: DashboardIcon, roles: ['patient'] },
  { to: '/patients', label: 'Patient Records', icon: PatientsIcon, roles: STAFF },
  { to: '/encounter', label: 'Visits', icon: EncounterIcon, roles: STAFF },
  { to: '/sila', label: 'Sila – Interpreter', icon: LanguagesIcon, roles: STAFF },
  { to: '/follow-ups', label: 'Follow-Ups', icon: CalendarIcon, roles: STAFF },
  { to: '/medications', label: 'Medications', icon: PillIcon, roles: STAFF },
  // Room logins of the guests: password requests, new guests, check-out
  // Doctor receives, nurse reports and reviews, patient reports
  { to: '/emergency', label: 'Emergencies', labels: { patient: 'Report emergency' }, icon: AlertIcon },
  { to: '/statistics', label: 'Monthly Statistics', icon: ChartIcon, roles: ['doctor'] },
  { to: '/patient-intake', label: 'Patient Intake Form', icon: PrinterIcon, roles: STAFF },
];

const THEME_KEY = 'resortClinicTheme';

/**
 * Day / Night shift theme of the design system, remembered on this computer.
 * Night shift is for the doctor and nurse only: patients always see the Day colours
 * (they have no Night shift button, so a staff choice on the same computer must not reach them).
 */
function useTheme(allowNight) {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = allowNight ? theme : 'light';
    if (allowNight) localStorage.setItem(THEME_KEY, theme);
  }, [theme, allowNight]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

const initials = (name = '') =>
  name.replace(/^(Dr\.|Nurse)\s*/i, '').split(' ').map((w) => w[0]).slice(0, 2).join('');

/** Keeps a list from the emergency store up to date (same tab, other tabs, every 5 s). */
function useLiveList(read) {
  const [list, setList] = useState(read);
  useEffect(() => {
    const refresh = () => setList(read());
    window.addEventListener('emergency-alerts-changed', refresh); // same tab
    window.addEventListener('storage', refresh);                  // other tabs / the nurse's window
    const timer = setInterval(refresh, 5000);
    return () => {
      window.removeEventListener('emergency-alerts-changed', refresh);
      window.removeEventListener('storage', refresh);
      clearInterval(timer);
    };
  }, [read]);
  return list;
}

/**
 * Sidebar count (design system): red for the doctor's active emergencies. Every report goes straight to the doctor
 * (clinical feedback, Dec 2026) – the nurse has nothing to review, so she gets no count.
 */
function EmergencyCount({ role }) {
  const active = useLiveList(getActiveEmergencies);
  if (role === 'doctor' && active.length) {
    return <span className="nav-count is-alarm" aria-label={`${active.length} active`}>{active.length}</span>;
  }
  return null;
}

/** Number of "Forgot password" requests of clinic staff waiting for the doctor (checked every 10 s). */
function useResetRequestCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const list = await listPasswordResetRequests();
      if (alive) setCount(list.length);
    };
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener(RESET_REQUESTS_CHANGED, refresh);
    const timer = setInterval(refresh, 10000);
    return () => {
      alive = false;
      window.removeEventListener('storage', refresh);
      window.removeEventListener(RESET_REQUESTS_CHANGED, refresh);
      clearInterval(timer);
    };
  }, []);
  return count;
}

/** Key pill in the top bar (doctor): leads to the requests on the dashboard, where the temporary password is given. */
function ResetRequestsBadge() {
  const count = useResetRequestCount();
  if (!count) return null;
  return (
    <Link to="/dashboard#password-requests" className="btn btn-sun btn-sm reset-badge"
          title="Forgot-password requests waiting for you">
      <KeyIcon size={16} />
      <span>{count} password request{count === 1 ? '' : 's'}</span>
    </Link>
  );
}

/** Doctor only: a red banner on EVERY page while an emergency sent to him is not completed. */
/**
 * Doctor only: a red banner on EVERY page while an emergency sent to him is not completed.
 * Clinical feedback (Dec 2026): with more than one, each emergency gets its own line, one under the other,
 * with what happened and where – the doctor sees all of them at once, not only the newest.
 */
function ActiveEmergencyBanner() {
  const active = useLiveList(getActiveEmergencies);
  if (active.length === 0) return null;
  return (
    <section className="emergency-banner-global" role="alert" aria-label="Active emergencies">
      <div className="emergency-banner-head">
        <AlertIcon size={20} />
        <strong>{active.length} active emergenc{active.length === 1 ? 'y' : 'ies'}</strong>
        <Link to="/emergency" className="emergency-banner-open">Open <ArrowRightIcon size={16} /></Link>
      </div>
      <ul className="emergency-banner-list">
        {active.map((a) => (
          <li key={a.id}>
            <Link to="/emergency" className="emergency-banner-item">
              <span className="emergency-banner-what">
                <strong>{a.type}</strong>
                {a.description && <span> – {a.description}</span>}
              </span>
              <span className="emergency-banner-where">📍 {a.location}</span>
              <span className="emergency-banner-meta">
                {a.time && <span>{a.time}</span>}
                <span className="emergency-banner-status">{a.status === 'Sent' ? 'New' : a.status}</span>
                {a.reportedByPatient && <span>reported by {a.reporterRole === 'guest' ? 'guest' : 'patient'}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ALARM_REPEAT_MS = 20000; // a new (not yet acknowledged) emergency rings again every 20 s

/**
 * Doctor only: the alarm sound (+ vibration, + notification when the page is in the background)
 * as soon as a new emergency arrives, and again every 20 s until he acknowledges it ("New" = Sent).
 */
function useEmergencyAlarm(enabled) {
  const active = useLiveList(getActiveEmergencies);
  const known = useRef(new Set());
  const waiting = enabled ? active.filter((a) => a.status === 'Sent') : [];
  const ringing = waiting.length > 0;
  const fresh = waiting.filter((a) => !known.current.has(String(a.id)));

  // any first tap on the page allows sound (browsers block it before that)
  useEffect(() => {
    if (!enabled) return undefined;
    const unlock = () => { unlockAlarm(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [enabled]);

  useEffect(() => {
    if (!fresh.length) return;
    fresh.forEach((a) => known.current.add(String(a.id)));
    soundEmergencyAlarm(fresh[0]);
  }, [fresh]);

  useEffect(() => {
    if (!ringing) return undefined;
    const timer = setInterval(() => soundEmergencyAlarm(null), ALARM_REPEAT_MS);
    return () => clearInterval(timer);
  }, [ringing]);
}

/** Doctor's top bar: turn the alarm sound on (one tap needed per login – browser rule) or off. */
function AlarmButton() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const again = () => redraw((n) => n + 1);
    window.addEventListener('alarm-settings-changed', again);
    return () => window.removeEventListener('alarm-settings-changed', again);
  }, []);
  const muted = isAlarmMuted();
  const ready = isAlarmReady();
  const on = !muted && ready;
  const click = async () => {
    if (muted) setAlarmMuted(false);
    else if (ready) { setAlarmMuted(true); return; }
    if (await unlockAlarm()) soundEmergencyAlarm(null); // a short test so he knows it works
  };
  return (
    <button type="button" className={`btn btn-sm alarm-btn ${on ? 'btn-outline' : 'btn-sun'}`} onClick={click}
            aria-pressed={on} title={on ? 'Emergency alarm sound is on – tap to turn it off'
              : 'Tap to turn on the emergency alarm sound'}>
      {on ? <BellIcon size={16} /> : <BellOffIcon size={16} />}
      <span className="hide-sm">{on ? 'Alarm on' : 'Turn on alarm'}</span>
    </button>
  );
}

/**
 * Backend on: load everything this user may see from the database now and every 10 seconds.
 * Returns the last error ("Cannot reach the server…") until loading works again.
 */
function useDatabaseSync(role) {
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isBackendEnabled() || !role) return undefined;
    const failed = (e) => setError(e.detail || 'The data could not be loaded.');
    const loaded = () => setError('');
    window.addEventListener(SYNC_ERROR, failed);
    window.addEventListener(DATA_CHANGED, loaded);
    syncAll(role);
    const timer = setInterval(() => syncAll(role), SYNC_EVERY_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener(SYNC_ERROR, failed);
      window.removeEventListener(DATA_CHANGED, loaded);
    };
  }, [role]);
  return error;
}

function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  useEmergencyAlarm(isDoctor());
  const [theme, toggleTheme] = useTheme(hasRole('doctor', 'nurse'));
  const user = getCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const syncError = useDatabaseSync(user?.role);

  // Items without "roles" are for everyone; others only for those roles
  const visibleItems = navItems.filter((item) => !item.roles || hasRole(...item.roles));
  const current = navItems.find((item) => location.pathname.startsWith(item.to));

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="layout">
      {/* ---------- Sidebar ---------- */}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-logo"><img src={guestCareMark} alt="" /></span>
          <div>
            <strong>GuestCare</strong>
            <small>Clinical Information System</small>
          </div>
          <button className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-heading">Menu</span>
          {visibleItems.map(({ to, label, labels, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''} ${to === '/emergency' ? 'nav-emergency' : ''}`
              }
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={19} />
              <span>{labels?.[user?.role] || label}</span>
              {to === '/emergency' && <EmergencyCount role={user?.role} />}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-user">
          <div className="avatar">{initials(user?.name)}</div>
          <div className="user-info">
            <strong>{user?.name}</strong>
            <small>{ROLE_LABELS[user?.role] || ''}</small>
          </div>
          <Link className="icon-btn" to="/change-password" title="Change password" aria-label="Change password">
            <KeyIcon size={18} />
          </Link>
          <button className="icon-btn" onClick={handleLogout} title="Log out" aria-label="Log out">
            <LogoutIcon size={18} />
          </button>
        </div>
      </aside>

      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      {/* ---------- Main area ---------- */}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <MenuIcon />
          </button>
          <h1 className="topbar-title">{location.pathname === '/change-password' ? 'Change password'
            : current?.labels?.[user?.role] || current?.label || 'Resort Clinic'}</h1>
          <div className="topbar-actions">
            <span className="topbar-date">
              {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
            {isDoctor() && <AlarmButton />}
            {hasRole('doctor', 'nurse') && <ResetRequestsBadge />}
            {hasRole('doctor', 'nurse') && (
              <button type="button" className="btn btn-outline btn-sm theme-toggle" onClick={toggleTheme}
                      aria-pressed={theme === 'dark'} title="Night shift: dark colours for the night">
                {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
                <span className="hide-sm">{theme === 'dark' ? 'Day' : 'Night shift'}</span>
              </button>
            )}
            <button className="btn btn-danger btn-sm" onClick={() => navigate('/emergency')}>
              <AlertIcon size={16} />
              <span className="hide-sm">Emergency</span>
            </button>
          </div>
        </header>

        {isDoctor() && location.pathname !== '/emergency' && <ActiveEmergencyBanner />}

        {syncError && (
          <p className="sync-error-banner" role="alert">
            <AlertIcon size={16} /> Not connected to the database: {syncError} The page shows the last loaded data.
          </p>
        )}

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default Layout;
