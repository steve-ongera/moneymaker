// components/admin/AdminUi.jsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { generatePassword } from "../../utils/adminFormat.js";

/* One bordered strip of inline KPIs (instead of a grid of stat cards) */
export function Kpi({ label, value, sub, tone }) {
  return (
    <div className={`admin-kpi${tone ? ` tone-${tone}` : ""}`}>
      <span className="admin-kpi-label">{label}</span>
      <span className="admin-kpi-value">{value}</span>
      {sub && <span className="admin-kpi-sub">{sub}</span>}
    </div>
  );
}

export function KpiStrip({ children }) {
  return <div className="admin-kpis">{children}</div>;
}

export function UserLink({ id, name }) {
  if (!id) return <span>{name || "—"}</span>;
  return (
    <Link className="admin-link" to={`/admin/users/${id}`}>
      {name || `#${id}`}
    </Link>
  );
}

/* tabs = [{ value, label, count? }] */
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="admin-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          className={`admin-tab${value === t.value ? " active" : ""}`}
          onClick={() => onChange(t.value)}
        >
          {t.label}
          {t.count != null && t.count > 0 && <span className="admin-tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pages, count, onPage }) {
  return (
    <div className="admin-pagination">
      <span>
        Page {page} of {pages} · {count.toLocaleString()} total
      </span>
      <div className="admin-pagination-controls">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <i className="bi bi-chevron-left" /> Prev
        </button>
        <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next <i className="bi bi-chevron-right" />
        </button>
      </div>
    </div>
  );
}

/*
  cols = [{ h: "Header", r: (row) => <jsx/>, num?: true }]
*/
export function MiniTable({ cols, rows, empty = "Nothing to show", rowKey, rowClass }) {
  return (
    <div className="admin-table-scroll">
      <table className="admin-table">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.h} className={c.num ? "num" : ""}>
                {c.h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={cols.length}>
                <div className="admin-empty">
                  <i className="bi bi-inbox" />
                  {empty}
                </div>
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={rowKey ? rowKey(r) : i} className={rowClass ? rowClass(r) : ""}>
                {cols.map((c) => (
                  <td key={c.h} className={c.num ? "num" : ""}>
                    {c.r(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/*
  fields = [{
    name, label,
    required?, placeholder?, multiline?,
    options?: [{ value, label }]   -> renders a <select> (first option is the default)
    defaultValue?,
    secret?: true                  -> password input with a Show/Hide toggle
    generate?: true                -> adds a "Generate" button (random strong password, revealed)
    inputMode?                     -> e.g. "decimal"
  }]
  onConfirm(values) may throw / reject — the message is shown in the dialog.
*/
export function ActionModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  danger = false,
  fields = [],
  onConfirm,
  onClose,
}) {
  const [values, setValues] = useState({});
  const [revealed, setRevealed] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      const defaults = {};
      fields.forEach((f) => {
        if (f.defaultValue != null) defaults[f.name] = f.defaultValue;
        else if (f.options?.length) defaults[f.name] = f.options[0].value;
      });
      setValues(defaults);
      setRevealed({});
      setError("");
      setBusy(false);
    }
    // only reset when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));
  const missing = fields.some((f) => f.required && !String(values[f.name] ?? "").trim());

  async function submit(e) {
    e.preventDefault();
    if (missing || busy) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm(values);
      onClose();
    } catch (err) {
      setError(err?.message || "Action failed.");
      setBusy(false);
    }
  }

  return (
    <div
      className="admin-modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <form className="admin-modal" onSubmit={submit}>
        <div className="admin-modal-title">{title}</div>
        {description && <div className="admin-modal-desc">{description}</div>}

        {fields.map((f, idx) => (
          <div key={f.name} className="admin-modal-field">
            <div className="admin-modal-label-row">
              <label htmlFor={`am-${f.name}`}>
                {f.label}
                {f.required && <em> *</em>}
              </label>
              <span style={{ display: "inline-flex", gap: 10 }}>
                {f.generate && (
                  <button
                    type="button"
                    className="admin-linkbtn"
                    onClick={() => {
                      set(f.name, generatePassword());
                      setRevealed((r) => ({ ...r, [f.name]: true }));
                    }}
                  >
                    Generate
                  </button>
                )}
                {f.secret && (
                  <button
                    type="button"
                    className="admin-linkbtn"
                    onClick={() => setRevealed((r) => ({ ...r, [f.name]: !r[f.name] }))}
                  >
                    {revealed[f.name] ? "Hide" : "Show"}
                  </button>
                )}
              </span>
            </div>

            {f.options ? (
              <select
                id={`am-${f.name}`}
                value={values[f.name] ?? ""}
                onChange={(e) => set(f.name, e.target.value)}
              >
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.multiline ? (
              <textarea
                id={`am-${f.name}`}
                rows={3}
                value={values[f.name] || ""}
                placeholder={f.placeholder}
                onChange={(e) => set(f.name, e.target.value)}
                autoFocus={idx === 0}
              />
            ) : (
              <input
                id={`am-${f.name}`}
                type={f.secret && !revealed[f.name] ? "password" : "text"}
                inputMode={f.inputMode}
                autoComplete={f.secret ? "new-password" : "off"}
                value={values[f.name] || ""}
                placeholder={f.placeholder}
                onChange={(e) => set(f.name, e.target.value)}
                autoFocus={idx === 0}
              />
            )}
          </div>
        ))}

        {error && <div className="admin-modal-error">{error}</div>}

        <div className="admin-modal-actions">
          <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className={`admin-btn ${danger ? "admin-btn-danger" : "admin-btn-primary"}`}
            disabled={missing || busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}