// pages/admin/AdminUsers.jsx
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  getAdminUsers,
  actionAdminUser,
  changeAdminUserPassword,
  adjustAdminUserWallet,
} from "../../services/adminClient.js";
import { usePolling, useDebounced } from "../../hooks/adminHooks.js";
import { ActionModal, MiniTable, Pagination } from "../../components/admin/AdminUi.jsx";
import { fmt, fmtDateTime, num } from "../../utils/adminFormat.js";

const POLL_MS = 15000;
const PAGE_SIZE = 25; // matches AdminPagination.page_size on the backend

const AVATAR_COLORS = ["#2563eb", "#059669", "#d97706", "#dc2626", "#7c3aed", "#db2777", "#0d9488", "#ea580c", "#4f46e5", "#0891b2"];
const avatarColor = (name = "") => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

export default function AdminUsers() {
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [page, setPage] = useState(1);

  const [results, setResults] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null); // { type: "deactivate" | "activate" | "password" | "wallet", user }
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const data = await getAdminUsers({ page, search });
      if (n !== seq.current) return;
      setResults(data.results);
      setCount(data.count);
      setError("");
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load users.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [page, search]);

  usePolling(load, POLL_MS);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const target = modal?.user;

  const deactivate = async (v) => {
    await actionAdminUser(target.id, { action: "freeze", reason: v.reason });
    setNotice(`${target.username} deactivated — they can no longer sign in.`);
    load();
  };

  const activate = async (v) => {
    await actionAdminUser(target.id, { action: "unfreeze", reason: v.reason || "" });
    setNotice(`${target.username} activated.`);
    load();
  };

  const changePassword = async (v) => {
    const res = await changeAdminUserPassword(target.id, v.password);
    setNotice(
      `Password changed for ${target.username}. ${
        res.sessions_revoked ? "Their other sessions were signed out." : "Existing sessions stay valid until their tokens expire."
      }`
    );
  };

  const adjustWallet = async (v) => {
    const res = await adjustAdminUserWallet(target.id, {
      direction: v.direction,
      amount: v.amount,
      reason: v.reason,
    });
    setNotice(`${target.username}: ${res.message} New balance KES ${fmt(res.balance)}.`);
    load();
  };

  const cols = [
    {
      h: "User",
      r: (u) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: avatarColor(u.username),
              color: "#fff",
              display: "inline-grid",
              placeItems: "center",
              fontWeight: 700,
              fontSize: "0.65rem",
              flexShrink: 0,
            }}
          >
            {(u.username || "U").charAt(0).toUpperCase()}
          </span>
          <Link className="admin-link" to={`/admin/users/${u.id}`}>
            {u.username}
          </Link>
          {u.is_staff && (
            <span className="admin-badge admin-badge-accent">
              <i className="bi bi-shield-check" /> Staff
            </span>
          )}
        </span>
      ),
    },
    { h: "Phone", r: (u) => (u.phone_number ? <a href={`tel:${u.phone_number}`}>{u.phone_number}</a> : <span className="muted">—</span>) },
    { h: "Email", r: (u) => (u.email ? <a href={`mailto:${u.email}`}>{u.email}</a> : <span className="muted">—</span>) },
    { h: "Wallet", num: true, r: (u) => <strong className={num(u.wallet_balance) > 0 ? "positive" : ""}>{fmt(u.wallet_balance)}</strong> },
    {
      h: "Status",
      r: (u) => (
        <span style={{ display: "inline-flex", gap: 4 }}>
          <span className={`admin-badge ${u.is_active ? "admin-badge-positive" : "admin-badge-negative"}`}>
            {u.is_active ? "Active" : "Deactivated"}
          </span>
          <span className={`admin-badge ${u.is_verified ? "admin-badge-accent" : ""}`}>{u.is_verified ? "Verified" : "Unverified"}</span>
        </span>
      ),
    },
    { h: "Joined", r: (u) => <span className="muted">{fmtDateTime(u.date_joined)}</span> },
    {
      h: "Actions",
      r: (u) => (
        <span className="admin-actions">
          <Link className="admin-icon-action" to={`/admin/users/${u.id}`} title="View profile">
            <i className="bi bi-eye" />
          </Link>
          <button type="button" className="admin-icon-action" title="Update wallet" onClick={() => setModal({ type: "wallet", user: u })}>
            <i className="bi bi-wallet2" />
          </button>
          <button type="button" className="admin-icon-action" title="Change password" onClick={() => setModal({ type: "password", user: u })}>
            <i className="bi bi-key" />
          </button>
          {!u.is_staff && (
            <button
              type="button"
              className={`admin-icon-action ${u.is_active ? "danger" : "positive"}`}
              title={u.is_active ? "Deactivate user" : "Activate user"}
              onClick={() => setModal({ type: u.is_active ? "deactivate" : "activate", user: u })}
            >
              <i className={`bi ${u.is_active ? "bi-person-slash" : "bi-person-check"}`} />
            </button>
          )}
        </span>
      ),
    },
  ];

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Users</h1>
          <p className="admin-page-subtitle">Search players, activate or deactivate accounts, reset passwords and adjust wallets</p>
        </div>
        <span className="admin-badge admin-badge-accent">
          <i className="bi bi-people" /> {count.toLocaleString()} users
        </span>
      </div>

      {notice && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-positive)" }}>
          <i className="bi bi-check-circle" style={{ marginRight: 6 }} />
          {notice}
        </div>
      )}
      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}

      <div className="admin-table-container">
        <div className="admin-toolbar">
          <input
            type="search"
            placeholder="Search by username, email or phone…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <div className="admin-toolbar-count">
            Showing {results.length} of {count.toLocaleString()}
          </div>
        </div>

        {loading ? (
          <div className="admin-empty">Loading users…</div>
        ) : (
          <MiniTable
            cols={cols}
            rows={results}
            rowKey={(u) => u.id}
            rowClass={(u) => (u.is_active ? "" : "row-danger")}
            empty="No users found"
          />
        )}
        <Pagination page={Math.min(page, totalPages)} pages={totalPages} count={count} onPage={setPage} />
      </div>

      <p className="admin-note">
        Every action here is admin-only and recorded in the audit log with your name — never the password itself.
        Wallet changes appear in the player's ledger with a reference starting <span className="admin-mono">ADJ:</span>.
      </p>

      {/* Deactivate */}
      <ActionModal
        open={modal?.type === "deactivate"}
        title="Deactivate user"
        description={target ? `${target.username} won't be able to sign in, and their refresh tokens are revoked when token blacklisting is enabled. Their wallet is untouched.` : ""}
        confirmLabel="Deactivate"
        danger
        fields={[{ name: "reason", label: "Reason", required: true, multiline: true, placeholder: "Recorded in the audit log" }]}
        onConfirm={deactivate}
        onClose={() => setModal(null)}
      />

      {/* Activate */}
      <ActionModal
        open={modal?.type === "activate"}
        title="Activate user"
        description={target ? `${target.username} will be able to sign in again.` : ""}
        confirmLabel="Activate"
        fields={[{ name: "reason", label: "Note (optional)" }]}
        onConfirm={activate}
        onClose={() => setModal(null)}
      />

      {/* Change password */}
      <ActionModal
        open={modal?.type === "password"}
        title="Change password"
        description={target ? `Set a new password for ${target.username}. Tell them the new password through a safe channel — you won't be able to see it again.` : ""}
        confirmLabel="Change password"
        danger
        fields={[{ name: "password", label: "New password", required: true, secret: true, generate: true, placeholder: "Min 8 characters, not too common" }]}
        onConfirm={changePassword}
        onClose={() => setModal(null)}
      />

      {/* Update wallet */}
      <ActionModal
        open={modal?.type === "wallet"}
        title="Update wallet"
        description={target ? `${target.username} currently has KES ${fmt(target.wallet_balance)}. A credit adds money the company pays out; a debit removes it. Both are logged.` : ""}
        confirmLabel="Apply change"
        danger
        fields={[
          {
            name: "direction",
            label: "Action",
            options: [
              { value: "credit", label: "Credit (add money)" },
              { value: "debit", label: "Debit (remove money)" },
            ],
          },
          { name: "amount", label: "Amount (KES)", required: true, inputMode: "decimal", placeholder: "e.g. 500" },
          { name: "reason", label: "Reason", required: true, multiline: true, placeholder: "e.g. Compensation for failed deposit #123" },
        ]}
        onConfirm={adjustWallet}
        onClose={() => setModal(null)}
      />
    </div>
  );
}