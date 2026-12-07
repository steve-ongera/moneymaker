//components/Plane.jsx
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import planeImg from "../src/assets/plane.png";

// Plane CENTRE as a fraction of the stage (0 = left/bottom, 1 = right/top).
// At 1.00x it sits low-left (slightly cropped by the edge, like Betnare);
// at full flight it hovers in the upper-right.
const START_X = 0.065;
const START_Y = 0.13;
const END_X = 0.8;
const END_Y = 0.77;

// The multiplier at which the plane reaches its upper-right "cruise" spot.
const FULL_FLIGHT_AT = 4;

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

// Must match the CSS:  .plane-icon { width: clamp(90px, 16%, 240px) }
const PLANE_W_FRACTION = 0.16;
const PLANE_W_MIN = 90;
const PLANE_W_MAX = 240;

function flightProgress(multiplier) {
  const raw = Math.log(Math.max(multiplier, 1)) / Math.log(FULL_FLIGHT_AT);
  return Math.min(Math.max(raw, 0), 1);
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
  const planeX = START_X + progress * (END_X - START_X);
  const planeY = START_Y + progress * (END_Y - START_Y);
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
  const tailPxY = cy + lx * Math.sin(rad) + ly * Math.cos(rad);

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
          className={`plane-sprite${running && !crashed ? " plane-flying" : ""}`}
          style={{
            backgroundImage: `url(${planeImg})`,
            rotate: `${PLANE_TILT_DEG}deg`,
          }}
        />
      </div>
    </div>
  );
}