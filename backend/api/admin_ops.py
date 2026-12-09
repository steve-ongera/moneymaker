# api/admin_ops.py
"""
Admin operations endpoints:

  GET  /admin/withdrawals/                 list + summary (+ review flags on pending rows)
  POST /admin/withdrawals/<uuid>/action/   {action: complete|reject, note, receipt}
  GET  /admin/deposits/                    list + summary
  POST /admin/deposits/<uuid>/action/      {action: requery|credit, note, receipt}
  GET  /admin/users/<id>/                  full user profile
  POST /admin/users/<id>/action/           {action: freeze|unfreeze|verify|unverify, reason}
  GET  /admin/audit/                       audit log (scope: admin|security|player|all) + summary
  GET  /admin/risk/                        risk flags
  GET  /admin/bets/                        every bet, filterable
"""
import logging
import math
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction
from django.db.models import Count, Max, Min, Q, Sum
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from . import mpesa
from .admin_permissions import IsPlatformAdmin
from .models import AuditLog, Bet, Deposit, User, Wallet, WalletTransaction, Withdrawal
from .serializers import DAILY_WITHDRAWAL_LIMIT
from .wallet import WalletService

logger = logging.getLogger(__name__)

ZERO = Decimal("0")
CENT = Decimal("0.01")

# ---- risk thresholds (tune freely) -------------------------------------------
LARGE_WITHDRAWAL = Decimal("30000")
NEW_ACCOUNT_HOURS = 48
MIN_TURNOVER = Decimal("1")        # staked in last 7d should be >= 1x deposits in last 7d
NEAR_LIMIT_RATIO = Decimal("0.8")  # >= 80% of the 24h withdrawal limit used
STUCK_MINUTES = 3                  # PENDING deposit older than this = "stuck"
BIG_WIN_MIN = Decimal("5000")      # 24h net win to appear in "big winners"
RATE_MIN_BETS = 30
RATE_THRESHOLD = Decimal("0.75")   # win rate (cashed out / settled bets) to flag
SHARED_IP_MIN = 3                  # accounts seen on one IP in 7 days

LIVE_BET = [Bet.Status.ACTIVE, Bet.Status.CASHED_OUT, Bet.Status.LOST]
SETTLED_BET = [Bet.Status.CASHED_OUT, Bet.Status.LOST]


# ============================================================
# Helpers
# ============================================================
def _s(value):
    return str(Decimal(value or 0).quantize(CENT))


def _iso(dt):
    return dt.isoformat() if dt else None


def _err(message, code=status.HTTP_400_BAD_REQUEST):
    return Response({"error": {"message": message}}, status=code)


def _audit(user, action, meta=None, request=None):
    AuditLog.objects.create(
        user=user,
        action=action,
        meta=meta or {},
        ip_address=request.META.get("REMOTE_ADDR") if request else None,
    )


def _notify_user(user_id, payload):
    try:
        async_to_sync(get_channel_layer().group_send)(
            f"user_{user_id}", {"type": "user.event", "payload": payload}
        )
    except Exception:  # never fail an admin action because a socket push failed
        logger.warning("WebSocket notify failed for user %s", user_id, exc_info=True)


def _push_balance(user, amount, tx_type):
    wallet = WalletService.get_or_create_wallet(user)
    _notify_user(user.id, {
        "type": "wallet.updated",
        "balance": str(wallet.balance),
        "amount": str(amount),
        "tx_type": tx_type,
    })


def _page(request, qs, default_size=25, max_size=100):
    q = request.query_params
    try:
        page = max(int(q.get("page", 1)), 1)
    except (TypeError, ValueError):
        page = 1
    try:
        size = min(max(int(q.get("page_size", default_size)), 1), max_size)
    except (TypeError, ValueError):
        size = default_size
    total = qs.count()
    pages = max(math.ceil(total / size), 1)
    page = min(page, pages)
    objs = list(qs[(page - 1) * size: page * size])
    return objs, {"count": total, "page": page, "pages": pages, "page_size": size}


def _activity_maps(user_ids, now):
    """Per-user: withdrawn in last 24h, deposited in last 7d, staked in last 7d."""
    if not user_ids:
        return {}, {}, {}
    since24 = now - timedelta(hours=24)
    since7 = now - timedelta(days=7)
    used = {
        r["user_id"]: r["v"]
        for r in Withdrawal.objects.filter(user_id__in=user_ids, created_at__gte=since24)
        .exclude(status__in=[Withdrawal.Status.FAILED, Withdrawal.Status.REJECTED])
        .order_by().values("user_id").annotate(v=Sum("amount"))
    }
    deps = {
        r["user_id"]: r["v"]
        for r in Deposit.objects.filter(
            user_id__in=user_ids, status=Deposit.Status.COMPLETED, created_at__gte=since7
        ).order_by().values("user_id").annotate(v=Sum("amount"))
    }
    staked = {
        r["user_id"]: r["v"]
        for r in Bet.objects.filter(user_id__in=user_ids, created_at__gte=since7)
        .exclude(status__in=[Bet.Status.PENDING, Bet.Status.REFUNDED])
        .order_by().values("user_id").annotate(v=Sum("amount"))
    }
    return used, deps, staked


def _flags(w, now, used, deps, staked):
    flags = []
    if w.amount >= LARGE_WITHDRAWAL:
        flags.append({"code": "large", "label": f"Large (≥ {LARGE_WITHDRAWAL:,.0f})"})
    age_h = (now - w.user.date_joined).total_seconds() / 3600
    if age_h < NEW_ACCOUNT_HOURS:
        flags.append({"code": "new_account", "label": f"Account {age_h:.0f}h old"})
    dep = deps.get(w.user_id, ZERO)
    st = staked.get(w.user_id, ZERO)
    if dep > 0 and st < dep * MIN_TURNOVER:
        flags.append({"code": "low_turnover", "label": f"Played {st / dep:.1f}× deposits"})
    if used.get(w.user_id, ZERO) >= DAILY_WITHDRAWAL_LIMIT * NEAR_LIMIT_RATIO:
        flags.append({"code": "near_limit", "label": "Near daily limit"})
    return flags


def _withdrawal_row(w, flags):
    wallet = getattr(w.user, "wallet", None)
    return {
        "id": str(w.id),
        "user_id": w.user_id,
        "username": w.user.username,
        "phone": w.user.phone_number or "",
        "amount": _s(w.amount),
        "status": w.status,
        "reference": w.reference,
        "wallet_balance": _s(wallet.balance) if wallet else None,
        "flags": flags,
        "created_at": _iso(w.created_at),
        "updated_at": _iso(w.updated_at),
    }


def _deposit_row(d, now):
    age_min = (now - d.created_at).total_seconds() / 60
    return {
        "id": str(d.id),
        "user_id": d.user_id,
        "username": d.user.username,
        "phone": d.phone_number or d.user.phone_number or "",
        "amount": _s(d.amount),
        "status": d.status,
        "reference": d.reference,
        "checkout_request_id": d.checkout_request_id or "",
        "mpesa_receipt": d.mpesa_receipt or "",
        "result_desc": d.result_desc or "",
        "stuck": d.status == Deposit.Status.PENDING and age_min > STUCK_MINUTES,
        "created_at": _iso(d.created_at),
    }


def _bet_row(b):
    net = None
    if b.status == Bet.Status.CASHED_OUT:
        net = (b.payout or ZERO) - b.amount
    elif b.status == Bet.Status.LOST:
        net = -b.amount
    crash = None
    if b.round.status in ("CRASHED", "SETTLED"):
        crash = _s(b.round.crash_multiplier)
    return {
        "id": str(b.id),
        "user_id": b.user_id,
        "username": b.user.username,
        "round_id": b.round.round_id,
        "crash_multiplier": crash,
        "amount": _s(b.amount),
        "status": b.status,
        "auto_cashout_multiplier": _s(b.auto_cashout_multiplier) if b.auto_cashout_multiplier else None,
        "cashout_multiplier": _s(b.cashout_multiplier) if b.cashout_multiplier else None,
        "payout": _s(b.payout) if b.payout else None,
        "net": _s(net) if net is not None else None,  # player's result (+ player won, − company won)
        "placed_at": _iso(b.placed_at),
    }


# ============================================================
# Withdrawals
# ============================================================
class AdminWithdrawalsListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        now = timezone.now()
        st = request.query_params.get("status", "").upper()
        search = request.query_params.get("search", "").strip()

        qs = Withdrawal.objects.select_related("user__wallet")
        if st in Withdrawal.Status.values:
            qs = qs.filter(status=st)
        if search:
            qs = qs.filter(
                Q(user__username__icontains=search)
                | Q(user__phone_number__icontains=search)
                | Q(reference__icontains=search)
            )
        qs = qs.order_by("created_at" if st == Withdrawal.Status.PENDING else "-created_at")

        objs, meta = _page(request, qs)
        pending_users = {w.user_id for w in objs if w.status == Withdrawal.Status.PENDING}
        used, deps, staked = _activity_maps(pending_users, now)
        results = [
            _withdrawal_row(
                w, _flags(w, now, used, deps, staked) if w.status == Withdrawal.Status.PENDING else []
            )
            for w in objs
        ]

        since = now - timedelta(hours=24)
        pend = Withdrawal.objects.filter(status=Withdrawal.Status.PENDING).aggregate(
            c=Count("id"), v=Sum("amount"), oldest=Min("created_at")
        )
        paid = Withdrawal.objects.filter(status=Withdrawal.Status.COMPLETED, updated_at__gte=since).aggregate(
            c=Count("id"), v=Sum("amount")
        )
        closed = Withdrawal.objects.filter(
            status__in=[Withdrawal.Status.REJECTED, Withdrawal.Status.FAILED], updated_at__gte=since
        ).count()

        return Response({
            **meta,
            "results": results,
            "summary": {
                "pending_count": pend["c"] or 0,
                "pending_amount": _s(pend["v"]),
                "oldest_pending_at": _iso(pend["oldest"]),
                "paid_24h_count": paid["c"] or 0,
                "paid_24h_amount": _s(paid["v"]),
                "rejected_24h_count": closed,
            },
        })


class AdminWithdrawalActionView(APIView):
    """
    complete -> mark as paid (you sent the money via M-Pesa B2C / paybill)
    reject   -> refund the wallet and mark REJECTED (reason required)
    """
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        action = request.data.get("action")
        note = str(request.data.get("note", "")).strip()
        receipt = str(request.data.get("receipt", "")).strip()[:40]

        if action not in ("complete", "reject"):
            return _err("Invalid action.")
        if action == "reject" and len(note) < 3:
            return _err("A reason is required to reject a withdrawal.")

        refund_user = None
        with transaction.atomic():
            w = Withdrawal.objects.select_for_update().filter(pk=pk).first()
            if not w:
                return _err("Withdrawal not found.", status.HTTP_404_NOT_FOUND)
            if w.status != Withdrawal.Status.PENDING:
                return _err(f"Already {w.status.lower()} — nothing to do.", status.HTTP_409_CONFLICT)

            if action == "complete":
                w.status = Withdrawal.Status.COMPLETED
            else:
                wallet, _ = Wallet.objects.select_for_update().get_or_create(user_id=w.user_id)
                wallet.balance += w.amount
                wallet.save(update_fields=["balance", "updated_at"])
                WalletTransaction.objects.create(
                    wallet=wallet,
                    user_id=w.user_id,
                    tx_type=WalletTransaction.TxType.REFUND,
                    amount=w.amount,
                    balance_after=wallet.balance,
                    reference=f"REFUND:{w.reference}"[:64],
                    metadata={"withdrawal_id": str(w.id), "reason": note, "by": request.user.username},
                )
                w.status = Withdrawal.Status.REJECTED
                refund_user = w.user
            w.save(update_fields=["status", "updated_at"])

        _audit(
            request.user,
            "admin.withdrawal.completed" if action == "complete" else "admin.withdrawal.rejected",
            {
                "withdrawal_id": str(w.id),
                "reference": w.reference,
                "user": w.user.username,
                "amount": str(w.amount),
                "note": note,
                "receipt": receipt,
            },
            request,
        )
        if refund_user:
            _push_balance(refund_user, w.amount, "REFUND")

        return Response({
            "success": True,
            "status": w.status,
            "message": "Marked as paid." if action == "complete" else "Rejected and refunded to the player's wallet.",
        })


# ============================================================
# Deposits
# ============================================================
def _credit_deposit_locked(deposit, receipt, desc, prefix):
    """Call inside transaction.atomic() with the deposit row locked."""
    deposit.status = Deposit.Status.COMPLETED
    deposit.mpesa_receipt = (receipt or "")[:32]
    deposit.result_desc = desc[:255]
    deposit.save()
    ref = f"MPESA:{receipt}" if receipt else f"{prefix}:{deposit.reference}"
    WalletService.deposit(user=deposit.user, amount=deposit.amount, reference=ref[:64])


class AdminDepositsListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        now = timezone.now()
        st = request.query_params.get("status", "").upper()
        search = request.query_params.get("search", "").strip()

        qs = Deposit.objects.select_related("user")
        if st in Deposit.Status.values:
            qs = qs.filter(status=st)
        if search:
            qs = qs.filter(
                Q(user__username__icontains=search)
                | Q(user__phone_number__icontains=search)
                | Q(phone_number__icontains=search)
                | Q(reference__icontains=search)
                | Q(mpesa_receipt__icontains=search)
            )
        qs = qs.order_by("-created_at")
        objs, meta = _page(request, qs)

        today = timezone.localdate()
        stuck_before = now - timedelta(minutes=STUCK_MINUTES)
        pending = Deposit.objects.filter(status=Deposit.Status.PENDING)
        done = Deposit.objects.filter(status=Deposit.Status.COMPLETED, created_at__date=today).aggregate(
            c=Count("id"), v=Sum("amount")
        )
        failed = Deposit.objects.filter(status=Deposit.Status.FAILED, created_at__date=today).count()
        finished = (done["c"] or 0) + failed

        return Response({
            **meta,
            "results": [_deposit_row(d, now) for d in objs],
            "summary": {
                "pending_count": pending.count(),
                "stuck_count": pending.filter(created_at__lt=stuck_before).count(),
                "completed_today_count": done["c"] or 0,
                "completed_today_amount": _s(done["v"]),
                "failed_today_count": failed,
                "success_rate_today": _s((done["c"] or 0) / finished * 100) if finished else None,
            },
        })


class AdminDepositActionView(APIView):
    """
    requery -> ask Safaricom about a PENDING STK push; credits the wallet if it succeeded
    credit  -> manual credit for PENDING/FAILED deposits (note required, audited)
    """
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        deposit = Deposit.objects.select_related("user").filter(pk=pk).first()
        if not deposit:
            return _err("Deposit not found.", status.HTTP_404_NOT_FOUND)

        action = request.data.get("action")
        note = str(request.data.get("note", "")).strip()
        receipt = str(request.data.get("receipt", "")).strip()[:32]

        if action == "credit":
            if len(note) < 5:
                return _err("Please explain why you're crediting this deposit (min 5 characters).")
            with transaction.atomic():
                d = Deposit.objects.select_for_update().select_related("user").get(pk=pk)
                if d.status == Deposit.Status.COMPLETED:
                    return _err("This deposit is already completed.", status.HTTP_409_CONFLICT)
                prev = d.status
                _credit_deposit_locked(d, receipt, f"Manually credited by admin: {note}", "ADMIN")
            _audit(request.user, "admin.deposit.credited", {
                "deposit_id": str(d.id), "reference": d.reference, "user": d.user.username,
                "amount": str(d.amount), "previous_status": prev, "receipt": receipt, "note": note,
            }, request)
            _push_balance(d.user, d.amount, "DEPOSIT")
            return Response({"success": True, "status": d.status, "message": "Deposit credited to the player's wallet."})

        if action == "requery":
            if deposit.status != Deposit.Status.PENDING:
                return _err("Only pending deposits can be re-queried.", status.HTTP_409_CONFLICT)
            if not deposit.checkout_request_id:
                return _err("This deposit has no CheckoutRequestID to query.")
            try:
                resp = mpesa.query_status(deposit.checkout_request_id)
            except mpesa.MpesaError as exc:
                return _err(f"M-Pesa query failed: {exc}", status.HTTP_502_BAD_GATEWAY)

            code = str(resp.get("ResultCode"))
            desc = str(resp.get("ResultDesc", ""))
            _audit(request.user, "admin.deposit.requeried", {
                "deposit_id": str(deposit.id), "reference": deposit.reference, "result_code": code, "result_desc": desc,
            }, request)

            if code == "1037":
                return Response({"success": True, "status": deposit.status, "message": "Still pending on Safaricom's side."})

            with transaction.atomic():
                d = Deposit.objects.select_for_update().select_related("user").get(pk=pk)
                if d.status != Deposit.Status.PENDING:
                    return _err("This deposit was updated in the meantime — refresh.", status.HTTP_409_CONFLICT)
                if code == "0":
                    _credit_deposit_locked(d, "", desc or "Confirmed by M-Pesa query", "MPESA")
                else:
                    d.status = Deposit.Status.FAILED
                    d.result_desc = (desc or "Payment failed")[:255]
                    d.save()
            if code == "0":
                _push_balance(d.user, d.amount, "DEPOSIT")
                return Response({"success": True, "status": d.status, "message": "Payment confirmed — wallet credited."})
            return Response({"success": True, "status": d.status, "message": f"Marked failed: {desc or 'payment failed'}."})

        return _err("Invalid action.")


# ============================================================
# User detail
# ============================================================
class AdminUserDetailView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request, pk):
        user = User.objects.filter(pk=pk).first()
        if not user:
            return _err("User not found.", status.HTTP_404_NOT_FOUND)
        now = timezone.now()
        wallet = Wallet.objects.filter(user=user).first()
        balance = wallet.balance if wallet else ZERO

        settled = Bet.objects.filter(user=user, status__in=SETTLED_BET)
        agg = Bet.objects.filter(user=user, status__in=LIVE_BET).aggregate(
            n=Count("id"),
            staked=Sum("amount"),
            paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)),
            wins=Count("id", filter=Q(status=Bet.Status.CASHED_OUT)),
            last=Max("placed_at"),
        )
        n_settled = settled.count()
        staked = agg["staked"] or ZERO
        paid = agg["paid"] or ZERO

        dep_total = Deposit.objects.filter(user=user, status=Deposit.Status.COMPLETED).aggregate(v=Sum("amount"))["v"] or ZERO
        wd = Withdrawal.objects.filter(user=user)
        wd_done = wd.filter(status=Withdrawal.Status.COMPLETED).aggregate(v=Sum("amount"))["v"] or ZERO
        wd_pending = wd.filter(status=Withdrawal.Status.PENDING).aggregate(v=Sum("amount"))["v"] or ZERO
        used24 = (
            wd.filter(created_at__gte=now - timedelta(hours=24))
            .exclude(status__in=[Withdrawal.Status.FAILED, Withdrawal.Status.REJECTED])
            .aggregate(v=Sum("amount"))["v"] or ZERO
        )
        remaining = max(DAILY_WITHDRAWAL_LIMIT - used24, ZERO)

        bets = Bet.objects.filter(user=user).exclude(status=Bet.Status.PENDING).select_related("user", "round").order_by("-placed_at")[:25]
        deposits = Deposit.objects.filter(user=user).select_related("user").order_by("-created_at")[:15]
        withdrawals = Withdrawal.objects.filter(user=user).select_related("user__wallet").order_by("-created_at")[:15]
        txs = WalletTransaction.objects.filter(user=user).order_by("-created_at")[:25]
        logs = AuditLog.objects.filter(user=user).order_by("-created_at")[:25]

        return Response({
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email or "",
                "phone_number": user.phone_number or "",
                "is_active": user.is_active,
                "is_verified": user.is_verified,
                "is_staff": user.is_staff,
                "date_joined": _iso(user.date_joined),
                "last_login": _iso(user.last_login),
            },
            "wallet": {"balance": _s(balance), "currency": wallet.currency if wallet else "KES"},
            "totals": {
                "deposits": _s(dep_total),
                "withdrawals": _s(wd_done),
                "pending_withdrawals": _s(wd_pending),
                "bets": agg["n"] or 0,
                "staked": _s(staked),
                "payout": _s(paid),
                "player_net": _s(paid - staked),  # + = player is up, − = company is up
                "win_rate": _s((agg["wins"] or 0) / n_settled * 100) if n_settled else None,
                "last_bet_at": _iso(agg["last"]),
            },
            "withdrawal_capacity": {
                "daily_limit": _s(DAILY_WITHDRAWAL_LIMIT),
                "used_24h": _s(used24),
                "remaining_today": _s(min(remaining, balance)),
            },
            "bets": [_bet_row(b) for b in bets],
            "deposits": [_deposit_row(d, now) for d in deposits],
            "withdrawals": [_withdrawal_row(w, []) for w in withdrawals],
            "transactions": [
                {
                    "id": str(t.id), "tx_type": t.tx_type, "amount": _s(t.amount),
                    "balance_after": _s(t.balance_after), "reference": t.reference, "created_at": _iso(t.created_at),
                }
                for t in txs
            ],
            "audit": [
                {"id": str(a.id), "action": a.action, "meta": a.meta, "ip": a.ip_address, "created_at": _iso(a.created_at)}
                for a in logs
            ],
        })


class AdminUserActionView(APIView):
    permission_classes = [IsPlatformAdmin]

    ACTIONS = {
        "freeze": ("is_active", False, "admin.user.frozen"),
        "unfreeze": ("is_active", True, "admin.user.unfrozen"),
        "verify": ("is_verified", True, "admin.user.verified"),
        "unverify": ("is_verified", False, "admin.user.unverified"),
    }

    def post(self, request, pk):
        user = User.objects.filter(pk=pk).first()
        if not user:
            return _err("User not found.", status.HTTP_404_NOT_FOUND)

        action = request.data.get("action")
        reason = str(request.data.get("reason", "")).strip()
        if action not in self.ACTIONS:
            return _err("Invalid action.")
        if action == "freeze":
            if user.is_staff:
                return _err("Staff accounts can't be frozen from here.")
            if user.pk == request.user.pk:
                return _err("You can't freeze your own account.")
            if len(reason) < 3:
                return _err("A reason is required to freeze an account.")

        field, value, audit_action = self.ACTIONS[action]
        setattr(user, field, value)
        user.save(update_fields=[field])

        revoked = False
        if action == "freeze":
            from .admin_user_manage import revoke_sessions  # local import avoids a circular import
            revoked = revoke_sessions(user)

        _audit(
            request.user,
            audit_action,
            {"target_id": user.id, "username": user.username, "reason": reason, "sessions_revoked": revoked},
            request,
        )
        return Response({
            "success": True,
            "is_active": user.is_active,
            "is_verified": user.is_verified,
            "sessions_revoked": revoked,
        })


# ============================================================
# Audit log
# ============================================================
ADMIN_Q = Q(action__startswith="admin.") | Q(action__startswith="engine.")
SECURITY_Q = (
    Q(action__startswith="admin.login")
    | Q(action__startswith="admin.otp")
    | Q(action__startswith="auth.")
    | Q(action__startswith="admin.user.")
)
FAILED_ACTIONS = ["admin.login.failed", "admin.otp.failed"]


def _severity(action):
    a = action.lower()
    if ".failed" in a or a.endswith((".overridden", ".frozen", ".rejected")):
        return "danger"
    if a.startswith(("admin.withdrawal", "admin.deposit", "admin.user", "admin.wallet", "engine.", "admin.viewed_crash")):
        return "warn"
    return "info"


class AdminAuditLogView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        q = request.query_params
        scope = q.get("scope", "admin")
        search = q.get("search", "").strip()

        qs = AuditLog.objects.select_related("user")
        if scope == "admin":
            qs = qs.filter(ADMIN_Q)
        elif scope == "security":
            qs = qs.filter(SECURITY_Q)
        elif scope == "player":
            qs = qs.exclude(ADMIN_Q).exclude(action__startswith="auth.")
        if search:
            qs = qs.filter(
                Q(action__icontains=search) | Q(user__username__icontains=search) | Q(user__email__icontains=search)
            )
        if q.get("user_id", "").isdigit():
            qs = qs.filter(user_id=int(q["user_id"]))
        if q.get("ip"):
            qs = qs.filter(ip_address=q["ip"])
        d_from, d_to = parse_date(q.get("date_from", "") or ""), parse_date(q.get("date_to", "") or "")
        if d_from:
            qs = qs.filter(created_at__date__gte=d_from)
        if d_to:
            qs = qs.filter(created_at__date__lte=d_to)

        objs, meta = _page(request, qs.order_by("-created_at"), default_size=40)
        results = [
            {
                "id": str(a.id),
                "who": a.user.username if a.user else (a.meta.get("email") or "—"),
                "user_id": a.user_id,
                "action": a.action,
                "severity": _severity(a.action),
                "meta": a.meta,
                "ip": a.ip_address,
                "created_at": _iso(a.created_at),
            }
            for a in objs
        ]

        now = timezone.now()
        d1, d7 = now - timedelta(hours=24), now - timedelta(days=7)
        recent = AuditLog.objects.filter(created_at__gte=d1)
        sensitive = recent.filter(
            Q(action__startswith="admin.withdrawal")
            | Q(action__startswith="admin.deposit.credited")
            | Q(action__startswith="admin.user.")
            | Q(action__startswith="admin.wallet.")
            | Q(action="admin.crash_point_overridden")
            | Q(action__startswith="engine.")
        ).count()

        return Response({
            **meta,
            "results": results,
            "summary": {
                "admin_actions_24h": recent.filter(ADMIN_Q).count(),
                "sensitive_24h": sensitive,
                "failed_logins_24h": recent.filter(action__in=FAILED_ACTIONS).count(),
                "admin_logins_24h": recent.filter(action="admin.login.success").count(),
                "admin_ips_7d": AuditLog.objects.filter(
                    action="admin.login.success", created_at__gte=d7, ip_address__isnull=False
                ).order_by().values("ip_address").distinct().count(),
            },
        })


# ============================================================
# Risk
# ============================================================
class AdminRiskView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        now = timezone.now()
        d1, d7 = now - timedelta(hours=24), now - timedelta(days=7)

        # 1. Pending withdrawals that need a human look
        pending = list(
            Withdrawal.objects.filter(status=Withdrawal.Status.PENDING)
            .select_related("user__wallet").order_by("created_at")[:300]
        )
        used, deps, staked = _activity_maps({w.user_id for w in pending}, now)
        review = []
        for w in pending:
            fl = _flags(w, now, used, deps, staked)
            if fl:
                row = _withdrawal_row(w, fl)
                row["waiting_minutes"] = int((now - w.created_at).total_seconds() / 60)
                review.append(row)
        review = review[:25]

        # 2. Big winners, last 24h (settled bets only)
        winners = []
        for r in (
            Bet.objects.filter(created_at__gte=d1, status__in=SETTLED_BET)
            .order_by().values("user_id", "user__username")
            .annotate(n_bets=Count("id"), stk=Sum("amount"), paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)))
        ):
            net = (r["paid"] or ZERO) - (r["stk"] or ZERO)
            if net >= BIG_WIN_MIN:
                winners.append({
                    "user_id": r["user_id"], "username": r["user__username"], "bets": r["n_bets"],
                    "staked": _s(r["stk"]), "paid": _s(r["paid"]), "net": _s(net),
                })
        winners = sorted(winners, key=lambda x: Decimal(x["net"]), reverse=True)[:10]

        # 3. Suspiciously high win rate, last 7 days
        rates = []
        for r in (
            Bet.objects.filter(created_at__gte=d7, status__in=SETTLED_BET)
            .order_by().values("user_id", "user__username")
            .annotate(
                n_bets=Count("id"),
                wins=Count("id", filter=Q(status=Bet.Status.CASHED_OUT)),
                stk=Sum("amount"),
                paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)),
            )
            .filter(n_bets__gte=RATE_MIN_BETS)
        ):
            rate = Decimal(r["wins"]) / Decimal(r["n_bets"])
            if rate >= RATE_THRESHOLD:
                rates.append({
                    "user_id": r["user_id"], "username": r["user__username"], "bets": r["n_bets"],
                    "win_rate": _s(rate * 100), "net": _s((r["paid"] or ZERO) - (r["stk"] or ZERO)),
                })
        rates = sorted(rates, key=lambda x: Decimal(x["win_rate"]), reverse=True)[:10]

        # 4. Several accounts on one IP, last 7 days
        shared = []
        ip_rows = (
            AuditLog.objects.filter(created_at__gte=d7, ip_address__isnull=False, user__isnull=False, user__is_staff=False)
            .exclude(ip_address__in=["127.0.0.1", "::1"])
            .order_by().values("ip_address").annotate(accounts=Count("user", distinct=True))
            .filter(accounts__gte=SHARED_IP_MIN).order_by("-accounts")[:10]
        )
        for r in ip_rows:
            names = list(
                AuditLog.objects.filter(ip_address=r["ip_address"], created_at__gte=d7, user__is_staff=False)
                .order_by("user__username").values_list("user__username", flat=True).distinct()[:6]
            )
            shared.append({"ip": r["ip_address"], "accounts": r["accounts"], "usernames": names})

        return Response({
            "generated_at": _iso(now),
            "thresholds": {
                "large_withdrawal": _s(LARGE_WITHDRAWAL),
                "new_account_hours": NEW_ACCOUNT_HOURS,
                "big_win_min": _s(BIG_WIN_MIN),
                "rate_min_bets": RATE_MIN_BETS,
                "rate_threshold": _s(RATE_THRESHOLD * 100),
                "shared_ip_min": SHARED_IP_MIN,
            },
            "counts": {
                "review": len(review), "winners": len(winners), "rates": len(rates), "shared_ips": len(shared),
            },
            "withdrawals_review": review,
            "big_winners": winners,
            "high_win_rate": rates,
            "shared_ips": shared,
        })


# ============================================================
# All bets
# ============================================================
class AdminBetsListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        q = request.query_params
        st = q.get("status", "").upper()
        search = q.get("search", "").strip()

        qs = Bet.objects.select_related("user", "round")
        if st in Bet.Status.values:
            qs = qs.filter(status=st)
        else:
            qs = qs.exclude(status=Bet.Status.PENDING)
        if search:
            qs = qs.filter(
                Q(user__username__icontains=search)
                | Q(user__phone_number__icontains=search)
                | Q(round__round_id__icontains=search)
            )
        if q.get("user_id", "").isdigit():
            qs = qs.filter(user_id=int(q["user_id"]))
        if q.get("round"):
            qs = qs.filter(round__round_id=q["round"])
        if q.get("min_amount"):
            try:
                qs = qs.filter(amount__gte=Decimal(q["min_amount"]))
            except (InvalidOperation, ValueError):
                pass

        agg = qs.aggregate(n=Count("id"), stk=Sum("amount"), paid=Sum("payout", filter=Q(status=Bet.Status.CASHED_OUT)))
        objs, meta = _page(request, qs.order_by("-placed_at"), default_size=40)

        stk, paid = agg["stk"] or ZERO, agg["paid"] or ZERO
        return Response({
            **meta,
            "results": [_bet_row(b) for b in objs],
            "summary": {
                "bets": agg["n"] or 0,
                "staked": _s(stk),
                "paid": _s(paid),
                "company_result": _s(stk - paid),
            },
        })