import { Link } from "react-router-dom";
import "../styles/not-found.css";

export default function NotFound() {
  return (
    <div className="nf-page">
      <div className="nf-box">
        <p className="nf-code">404</p>
        <h1 className="nf-title">Page not found</h1>
        <p className="nf-text">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <Link to="/" className="nf-link">Back to home</Link>
      </div>
    </div>
  );
}