from sqlalchemy import Engine, text

from stagerush.application.ports import CodeExpired, Fan, NotSignedIn, TooManyCodes, WrongCode

RESEND_SECONDS = 30
CODES_PER_HOUR = 5
TRIES = 5


class PostgresAccounts:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def save_code(self, phone: str, code_hash: str, seconds: int) -> None:
        with self._engine.begin() as c:
            saved = c.execute(
                text(
                    "INSERT INTO sign_in_codes AS old (phone, code_hash, expires_at) "
                    "VALUES (:phone, :code, clock_timestamp() + make_interval(secs => :secs)) "
                    "ON CONFLICT (phone) DO UPDATE SET code_hash = excluded.code_hash, "
                    "expires_at = excluded.expires_at, tries = 0, sent_at = clock_timestamp(), "
                    "sends = CASE WHEN old.sends_since <= clock_timestamp() - interval '1 hour' "
                    "THEN 1 ELSE old.sends + 1 END, "
                    "sends_since = CASE WHEN old.sends_since <= clock_timestamp() "
                    "- interval '1 hour' THEN clock_timestamp() ELSE old.sends_since END "
                    "WHERE old.sent_at <= clock_timestamp() - make_interval(secs => :wait) "
                    "AND (old.sends < :most "
                    "OR old.sends_since <= clock_timestamp() - interval '1 hour')"
                ),
                {
                    "phone": phone,
                    "code": code_hash,
                    "secs": seconds,
                    "wait": RESEND_SECONDS,
                    "most": CODES_PER_HOUR,
                },
            ).rowcount
        if not saved:
            raise TooManyCodes

    def sign_in(self, phone: str, code_hash: str, token_hash: str, seconds: int) -> None:
        # The try is saved on its own first: raising inside this block would undo the count.
        with self._engine.begin() as c:
            counted = c.execute(
                text(
                    "UPDATE sign_in_codes SET tries = tries + 1 WHERE phone = :phone "
                    "AND tries < :most AND expires_at > clock_timestamp()"
                ),
                {"phone": phone, "most": TRIES},
            ).rowcount
        if not counted:
            raise CodeExpired
        with self._engine.begin() as c:
            # Using the code also ends it, so two requests cannot both sign in with it.
            right = c.execute(
                text(
                    "UPDATE sign_in_codes SET expires_at = clock_timestamp() "
                    "WHERE phone = :phone AND code_hash = :code AND expires_at > clock_timestamp()"
                ),
                {"phone": phone, "code": code_hash},
            ).rowcount
            if not right:
                raise WrongCode
            c.execute(
                text("INSERT INTO fans (phone) VALUES (:phone) ON CONFLICT DO NOTHING"),
                {"phone": phone},
            )
            c.execute(
                text(
                    "INSERT INTO sessions (token_hash, fan_id, expires_at) SELECT :token, id, "
                    "clock_timestamp() + make_interval(secs => :secs) FROM fans "
                    "WHERE phone = :phone"
                ),
                {"token": token_hash, "secs": seconds, "phone": phone},
            )

    def fan(self, token_hash: str) -> Fan:
        with self._engine.connect() as c:
            r = c.execute(
                text(
                    "SELECT f.id, f.phone FROM sessions s JOIN fans f ON f.id = s.fan_id "
                    "WHERE s.token_hash = :token AND s.expires_at > clock_timestamp()"
                ),
                {"token": token_hash},
            ).first()
        if r is None:
            raise NotSignedIn
        return Fan(r.id, r.phone)

    def sign_out(self, token_hash: str) -> None:
        with self._engine.begin() as c:
            c.execute(text("DELETE FROM sessions WHERE token_hash = :token"), {"token": token_hash})
