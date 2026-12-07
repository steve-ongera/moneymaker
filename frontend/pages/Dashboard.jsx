// pages/Dashboard.jsx — public home / landing page (Aviator crash game)
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import "../styles/home.css";

/* ==========================================================================
   Animated demo round (visual only — NOT real game data)
   ========================================================================== */

const TARGETS = [1.52, 2.34, 4.71, 8.9, 1.18, 3.2, 12.6, 1.85, 6.4, 2.05];
const RATE = 0.3;         // multiplier growth per second (exp curve)
const MAX_M = 15;         // multiplier that reaches the top-right of the stage
const WAIT_S = 2.2;
const CRASH_S = 2;
const X0 = 24, X1 = 360, Y_BASE = 214, Y_RISE = 180;

const pointAt = (p) => ({
  x: X0 + p * (X1 - X0),
  y: Y_BASE - Math.pow(p, 1.7) * Y_RISE,
});

const chipClass = (m) => (m >= 10 ? "chip-high" : m >= 2 ? "chip-mid" : "chip-low");

function LiveDemo({ cta }) {
  const [view, setView] = useState({ phase: "wait", m: 1, p: 0, t: 0 });
  const [history, setHistory] = useState([1.84, 3.12, 1.05, 7.4, 2.2, 1.31, 14.2, 2.9]);

  useEffect(() => {
    // Respect reduced motion: show one still frame instead of animating.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setView({ phase: "fly", m: 2.35, p: Math.log(2.35) / Math.log(MAX_M), t: 0 });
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
          setHistory((h) => [target, ...h].slice(0, 12));
          setView({ phase: "crash", m: target, p: Math.min(1, Math.log(target) / Math.log(MAX_M)), t: 0 });
        } else {
          setView({ phase: "fly", m, p: Math.min(1, Math.log(m) / Math.log(MAX_M)), t: el });
        }
      } else {
        if (el >= CRASH_S) {
          phase = "wait";
          t0 = now;
          idx = (idx + 1) % TARGETS.length;
        }
        setView({ phase: "crash", m: target, p: Math.min(1, Math.log(target) / Math.log(MAX_M)), t: el });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const { phase, m, p, t } = view;

  // trail geometry
  const steps = Math.max(2, Math.round(p * 40));
  const pts = [];
  for (let i = 0; i <= steps; i += 1) pts.push(pointAt((p * i) / steps));
  const tip = pts[pts.length - 1];
  const prev = pointAt(Math.max(0, p - 0.01));
  const angle = (Math.atan2(tip.y - prev.y, tip.x - prev.x) * 180) / Math.PI;
  const line = pts.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  const fill = `${line} L${tip.x.toFixed(1)} ${Y_BASE} L${X0} ${Y_BASE} Z`;

  // plane position (flies off to the right after the crash)
  const away = phase === "crash" ? t : 0;
  const px = tip.x + away * 320;
  const py = tip.y - away * 50;
  const planeOpacity = phase === "crash" ? Math.max(0, 1 - away / 0.9) : 1;

  return (
    <div className="demo">
      <div className="demo-history" aria-label="Recent rounds">
        {history.map((h, i) => (
          <span key={`${h}-${i}`} className={`demo-chip ${chipClass(h)}`}>
            {h.toFixed(2)}x
          </span>
        ))}
      </div>

      <div className="demo-stage">
        {phase !== "wait" && (
          <svg className="demo-svg" viewBox="0 0 400 240" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="demoTrail" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#b00f2e" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#62070f" stopOpacity="0.92" />
              </linearGradient>
            </defs>
            <path d={fill} fill="url(#demoTrail)" />
            <path d={line} fill="none" stroke="#f8063f" strokeWidth="3.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}

        {phase !== "wait" && (
          <svg className="demo-svg demo-plane-layer" viewBox="0 0 400 240" aria-hidden="true">
            <g
              opacity={planeOpacity}
              transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${(angle + 90).toFixed(1)}) scale(1.7) translate(-12 -12)`}
            >
              <path
                fill="#ff2e57"
                d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
              />
            </g>
          </svg>
        )}

        <div className="demo-center">
          {phase === "wait" ? (
            <>
              <p className="demo-wait">Next round starting</p>
              <div className="demo-bar"><span style={{ width: `${(t / WAIT_S) * 100}%` }} /></div>
            </>
          ) : (
            <>
              {phase === "crash" && <p className="demo-away">Flew away!</p>}
              <p className={`demo-mult ${phase === "crash" ? "is-crash" : ""}`}>{m.toFixed(2)}x</p>
            </>
          )}
        </div>

        <span className="demo-tag">Demo round</span>
      </div>

      <div className="demo-panel">
        <div className="demo-amount" aria-hidden="true">
          <span>–</span>
          <strong>100.00</strong>
          <span>+</span>
        </div>
        <Link to={cta} className="demo-bet">
          Bet
          <small>KSh 100</small>
        </Link>
      </div>
    </div>
  );
}

/* ==========================================================================
   Content
   ========================================================================== */

const STEPS = [
  {
    title: "Create your account",
    text: "Register with your email and phone number. It takes less than a minute.",
  },
  {
    title: "Deposit with M-Pesa",
    text: "Top up your wallet in KES with an M-Pesa STK push. Start from as little as KSh 10.",
  },
  {
    title: "Bet and cash out",
    text: "Place your bet, watch the multiplier climb and cash out before the plane flies away.",
  },
];

const FEATURES = [
  {
    title: "Provably fair rounds",
    text: "Every Aviator round can be verified, so the result is never manipulated.",
  },
  {
    title: "Instant M-Pesa deposits",
    text: "Fund your account in seconds and withdraw your winnings straight to your phone.",
  },
  {
    title: "Auto cashout",
    text: "Set a target multiplier and the game cashes out for you automatically.",
  },
  {
    title: "Live bets and history",
    text: "See other players' bets and the last rounds in real time while you play.",
  },
];

const FAQ = [
  {
    q: "What is Aviator?",
    a: "Aviator is a crash betting game. You place a bet, a plane takes off and the multiplier rises. Cash out before the plane flies away to win your bet multiplied by the current odds.",
  },
  {
    q: "How do I deposit and withdraw in Kenya?",
    a: "Deposits and withdrawals are made in Kenyan shillings (KES) through M-Pesa. Deposits reach your wallet instantly once you approve the STK push on your phone.",
  },
  {
    q: "Is Betpesa Aviator fair?",
    a: "Yes. Rounds are provably fair, which means the outcome is generated before the round starts and can be checked afterwards.",
  },
  {
    q: "What is the minimum bet?",
    a: "You can start with a small stake from KSh 10, so you can learn the game before betting more.",
  },
  {
    q: "Can I play on my phone?",
    a: "Yes. The game is built for mobile browsers as well as tablets and computers, and you don't need to download anything.",
  },
];

export default function Dashboard() {
  const { user } = useAuth();
  const playPath = user ? "/play" : "/register";

  return (
    <div className="home">
      {/* ---------------- Hero ---------------- */}
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-wrap home-hero-grid">
          <div className="home-hero-text">
            <p className="home-eyebrow">Aviator game Kenya</p>
            <h1 id="home-title" className="home-h1">
              Play <span className="home-accent">Aviator</span> online and win real money in KES
            </h1>
            <p className="home-lead">
              Betpesa Aviator is a fast crash betting game with instant M-Pesa deposits,
              provably fair rounds and quick withdrawals. Place your bet, watch the plane
              climb and cash out in time.
            </p>
            <div className="home-actions">
              {user ? (
                <>
                  <Link to="/play" className="home-btn home-btn-primary">Play now</Link>
                  <Link to="/wallet" className="home-btn home-btn-ghost">Deposit</Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="home-btn home-btn-primary">Create account</Link>
                  <Link to="/login" className="home-btn home-btn-ghost">Sign in</Link>
                </>
              )}
            </div>
            <p className="home-note">18+ only. Please bet responsibly.</p>
          </div>

          <LiveDemo cta={playPath} />
        </div>
      </section>

      {/* ---------------- Key facts ---------------- */}
      <section className="home-facts" aria-label="Key facts">
        <div className="home-wrap home-facts-grid">
          <div><strong>KSh 10</strong><span>Minimum stake</span></div>
          <div><strong>M-Pesa</strong><span>Deposits and withdrawals</span></div>
          <div><strong>Provably fair</strong><span>Verifiable rounds</span></div>
          <div><strong>24/7</strong><span>Rounds never stop</span></div>
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section className="home-section" aria-labelledby="how-title">
        <div className="home-wrap">
          <h2 id="how-title" className="home-h2">How to play Aviator on Betpesa</h2>
          <p className="home-sub">Get started in three simple steps.</p>
          <ol className="home-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="home-step">
                <span className="home-step-num">{i + 1}</span>
                <h3 className="home-h3">{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------------- Multiplier guide / SEO copy ---------------- */}
      <section className="home-section home-section-alt" aria-labelledby="about-title">
        <div className="home-wrap home-split">
          <div>
            <h2 id="about-title" className="home-h2">
              The crash game Kenyan players enjoy
            </h2>
            <p>
              Aviator is one of the most popular online betting games in Kenya. Each round
              is short, the rules are simple and the multiplier can climb high before the
              plane crashes. You decide when to cash out.
            </p>
            <p>
              Betpesa gives you a clean, fast Aviator experience with live round history,
              a live list of bets, two bet slots and automatic cashout, all paid out in
              Kenyan shillings.
            </p>
            <Link to={user ? "/play" : "/register"} className="home-link">
              {user ? "Go to the game" : "Create a free account"}
            </Link>
          </div>
          <ul className="home-odds" aria-label="Multiplier colours in the round history">
            <li><span className="chip-low">1.00x – 1.99x</span><em>Low multipliers, the most common rounds</em></li>
            <li><span className="chip-mid">2.00x – 9.99x</span><em>Mid multipliers, a solid cashout target</em></li>
            <li><span className="chip-high">10.00x and above</span><em>High multipliers, rare and risky to wait for</em></li>
          </ul>
        </div>
      </section>

      {/* ---------------- Features ---------------- */}
      <section className="home-section" aria-labelledby="features-title">
        <div className="home-wrap">
          <h2 id="features-title" className="home-h2">Why play Aviator on Betpesa</h2>
          <p className="home-sub">Built for speed, fairness and easy payments.</p>
          <div className="home-features">
            {FEATURES.map((f) => (
              <article key={f.title} className="home-feature">
                <h3 className="home-h3">{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section className="home-section home-section-alt" aria-labelledby="faq-title">
        <div className="home-wrap home-narrow">
          <h2 id="faq-title" className="home-h2">Aviator betting FAQs</h2>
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

      {/* ---------------- Call to action ---------------- */}
      <section className="home-cta" aria-labelledby="cta-title">
        <div className="home-wrap home-cta-body">
          <h2 id="cta-title" className="home-h2">Ready to play Aviator?</h2>
          <p className="home-cta-text">
            Join Betpesa today and make your first M-Pesa deposit from KSh 10.
          </p>
          <div className="home-actions home-actions-center">
            {user ? (
              <Link to="/play" className="home-btn home-btn-primary">Play now</Link>
            ) : (
              <>
                <Link to="/register" className="home-btn home-btn-primary">Create account</Link>
                <Link to="/login" className="home-btn home-btn-ghost">Sign in</Link>
              </>
            )}
          </div>
        </div>
      </section>

      <footer className="home-footer">
        <div className="home-wrap">
          <p>
            Betpesa Aviator is for adults aged 18 and over. Betting involves risk, so only
            play with money you can afford to lose.{" "}
            <Link to="/terms" className="home-link">Terms &amp; Conditions</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}