// pages/admin/AdminAuditLog.jsx
import { useCallback, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getAdminAudit } from "../../services/adminClient.js";
import { usePolling, useDebounced } from "../../hooks/adminHooks.js";
import { Kpi, KpiStrip, MiniTable, Pagination, Tabs, UserLink } from "../../components/admin/AdminUi.jsx";
import { fmt0, fmtDateTime, timeAgo } from "../../utils/adminFormat.js";

const POLL_MS = 8000;

const TABS = [
  { value: "admin", label: "Admin activity" },
  { value: "security", label: "Security" },
  { value: "player", label: "Player activity" },
  { value: "all", label: "Everything" },
];

const SEVERITY_BADGE = {
  danger: "admin-badge-negative",
  warn: "admin-badge-warning",
  info: "",
};

const metaText = (meta) =>
  Object.entries(meta || {})
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
    .join(" · ");

export default function AdminAuditLog() {
  const [params, setParams] = useSearchParams();
  const userId = params.get("user") || "";
  const [scope, setScope] = useState(params.get("scope") || "admin");
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [ip, setIp] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await getAdminAudit({
        scope,
        search,
        user_id: userId,
        ip,
        date_from: dateFrom,
        date_to: dateTo,
        page,
      });
      if (n !== seq.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load audit log.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [scope, search, userId, ip, dateFrom, dateTo, page]);

  usePolling(load, POLL_MS);

  const s = data?.summary;
  const rows = data?.results ?? [];
  const resetPage = (fn) => (v) => {
    fn(v);
    setPage(1);
  };

  const clearUser = () => {
    const next = new URLSearchParams(params);
    next.delete("user");
    setParams(next, { replace: true });
    setPage(1);
  };

  const cols = [
    { h: "Time", r: (a) => <span title={fmtDateTime(a.created_at)}>{timeAgo(a.created_at)} ago</span> },
    { h: "Who", r: (a) => (a.user_id ? <UserLink id={a.user_id} name={a.who} /> : <span className="muted">{a.who}</span>) },
    {
      h: "Action",
      r: (a) => (
        <span className={`admin-badge ${SEVERITY_BADGE[a.severity] || ""}`}>
          {a.severity === "danger" && <i className="bi bi-exclamation-triangle" />} {a.action}
        </span>
      ),
    },
    {
      h: "Details",
      r: (a) => (
        <span className="admin-cell-trunc" title={metaText(a.meta)}>
          {metaText(a.meta) || <span className="muted">—</span>}
        </span>
      ),
    },
    {
      h: "IP address",
      r: (a) =>
        a.ip ? (
          <button type="button" className="admin-mono admin-linkbtn" title="Filter by this IP" onClick={() => resetPage(setIp)(a.ip)}>
            {a.ip}
          </button>
        ) : (
          <span className="muted">—</span>
        ),
    },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Audit log</h1>
          <p className="admin-page-subtitle">Who did what, when and from where — admin actions and security events first</p>
        </div>
        <span className="admin-badge admin-badge-accent">
          <span className="admin-live-dot" /> Live
        </span>
      </div>

      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}

      <KpiStrip>
        <Kpi label="Failed logins · 24h" value={fmt0(s?.failed_logins_24h)} tone={s?.failed_logins_24h ? "negative" : undefined} sub="password or OTP" />
        <Kpi label="Admin logins · 24h" value={fmt0(s?.admin_logins_24h)} />
        <Kpi label="Admin IPs · 7d" value={fmt0(s?.admin_ips_7d)} sub="distinct addresses" />
        <Kpi label="Admin actions · 24h" value={fmt0(s?.admin_actions_24h)} />
        <Kpi label="Sensitive · 24h" value={fmt0(s?.sensitive_24h)} tone={s?.sensitive_24h ? "warning" : undefined} sub="money, freezes, engine" />
      </KpiStrip>

      <div className="admin-table-container">
        <Tabs tabs={TABS} value={scope} onChange={resetPage(setScope)} />
        <div className="admin-toolbar">
          <input
            type="search"
            placeholder="Search action or username…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <input type="date" value={dateFrom} onChange={(e) => resetPage(setDateFrom)(e.target.value)} aria-label="From date" />
          <input type="date" value={dateTo} onChange={(e) => resetPage(setDateTo)(e.target.value)} aria-label="To date" />
          {ip && (
            <button type="button" className="admin-chip active" onClick={() => resetPage(setIp)("")}>
              IP {ip} <i className="bi bi-x" />
            </button>
          )}
          {userId && (
            <button type="button" className="admin-chip active" onClick={clearUser}>
              User #{userId} <i className="bi bi-x" />
            </button>
          )}
          <div className="admin-toolbar-count">{data ? `${data.count.toLocaleString()} events` : ""}</div>
        </div>

        {loading ? (
          <div className="admin-empty">Loading…</div>
        ) : (
          <MiniTable
            cols={cols}
            rows={rows}
            rowKey={(a) => a.id}
            rowClass={(a) => (a.severity === "danger" ? "row-danger" : a.severity === "warn" ? "row-warn" : "")}
            empty="No events match these filters"
          />
        )}
        {data && <Pagination page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <p className="admin-note">
        Red rows are failed logins, frozen accounts, rejected withdrawals and crash-point overrides. Several failed
        logins from one IP, or an admin login from an address you don't recognise, deserve a look — click an IP to see
        everything it did. <Link className="admin-link" to="/admin/risk">Open the risk page →</Link>
      </p>
    </div>
  );
}
