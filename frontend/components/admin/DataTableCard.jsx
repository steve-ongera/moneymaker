// components/admin/DataTableCard.jsx
import { useState } from "react";
import { MiniTable } from "./AdminUi.jsx";
import { cellText, exportExcel, exportPdf } from "../../utils/exportTable.js";

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/*
  columns: [{ h, v: (row) => rawValue, f?: (raw) => text, num?: bool, r?: (row) => <jsx/> }]
    v  -> raw value (Excel)           f -> text for PDF and for the on-screen cell
    r  -> optional custom on-screen cell (does not affect the downloads)
*/
export default function DataTableCard({ title, meta, columns, rows, rowKey, empty, subtitle }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const display = columns.map((c) => ({
    h: c.h,
    num: c.num,
    r: c.r || ((row) => cellText(c, row)),
  }));

  const run = async (kind) => {
    setBusy(kind);
    setError("");
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `betpesa-${slug(title)}-${stamp}`;
    try {
      if (kind === "xlsx") await exportExcel(fileName, [{ name: title, columns, rows }]);
      else await exportPdf({ fileName, title, subtitle: subtitle || meta || "", sections: [{ title, columns, rows }] });
    } catch (e) {
      setError(e?.message || "Download failed — is `npm i xlsx jspdf jspdf-autotable` done?");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="admin-panel">
      <div className="admin-panel-header">
        <span className="admin-panel-title">{title}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {meta && <span className="admin-panel-meta">{meta}</span>}
          <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" disabled={!rows.length || !!busy} onClick={() => run("xlsx")} title="Download as Excel">
            <i className="bi bi-file-earmark-excel" /> {busy === "xlsx" ? "…" : "Excel"}
          </button>
          <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" disabled={!rows.length || !!busy} onClick={() => run("pdf")} title="Download as PDF">
            <i className="bi bi-file-earmark-pdf" /> {busy === "pdf" ? "…" : "PDF"}
          </button>
        </span>
      </div>
      {error && <div className="admin-modal-error" style={{ margin: 8 }}>{error}</div>}
      <div className="admin-dt-body">
        <MiniTable cols={display} rows={rows} rowKey={rowKey} empty={empty || "No data in this period"} />
      </div>
    </div>
  );
}