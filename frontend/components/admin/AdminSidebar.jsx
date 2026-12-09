// components/admin/AdminSidebar.jsx
import { useState } from "react";
import { NavLink } from "react-router-dom";
import logo from "../../src/assets/betpesa-logo.png";

const mainLinks = [
  { to: "/admin", label: "Dashboard", end: true, icon: "bi-speedometer2" },
  { to: "/admin/live", label: "Live Round", icon: "bi-broadcast" },
  { to: "/admin/rounds", label: "Round History", icon: "bi-clock-history" },
  { to: "/admin/reports", label: "Reports", icon: "bi-bar-chart-line" },
];

const financeLinks = [
  { to: "/admin/withdrawals", label: "Withdrawals", icon: "bi-box-arrow-up-right" },
  { to: "/admin/deposits", label: "Deposits", icon: "bi-box-arrow-in-down-left" },
  { to: "/admin/transactions", label: "Transactions", icon: "bi-receipt" },
];

const playerLinks = [
  { to: "/admin/users", label: "Users", icon: "bi-people" },
  { to: "/admin/bets", label: "All Bets", icon: "bi-dice-5" },
];

const securityLinks = [
  { to: "/admin/risk", label: "Risk", icon: "bi-shield-exclamation" },
  { to: "/admin/audit", label: "Audit Log", icon: "bi-journal-text" },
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
  // If the logo can't be loaded, fall back to a text brand instead of a broken image
  const [logoFailed, setLogoFailed] = useState(false);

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
          {logoFailed ? (
            <>
              <span className="admin-brand-mark">B</span>
              <div className="admin-brand-text">
                Betpesa <span>Admin</span>
              </div>
            </>
          ) : (
            <img
              src={logo}
              alt="Betpesa Admin"
              className="admin-brand-logo"
              onError={() => setLogoFailed(true)}
            />
          )}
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
          <NavSection title="Finance" links={financeLinks} onLinkClick={handleLinkClick} />
          <NavSection title="Players" links={playerLinks} onLinkClick={handleLinkClick} />
          <NavSection title="Risk & Security" links={securityLinks} onLinkClick={handleLinkClick} />
        </div>

        <div className="admin-sidebar-footer">
          <span className="admin-footer-text">Betpesa Admin</span>
          <span className="admin-badge admin-badge-accent">v2.0.0</span>
        </div>
      </aside>
    </>
  );
}