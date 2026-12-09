# api/admin_reports.py
"""
GET /api/v1/admin/reports/

One read-only endpoint that powers the admin Reports page:
  * position            -> what players hold vs what the company holds
  * withdrawal_risk     -> stress test: "if every eligible player withdrew today..."
  * rounds              -> last 50 settled rounds (staked / paid / company result)
  * odds_buckets        -> the same 50 rounds grouped by crash multiplier
  * rounds_summary      -> totals for those 50 rounds
"""
from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from .admin_permissions import IsPlatformAdmin
from .models import Bet, Deposit, GameRound, Wallet, Withdrawal
from .serializers import DAILY_WITHDRAWAL_LIMIT, MAX_WITHDRAWAL_AMOUNT, MIN_WITHDRAWAL_AMOUNT

ZERO = Decimal("0")
CENT = Decimal("0.01")
ROUND_COUNT = 50

# (label, lower bound inclusive, upper bound exclusive)
CRASH_BUCKETS = [
    ("< 1.50x", Decimal("0"), Decimal("1.50")),
    ("1.50–1.99x", Decimal("1.50"), Decimal("2.00")),
    ("2.00–4.99x", Decimal("2.00"), Decimal("5.00")),
    ("5.00–9.99x", Decimal("5.00"), Decimal("10.00")),
    ("10x +", Decimal("10.00"), None),
]


def _s(value):
    """Decimal -> fixed 2dp string."""
    return str(Decimal(value).quantize(CENT))


class AdminReportView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        now = timezone.now()

        # ------------------------------------------------------------------
        # 1. Position: players' money vs company money
        # ------------------------------------------------------------------
        deposits_done = (
            Deposit.objects.filter(status=Deposit.Status.COMPLETED).aggregate(v=Sum("amount"))["v"] or ZERO
        )
        withdrawals_done = (
            Withdrawal.objects.filter(status=Withdrawal.Status.COMPLETED).aggregate(v=Sum("amount"))["v"] or ZERO
        )
        # Pending withdrawals were already deducted from wallets at request time,
        # but the cash has not left the company yet.
        pending_withdrawals = (
            Withdrawal.objects.filter(status=Withdrawal.Status.PENDING).aggregate(v=Sum("amount"))["v"] or ZERO
        )
        wallet_liability = Wallet.objects.aggregate(v=Sum("balance"))["v"] or ZERO
        wallets_with_balance = Wallet.objects.filter(balance__gt=0).count()

        cash_in_hand = deposits_done - withdrawals_done          # ledger view of cash held
        owed_to_players = wallet_liability + pending_withdrawals  # what must be paid out eventually
        company_money = cash_in_hand - owed_to_players            # what is really the company's

        confirmed = Bet.objects.exclude(status__in=[Bet.Status.PENDING, Bet.Status.REFUNDED])
        booked_staked = confirmed.aggregate(v=Sum("amount"))["v"] or ZERO
        booked_payout = (
            Bet.objects.filter(status=Bet.Status.CASHED_OUT).aggregate(v=Sum("payout"))["v"] or ZERO
        )
        platform_revenue = booked_staked - booked_payout

        # ------------------------------------------------------------------
        # 2. Withdrawal stress test
        #    Each eligible player can withdraw min(balance, daily limit left).
        #    (The per-transaction cap doesn't reduce the total: they can make
        #    several withdrawals until the rolling 24h limit is used up.)
        # ------------------------------------------------------------------
        since = now - timedelta(hours=24)
        used_24h = {
            row["user_id"]: row["v"]
            for row in Withdrawal.objects.filter(created_at__gte=since)
            .exclude(status__in=[Withdrawal.Status.FAILED, Withdrawal.Status.REJECTED])
            .values("user_id")
            .annotate(v=Sum("amount"))
        }

        max_withdrawable = ZERO
        users_can_withdraw = 0
        wallets = Wallet.objects.filter(
            balance__gte=MIN_WITHDRAWAL_AMOUNT, user__is_active=True
        ).values_list("user_id", "balance")
        for user_id, balance in wallets:
            remaining = DAILY_WITHDRAWAL_LIMIT - used_24h.get(user_id, ZERO)
            can = min(balance, remaining)
            if can >= MIN_WITHDRAWAL_AMOUNT:
                max_withdrawable += can
                users_can_withdraw += 1

        cash_available = cash_in_hand - pending_withdrawals
        cash_after = cash_available - max_withdrawable
        coverage = (cash_available / max_withdrawable) if max_withdrawable > 0 else None

        # ------------------------------------------------------------------
        # 3. Last 50 settled rounds
        # ------------------------------------------------------------------
        live_status = Q(bets__status__in=[Bet.Status.ACTIVE, Bet.Status.CASHED_OUT, Bet.Status.LOST])
        won_status = Q(bets__status=Bet.Status.CASHED_OUT)

        round_rows = list(
            GameRound.objects.filter(status__in=[GameRound.Status.CRASHED, GameRound.Status.SETTLED])
            .annotate(
                total_staked=Sum("bets__amount", filter=live_status),
                total_payout=Sum("bets__payout", filter=won_status),
                bet_count=Count("bets", filter=live_status),
                winners=Count("bets", filter=won_status),
                players=Count("bets__user", filter=live_status, distinct=True),
            )
            .order_by("-created_at")[:ROUND_COUNT]
        )

        rounds = []
        buckets = [
            {"label": label, "lo": lo, "hi": hi, "rounds": 0, "staked": ZERO, "payout": ZERO}
            for label, lo, hi in CRASH_BUCKETS
        ]
        tot_staked = tot_payout = ZERO
        company_won = players_won = even = no_bets = 0

        for r in round_rows:
            staked = r.total_staked or ZERO
            payout = r.total_payout or ZERO
            net = staked - payout
            bets = r.bet_count or 0

            if bets == 0:
                result = "none"
                no_bets += 1
            elif net > 0:
                result = "company"
                company_won += 1
            elif net < 0:
                result = "players"
                players_won += 1
            else:
                result = "even"
                even += 1

            if bets > 0:
                tot_staked += staked
                tot_payout += payout
                for b in buckets:
                    if r.crash_multiplier >= b["lo"] and (b["hi"] is None or r.crash_multiplier < b["hi"]):
                        b["rounds"] += 1
                        b["staked"] += staked
                        b["payout"] += payout
                        break

            when = r.crashed_at or r.created_at
            rounds.append({
                "round_id": r.round_id,
                "crash_multiplier": _s(r.crash_multiplier),
                "players": r.players or 0,
                "bets": bets,
                "winners": r.winners or 0,
                "losers": max(bets - (r.winners or 0), 0),
                "staked": _s(staked),
                "payout": _s(payout),
                "net": _s(net),
                "result": result,
                "at": when.isoformat() if when else None,
            })

        tot_net = tot_staked - tot_payout
        rtp = (tot_payout / tot_staked * 100) if tot_staked > 0 else ZERO

        return Response({
            "generated_at": now.isoformat(),
            "position": {
                "deposits_completed": _s(deposits_done),
                "withdrawals_completed": _s(withdrawals_done),
                "pending_withdrawals": _s(pending_withdrawals),
                "cash_in_hand": _s(cash_in_hand),
                "wallet_liability": _s(wallet_liability),
                "wallets_with_balance": wallets_with_balance,
                "owed_to_players": _s(owed_to_players),
                "company_money": _s(company_money),
                "platform_revenue": _s(platform_revenue),
            },
            "withdrawal_risk": {
                "min_withdrawal": _s(MIN_WITHDRAWAL_AMOUNT),
                "per_tx_limit": _s(MAX_WITHDRAWAL_AMOUNT),
                "daily_limit": _s(DAILY_WITHDRAWAL_LIMIT),
                "users_can_withdraw": users_can_withdraw,
                "max_withdrawable_today": _s(max_withdrawable),
                "cash_available": _s(cash_available),
                "cash_after_max_withdrawals": _s(cash_after),
                "coverage_ratio": _s(coverage) if coverage is not None else None,
            },
            "rounds": rounds,
            "odds_buckets": [
                {
                    "label": b["label"],
                    "rounds": b["rounds"],
                    "staked": _s(b["staked"]),
                    "payout": _s(b["payout"]),
                    "net": _s(b["staked"] - b["payout"]),
                }
                for b in buckets
            ],
            "rounds_summary": {
                "rounds": len(rounds),
                "rounds_with_bets": len(rounds) - no_bets,
                "company_won_rounds": company_won,
                "players_won_rounds": players_won,
                "even_rounds": even,
                "total_staked": _s(tot_staked),
                "total_payout": _s(tot_payout),
                "house_net": _s(tot_net),
                "rtp": _s(rtp),
            },
        })