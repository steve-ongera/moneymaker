// utils/exportTable.js
//
// npm i xlsx jspdf jspdf-autotable
//
// Both libraries are imported lazily, so they only download when someone clicks a
// download button — the admin bundle stays small.
//
// A column looks like:
//   { h: "Revenue", v: (row) => row.revenue, f?: (value) => "KES 1,200.00", num?: true, r?: (row) => <jsx/> }
//   v = raw value (used for Excel)   f = text formatter (used for PDF and the on-screen table)

const defaultText = (v) => {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return String(v);
};

export const cellText = (col, row) => {
  const v = col.v(row);
  return col.f ? col.f(v) : defaultText(v);
};

const safeSheetName = (name, taken) => {
  let base = String(name).replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
  let out = base;
  let i = 2;
  while (taken.has(out.toLowerCase())) {
    const suffix = ` ${i++}`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  taken.add(out.toLowerCase());
  return out;
};

/** sheets = [{ name, columns, rows }] -> one .xlsx file, one sheet per table */
export async function exportExcel(fileName, sheets) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const taken = new Set();

  sheets.forEach(({ name, title, columns, rows }) => {
    const head = columns.map((c) => c.h);
    const body = rows.map((row) => columns.map((c) => c.v(row) ?? ""));
    const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
    ws["!cols"] = columns.map((c, i) => {
      const longest = Math.max(c.h.length, ...body.slice(0, 200).map((r) => String(r[i] ?? "").length));
      return { wch: Math.min(42, longest + 2) };
    });
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(name || title, taken));
  });

  XLSX.writeFile(wb, `${fileName}.xlsx`);
}

/** sections = [{ title, columns, rows }] -> one landscape A4 .pdf with a table per section */
export async function exportPdf({ fileName, title, subtitle, sections }) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageH = doc.internal.pageSize.getHeight();
  let y = 42;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, y);
  y += 16;
  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(subtitle, 40, y);
    y += 8;
  }
  y += 14;

  sections.forEach((s) => {
    if (y > pageH - 110) {
      doc.addPage();
      y = 42;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(s.title, 40, y);

    autoTable(doc, {
      startY: y + 8,
      head: [s.columns.map((c) => c.h)],
      body: s.rows.map((row) => s.columns.map((c) => cellText(c, row))),
      styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(
        s.columns.map((c, i) => [i, { halign: c.num ? "right" : "left" }])
      ),
      margin: { left: 40, right: 40 },
    });
    y = doc.lastAutoTable.finalY + 26;
  });

  // footer with page numbers
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() - 40, pageH - 20, { align: "right" });
  }

  doc.save(`${fileName}.pdf`);
}