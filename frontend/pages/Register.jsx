import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import logoImg from "../src/assets/betpesa.jpg";
import {
  MailIcon,
  LockIcon,
  PhoneIcon,
  EyeIcon,
  ArrowIcon,
} from "../components/AuthIcons.jsx";
import { formatError } from "../utils/formatError.js";
import "../styles/auth.css";

const PHONE_RE = /^\+?\d{9,15}$/;

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    email: "", phone_number: "", password: "", password2: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showPassword2, setShowPassword2] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const validate = () => {
    if (form.password.length < 8) {
      return "Password must be at least 8 characters.";
    }
    if (form.password !== form.password2) {
      return "Passwords do not match.";
    }
    if (form.phone_number && !PHONE_RE.test(form.phone_number)) {
      return "Enter a valid phone number";
    }
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const clientError = validate();
    if (clientError) {
      setError(clientError);
      return;
    }

    setSubmitting(true);
    try {
      await register(form);
      navigate("/play");
    } catch (err) {
      setError(formatError(err, "Registration failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bp-auth bp-auth-register">
      <form className="bp-card" onSubmit={handleSubmit}>
        <img src={logoImg} alt="bet-Pesa Aviator" className="bp-logo" />
        <h1 className="bp-title">Create Account</h1>
        <p className="bp-subtitle">Get started today and enjoy our services</p>

        {error && <div className="bp-alert" role="alert">{error}</div>}

        <div className="bp-field">
          <span className="bp-field-icon"><MailIcon /></span>
          <input
            id="email"
            type="email"
            className="bp-input"
            value={form.email}
            onChange={update("email")}
            required
            autoFocus
            autoComplete="email"
            placeholder="Email address"
            aria-label="Email address"
          />
        </div>

        <div className="bp-field">
          <span className="bp-field-icon"><PhoneIcon /></span>
          <input
            id="phone"
            type="tel"
            className="bp-input"
            value={form.phone_number}
            onChange={update("phone_number")}
            autoComplete="tel"
            placeholder="Phone number (e.g. +254712345678)"
            aria-label="Phone number"
          />
        </div>

        <div className="bp-field">
          <span className="bp-field-icon"><LockIcon /></span>
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            className="bp-input"
            value={form.password}
            onChange={update("password")}
            required
            autoComplete="new-password"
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

        <div className="bp-field">
          <span className="bp-field-icon"><LockIcon /></span>
          <input
            id="password2"
            type={showPassword2 ? "text" : "password"}
            className="bp-input"
            value={form.password2}
            onChange={update("password2")}
            required
            autoComplete="new-password"
            placeholder="Confirm Password"
            aria-label="Confirm password"
          />
          <button
            type="button"
            className="bp-toggle"
            onClick={() => setShowPassword2((s) => !s)}
            aria-label={showPassword2 ? "Hide password" : "Show password"}
          >
            <EyeIcon show={showPassword2} />
          </button>
        </div>

        <p className="bp-terms">
          By creating an account, you confirm that you are at least 18 years old and agree to our{" "}
          <Link to="/terms" className="bp-link">Terms &amp; Conditions</Link>.
        </p>

        <button className="bp-btn-primary" type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <span className="bp-spinner" />
              Creating account...
            </>
          ) : (
            <>
              Create Account <ArrowIcon />
            </>
          )}
        </button>

        <div className="bp-divider">or</div>

        <p className="bp-switch">
          Already have an account? <Link to="/login" className="bp-link">Sign in</Link>
        </p>
      </form>
    </div>
  );
}