import React, { useEffect, useRef, useState } from 'react';
import { hoursText } from '../../utils/clinicSettings';
import { isBackendEnabled } from '../../utils/api';
import {
  bookableSlots, getFreeSlots, loadFreeSlots, rebookMissed, requestAppointment, sendAppointmentRequest, sendRebook,
} from '../../utils/followUpStore';
import { todayISO } from '../../data/mockData';
import './FollowUps.css';

const DAYS_AHEAD = 7;

/** "2026-12-04" + n days, in local time. */
function addDaysISO(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const dateOf = (iso) => new Date(`${iso}T12:00:00`);

const ENGLISH = {
  day: 'Day',
  freeTimesOn: (weekday) => `Free times on ${weekday}`,
  crossedOut: 'Crossed-out times are taken.',
  noFree: 'No free times on this day – please choose another day.',
  reason: 'Reason',
  reasonPlaceholder: 'e.g. Sunburn on the shoulders since yesterday',
  chooseTime: 'Please tap one of the free times.',
  reasonMissing: 'Please write the reason for the visit.',
  send: 'Send request',
  nurseConfirms: 'The nurse confirms it – you’ll see it change to Upcoming.',
  again: (reason) => `Booking again: ${reason}`,
  taken: 'taken',
  loading: 'Loading the free times…',
  offline: 'The free times could not be loaded. Please try again in a moment.',
  sending: 'Sending…',
};

const REFRESH_MS = 30000; // another patient may book meanwhile

/**
 * Patient booking (owner: Ahmed). Used inside the Patient portal (Hagar's page).
 * Phone-style screen from the design: tap a day, tap a free time, write the reason, send.
 * Taken times are crossed out and cannot be chosen; past times are not shown. With the backend on, the free times
 * come from the database (every patient's bookings, the same ones the doctor's schedule shows) and a request counts
 * as sent only when the database saved it. The request starts as
 * "Requested" and the nurse confirms or declines it on the Follow-Ups page.
 *
 * Props: patientId (required), onBooked(followUp),
 *        rebook   a MISSED follow-up to book again (same reason, no reason field),
 *        text / locale   the patient's language (portal); English by default.
 */
export default function BookAppointmentForm({ patientId, onBooked, rebook = null, text, locale = 'en-GB' }) {
  const t = { ...ENGLISH, ...text };
  const weekdayShort = (iso) => dateOf(iso).toLocaleDateString(locale, { weekday: 'short' });
  const weekdayLong = (iso) => dateOf(iso).toLocaleDateString(locale, { weekday: 'long' });
  const longDate = (iso) => dateOf(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDaysISO(todayISO(), i));
  const backend = isBackendEnabled();
  // Backend on: free times per day from the database ({ "2026-12-12": ["09:00", ...] }); null = could not load.
  const [serverFree, setServerFree] = useState(null);
  const [reload, setReload] = useState(0);
  const dayChosen = useRef(false); // the patient tapped a day: do not jump to another one on refresh
  // Late in the evening today has no free time left: start on the first day that has one.
  const [date, setDate] = useState(() => (backend ? days[0] : days.find((d) => getFreeSlots(d).length > 0) || days[0]));
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState({ text: '', kind: '' });
  const [sending, setSending] = useState(false);
  const firstDay = days[0];

  useEffect(() => {
    if (!backend) return undefined;
    let alive = true;
    const load = () => {
      const list = Array.from({ length: DAYS_AHEAD }, (_, i) => addDaysISO(firstDay, i));
      Promise.all(list.map(loadFreeSlots)).then((results) => {
        if (!alive) return;
        const failed = results.some((r) => r == null);
        const byDay = failed ? null : Object.fromEntries(list.map((d, i) => [d, results[i]]));
        setServerFree(byDay || 'offline');
        if (byDay && !dayChosen.current) setDate((current) => (byDay[current]?.length ? current : list.find((d) => byDay[d].length) || current));
      });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [backend, firstDay, reload]);

  const loading = backend && serverFree === null;
  const offline = backend && serverFree === 'offline';
  const freeSlots = backend ? (serverFree && serverFree !== 'offline' ? serverFree[date] || [] : []) : getFreeSlots(date);
  // Times already over today are not shown at all; times another patient took are shown crossed out.
  const shownSlots = loading || offline ? [] : bookableSlots(date);
  // a time chosen before the last refresh may have been taken meanwhile
  const chosenStillFree = !time || !backend || freeSlots.includes(time);
  useEffect(() => {
    if (!chosenStillFree) setTime('');
  }, [chosenStillFree]);

  function chooseDay(day) {
    dayChosen.current = true;
    setDate(day);
    setTime('');
    setMessage({ text: '', kind: '' });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!time) {
      setMessage({ text: t.chooseTime, kind: 'error' });
      return;
    }
    if (!rebook && !reason.trim()) {
      setMessage({ text: t.reasonMissing, kind: 'error' });
      return;
    }
    if (!backend) {
      finish(rebook ? rebookMissed(rebook.id, { date, time }) : requestAppointment({ patientId, date, time, reason }));
      return;
    }
    // backend on: wait for the database – it says whether the time is still free
    setSending(true);
    (rebook ? sendRebook(rebook.id, { date, time }) : sendAppointmentRequest({ patientId, date, time, reason }))
      .then((result) => {
        setSending(false);
        finish(result);
        setReload((n) => n + 1); // load the free times again (the new booking, or the time someone else took)
      });
  }

  function finish(result) {
    if (!result.ok) {
      setMessage({ text: result.message, kind: 'error' });
      return;
    }
    setTime('');
    setReason('');
    setMessage({ text: `Request sent for ${longDate(result.followUp.date)} at ${result.followUp.time}. The nurse will confirm it.`, kind: 'success' });
    if (onBooked) onBooked(result.followUp);
  }

  return (
    <form className="book" onSubmit={handleSubmit} noValidate>
      {rebook && <p className="book-again">{t.again(rebook.reason)}</p>}
      <fieldset className="book-group">
        <legend>{t.day} <span className="required" aria-hidden="true">*</span></legend>
        <div className="book-days">
          {days.map((day) => (
            <button key={day} type="button" className={`book-day${day === date ? ' is-chosen' : ''}`}
                    aria-pressed={day === date} aria-label={longDate(day)} onClick={() => chooseDay(day)}>
              <small>{weekdayShort(day)}</small>
              <strong>{dateOf(day).getDate()}</strong>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="book-group">
        <legend>{t.freeTimesOn(weekdayLong(date))} <span className="required" aria-hidden="true">*</span></legend>
        <p className="book-hours">{t.clinicHours || 'Clinic hours'}: <span dir="ltr">{hoursText()}</span></p>
        <div className="book-times">
          {shownSlots.map((slot) => {
            const free = freeSlots.includes(slot);
            return (
              <button key={slot} type="button" disabled={!free}
                      className={`book-time${slot === time ? ' is-chosen' : ''}${free ? '' : ' is-taken'}`}
                      aria-pressed={slot === time} aria-label={free ? slot : `${slot} (${t.taken})`}
                      onClick={() => { setTime(slot); setMessage({ text: '', kind: '' }); }}>
                {slot}
              </button>
            );
          })}
        </div>
        <p className="book-hint" role={offline ? 'alert' : undefined}>
          {loading ? t.loading : offline ? t.offline
            : !freeSlots.length ? t.noFree : shownSlots.length > freeSlots.length ? t.crossedOut : ''}
        </p>
      </fieldset>

      {!rebook && (
        <label className="book-group" htmlFor="book-reason">
          <span className="book-label">{t.reason} <span className="required" aria-hidden="true">*</span></span>
          <textarea id="book-reason" rows={3} aria-required="true" aria-label={t.reason} value={reason} onChange={(e) => setReason(e.target.value)}
                    placeholder={t.reasonPlaceholder} />
        </label>
      )}

      {message.text && <p className={`fu-message ${message.kind}`} role="status">{message.text}</p>}

      <button type="submit" className="btn btn-primary book-send" disabled={sending}>
        {sending ? t.sending : time ? `${t.send} · ${weekdayShort(date)} ${time}` : t.send}
      </button>
      <p className="book-note">{t.nurseConfirms}</p>
    </form>
  );
}
