import React from "react";

const STEPS = ["Sent", "Acknowledged", "On the Way", "Completed"];

/** English names; the patient portal passes its own language (portalText.js → reports.names / reports.steps). */
export const TRACKER_TEXT = {
  names: { Sent: "Sent to the doctor", Acknowledged: "Acknowledged", "On the Way": "On the way", Completed: "Completed" },
  steps: { Sent: "Sent", Acknowledged: "Acknowledge", "On the Way": "On the way", Completed: "Completed" },
};

const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const CheckMark = () => <Svg><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
const Siren = () => <Svg><path d="M7 18v-6a5 5 0 0 1 10 0v6" /><path d="M5 18h14v3H5z" /><path d="M12 2v2M4.2 5.2l1.4 1.4M19.8 5.2l-1.4 1.4" /></Svg>;
const Arrow = () => <Svg><path d="M3 11l18-8-8 18-2-8z" /></Svg>;
const Clock = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
const ICONS = { Sent: Clock, Acknowledged: Siren, "On the Way": Arrow, Completed: CheckMark };

const timeOf = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toTimeString().slice(0, 5);
};

/** When each step happened. "Sent" is the moment of the report – it goes straight to the doctor. */
export function stepTimes(report) {
  const times = {};
  (report.history || []).forEach((h) => {
    if (STEPS.includes(h.status) && !times[h.status]) times[h.status] = h.at;
  });
  if (!times.Sent && report.date && report.time) times.Sent = `${report.date}T${report.time}`;
  return times;
}

/**
 * Live tracker of one emergency report: Sent → Acknowledge → On the way → Completed.
 * Done steps are blue with their time, the step the patient is waiting for is red and pulsing.
 */
export default function EmergencyTracker({ report, typeLabel, text = TRACKER_TEXT }) {
  const reached = STEPS.indexOf(report.status); // last step that is done
  const current = reached + 1;                  // the step that comes next
  const times = stepTimes(report);
  const finished = report.status === "Completed";

  return (
    <div className="em-tracker" aria-label={`Emergency status: ${text.names[report.status] || report.status}`}>
      <div className="em-tracker-head">
        <span className={`em-tracker-badge ${finished ? "is-done" : ""}`}>
          {!finished && <span className="em-tracker-dot" aria-hidden="true" />}
          {text.names[report.status] || report.status}
        </span>
        <strong>{typeLabel || report.type}</strong>
        <span className="em-tracker-place">· {report.location}</span>
      </div>

      <ol className="em-steps">
        {STEPS.map((step, i) => {
          const state = i <= reached ? "done" : i === current ? "current" : "todo";
          const Icon = state === "done" ? CheckMark : ICONS[step];
          const label = text.steps[step];
          return (
            <li key={step} className={`em-step is-${state} ${i <= reached ? "line-done" : ""}`}
                aria-current={state === "current" ? "step" : undefined}>
              <span className="em-step-dot"><Icon /></span>
              <span className="em-step-label">{label}</span>
              {state === "done" && <span className="em-step-time">{timeOf(times[step])}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

