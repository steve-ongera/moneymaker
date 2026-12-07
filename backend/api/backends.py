# api/backends.py  (REPLACES the old file)
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend

from .phone import normalize_phone

User = get_user_model()


class EmailBackend(ModelBackend):
    """
    The class name is kept so AUTHENTICATION_BACKENDS in settings.py needs no change.

    - Players sign in with  authenticate(phone_number=..., password=...)
    - Admins (OTP login + Django admin) still sign in with email.
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        if not password:
            return None

        phone = kwargs.get("phone_number")
        try:
            if phone:
                user = User.objects.get(phone_number=normalize_phone(phone))
            else:
                email = kwargs.get("email", username)
                if not email:
                    return None
                user = User.objects.get(email__iexact=email)
        except (User.DoesNotExist, User.MultipleObjectsReturned, ValueError):
            return None

        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None