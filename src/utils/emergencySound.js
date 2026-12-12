// =============================================================
//  emergencySound – the doctor's emergency alarm (clinical feedback, Dec 2026).
//  A two-tone siren made with the Web Audio API (no sound file needed), a vibration on phones
//  and a system notification when the clinic page is in the background.
//
//  Browser rules (phones included): a page may only play sound after the user touched it once,
//  and it can only alarm while the page is open (in a tab or as the installed app). So the doctor
//  taps "Turn on alarm" once per login; the choice "sound off" is remembered on this device.
// =============================================================

const MUTED_KEY = 'resortClinicAlarmMuted';
let context = null;

/** The audio engine; created on the first touch, because browsers block sound before that. */
function audio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  if (!context) context = new AudioContext();
  return context;
}

export const isAlarmMuted = () => localStorage.getItem(MUTED_KEY) === 'true';

export function setAlarmMuted(muted) {
  localStorage.setItem(MUTED_KEY, String(muted));
  window.dispatchEvent(new Event('alarm-settings-changed'));
}

/** True when the browser lets this page play sound now (it was touched after loading). */
export function isAlarmReady() {
  return Boolean(context) && context.state === 'running';
}

/**
 * Called from a click/tap: allows sound from now on and asks to show notifications
 * (so the doctor is alerted also when the clinic page is not the one on the screen).
 */
export async function unlockAlarm() {
  const ctx = audio();
  if (ctx && ctx.state !== 'running') {
    try { await ctx.resume(); } catch { /* the browser refused – the banner still shows */ }
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* not supported */ }
  }
  window.dispatchEvent(new Event('alarm-settings-changed'));
  return isAlarmReady();
}

/** Two-tone siren of about 1.6 seconds (high–low, 4 times). */
function siren() {
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return false;
  const start = ctx.currentTime + 0.02;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  for (let i = 0; i < 8; i += 1) osc.frequency.setValueAtTime(i % 2 ? 660 : 960, start + i * 0.2);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.25, start + 0.03);
  gain.gain.setValueAtTime(0.25, start + 1.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + 1.62);
  return true;
}

/**
 * Alarm for the doctor: siren + vibration + (page in the background) a notification.
 * alert = the emergency that started it (for the notification text). Returns true when a sound played.
 */
export function soundEmergencyAlarm(alert) {
  if (isAlarmMuted()) return false;
  const played = siren();
  if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
  if (alert && document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      // eslint-disable-next-line no-new
      new Notification(`Emergency: ${alert.type}`, {
        body: [alert.location, alert.description].filter(Boolean).join(' – '),
        tag: `emergency-${alert.id}`,
        requireInteraction: true,
      });
    } catch {
      // some phones only allow notifications from an installed app
    }
  }
  return played;
}
