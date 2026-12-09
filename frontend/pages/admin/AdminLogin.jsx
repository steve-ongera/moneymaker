// pages/admin/AdminLogin.jsx
import { useEffect, useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminLoginStep1, adminResendOtp, adminVerifyOtp } from "../../services/adminClient.js";
import logo from "../../src/assets/betpesa-logo.png";

const THEME_KEY = "admin-theme";

// Same rule the navbar uses, so the login screen matches the saved theme
function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* storage unavailable */
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function AdminLogin() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = credentials, 2 = otp
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [loginToken, setLoginToken] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);

  // apply the saved theme to the login screen
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-admin-theme", getInitialTheme());
    return () => document.documentElement.removeAttribute("data-admin-theme");
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  async function handleCredentials(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await adminLoginStep1(email, password);
      setLoginToken(res.login_token);
      setStep(2);
      setResendCooldown(30);
    } catch (err) {
      setError(err.message || "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleOtp(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adminVerifyOtp(loginToken, code);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err.message || "Invalid code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resendCooldown > 0) return;
    setError("");
    try {
      const res = await adminResendOtp(loginToken);
      setLoginToken(res.login_token);
      setResendCooldown(30);
    } catch (err) {
      setError(err.message || "Could not resend code.");
    }
  }

  const togglePasswordVisibility = () => setShowPassword((v) => !v);

  return (
    <div className="admin-auth-screen">
      <div className="admin-auth-card">
        <div className="admin-auth-header">
          <div className="admin-auth-brand">
            {logoFailed ? (
              <>
                Betpesa <span>Admin</span>
              </>
            ) : (
              <img
                src={logo}
                alt="Betpesa"
                className="admin-auth-logo"
                onError={() => setLogoFailed(true)}
              />
            )}
          </div>

          <h1 className="admin-auth-title">
            {step === 1 ? "Welcome Back" : "Verify Your Identity"}
          </h1>
          <p className="admin-auth-subtitle">
            {step === 1
              ? "Sign in to the control panel"
              : `Enter the 6-digit code sent to ${email}`}
          </p>
        </div>

        {error && (
          <div className="admin-auth-error">
            <i className="bi bi-exclamation-circle" /> {error}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleCredentials} className="admin-auth-form">
            <label>
              Email Address
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                autoComplete="username"
                required
                autoFocus
              />
            </label>
            <label>
              Password
              <div className="admin-auth-pass">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="admin-auth-eye"
                  onClick={togglePasswordVisibility}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} />
                </button>
              </div>
            </label>
            <button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <i className="bi bi-arrow-repeat admin-spin" /> Checking…
                </>
              ) : (
                <>
                  Continue <i className="bi bi-arrow-right" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleOtp} className="admin-auth-form">
            <label>
              6-Digit Verification Code
              <input
                className="admin-auth-otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                autoComplete="one-time-code"
                required
                autoFocus
              />
            </label>
            <button type="submit" disabled={loading || code.length !== 6}>
              {loading ? (
                <>
                  <i className="bi bi-arrow-repeat admin-spin" /> Verifying…
                </>
              ) : (
                <>
                  <i className="bi bi-shield-check" /> Verify &amp; Sign In
                </>
              )}
            </button>
            <div className="admin-auth-actions">
              <button
                type="button"
                className="admin-auth-link"
                onClick={handleResend}
                disabled={resendCooldown > 0}
              >
                {resendCooldown > 0 ? (
                  <>
                    <i className="bi bi-clock" /> Resend code ({resendCooldown}s)
                  </>
                ) : (
                  <>
                    <i className="bi bi-arrow-counterclockwise" /> Resend code
                  </>
                )}
              </button>
              <button type="button" className="admin-auth-link" onClick={() => setStep(1)}>
                <i className="bi bi-arrow-left" /> Back
              </button>
            </div>
          </form>
        )}

        <div className="admin-auth-footer">
          {step === 1 ? (
            <span>Secure admin access with two-factor authentication</span>
          ) : (
            <span>Check your email for the verification code</span>
          )}
        </div>
      </div>
    </div>
  );
}