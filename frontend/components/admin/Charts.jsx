// components/admin/Charts.jsx
// Dependency-free SVG/HTML charts that follow the admin theme variables.
import { useRef, useState } from "react";

let uid = 0;

const compact = (v) => {
  const a = Math.abs(v);
  const s =
    a >= 1e6 ? `${(a / 1e6).toFixed(1)}M`
    : a >= 1e3 ? `${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`
    : !Number.isInteger(a) ? String(+a.toFixed(1))
    : String(a);
  return v < 0 ? `−${s}` : s;
};

const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

const Empty = ({ text = "No data yet." }) => <div className="admin-empty">{text}</div>;
const tinyStyle = { fontSize: "0.62rem", color: "var(--admin-muted)" };

/* ------------------------------------------------------------------
   Line / area chart — one or more series
   series = [{ name, color, values, area? }]
   ------------------------------------------------------------------ */
export function LineChart({ labels, series, height = 170, yFormat = compact }) {
  const [hover, setHover] = useState(null);
  const gid = useRef(`lc${++uid}`).current;
  const n = labels.length;
  if (!n) return <Empty />;

  const W = 700, H = height, L = 40, R = 10, T = 8, B = 18;
  const all = series.flatMap((s) => s.values);
  const hi = niceMax(Math.max(0, ...all));
  const minV = Math.min(0, ...all);
  const lo = minV < 0 ? -niceMax(-minV) : 0;
  const span = hi - lo || 1;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / span);
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const ticks = [0, 1, 2, 3].map((i) => lo + (span * i) / 3);
  const baseY = y(Math.max(lo, 0));
  const path = (vals) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const step = Math.max(1, Math.ceil(n / 7));
  const hi_i = hover ?? n - 1;

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    setHover(Math.min(n - 1, Math.max(0, Math.round(((px - L) / (W - L - R)) * (n - 1)))));
  };

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          {series.map((s, si) => (
            <linearGradient key={si} id={`${gid}-${si}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: s.color, stopOpacity: 0.28 }} />
              <stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0 }} />
            </linearGradient>
          ))}
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={t === 0 ? 0.25 : 0.08} />
            <text x={L - 4} y={y(t) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">{yFormat(t)}</text>
          </g>
        ))}

        {series.map((s, si) =>
          s.area && n > 1 ? (
            <path key={`a${si}`} d={`${path(s.values)} L${x(n - 1).toFixed(1)},${baseY} L${x(0).toFixed(1)},${baseY} Z`} fill={`url(#${gid}-${si})`} />
          ) : null
        )}
        {series.map((s, si) => (
          <path key={`l${si}`} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {hover !== null && (
          <g>
            <line x1={x(hi_i)} x2={x(hi_i)} y1={T} y2={H - B} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="2 2" />
            {series.map((s, si) => <circle key={si} cx={x(hi_i)} cy={y(s.values[hi_i])} r="3" fill={s.color} />)}
          </g>
        )}
        {n === 1 && series.map((s, si) => <circle key={si} cx={x(0)} cy={y(s.values[0])} r="3" fill={s.color} />)}

        {labels.map((l, i) =>
          i % step === 0 || i === n - 1 ? (
            <text key={i} x={x(i)} y={H - 4} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="9" fill="currentColor" fillOpacity="0.55">{l}</text>
          ) : null
        )}
      </svg>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 2, ...tinyStyle }}>
        {series.map((s) => (
          <span key={s.name}>
            <span style={{ color: s.color }}>●</span> {s.name}{" "}
            <strong style={{ color: "var(--admin-text)" }}>{yFormat(s.values[hi_i])}</strong>
          </span>
        ))}
        <span style={{ marginLeft: "auto" }}>{labels[hi_i]}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Vertical bar chart (histograms, hour-of-day)
   ------------------------------------------------------------------ */
export function BarChart({ labels, values, height = 160, color = "var(--admin-accent)", labelEvery = 1, yFormat = compact, valueLabel = "" }) {
  const [hover, setHover] = useState(null);
  const n = labels.length;
  if (!n) return <Empty />;

  const W = 700, H = height, L = 40, R = 8, T = 8, B = 18;
  const hi = niceMax(Math.max(...values, 1));
  const y = (v) => T + (H - T - B) * (1 - v / hi);
  const step = (W - L - R) / n;
  const bw = Math.max(2, step * 0.68);
  const maxIdx = values.indexOf(Math.max(...values));
  const active = hover ?? maxIdx;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3].map((i) => {
          const t = (hi * i) / 3;
          return (
            <g key={i}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={i === 0 ? 0.25 : 0.08} />
              <text x={L - 4} y={y(t) + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.55">{yFormat(t)}</text>
            </g>
          );
        })}
        {values.map((v, i) => {
          const cx = L + step * i + step / 2;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={L + step * i} y={T} width={step} height={H - T - B} fill="transparent" />
              <rect x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(H - B - y(v), 0)} rx="1.5" fill={color} fillOpacity={i === active ? 1 : i === maxIdx ? 0.9 : 0.55}>
                <title>{`${labels[i]}: ${v.toLocaleString()} ${valueLabel}`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 4} textAnchor="middle" fontSize="9" fill="currentColor" fillOpacity="0.55">{labels[i]}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 2, ...tinyStyle }}>
        <span>{hover === null ? "Peak" : "Selected"}: <strong style={{ color: "var(--admin-text)" }}>{labels[active]}</strong></span>
        <span><strong style={{ color: "var(--admin-text)" }}>{values[active].toLocaleString()}</strong> {valueLabel}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Horizontal bars (ranked lists, e.g. most visited pages)
   items = [{ label, value, sub? }]
   ------------------------------------------------------------------ */
export function HBarChart({ items, color = "var(--admin-accent)", valueFormat = (v) => v.toLocaleString() }) {
  if (!items.length) return <Empty />;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="admin-hbars">
      {items.map((it) => (
        <div key={it.label} className="admin-hbar-row">
          <span className="admin-hbar-label" title={it.label}>{it.label}</span>
          <div className="admin-hbar-track">
            <div className="admin-hbar-fill" style={{ width: `${(it.value / max) * 100}%`, background: color }} />
          </div>
          <span className="admin-hbar-value">
            {valueFormat(it.value)}
            {it.sub && <em>{it.sub}</em>}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------
   Donut — share of a whole
   items = [{ label, value, color }]
   ------------------------------------------------------------------ */
export function Donut({ items, centerTop, centerBottom }) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return <Empty />;
  const r = 50;
  const C = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
      <svg viewBox="0 0 140 140" width="140" height="140" style={{ flexShrink: 0 }}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="currentColor" strokeOpacity="0.07" strokeWidth="20" />
        {items.map((it) => {
          const len = (it.value / total) * C;
          const seg = (
            <circle key={it.label} cx="70" cy="70" r={r} fill="none" stroke={it.color} strokeWidth="20"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)">
              <title>{`${it.label}: ${it.value.toLocaleString()} (${((it.value / total) * 100).toFixed(1)}%)`}</title>
            </circle>
          );
          offset += len;
          return seg;
        })}
        {centerTop && <text x="70" y="68" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">{centerTop}</text>}
        {centerBottom && <text x="70" y="82" textAnchor="middle" fontSize="8" fill="currentColor" fillOpacity="0.6">{centerBottom}</text>}
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "var(--admin-fs-sm)", minWidth: 120 }}>
        {items.map((it) => (
          <span key={it.label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: it.color, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{it.label}</span>
            <strong>{((it.value / total) * 100).toFixed(0)}%</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   100% stacked bars — one row per category, one segment per series
   rows = [{ label, values: [..], note? }]   segments = [{ label, color }]
   ------------------------------------------------------------------ */
export function StackedBars({ rows, segments }) {
  if (!rows.length) return <Empty />;
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, ...tinyStyle }}>
        {segments.map((s) => (
          <span key={s.label}><span style={{ color: s.color }}>■</span> {s.label}</span>
        ))}
      </div>
      {rows.map((row) => {
        const total = row.values.reduce((a, b) => a + b, 0);
        return (
          <div key={row.label} className="admin-stack-row">
            <span className="admin-stack-label">{row.label}</span>
            <div className="admin-stack-bar">
              {total === 0 ? (
                <span className="admin-stack-none">no cash-outs</span>
              ) : (
                row.values.map((v, i) => {
                  const p = (v / total) * 100;
                  return p > 0 ? (
                    <div key={i} style={{ width: `${p}%`, background: segments[i].color }} title={`${segments[i].label}: ${v.toLocaleString()} (${p.toFixed(1)}%)`}>
                      {p >= 9 ? `${p.toFixed(0)}%` : ""}
                    </div>
                  ) : null;
                })
              )}
            </div>
            <span className="admin-stack-note">{row.note}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------
   Heatmap — rows (e.g. weekdays) x 24 hours
   ------------------------------------------------------------------ */
export function Heatmap({ matrix, rowLabels }) {
  const flat = matrix.flat();
  const max = Math.max(...flat, 0);
  if (!max) return <Empty text="No bets in this period yet." />;

  const W = 700, L = 34, T = 4, B = 16;
  const cw = (W - L - 4) / 24;
  const ch = 17;
  const H = T + matrix.length * ch + B;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
        {matrix.map((row, d) => (
          <g key={d}>
            <text x={L - 6} y={T + d * ch + ch / 2 + 3} textAnchor="end" fontSize="9" fill="currentColor" fillOpacity="0.65">{rowLabels[d]}</text>
            {row.map((v, h) => (
              <rect key={h} x={L + h * cw + 1} y={T + d * ch + 1} width={cw - 2} height={ch - 2} rx="2"
                fill="var(--admin-accent)" fillOpacity={v ? 0.12 + 0.88 * (v / max) : 0.04}>
                <title>{`${rowLabels[d]} ${String(h).padStart(2, "0")}:00 — ${v.toLocaleString()} bets`}</title>
              </rect>
            ))}
          </g>
        ))}
        {Array.from({ length: 24 }, (_, h) =>
          h % 3 === 0 ? (
            <text key={h} x={L + h * cw + cw / 2} y={H - 3} textAnchor="middle" fontSize="9" fill="currentColor" fillOpacity="0.55">{String(h).padStart(2, "0")}</text>
          ) : null
        )}
      </svg>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, ...tinyStyle }}>
        <span>fewer bets</span>
        {[0.1, 0.3, 0.5, 0.75, 1].map((o) => (
          <span key={o} style={{ width: 16, height: 8, borderRadius: 2, background: "var(--admin-accent)", opacity: o }} />
        ))}
        <span>more bets</span>
      </div>
    </div>
  );
}