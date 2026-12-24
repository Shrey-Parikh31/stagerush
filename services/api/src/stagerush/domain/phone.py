import re


class BadPhone(Exception):
    pass


def mobile(typed: str) -> str:
    """One spelling per number, so (212) 555-0123 and +1 212 555 0123 are the same account.

    A number is American unless it starts with India's country code.
    """
    digits = re.sub(r"[\s().-]", "", typed)
    if us := re.fullmatch(r"(?:\+?1)?([2-9][0-9]{2}[2-9][0-9]{6})", digits):
        return f"+1{us[1]}"
    if india := re.fullmatch(r"\+?91([6-9][0-9]{9})", digits):
        return f"+91{india[1]}"
    raise BadPhone
