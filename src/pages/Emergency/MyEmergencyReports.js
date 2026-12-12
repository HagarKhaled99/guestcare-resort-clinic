import React from "react";
import { DECLINED, getReportsOfPatient } from "../../utils/emergencyStorage";
import "./Emergency.css";
import useClinicData from "../../utils/useClinicData";
import EmergencyTracker, { TRACKER_TEXT } from "./EmergencyTracker";

const STATUS_TEXT = {
  Sent: "Your report reached the doctor. He decides now what happens.",
  Acknowledged: "The doctor has seen your report.",
  "On the Way": "The doctor is on the way to you.",
  Completed: "Completed.",
};

/**
 * A patient's own emergency reports (owner: Salma) – used on the Emergency page and in the patient portal.
 * Shows the status and, when the doctor answered "not an emergency", his advice on what to do.
 */
function MyEmergencyReports({ patientId, text, typeLabels = {} }) {
  useClinicData(); // backend on: draw again when new data arrives from the database
  const reports = getReportsOfPatient(patientId);
  if (reports.length === 0) return null;

  return (
    <section className="emergency-mine" aria-label="My emergency reports">
      <h3>{text?.title || "My reports"}</h3>
      {reports.map((r) => (
        <article key={r.id} className={`card emergency-mine-item ${r.status === DECLINED ? "is-declined" : ""}`}>
          {r.status === DECLINED ? (
            <>
              <div className="emergency-alert-item-heading">
                <strong>{typeLabels[r.type] || r.type}</strong>
                <span className="badge badge-warning">{text?.answered || "Answered by the doctor"}</span>
              </div>
              <p className="emergency-alert-detail">{r.location} · {r.date} {r.time}</p>
              <div className="emergency-advice" role="note">
                <strong>{text ? text.whatToDo(r.reviewedBy || text.theDoctor) : `What to do – from ${r.reviewedBy || "the doctor"}:`}</strong>
                <p>{r.nurseAdvice}</p>
              </div>
            </>
          ) : (
            <>
              <EmergencyTracker report={r} typeLabel={typeLabels[r.type]}
                                text={text?.names ? { names: text.names, steps: text.steps } : TRACKER_TEXT} />
              <p className="em-tracker-note">{text?.status?.[r.status] || STATUS_TEXT[r.status]}</p>
            </>
          )}
        </article>
      ))}
    </section>
  );
}

export default MyEmergencyReports;
