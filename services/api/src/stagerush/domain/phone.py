import re


class BadPhone(Exception):
    pass


def india_mobile(typed: str) -> str:
    """One spelling per number, so +91 98765 43210 and 098765 43210 are the same account."""
    digits = re.sub(r"[\s().-]", "", typed)
    found = re.fullmatch(r"(?:\+?91|0)?([6-9][0-9]{9})", digits)
    if found is None:
        raise BadPhone
    return f"+91{found[1]}"
