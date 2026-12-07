# api/whatsapp.py  (NEW FILE)
"""
Sends the password-reset code over WhatsApp using Meta's WhatsApp Cloud API.

Needs these in settings.py (see settings_snippet.py):
    WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_NAME, WHATSAPP_TEMPLATE_LANG

In DEBUG with no token configured, the code is just printed to the console
(same as the admin OTP), so you can develop without a WhatsApp account.
"""
import logging

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

GRAPH_URL = "https://graph.facebook.com/v20.0/{phone_number_id}/messages"


class WhatsAppError(Exception):
    pass


def send_reset_code(phone: str, code: str) -> None:
    token = getattr(settings, "WHATSAPP_TOKEN", "")
    phone_number_id = getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "")

    if not token or not phone_number_id:
        if settings.DEBUG:
            print("\n" + "=" * 50)
            print("BETPESA PASSWORD RESET (WhatsApp not configured)")
            print(f"To:   {phone}")
            print(f"Code: {code}")
            print("=" * 50 + "\n")
            return
        raise WhatsAppError("WhatsApp is not configured.")

    payload = {
        "messaging_product": "whatsapp",
        "to": phone,
        "type": "template",
        "template": {
            "name": getattr(settings, "WHATSAPP_TEMPLATE_NAME", "password_reset_code"),
            "language": {"code": getattr(settings, "WHATSAPP_TEMPLATE_LANG", "en")},
            "components": [
                {"type": "body", "parameters": [{"type": "text", "text": code}]},
                # Meta's "authentication" templates include a copy-code button that also needs the code
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [{"type": "text", "text": code}],
                },
            ],
        },
    }

    try:
        resp = requests.post(
            GRAPH_URL.format(phone_number_id=phone_number_id),
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        raise WhatsAppError(f"WhatsApp request failed: {exc}") from exc

    if resp.status_code >= 400:
        raise WhatsAppError(f"WhatsApp API error {resp.status_code}: {resp.text[:300]}")