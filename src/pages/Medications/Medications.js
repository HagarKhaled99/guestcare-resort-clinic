import { useState } from "react";
import "./Medications.css";
import AddMedicationDrawer, { formatExpiry } from "./AddMedicationDrawer";
import { getCurrentUser, isNurse } from "../../utils/auth";
import {
  getInventoryRows,
  getMedications,
  getStockMovements,
  removeBatch as removeStockBatch,
} from "../../utils/medicationStore";
import useClinicData from "../../utils/useClinicData";

function Medications() {
  const user = getCurrentUser();
  const canEditStock = isNurse(); // role table: nurse adds/adjusts stock, doctor views
  const [, setVersion] = useState(0); // bump to re-read the store after a change
  useClinicData(); // backend on: draw again when the stock arrives from the database
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState({ text: "", kind: "" });

  const refresh = () => setVersion((v) => v + 1);

  const rows = getInventoryRows();
  const movements = getStockMovements().slice(0, 8);
  const medicineCount = getMedications().length;

  const stats = {
    total: medicineCount,
    units: rows.reduce((sum, r) => sum + Number(r.quantity), 0),
    low: new Set(rows.filter((r) => r.status === "Low Stock").map((r) => r.medicationId)).size,
    expiring: rows.filter((r) => r.status === "Expiring Soon" || r.status === "Expired").length,
  };

  const filteredRows = rows.filter((row) => {
    const q = search.toLowerCase();
    const matchesSearch =
      row.name.toLowerCase().includes(q) ||
      row.type.toLowerCase().includes(q) ||
      row.batch.toLowerCase().includes(q);
    return matchesSearch && (filter === "All" || row.status === filter);
  });

  function saved(text) {
    setMessage({ text, kind: "success" });
    setShowForm(false);
    setFilter("All");
    setSearch("");
    refresh();
  }

  async function removeBatch(row) {
    if (!window.confirm(`Remove batch ${row.batch} of ${row.name} from stock?`)) return;
    const result = await removeStockBatch(row.id, { user: user?.name, reason: row.status === "Expired" ? "Disposed (expired)" : "Removed" });
    setMessage({ text: result.message, kind: result.ok ? "success" : "error" });
    refresh();
  }

  const filters = ["All", "Valid", "Low Stock", "Expiring Soon", "Expired"];

  return (
    <section className="medications-page">
      <div className="medications-hero">
        <div>
          <h2>Medication Inventory</h2>
          <p className="medications-subtitle">
            One stock for the whole clinic: prescriptions in a visit take units out automatically.
          </p>
        </div>

        {canEditStock && (
          <button
            className="btn btn-primary medications-add-button"
            onClick={() => {
              setShowForm(true);
              setMessage({ text: "", kind: "" });
            }}
          >
            <span aria-hidden="true">＋</span> Add Medication
          </button>
        )}
      </div>

      {message.text && (
        <p className={`medications-message ${message.kind === "error" ? "is-error" : ""}`} role="status">
          <span aria-hidden="true">{message.kind === "error" ? "!" : "✓"}</span> {message.text}
        </p>
      )}

      <div className="medication-stats">
        <article className="medication-stat-card">
          <span className="medication-stat-icon ocean">✚</span>
          <div><p>Total medicines</p><strong>{stats.total}</strong><span>Different items</span></div>
        </article>
        <article className="medication-stat-card">
          <span className="medication-stat-icon teal">▤</span>
          <div><p>Total units</p><strong>{stats.units}</strong><span>Units in stock</span></div>
        </article>
        <article className="medication-stat-card">
          <span className="medication-stat-icon amber">!</span>
          <div><p>Low stock</p><strong>{stats.low}</strong><span>Below the minimum</span></div>
        </article>
        <article className="medication-stat-card">
          <span className="medication-stat-icon coral">◷</span>
          <div><p>Expiry alerts</p><strong>{stats.expiring}</strong><span>Expired or within 6 months</span></div>
        </article>
      </div>

      {showForm && canEditStock && (
        <AddMedicationDrawer user={user} onClose={() => setShowForm(false)} onSaved={saved} />
      )}

      <div className="card medication-table-card">
        <div className="medication-table-toolbar">
          <div>
            <h3>Stock overview</h3>
            <p>One row per batch. Earliest expiry is dispensed first.</p>
          </div>
          <label className="medication-search">
            <span aria-hidden="true">⌕</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)}
                   placeholder="Search medicines..." aria-label="Search medicines" />
          </label>
        </div>

        <div className="medication-filters" aria-label="Filter medications">
          {filters.map((status) => (
            <button key={status} type="button"
                    className={`medication-filter ${filter === status ? "selected" : ""}`}
                    onClick={() => setFilter(status)} aria-pressed={filter === status}>
              {status}
              <span>{status === "All" ? rows.length : rows.filter((r) => r.status === status).length}</span>
            </button>
          ))}
        </div>

        <div className="medication-table-wrapper">
          <table className="medication-table">
            <thead>
              <tr>
                <th>Medication</th><th>Type</th><th>Batch</th><th>Quantity</th>
                <th>Min Stock</th><th>Expiry date</th><th>Stock status</th>
                {canEditStock && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className="medication-name">
                      <span className="medication-pill-icon" aria-hidden="true">◈</span>
                      <span><strong>{row.name}</strong><small>{row.totalQuantity} units in total</small></span>
                    </span>
                  </td>
                  <td>{row.type}</td>
                  <td>{row.batch}</td>
                  <td>
                    <strong className="medication-quantity">{row.quantity}</strong>
                    <span className="medication-units"> units</span>
                  </td>
                  <td>{row.minQuantity}</td>
                  <td>{formatExpiry(row.expiry)}</td>
                  <td>
                    <span className={`medication-status ${row.status.toLowerCase().replace(/\s+/g, "-")}`}>
                      <span aria-hidden="true">●</span> {row.status}
                    </span>
                  </td>
                  {canEditStock && (
                    <td>
                      <button type="button" className="medication-delete" onClick={() => removeBatch(row)}
                              aria-label={`Remove ${row.name} batch ${row.batch}`} title="Remove batch from stock">
                        ×
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan="8" className="medication-empty">
                    <span aria-hidden="true">⌕</span>
                    <strong>No medications found</strong>
                    <p>Try a different search or stock filter.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="medication-table-footer">
          <span>Showing {filteredRows.length} of {rows.length} batches</span>
        </div>
      </div>

      <div className="card medication-table-card">
        <div className="medication-table-toolbar">
          <div>
            <h3>Recent stock movements</h3>
            <p>Received, dispensed (from prescriptions) and adjusted – with date and user.</p>
          </div>
        </div>
        {movements.length === 0 ? (
          <p className="medication-empty-movements">No stock movements yet.</p>
        ) : (
          <div className="medication-table-wrapper">
            <table className="medication-table">
              <thead>
                <tr><th>When</th><th>Type</th><th>Medication</th><th>Batch</th><th>Units</th><th>By</th></tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{m.type}</td>
                    <td>{m.medication}</td>
                    <td>{m.batchNumber}</td>
                    <td>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                    <td>{m.user || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default Medications;
