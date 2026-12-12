import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCurrentUser, isDoctor, isNurse } from '../../utils/auth';
import { todayISO } from '../../data/mockData';
import { getPatient } from '../../utils/patientStore';
import { getEncounters, getEncountersForPatient, updateEncounter } from '../../utils/encounterStore';
import { getFollowUps, displayStatus, confirmRequest, declineRequest, markMissed } from '../../utils/followUpStore';
import { getMedicationAlerts } from '../../utils/medicationStore';
import { advanceReport, getEmergencyAlerts, isActive, isForDoctor } from '../../utils/emergencyStorage';
import { formatAge } from '../../utils/age';
import { formatTime12, hourLabel12 } from '../../utils/dates';
import { hasAllergy } from '../../utils/allergyCheck';
import { getClinicSettings } from '../../utils/clinicSettings';
import {
  EncounterIcon, CalendarIcon, PillIcon, AlertIcon, PlusIcon, ClockIcon, PinIcon, PatientsIcon,
  ChevronLeftIcon,
} from '../../components/Icons';
import PasswordResetRequests from '../../components/PasswordResetRequests/PasswordResetRequests';
import useClinicData from '../../utils/useClinicData';
import {
  LEGEND, addDaysISO, buildSchedule, clinicDay, clinicPeriods, closedBands, daysOf, firstToOpen, inClinicHours, layoutDay,
  nowPosition, toMinutes, visibleHours,
} from './schedule';
import './Dashboard.css';

const greeting = (now) => {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const statusClass = (status) => `is-${status.toLowerCase().replace(/\s+/g, '-')}`;
const alertTone = { Expired: 'danger', 'Expiring Soon': 'warning', 'Low Stock': 'warning' };
const alertLabel = { Expired: 'Expired', 'Expiring Soon': 'Expiring soon', 'Low Stock': 'Low stock' };
// The doctor's next step of an emergency (same order as the Emergency page)
const NEXT_STEP = { Sent: 'Acknowledge', Acknowledged: 'On the way', 'On the Way': 'Completed' };

const dayLabel = (iso, options) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', options);
function rangeLabel(days) {
  if (days.length === 1) return dayLabel(days[0], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const first = dayLabel(days[0], { day: 'numeric', month: 'short' });
  return `${first} – ${dayLabel(days[days.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

const VITAL_TEXT = [
  ['systolic', (v) => `BP ${v.systolic}/${v.diastolic || '?'}`],
  ['pulse', (v) => `Pulse ${v.pulse}`],
  ['temperature', (v) => `${v.temperature} °C`],
  ['oxygenSaturation', (v) => `SpO₂ ${v.oxygenSaturation}%`],
];
const vitalsText = (vitals = {}) => VITAL_TEXT.filter(([key]) => vitals[key]).map(([, text]) => text(vitals)).join(' · ');

/**
 * One screen with what needs attention now (owner: Hagar).
 * Top: the week (or day) of the clinic – planned follow-ups and the visits that happened, coloured by status.
 * A click on a block opens it on the right with the patient's allergies, vitals and last visit.
 * Every number comes from the shared stores – the same data as the other pages, never a separate copy
 * (TA comment 9). With the backend on, the stores hold the database data (syncAll).
 */
function Dashboard() {
  useClinicData(); // backend on: draw again when new data arrives from the database
  const navigate = useNavigate();
  const user = getCurrentUser();
  const doctor = isDoctor();
  const nurse = isNurse();
  const today = todayISO();

  const [, setVersion] = useState(0); // bump after an action to read the stores again
  const refresh = () => setVersion((v) => v + 1);
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState('week');
  const [anchor, setAnchor] = useState(today);
  const [selectedKey, setSelectedKey] = useState(null);
  const [message, setMessage] = useState({ text: '', kind: '' });
  const scrollRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000); // moves the "Now" line, turns visits "Late"
    return () => clearInterval(timer);
  }, []);

  // ----- data, all from the shared stores -----
  const followUps = getFollowUps();
  const encounters = getEncounters();
  const days = daysOf(view, anchor);
  const blocks = buildSchedule({ followUps, encounters, from: days[0], to: days[days.length - 1], now });
  const todaysBlocks = buildSchedule({ followUps, encounters, from: today, to: today, now });
  // the same hours for every column: the clinic's working day (clinic settings), longer when an emergency visit
  // or the current time needs it; the hours the clinic is closed are grey
  const periods = clinicPeriods(getClinicSettings());
  const range = visibleHours(blocks, days.includes(today) ? now : null, clinicDay(periods));
  const closed = closedBands(range, periods);
  const selected = blocks.find((b) => b.key === selectedKey) || todaysBlocks.find((b) => b.key === selectedKey)
    || (selectedKey === null ? firstToOpen(todaysBlocks, today) : null);

  const plannedToday = todaysBlocks.filter((b) => b.status !== 'Missed');
  const doneToday = plannedToday.filter((b) => b.status === 'Done').length;
  const todaysFollowUps = followUps.filter((f) => displayStatus(f) === 'Today');
  const overdueFollowUps = followUps.filter((f) => displayStatus(f) === 'Overdue');
  const pendingRequests = followUps.filter((f) => f.status === 'Requested');
  const medAlerts = getMedicationAlerts();
  // Every report goes straight to the doctor; the nurse sees the same reports but does not decide on them
  const alerts = doctor ? getEmergencyAlerts().filter(isForDoctor) : getEmergencyAlerts();
  const activeEmergencies = alerts.filter(isActive);

  const stats = [
    { label: 'Visits today', value: plannedToday.length, hint: `${doneToday} done · ${plannedToday.length - doneToday} to come`, icon: EncounterIcon, tone: 'teal', to: '/encounter' },
    { label: 'Follow-ups today', value: todaysFollowUps.length, hint: `${plural(pendingRequests.length, 'request')} waiting`, icon: CalendarIcon, tone: 'blue', to: '/follow-ups?tab=Today' },
    { label: 'Overdue follow-ups', value: overdueFollowUps.length, hint: overdueFollowUps.length ? 'Date passed, not seen yet' : 'Nobody is overdue', icon: ClockIcon, tone: 'red', to: '/follow-ups?tab=Overdue' },
    { label: 'Medication alerts', value: medAlerts.length, hint: `${medAlerts.filter((m) => m.status === 'Expired').length} expired`, icon: PillIcon, tone: 'amber', to: '/medications' },
  ];

  // Open the grid at the current time (today on screen) or at the first visit, not always at the top
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const hourPx = box.querySelector('.sched-col')?.offsetHeight / (range.end - range.start) || 72;
    const target = days.includes(today) ? now.getHours() * 60 + now.getMinutes()
      : blocks.length ? Math.min(...blocks.map((b) => toMinutes(b.time))) : range.start * 60;
    box.scrollTop = Math.max(0, ((target - range.start * 60) / 60 - 1) * hourPx);
    // only when the shown days change – not every minute, so it never jumps while the doctor scrolls
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, anchor]);

  // ----- actions -----
  const done = (result, text) => {
    setMessage(result.ok ? { text, kind: 'success' } : { text: result.message, kind: 'error' });
    refresh();
  };
  const move = (step) => {
    setSelectedKey(null);
    setAnchor((a) => (step === 0 ? today : addDaysISO(a, step * (view === 'day' ? 1 : 7))));
  };

  async function advance(alert) {
    const result = await advanceReport(alert.id, user);
    done(result, `${alert.type}: ${result.alert?.status || ''}`);
  }

  function selectedActions(b) {
    const record = (
      <button type="button" className="btn btn-outline" onClick={() => navigate(`/patients?patient=${b.patientId}`)}>
        <PatientsIcon size={16} /> Open record
      </button>
    );
    if (b.kind === 'followUp' && b.status === 'Requested') {
      return (
        <>
          <button type="button" className="btn btn-primary" onClick={() => done(confirmRequest(b.id), 'Appointment confirmed.')}>Confirm</button>
          <button type="button" className="btn btn-outline" onClick={() => done(declineRequest(b.id), 'Appointment declined.')}>Decline</button>
          {record}
        </>
      );
    }
    if (b.kind === 'followUp' && (b.status === 'Waiting' || b.status === 'Late')) {
      return (
        <>
          {doctor && (
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/encounter?patient=${b.patientId}&followUp=${b.id}`)}>
              <EncounterIcon size={16} /> Start visit
            </button>
          )}
          {b.status === 'Late' && (
            <button type="button" className="btn btn-outline" onClick={() => done(markMissed(b.id), 'Marked as missed. The patient can book again in the portal.')}>
              Mark missed
            </button>
          )}
          {record}
        </>
      );
    }
    if (b.kind === 'visit' && doctor && (b.status === 'Waiting' || b.status === 'In visit')) {
      const finishing = b.status === 'In visit';
      return (
        <>
          <button type="button" className="btn btn-primary"
                  onClick={() => done({ ok: Boolean(updateEncounter(b.id, { status: finishing ? 'Completed' : 'In progress' })), message: 'Visit not found.' },
                    finishing ? 'Visit finished.' : 'Visit started.')}>
            {finishing ? '✓ Finish visit' : 'Start visit'}
          </button>
          {record}
        </>
      );
    }
    return record;
  }

  function selectedVisit(b) {
    const p = getPatient(b.patientId);
    const history = getEncountersForPatient(b.patientId); // newest first
    const todaysVitals = history.find((e) => e.date === today && vitalsText(e.vitals));
    const last = history.find((e) => !(b.kind === 'visit' && String(e.id) === String(b.id)) && `${e.date} ${e.time}` <= `${b.date} ${b.time}`);
    const leavesIn = p?.departureDate ? Math.round((new Date(`${p.departureDate}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000) : null;
    return (
      <>
        <div className="sv-person">
          <span className="sv-avatar" aria-hidden="true">{(p?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
          <div>
            <strong>{p?.name || 'Unknown patient'}</strong>
            <span>
              {p?.dateOfBirth ? `${formatAge(p.dateOfBirth)} · ` : ''}{p?.room ? `Room ${p.room}` : p?.patientType || ''}
              {p?.placeOfStay ? ` · ${p.placeOfStay}` : ''}
            </span>
          </div>
        </div>
        <div className="sv-chips">
          <span className={`sched-chip ${statusClass(b.status)}`}>{b.status}</span>
          <span className="badge badge-muted">{dayLabel(b.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTime12(b.time)}</span>
          {b.kind === 'followUp' && <span className="badge badge-info">{b.source === 'PATIENT_BOOKING' ? 'Booked by patient' : 'Follow-up'}</span>}
          {leavesIn !== null && leavesIn >= 0 && leavesIn <= 1 && (
            <span className="badge badge-warning">{leavesIn === 0 ? 'Checks out today' : 'Checks out tomorrow'}</span>
          )}
        </div>
        <dl className="sv-facts">
          <dt>Reason</dt>
          <dd>{b.reason || '—'}</dd>
          <dt>Allergies</dt>
          <dd className={hasAllergy(p?.allergies) ? 'sv-allergy' : ''}>{hasAllergy(p?.allergies) ? <><AlertIcon size={14} /> {p.allergies}</> : 'None known'}</dd>
          <dt>Vitals today</dt>
          <dd>{todaysVitals ? vitalsText(todaysVitals.vitals) : 'Not taken yet'}</dd>
          <dt>Last visit</dt>
          <dd>{last ? `${dayLabel(last.date, { day: 'numeric', month: 'short' })} – ${last.diagnosis || last.complaint}` : 'First visit'}</dd>
        </dl>
        <div className="sv-actions">{selectedActions(b)}</div>
      </>
    );
  }

  const nowAt = nowPosition(now, range);
  const hours = Array.from({ length: range.end - range.start + 1 }, (_, i) => hourLabel12(range.start + i));

  return (
    <div className="dashboard">
      <section className="dash-welcome">
        <div>
          <h2>{greeting(now)}, {user?.name?.split(' ').slice(0, 2).join(' ')}</h2>
          <p>
            {plural(plannedToday.length, 'visit')} planned today
            {doctor && activeEmergencies.length > 0 && (
              <> · <Link to="/emergency" className="dash-urgent">{activeEmergencies.length === 1 ? '1 emergency needs' : `${activeEmergencies.length} emergencies need`} you first</Link></>
            )}
          </p>
        </div>
        <div className="dash-actions">
          <button className="btn btn-outline" onClick={() => navigate('/patients')}>
            <PatientsIcon size={17} /> Find patient
          </button>
          {doctor ? (
            <button className="btn btn-primary" onClick={() => navigate('/encounter')}>
              <PlusIcon size={17} /> New visit
            </button>
          ) : (
            <button className="btn btn-primary" onClick={() => navigate('/patient-intake')}>
              <PlusIcon size={17} /> New patient
            </button>
          )}
        </div>
      </section>

      {/* "Forgot password" requests – only shown when one is waiting */}
      <PasswordResetRequests />

      {message.text && (
        <p className={`dash-message ${message.kind === 'error' ? 'is-error' : ''}`} role="status">{message.text}</p>
      )}

      <section className="stat-grid">
        {stats.map(({ label, value, hint, icon: Icon, tone, to }) => (
          <Link to={to} key={label} className={`card stat-card tone-${tone}`}>
            <span className="stat-icon"><Icon size={20} /></span>
            <div>
              <span className="stat-value">{value}</span>
              <span className="stat-label">{label}</span>
              <span className="stat-hint">{hint}</span>
            </div>
          </Link>
        ))}
      </section>

      <section className="dash-schedule-row">
        {/* ---------- Schedule ---------- */}
        <article className="card panel sched" aria-label="Schedule">
          <header className="sched-head">
            <h3><CalendarIcon size={18} /> Schedule</h3>
            <div className="sched-toggle" role="group" aria-label="Show">
              {['day', 'week'].map((v) => (
                <button key={v} type="button" aria-pressed={view === v} className={view === v ? 'is-on' : ''}
                        onClick={() => { setView(v); setSelectedKey(null); }}>
                  {v === 'day' ? 'Day' : 'Week'}
                </button>
              ))}
            </div>
            <div className="sched-nav">
              <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label={view === 'day' ? 'Previous day' : 'Previous week'}>
                <ChevronLeftIcon size={16} />
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => move(0)}>Today</button>
              <button type="button" className="icon-btn sched-next" onClick={() => move(1)} aria-label={view === 'day' ? 'Next day' : 'Next week'}>
                <ChevronLeftIcon size={16} />
              </button>
              <strong className="sched-range">{rangeLabel(days)}</strong>
            </div>
          </header>
          <ul className="sched-legend" aria-label="Legend">
            {LEGEND.map((s) => <li key={s}><span className={`sched-dot ${statusClass(s)}`} aria-hidden="true" />{s}</li>)}
          </ul>

          <div className="sched-scroll" ref={scrollRef}>
            <div className={`sched-grid ${view === 'day' ? 'is-day' : ''}`} style={{ '--days': days.length, '--hours': range.end - range.start }}>
              <div className="sched-corner" />
              {days.map((d) => (
                <div key={d} className={`sched-day-head ${d === today ? 'is-today' : ''}`}>
                  <span>{dayLabel(d, { weekday: 'short' })}</span>
                  <strong>{dayLabel(d, { day: 'numeric' })}</strong>
                </div>
              ))}
              <div className="sched-hours" aria-hidden="true">
                {hours.map((h, i) => <span key={i} style={{ '--i': i }}>{h}</span>)}
              </div>
              {days.map((d) => (
                <div key={d} className={`sched-col ${d === today ? 'is-today' : ''}`} data-date={d}>
                  {closed.map((c) => (
                    <div key={c.from} className="sched-closed" style={{ top: `${c.top}%`, height: `${c.height}%` }}
                         title="Clinic closed – emergencies only">
                      {d === days[0] && c.height > 8 && <span>Clinic closed</span>}
                    </div>
                  ))}
                  {d === today && nowAt !== null && (
                    <div className="sched-now" style={{ top: `${nowAt}%` }}><span>Now · {formatTime12(`${now.getHours()}:${now.getMinutes()}`)}</span></div>
                  )}
                  {layoutDay(blocks.filter((b) => b.date === d), range).map((b) => {
                    const p = getPatient(b.patientId);
                    return (
                      <button key={b.key} type="button"
                              className={`sched-block ${statusClass(b.status)} ${selected?.key === b.key ? 'is-selected' : ''} ${b.kind === 'visit' && !inClinicHours(b.time, periods) ? 'is-after-hours' : ''}`}
                              style={{ top: `${b.top}%`, height: `${b.height}%`, left: `${(b.lane / b.lanes) * 100}%`, width: `${100 / b.lanes}%` }}
                              aria-pressed={selected?.key === b.key}
                              aria-label={`${formatTime12(b.time)} ${p?.name || 'Unknown patient'} – ${b.status}`}
                              title={`${formatTime12(b.time)} ${p?.name || ''} – ${b.reason || ''}${inClinicHours(b.time, periods) ? '' : ' (outside clinic hours – emergency)'}`}
                              onClick={() => setSelectedKey(b.key)}>
                        <span className="sched-block-time">{formatTime12(b.time)}</span>
                        <span className="sched-block-name">{p?.name || 'Unknown patient'}</span>
                        {view === 'day' && <span className="sched-block-reason">{b.reason}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          {blocks.length === 0 && <p className="empty sched-empty">Nothing planned {view === 'day' ? 'on this day' : 'this week'}.</p>}
        </article>

        {/* ---------- Selected visit ---------- */}
        <aside className="card panel sv" aria-label="Selected visit">
          <header className="panel-head"><h3>Selected visit</h3></header>
          {selected ? selectedVisit(selected) : <p className="empty">Click a visit in the schedule to see the patient here.</p>}
        </aside>
      </section>

      <section className="dash-grid">
        {/* Doctor: emergencies sent to him, with the next step right here */}
        <article className="card panel panel-emergency">
          <header className="panel-head">
            <h3><AlertIcon size={18} /> Active emergencies</h3>
            <Link to="/emergency" className="panel-link">All alerts</Link>
          </header>
          {activeEmergencies.length === 0 ? (
            <p className="empty">No active emergencies – all clear.</p>
          ) : (
            <ul className="list">
              {activeEmergencies.map((a) => (
                <li key={a.id} className="list-row align-start">
                  <span className="dot dot-danger" />
                  <div className="row-main">
                    <strong>{a.type}</strong>
                    <span className="meta">
                      <PinIcon size={13} /> {a.location}
                      <ClockIcon size={13} /> {a.date === today ? formatTime12(a.time) : `${a.date} ${formatTime12(a.time)}`}
                    </span>
                    <span className="badge badge-danger row-status">{a.status}</span>
                  </div>
                  {doctor && NEXT_STEP[a.status] && (
                    <button type="button" className={`btn btn-sm ${a.status === 'Sent' ? 'btn-danger' : 'btn-outline'}`} onClick={() => advance(a)}>
                      {NEXT_STEP[a.status]}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {nurse && (
            <Link to="/emergency" className="btn btn-danger panel-btn">
              <AlertIcon size={16} /> Send emergency alert
            </Link>
          )}
        </article>

        {/* Nurse: appointment requests from the patient portal */}
        {nurse && (
          <article className="card panel">
            <header className="panel-head">
              <h3><CalendarIcon size={18} /> Appointment requests</h3>
              <Link to="/follow-ups?tab=Requested" className="panel-link">Confirm / decline</Link>
            </header>
            {pendingRequests.length === 0 ? (
              <p className="empty">No requests waiting.</p>
            ) : (
              <ul className="list">
                {pendingRequests.map((f) => (
                  <li key={f.id} className="list-row">
                    <span className="time-chip">{formatTime12(f.time)}</span>
                    <div className="row-main">
                      <strong>{getPatient(f.patientId)?.name || 'Unknown patient'}</strong>
                      <span>{f.date} · {f.reason}</span>
                    </div>
                    <span className="badge badge-warning">Requested</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}

        {/* Medication alerts – the same inventory as the Medications page */}
        <article className="card panel">
          <header className="panel-head">
            <h3><PillIcon size={18} /> Medication alerts</h3>
            <Link to="/medications" className="panel-link">Inventory</Link>
          </header>
          {medAlerts.length === 0 ? (
            <p className="empty">All medications are in stock and valid.</p>
          ) : (
            <ul className="list">
              {medAlerts.map((m) => (
                <li key={m.id} className="list-row">
                  <span className={`dot dot-${alertTone[m.status]}`} />
                  <div className="row-main">
                    <strong>{m.name}</strong>
                    <span>{m.quantity} units · batch {m.batch} · exp. {m.expiry}</span>
                  </div>
                  <span className={`badge badge-${alertTone[m.status]}`}>{alertLabel[m.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}

export default Dashboard;
