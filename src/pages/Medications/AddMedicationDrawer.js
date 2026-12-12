import { useEffect, useRef, useState } from "react";
import { searchMedicines } from "./medicineApi";
import { MEDICATION_TYPES, getBatchesFor, getMedications, receiveStock } from "../../utils/medicationStore";
import { CloseIcon } from "../../components/Icons";

const NEW_BATCH = "__new__";
const DEFAULT_MIN = 20;

const emptyForm = { name: "", type: "", batchChoice: "", newBatchNumber: "", expiry: "", quantity: "", minQuantity: "" };

export function formatExpiry(expiry) {
  if (!expiry) return "—";
  const [year, month] = expiry.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

/** "Cetirizine 10 mg oral tablet" with the typed part in bold. */
function Highlight({ text, typed }) {
  const at = text.toLowerCase().indexOf(typed.trim().toLowerCase());
  if (!typed.trim() || at < 0) return text;
  const end = at + typed.trim().length;
  return <>{text.slice(0, at)}<strong>{text.slice(at, end)}</strong>{text.slice(end)}</>;
}

/** What is still missing (mandatory: name, type, batch, batch number + expiry for a new batch, quantity). */
export function missingFields(form, existingMedicine) {
  const missing = [];
  if (!form.name.trim()) missing.push("name");
  if (!existingMedicine && !form.type) missing.push("type");
  const newBatch = form.batchChoice === NEW_BATCH || !existingMedicine;
  if (!newBatch && !form.batchChoice) missing.push("batch");
  if (newBatch && !form.newBatchNumber.trim()) missing.push("batch number");
  if (newBatch && !form.expiry) missing.push("expiry date");
  if (!(Number(form.quantity) > 0)) missing.push("quantity");
  return missing;
}

/**
 * Add medication (owner: Salma; design: side panel like the clinic mock-up). The nurse receives stock:
 * a new medicine, a new batch of a known medicine, or more units of an existing batch.
 * Mandatory: name, type, batch (+ batch number and expiry for a new one), quantity. Optional: minimum stock.
 */
function AddMedicationDrawer({ user, onClose, onSaved }) {
  const [form, setForm] = useState(emptyForm);
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false); // after the first "Receive" press, empty mandatory fields turn red
  const [saving, setSaving] = useState(false);
  const skipNextSearch = useRef(false);
  const nameInput = useRef(null);

  useEffect(() => {
    nameInput.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // RxNav suggestions while typing (300 ms pause)
  useEffect(() => {
    let active = true;
    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return undefined;
    }
    if (form.name.trim().length < 2) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const results = await searchMedicines(form.name);
      if (active) {
        setSuggestions(results || []);
        setSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.name]);

  const existingMedicine = getMedications().find((m) => m.name.toLowerCase() === form.name.trim().toLowerCase());
  const batches = getBatchesFor(form.name);
  const newBatch = form.batchChoice === NEW_BATCH || !existingMedicine;
  const type = existingMedicine ? existingMedicine.type : form.type;
  const missing = tried ? missingFields(form, existingMedicine) : [];
  const invalid = (field) => (missing.includes(field) ? "is-missing" : "");

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const typeName = (value) => setForm((f) => ({ ...f, name: value, batchChoice: "", expiry: "" }));
  const choose = (name) => {
    skipNextSearch.current = true;
    typeName(name);
    setSuggestions([]);
    setSearching(false);
  };
  const chooseBatch = (choice) => {
    const batch = batches.find((b) => String(b.id) === choice);
    setForm((f) => ({ ...f, batchChoice: f.batchChoice === choice ? "" : choice, expiry: batch ? batch.expiry : "" }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    const stillMissing = missingFields(form, existingMedicine);
    if (stillMissing.length) {
      setError(`Please fill in: ${stillMissing.join(", ")}.`);
      return;
    }
    const chosen = batches.find((b) => String(b.id) === form.batchChoice);
    setSaving(true);
    const result = await receiveStock({
      name: form.name, type, batchNumber: chosen ? chosen.batchNumber : form.newBatchNumber,
      quantity: form.quantity, minQuantity: form.minQuantity, expiry: chosen ? chosen.expiry : form.expiry, user: user?.name,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onSaved(result.message);
  };

  return (
    <div className="med-drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="med-drawer" role="dialog" aria-modal="true" aria-labelledby="med-drawer-title">
        <header className="med-drawer-head">
          <h3 id="med-drawer-title">Add medication</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close form"><CloseIcon size={18} /></button>
        </header>

        <form id="med-drawer-form" className="med-drawer-body" onSubmit={submit} noValidate>
          {/* Not a <label> around everything: the suggestion buttons must not be inside the label of the input */}
          <div className={`med-field ${invalid("name")}`}>
            <label htmlFor="medicine-name">Name <span className="required" aria-hidden="true">*</span></label>
            <div className="medicine-name-box">
              <input id="medicine-name" ref={nameInput} value={form.name} aria-required="true" autoComplete="off"
                     placeholder="e.g. Paracetamol 500mg"
                     onChange={(e) => typeName(e.target.value)}
                     onKeyDown={(e) => {
                       if (e.key === "Escape" && suggestions.length) { // first Esc closes the list, the next one the panel
                         e.stopPropagation();
                         setSuggestions([]);
                       }
                     }}
                     onBlur={() => setSuggestions([])} />
              <span className="med-search-icon" aria-hidden="true">⌕</span>
              {(searching || suggestions.length > 0) && (
                <div className="medicine-suggestions" role="listbox" aria-label="Medicine suggestions">
                  {suggestions.map((name) => (
                    // chosen on mouse DOWN: the list can change while the button is pressed (new search answer)
                    <button key={name} type="button" role="option" aria-selected="false" className="medicine-suggestion-item"
                            onMouseDown={(e) => { e.preventDefault(); choose(name); }} onClick={() => choose(name)}>
                      <Highlight text={name} typed={form.name} />
                    </button>
                  ))}
                  <small className="medicine-searching">{searching ? "Searching medicines…" : "Suggestions from RxNav"}</small>
                </div>
              )}
            </div>
            {existingMedicine && <small className="med-hint">Already in stock – add a new batch or more units to a batch.</small>}
          </div>

          <fieldset className={`med-field ${invalid("type")}`} aria-required="true">
            <legend>Type <span className="required" aria-hidden="true">*</span>
              <small> · {existingMedicine ? "set for this medicine" : "tick one"}</small></legend>
            <div className="med-chips">
              {MEDICATION_TYPES.map((t) => (
                <label key={t} className={`med-chip ${type === t ? "is-on" : ""}`}>
                  <input type="checkbox" checked={type === t} disabled={Boolean(existingMedicine)}
                         onChange={() => set("type", form.type === t ? "" : t)} />
                  {t}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className={`med-field ${invalid("batch")}`}>
            <legend>Batch <span className="required" aria-hidden="true">*</span></legend>
            <div className="med-batches">
              {batches.map((b) => (
                <label key={b.id} className={`med-batch ${form.batchChoice === String(b.id) ? "is-on" : ""}`}>
                  <input type="checkbox" checked={form.batchChoice === String(b.id)} onChange={() => chooseBatch(String(b.id))} />
                  <code>{b.batchNumber}</code> <span>· {b.quantity} left · {formatExpiry(b.expiry)}</span>
                </label>
              ))}
              <label className={`med-batch ${newBatch ? "is-on" : ""}`}>
                <input type="checkbox" checked={newBatch} disabled={!existingMedicine} onChange={() => chooseBatch(NEW_BATCH)} />
                New batch
              </label>
            </div>
          </fieldset>

          {newBatch && (
            <div className="med-row">
              <label className={`med-field ${invalid("batch number")}`}>
                <span>Batch number <span className="required" aria-hidden="true">*</span></span>
                <input value={form.newBatchNumber} onChange={(e) => set("newBatchNumber", e.target.value)}
                       placeholder="e.g. PAR-003" aria-required="true" aria-label="Batch number" />
              </label>
              <label className={`med-field ${invalid("expiry date")}`}>
                <span>Expiry date <span className="required" aria-hidden="true">*</span></span>
                <input type="month" value={form.expiry} onChange={(e) => set("expiry", e.target.value)}
                       aria-required="true" aria-label="Expiry date" />
              </label>
            </div>
          )}

          <div className="med-row">
            <label className={`med-field ${invalid("quantity")}`}>
              <span>Quantity <span className="required" aria-hidden="true">*</span></span>
              <input type="number" min="1" step="1" value={form.quantity} onChange={(e) => set("quantity", e.target.value)}
                     placeholder="Units received" aria-required="true" aria-label="Quantity" />
            </label>
            <label className="med-field">
              <span>Minimum stock <small>(optional)</small></span>
              <input type="number" min="0" step="1" value={form.minQuantity} onChange={(e) => set("minQuantity", e.target.value)}
                     placeholder={String(existingMedicine ? existingMedicine.minQuantity : DEFAULT_MIN)} aria-label="Minimum stock" />
            </label>
          </div>

          {error && <p className="med-error" role="alert">{error}</p>}
        </form>

        <footer className="med-drawer-foot">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" form="med-drawer-form" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving…" : "✓ Receive into stock"}
          </button>
        </footer>
      </aside>
    </div>
  );
}

export default AddMedicationDrawer;
