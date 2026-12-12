// =============================================================
//  Calendar days in LOCAL time. Never use toISOString() for a day: it is UTC, so in Egypt (UTC+2)
//  between 00:00 and 02:00 it still gives yesterday (a patient could then book a day that is over).
// =============================================================

/** The local calendar day of a date as "YYYY-MM-DD". */
export function localISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Today + n days (local), as "YYYY-MM-DD". */
export function localISOInDays(n, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return localISO(d);
}

/** "18:57" -> "6:57 PM", "09:00" -> "9:00 AM" (12-hour clock, as people read it). Empty stays empty. */
export function formatTime12(time) {
  if (!time) return '';
  const [h, m = 0] = String(time).split(':').map(Number);
  if (Number.isNaN(h)) return String(time);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** An hour of the day as a short label: 0 -> "12 AM", 9 -> "9 AM", 12 -> "12 PM", 24 -> "12 AM". */
export function hourLabel12(hour) {
  const h = hour % 24;
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}
