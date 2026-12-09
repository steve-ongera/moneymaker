// components/admin/AdminNavbar.jsx
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { adminLogout, adminTokenStore } from "../../services/adminClient.js";

// `to` makes an entry searchable in the "Jump to page" box (dynamic routes have none)
const PAGE_TITLES = [
  { match: (p) => p === "/admin" || p === "/admin/", title: "Dashboard", to: "/admin", icon: "bi-speedometer2" },
  { match: (p) => p.startsWith("/admin/live"), title: "Live Round", to: "/admin/live", icon: "bi-broadcast" },
  { match: (p) => p.startsWith("/admin/rounds"), title: "Round History", to: "/admin/rounds", icon: "bi-clock-history" },
  { match: (p) => p.startsWith("/admin/reports"), title: "Reports", to: "/admin/reports", icon: "bi-bar-chart-line" },
  { match: (p) => p.startsWith("/admin/analytics"), title: "Analytics" },
  { match: (p) => /^\/admin\/users\/\d+/.test(p), title: "User detail" },
  { match: (p) => p.startsWith("/admin/users"), title: "Users", to: "/admin/users", icon: "bi-people" },
  { match: (p) => p.startsWith("/admin/transactions"), title: "Transactions", to: "/admin/transactions", icon: "bi-receipt" },
  { match: (p) => p.startsWith("/admin/withdrawals"), title: "Withdrawals", to: "/admin/withdrawals", icon: "bi-box-arrow-up-right" },
  { match: (p) => p.startsWith("/admin/deposits"), title: "Deposits", to: "/admin/deposits", icon: "bi-box-arrow-in-down-left" },
  { match: (p) => p.startsWith("/admin/bets"), title: "All Bets", to: "/admin/bets", icon: "bi-dice-5" },
  { match: (p) => p.startsWith("/admin/risk"), title: "Risk", to: "/admin/risk", icon: "bi-shield-exclamation" },
  { match: (p) => p.startsWith("/admin/audit"), title: "Audit Log", to: "/admin/audit", icon: "bi-journal-text" },
];

const SEARCHABLE = PAGE_TITLES.filter((t) => t.to);

// The results list stays hidden until the user has typed at least this many characters
const MIN_SEARCH_CHARS = 2;

const THEME_KEY = "admin-theme";

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* storage unavailable */
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function initialsOf(name) {
  const parts = String(name || "A").trim().split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : String(name || "A").slice(0, 2);
  return letters.toUpperCase();
}

export default function AdminNavbar({ onToggleSidebar, isSidebarOpen }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const admin = adminTokenStore.getAdmin();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const [theme, setTheme] = useState(getInitialTheme);

  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const searchRef = useRef(null);

  const pageTitle = PAGE_TITLES.find((t) => t.match(pathname))?.title || "Admin";
  const displayName = admin?.username || admin?.email || "Admin";
  const role = admin?.is_superuser ? "Super admin" : "Administrator";
  const initials = initialsOf(displayName);

  // apply the theme to <html> (scoped attribute so the public site is unaffected)
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-admin-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    return () => document.documentElement.removeAttribute("data-admin-theme");
  }, []);

  // Only search once enough characters are typed. Every word typed must match
  // (so "round hist" finds "Round History").
  const trimmed = query.trim();
  const canSearch = trimmed.length >= MIN_SEARCH_CHARS;

  const results = useMemo(() => {
    if (!canSearch) return [];
    const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    return SEARCHABLE.filter((t) => {
      const title = t.title.toLowerCase();
      return words.every((w) => title.includes(w));
    });
  }, [trimmed, canSearch]);

  const showMenu = searchOpen && canSearch;

  // close menus when the page changes
  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
    setQuery("");
  }, [pathname]);

  // close on outside click / Escape
  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const onDown = (e) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
      if (searchOpen && searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, searchOpen]);

  function handleLogout() {
    setMenuOpen(false);
    adminLogout();
    navigate("/admin/login", { replace: true });
  }

  function goTo(item) {
    if (!item) return;
    setSearchOpen(false);
    setQuery("");
    navigate(item.to);
  }

  function onSearchKey(e) {
    if (!canSearch) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSearchOpen(true);
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      goTo(results[activeIdx]);
    }
  }

  const isDark = theme === "dark";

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

      {/* Jump-to-page search: centred; the list appears only after MIN_SEARCH_CHARS characters */}
      <div className="admin-navbar-search" ref={searchRef}>
        <i className="bi bi-search" />
        <input
          type="search"
          value={query}
          placeholder="Jump to page…"
          aria-label="Jump to page"
          aria-expanded={showMenu}
          aria-controls="admin-search-results"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIdx(0);
            setSearchOpen(true);
          }}
          onKeyDown={onSearchKey}
        />
        {showMenu && (
          <div className="admin-search-menu" id="admin-search-results" role="listbox">
            {results.length === 0 ? (
              <div className="admin-search-empty">No matching pages</div>
            ) : (
              <>
                <div className="admin-search-hint">Pages</div>
                {results.map((r, i) => (
                  <button
                    key={r.to}
                    type="button"
                    role="option"
                    aria-selected={i === activeIdx}
                    className={`admin-search-item${i === activeIdx ? " active" : ""}`}
                    onMouseEnter={() => setActiveIdx(i)}
                    onClick={() => goTo(r)}
                  >
                    <i className={`bi ${r.icon}`} />
                    {r.title}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      <div className="admin-navbar-user">
        <button
          type="button"
          className="admin-navbar-iconbtn"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          title={isDark ? "Switch to light theme" : "Switch to dark theme"}
        >
          <i className={`bi ${isDark ? "bi-sun" : "bi-moon-stars"}`} />
        </button>

        <div className="admin-profile" ref={menuRef}>
          <button
            type="button"
            className={`admin-profile-btn${menuOpen ? " open" : ""}`}
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <span className="admin-profile-avatar">
              {initials}
              <span className="admin-profile-status" />
            </span>
            <span className="admin-navbar-user-info">
              <span className="admin-navbar-user-name">{displayName}</span>
              <span className="admin-navbar-user-role">{role}</span>
            </span>
            <i className="bi bi-chevron-down admin-profile-caret" />
          </button>

          {menuOpen && (
            <div className="admin-profile-menu" role="menu">
              <div className="admin-profile-card">
                <span className="admin-profile-avatar lg">{initials}</span>
                <div className="admin-profile-card-info">
                  <div className="admin-profile-menu-name">{displayName}</div>
                  {admin?.email && <div className="admin-profile-menu-sub">{admin.email}</div>}
                  <span className="admin-badge admin-badge-accent admin-profile-role">
                    <i className="bi bi-shield-check" /> {role}
                  </span>
                </div>
              </div>

              <div className="admin-profile-menu-list">
                <button type="button" role="menuitem" className="admin-profile-menu-item danger" onClick={handleLogout}>
                  <i className="bi bi-box-arrow-right" /> Log out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}