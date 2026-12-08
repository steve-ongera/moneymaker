// components/admin/AdminNavbar.jsx
import { useLocation, useNavigate } from "react-router-dom";
import { adminLogout, adminTokenStore } from "../../services/adminClient.js";

const PAGE_TITLES = [
  { match: (p) => p === "/admin" || p === "/admin/", title: "Dashboard" },
  { match: (p) => p.startsWith("/admin/live"), title: "Live Round" },
  { match: (p) => p.startsWith("/admin/rounds"), title: "Round History" },
  { match: (p) => p.startsWith("/admin/users"), title: "Users" },
  { match: (p) => p.startsWith("/admin/transactions"), title: "Transactions" },
];

export default function AdminNavbar({ onToggleSidebar, isSidebarOpen }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const admin = adminTokenStore.getAdmin();

  const pageTitle = PAGE_TITLES.find((t) => t.match(pathname))?.title || "Admin";
  const displayName = admin?.username || admin?.email || "Admin";
  const initial = displayName.charAt(0).toUpperCase();

  function handleLogout() {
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
        <div className="admin-navbar-user-info">
          <span className="admin-navbar-user-name">{displayName}</span>
          <span className="admin-navbar-user-role">Administrator</span>
        </div>
        <div className="admin-avatar" title={displayName}>{initial}</div>
        <button
          type="button"
          className="admin-icon-btn"
          onClick={handleLogout}
          aria-label="Logout"
          title="Logout"
        >
          <i className="bi bi-box-arrow-right" />
        </button>
      </div>
    </header>
  );
}