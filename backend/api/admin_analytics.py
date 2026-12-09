# api/admin_analytics.py
"""
POST /api/v1/track/pageview/     public, anonymous page-view beacon from the player site
GET  /api/v1/admin/analytics/    ?days=7|14|30|90  — everything the Analytics page needs

All "time of day" numbers use Africa/Nairobi (override with settings.ANALYTICS_TIMEZONE).
The analytics response is cached for a few seconds so many open admin tabs don't
each run the heavy aggregations.
"""
import re
from collections import defaultdict
from datetime import datetime, time as dtime, timedelta
from decimal import Decimal
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.cache import cache
from django.db.models import Avg, Case, CharField, Count, Max, Min, Q, Sum, Value, When
from django.db.models.functions import ExtractHour, ExtractWeekDay, TruncDate
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .admin_permissions import IsPlatformAdmin
from .models import PageView
from .models import Bet

TZ = ZoneInfo(getattr(settings, "ANALYTICS_TIMEZONE", "Africa/Nairobi"))
CACHE_SECONDS = 8
ALLOWED_DAYS = (7, 14, 30, 90)
ZERO = Decimal("0")

LIVE = [Bet.Status.ACTIVE, Bet.Status.CASHED_OUT, Bet.Status.LOST]
SETTLED = [Bet.Status.CASHED_OUT, Bet.Status.LOST]

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

# cash-out multiplier buckets: (label, lower inclusive, upper exclusive)
CASH_BUCKETS = [
    ("< 1.50x", None, Decimal("1.50")),
    ("1.50–1.99x", Decimal("1.50"), Decimal("2.00")),
    ("2.00–2.99x", Decimal("2.00"), Decimal("3.00")),
    ("3.00–4.99x", Decimal("3.00"), Decimal("5.00")),
    ("5.00–9.99x", Decimal("5.00"), Decimal("10.00")),
    ("10x +", Decimal("10.00"), None),
]
RANGE_LO, RANGE_HI = Decimal("1.50"), Decimal("3.00")  # the "sweet spot" range being analysed

# stake bands: (label, upper bound inclusive) — the last band is open-ended
BANDS = [
    ("Up to 50", Decimal("50")),
    ("51–200", Decimal("200")),
    ("201–500", Decimal("500")),
    ("501–999", Decimal("999.99")),
    ("1,000+", None),
]


# ============================================================
# Helpers
# ============================================================
def _f(v, nd=2):
    return round(float(v or 0), nd)


def _pct(a, b):
    return round(a / b * 100, 1) if b else 0.0


def _hh(h):
    return f"{h:02d}:00"


def _bucket_q(lo, hi):
    q = Q(cashout_multiplier__isnull=False)
    if lo is not None:
        q &= Q(cashout_multiplier__gte=lo)
    if hi is not None:
        q &= Q(cashout_multiplier__lt=hi)
    return q


# ============================================================
# Public tracker
# ============================================================
BOT_RE = re.compile(r"bot|crawl|spider|slurp|headless|lighthouse|preview|monitor", re.I)
ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,40}$")
MOBILE_RE = re.compile(r"Mobi|Android|iPhone|iPad", re.I)


class TrackThrottle(AnonRateThrottle):
    scope = "track"
    rate = "120/min"  # per IP; set here so settings.py needs no new entry


class TrackPageViewView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []  # a stale/invalid JWT must never make this endpoint fail
    throttle_classes = [TrackThrottle]

    def post(self, request):
        ua = request.META.get("HTTP_USER_AGENT", "")
        if BOT_RE.search(ua):
            return Response(status=status.HTTP_204_NO_CONTENT)

        path = str(request.data.get("path", "")).split("?")[0].split("#")[0].strip().lower()[:300]
        visitor_id = str(request.data.get("visitor_id", ""))
        session_id = str(request.data.get("session_id", ""))

        if not path.startswith("/") or not ID_RE.match(visitor_id):
            return Response({"error": {"message": "Bad request."}}, status=status.HTTP_400_BAD_REQUEST)
        if path.startswith("/admin"):
            return Response(status=status.HTTP_204_NO_CONTENT)  # never track the back office
        if len(path) > 1:
            path = path.rstrip("/") or "/"

        referrer = str(request.data.get("referrer", "")).strip().lower()[:200]
        if "://" in referrer:
            referrer = urlparse(referrer).hostname or ""
        referrer = referrer.removeprefix("www.")

        PageView.objects.create(
            path=path,
            visitor_id=visitor_id,
            session_id=session_id if ID_RE.match(session_id) else "",
            referrer=referrer,
            device="mobile" if MOBILE_RE.search(ua) else "desktop",
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# ============================================================
# Admin analytics
# ============================================================
def _build(days):
    now = timezone.now()
    local_now = now.astimezone(TZ)
    start_date = local_now.date() - timedelta(days=days - 1)
    start = datetime.combine(start_date, dtime.min, tzinfo=TZ)
    today_start = datetime.combine(local_now.date(), dtime.min, tzinfo=TZ)
    dates = [start_date + timedelta(days=i) for i in range(days)]

    bets = Bet.objects.filter(placed_at__gte=start, status__in=LIVE)

    # ---- daily bets / revenue -------------------------------------------------
    by_day = {
        r["d"]: r
        for r in bets.annotate(d=TruncDate("placed_at", tzinfo=TZ))
        .order_by().values("d")
        .annotate(
            n=Count("id"),
            players=Count("user", distinct=True),
            staked=Sum("amount"),
            paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)),
            settled_staked=Sum("amount", filter=Q(status__in=SETTLED)),
        )
    }
    daily = []
    for d in dates:
        r = by_day.get(d)
        revenue = ((r["settled_staked"] or ZERO) - (r["paid"] or ZERO)) if r else ZERO
        daily.append({
            "date": d.isoformat(),
            "bets": r["n"] if r else 0,
            "players": r["players"] if r else 0,
            "staked": _f(r["staked"]) if r else 0,
            "paid": _f(r["paid"]) if r else 0,
            "revenue": _f(revenue),
        })

    # ---- time of day: weekday x hour heatmap + hourly totals ------------------
    matrix = [[0] * 24 for _ in range(7)]
    for r in (
        bets.annotate(h=ExtractHour("placed_at", tzinfo=TZ), w=ExtractWeekDay("placed_at", tzinfo=TZ))
        .order_by().values("w", "h").annotate(n=Count("id"))
    ):
        matrix[(r["w"] + 5) % 7][r["h"]] += r["n"]  # Django: 1=Sunday -> our 0=Monday
    hourly = [sum(matrix[d][h] for d in range(7)) for h in range(24)]
    weekday_totals = [sum(row) for row in matrix]

    # ---- stake size ------------------------------------------------------------
    st = bets.aggregate(n=Count("id"), avg=Avg("amount"), mx=Max("amount"), mn=Min("amount"), total=Sum("amount"))
    total_bets = st["n"] or 0
    common_stakes = [
        {"amount": _f(r["amount"]), "bets": r["n"]}
        for r in bets.order_by().values("amount").annotate(n=Count("id")).order_by("-n")[:8]
    ]

    # ---- cash-out multipliers ------------------------------------------------
    cashed_q = Q(status=Bet.Status.CASHED_OUT, cashout_multiplier__isnull=False)
    range_q = Q(cashout_multiplier__gte=RANGE_LO, cashout_multiplier__lte=RANGE_HI)
    agg = bets.filter(cashed_q).aggregate(
        total=Count("id"),
        avg=Avg("cashout_multiplier"),
        in_range=Count("id", filter=range_q),
        **{f"b{i}": Count("id", filter=_bucket_q(lo, hi)) for i, (_, lo, hi) in enumerate(CASH_BUCKETS)},
    )
    cash_total = agg["total"] or 0
    cashout_buckets = [
        {"label": label, "count": agg[f"b{i}"], "share": _pct(agg[f"b{i}"], cash_total)}
        for i, (label, _, _) in enumerate(CASH_BUCKETS)
    ]

    # ---- stake band x cash-out bucket ------------------------------------------
    band_expr = Case(
        *[When(amount__lte=ub, then=Value(label)) for label, ub in BANDS[:-1]],
        default=Value(BANDS[-1][0]),
        output_field=CharField(),
    )
    by_band = {
        r["band"]: r
        for r in bets.annotate(band=band_expr).order_by().values("band").annotate(
            n=Count("id"),
            settled=Count("id", filter=Q(status__in=SETTLED)),
            cashed=Count("id", filter=cashed_q),
            avg_cash=Avg("cashout_multiplier", filter=cashed_q),
            staked=Sum("amount"),
            in_range=Count("id", filter=cashed_q & range_q),
            **{f"b{i}": Count("id", filter=cashed_q & _bucket_q(lo, hi)) for i, (_, lo, hi) in enumerate(CASH_BUCKETS)},
        )
    }
    stake_bands = []
    for label, _ in BANDS:
        r = by_band.get(label)
        n = r["n"] if r else 0
        cashed = r["cashed"] if r else 0
        settled = r["settled"] if r else 0
        stake_bands.append({
            "label": label,
            "bets": n,
            "share": _pct(n, total_bets),
            "staked": _f(r["staked"]) if r else 0,
            "settled": settled,
            "cashed": cashed,
            "cashout_rate": _pct(cashed, settled),
            "avg_cashout": _f(r["avg_cash"]) if r and r["avg_cash"] else 0,
            "in_range": r["in_range"] if r else 0,
            "in_range_share": _pct(r["in_range"], cashed) if r else 0,
            "buckets": [r[f"b{i}"] if r else 0 for i in range(len(CASH_BUCKETS))],
        })

    # ---- most active players ---------------------------------------------------
    top_rows = list(
        bets.order_by().values("user_id", "user__username")
        .annotate(
            n=Count("id"),
            staked=Sum("amount"),
            avg=Avg("amount"),
            mx=Max("amount"),
            paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)),
            settled_staked=Sum("amount", filter=Q(status__in=SETTLED)),
        )
        .order_by("-n")[:10]
    )
    hours_by_user = defaultdict(lambda: [0] * 24)
    ids = [r["user_id"] for r in top_rows]
    if ids:
        for r in (
            bets.filter(user_id__in=ids)
            .annotate(h=ExtractHour("placed_at", tzinfo=TZ))
            .order_by().values("user_id", "h").annotate(c=Count("id"))
        ):
            hours_by_user[r["user_id"]][r["h"]] = r["c"]

    top_players = []
    for r in top_rows:
        hrs = hours_by_user[r["user_id"]]
        peak = max(range(24), key=lambda h: hrs[h])
        top_players.append({
            "user_id": r["user_id"],
            "username": r["user__username"],
            "bets": r["n"],
            "staked": _f(r["staked"]),
            "avg_stake": _f(r["avg"]),
            "max_stake": _f(r["mx"]),
            "peak_hour": peak,
            "peak_share": _pct(hrs[peak], r["n"]),
            "company_result": _f((r["settled_staked"] or ZERO) - (r["paid"] or ZERO)),
            "hours": hrs,
        })
    top_player = top_players[0] if top_players else None

    # ---- website traffic --------------------------------------------------------
    pv = PageView.objects.filter(created_at__gte=start)
    pv_total = pv.aggregate(views=Count("id"), visitors=Count("visitor_id", distinct=True))
    pv_today = PageView.objects.filter(created_at__gte=today_start).aggregate(
        views=Count("id"), visitors=Count("visitor_id", distinct=True)
    )
    online_now = (
        PageView.objects.filter(created_at__gte=now - timedelta(minutes=5)).values("visitor_id").distinct().count()
    )
    traffic_by_day = {
        r["d"]: r
        for r in pv.annotate(d=TruncDate("created_at", tzinfo=TZ)).order_by().values("d")
        .annotate(views=Count("id"), visitors=Count("visitor_id", distinct=True))
    }
    traffic_daily = [
        {
            "date": d.isoformat(),
            "views": traffic_by_day[d]["views"] if d in traffic_by_day else 0,
            "visitors": traffic_by_day[d]["visitors"] if d in traffic_by_day else 0,
        }
        for d in dates
    ]
    views_total = pv_total["views"] or 0
    top_pages = [
        {"path": r["path"], "views": r["views"], "visitors": r["visitors"], "share": _pct(r["views"], views_total)}
        for r in pv.order_by().values("path")
        .annotate(views=Count("id"), visitors=Count("visitor_id", distinct=True))
        .order_by("-views")[:10]
    ]
    referrers = [
        {"source": r["referrer"], "views": r["views"]}
        for r in pv.exclude(referrer="").order_by().values("referrer").annotate(views=Count("id")).order_by("-views")[:6]
    ]
    mobile_views = pv.filter(device="mobile").count()

    # ---- cards -------------------------------------------------------------------
    revenue_total = sum(d["revenue"] for d in daily)
    peak_hour = max(range(24), key=lambda h: hourly[h]) if total_bets else None

    # ---- plain-English insights --------------------------------------------------
    insights = []
    if total_bets:
        peak_day = max(range(7), key=lambda i: weekday_totals[i])
        insights.append(
            f"Busiest time is {_hh(peak_hour)}–{_hh((peak_hour + 1) % 24)} ({_pct(hourly[peak_hour], total_bets)}% of all bets); "
            f"busiest day is {WEEKDAYS[peak_day]}."
        )
        if cash_total:
            best = max(cashout_buckets, key=lambda b: b["count"])
            insights.append(
                f"Most players cash out at {best['label']} ({best['share']}% of cash-outs). "
                f"{_pct(agg['in_range'], cash_total)}% cash out between {RANGE_LO}x and {RANGE_HI}x; "
                f"the average cash-out is {_f(agg['avg'])}x."
            )
        with_cash = [b for b in stake_bands if b["cashed"] >= 5]
        if len(with_cash) >= 2:
            lo_b, hi_b = with_cash[0], with_cash[-1]
            insights.append(
                f"Stake {lo_b['label']}: {lo_b['in_range_share']}% of cash-outs land in {RANGE_LO}x–{RANGE_HI}x "
                f"(average {lo_b['avg_cashout']}x). Stake {hi_b['label']}: {hi_b['in_range_share']}% "
                f"(average {hi_b['avg_cashout']}x)."
            )
        insights.append(
            f"Average stake is KES {_f(st['avg'])}; smallest KES {_f(st['mn'])}, largest KES {_f(st['mx'])}."
        )
        if top_player:
            insights.append(
                f"Most active player is {top_player['username']}: {top_player['bets']} bets, usually around "
                f"{_hh(top_player['peak_hour'])}, average stake KES {top_player['avg_stake']}."
            )
    else:
        insights.append("No bets in this period yet.")

    return {
        "generated_at": now.isoformat(),
        "days": days,
        "range": {"from": start_date.isoformat(), "to": local_now.date().isoformat()},
        "cards": {
            "views": views_total,
            "views_today": pv_today["views"] or 0,
            "visitors": pv_total["visitors"] or 0,
            "visitors_today": pv_today["visitors"] or 0,
            "online_now": online_now,
            "mobile_share": _pct(mobile_views, views_total),
            "bets": total_bets,
            "bets_per_day": round(total_bets / days, 1),
            "peak_hour": peak_hour,
            "revenue": _f(revenue_total),
            "revenue_today": daily[-1]["revenue"] if daily else 0,
            "avg_stake": _f(st["avg"]),
            "min_stake": _f(st["mn"]),
            "max_stake": _f(st["mx"]),
        },
        "traffic": {"daily": traffic_daily, "top_pages": top_pages, "referrers": referrers},
        "daily": daily,
        "hourly": hourly,
        "heatmap": matrix,
        "cashout": {
            "total": cash_total,
            "average": _f(agg["avg"]),
            "in_range": agg["in_range"] or 0,
            "in_range_share": _pct(agg["in_range"] or 0, cash_total),
            "range": [float(RANGE_LO), float(RANGE_HI)],
            "buckets": cashout_buckets,
        },
        "stake_bands": stake_bands,
        "common_stakes": common_stakes,
        "top_players": top_players,
        "top_player": top_player,
        "insights": insights,
    }


class AdminAnalyticsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        try:
            days = int(request.query_params.get("days", 30))
        except (TypeError, ValueError):
            days = 30
        if days not in ALLOWED_DAYS:
            days = 30
        data = cache.get_or_set(f"admin_analytics:{days}", lambda: _build(days), CACHE_SECONDS)
        return Response(data)