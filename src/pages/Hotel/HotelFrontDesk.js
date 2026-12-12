import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCurrentUser, listPasswordResetRequests, login, logout, RESET_REQUESTS_CHANGED } from '../../utils/auth';
import {
  HOTELS, STAFF_HOUSING, hotelOf, hotelRooms, hotelCheckIn, hotelCheckOut, hotelChangeDeparture, hotelNewRoomPassword,
  hotelRegisterEmployee,
} from '../../utils/hotel';
import { HOTEL_LANGUAGES, HOTEL_TEXT } from './hotelText';
import { localISO, localISOInDays } from '../../utils/dates';
import { NATIONALITIES } from '../Patients/formOptions';
import { ChartIcon, KeyIcon, LogoutIcon, PatientsIcon, UserIcon } from '../../components/Icons';
import HotelDashboard from './HotelDashboard';
import PasswordResetRequests from '../../components/PasswordResetRequests/PasswordResetRequests';
import './HotelFrontDesk.css';

const LANGUAGES = [['en', 'English'], ['ar', 'Arabic'], ['de', 'German'], ['it', 'Italian'], ['ru', 'Russian'], ['pl', 'Polish']];

const emptyPerson = () => ({ name: '', dateOfBirth: '', gender: '', nationality: '', phone: '', language: '' });
const LANGUAGE_KEY = 'hotelDeskLanguage';
const emptyStay = (hotel = 'SR') => ({ hotel, room: '', arrivalDate: localISO(), departureDate: localISOInDays(7), password: '' });

/** Number of "Forgot password" requests waiting for this hotel account (checked every 10 s). */
function useWaitingRequests(active) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    const refresh = () => listPasswordResetRequests().then((list) => alive && setCount(list.length));
    refresh();
    window.addEventListener(RESET_REQUESTS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    const timer = setInterval(refresh, 10000);
    return () => {
      alive = false;
      window.removeEventListener(RESET_REQUESTS_CHANGED, refresh);
      window.removeEventListener('storage', refresh);
      clearInterval(timer);
    };
  }, [active]);
  return count;
}

/** Name, date of birth, sex, nationality, phone, language – the same for a guest and an employee. */
function PersonFields({ person, onChange, idPrefix, phoneRequired = false }) {
  const set = (e) => onChange({ ...person, [e.target.name]: e.target.value });
  return (
    <>
      <label className="hd-wide">Full name (as in the passport)
        <input name="name" value={person.name} onChange={set} id={`${idPrefix}-name`} autoComplete="off" required />
      </label>
      <label>Date of birth
        <input type="date" name="dateOfBirth" value={person.dateOfBirth} onChange={set} max={localISO()} required />
      </label>
      <label>Gender
        <select name="gender" value={person.gender} onChange={set} required>
          <option value="">Choose…</option>
          <option value="Female">Female</option>
          <option value="Male">Male</option>
        </select>
      </label>
      <label>Nationality
        <input name="nationality" value={person.nationality} onChange={set} list="hd-nationalities" required />
      </label>
      <label>Phone {phoneRequired ? '' : '(optional)'}
        <input name="phone" value={person.phone} onChange={set} placeholder="+49 1701234567" required={phoneRequired} />
      </label>
      <label>Language
        <select name="language" value={person.language} onChange={set}>
          <option value="">–</option>
          {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
    </>
  );
}

/** Sign-in for the hotel's account (the clinic's login page is for doctors, nurses and guests). */
function HotelLogin({ onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const result = await login(username, password, 'hotel');
    if (result.ok) onDone(result.user);
    else setError(result.message);
  };
  return (
    <div className="hd-page hd-login-page">
      <form className="card hd-login" onSubmit={submit}>
        <h2><KeyIcon size={20} /> Hotel front desk</h2>
        <p>Sign in with the hotel's account. When the reception checks a guest in here, the guest's room login for the
          clinic opens automatically.</p>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {error && <p className="hd-msg error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary">Sign in</button>
        <p className="hd-hint">Demo: <code>sunrise</code>, <code>coralbay</code>, <code>desertrose</code> (one hotel each) or <code>hotel</code> (all) / <code>1234</code> · <Link to="/login">Clinic login</Link></p>
      </form>
    </div>
  );
}

/**
 * Hotel front desk (owner: Hagar) – stands in for the hotel's own reservation system in the demo.
 * Check-in here = the hotel's system calling /api/hotel/check-in: the clinic finds or creates the patient record
 * and opens the room login (room ID + password). Check-out closes it at once; the departure day closes it
 * by itself the night after. Employees get a phone-number account.
 */
function HotelFrontDesk() {
  const [user, setUser] = useState(getCurrentUser);
  const [rooms, setRooms] = useState([]);
  const [guest, setGuest] = useState(emptyPerson);
  const [stay, setStay] = useState(emptyStay);
  const [checkedIn, setCheckedIn] = useState(null);
  const [employee, setEmployee] = useState(emptyPerson);
  const [housingRoom, setHousingRoom] = useState('');
  const [employeeResult, setEmployeeResult] = useState(null);
  const [message, setMessage] = useState(null);
  const [editing, setEditing] = useState(null); // { roomId, date }
  const [filter, setFilter] = useState('occupied');
  const [view, setView] = useState('dashboard'); // 'dashboard' | 'desk'
  const [lang, setLang] = useState(() => localStorage.getItem(LANGUAGE_KEY) || 'en');
  const t = HOTEL_TEXT[lang] || HOTEL_TEXT.en;
  const myHotel = user?.hotelCode || null; // a reception sees only its own hotel; null = central system
  const hotelChoices = Object.entries(HOTELS).filter(([code]) => !myHotel || code === myHotel);

  const isHotel = user?.role === 'hotel';
  const waitingRequests = useWaitingRequests(isHotel);
  const reload = useCallback(() => hotelRooms().then(setRooms), []);
  useEffect(() => {
    if (isHotel) reload();
  }, [isHotel, reload]);

  if (!isHotel) return <HotelLogin onDone={setUser} />;

  const chooseLanguage = (code) => {
    localStorage.setItem(LANGUAGE_KEY, code);
    setLang(code);
  };
  const stayFor = () => emptyStay(myHotel || 'SR');

  const checkIn = async (e) => {
    e.preventDefault();
    setMessage(null);
    const result = await hotelCheckIn({
      roomId: `${stay.hotel}-${stay.room.trim()}`, guest, arrivalDate: stay.arrivalDate,
      departureDate: stay.departureDate, password: stay.password,
    });
    setCheckedIn(result);
    if (result.ok) {
      setGuest(emptyPerson());
      setStay(stayFor());
      reload();
    }
  };

  const checkOut = async (room) => {
    if (!window.confirm(`Check ${room.guestName} out of ${room.roomId}? The room login stops working at once.`)) return;
    const result = await hotelCheckOut(room.roomId);
    setMessage(result.ok ? { kind: 'success', text: `${room.guestName} checked out – room ${room.roomId} is free.` }
      : { kind: 'error', text: result.message });
    reload();
  };

  const saveDeparture = async () => {
    const result = await hotelChangeDeparture(editing.roomId, editing.date);
    setMessage(result.ok ? { kind: 'success', text: `Room ${editing.roomId}: the login now works until ${editing.date}.` }
      : { kind: 'error', text: result.message });
    if (result.ok) setEditing(null);
    reload();
  };

  const registerEmployee = async (e) => {
    e.preventDefault();
    const result = await hotelRegisterEmployee({ person: employee, housing: STAFF_HOUSING, room: housingRoom.trim() });
    setEmployeeResult(result);
    if (result.ok) {
      setEmployee(emptyPerson());
      setHousingRoom('');
    }
  };

  const newPassword = async (room) => {
    if (!window.confirm(`Give ${room.roomId} a new temporary password? The old one stops working.`)) return;
    const result = await hotelNewRoomPassword(room.roomId);
    setMessage(result.ok
      ? { kind: 'success', text: `${result.roomId} (${result.guestName}): new temporary password ${result.temporaryPassword} – the guest chooses an own one at the next sign-in.` }
      : { kind: 'error', text: result.message });
  };

  const startCheckIn = (room) => {
    const [hotel, number] = room.roomId.split('-');
    setStay({ ...stayFor(), hotel, room: number });
    document.getElementById('guest-name')?.focus();
  };

  const occupied = rooms.filter((r) => r.occupied);
  const shown = rooms.filter((r) => filter === 'all' || (filter === 'occupied') === Boolean(r.occupied));

  return (
    <div className="hd-page" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <datalist id="hd-nationalities">{NATIONALITIES.map((n) => <option key={n} value={n} />)}</datalist>
      <header className="hd-bar">
        <div>
          <h1><KeyIcon size={20} /> {t.title}{myHotel ? ` – ${HOTELS[myHotel]}` : ''}</h1>
          <p>{myHotel ? '' : `${t.allHotels}. `}{t.intro}</p>
        </div>
        <label className="hd-lang">{t.language}
          <select value={lang} onChange={(e) => chooseLanguage(e.target.value)} aria-label="Interface language">
            {HOTEL_LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => { logout(); setUser(null); }}>
          <LogoutIcon size={16} /> {t.signOut}
        </button>
      </header>

      <nav className="hd-tabs" aria-label="Hotel pages">
        {[['dashboard', t.tabDashboard, ChartIcon], ['desk', t.tabDesk, KeyIcon]].map(([key, label, Icon]) => (
          <button key={key} type="button" className={`hd-tab${view === key ? ' is-on' : ''}`}
                  aria-current={view === key ? 'page' : undefined} onClick={() => setView(key)}>
            <Icon size={17} /> {label}
            {key === 'desk' && waitingRequests > 0 && (
              <span className="hd-tab-count" title={t.passwordRequests}>{waitingRequests}</span>
            )}
          </button>
        ))}
      </nav>

      {view === 'dashboard' ? <HotelDashboard t={t} /> : (
      <>
      {/* "Forgot password" of guests and employees: the hotel resets them, not the clinic (user decision, Dec 2026) */}
      <PasswordResetRequests />
      <div className="hd-columns">
        <section className="card hd-card" aria-label="Check in a guest">
          <h2><UserIcon size={18} /> {t.checkInTitle}</h2>
          <form className="hd-form" onSubmit={checkIn}>
            <PersonFields person={guest} onChange={setGuest} idPrefix="guest" phoneRequired />
            <label>{t.hotel}
              <select value={stay.hotel} onChange={(e) => setStay({ ...stay, hotel: e.target.value })} aria-label="Hotel"
                      disabled={Boolean(myHotel)}>
                {hotelChoices.map(([code, name]) => <option key={code} value={code}>{code} – {name}</option>)}
              </select>
            </label>
            <label>{t.roomNumber}
              <input value={stay.room} onChange={(e) => setStay({ ...stay, room: e.target.value })} placeholder="214"
                     inputMode="numeric" required aria-label="Room number" />
            </label>
            <label>{t.arrival}
              <input type="date" value={stay.arrivalDate} max={localISO()} required aria-label="Arrival"
                     onChange={(e) => setStay({ ...stay, arrivalDate: e.target.value })} />
            </label>
            <label>{t.departure}
              <input type="date" value={stay.departureDate} min={localISO()} required aria-label="Departure"
                     onChange={(e) => setStay({ ...stay, departureDate: e.target.value })} />
            </label>
            <label className="hd-wide">{t.roomPassword}
              <input type="password" value={stay.password} autoComplete="new-password" aria-label="Room password"
                     onChange={(e) => setStay({ ...stay, password: e.target.value })} />
            </label>
            <button type="submit" className="btn btn-primary hd-wide" aria-label="Check in">{t.checkIn}</button>
          </form>
          {checkedIn && (checkedIn.ok ? (
            <div className="hd-msg success" role="status">
              <strong>{checkedIn.guestName} is checked in to {checkedIn.roomId}</strong> ({checkedIn.hotel}) until {checkedIn.checkOutDate}.
              <br />Clinic app login: room <code>{checkedIn.roomId}</code>
              {checkedIn.temporaryPassword ? <> · temporary password <code>{checkedIn.temporaryPassword}</code></> : ' · the password the guest chose'}.
              <br />{checkedIn.newPatientRecord
                ? 'New to the clinic – a patient record was made.'
                : 'The clinic already knew this guest – the existing record was linked (planned follow-ups show in the room login).'}
            </div>
          ) : <p className="hd-msg error" role="alert">{checkedIn.message}</p>)}
        </section>

        <section className="card hd-card" aria-label="Rooms">
          <h2><KeyIcon size={18} /> {t.roomsTitle} <span className="nav-count" title={t.occupied}>{occupied.length}</span></h2>
          <div className="sched-toggle hd-filter" role="group" aria-label="Show rooms">
            {[['occupied', t.occupied], ['vacant', t.vacant], ['all', t.all]].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} className={filter === key ? 'is-on' : ''}
                      onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
          {message && <p className={`hd-msg ${message.kind}`} role="status">{message.text}</p>}
          {shown.length === 0 ? <p className="hd-empty">{t.noRooms}</p> : (
            <div className="hd-table-wrap">
              <table className="hd-table">
                <thead><tr><th>{t.room}</th><th>{t.status}</th><th>{t.guest}</th><th>{t.checkInCol}</th><th>{t.departure}</th><th aria-label="Actions" /></tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.roomId}>
                      <td><code>{r.roomId}</code><small>{hotelOf(r.roomId)}</small></td>
                      <td><span className={`badge ${r.occupied ? 'badge-info' : 'badge-muted'}`}>{r.occupied ? t.occupied : t.vacant}</span></td>
                      <td>{r.occupied ? r.guestName : '—'}</td>
                      <td>{r.occupied ? r.checkInDate || '—' : '—'}</td>
                      <td>
                        {!r.occupied ? '—' : editing?.roomId === r.roomId ? (
                          <span className="hd-edit">
                            <input type="date" value={editing.date} min={localISO()} aria-label={`New departure for ${r.roomId}`}
                                   onChange={(e) => setEditing({ ...editing, date: e.target.value })} />
                            <button type="button" className="btn btn-primary btn-sm" onClick={saveDeparture}>Save</button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                          </span>
                        ) : (
                          <button type="button" className="hd-link" title="Extend or shorten the stay"
                                  aria-label={`Change the departure of ${r.roomId}`}
                                  onClick={() => setEditing({ roomId: r.roomId, date: r.checkOutDate })}>{r.checkOutDate}</button>
                        )}
                      </td>
                      <td>
                        <div className="hd-actions">
                        {r.occupied ? (
                          <>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => newPassword(r)}
                                    aria-label={`New password for ${r.roomId}`}>{t.newPassword}</button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => checkOut(r)}
                                    aria-label={`Check out ${r.roomId}`}>{t.checkOut}</button>
                          </>
                        ) : (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => startCheckIn(r)}
                                  aria-label={`Check in to ${r.roomId}`}>{t.checkIn}</button>
                        )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="hd-free">{t.otherRooms}</p>
        </section>
      </div>

      <section className="card hd-card" aria-label="Register an employee">
        <h2><PatientsIcon size={18} /> {t.employeeTitle}</h2>
        <p className="hd-hint">{t.employeeHint}</p>
        <form className="hd-form hd-form-3" onSubmit={registerEmployee}>
          <PersonFields person={employee} onChange={setEmployee} idPrefix="employee" phoneRequired />
          <label>Staff housing room
            <input value={housingRoom} onChange={(e) => setHousingRoom(e.target.value)} placeholder="305" aria-label="Staff housing room" />
          </label>
          <button type="submit" className="btn btn-primary">{t.registerEmployee}</button>
        </form>
        {employeeResult && (employeeResult.ok ? (
          <p className="hd-msg success" role="status">
            {employeeResult.name}: username <code>{employeeResult.username}</code> · temporary password{' '}
            <code>{employeeResult.temporaryPassword}</code> – they can change it after signing in.
          </p>
        ) : <p className="hd-msg error" role="alert">{employeeResult.message}</p>)}
      </section>
      </>
      )}
    </div>
  );
}

export default HotelFrontDesk;
