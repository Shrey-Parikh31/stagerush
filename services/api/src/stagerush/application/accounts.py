import secrets
from hashlib import sha256

from stagerush.application.ports import AccountStore, Fan
from stagerush.domain.phone import india_mobile

CODE_SECONDS = 300
SESSION_SECONDS = 30 * 24 * 3600


def _hash(value: str) -> str:
    return sha256(value.encode()).hexdigest()


class Accounts:
    def __init__(self, store: AccountStore) -> None:
        self._store = store

    def new_code(self, typed_phone: str) -> str:
        """The caller must deliver the code to the phone and nowhere else."""
        phone = india_mobile(typed_phone)
        code = f"{secrets.randbelow(1_000_000):06}"
        self._store.save_code(phone, _hash(phone + code), CODE_SECONDS)
        return code

    def sign_in(self, typed_phone: str, code: str) -> str:
        phone = india_mobile(typed_phone)
        token = secrets.token_urlsafe(32)
        self._store.sign_in(phone, _hash(phone + code), _hash(token), SESSION_SECONDS)
        return token

    def fan(self, token: str) -> Fan:
        return self._store.fan(_hash(token))

    def sign_out(self, token: str) -> None:
        self._store.sign_out(_hash(token))
