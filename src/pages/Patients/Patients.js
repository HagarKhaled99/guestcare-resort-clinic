import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getPatients, persistPatient } from "../../utils/patientStore";
import useClinicData from "../../utils/useClinicData";
import { getEncountersForPatient } from "../../utils/encounterStore";
import { getFollowUpsForPatient, displayStatus } from "../../utils/followUpStore";
import { ageFromDob, formatAge, isFutureDate } from "../../utils/age";
import { hasAllergy } from "../../utils/allergyCheck";
import { isDoctor } from "../../utils/auth";
import PortalAccess from "./PortalAccess";
import { listStays } from "../../utils/stayStore";
import {
  PlusIcon, EncounterIcon, PinIcon, AlertIcon, PatientsIcon, CalendarIcon, PrinterIcon,
} from "../../components/Icons";
import {
  NATIONALITIES, DIAL_CODES, SUGGESTIONS, PLACES_OF_STAY, findCountry, splitPhone, joinPhone,
  isValidPhone, phoneHint,
} from "./formOptions";
import "./Patients.css";
import { localISO } from "../../utils/dates";

// Same wording as the printed intake form (questions 1-13)
const INTAKE_COMPLAINTS = [
  "Fever or chills",
  "Cough or sore throat",
  "Difficulty breathing",
  "Chest pain or palpitations",
  "Abdominal pain",
  "Nausea or vomiting",
  "Diarrhoea",
  "Headache or dizziness",
  "Sunburn / unwell after heat or sun",
  "Skin rash, itching or sting",
  "Injury, fall or wound",
  "Ear or eye problem",
  "Another problem",
];

// Questions 21-26
const HISTORY_FLAGS = [
  ["hypertension", "High blood pressure"],
  ["diabetes", "Diabetes"],
  ["heartDisease", "Heart disease"],
  ["asthma", "Asthma or lung disease"],
  ["epilepsy", "Epilepsy or seizures"],
  ["kidneyLiver", "Kidney or liver disease"],
];

const emptyPatient = {
  // identity & stay
  // no "age" field: it is calculated from dateOfBirth (TA comment 3)
  name: "", dateOfBirth: "", gender: "", nationality: "", passport: "",
  phone: "", phoneCode: "+20", phoneNumber: "", emergencyContact: "",
  patientType: "Guest", placeOfStay: "", room: "", address: "",
  arrivalDate: "", departureDate: "", travelCompany: "",
  guidePhone: "", guideCode: "+20", guideNumber: "",
  // today's complaint (questions 1-13)
  intakeComplaints: [], intakeComplaintOther: "",
  // allergies (14-18)
  allergyMedicine: false, allergyMedicineDetails: "",
  allergyPenicillin: false, allergyPainkillers: false,
  allergyFood: false, allergyFoodDetails: "", severeReaction: false,
  // medicines (19-20)
  takingMedicines: false, medications: "", bloodThinners: false,
  // history (21-28)
  hypertension: false, diabetes: false, heartDisease: false, asthma: false,
  epilepsy: false, kidneyLiver: false,
  otherIllness: false, otherIllnessDetails: "", surgery: false, surgeryDetails: "",
  // women only (29-30) and insurance (31)
  pregnant: false, breastfeeding: false,
  insurance: false, insuranceDetails: "",
  // summary text kept for the other pages (built on save)
  allergies: "", chronicDiseases: "",
};

/**
 * What MUST be filled (owner: Menna). Everything else on the form is optional.
 *  - who the patient is: full name, date of birth, sex, nationality, guest or staff;
 *  - the room number once a place of stay is given (a hotel guest without a room cannot be found);
 *  - "If yes, please specify" (TA comment 2): the details of every question answered Yes.
 * Returns the labels of the missing fields (empty = the form can be saved).
 */
export function missingPatientFields(f) {
  const missing = [];
  const blank = (v) => !String(v || "").trim();
  if (blank(f.name)) missing.push("Full name");
  if (blank(f.dateOfBirth)) missing.push("Date of birth");
  if (blank(f.gender)) missing.push("Gender");
  if (blank(f.nationality)) missing.push("Nationality");
  if (blank(f.patientType)) missing.push("Patient type");
  if (f.patientType === "Non-guest") {
    // staying nearby: the accommodation name OR the current address – no hotel room (clinical feedback, Dec 2026)
    if (blank(f.placeOfStay) && blank(f.address)) missing.push("Stay place name or current address");
  } else if (!blank(f.placeOfStay) && blank(f.room)) missing.push("Room number");
  if (f.intakeComplaints?.includes("Another problem") && blank(f.intakeComplaintOther)) missing.push("Another problem – specify");
  if (f.allergyMedicine && blank(f.allergyMedicineDetails)) missing.push("Medicine allergy – specify");
  if (f.allergyFood && blank(f.allergyFoodDetails)) missing.push("Food allergy – specify");
  if (f.takingMedicines && blank(f.medications)) missing.push("Current medicines – specify");
  if (f.otherIllness && blank(f.otherIllnessDetails)) missing.push("Other illness – specify");
  if (f.surgery && blank(f.surgeryDetails)) missing.push("Surgery – specify");
  if (f.insurance && blank(f.insuranceDetails)) missing.push("Insurance – specify");
  return missing;
}

/** Red * after the label of a mandatory field. */
const Req = () => <span className="required" aria-hidden="true"> *</span>;

/** Hotel guest, resort employee, or a person staying nearby without a hotel room (clinical feedback, Dec 2026). */
export const PATIENT_TYPES = [["Guest", "Hotel guest"], ["Staff", "Resort staff"], ["Non-guest", "Non-guest (staying nearby)"]];


const visitBadge = { Completed: "success", "In progress": "info", Waiting: "warning" };
const followUpBadge = {
  Today: "info", Upcoming: "info", Overdue: "danger", Requested: "warning",
  Completed: "success", Missed: "muted", Declined: "muted",
};

const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

const yesNo = (v) => (v === undefined ? "-" : v ? "Yes" : "No");

// One readable line, because Encounter and the other pages read these as plain text
const buildAllergies = (f) => {
  const parts = [];
  if (f.allergyMedicine) parts.push(f.allergyMedicineDetails.trim() || "Medicine allergy");
  if (f.allergyPenicillin) parts.push("Penicillin / antibiotics");
  if (f.allergyPainkillers) parts.push("Aspirin / painkillers");
  if (f.allergyFood) parts.push(`Food: ${f.allergyFoodDetails.trim() || "unspecified"}`);
  if (f.severeReaction) parts.push("History of severe allergic reaction");
  return parts.length ? parts.join(", ") : "None";
};

const buildHistory = (f) => {
  const parts = HISTORY_FLAGS.filter(([key]) => f[key]).map(([, label]) => label);
  if (f.otherIllness) parts.push(f.otherIllnessDetails.trim() || "Other long-term illness");
  if (f.surgery) parts.push(`Surgery: ${f.surgeryDetails.trim() || "unspecified"}`);
  return parts.join(", ");
};

const buildPatient = (f, id) => ({
  ...f,
  id,
  phone: joinPhone(f.phoneCode, f.phoneNumber),
  guidePhone: joinPhone(f.guideCode, f.guideNumber),
  allergies: buildAllergies(f),
  chronicDiseases: buildHistory(f),
  medications: f.takingMedicines ? f.medications : "",
  pregnant: f.gender === "Female" ? f.pregnant : false,
  breastfeeding: f.gender === "Female" ? f.breastfeeding : false,
});

// Old patients only have free-text allergies / medicalHistory / medications.
// Move that text into the new fields so nothing is lost when they are edited.
const toForm = (p) => {
  const form = { ...emptyPatient, ...p };
  if (p.allergyMedicine === undefined && hasAllergy(p.allergies)) {
    form.allergyMedicine = true;
    form.allergyMedicineDetails = p.allergies;
  }
  if (p.phoneNumber === undefined && p.phone) {
    const { code, number } = splitPhone(p.phone);
    form.phoneCode = code;
    form.phoneNumber = number;
  }
  if (p.guideNumber === undefined && p.guidePhone) {
    const { code, number } = splitPhone(p.guidePhone);
    form.guideCode = code;
    form.guideNumber = number;
  }
  if (p.takingMedicines === undefined && p.medications) form.takingMedicines = true;
  const history = p.chronicDiseases || p.medicalHistory;
  if (p.otherIllness === undefined && history) {
    form.otherIllness = true;
    form.otherIllnessDetails = history;
  }
  // older records used "dob" and "hotel"
  if (!form.dateOfBirth && p.dob) form.dateOfBirth = p.dob;
  if (!form.placeOfStay && p.hotel) form.placeOfStay = p.hotel;
  return form;
};

const LEFT = { HOTEL: "checked out by the hotel", EARLY: "left early", AUTOMATIC: "departure day passed" };

/** The guest's hotel stays (guest_stays) – read only; the hotel checks in, changes the departure and checks out. */
function StayHistory({ stays }) {
  if (stays.length === 0) return null;
  return (
    <section className="pt-access" aria-label="Hotel stays">
      <h4 className="pt-sub">Hotel stays</h4>
      <ul className="pt-stays">
        {stays.map((st) => (
          <li key={st.id}>
            <code>{st.room}</code> {st.hotel} · {st.arrivalDate} – {st.plannedDeparture}
            {st.checkedOutAt
              ? <span className="badge badge-muted">Checked out {String(st.checkedOutAt).slice(0, 10)}{LEFT[st.checkOutType] ? ` – ${LEFT[st.checkOutType]}` : ""}</span>
              : <span className="badge badge-info">In the hotel now</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Patients() {
  const [list, setList] = useState(() => getPatients());
  const [search, setSearch] = useState("");
  // "New patient" opens the intake form first; its "Register patient details" link comes back here
  // as /patients?new=1, which opens the patient details form directly.
  // /patients?patient=7 (the dashboard's "Open record") opens that patient's record.
  const location = useLocation();
  const [selectedId, setSelectedId] = useState(() => {
    const all = getPatients();
    const wanted = new URLSearchParams(location.search).get("patient");
    return (all.find((p) => String(p.id) === wanted) || all[0])?.id;
  });
  const [showForm, setShowForm] = useState(() => new URLSearchParams(location.search).get("new") === "1");
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyPatient);
  const nonGuest = form.patientType === "Non-guest";
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState([]); // shown in red after the first "Save"
  const navigate = useNavigate();

  // New data from the database (backend on): show it, keep the chosen patient
  const dataVersion = useClinicData();
  useEffect(() => {
    if (!dataVersion) return;
    const fresh = getPatients();
    setList(fresh);
    setSelectedId((id) => (fresh.some((p) => p.id === id) ? id : fresh[0]?.id));
  }, [dataVersion]);
  const today = localISO();

  // Hotel stays (guest_stays): who is in a hotel room now and who has checked out. The hotel writes them.
  const [stays, setStays] = useState([]);
  const [stayFilter, setStayFilter] = useState("all"); // 'all' | 'in-hotel' | 'checked-out'
  useEffect(() => {
    let alive = true;
    listStays("all").then((list) => alive && setStays(Array.isArray(list) ? list : []));
    return () => { alive = false; };
  }, [dataVersion]);
  const inHotel = new Set(stays.filter((st) => !st.checkedOutAt).map((st) => String(st.patientId)));
  const checkedOut = new Set(stays.filter((st) => st.checkedOutAt && !inHotel.has(String(st.patientId))).map((st) => String(st.patientId)));
  const stayOf = (p) => (inHotel.has(String(p.id)) ? "in-hotel" : checkedOut.has(String(p.id)) ? "checked-out" : "");
  // the stay belongs to the hotel while the guest is checked in: the clinic sees it, the hotel changes it
  const hotelStay = Boolean(editingId) && inHotel.has(String(editingId));

  const filtered = list.filter((p) => {
    const q = search.toLowerCase();
    if (stayFilter !== "all" && stayOf(p) !== stayFilter) return false;
    return (
      (p.name || "").toLowerCase().includes(q) ||
      String(p.room || "").includes(q) ||
      (p.nationality || "").toLowerCase().includes(q)
    );
  });

  const selected = list.find((p) => p.id === selectedId);
  // Linked data: visit history and follow-ups of this patient (shared stores)
  const patientVisits = selected ? getEncountersForPatient(selected.id) : [];
  const patientFollowUps = selected ? getFollowUpsForPatient(selected.id) : [];

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const handleChange = (e) => set(e.target.name, e.target.value);

  // Picking a known nationality also suggests its phone country code (if no number typed yet)
  const handleNationality = (e) => {
    const value = e.target.value;
    const country = findCountry(value);
    setForm((f) => ({
      ...f,
      nationality: value,
      phoneCode: country && !f.phoneNumber ? country.dial : f.phoneCode,
    }));
  };

  // Suggestions taken from patients already in the list
  const uniqueValues = (key) => [...new Set(list.map((p) => p[key]).filter(Boolean))];
  const places = [...new Set([...PLACES_OF_STAY, ...uniqueValues("placeOfStay")])];
  const companies = uniqueValues("travelCompany");

  const toggleComplaint = (c) =>
    setForm((f) => ({
      ...f,
      intakeComplaints: f.intakeComplaints.includes(c)
        ? f.intakeComplaints.filter((x) => x !== c)
        : [...f.intakeComplaints, c],
    }));

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyPatient);
    setFormError("");
    setMissing([]);
  };

  const toggleForm = () => {
    if (showForm) {
      closeForm();
    } else {
      navigate("/patient-intake?mode=print&new=1");
    }
  };

  const startEdit = () => {
    setForm(toForm(selected));
    setEditingId(selected.id);
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const stillMissing = missingPatientFields(form);
    setMissing(stillMissing);
    if (stillMissing.length) return setFormError(`Please fill in: ${stillMissing.join(", ")}.`);
    if (isFutureDate(form.dateOfBirth)) return setFormError("The date of birth cannot be in the future.");
    if (!isValidPhone(form.phoneCode, form.phoneNumber)) {
      return setFormError(`The phone number does not match ${form.phoneCode || "the country code"} (${phoneHint(form.phoneCode)}).`);
    }
    setSaving(true);
    setFormError("");
    let saved;
    try {
      saved = await persistPatient(buildPatient(form, editingId || undefined));
    } catch (error) {
      setSaving(false);
      return setFormError(error.message);
    }
    setSaving(false);
    // A new patient goes straight on to the intake form (in the patient's language)
    if (!editingId) return navigate(`/patient-intake?patient=${saved.id}&mode=print&new=1`);
    setList(getPatients());
    setSelectedId(saved.id);
    return closeForm();
  };

  return (
    <div className="pt-page">
      {/* ---------- Header ---------- */}
      <section className="pt-head">
        <div>
          <h2>Patient Records</h2>
          <p>Search patients, add new ones and view their medical record.</p>
        </div>
        <button className="btn btn-primary" onClick={toggleForm}>
          <PlusIcon size={17} /> {showForm ? "Cancel" : "New patient"}
        </button>
      </section>

      {/* ---------- Add / edit patient form (same sections as the printed intake form) ---------- */}
      {showForm && (
        <form className="card pt-panel pt-form" onSubmit={handleSave} autoComplete="off" noValidate>
          <header className="pt-panel-head">
            <h3>
              <PlusIcon size={18} /> {editingId ? "Edit patient" : "New patient"}
            </h3>
            <p className="pt-req-note">Fields with <span className="required">*</span> must be filled; everything else is
              optional. A "Yes" answer needs its details.</p>
          </header>

          <fieldset className="pt-section">
            <legend>Patient & stay</legend>
            <div className="pt-form-grid">
              <label>Full name<Req />
                <input name="name" value={form.name} onChange={handleChange} required aria-invalid={missing.includes("Full name")} />
              </label>
              <label>Date of birth<Req />
                <input name="dateOfBirth" type="date" max={today} value={form.dateOfBirth}
                       onChange={handleChange} required aria-invalid={missing.includes("Date of birth")} />
              </label>
              <div className="pt-age-calculated">
                <span>Age</span>
                <strong aria-label="Calculated age">
                  {form.dateOfBirth ? `${ageFromDob(form.dateOfBirth)} (calculated)` : "From the date of birth"}
                </strong>
              </div>
              <label>Gender<Req />
                <select name="gender" value={form.gender} onChange={handleChange} required aria-invalid={missing.includes("Gender")}>
                  <option value="">Choose…</option>
                  <option>Female</option>
                  <option>Male</option>
                </select>
              </label>
              <label>Nationality<Req />
                <input name="nationality" list="pt-nationalities" placeholder="Type or choose"
                       value={form.nationality} onChange={handleNationality} required aria-invalid={missing.includes("Nationality")} />
              </label>
              <label>Passport / ID
                <input name="passport" value={form.passport} onChange={handleChange} />
              </label>
              <PhoneField label="Telephone" codeName="phoneCode" numberName="phoneNumber"
                          form={form} onChange={set} />
              <label>Emergency contact
                <input name="emergencyContact" value={form.emergencyContact} onChange={handleChange} />
              </label>
              {hotelStay && (
                <p className="pt-hotel-note wide" role="note">
                  Checked in by the hotel: patient type, hotel, room and stay dates come from the reception and change
                  here automatically when the hotel changes them.
                </p>
              )}
              <label>Patient type<Req />
                <select name="patientType" required value={form.patientType} onChange={handleChange} disabled={hotelStay}>
                  {PATIENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>Stay place name
                <input name="placeOfStay" list={nonGuest ? undefined : "pt-places"}
                       placeholder={nonGuest ? "Hotel, apartment or villa nearby" : "Hotel or staff housing"}
                       value={form.placeOfStay} onChange={handleChange} readOnly={hotelStay}
                       aria-invalid={missing.includes("Stay place name or current address")} />
              </label>
              {!nonGuest && (
                <label>Room number{form.placeOfStay.trim() && <Req />}
                  <input name="room" value={form.room} onChange={handleChange} required={Boolean(form.placeOfStay.trim())} readOnly={hotelStay}
                         aria-invalid={missing.includes("Room number")} />
                </label>
              )}
              <label>Date of arrival
                <input name="arrivalDate" type="date" value={form.arrivalDate} onChange={handleChange} readOnly={hotelStay} />
              </label>
              <label>Date of departure
                <input name="departureDate" type="date" min={form.arrivalDate || undefined}
                       value={form.departureDate} onChange={handleChange} readOnly={hotelStay} />
              </label>
              <label>Travel company
                <input name="travelCompany" list="pt-companies" value={form.travelCompany} onChange={handleChange} />
              </label>
              <PhoneField label="Tour guide telephone" codeName="guideCode" numberName="guideNumber"
                          form={form} onChange={set} />
              <label className="wide">{nonGuest ? "Current address (or stay place name above)" : "Home address"}
                <input name="address" value={form.address} onChange={handleChange}
                       aria-invalid={missing.includes("Stay place name or current address")} />
              </label>
            </div>
          </fieldset>

          <fieldset className="pt-section">
            <legend>Today's complaint (from the form)</legend>
            <div className="pt-checks">
              {INTAKE_COMPLAINTS.map((c) => (
                <label key={c} className="pt-check">
                  <input
                    type="checkbox"
                    checked={form.intakeComplaints.includes(c)}
                    onChange={() => toggleComplaint(c)}
                  />
                  {c}
                </label>
              ))}
            </div>
            {form.intakeComplaints.includes("Another problem") && (
              <input
                className="pt-text"
                name="intakeComplaintOther" required aria-invalid={missing.includes("Another problem – specify")}
                placeholder="Please specify *"
                aria-label="Another problem - specify"
                value={form.intakeComplaintOther}
                onChange={handleChange}
              />
            )}
          </fieldset>

          <fieldset className="pt-section">
            <legend>Allergies</legend>
            <div className="pt-yn-list">
              <YesNo label="Allergic to any medicine?" name="allergyMedicine"
                     value={form.allergyMedicine} onChange={set}>
                {form.allergyMedicine && (
                  <input className="pt-text" list="pt-med-allergies" name="allergyMedicineDetails" required aria-invalid={missing.includes("Medicine allergy – specify")} placeholder="Please specify *"
                         aria-label="Medicine allergy - specify"
                         value={form.allergyMedicineDetails} onChange={handleChange} />
                )}
              </YesNo>
              <YesNo label="Allergic to penicillin or other antibiotics?" name="allergyPenicillin"
                     value={form.allergyPenicillin} onChange={set} />
              <YesNo label="Allergic to aspirin or painkillers (e.g. ibuprofen)?" name="allergyPainkillers"
                     value={form.allergyPainkillers} onChange={set} />
              <YesNo label="Food allergy (e.g. nuts, seafood)?" name="allergyFood"
                     value={form.allergyFood} onChange={set}>
                {form.allergyFood && (
                  <input className="pt-text" list="pt-food-allergies" name="allergyFoodDetails" required aria-invalid={missing.includes("Food allergy – specify")} placeholder="Please specify *"
                         aria-label="Food allergy - specify"
                         value={form.allergyFoodDetails} onChange={handleChange} />
                )}
              </YesNo>
              <YesNo label="Ever had a severe allergic reaction (swelling of face or throat, difficulty breathing)?"
                     name="severeReaction" value={form.severeReaction} onChange={set} />
            </div>
          </fieldset>

          <fieldset className="pt-section">
            <legend>Current medicines</legend>
            <div className="pt-yn-list">
              <YesNo label="Taking any medicines at the moment?" name="takingMedicines"
                     value={form.takingMedicines} onChange={set}>
                {form.takingMedicines && (
                  <input className="pt-text" list="pt-medicines" name="medications" required aria-invalid={missing.includes("Current medicines – specify")} placeholder="Please specify *"
                         aria-label="Current medicines - specify"
                         value={form.medications} onChange={handleChange} />
                )}
              </YesNo>
              <YesNo label="Take blood thinners (e.g. warfarin, aspirin)?" name="bloodThinners"
                     value={form.bloodThinners} onChange={set} />
            </div>
          </fieldset>

          <fieldset className="pt-section">
            <legend>Medical history</legend>
            <div className="pt-yn-list">
              {HISTORY_FLAGS.map(([key, label]) => (
                <YesNo key={key} label={label} name={key} value={form[key]} onChange={set} />
              ))}
              <YesNo label="Another long-term illness" name="otherIllness"
                     value={form.otherIllness} onChange={set}>
                {form.otherIllness && (
                  <input className="pt-text" list="pt-illnesses" name="otherIllnessDetails" required aria-invalid={missing.includes("Other illness – specify")} placeholder="Please specify *"
                         aria-label="Other illness - specify"
                         value={form.otherIllnessDetails} onChange={handleChange} />
                )}
              </YesNo>
              <YesNo label="An operation (surgery)" name="surgery"
                     value={form.surgery} onChange={set}>
                {form.surgery && (
                  <input className="pt-text" list="pt-surgeries" name="surgeryDetails" required aria-invalid={missing.includes("Surgery – specify")} placeholder="Please specify *"
                         aria-label="Surgery - specify"
                         value={form.surgeryDetails} onChange={handleChange} />
                )}
              </YesNo>
            </div>
          </fieldset>

          {form.gender === "Female" && (
            <fieldset className="pt-section">
              <legend>For women only</legend>
              <div className="pt-yn-list">
                <YesNo label="Pregnant, or could be pregnant?" name="pregnant"
                       value={form.pregnant} onChange={set} />
                <YesNo label="Breastfeeding?" name="breastfeeding"
                       value={form.breastfeeding} onChange={set} />
              </div>
            </fieldset>
          )}

          <fieldset className="pt-section">
            <legend>Insurance</legend>
            <div className="pt-yn-list">
              <YesNo label="Travel or medical insurance?" name="insurance"
                     value={form.insurance} onChange={set}>
                {form.insurance && (
                  <input className="pt-text" name="insuranceDetails" required aria-invalid={missing.includes("Insurance – specify")} placeholder="Please specify *"
                         aria-label="Insurance - specify"
                         value={form.insuranceDetails} onChange={handleChange} />
                )}
              </YesNo>
            </div>
          </fieldset>

          <datalist id="pt-nationalities">
            {NATIONALITIES.map((n) => <option key={n} value={n} />)}
          </datalist>
          <datalist id="pt-places">
            {places.map((h) => <option key={h} value={h} />)}
          </datalist>
          <datalist id="pt-companies">
            {companies.map((c) => <option key={c} value={c} />)}
          </datalist>
          <datalist id="pt-med-allergies">
            {SUGGESTIONS.medicineAllergies.map((o) => <option key={o} value={o} />)}
          </datalist>
          <datalist id="pt-food-allergies">
            {SUGGESTIONS.foodAllergies.map((o) => <option key={o} value={o} />)}
          </datalist>
          <datalist id="pt-medicines">
            {SUGGESTIONS.medicines.map((o) => <option key={o} value={o} />)}
          </datalist>
          <datalist id="pt-illnesses">
            {SUGGESTIONS.illnesses.map((o) => <option key={o} value={o} />)}
          </datalist>
          <datalist id="pt-surgeries">
            {SUGGESTIONS.surgeries.map((o) => <option key={o} value={o} />)}
          </datalist>

          {formError && <p className="pt-form-error" role="alert">{formError}</p>}

          <div className="pt-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save changes" : "Save patient"}
            </button>
            <button type="button" className="btn btn-outline" onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <section className="pt-layout">
        {/* ---------- Patient list ---------- */}
        <aside className="card pt-panel">
          <header className="pt-panel-head">
            <h3><PatientsIcon size={18} /> Patients</h3>
            <span className="badge badge-muted">{filtered.length}</span>
          </header>

          <div className="sched-toggle pt-stay-filter" role="group" aria-label="Show patients">
            {[["all", "All"], ["in-hotel", "In the hotel"], ["checked-out", "Checked out"]].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={stayFilter === key} className={stayFilter === key ? "is-on" : ""}
                      onClick={() => setStayFilter(key)}>{label}</button>
            ))}
          </div>

          <input
            className="pt-search"
            type="text"
            placeholder="Search by name, room or nationality..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <ul className="pt-list">
            {filtered.map((p) => (
              <li key={p.id}>
                <button
                  className={`pt-item ${p.id === selectedId ? "active" : ""}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <span className="pt-avatar">{initials(p.name)}</span>
                  <span className="pt-item-main">
                    <strong>{p.name}</strong>
                    <span>Room {p.room} · {p.nationality}</span>
                  </span>
                  {stayOf(p) === "checked-out" && <span className="badge badge-muted pt-left">Checked out</span>}
                  {hasAllergy(p.allergies) && <span className="pt-dot" title="Has allergies" />}
                </button>
              </li>
            ))}
          </ul>
          {filtered.length === 0 && <p className="pt-empty">No patients found.</p>}
        </aside>

        {/* ---------- Patient record ---------- */}
        <article className="card pt-panel">
          {selected ? (
            <>
              <header className="pt-record-head">
                <span className="pt-avatar lg">{initials(selected.name)}</span>
                <div className="pt-record-title">
                  <h3>{selected.name}</h3>
                  <span className="pt-meta">
                    <PinIcon size={13} /> Room {selected.room}
                    <span className="badge badge-muted">{selected.nationality}</span>
                  </span>
                </div>
                <button className="btn btn-outline" onClick={startEdit}>
                  Edit
                </button>
                <button className="btn btn-outline" onClick={() => navigate(`/patient-intake?patient=${selected.id}&mode=print`)}>
                  <PrinterIcon size={16} /> Intake form
                </button>
                {isDoctor() && (
                  <button
                    className="btn btn-primary"
                    onClick={() => navigate(`/encounter?patient=${selected.id}`)}
                  >
                    <EncounterIcon size={17} /> New visit
                  </button>
                )}
              </header>

              {hasAllergy(selected.allergies) && (
                <div className="pt-alert">
                  <AlertIcon size={18} />
                  <div>
                    <strong>Allergies</strong>
                    <span>{selected.allergies}</span>
                  </div>
                </div>
              )}

              {/* Room check-in / check-out for guests, phone account for staff (doctor's feedback) */}
              <PortalAccess patient={selected} />
              <StayHistory stays={stays.filter((st) => String(st.patientId) === String(selected.id))} />

              <h4 className="pt-sub">Personal information</h4>
              <div className="pt-grid">
                <Field label="Age" value={formatAge(selected.dateOfBirth || selected.dob)} />
                <Field label="Gender" value={selected.gender} />
                <Field label="Date of birth" value={selected.dateOfBirth || selected.dob} />
                <Field label="Nationality" value={selected.nationality} />
                <Field label="Passport / ID" value={selected.passport} />
                <Field label="Phone" value={selected.phone} />
                <Field label="Emergency contact" value={selected.emergencyContact} wide />
              </div>

              <h4 className="pt-sub">Stay & insurance</h4>
              <div className="pt-grid">
                <Field label="Patient type" value={(PATIENT_TYPES.find(([v]) => v === selected.patientType) || [])[1] || selected.patientType} />
                <Field label="Stay place name" value={selected.placeOfStay || selected.hotel} />
                <Field label="Room" value={selected.room} />
                <Field label="Arrival" value={selected.arrivalDate} />
                <Field label="Departure" value={selected.departureDate} />
                <Field label="Travel company" value={selected.travelCompany} />
                <Field label="Tour guide phone" value={selected.guidePhone} />
                <Field label="Home address" value={selected.address} wide />
                <Field
                  label="Insurance"
                  value={
                    selected.insurance
                      ? `Yes${selected.insuranceDetails ? ` - ${selected.insuranceDetails}` : ""}`
                      : yesNo(selected.insurance)
                  }
                  wide
                />
              </div>

              <h4 className="pt-sub">Medical information</h4>
              <div className="pt-grid">
                <Field label="Chronic diseases" value={selected.chronicDiseases || selected.medicalHistory} wide />
                <Field label="Current medications" value={selected.medications} wide />
                <Field label="Blood thinners" value={yesNo(selected.bloodThinners)} />
                {selected.gender === "Female" && (
                  <>
                    <Field label="Pregnant" value={yesNo(selected.pregnant)} />
                    <Field label="Breastfeeding" value={yesNo(selected.breastfeeding)} />
                  </>
                )}
              </div>

              {selected.intakeComplaints && selected.intakeComplaints.length > 0 && (
                <>
                  <h4 className="pt-sub">Reported on the intake form</h4>
                  <div className="pt-grid">
                    <Field
                      label="Today's complaint"
                      value={selected.intakeComplaints
                        .map((c) =>
                          c === "Another problem" && selected.intakeComplaintOther
                            ? `Another problem: ${selected.intakeComplaintOther}`
                            : c
                        )
                        .join(", ")}
                      wide
                    />
                  </div>
                </>
              )}

              <h4 className="pt-sub"><CalendarIcon size={16} /> Visit history</h4>
              {patientVisits.length === 0 ? (
                <p className="pt-empty">No visits recorded.</p>
              ) : (
                <div className="pt-table-wrap">
                  <table className="pt-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Complaint</th>
                        <th>Diagnosis</th>
                        <th>Classification</th>
                        <th>Prescriptions</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {patientVisits.map((v) => (
                        <tr key={v.id}>
                          <td className="muted">{v.date} {v.time}</td>
                          <td>{v.complaint}</td>
                          <td>{v.diagnosis || "-"}</td>
                          <td><span className="badge badge-muted">{v.classification}</span></td>
                          <td>
                            {(v.prescriptions || []).length === 0
                              ? "-"
                              : v.prescriptions.map((rx) => `${rx.name} × ${rx.quantity}`).join(", ")}
                          </td>
                          <td>
                            <span className={`badge badge-${visitBadge[v.status] || "muted"}`}>{v.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h4 className="pt-sub"><CalendarIcon size={16} /> Follow-ups</h4>
              {patientFollowUps.length === 0 ? (
                <p className="pt-empty">No follow-ups planned.</p>
              ) : (
                <ul className="pt-followups">
                  {patientFollowUps.map((f) => {
                    const status = displayStatus(f);
                    return (
                      <li key={f.id}>
                        <span className="muted">{f.date} {f.time}</span> · {f.reason}{" "}
                        <span className={`badge badge-${followUpBadge[status] || "muted"}`}>{status}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <p className="pt-empty">Select a patient to view the record.</p>
          )}
        </article>
      </section>
    </div>
  );
}

function PhoneField({ label, codeName, numberName, form, onChange }) {
  return (
    <div className="pt-phone-field">
      <span>{label}</span>
      <div className="pt-phone">
        <select
          aria-label={`${label} - country code`}
          value={form[codeName]}
          onChange={(e) => onChange(codeName, e.target.value)}
        >
          <option value="">Code…</option>
          {DIAL_CODES.map((c) => (
            <option key={c.code} value={c.code}>{c.label}</option>
          ))}
        </select>
        <input
          type="tel"
          inputMode="numeric"
          placeholder="Number"
          aria-label={`${label} - number`}
          value={form[numberName]}
          onChange={(e) => onChange(numberName, e.target.value.replace(/\D/g, ""))}
        />
      </div>
    </div>
  );
}

function YesNo({ label, name, value, onChange, children }) {
  return (
    <div className="pt-yn">
      <span className="pt-yn-label">{label}</span>
      <div className="pt-yn-options" role="radiogroup" aria-label={label}>
        <label>
          <input type="radio" name={name} checked={value === true} onChange={() => onChange(name, true)} />
          Yes
        </label>
        <label>
          <input type="radio" name={name} checked={value === false} onChange={() => onChange(name, false)} />
          No
        </label>
      </div>
      {children}
    </div>
  );
}

function Field({ label, value, wide }) {
  return (
    <div className={`pt-field ${wide ? "wide" : ""}`}>
      <span className="pt-field-label">{label}</span>
      <span className="pt-field-value">{value || "-"}</span>
    </div>
  );
}

export default Patients;
