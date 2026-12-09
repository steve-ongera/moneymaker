from decimal import Decimal, InvalidOperation

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError
from rest_framework import serializers

from .models import User, Wallet
from .phone import normalize_phone


from .models import Bet, Deposit, GameRound, User, Wallet, WalletTransaction, Withdrawal
from .validators import validate_bet_amount

MIN_DEPOSIT_AMOUNT = Decimal("20")
MIN_WITHDRAWAL_AMOUNT = Decimal("100")


# ============================================================
# Auth / Users
# ============================================================
from django.contrib.auth import authenticate

from .utils import generate_unique_username


from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import User, Wallet
from .utils import generate_unique_username


def _clean_phone(value):
    try:
        return normalize_phone(value)
    except ValueError as exc:
        raise serializers.ValidationError(str(exc))


class RegisterSerializer(serializers.ModelSerializer):
    phone_number = serializers.CharField()
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password2 = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ("id", "phone_number", "password", "password2")

    def validate_phone_number(self, value):
        phone = _clean_phone(value)
        if User.objects.filter(phone_number=phone).exists():
            raise serializers.ValidationError("An account with this phone number already exists.")
        return phone

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("password2"):
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        phone = validated_data["phone_number"]
        try:
            # username is required by AbstractUser; the phone number is unique, so it works as one
            user = User(username=phone, phone_number=phone)
            user.set_password(validated_data["password"])
            user.save()
        except IntegrityError:
            raise serializers.ValidationError(
                {"phone_number": "An account with this phone number already exists."}
            )
        Wallet.objects.get_or_create(user=user)
        return user


class LoginSerializer(serializers.Serializer):
    phone_number = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get("request"),
            phone_number=attrs["phone_number"],
            password=attrs["password"],
        )
        if not user:
            raise serializers.ValidationError("Invalid phone number or password.")
        if not user.is_active:
            raise serializers.ValidationError("This account is disabled.")
        attrs["user"] = user
        return attrs


class ForgotPasswordSerializer(serializers.Serializer):
    phone_number = serializers.CharField()

    def validate_phone_number(self, value):
        return _clean_phone(value)


class ResetPasswordSerializer(serializers.Serializer):
    reset_token = serializers.CharField(max_length=64)
    code = serializers.CharField(min_length=6, max_length=6)
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password2 = serializers.CharField(write_only=True)

    def validate(self, attrs):
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        return attrs

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "phone_number", "is_verified", "date_joined")
        read_only_fields = fields


# ============================================================
# Wallet
# ============================================================
class WalletSerializer(serializers.ModelSerializer):
    class Meta:
        model = Wallet
        fields = ("balance", "currency", "updated_at")
        read_only_fields = fields


class WalletTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletTransaction
        fields = ("id", "tx_type", "amount", "balance_after", "reference", "created_at")
        read_only_fields = fields


# ============================================================
# Deposits (M-Pesa STK push)
# ============================================================
class DepositInitiateSerializer(serializers.Serializer):
    amount = serializers.CharField()
    phone_number = serializers.CharField()

    def validate_amount(self, value):
        try:
            amount = Decimal(value)
        except (InvalidOperation, TypeError):
            raise serializers.ValidationError("Invalid amount.")
        if amount < MIN_DEPOSIT_AMOUNT:
            raise serializers.ValidationError(f"Minimum deposit is KES {MIN_DEPOSIT_AMOUNT}.")
        return amount

    def validate_phone_number(self, value):
        from . import mpesa
        try:
            return mpesa.format_phone(value)
        except mpesa.MpesaError as exc:
            raise serializers.ValidationError(str(exc))


class DepositSerializer(serializers.ModelSerializer):
    class Meta:
        model = Deposit
        fields = (
            "id", "amount", "status", "method", "reference",
            "checkout_request_id", "mpesa_receipt", "result_desc", "created_at",
        )
        read_only_fields = fields


# ============================================================
# Withdrawals
# ============================================================
MIN_DEPOSIT_AMOUNT = Decimal("20")
MIN_WITHDRAWAL_AMOUNT = Decimal("100")
MAX_WITHDRAWAL_AMOUNT = Decimal("70000")     # per withdrawal
DAILY_WITHDRAWAL_LIMIT = Decimal("100000")   # rolling 24 hours

# ...

class WithdrawalInitiateSerializer(serializers.Serializer):
    amount = serializers.CharField()

    def validate_amount(self, value):
        try:
            amount = Decimal(value)
        except (InvalidOperation, TypeError):
            raise serializers.ValidationError("Invalid amount.")
        if amount < MIN_WITHDRAWAL_AMOUNT:
            raise serializers.ValidationError(f"Minimum withdrawal is KES {MIN_WITHDRAWAL_AMOUNT:,}.")
        if amount > MAX_WITHDRAWAL_AMOUNT:
            raise serializers.ValidationError(
                f"Maximum withdrawal is KES {MAX_WITHDRAWAL_AMOUNT:,} per transaction."
            )
        return amount


class WithdrawalSerializer(serializers.ModelSerializer):
    class Meta:
        model = Withdrawal
        fields = ("id", "amount", "status", "method", "reference", "created_at")
        read_only_fields = fields


# ============================================================
# Game round / bets
# ============================================================
class GameRoundSerializer(serializers.Serializer):
    """Read-only, built from GameRound.public_dict() — never exposes server_seed early."""
    round_id = serializers.CharField()
    status = serializers.CharField()
    server_seed_hash = serializers.CharField()
    client_seed = serializers.CharField()
    nonce = serializers.IntegerField()
    betting_opens_at = serializers.DateTimeField()
    betting_closes_at = serializers.DateTimeField()
    server_seed = serializers.CharField(required=False)
    crash_multiplier = serializers.CharField(required=False)


class BetSerializer(serializers.ModelSerializer):
    round_id = serializers.CharField(source="round.round_id", read_only=True)

    class Meta:
        model = Bet
        fields = (
            "id", "round_id", "amount", "status", "auto_cashout_multiplier",
            "placed_at", "cashed_out_at", "cashout_multiplier", "payout",
        )
        read_only_fields = fields


class PlaceBetSerializer(serializers.Serializer):
    amount = serializers.CharField()
    request_id = serializers.CharField(max_length=64)
    auto_cashout_multiplier = serializers.CharField(required=False, allow_null=True)

    def validate_amount(self, value):
        return validate_bet_amount(value)

    def validate_auto_cashout_multiplier(self, value):
        if value in (None, ""):
            return None
        try:
            mult = Decimal(value)
        except Exception:
            raise serializers.ValidationError("Invalid auto cash-out multiplier.")
        if mult < Decimal("1.01"):
            raise serializers.ValidationError("Auto cash-out multiplier must be at least 1.01.")
        return mult


class CashoutSerializer(serializers.Serializer):
    bet_id = serializers.UUIDField(error_messages={
        "invalid": "bet_id must be a valid UUID.",
        "required": "bet_id is required.",
    })
    request_id = serializers.CharField(max_length=64, error_messages={
        "required": "request_id is required.",
        "blank": "request_id cannot be blank.",
    })


class FairnessVerifySerializer(serializers.Serializer):
    server_seed = serializers.CharField()
    server_seed_hash = serializers.CharField()
    client_seed = serializers.CharField()
    nonce = serializers.IntegerField()
    
    
    
from rest_framework import serializers

from .models import Bet, GameRound, User, WalletTransaction


# ============================================================
# Auth (step 1: email+password, step 2: OTP)
# ============================================================
class AdminLoginStep1Serializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class AdminOTPVerifySerializer(serializers.Serializer):
    login_token = serializers.CharField(max_length=64)
    code = serializers.CharField(max_length=6, min_length=6)


class AdminOTPResendSerializer(serializers.Serializer):
    login_token = serializers.CharField(max_length=64)


# ============================================================
# Users
# ============================================================
class AdminUserSerializer(serializers.ModelSerializer):
    wallet_balance = serializers.DecimalField(
        source="wallet.balance", max_digits=14, decimal_places=2, read_only=True, default=0
    )
    currency = serializers.CharField(source="wallet.currency", read_only=True, default="KES")

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "phone_number", "is_verified", "is_staff",
            "is_active", "date_joined", "wallet_balance", "currency",
        )
        read_only_fields = fields


# ============================================================
# Transactions
# ============================================================
class AdminTransactionSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = WalletTransaction
        fields = (
            "id", "username", "tx_type", "amount", "balance_after",
            "reference", "created_at",
        )
        read_only_fields = fields


# ============================================================
# Bets (used for the live-round view)
# ============================================================
class AdminBetSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = Bet
        fields = (
            "id", "username", "amount", "status", "auto_cashout_multiplier",
            "placed_at", "cashed_out_at", "cashout_multiplier", "payout",
        )
        read_only_fields = fields


# ============================================================
# Rounds (with aggregated staked/payout/profit)
# ============================================================
class AdminRoundSerializer(serializers.ModelSerializer):
    total_staked = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True, default=0)
    total_payout = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True, default=0)
    bet_count = serializers.IntegerField(read_only=True, default=0)
    profit = serializers.SerializerMethodField()

    class Meta:
        model = GameRound
        fields = (
            "round_id", "status", "crash_multiplier", "started_at", "crashed_at",
            "created_at", "total_staked", "total_payout", "bet_count", "profit",
        )
        read_only_fields = fields

    def get_profit(self, obj):
        staked = obj.total_staked or 0
        payout = obj.total_payout or 0
        return str(staked - payout)