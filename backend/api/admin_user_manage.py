# api/admin_user_manage.py
"""
Admin-only account management:

  POST /admin/users/<id>/password/   {password}                       set a new password for a player
  POST /admin/users/<id>/wallet/     {direction, amount, reason}      credit / debit a player's wallet

Both are staff-only (IsPlatformAdmin), always audited, and never log the password.
"""
import logging
from decimal import Decimal, InvalidOperation

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .admin_ops import _audit, _err, _push_balance, _s
from .admin_permissions import IsPlatformAdmin
from .models import User, Wallet, WalletTransaction

logger = logging.getLogger(__name__)

CENT = Decimal("0.01")
MAX_ADJUSTMENT = Decimal("500000")  # largest single credit/debit an admin can make


def revoke_sessions(user):
    """
    Best effort: blacklist the user's outstanding refresh tokens so they can't
    mint new access tokens. Needs 'rest_framework_simplejwt.token_blacklist' in
    INSTALLED_APPS; returns False (and does nothing) when it isn't. An access
    token that was already issued stays valid until it expires.
    """
    try:
        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)
        return True
    except Exception:
        logger.info("Token blacklist not available; sessions for user %s not revoked", user.pk)
        return False


class AdminUserPasswordView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        user = User.objects.filter(pk=pk).first()
        if not user:
            return _err("User not found.", status.HTTP_404_NOT_FOUND)
        if user.pk == request.user.pk:
            return _err("You can't reset your own password from here.")
        if user.is_staff and not request.user.is_superuser:
            return _err("Only a superuser can change another staff member's password.", status.HTTP_403_FORBIDDEN)

        password = str(request.data.get("password", ""))
        if not password.strip():
            return _err("Enter a new password.")
        try:
            validate_password(password, user)
        except ValidationError as exc:
            return _err(" ".join(exc.messages))

        user.set_password(password)
        user.save(update_fields=["password"])
        revoked = revoke_sessions(user)

        _audit(
            request.user,
            "admin.user.password_changed",
            {"target_id": user.id, "username": user.username, "sessions_revoked": revoked},
            request,
        )
        return Response({
            "success": True,
            "sessions_revoked": revoked,
            "message": "Password changed.",
        })


class AdminUserWalletView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request, pk):
        user = User.objects.filter(pk=pk).first()
        if not user:
            return _err("User not found.", status.HTTP_404_NOT_FOUND)
        if user.pk == request.user.pk:
            return _err("You can't adjust your own wallet.")

        direction = request.data.get("direction")
        reason = str(request.data.get("reason", "")).strip()
        if direction not in ("credit", "debit"):
            return _err("Choose credit or debit.")
        try:
            amount = Decimal(str(request.data.get("amount", "")).replace(",", "").strip()).quantize(CENT)
        except (InvalidOperation, ValueError):
            return _err("Enter a valid amount.")
        if amount <= 0:
            return _err("Amount must be greater than zero.")
        if amount > MAX_ADJUSTMENT:
            return _err(f"A single adjustment can't exceed KES {MAX_ADJUSTMENT:,.0f}.")
        if len(reason) < 5:
            return _err("Please give a reason (min 5 characters) — it goes in the audit log.")

        with transaction.atomic():
            wallet, _ = Wallet.objects.select_for_update().get_or_create(user=user)
            before = wallet.balance
            if direction == "debit":
                if before < amount:
                    return _err(f"{user.username} only has KES {before:,.2f} in their wallet.")
                wallet.balance = before - amount
                signed = -amount
                tx_type = WalletTransaction.TxType.WITHDRAWAL
            else:
                wallet.balance = before + amount
                signed = amount
                tx_type = WalletTransaction.TxType.DEPOSIT
            wallet.save(update_fields=["balance", "updated_at"])
            WalletTransaction.objects.create(
                wallet=wallet,
                user=user,
                tx_type=tx_type,
                amount=signed,
                balance_after=wallet.balance,
                reference=f"ADJ:{request.user.id}:{int(timezone.now().timestamp())}"[:64],
                metadata={"admin_adjustment": True, "by": request.user.username, "reason": reason},
            )

        _audit(
            request.user,
            "admin.wallet.credited" if direction == "credit" else "admin.wallet.debited",
            {
                "target_id": user.id,
                "username": user.username,
                "amount": str(amount),
                "balance_before": str(before),
                "balance_after": str(wallet.balance),
                "reason": reason,
            },
            request,
        )
        _push_balance(user, amount, tx_type)

        return Response({
            "success": True,
            "balance": _s(wallet.balance),
            "message": f"Wallet {'credited' if direction == 'credit' else 'debited'} with KES {amount:,.2f}.",
        })