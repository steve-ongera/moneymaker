// components/admin/AdminNavbar.jsx
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { adminLogout, adminTokenStore } from "../../services/adminClient.js";

const PAGE_TITLES = [
  { match: (p) => p === "/admin" || p === "/admin/", title: "Dashboard" },
  { match: (p) => p.startsWith("/admin/live"), title: "Live Round" },
  { match: (p) => p.startsWith("/admin/rounds"), title: "Round History" },
  { match: (p) => p.startsWith("/admin/reports"), title: "Reports" },
  { match: (p) => /^\/admin\/users\/\d+/.test(p), title: "User detail" },
  { match: (p) => p.startsWith("/admin/users"), title: "Users" },
  { match: (p) => p.startsWith("/admin/transactions"), title: "Transactions" },
  { match: (p) => p.startsWith("/admin/withdrawals"), title: "Withdrawals" },
  { match: (p) => p.startsWith("/admin/deposits"), title: "Deposits" },
  { match: (p) => p.startsWith("/admin/bets"), title: "All Bets" },
  { match: (p) => p.startsWith("/admin/risk"), title: "Risk" },
  { match: (p) => p.startsWith("/admin/audit"), title: "Audit Log" },
];

export default function AdminNavbar({ onToggleSidebar, isSidebarOpen }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const admin = adminTokenStore.getAdmin();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const pageTitle = PAGE_TITLES.find((t) => t.match(pathname))?.title || "Admin";
  const displayName = admin?.username || admin?.email || "Admin";
  const role = admin?.is_superuser ? "Super admin" : "Administrator";

  // close the menu when the page changes
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // close on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function handleLogout() {
    setMenuOpen(false);
    adminLogout();
    navigate("/admin/login", { replace: true });
  }

  return (
    <header className="admin-navbar">
      <div className="admin-navbar-left">
        <button
          type="button"
          className="admin-navbar-toggle"
          onClick={onToggleSidebar}
          aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          <i className="bi bi-list" />
        </button>
        <div className="admin-navbar-crumbs">
          <span>Admin</span>
          <i className="bi bi-chevron-right" />
          <span className="admin-navbar-title">{pageTitle}</span>
        </div>
      </div>

      <div className="admin-navbar-user">
        <div className="admin-profile" ref={menuRef}>
          <button
            type="button"
            className={`admin-profile-btn${menuOpen ? " open" : ""}`}
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <span className="admin-profile-icon">
              <i className="bi bi-person-circle" />
            </span>
            <span className="admin-navbar-user-info">
              <span className="admin-navbar-user-name">{displayName}</span>
              <span className="admin-navbar-user-role">{role}</span>
            </span>
            <i className="bi bi-chevron-down admin-profile-caret" />
          </button>

          {menuOpen && (
            <div className="admin-profile-menu" role="menu">
              <div className="admin-profile-menu-head">
                <div className="admin-profile-menu-name">{displayName}</div>
                {admin?.email && <div className="admin-profile-menu-sub">{admin.email}</div>}
                <div className="admin-profile-menu-sub">{role}</div>
              </div>
              <button type="button" role="menuitem" className="admin-profile-menu-item danger" onClick={handleLogout}>
                <i className="bi bi-box-arrow-right" /> Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}