"""
Database models for the Aviator game backend.

Sections:
    1. Shared building blocks
    2. Users and authentication OTPs
    3. Wallet and payments
    4. Game rounds and bets
    5. Operations (audit log, engine control)
    6. Analytics
"""
import uuid

from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


# ============================================================
# 1. Shared building blocks
# ============================================================
def money_field(**kwargs):
    """Decimal column used for every KES amount (up to 999,999,999,999.99)."""
    return models.DecimalField(max_digits=14, decimal_places=2, **kwargs)


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class OneTimeCode(models.Model):
    """
    Base for short-lived verification codes. Only a hash of the code is stored.
    Subclasses add the `user` foreign key and their own lookup token.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code_hash = models.CharField(max_length=128)
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at


# ============================================================
# 2. Users and authentication OTPs
# ============================================================
class User(AbstractUser):
    """Players sign in with a phone number; admins sign in with an email."""
    email = models.EmailField(unique=True, null=True, blank=True)
    phone_number = models.CharField(max_length=20, unique=True, null=True, blank=True)
    is_verified = models.BooleanField(default=False)

    def __str__(self):
        return self.username


class AdminOTP(OneTimeCode):
    """
    Second factor of the admin login.
    Step 1 (email + password) creates a row and emails the code;
    step 2 submits the code together with `login_token`.
    """
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="admin_otps")
    login_token = models.CharField(max_length=64, unique=True)

    class Meta:
        indexes = [
            models.Index(fields=["login_token"]),
            models.Index(fields=["user", "is_used"]),
        ]

    def __str__(self):
        return f"AdminOTP for {self.user.username} (used={self.is_used})"


class PasswordResetOTP(OneTimeCode):
    """6-digit code sent over WhatsApp in the forgot-password flow."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_reset_otps")
    reset_token = models.CharField(max_length=64, unique=True)

    class Meta:
        indexes = [
            models.Index(fields=["reset_token"]),
            models.Index(fields=["user", "created_at"]),
        ]

    def __str__(self):
        return f"PasswordResetOTP for {self.user.username} (used={self.is_used})"


# ============================================================
# 3. Wallet and payments
# ============================================================
class Wallet(TimeStampedModel):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="wallet")
    balance = money_field(default=0, validators=[MinValueValidator(0)])
    currency = models.CharField(max_length=8, default="KES")

    class Meta:
        indexes = [models.Index(fields=["user"])]

    def __str__(self):
        return f"{self.user.username} wallet: {self.balance} {self.currency}"


class WalletTransaction(models.Model):
    """Immutable ledger entry. `amount` is signed: positive = credit, negative = debit."""

    class TxType(models.TextChoices):
        DEPOSIT = "DEPOSIT", "Deposit"
        WITHDRAWAL = "WITHDRAWAL", "Withdrawal"
        BET = "BET", "Bet"
        WIN = "WIN", "Win"
        REFUND = "REFUND", "Refund"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name="transactions")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="transactions")
    tx_type = models.CharField(max_length=12, choices=TxType.choices)
    amount = money_field()
    balance_after = money_field()
    reference = models.CharField(max_length=64, blank=True, default="")
    bet = models.ForeignKey(
        "Bet", on_delete=models.SET_NULL, null=True, blank=True, related_name="ledger_entries"
    )
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "created_at"]),
            models.Index(fields=["tx_type"]),
            models.Index(fields=["reference"]),
        ]

    def __str__(self):
        return f"{self.tx_type} {self.amount} -> {self.user.username}"


class Deposit(TimeStampedModel):
    """
    A money-in request. Real deposits are confirmed by the M-Pesa STK push
    callback; the STK fields stay empty for DEBUG-bypass deposits.
    """

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="deposits")
    amount = money_field(validators=[MinValueValidator(1)])
    method = models.CharField(max_length=32, default="MPESA")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    reference = models.CharField(max_length=64, unique=True)

    phone_number = models.CharField(max_length=20, blank=True, default="")
    checkout_request_id = models.CharField(max_length=64, blank=True, null=True, unique=True)
    merchant_request_id = models.CharField(max_length=64, blank=True, default="")
    mpesa_receipt = models.CharField(max_length=32, blank=True, default="")
    result_desc = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["reference"]),
            models.Index(fields=["checkout_request_id"]),
        ]

    def __str__(self):
        return f"Deposit {self.amount} ({self.status}) - {self.user.username}"


class Withdrawal(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"
        REJECTED = "REJECTED", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="withdrawals")
    amount = money_field(validators=[MinValueValidator(1)])
    method = models.CharField(max_length=32, default="MPESA")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    reference = models.CharField(max_length=64, unique=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["reference"]),
        ]

    def __str__(self):
        return f"Withdrawal {self.amount} ({self.status}) - {self.user.username}"


# ============================================================
# 4. Game rounds and bets
# ============================================================
class GameRound(models.Model):
    """
    One round of the crash game. Provably fair: `server_seed_hash` is published
    before the round and `server_seed` is revealed once it has crashed, so
    players can verify `crash_multiplier`.
    """

    class Status(models.TextChoices):
        WAITING = "WAITING", "Waiting"
        BETTING_OPEN = "BETTING_OPEN", "Betting Open"
        RUNNING = "RUNNING", "Running"
        CRASHED = "CRASHED", "Crashed"
        SETTLED = "SETTLED", "Settled"

    REVEALABLE_STATUSES = (Status.CRASHED, Status.SETTLED)

    id = models.BigAutoField(primary_key=True)
    round_id = models.CharField(max_length=32, unique=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.WAITING)

    server_seed = models.CharField(max_length=128)
    server_seed_hash = models.CharField(max_length=128)
    client_seed = models.CharField(max_length=64)
    nonce = models.PositiveIntegerField()
    crash_multiplier = models.DecimalField(max_digits=10, decimal_places=2)

    betting_opens_at = models.DateTimeField()
    betting_closes_at = models.DateTimeField()
    started_at = models.DateTimeField(null=True, blank=True)
    crashed_at = models.DateTimeField(null=True, blank=True)
    settled_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status"]),
            models.Index(fields=["created_at"]),
            models.Index(fields=["round_id"]),
        ]

    def __str__(self):
        return f"{self.round_id} [{self.status}]"

    def public_dict(self, reveal_seed=False):
        """Round data safe to send to clients. Secrets are included only after the crash."""
        data = {
            "round_id": self.round_id,
            "status": self.status,
            "server_seed_hash": self.server_seed_hash,
            "client_seed": self.client_seed,
            "nonce": self.nonce,
            "betting_opens_at": self.betting_opens_at.isoformat(),
            "betting_closes_at": self.betting_closes_at.isoformat(),
        }
        if reveal_seed and self.status in self.REVEALABLE_STATUSES:
            data["server_seed"] = self.server_seed
            data["crash_multiplier"] = str(self.crash_multiplier)
        return data


class Bet(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACTIVE = "ACTIVE", "Active"
        CASHED_OUT = "CASHED_OUT", "Cashed Out"
        LOST = "LOST", "Lost"
        REFUNDED = "REFUNDED", "Refunded"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="bets")
    round = models.ForeignKey(GameRound, on_delete=models.CASCADE, related_name="bets")

    amount = money_field(validators=[MinValueValidator(1)])
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    auto_cashout_multiplier = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )

    placed_at = models.DateTimeField(auto_now_add=True)
    cashed_out_at = models.DateTimeField(null=True, blank=True)
    cashout_multiplier = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    payout = money_field(null=True, blank=True)

    # Client-supplied keys that make bet placement and cash-out safe to retry.
    request_id = models.CharField(max_length=64, unique=True)
    cashout_request_id = models.CharField(max_length=64, null=True, blank=True, unique=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "round"]),
            models.Index(fields=["round", "status"]),
            models.Index(fields=["status"]),
            models.Index(fields=["request_id"]),
            models.Index(fields=["created_at"]),
        ]

    def __str__(self):
        return f"Bet {self.id} {self.amount} [{self.status}] round={self.round.round_id}"


# ============================================================
# 5. Operations
# ============================================================
class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="audit_logs"
    )
    action = models.CharField(max_length=64)
    meta = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "created_at"]),
            models.Index(fields=["action"]),
        ]

    def __str__(self):
        return f"{self.action} by {self.user_id} at {self.created_at}"


class EngineControl(models.Model):
    """
    Singleton (pk=1) that lets admins pause the round engine.
    The flag is only checked between rounds, so a round in progress always
    finishes and settles normally.
    """
    is_paused = models.BooleanField(default=False)
    paused_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    paused_at = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=255, blank=True, default="")

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return "Engine: PAUSED" if self.is_paused else "Engine: running"


# ============================================================
# 6. Analytics
# ============================================================
class PageView(models.Model):
    path = models.CharField(max_length=300)
    visitor_id = models.CharField(max_length=40)
    session_id = models.CharField(max_length=40, blank=True, default="")
    referrer = models.CharField(max_length=200, blank=True, default="")  # host only, e.g. "google.com"
    device = models.CharField(max_length=10, blank=True, default="")  # "mobile" or "desktop"
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["created_at"]),
            models.Index(fields=["path", "created_at"]),
            models.Index(fields=["visitor_id", "created_at"]),
        ]

    def __str__(self):
        return f"{self.path} @ {self.created_at:%Y-%m-%d %H:%M}"