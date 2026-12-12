import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { todayISO, caseClassifications } from "../../data/mockData";
import { getPatients, getPatient } from "../../utils/patientStore";
import { addEncounter, getEncountersOnDate, submitEncounter, updateEncounter } from "../../utils/encounterStore";
import { getAvailableMedications, getUsableStock, dispense, syncMedications } from "../../utils/medicationStore";
import { isBackendEnabled } from "../../utils/api";
import useClinicData from "../../utils/useClinicData";
import { addFollowUp, completeFollowUp, getFollowUp, isSlotTaken, syncFollowUps } from "../../utils/followUpStore";
import SlotSelect from "../../components/SlotSelect";
import { allergyWarning, hasAllergy } from "../../utils/allergyCheck";
import { formatAge } from "../../utils/age";
import { getCurrentUser, isDoctor } from "../../utils/auth";
import {
  examinationOptions,
  diagnosesByClassification,
  investigationOptions,
  dispositionOptions,
  OTHER,
} from "../../data/encounterOptions";
import { EncounterIcon, AlertIcon, ClockIcon, PinIcon, ChevronDownIcon } from "../../components/Icons";
import FollowUpReach from "./FollowUpReach";
import "./Encounter.css";

const SYMPTOMS = [
  "Headache", "Fever", "Dizziness", "Nausea", "Vomiting", "Diarrhea",
  "Abdominal pain", "Cough", "Sore throat", "Skin rash", "Injury", "Dehydration",
];
const PAIN_SYMPTOMS = ["Headache", "Abdominal pain", "Sore throat", "Injury"];
const ONSET_OPTIONS = ["Sudden", "Gradual", "Unknown"];
const DURATION_OPTIONS = ["Today", "1–3 days", "4–7 days", "More than a week", "Custom"];
const EXAM_FINDINGS = [
  "Abdominal tenderness", "Skin redness", "Swelling", "Wheezing",
  "Reduced mobility", "No abnormal findings",
];
const NO_FINDINGS = "No abnormal findings";
const NON_MED_TREATMENTS = [
  "Wound cleaning", "Wound dressing", "Bandaging", "Nebulization", "IV fluids",
  "Cold compress", "Splint application", "Rest", "Stay hydrated",
  "Avoid sun exposure", "Avoid swimming", "Avoid strenuous activity",
  "Dietary instructions", "Monitor symptoms", "Return if symptoms worsen",
];
const EXAM_SYSTEMS = [
  { key: "chest", label: "Chest" },
  { key: "heart", label: "Heart" },
  { key: "abdomen", label: "Abdomen" },
  { key: "neurology", label: "Neurology" },
];

const emptyForm = {
  symptoms: [],
  complaintExtra: "",
  onset: "",
  duration: "",
  durationCustom: "",
  painSeverity: "",
  historyExtra: "",
  classification: caseClassifications[0],
  systolic: "",
  diastolic: "",
  pulse: "",
  temperature: "",
  respiratoryRate: "",
  oxygenSaturation: "",
  weight: "",
  chest: "",
  chestOther: "",
  heart: "",
  heartOther: "",
  abdomen: "",
  abdomenOther: "",
  neurology: "",
  neurologyOther: "",
  local: "",
  findings: [],
  diagnosis: "",
  diagnosisOther: "",
  diagnosisStatus: "Provisional",
  investigation: "",
  investigationOther: "",
  disposition: "",
  dispositionOther: "",
  treatment: "",
  procedures: [],
  instructionsExtra: "",
  needsFollowUp: "no",
  followUpDate: "",
  followUpTime: "",
  followUpReason: "",
};

const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

const VITAL_FIELDS = ["systolic", "diastolic", "pulse", "temperature", "respiratoryRate", "oxygenSaturation", "weight"];
const pickVitals = (f) => Object.fromEntries(VITAL_FIELDS.filter((k) => f[k] !== "").map((k) => [k, f[k]]));
// The follow-up planned in a visit: saved on the visit (demo) or looked up by its id (database)
const plannedOf = (v) => v.plannedFollowUp || (v.plannedFollowUpId ? getFollowUp(v.plannedFollowUpId) : null);
const hasVitals = (v) => v && VITAL_FIELDS.some((k) => v[k]);

const emptyRx = { medicationId: "", quantity: "", dose: "", frequency: "", durationDays: "" };

const buildComplaint = (f) =>
  [f.symptoms.join(", "), f.complaintExtra.trim()].filter(Boolean).join(" — ");

const buildHistory = (f) => {
  const duration = f.duration === "Custom" ? f.durationCustom.trim() : f.duration;
  const showPain = f.symptoms.some((s) => PAIN_SYMPTOMS.includes(s));
  return [
    f.onset && `Onset: ${f.onset}`,
    duration && `Duration: ${duration}`,
    showPain && f.painSeverity !== "" && `Pain: ${f.painSeverity}/10`,
    f.historyExtra.trim(),
  ].filter(Boolean).join(" · ");
};

const buildExamination = (f) => {
  const parts = EXAM_SYSTEMS.map(({ key, label }) => {
    const value = f[key] === OTHER ? f[`${key}Other`].trim() : f[key];
    return value ? `${label}: ${value}` : "";
  }).filter(Boolean);
  if (f.findings.length > 0) parts.push(`Findings: ${f.findings.join(", ")}`);
  if (f.local.trim()) parts.push(`Local: ${f.local.trim()}`);
  return parts.join("; ");
};

/**
 * One part of the visit form. The arrow next to the title opens or closes it, so the doctor
 * finds the part she needs quickly. Closed parts keep what was typed in them.
 */
function Section({ title, open, onToggle, children }) {
  const id = `enc-sec-${title.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
  return (
    <fieldset className={`enc-section${open ? "" : " is-closed"}`}>
      <legend>
        <button type="button" className="enc-section-toggle" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <ChevronDownIcon size={16} />
          {title}
        </button>
      </legend>
      <div className="enc-section-body" id={id} hidden={!open}>
        {children}
      </div>
    </fieldset>
  );
}

function Encounter() {
  const [searchParams] = useSearchParams();
  const [patientId, setPatientId] = useState(searchParams.get("patient") || "");
  // Opened with "Start visit" on the Follow-Ups page: this visit completes that follow-up
  const [fromFollowUpId, setFromFollowUpId] = useState(searchParams.get("followUp") || "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [symptomQuery, setSymptomQuery] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [prescriptions, setPrescriptions] = useState([]);
  const [rx, setRx] = useState(emptyRx);
  const [rxError, setRxError] = useState("");
  const [, setSavedCount] = useState(0); // re-read today's list after a save
  const [message, setMessage] = useState({ text: "", type: "" });
  const [saving, setSaving] = useState(false);
  useClinicData(); // backend on: draw again when patients, stock or visits arrive from the database

  const doctor = isDoctor(); // only the doctor creates encounters (role table)
  const today = todayISO();
  const patients = getPatients();
  const selectedPatient = getPatient(patientId);
  const fromFollowUp = fromFollowUpId ? getFollowUp(fromFollowUpId) : null;
  const availableMeds = getAvailableMedications();

  const matches = patients.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name || "").toLowerCase().includes(q) ||
      String(p.room || "").toLowerCase().includes(q) ||
      (p.nationality || "").toLowerCase().includes(q)
    );
  });

  const todaysVisits = getEncountersOnDate(today);

  const visibleSymptoms = SYMPTOMS.filter((s) =>
    s.toLowerCase().includes(symptomQuery.trim().toLowerCase())
  );
  const showPain = form.symptoms.some((s) => PAIN_SYMPTOMS.includes(s));
  const diagnosisOptions = diagnosesByClassification[form.classification] || [OTHER];

  const choosePatient = (p) => {
    setPatientId(String(p.id));
    setQuery("");
    setOpen(false);
    setMessage({ text: "", type: "" });
  };

  const clearPatient = () => {
    setPatientId("");
    setFromFollowUpId("");
    setQuery("");
    setOpen(true);
  };

  const handleSearchKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (matches.length > 0) choosePatient(matches[0]);
    }
    if (e.key === "Escape") setOpen(false);
  };

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const toggleItem = (field, value) =>
    setForm((f) => ({
      ...f,
      [field]: f[field].includes(value)
        ? f[field].filter((x) => x !== value)
        : [...f[field], value],
    }));

  // "No abnormal findings" excludes the other findings, and vice versa
  const toggleFinding = (value) =>
    setForm((f) => {
      if (f.findings.includes(value)) {
        return { ...f, findings: f.findings.filter((x) => x !== value) };
      }
      if (value === NO_FINDINGS) return { ...f, findings: [NO_FINDINGS] };
      return { ...f, findings: [...f.findings.filter((x) => x !== NO_FINDINGS), value] };
    });

  // Diagnoses depend on the classification, so reset the diagnosis when it changes
  const handleClassification = (e) =>
    setForm({ ...form, classification: e.target.value, diagnosis: "", diagnosisOther: "" });

  // ---------- Prescription box (TA comments 7 and 9) ----------
  const rxMed = availableMeds.find((m) => String(m.id) === String(rx.medicationId));
  const rxWarning = selectedPatient && rxMed ? allergyWarning(selectedPatient.allergies, rxMed.name) : "";

  const addPrescription = () => {
    const qty = Number(rx.quantity);
    if (!rxMed) return setRxError("Choose a medicine from the inventory.");
    if (!Number.isInteger(qty) || qty < 1) return setRxError("Enter the quantity (units).");
    const alreadyPrescribed = prescriptions
      .filter((p) => String(p.medicationId) === String(rxMed.id))
      .reduce((sum, p) => sum + p.quantity, 0);
    if (qty + alreadyPrescribed > rxMed.available) {
      return setRxError(`Only ${rxMed.available} units of ${rxMed.name} in stock.`);
    }
    setPrescriptions([...prescriptions, {
      medicationId: rxMed.id, name: rxMed.name, quantity: qty, dose: rx.dose.trim(),
      frequency: rx.frequency.trim(), durationDays: rx.durationDays ? Number(rx.durationDays) : "",
      warning: rxWarning,
    }]);
    setRx(emptyRx);
    return setRxError("");
  };

  const removePrescription = (index) => setPrescriptions(prescriptions.filter((_, i) => i !== index));

  // Parts of the form the doctor closed (all open at the start)
  const [closed, setClosed] = useState(() => new Set());
  const toggleSection = (title) => setClosed((now) => {
    const next = new Set(now);
    if (next.has(title)) next.delete(title);
    else next.add(title);
    return next;
  });
  const SECTION_TITLES = ["Chief complaint", "History of present illness", "Vital signs (optional)", "Examination", "Classification & diagnosis", "Treatment & instructions", "Follow-up"];

  // A message about a missing field: open every part so the field can be seen
  const fail = (text) => {
    setClosed(new Set());
    setMessage({ text, type: "error" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!doctor) return fail("Only the doctor can save a visit.");
    if (!selectedPatient) return fail("Please select a patient first.");
    const complaint = buildComplaint(form);
    if (!complaint) return fail("Select at least one symptom or describe the complaint.");
    if (!form.classification) return fail("Choose the case classification.");
    const finalDiagnosis = form.diagnosis === OTHER ? form.diagnosisOther.trim() : form.diagnosis;
    if (!finalDiagnosis) return fail("Choose or describe the diagnosis.");

    const followUp = form.needsFollowUp === "yes";
    if (followUp) {
      if (!form.followUpDate || !form.followUpTime || !form.followUpReason.trim()) {
        return fail("Follow-up: enter the date, time and reason.");
      }
      if (isSlotTaken(form.followUpDate, form.followUpTime)) {
        return fail(`The follow-up time ${form.followUpDate} ${form.followUpTime} is already booked. Choose another time.`);
      }
    }
    // Check the whole prescription first, so that nothing is taken from stock if one line fails
    for (const p of prescriptions) {
      const total = prescriptions.filter((x) => x.medicationId === p.medicationId).reduce((s2, x) => s2 + x.quantity, 0);
      if (total > getUsableStock(p.medicationId)) return fail(`Not enough ${p.name} in stock any more.`);
    }

    const user = getCurrentUser();
    const visit = {
      patientId: selectedPatient.id,
      doctor: user?.name,
      complaint,
      history: buildHistory(form),
      vitals: pickVitals(form),
      examination: buildExamination(form),
      classification: form.classification,
      diagnosis: finalDiagnosis,
      diagnosisStatus: form.diagnosisStatus,
      investigation: form.investigation === OTHER ? form.investigationOther.trim() : form.investigation,
      disposition: form.disposition === OTHER ? form.dispositionOther.trim() : form.disposition,
      treatment: form.treatment.trim(),
      instructions: [...form.procedures, form.instructionsExtra.trim()].filter(Boolean).join(", "),
      prescriptions: prescriptions.map(({ warning, ...p }) => p),
      status: "Completed",
    };

    if (isBackendEnabled()) {
      // ONE request: visit + stock + planned follow-up + completed follow-up, all or nothing (database transaction)
      setSaving(true);
      try {
        await submitEncounter(visit, {
          followUp: followUp ? { date: form.followUpDate, time: form.followUpTime, reason: form.followUpReason.trim() } : null,
          fromFollowUpId: fromFollowUp?.id,
        });
        await Promise.all([syncMedications(), syncFollowUps("staff")]);
      } catch (error) {
        setSaving(false);
        return fail(error.message);
      }
      setSaving(false);
    } else {
      // Demo mode (no backend): the same steps, one after the other, in this browser
      const encounter = addEncounter(visit);

      // Prescribing reduces the stock (earliest-expiring batch first) – TA comment 7
      prescriptions.forEach((p) => dispense(p.medicationId, p.quantity, { user: user?.name, encounterId: encounter.id }));

      const links = {};
      if (followUp) {
        // Saved ONCE, in the shared follow-up list (TA comment 5)
        const result = addFollowUp({
          patientId: selectedPatient.id, date: form.followUpDate, time: form.followUpTime,
          reason: form.followUpReason, source: "ENCOUNTER", encounterId: encounter.id,
        });
        if (result.ok) links.plannedFollowUp = { id: result.followUp.id, date: form.followUpDate, time: form.followUpTime, reason: form.followUpReason.trim() };
      }
      if (fromFollowUp) {
        completeFollowUp(fromFollowUp.id, encounter.id);
        links.followUpId = fromFollowUp.id;
      }
      if (Object.keys(links).length) updateEncounter(encounter.id, links);
    }

    setForm(emptyForm);
    setPrescriptions([]);
    setRx(emptyRx);
    setFromFollowUpId("");
    setSymptomQuery("");
    setSavedCount((n) => n + 1);
    return setMessage({
      text: `Visit saved${prescriptions.length ? " – stock updated" : ""}${followUp ? " – follow-up planned" : ""}${fromFollowUp ? " – follow-up completed" : ""}.`,
      type: "success",
    });
  };

  return (
    <div className="enc-page">
      <section className="enc-head">
        <h2>Visits</h2>
        <p>Record complaint, history, examination, diagnosis and treatment.</p>
      </section>

      <section className="enc-layout">
        {/* ---------- Form ---------- */}
        <form className="card enc-panel enc-form" onSubmit={handleSubmit}>
          <header className="enc-panel-head">
            <h3><EncounterIcon size={18} /> New visit</h3>
          </header>

          {/* ---------- Patient bar (stays visible while scrolling) ---------- */}
          <div className="enc-patient-bar">
            <div className="enc-field">
              <span className="enc-label">Patient</span>

              {selectedPatient ? (
                <div className="enc-selected">
                  <span className="enc-avatar">{initials(selectedPatient.name)}</span>
                  <div className="enc-selected-main">
                    <strong>{selectedPatient.name}</strong>
                    <span>
                      {formatAge(selectedPatient.dateOfBirth)} · Room {selectedPatient.room} · {selectedPatient.nationality}
                    </span>
                  </div>
                  <a className="btn btn-outline" href={`/sila?patient=${selectedPatient.id}`} target="_blank" rel="noopener noreferrer"
                     title="Open Sila, the medical interpreter, in a new tab (the visit stays open)">
                    Sila
                  </a>
                  <button type="button" className="btn btn-outline" onClick={clearPatient}>
                    Change
                  </button>
                </div>
              ) : (
                <div className="enc-picker">
                  <input
                    type="text"
                    placeholder="Search by name, room or nationality..."
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    onKeyDown={handleSearchKey}
                    autoComplete="off"
                  />
                  {open && (
                    <ul className="enc-dropdown">
                      {matches.length === 0 ? (
                        <li className="enc-dropdown-empty">No patients found.</li>
                      ) : (
                        matches.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              className="enc-option"
                              onMouseDown={(e) => { e.preventDefault(); choosePatient(p); }}
                            >
                              <span className="enc-avatar sm">{initials(p.name)}</span>
                              <span className="enc-option-main">
                                <strong>{p.name}</strong>
                                <span>Room {p.room} · {p.nationality}</span>
                              </span>
                              {hasAllergy(p.allergies) && <span className="enc-option-dot" title="Has allergies" />}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {fromFollowUp && (
              <p className="enc-followup-link">
                Follow-up visit: {fromFollowUp.reason} ({fromFollowUp.date} {fromFollowUp.time}).
                Saving this visit marks the follow-up as completed.
              </p>
            )}

            {selectedPatient && hasAllergy(selectedPatient.allergies) && (
              <div className="enc-alert">
                <AlertIcon size={18} />
                <div>
                  <strong>Allergies</strong>
                  <span>{selectedPatient.allergies}</span>
                </div>
              </div>
            )}
          </div>

          <div className="enc-sections-bar">
            <button type="button" className="enc-link" onClick={() => setClosed(new Set())}>Open all</button>
            <button type="button" className="enc-link" onClick={() => setClosed(new Set(SECTION_TITLES))}>Close all</button>
          </div>

          {/* ---------- 1. Chief complaint ---------- */}
          <Section title="Chief complaint" open={!closed.has("Chief complaint")} onToggle={() => toggleSection("Chief complaint")}>
            <input
              type="search"
              placeholder="Search symptoms..."
              aria-label="Search symptoms"
              value={symptomQuery}
              onChange={(e) => setSymptomQuery(e.target.value)}
            />
            <div className="enc-chips">
              {visibleSymptoms.length === 0 && (
                <span className="enc-hint">No matching symptom. Use the box below.</span>
              )}
              {visibleSymptoms.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`enc-chip${form.symptoms.includes(s) ? " active" : ""}`}
                  aria-pressed={form.symptoms.includes(s)}
                  onClick={() => toggleItem("symptoms", s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <label>
              Additional complaints (optional)
              <input name="complaintExtra" value={form.complaintExtra} onChange={handleChange} />
            </label>
          </Section>

          {/* ---------- 2. History ---------- */}
          <Section title="History of present illness" open={!closed.has("History of present illness")} onToggle={() => toggleSection("History of present illness")}>
            <div className="enc-grid enc-grid-2">
              <label>
                Onset
                <select name="onset" value={form.onset} onChange={handleChange}>
                  <option value="">Select…</option>
                  {ONSET_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
              <label>
                Duration
                <select name="duration" value={form.duration} onChange={handleChange}>
                  <option value="">Select…</option>
                  {DURATION_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
              {form.duration === "Custom" && (
                <label className="enc-span-all">
                  Custom duration
                  <input name="durationCustom" placeholder="e.g. 10 days"
                         value={form.durationCustom} onChange={handleChange} />
                </label>
              )}
            </div>

            {showPain && (
              <label>
                Pain severity:{" "}
                {form.painSeverity === "" ? "not set" : `${form.painSeverity}/10`}
                <input type="range" name="painSeverity" min="0" max="10" step="1"
                       value={form.painSeverity === "" ? 0 : form.painSeverity}
                       onChange={handleChange} />
                {form.painSeverity !== "" && (
                  <button type="button" className="enc-link"
                          onClick={() => setForm({ ...form, painSeverity: "" })}>
                    Clear
                  </button>
                )}
              </label>
            )}

            <label>
              Additional history (optional)
              <textarea name="historyExtra" value={form.historyExtra} onChange={handleChange} />
            </label>
          </Section>

          {/* ---------- Vital signs ---------- */}
          <Section title="Vital signs (optional)" open={!closed.has("Vital signs (optional)")} onToggle={() => toggleSection("Vital signs (optional)")}>
            <div className="enc-grid">
              <label>
                BP systolic (mmHg)
                <input type="number" name="systolic" min="50" max="260"
                       value={form.systolic} onChange={handleChange} />
              </label>
              <label>
                BP diastolic (mmHg)
                <input type="number" name="diastolic" min="30" max="160"
                       value={form.diastolic} onChange={handleChange} />
              </label>
              <label>
                Pulse (bpm)
                <input type="number" name="pulse" min="20" max="250"
                       value={form.pulse} onChange={handleChange} />
              </label>
              <label>
                Temperature (°C)
                <input type="number" name="temperature" min="30" max="44" step="0.1"
                       value={form.temperature} onChange={handleChange} />
                {form.temperature !== "" && Number(form.temperature) >= 38 && (
                  <small className="enc-warn">Fever</small>
                )}
              </label>
              <label>
                Respiratory rate (/min)
                <input type="number" name="respiratoryRate" min="5" max="60"
                       value={form.respiratoryRate} onChange={handleChange} />
              </label>
              <label>
                SpO₂ (%)
                <input type="number" name="oxygenSaturation" min="50" max="100"
                       value={form.oxygenSaturation} onChange={handleChange} />
                {form.oxygenSaturation !== "" && Number(form.oxygenSaturation) < 94 && (
                  <small className="enc-warn">Low oxygen saturation</small>
                )}
              </label>
              <label>
                Weight (kg)
                <input type="number" name="weight" min="1" max="300" step="0.1"
                       value={form.weight} onChange={handleChange} />
              </label>
            </div>
          </Section>

          {/* ---------- 3. Examination ---------- */}
          <Section title="Examination" open={!closed.has("Examination")} onToggle={() => toggleSection("Examination")}>
            <div className="enc-grid enc-grid-2">
              {EXAM_SYSTEMS.map(({ key, label }) => (
                <div key={key} className="enc-exam-item">
                  <label>
                    {label}
                    <select name={key} value={form[key]} onChange={handleChange}>
                      <option value="">Select…</option>
                      {examinationOptions[key].map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </label>
                  {form[key] === OTHER && (
                    <input
                      name={`${key}Other`}
                      placeholder="Describe"
                      aria-label={`${label} - other`}
                      value={form[`${key}Other`]}
                      onChange={handleChange}
                    />
                  )}
                </div>
              ))}
            </div>

            <span className="enc-label">Findings</span>
            <div className="enc-chips">
              {EXAM_FINDINGS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`enc-chip${form.findings.includes(f) ? " active" : ""}`}
                  aria-pressed={form.findings.includes(f)}
                  onClick={() => toggleFinding(f)}
                >
                  {f}
                </button>
              ))}
            </div>

            <label>
              Local / additional findings (optional)
              <input name="local" placeholder="Local examination findings"
                     value={form.local} onChange={handleChange} />
            </label>
          </Section>

          {/* ---------- 4. Classification & diagnosis ---------- */}
          <Section title="Classification & diagnosis" open={!closed.has("Classification & diagnosis")} onToggle={() => toggleSection("Classification & diagnosis")}>
            {!doctor ? (
              <p className="enc-note" role="note">The diagnosis is made by the doctor.</p>
            ) : (<>

            <label>
              Classification
              <select name="classification" value={form.classification} onChange={handleClassification}>
                {caseClassifications.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <div className="enc-grid enc-grid-2">
              <label>
                Diagnosis
                <select name="diagnosis" value={form.diagnosis} onChange={handleChange} required>
                  <option value="">Select…</option>
                  {diagnosisOptions.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label>
                Diagnosis status
                <select name="diagnosisStatus" value={form.diagnosisStatus} onChange={handleChange}>
                  <option value="Provisional">Provisional</option>
                  <option value="Confirmed">Confirmed</option>
                </select>
              </label>
            </div>
            {form.diagnosis === OTHER && (
              <input
                name="diagnosisOther"
                placeholder="Describe the diagnosis"
                aria-label="Diagnosis - other"
                value={form.diagnosisOther}
                onChange={handleChange}
                required
              />
            )}
            </>)}
          </Section>

          {/* ---------- 5. Treatment ---------- */}
          <Section title="Treatment & instructions" open={!closed.has("Treatment & instructions")} onToggle={() => toggleSection("Treatment & instructions")}>
            {!doctor ? (
              <p className="enc-note" role="note">Treatment, prescriptions and instructions are decided and entered by the doctor (clinical feedback: the nurse does not give medical instructions on her own).</p>
            ) : (<>

            <div className="enc-grid enc-grid-2">
              <label>
                Investigations
                <select name="investigation" value={form.investigation} onChange={handleChange}>
                  <option value="">Select…</option>
                  {investigationOptions.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
                {form.investigation === OTHER && (
                  <input name="investigationOther" placeholder="Write it here" aria-label="Investigations - other"
                         value={form.investigationOther} onChange={handleChange} />
                )}
              </label>
              <label>
                Management
                <select name="disposition" value={form.disposition} onChange={handleChange}>
                  <option value="">Select…</option>
                  {dispositionOptions.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
                {form.disposition === OTHER && (
                  <input name="dispositionOther" placeholder="Write it here" aria-label="Management - other"
                         value={form.dispositionOther} onChange={handleChange} />
                )}
              </label>
            </div>

            {/* ---------- Prescription box: linked to the medication inventory ---------- */}
            <div className="enc-rx">
              <span className="enc-label">Prescription (from the clinic stock)</span>
              <div className="enc-grid enc-rx-grid">
                <label>
                  Medicine
                  <select value={rx.medicationId} onChange={(e) => setRx({ ...rx, medicationId: e.target.value })}>
                    <option value="">Select…</option>
                    {availableMeds.map((m) => (
                      <option key={m.id} value={m.id}>{m.name} ({m.available} left)</option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity (units)
                  <input type="number" min="1" value={rx.quantity} onChange={(e) => setRx({ ...rx, quantity: e.target.value })} />
                </label>
                <label>
                  Dose
                  <input placeholder="e.g. 500 mg" value={rx.dose} onChange={(e) => setRx({ ...rx, dose: e.target.value })} />
                </label>
                <label>
                  Frequency
                  <input placeholder="e.g. 3x daily" value={rx.frequency} onChange={(e) => setRx({ ...rx, frequency: e.target.value })} />
                </label>
                <label>
                  Days
                  <input type="number" min="1" value={rx.durationDays} onChange={(e) => setRx({ ...rx, durationDays: e.target.value })} />
                </label>
                <button type="button" className="btn btn-outline enc-rx-add" onClick={addPrescription}>
                  Add medicine
                </button>
              </div>
              {rxWarning && <p className="enc-warn enc-rx-warning" role="alert">⚠ {rxWarning}</p>}
              {rxError && <p className="enc-message error">{rxError}</p>}

              {prescriptions.length > 0 && (
                <ul className="enc-rx-list">
                  {prescriptions.map((p, i) => (
                    <li key={`${p.medicationId}-${i}`}>
                      <strong>{p.name}</strong> × {p.quantity}
                      {p.dose && <> · {p.dose}</>}{p.frequency && <> · {p.frequency}</>}
                      {p.durationDays && <> · {p.durationDays} days</>}
                      {p.warning && <span className="badge badge-danger">Allergy warning</span>}
                      <button type="button" className="enc-link" onClick={() => removePrescription(i)}>Remove</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label>
              Other treatment notes (optional)
              <textarea name="treatment" value={form.treatment} onChange={handleChange} />
            </label>

            <span className="enc-label">Non-medication treatment & patient instructions</span>
            <div className="enc-chips">
              {NON_MED_TREATMENTS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`enc-chip${form.procedures.includes(t) ? " active" : ""}`}
                  aria-pressed={form.procedures.includes(t)}
                  onClick={() => toggleItem("procedures", t)}
                >
                  {t}
                </button>
              ))}
            </div>

            <label>
              Additional instructions (optional)
              <textarea name="instructionsExtra" value={form.instructionsExtra} onChange={handleChange} />
            </label>
            </>)}
          </Section>

          {/* ---------- 6. Follow-up ---------- */}
          <Section title="Follow-up" open={!closed.has("Follow-up")} onToggle={() => toggleSection("Follow-up")}>
            <span className="enc-label">Does the patient require a follow-up?</span>
            <div className="enc-radios">
              <label className="enc-radio">
                <input type="radio" name="needsFollowUp" value="yes"
                       checked={form.needsFollowUp === "yes"} onChange={handleChange} />
                Yes
              </label>
              <label className="enc-radio">
                <input type="radio" name="needsFollowUp" value="no"
                       checked={form.needsFollowUp === "no"} onChange={handleChange} />
                No
              </label>
            </div>

            {form.needsFollowUp === "yes" && (
              <>
                <div className="enc-grid enc-grid-2">
                  <label>
                    Follow-up date
                    <input type="date" name="followUpDate" value={form.followUpDate}
                           onChange={handleChange} required />
                  </label>
                  <label>
                    Follow-up time
                    <SlotSelect name="followUpTime" date={form.followUpDate} value={form.followUpTime}
                                onChange={(time) => setForm((f) => ({ ...f, followUpTime: time }))} />
                  </label>
                </div>
                <label>
                  Reason for follow-up
                  <input name="followUpReason" value={form.followUpReason} onChange={handleChange} />
                </label>
                <FollowUpReach patient={selectedPatient} date={form.followUpDate} />
              </>
            )}
          </Section>

          {!doctor && (
            <p className="enc-message error">Only the doctor can save a visit. Nurses can prepare the form and hand over.</p>
          )}
          <button type="submit" className="btn btn-primary" disabled={!doctor || saving}>{saving ? "Saving…" : "Save visit"}</button>
          {message.text && <p className={`enc-message ${message.type}`}>{message.text}</p>}
        </form>

        {/* ---------- Today's visits ---------- */}
        <article className="card enc-panel">
          <header className="enc-panel-head">
            <h3><ClockIcon size={18} /> Today's visits</h3>
            <span className="badge badge-muted">{todaysVisits.length}</span>
          </header>

          {todaysVisits.length === 0 ? (
            <p className="enc-empty">No visits today.</p>
          ) : (
            <ul className="enc-list">
              {todaysVisits.map((v) => {
                const p = getPatient(v.patientId);
                return (
                  <li key={v.id} className="enc-row">
                    <div className="enc-row-main">
                      <strong>{p?.name || "Unknown patient"}</strong>
                      <span className="enc-meta">
                        <PinIcon size={13} /> Room {p?.room} · {v.time}
                      </span>
                      <span className="enc-complaint">{v.complaint}</span>
                      {(v.history || hasVitals(v.vitals) || v.prescriptions?.length > 0) && (
                        <div className="enc-details">
                          {v.history && <p><b>History:</b> {v.history}</p>}
                          {hasVitals(v.vitals) && (
                            <p>
                              <b>Vitals:</b>{" "}
                              {(v.vitals.systolic || v.vitals.diastolic) && <>BP {v.vitals.systolic || "?"}/{v.vitals.diastolic || "?"}</>}
                              {v.vitals.pulse && <> · Pulse {v.vitals.pulse}</>}
                              {v.vitals.temperature && <> · Temp {v.vitals.temperature}°C</>}
                              {v.vitals.respiratoryRate && <> · RR {v.vitals.respiratoryRate}</>}
                              {v.vitals.oxygenSaturation && <> · SpO₂ {v.vitals.oxygenSaturation}%</>}
                              {v.vitals.weight && <> · Weight {v.vitals.weight} kg</>}
                            </p>
                          )}
                          {v.examination && <p><b>Examination:</b> {v.examination}</p>}
                          <p>
                            <b>Diagnosis:</b> {v.diagnosis}
                            {v.diagnosisStatus && <> ({v.diagnosisStatus})</>}
                          </p>
                          {v.investigation && <p><b>Investigations:</b> {v.investigation}</p>}
                          {v.disposition && <p><b>Management:</b> {v.disposition}</p>}
                          {v.prescriptions?.length > 0 && (
                            <p>
                              <b>Prescription:</b>{" "}
                              {v.prescriptions.map((p) => `${p.name} × ${p.quantity}${p.dose ? ` (${p.dose}${p.frequency ? `, ${p.frequency}` : ""})` : ""}`).join("; ")}
                            </p>
                          )}
                          {v.treatment && <p><b>Treatment:</b> {v.treatment}</p>}
                          {v.instructions && <p><b>Instructions:</b> {v.instructions}</p>}
                          {plannedOf(v) && (
                            <p>
                              <b>Follow-up:</b> {plannedOf(v).date} at {plannedOf(v).time}
                              {plannedOf(v).reason && <> — {plannedOf(v).reason}</>}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="badge badge-muted">{v.classification}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}

export default Encounter;