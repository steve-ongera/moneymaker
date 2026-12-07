# api/phone.py  (NEW FILE)
import re


def normalize_phone(raw: str) -> str:
    """
    Turn any common Kenyan mobile format into one canonical form: 2547XXXXXXXX / 2541XXXXXXXX.
    Accepts 0712345678, 712345678, 254712345678, +254 712 345 678, 0712-345-678 ...
    Raises ValueError if it is not a valid Kenyan mobile number.
    """
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 10 and digits.startswith("0"):
        digits = "254" + digits[1:]
    elif len(digits) == 9 and digits[0] in "17":
        digits = "254" + digits
    if not re.fullmatch(r"254[17]\d{8}", digits):
        raise ValueError("Enter a valid phone number, e.g. 0712 345 678.")
    return digits