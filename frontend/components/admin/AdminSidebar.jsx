// components/admin/AdminSidebar.jsx
import { NavLink } from "react-router-dom";

const mainLinks = [
  { to: "/admin", label: "Dashboard", end: true, icon: "bi-speedometer2" },
  { to: "/admin/live", label: "Live Round", icon: "bi-broadcast" },
  { to: "/admin/rounds", label: "Round History", icon: "bi-clock-history" },
];

const managementLinks = [
  { to: "/admin/users", label: "Users", icon: "bi-people" },
  { to: "/admin/transactions", label: "Transactions", icon: "bi-receipt" },
];

function NavLinkItem({ link, onClick }) {
  return (
    <NavLink
      to={link.to}
      end={link.end}
      title={link.label}
      className={({ isActive }) => `admin-sidebar-link${isActive ? " active" : ""}`}
      onClick={onClick}
    >
      <i className={`bi ${link.icon}`} />
      <span>{link.label}</span>
    </NavLink>
  );
}

function NavSection({ title, links, onLinkClick }) {
  return (
    <div className="admin-sidebar-section">
      <div className="admin-sidebar-section-title">{title}</div>
      <nav className="admin-sidebar-nav">
        {links.map((link) => (
          <NavLinkItem key={link.to} link={link} onClick={onLinkClick} />
        ))}
      </nav>
    </div>
  );
}

export default function AdminSidebar({ isOpen, isMobile, onClose }) {
  // On mobile the sidebar is a drawer: close it after navigating
  const handleLinkClick = () => {
    if (isMobile) onClose();
  };

  return (
    <>
      <div
        className={`admin-sidebar-overlay${isOpen ? " active" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className={`admin-sidebar${isOpen ? " open" : ""}`}>
        <div className="admin-sidebar-brand">
          <span className="admin-brand-mark">B</span>
          <div className="admin-brand-text">
            Betpesa <span>Admin</span>
          </div>
          <button
            type="button"
            className="admin-sidebar-close"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>

        <div className="admin-sidebar-content">
          <NavSection title="Main" links={mainLinks} onLinkClick={handleLinkClick} />
          <NavSection title="Management" links={managementLinks} onLinkClick={handleLinkClick} />
        </div>

        <div className="admin-sidebar-footer">
          <span className="admin-footer-text">Betpesa Admin</span>
          <span className="admin-badge admin-badge-accent">v2.0.0</span>
        </div>
      </aside>
    </>
  );
}