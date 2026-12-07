import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import logoImg from "../src/assets/betpesa.jpg";
import {
  LockIcon,
  PhoneIcon,
  EyeIcon,
  ArrowIcon,
} from "../components/AuthIcons.jsx";
// NOTE: adjust this path to wherever your api.js lives.
import { forgotPassword, resetPassword } from "../services/api.js";
import { formatError } from "../utils/formatError.js";
import "../styles/auth.css";

const PHONE_RE = /^(?:\+?254|0)?[17]\d{8}$/;

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = enter phone, 2 = enter code + new password
  const [phone, setPhone] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const cleanPhone = () => phone.replace(/[\s-]/g, "");

  const sendCode = async (e) => {
    e?.preventDefault();
    setError("");
    setInfo("");
    if (!PHONE_RE.test(cleanPhone())) {
      setError("Enter a valid phone number, e.g. 0712 345 678.");
      return;
    }
    setSubmitting(true);
    try {
      const data = await forgotPassword(cleanPhone());
      setResetToken(data.reset_token);
      setInfo("If that number is registered, we sent a 6-digit code to its WhatsApp.");
      setStep(2);
    } catch (err) {
      setError(formatError(err, "Could not send the code. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== password2) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword({ resetToken, code, password, password2 });
      navigate("/login", { replace: true });
    } catch (err) {
      setError(formatError(err, "Could not reset your password."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bp-auth">
      {step === 1 ? (
        <form className="bp-card" onSubmit={sendCode}>
          <img src={logoImg} alt="bet-Pesa Aviator" className="bp-logo" />
          <h1 className="bp-title">Forgot Password?</h1>
          <p className="bp-subtitle">
            Enter your phone number and we&apos;ll send a code to your WhatsApp.
          </p>

          {error && <div className="bp-alert" role="alert">{error}</div>}

          <div className="bp-field">
            <span className="bp-field-icon"><PhoneIcon /></span>
            <input
              id="fp-phone"
              type="tel"
              inputMode="tel"
              className="bp-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              autoFocus
              autoComplete="tel"
              placeholder="Phone number (e.g. 0712 345 678)"
              aria-label="Phone number"
            />
          </div>

          <button className="bp-btn-primary" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="bp-spinner" />
                Sending...
              </>
            ) : (
              <>
                Send Code <ArrowIcon />
              </>
            )}
          </button>

          <p className="bp-switch">
            Remembered it? <Link to="/login" className="bp-link">Sign in</Link>
          </p>
        </form>
      ) : (
        <form className="bp-card" onSubmit={submitReset}>
          <img src={logoImg} alt="bet-Pesa Aviator" className="bp-logo" />
          <h1 className="bp-title">Reset Password</h1>
          <p className="bp-subtitle">Enter the code we sent and choose a new password.</p>

          {info && <div className="bp-alert" role="status">{info}</div>}
          {error && <div className="bp-alert" role="alert">{error}</div>}

          <div className="bp-field">
            <span className="bp-field-icon"><LockIcon /></span>
            <input
              id="fp-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              className="bp-input"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
              autoFocus
              autoComplete="one-time-code"
              placeholder="6-digit code"
              aria-label="6-digit code"
            />
          </div>

          <div className="bp-field">
            <span className="bp-field-icon"><LockIcon /></span>
            <input
              id="fp-password"
              type={showPassword ? "text" : "password"}
              className="bp-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              placeholder="New password"
              aria-label="New password"
            />
            <button
              type="button"
              className="bp-toggle"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              <EyeIcon show={showPassword} />
            </button>
          </div>

          <div className="bp-field">
            <span className="bp-field-icon"><LockIcon /></span>
            <input
              id="fp-password2"
              type={showPassword ? "text" : "password"}
              className="bp-input"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              required
              autoComplete="new-password"
              placeholder="Confirm new password"
              aria-label="Confirm new password"
            />
          </div>

          <button className="bp-btn-primary" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="bp-spinner" />
                Saving...
              </>
            ) : (
              <>
                Reset Password <ArrowIcon />
              </>
            )}
          </button>

          <p className="bp-switch">
            Didn&apos;t get a code?{" "}
            <button type="button" className="bp-link" onClick={sendCode} disabled={submitting}>
              Resend
            </button>
          </p>
        </form>
      )}
    </div>
  );
}