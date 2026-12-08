// layouts/AdminLayout.jsx
import { useState, useEffect, useCallback } from "react";
import { Outlet } from "react-router-dom";
import AdminNavbar from "../components/admin/AdminNavbar.jsx";
import AdminSidebar from "../components/admin/AdminSidebar.jsx";

const MOBILE_BP = 768;
const COLLAPSE_KEY = "admin.sidebar.collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

export default function AdminLayout() {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= MOBILE_BP);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false); // mobile drawer
  const [isCollapsed, setIsCollapsed] = useState(readCollapsed); // desktop icon rail

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth <= MOBILE_BP;
      setIsMobile(mobile);
      if (!mobile) setIsDrawerOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Lock body scroll + close on Escape while the drawer is open
  useEffect(() => {
    document.body.classList.toggle("sidebar-open", isMobile && isDrawerOpen);
    if (!isDrawerOpen) return;
    const onKey = (e) => e.key === "Escape" && setIsDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("sidebar-open");
    };
  }, [isDrawerOpen, isMobile]);

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setIsDrawerOpen((v) => !v);
    } else {
      setIsCollapsed((v) => {
        const next = !v;
        try {
          localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
        } catch {
          /* ignore */
        }
        return next;
      });
    }
  }, [isMobile]);

  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

  return (
    <div className={`admin-shell${isCollapsed && !isMobile ? " sidebar-collapsed" : ""}`}>
      <AdminSidebar
        isOpen={isDrawerOpen}
        isMobile={isMobile}
        collapsed={isCollapsed && !isMobile}
        onClose={closeDrawer}
      />
      <div className="admin-main">
        <AdminNavbar
          onToggleSidebar={toggleSidebar}
          isSidebarOpen={isMobile ? isDrawerOpen : !isCollapsed}
        />
        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}