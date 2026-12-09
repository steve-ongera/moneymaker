// pages/admin/AdminAnalytics.jsx
import { useCallback, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAdminSocket } from "../../hooks/useAdminSocket.js";
import { usePolling } from "../../hooks/adminHooks.js";
import { getAdminAnalytics } from "../../services/adminClient.js";
import { BarChart, Donut, HBarChart, Heatmap, LineChart, StackedBars } from "../../components/admin/Charts.jsx";
import DataTableCard from "../../components/admin/DataTableCard.jsx";
import { exportExcel, exportPdf } from "../../utils/exportTable.js";
import { fmt, fmt0, signed0 } from "../../utils/adminFormat.js";

const POLL_MS = 10000; // the API caches for ~8s, so every poll sees fresh numbers
const RANGES = [7, 14, 30, 90];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const BUCKET_COLORS = ["#94a3b8", "#10b981", "#34d399", "#3b82f6", "#8b5cf6", "#f59e0b"]; // greens = the 1.5x–3x zone
const BAND_COLORS = ["#2563eb", "#0891b2", "#10b981", "#f59e0b", "#ef4444"];

const hh = (h) => (h == null ? "—" : `${String(h).padStart(2, "0")}:00`);
const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "2-digit", month: "short" });

function StatCard({ label, value, tone, icon, footer }) {
  return (
    <div className={`admin-stat-card${tone ? ` tone-${tone}` : ""}`}>
      <div className="admin-stat-header">
        <span className="admin-stat-label">{label}</span>
        <span className="admin-stat-icon"><i className={`bi ${icon}`} /></span>
      </div>
      <span className="admin-stat-value">{value}</span>
      {footer && <div className="admin-stat-footer">{footer}</div>}
    </div>
  );
}

function Panel({ title, meta, children }) {
  return (
    <div className="admin-panel">
      <div className="admin-panel-header">
        <span className="admin-panel-title">{title}</span>
        {meta && <span className="admin-panel-meta">{meta}</span>}
      </div>
      <div className="admin-panel-body">{children}</div>
    </div>
  );
}

export default function AdminAnalytics() {
  const { status, lastRoundSummary } = useAdminSocket();
  const settledId = lastRoundSummary?.round_id;

  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [busy, setBusy] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await getAdminAnalytics(days);
      if (n !== seq.current) return;
      setData(d);
      setError("");
      setUpdatedAt(new Date());
    } catch (e) {
      if (n === seq.current) setError(e?.message || "Failed to load analytics.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [days, settledId]); // a settled round re-creates `load`, so the page refreshes instantly

  usePolling(load, POLL_MS);

  /* ---------- downloadable tables (one definition feeds screen, Excel and PDF) ---------- */
  const tables = useMemo(() => {
    if (!data) return [];
    const traffic = Object.fromEntries(data.traffic.daily.map((t) => [t.date, t]));
    const dailyRows = data.daily
      .map((d) => ({ ...d, views: traffic[d.date]?.views ?? 0, visitors: traffic[d.date]?.visitors ?? 0 }))
      .reverse();
    const totalBets = data.cards.bets || 0;

    return [
      {
        id: "daily",
        title: "Daily performance",
        meta: `${data.days} days · KES`,
        rows: dailyRows,
        rowKey: (r) => r.date,
        columns: [
          { h: "Date", v: (r) => r.date },
          { h: "Page views", v: (r) => r.views, f: fmt0, num: true },
          { h: "Visitors", v: (r) => r.visitors, f: fmt0, num: true },
          { h: "Bets", v: (r) => r.bets, f: fmt0, num: true },
          { h: "Players", v: (r) => r.players, f: fmt0, num: true },
          { h: "Staked", v: (r) => r.staked, f: fmt, num: true },
          { h: "Paid out", v: (r) => r.paid, f: fmt, num: true },
          {
            h: "Revenue",
            v: (r) => r.revenue,
            f: fmt,
            num: true,
            r: (r) => <span className={r.revenue >= 0 ? "positive" : "negative"}>{fmt(r.revenue)}</span>,
          },
        ],
      },
      {
        id: "bands",
        title: "Stake size vs cash-out behaviour",
        meta: "1.5x–3x = the sweet spot",
        rows: data.stake_bands,
        rowKey: (r) => r.label,
        columns: [
          { h: "Stake (KES)", v: (r) => r.label },
          { h: "Bets", v: (r) => r.bets, f: fmt0, num: true },
          { h: "Share of bets %", v: (r) => r.share, f: (v) => `${v}%`, num: true },
          { h: "Cashed out", v: (r) => r.cashed, f: fmt0, num: true },
          { h: "Cash-out rate %", v: (r) => r.cashout_rate, f: (v) => `${v}%`, num: true },
          { h: "Avg cash-out (x)", v: (r) => r.avg_cashout, f: (v) => (v ? `${v.toFixed(2)}x` : "—"), num: true },
          {
            h: "Cashed out at 1.5x–3x %",
            v: (r) => r.in_range_share,
            f: (v) => `${v}%`,
            num: true,
            r: (r) => <strong>{r.in_range_share}%</strong>,
          },
          { h: "< 1.5x", v: (r) => r.buckets[0], f: fmt0, num: true },
          { h: "1.5–1.99x", v: (r) => r.buckets[1], f: fmt0, num: true },
          { h: "2–2.99x", v: (r) => r.buckets[2], f: fmt0, num: true },
          { h: "3–4.99x", v: (r) => r.buckets[3], f: fmt0, num: true },
          { h: "5–9.99x", v: (r) => r.buckets[4], f: fmt0, num: true },
          { h: "10x +", v: (r) => r.buckets[5], f: fmt0, num: true },
        ],
      },
      {
        id: "players",
        title: "Most active players",
        meta: `top 10 by bets · ${data.days} days`,
        rows: data.top_players,
        rowKey: (r) => r.user_id,
        columns: [
          {
            h: "Player",
            v: (r) => r.username,
            r: (r) => <Link className="admin-link" to={`/admin/users/${r.user_id}`}>{r.username}</Link>,
          },
          { h: "Bets", v: (r) => r.bets, f: fmt0, num: true },
          { h: "Total staked", v: (r) => r.staked, f: fmt, num: true },
          { h: "Average stake", v: (r) => r.avg_stake, f: fmt, num: true },
          { h: "Biggest stake", v: (r) => r.max_stake, f: fmt, num: true },
          { h: "Usually plays at", v: (r) => hh(r.peak_hour) },
          { h: "Bets in that hour %", v: (r) => r.peak_share, f: (v) => `${v}%`, num: true },
          {
            h: "Company result",
            v: (r) => r.company_result,
            f: signed0,
            num: true,
            r: (r) => <span className={r.company_result >= 0 ? "positive" : "negative"}>{signed0(r.company_result)}</span>,
          },
        ],
      },
      {
        id: "cashout",
        title: "Cash-out distribution",
        meta: "where players cash out",
        rows: data.cashout.buckets,
        rowKey: (r) => r.label,
        columns: [
          { h: "Cash-out multiplier", v: (r) => r.label },
          { h: "Cash-outs", v: (r) => r.count, f: fmt0, num: true },
          { h: "Share %", v: (r) => r.share, f: (v) => `${v}%`, num: true },
        ],
      },
      {
        id: "stakes",
        title: "Most common stakes",
        meta: "what players bet most often",
        rows: data.common_stakes,
        rowKey: (r) => r.amount,
        columns: [
          { h: "Stake (KES)", v: (r) => r.amount, f: fmt, num: true },
          { h: "Bets", v: (r) => r.bets, f: fmt0, num: true },
          { h: "Share of bets %", v: (r) => (totalBets ? Math.round((r.bets / totalBets) * 1000) / 10 : 0), f: (v) => `${v}%`, num: true },
        ],
      },
      {
        id: "pages",
        title: "Most visited pages",
        meta: `${data.days} days`,
        rows: data.traffic.top_pages,
        rowKey: (r) => r.path,
        columns: [
          { h: "Page", v: (r) => r.path },
          { h: "Views", v: (r) => r.views, f: fmt0, num: true },
          { h: "Unique visitors", v: (r) => r.visitors, f: fmt0, num: true },
          { h: "Share of views %", v: (r) => r.share, f: (v) => `${v}%`, num: true },
        ],
      },
      {
        id: "hourly",
        title: "Betting activity by hour",
        meta: "Africa/Nairobi time",
        rows: data.hourly.map((bets, h) => ({ h, bets })),
        rowKey: (r) => r.h,
        columns: [
          { h: "Hour", v: (r) => `${hh(r.h)}–${hh((r.h + 1) % 24)}` },
          { h: "Bets", v: (r) => r.bets, f: fmt0, num: true },
          { h: "Share of bets %", v: (r) => (totalBets ? Math.round((r.bets / totalBets) * 1000) / 10 : 0), f: (v) => `${v}%`, num: true },
        ],
      },
    ];
  }, [data]);

  const exportAll = async (kind) => {
    setBusy(kind);
    setError("");
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `betpesa-analytics-${stamp}`;
    try {
      if (kind === "xlsx") {
        await exportExcel(fileName, tables.map((t) => ({ name: t.title, columns: t.columns, rows: t.rows })));
      } else {
        await exportPdf({
          fileName,
          title: "Betpesa analytics",
          subtitle: `Last ${data.days} days (${data.range.from} to ${data.range.to}) · generated ${new Date().toLocaleString()}`,
          sections: tables.map((t) => ({ title: t.title, columns: t.columns, rows: t.rows })),
        });
      }
    } catch (e) {
      setError(e?.message || "Download failed — have you run `npm i xlsx jspdf jspdf-autotable`?");
    } finally {
      setBusy("");
    }
  };

  if (loading) return <div className="admin-loading">Loading analytics…</div>;
  if (!data) return <div className="admin-error">{error || "No data."}</div>;

  const c = data.cards;
  const live = status === "open";
  const tableById = Object.fromEntries(tables.map((t) => [t.id, t]));
  const dayLabels = data.daily.map((d) => shortDate(d.date));
  const revenueTone = c.revenue >= 0 ? "revenue" : "negative";
  const noTraffic = c.views === 0;

  const bandItems = data.stake_bands.map((b, i) => ({ label: `KES ${b.label}`, value: b.bets, color: BAND_COLORS[i] }));
  const cashSegments = data.cashout.buckets.map((b, i) => ({ label: b.label, color: BUCKET_COLORS[i] }));
  const stackedRows = data.stake_bands.map((b) => ({
    label: `KES ${b.label}`,
    values: b.buckets,
    note: b.cashed ? `${b.in_range_share}% in 1.5–3x · ${fmt0(b.cashed)} cash-outs` : "",
  }));

  return (
    <div>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Analytics</h1>
          <p className="admin-page-subtitle">
            Traffic, betting behaviour and revenue · {data.range.from} → {data.range.to} · Africa/Nairobi time
          </p>
        </div>
        <div className="admin-header-actions">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range" className="admin-select">
            {RANGES.map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" disabled={!!busy} onClick={() => exportAll("xlsx")}>
            <i className="bi bi-file-earmark-excel" /> {busy === "xlsx" ? "Preparing…" : "All → Excel"}
          </button>
          <button type="button" className="admin-btn admin-btn-sm admin-btn-secondary" disabled={!!busy} onClick={() => exportAll("pdf")}>
            <i className="bi bi-file-earmark-pdf" /> {busy === "pdf" ? "Preparing…" : "All → PDF"}
          </button>
          {updatedAt && <span className="admin-panel-meta">Updated {updatedAt.toLocaleTimeString()}</span>}
          <span className="admin-badge admin-badge-accent">
            <span className={`admin-live-dot${live ? "" : " stale"}`} />
            {live ? "Live" : "Polling"}
          </span>
        </div>
      </div>

      {error && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10, color: "var(--admin-negative)" }}>
          <i className="bi bi-exclamation-triangle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}

      {/* 5 stat cards */}
      <div className="admin-stat-grid">
        <StatCard
          label="Website views"
          value={fmt0(c.views)}
          icon="bi-eye"
          tone="accent"
          footer={`${fmt0(c.views_today)} today · ${c.mobile_share}% on mobile`}
        />
        <StatCard
          label="Unique visitors"
          value={fmt0(c.visitors)}
          icon="bi-people"
          footer={`${fmt0(c.online_now)} online now · ${fmt0(c.visitors_today)} today`}
        />
        <StatCard
          label="Bets placed"
          value={fmt0(c.bets)}
          icon="bi-dice-5"
          tone="warning"
          footer={`≈ ${fmt0(c.bets_per_day)} per day · peak ${hh(c.peak_hour)}`}
        />
        <StatCard
          label="Revenue (KES)"
          value={signed0(c.revenue)}
          icon="bi-cash-coin"
          tone={revenueTone}
          footer={`${signed0(c.revenue_today)} today · settled bets only`}
        />
        <StatCard
          label="Average stake (KES)"
          value={fmt(c.avg_stake)}
          icon="bi-bar-chart-steps"
          footer={`smallest ${fmt0(c.min_stake)} · largest ${fmt0(c.max_stake)}`}
        />
      </div>

      {/* plain-English findings */}
      <div className="admin-panel" style={{ marginBottom: 10 }}>
        <div className="admin-panel-header">
          <span className="admin-panel-title"><i className="bi bi-lightbulb" /> What the data says</span>
        </div>
        <ul className="admin-insights">
          {data.insights.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>

      {noTraffic && (
        <div className="admin-note" style={{ marginTop: 0, marginBottom: 10 }}>
          <i className="bi bi-info-circle" style={{ marginRight: 6 }} />
          No website visits recorded yet. Traffic starts counting once the tracker is live on betpesa.co.ke (see the
          setup steps) — betting analytics below already work from your existing data.
        </div>
      )}

      {/* charts: daily bets + revenue */}
      <div className="admin-grid-2 even">
        <Panel title="Bets per day" meta="line chart · bets and distinct players">
          <LineChart
            labels={dayLabels}
            series={[
              { name: "Bets", color: "var(--admin-accent)", values: data.daily.map((d) => d.bets), area: true },
              { name: "Players", color: "var(--admin-warning)", values: data.daily.map((d) => d.players) },
            ]}
          />
        </Panel>
        <Panel title="Revenue per day" meta="area chart · KES, settled bets">
          <LineChart
            labels={dayLabels}
            series={[{ name: "Revenue", color: "var(--admin-positive)", values: data.daily.map((d) => d.revenue), area: true }]}
          />
        </Panel>
      </div>

      {/* charts: website */}
      <div className="admin-grid-2">
        <Panel title="Website views & visitors" meta="line chart · per day">
          <LineChart
            labels={dayLabels}
            series={[
              { name: "Views", color: "var(--admin-accent)", values: data.traffic.daily.map((d) => d.views), area: true },
              { name: "Visitors", color: "#8b5cf6", values: data.traffic.daily.map((d) => d.visitors) },
            ]}
          />
        </Panel>
        <Panel title="Most visited pages" meta="horizontal bars">
          <HBarChart
            items={data.traffic.top_pages.slice(0, 8).map((p) => ({ label: p.path, value: p.views, sub: `${p.share}%` }))}
            color="#8b5cf6"
          />
          {data.traffic.referrers.length > 0 && (
            <div className="admin-panel-meta" style={{ marginTop: 8 }}>
              Top sources: {data.traffic.referrers.map((r) => `${r.source} (${r.views})`).join(" · ")}
            </div>
          )}
        </Panel>
      </div>

      {/* charts: when do people play */}
      <div className="admin-grid-2">
        <Panel title="When do people play?" meta="heatmap · weekday × hour (Nairobi time)">
          <Heatmap matrix={data.heatmap} rowLabels={WEEKDAYS} />
        </Panel>
        <Panel title="Bets by hour of day" meta="bar chart">
          <BarChart labels={HOURS} values={data.hourly} labelEvery={3} valueLabel="bets" />
        </Panel>
      </div>

      {/* charts: cash-outs and stakes */}
      <div className="admin-grid-2 even">
        <Panel
          title="Where do players cash out?"
          meta={`histogram · average ${data.cashout.average.toFixed(2)}x · ${data.cashout.in_range_share}% within 1.5x–3x`}
        >
          <BarChart
            labels={data.cashout.buckets.map((b) => b.label.replace("x", ""))}
            values={data.cashout.buckets.map((b) => b.count)}
            color="var(--admin-positive)"
            valueLabel="cash-outs"
          />
        </Panel>
        <Panel title="Share of bets by stake size" meta="donut · KES">
          <Donut items={bandItems} centerTop={fmt0(c.bets)} centerBottom="bets" />
        </Panel>
      </div>

      <div className="admin-grid-2">
        <Panel title="Stake size vs where they cash out" meta="100% stacked bars · greens = 1.5x–3x zone">
          <StackedBars rows={stackedRows} segments={cashSegments} />
        </Panel>
        <Panel
          title={data.top_player ? `${data.top_player.username} — when they play` : "Most active player"}
          meta={data.top_player ? `${data.top_player.bets} bets · avg KES ${fmt0(data.top_player.avg_stake)}` : ""}
        >
          {data.top_player ? (
            <BarChart labels={HOURS} values={data.top_player.hours} labelEvery={3} color="var(--admin-warning)" valueLabel="bets" height={150} />
          ) : (
            <div className="admin-empty">No bets yet.</div>
          )}
        </Panel>
      </div>

      {/* downloadable analysis tables */}
      <h2 className="admin-section-title">Analysis tables — download as Excel or PDF</h2>
      {["daily", "bands", "players"].map((id) => {
        const t = tableById[id];
        return <DataTableCard key={id} title={t.title} meta={t.meta} columns={t.columns} rows={t.rows} rowKey={t.rowKey} subtitle={`Last ${data.days} days`} />;
      })}
      <div className="admin-grid-2 even">
        {["cashout", "stakes"].map((id) => {
          const t = tableById[id];
          return <DataTableCard key={id} title={t.title} meta={t.meta} columns={t.columns} rows={t.rows} rowKey={t.rowKey} subtitle={`Last ${data.days} days`} />;
        })}
      </div>
      <div className="admin-grid-2 even">
        {["pages", "hourly"].map((id) => {
          const t = tableById[id];
          return <DataTableCard key={id} title={t.title} meta={t.meta} columns={t.columns} rows={t.rows} rowKey={t.rowKey} subtitle={`Last ${data.days} days`} />;
        })}
      </div>

      <p className="admin-note">
        Revenue counts settled bets only (staked − paid out) so rounds in progress don't distort it. Times use Nairobi
        time. Website figures are anonymous page views — a visitor is a browser, not a person, so someone using two
        devices counts twice.
      </p>
    </div>
  );
}