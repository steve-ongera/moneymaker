//components/Navbar.jsx
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { useWallet } from "../hooks/useWallet.js";
import logo from "../src/assets/betpesa-logo.png";

export default function Navbar() {
  const { isAuthenticated, user, logout } = useAuth();
  const wallet = useWallet();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // Desktop dropdown on the game screen
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close on outside click, Escape, or route change
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => setMenuOpen(false), [pathname]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate("/login");
  };

  const openSidebar = () => window.dispatchEvent(new CustomEvent("toggle-sidebar"));

  const balanceText = Number(wallet.balance).toLocaleString(undefined, { minimumFractionDigits: 2 });

  // ---- Game screen (/play): two slim bars, no site navigation ----
  if (isAuthenticated && pathname === "/play") {
    return (
      <header className="game-header">
        <div className="game-topbar">
          <Link to="/" className="game-exit">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Exit Game
          </Link>

          {/* CHANGED: Deposit + Withdraw side by side */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Link to="/wallet?tab=deposit" className="game-deposit">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
              Deposit
            </Link>
            <Link to="/wallet?tab=withdraw" className="game-deposit">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="19" x2="12" y2="5" />
                <polyline points="5 12 12 5 19 12" />
              </svg>
              Withdraw
            </Link>
          </div>
        </div>

        <div className="game-subbar">
          <Link to="/" className="navbar-brand navbar-brand-logo" aria-label="betPesa">
            <img src={logo} alt="betPesa" className="brand-logo" />
          </Link>

          <div className="game-subbar-right">
            <span className="game-balance">
              <strong>{balanceText}</strong> KES
            </span>

            {/* < 1024px: opens the slide-in drawer (unchanged) */}
            <button className="navbar-menu-btn" onClick={openSidebar} aria-label="Open menu">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            {/* >= 1024px: dropdown menu */}
            <div className="game-menu-wrap" ref={menuRef}>
              <button
                className="game-menu-btn"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Open menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>

              {menuOpen && (
                <div className="game-menu" role="menu">
                  <div className="game-menu-user">
                    <span className="game-menu-avatar" aria-hidden="true">
                      {/* Bootstrap Icons: person-circle */}
                      <svg viewBox="0 0 16 16" fill="currentColor">
                        <path d="M11 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0" />
                        <path fillRule="evenodd" d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8m8-7a7 7 0 0 0-5.468 11.37C3.242 11.226 4.805 10 8 10s4.757 1.225 5.468 2.37A7 7 0 0 0 8 1" />
                      </svg>
                    </span>
                    <span className="game-menu-name">{user?.username}</span>
                  </div>

                  {/* CHANGED: Deposit + Withdraw entries */}
                  <Link to="/wallet?tab=deposit" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <polyline points="19 12 12 19 5 12" />
                    </svg>
                    Deposit
                  </Link>
                  <Link to="/wallet?tab=withdraw" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <line x1="12" y1="19" x2="12" y2="5" />
                      <polyline points="5 12 12 5 19 12" />
                    </svg>
                    Withdraw
                  </Link>
                  <Link to="/wallet" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                    Wallet
                  </Link>
                  <Link to="/transactions" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="16" y1="13" x2="8" y2="13" />
                      <line x1="16" y1="17" x2="8" y2="17" />
                    </svg>
                    Transactions
                  </Link>
                  <Link to="/history" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    My Bet History
                  </Link>
                  <Link to="/profile" className="game-menu-link" role="menuitem">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    Profile
                  </Link>
                  <button className="game-menu-link danger" role="menuitem" onClick={handleLogout}>
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
    );
  }

  // ---- Every other page: original navbar + Deposit / Withdraw links ----
  return (
    <nav className="navbar">
      <div className="navbar-left">
        <button
          className="navbar-menu-btn"
          onClick={openSidebar}
          aria-label="Open menu"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="12" x2="21" y2="12"/>
            <line x1="3" y1="6" x2="21" y2="6"/>
            <line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>

        <Link to="/" className="navbar-brand navbar-brand-logo" aria-label="betPesa">
          <img src={logo} alt="betPesa" className="brand-logo" />
        </Link>
      </div>

      {isAuthenticated && (
        <div className="navbar-links">
          <Link to="/play">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
            Play
          </Link>
          {/* CHANGED: Deposit + Withdraw */}
          <Link to="/wallet?tab=deposit">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <polyline points="19 12 12 19 5 12"/>
            </svg>
            Deposit
          </Link>
          <Link to="/wallet?tab=withdraw">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="19" x2="12" y2="5"/>
              <polyline points="5 12 12 5 19 12"/>
            </svg>
            Withdraw
          </Link>
          <Link to="/wallet">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="5" width="20" height="14" rx="2" ry="2"/>
              <line x1="2" y1="10" x2="22" y2="10"/>
            </svg>
            Wallet
          </Link>
          <Link to="/transactions">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
            Transactions
          </Link>
          <Link to="/history">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
            History
          </Link>
          <Link to="/profile">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
              <circle cx="12" cy="7" r="4"/>
            </svg>
            {user?.username}
          </Link>
        </div>
      )}

      <div className="navbar-right">
        {isAuthenticated ? (
          <>
            <span className="navbar-balance">
              <span className="currency">KSh</span> {balanceText}
            </span>
            <button className="btn btn-ghost btn-small navbar-logout-btn" onClick={handleLogout}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              Logout
            </button>
          </>
        ) : (
          <Link to="/login" className="btn btn-primary btn-small">Login</Link>
        )}
      </div>
    </nav>
  );
}