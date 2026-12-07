import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import logoImg from "../src/assets/betpesa.jpg";
import {
  MailIcon,
  LockIcon,
  EyeIcon,
  ArrowIcon,
  GoogleIcon,
} from "../components/AuthIcons.jsx";
import { formatError } from "../utils/formatError.js";
import "../styles/auth.css";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      navigate("/play");
    } catch (err) {
      setError(formatError(err, "Login failed. Check your credentials."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = () => {
    // TODO: wire up Google OAuth once the backend endpoint exists.
    setError("Google sign-in isn't available yet.");
  };

  return (
    <div className="bp-auth">
      <form className="bp-card" onSubmit={handleSubmit}>
        <img src={logoImg} alt="bet-Pesa Aviator" className="bp-logo" />
        <h1 className="bp-title">Welcome Back!</h1>
        <p className="bp-subtitle">Sign in to continue to your account</p>

        {error && <div className="bp-alert" role="alert">{error}</div>}

        <div className="bp-field">
          <span className="bp-field-icon"><MailIcon /></span>
          <input
            id="login-email"
            type="email"
            className="bp-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            autoComplete="email"
            placeholder="Email address"
            aria-label="Email address"
          />
        </div>

        <div className="bp-field">
          <span className="bp-field-icon"><LockIcon /></span>
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            className="bp-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="Password"
            aria-label="Password"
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

        <div className="bp-row">
          <label className="bp-check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Remember me
          </label>
          <Link to="/forgot-password" className="bp-link bp-link-sm">
            Forgot password?
          </Link>
        </div>

        <button className="bp-btn-primary" type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <span className="bp-spinner" />
              Signing in...
            </>
          ) : (
            <>
              Sign In <ArrowIcon />
            </>
          )}
        </button>

        <p className="bp-terms">
          By signing in, you confirm that you are at least 18 years old and agree to our{" "}
          <Link to="/terms" className="bp-link">Terms &amp; Conditions</Link>.
        </p>

        <div className="bp-divider">or</div>

        <button type="button" className="bp-btn-google" onClick={handleGoogle}>
          <GoogleIcon />
          Continue with Google
        </button>

        <p className="bp-switch">
          Don&apos;t have an account? <Link to="/register" className="bp-link">Register</Link>
        </p>
      </form>
    </div>
  );
}