//components/Plane.jsx
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import planeImg from "../src/assets/plane.png";

// Plane CENTRE as a fraction of the stage (0 = left/bottom, 1 = right/top).
// 1) It flies in from the low-left and reaches the TOP-RIGHT by ~1.9x (Betnare).
// 2) From there it keeps moving up and down a big range at the end of the
//    screen: it sinks toward the bottom-right, then climbs back. The trail
//    follows it the whole time.
const START_X = 0.065;
const START_Y = 0.13;
const CRUISE_X = 0.81; // x when the plane is at the top of its swing
const HIGH_Y = 0.77;   // top of the swing (where it arrives)
const LOW_Y = 0.27;    // bottom of the swing
const X_SWING = 0.08;  // plane also drifts this much further right when low

// The multiplier at which the plane arrives at the top-right
const FULL_FLIGHT_AT = 1.9;
// < 1 = quicker start (Betnare is already ~45% of the way at 1.2x)
const FLIGHT_EASE = 0.6;

// One full down-and-up cycle at the end of the screen, in seconds
const SWAY_PERIOD_S = 6;

// ---- Tail anchor ----------------------------------------------------------
// The trail must end EXACTLY at the bottom of the plane's tail fin. The anchor
// is measured from the plane's centre, as a fraction of the plane's width
// (unrotated sprite, y grows downward). Tune these two numbers if the trail
// ends a little short / long / high / low on your plane.png:
//   TAIL_FX: how far LEFT of centre the tail fin bottom is   (0.39 = 39% of width)
//   TAIL_FY: how far BELOW centre the tail fin bottom is     (0.28 = 28% of width)
const TAIL_FX = 0.39;
const TAIL_FY = 0.28;

// Tilt of the sprite in degrees (clockwise = less nose-up). Used both to rotate
// the image and to rotate the tail anchor with it, so they never drift apart.
const PLANE_TILT_DEG = 8;

// Hover (up/down) motion once flying. The SAME offset moves the plane and the
// trail's end, so they always bob together. Period in seconds, travel in px.
const BOB_PERIOD_S = 2.6;
const BOB_PX = 6;

// Must match the CSS:  .plane-icon { width: clamp(90px, 16%, 240px) }
const PLANE_W_FRACTION = 0.16;
const PLANE_W_MIN = 90;
const PLANE_W_MAX = 240;

function flightProgress(multiplier) {
  const raw = Math.log(Math.max(multiplier, 1)) / Math.log(FULL_FLIGHT_AT);
  return Math.pow(Math.min(Math.max(raw, 0), 1), FLIGHT_EASE);
}

export default function Plane({ multiplier, crashed, running }) {
  // Smooth interpolated value for rendering frame-by-frame
  const [smoothMultiplier, setSmoothMultiplier] = useState(multiplier || 1);
  const targetMultiplierRef = useRef(multiplier || 1);
  const animFrameRef = useRef(null);

  // Real pixel size of the stage, so the tail anchor can be computed in px
  const trackRef = useRef(null);
  const [size, setSize] = useState({ w: 1000, h: 400 });

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Small hover (px) + big end-of-screen sway (0 = top, 1 = bottom). Both drive plane AND trail.
  const [bob, setBob] = useState(0);
  const [sway, setSway] = useState(0);
  const progressRef = useRef(0);
  const swayStartRef = useRef(null);

  useEffect(() => {
    if (!running) {
      setBob(0);
      setSway(0);
      swayStartRef.current = null;
      return;
    }
    // On a crash we stop updating and keep the last values, so the plane
    // flies away from where it was instead of snapping.
    if (crashed) return;

    let id;
    const start = performance.now();
    const tick = (now) => {
      const phase = (((now - start) / 1000) / BOB_PERIOD_S) * Math.PI * 2;
      setBob(-BOB_PX * (1 - Math.cos(phase)) / 2);

      if (progressRef.current >= 0.999) {
        // Starts at the top (where it arrives), so there is no jump
        if (swayStartRef.current === null) swayStartRef.current = now;
        const sp = (((now - swayStartRef.current) / 1000) / SWAY_PERIOD_S) * Math.PI * 2;
        setSway((1 - Math.cos(sp)) / 2);
      } else {
        setSway(0);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running, crashed]);

  // Keep target updated with incoming server multiplier props
  useEffect(() => {
    targetMultiplierRef.current = multiplier;
  }, [multiplier]);

  // Smoothly interpolate smoothMultiplier toward targetMultiplier using rAF
  useEffect(() => {
    if (!running || crashed) {
      if (!running) setSmoothMultiplier(1);
      return;
    }

    let lastTime = performance.now();

    const animate = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      setSmoothMultiplier((prev) => {
        const target = targetMultiplierRef.current;
        const diff = target - prev;

        if (Math.abs(diff) < 0.0001) return target;

        // Smooth exponential lerp
        const lerpFactor = 1 - Math.exp(-12 * dt);
        return prev + diff * lerpFactor;
      });

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [running, crashed]);

  // ---- Flight geometry (all from the interpolated multiplier) ----
  const progress = flightProgress(smoothMultiplier);

  // Plane centre, in fractions of the stage
  progressRef.current = progress;
  const planeX = START_X + progress * (CRUISE_X - START_X) + sway * X_SWING;
  const planeY = START_Y + progress * (HIGH_Y - START_Y) - sway * (HIGH_Y - LOW_Y);
  const scale = 1 + progress * 0.04;

  // Plane centre in pixels (y measured from the top)
  const cx = planeX * size.w;
  const cy = size.h - planeY * size.h;

  // Tail anchor: offset from the centre, rotated with the sprite
  const planeW =
    Math.min(Math.max(size.w * PLANE_W_FRACTION, PLANE_W_MIN), PLANE_W_MAX) * scale;
  const lx = -TAIL_FX * planeW;
  const ly = TAIL_FY * planeW;
  const rad = (PLANE_TILT_DEG * Math.PI) / 180;
  const tailPxX = cx + lx * Math.cos(rad) - ly * Math.sin(rad);
  const tailPxY = cy + lx * Math.sin(rad) + ly * Math.cos(rad) + bob;

  // Trail: starts in the bottom-left corner, ends AT the tail anchor
  const BASE = 99.5; // baseline y (svg units, top = 0)
  const endX = Math.max((tailPxX / size.w) * 100, 0);
  const endY = Math.min((tailPxY / size.h) * 100, BASE);

  // Curve leaves the corner flat, then bends upward (exponential look)
  const ctrlX = endX * 0.56;
  const linePath = `M 0 ${BASE} Q ${ctrlX} ${BASE} ${endX} ${endY}`;
  const fillPath = `${linePath} L ${endX} ${BASE} L 0 ${BASE} Z`;

  return (
    <div className="plane-track" ref={trackRef}>
      <svg className="plane-trail" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="planeTrailGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className="trail-stop-top" />
            <stop offset="55%" className="trail-stop-mid" />
            <stop offset="100%" className="trail-stop-bottom" />
          </linearGradient>
        </defs>
        <path
          d={fillPath}
          className={running || crashed ? "trail-fill trail-active" : "trail-fill"}
        />
        <path
          d={linePath}
          className={running ? "trail-line trail-active" : "trail-line"}
        />
      </svg>

      <div
        className={`plane-icon ${crashed ? "plane-crashed" : ""}`}
        style={{ "--plane-x": planeX, "--plane-y": planeY, "--plane-scale": scale }}
      >
        <div
          className="plane-sprite"
          style={{
            backgroundImage: `url(${planeImg})`,
            rotate: `${PLANE_TILT_DEG}deg`,
            translate: `0 ${bob}px`,
          }}
        />
      </div>
    </div>
  );
}