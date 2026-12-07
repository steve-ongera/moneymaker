// pages/Dashboard.jsx — public home / landing page (Aviator crash game)
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import planeImg from "../src/assets/plane.png";
import mpesaIcon from "../src/assets/mpesa_icon.webp";
import "../styles/home.css";

/* ==========================================================================
   Animated demo round (visual only — NOT real game data)
   ========================================================================== */

const TARGETS = [1.52, 2.34, 4.71, 8.9, 1.18, 3.2, 12.6, 1.85, 6.4, 2.05];
const RATE = 0.35;      // multiplier growth per second (exp curve)
const FULL_AT = 3;      // multiplier at which the plane reaches its top-right spot
const EASE = 0.6;       // < 1 = plane covers most of the distance early (like the game)
const WAIT_S = 2.2;
const CRASH_S = 2;

// stage coordinate system (the SVG viewBox); the stage box has the same 5:3 ratio
const VB_W = 400;
const VB_H = 240;
const X_END = 290;      // where the trail ends once the plane has "arrived"
const Y_RISE = 150;     // how high the trail rises at that point

const progressFor = (m) =>
  Math.pow(Math.min(1, Math.log(Math.max(m, 1)) / Math.log(FULL_AT)), EASE);

const pointAt = (p) => ({
  x: p * X_END,
  y: VB_H - 2 - Math.pow(p, 1.7) * Y_RISE,
});

function useDemoRound() {
  const [view, setView] = useState({ phase: "wait", m: 1, p: 0, t: 0 });

  useEffect(() => {
    // Respect reduced motion: show one still frame instead of animating.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setView({ phase: "fly", m: 5.8, p: progressFor(5.8), t: 0 });
      return undefined;
    }

    let raf;
    let phase = "wait";
    let t0 = performance.now();
    let idx = Math.floor(Math.random() * TARGETS.length);

    const tick = (now) => {
      const el = (now - t0) / 1000;
      const target = TARGETS[idx];

      if (phase === "wait") {
        if (el >= WAIT_S) {
          phase = "fly";
          t0 = now;
        }
        setView({ phase: "wait", m: 1, p: 0, t: Math.max(0, WAIT_S - el) });
      } else if (phase === "fly") {
        const m = Math.exp(RATE * el);
        if (m >= target) {
          phase = "crash";
          t0 = now;
          setView({ phase: "crash", m: target, p: progressFor(target), t: 0 });
        } else {
          setView({ phase: "fly", m, p: progressFor(m), t: el });
        }
      } else {
        if (el >= CRASH_S) {
          phase = "wait";
          t0 = now;
          idx = (idx + 1) % TARGETS.length;
        }
        setView({ phase: "crash", m: target, p: progressFor(target), t: el });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return view;
}

function DemoStage({ view }) {
  const { phase, m, p, t } = view;

  // trail geometry
  const steps = Math.max(2, Math.round(p * 40));
  const pts = [];
  for (let i = 0; i <= steps; i += 1) pts.push(pointAt((p * i) / steps));
  const tip = pts[pts.length - 1];
  const line = pts.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  const base = VB_H - 2;
  const fill = `${line} L${tip.x.toFixed(1)} ${base} L0 ${base} Z`;

  // plane: its tail sits on the end of the trail; after the crash it flies off to the right
  const away = phase === "crash" ? t : 0;
  const planeLeft = ((tip.x + away * 260) / VB_W) * 100;
  const planeTop = ((tip.y - away * 40) / VB_H) * 100;
  const planeOpacity = phase === "crash" ? Math.max(0, 1 - away / 0.9) : 1;

  return (
    <div className="demo-stage" role="img" aria-label="Animated Aviator demo round">
      {phase !== "wait" && (
        <svg className="demo-svg" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="demoTrail" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b00f2e" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#62070f" stopOpacity="0.15" />
            </linearGradient>
          </defs>
          <path d={fill} fill="url(#demoTrail)" />
          <path d={line} fill="none" stroke="#f8063f" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}

      {phase !== "wait" && (
        <img
          className="demo-plane"
          src={planeImg}
          alt=""
          style={{ left: `${planeLeft}%`, top: `${planeTop}%`, opacity: planeOpacity }}
        />
      )}

      <div className="demo-center">
        {phase === "wait" ? (
          <>
            <p className="demo-wait">Next round starting</p>
            <div className="demo-bar"><span style={{ width: `${(t / WAIT_S) * 100}%` }} /></div>
          </>
        ) : (
          <>
            <p className={`demo-mult ${phase === "crash" ? "is-crash" : ""}`}>{m.toFixed(2)}x</p>
            {phase === "crash" && <p className="demo-away">Flew away</p>}
          </>
        )}
      </div>

      <span className="demo-tag">Demo round</span>
    </div>
  );
}

/* ==========================================================================
   Content
   ========================================================================== */

const IconBet = () => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="24" cy="14" rx="11" ry="5" />
    <path d="M13 14v8c0 2.8 4.9 5 11 5s11-2.2 11-5v-8" />
    <path d="M13 22v8c0 2.8 4.9 5 11 5s11-2.2 11-5v-8" />
  </svg>
);

const IconWatch = () => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="6 36 18 24 25 31 41 13" />
    <polyline points="31 13 41 13 41 23" />
  </svg>
);

const IconCash = () => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="12" width="38" height="24" rx="3" />
    <circle cx="24" cy="24" r="6" />
    <path d="M11 18v.01M37 30v.01" />
  </svg>
);

const STEPS = [
  { title: "Place bet", text: "Stake from KSh 10 before the round starts.", icon: <IconBet /> },
  { title: "Watch multiplier", text: "The plane climbs and the odds rise with it.", icon: <IconWatch /> },
  { title: "Cash out in time", text: "Cash out before it flies away to win.", icon: <IconCash /> },
];

const MULTIPLIER_GUIDE = [
  { range: "1.00x – 1.99x", cls: "chip-low", note: "Low, the most common" },
  { range: "2.00x – 9.99x", cls: "chip-mid", note: "Mid, a solid target" },
  { range: "10.00x and above", cls: "chip-high", note: "High, rare and risky" },
];

const FACTS = [
  ["Minimum stake", "KSh 10"],
  ["Deposits and payouts", "M-Pesa"],
  ["Fairness", "Provably fair"],
  ["Rounds", "24/7"],
];

const FAQ = [
  {
    q: "What is Aviator?",
    a: "Aviator is a crash betting game. You place a bet, a plane takes off and the multiplier rises. Cash out before the plane flies away to win your bet multiplied by the current odds.",
  },
  {
    q: "How do I deposit and withdraw in Kenya?",
    a: "Deposits and withdrawals are made in Kenyan shillings (KES) through M-Pesa. Deposits reach your wallet once you approve the STK push on your phone.",
  },
  {
    q: "Is betPesa Aviator fair?",
    a: "Rounds are provably fair: the outcome is generated before the round starts and can be checked afterwards.",
  },
  {
    q: "Can I play on my phone?",
    a: "Yes. The game works in mobile browsers, tablets and computers, and you don't need to download anything.",
  },
];

export default function Dashboard() {
  const { user } = useAuth();
  const startPath = user ? "/play" : "/register";
  const view = useDemoRound();

  return (
    <div className="home">
      {/* ---------------- Hero ---------------- */}
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-wrap home-hero-grid">
          <div className="home-hero-text">
            <h1 id="home-title" className="home-h1">
              Catch the 100x
              <br />
              multiplier
            </h1>
            <p className="home-lead">
              Play Aviator online in Kenya. Predict, ascend and cash out before the plane
              flies away, with M-Pesa deposits and provably fair rounds.
            </p>
            <div className="home-actions">
              <Link to={startPath} className="home-btn home-btn-primary">Start your flight</Link>
              {!user && <Link to="/login" className="home-btn home-btn-ghost">Sign in</Link>}
            </div>
            <p className="home-note">18+ only. Please bet responsibly.</p>
          </div>

          <DemoStage view={view} />
        </div>
      </section>

      {/* ---------------- How to play / guide / facts ---------------- */}
      <section className="home-info" aria-label="How to play">
        <div className="home-wrap home-info-grid">
          <div>
            <h2 className="home-h2">How to play</h2>
            <ol className="home-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} className="home-step">
                  <span className="home-step-icon">{s.icon}</span>
                  <h3 className="home-h3">{i + 1}. {s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="home-h2">Multiplier guide</h2>
            <table className="home-table">
              <thead>
                <tr><th scope="col">Multiplier</th><th scope="col">Meaning</th></tr>
              </thead>
              <tbody>
                {MULTIPLIER_GUIDE.map((r) => (
                  <tr key={r.range}>
                    <td className={r.cls}>{r.range}</td>
                    <td>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="home-h2">Why betPesa</h2>
            <dl className="home-facts">
              {FACTS.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section className="home-faq-section" aria-labelledby="faq-title">
        <div className="home-wrap home-narrow">
          <h2 id="faq-title" className="home-h2">Aviator FAQs</h2>
          <div className="home-faq">
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Compliance bar ---------------- */}
      <footer className="home-footer">
        <div className="home-wrap home-footer-row">
          <div className="home-age">
            <span className="home-age-badge">18+</span>
            <p>Betting involves risk. Only play with money you can afford to lose.</p>
          </div>
          <div className="home-pay">
            <span>Payment method</span>
            <img src={mpesaIcon} alt="M-Pesa" className="home-pay-logo" />
          </div>
          <Link to="/terms" className="home-rg">Terms &amp; responsible gaming</Link>
        </div>
      </footer>
    </div>
  );
}