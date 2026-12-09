import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import Sidebar from "./components/Sidebar.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Aviator from "./pages/Aviator.jsx";
import Wallet from "./pages/Wallet.jsx";
import Transactions from "./pages/Transactions.jsx";
import BettingHistory from "./pages/BettingHistory.jsx";
import Profile from "./pages/Profile.jsx";
import Terms from "./pages/Terms.jsx";
import NotFound from "./pages/NotFound.jsx";

import AdminLayout from "./layouts/AdminLayout.jsx";
import AdminProtectedRoute from "./components/admin/AdminProtectedRoute.jsx";
import AdminLogin from "./pages/admin/AdminLogin.jsx";
import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import AdminUsers from "./pages/admin/AdminUsers.jsx";
import AdminTransactions from "./pages/admin/AdminTransactions.jsx";
import AdminLiveRound from "./pages/admin/AdminLiveRound.jsx";
import AdminRoundHistory from "./pages/admin/AdminRoundHistory.jsx";
import AdminReports from "./pages/admin/AdminReports.jsx";
import AdminWithdrawals from "./pages/admin/AdminWithdrawals.jsx";
import AdminDeposits from "./pages/admin/AdminDeposits.jsx";
import AdminUserDetail from "./pages/admin/AdminUserDetail.jsx";
import AdminAuditLog from "./pages/admin/AdminAuditLog.jsx";
import AdminRisk from "./pages/admin/AdminRisk.jsx";
import AdminBets from "./pages/admin/AdminBets.jsx";
import AdminAnalytics from "./pages/admin/AdminAnalytics.jsx";
import { usePageTracking } from "./hooks/usePageTracking.js";
import "./styles/admin.css";

// Only these pages show the navbar + sidebar. Everything else
// (/login, /register, /forgot-password and any unknown URL -> 404)
// renders full-screen.
const CHROME_PATHS = [
  "/",
  "/play",
  "/wallet",
  "/transactions",
  "/history",
  "/profile",
  "/terms",
];

function PlayerApp() {
  const { pathname } = useLocation();
  usePageTracking(); // anonymous page-view beacon for Admin > Analytics (admin routes never reach here)
  // ignore a trailing slash, e.g. "/wallet/" -> "/wallet"
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const showChrome = CHROME_PATHS.includes(path);

  return (
    <div className="app-shell">
      {showChrome && <Navbar />}
      <div className="app-body">
        {showChrome && <Sidebar />}
        <main className="app-content">
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/play" element={<ProtectedRoute><Aviator /></ProtectedRoute>} />
            <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
            <Route path="/transactions" element={<ProtectedRoute><Transactions /></ProtectedRoute>} />
            <Route path="/history" element={<ProtectedRoute><BettingHistory /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* ---------- Admin (own layout, own auth) ---------- */}
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminLayout />
          </AdminProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="live" element={<AdminLiveRound />} />
        <Route path="rounds" element={<AdminRoundHistory />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="analytics" element={<AdminAnalytics />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="users/:id" element={<AdminUserDetail />} />
        <Route path="transactions" element={<AdminTransactions />} />
        <Route path="withdrawals" element={<AdminWithdrawals />} />
        <Route path="deposits" element={<AdminDeposits />} />
        <Route path="bets" element={<AdminBets />} />
        <Route path="risk" element={<AdminRisk />} />
        <Route path="audit" element={<AdminAuditLog />} />
      </Route>

      {/* ---------- Player-facing app ---------- */}
      <Route path="/*" element={<PlayerApp />} />
    </Routes>
  );
}