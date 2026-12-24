import asyncio
import logging
import pathlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from enum import StrEnum
from typing import Annotated, Any
from uuid import UUID

from fastapi import Cookie, Depends, FastAPI, Header, HTTPException, Path, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from stagerush.adapters.fake_bank import FakeBank
from stagerush.adapters.postgres import PostgresStore
from stagerush.adapters.postgres_accounts import RESEND_SECONDS, PostgresAccounts
from stagerush.application.accounts import SESSION_SECONDS, Accounts
from stagerush.application.checkout import Checkout
from stagerush.application.ports import (
    CodeExpired,
    Fan,
    HoldExpired,
    KeyReused,
    NotFound,
    NotSignedIn,
    NotYourTurn,
    SeatsTaken,
    ShowStarted,
    TicketLimit,
    TooManyCodes,
    WrongCode,
)
from stagerush.config import Settings
from stagerush.domain.line import LineStatus
from stagerush.domain.orders import TICKETS_PER_FAN, Hold, Order, Seat
from stagerush.domain.phone import BadPhone
from stagerush.domain.pricing import UnknownCode

log = logging.getLogger("stagerush")
STATIC = pathlib.Path(__file__).parent / "static"
COOKIE = "stagerush"
PAGE_HEADERS = {
    "Cache-Control": "no-cache",
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data:; font-src https://fonts.gstatic.com; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    ),
    "Referrer-Policy": "same-origin",
}
PAY_CODES = {"paid": 200, "pending": 202, "failed": 402}


class Card(StrEnum):
    """Pretend cards. There is no card number field anywhere."""

    WORKS = "works"
    DECLINED = "declined"
    LOST_REPLY = "lost-reply"


class HoldIn(BaseModel):
    seat_ids: list[int] = Field(min_length=1, max_length=TICKETS_PER_FAN)

    @field_validator("seat_ids")
    @classmethod
    def different_seats(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("each seat can be picked once")
        return v


class PayIn(BaseModel):
    card: Card
    code: str | None = Field(default=None, max_length=20)
    gold: bool = False


class PhoneIn(BaseModel):
    phone: str = Field(max_length=30)


class SignInIn(PhoneIn):
    code: str = Field(pattern=r"^[0-9]{6}$")


Session = Annotated[str | None, Cookie(alias=COOKIE, max_length=100)]
ShowId = Annotated[str, Path(pattern="^[a-z0-9-]+$", max_length=100)]
Key = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)]


def seat_json(s: Seat) -> dict[str, Any]:
    return {
        "id": s.id,
        "area": s.area,
        "row": s.row,
        "number": s.number,
        "access": s.access,
        "price_cents": s.price.cents,
    }


def order_json(o: Order) -> dict[str, Any]:
    return {
        "id": str(o.id),
        "status": o.status,
        "event_id": o.event_id,
        "created_at": o.created_at,
        "total_cents": o.total.cents,
        "seats": [seat_json(s) for s in o.seats],
        "tickets": [{"code": t.code, "seat": seat_json(t.seat)} for t in o.tickets],
    }


def hold_json(h: Hold) -> dict[str, Any]:
    return {
        "id": str(h.id),
        "event_id": h.event_id,
        "seconds": h.seconds,
        "seats": [seat_json(s) for s in h.seats],
        "order": order_json(h.order) if h.order else None,
    }


def create_app(settings: Settings) -> FastAPI:
    engine = create_engine(
        settings.database_url.get_secret_value(),
        pool_size=settings.pool_size,
        max_overflow=0,
        pool_timeout=10,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 3},
    )
    store = PostgresStore(engine)
    checkout = Checkout(store, FakeBank(engine))
    accounts = Accounts(PostgresAccounts(engine))

    def signed_in(session: Session = None) -> Fan:
        if session is None:
            raise NotSignedIn
        return accounts.fan(session)

    Me = Annotated[Fan, Depends(signed_in)]

    async def keep_recovering() -> None:
        while True:
            await asyncio.sleep(settings.recover_every_seconds)
            try:
                await run_in_threadpool(checkout.recover)
            except Exception:
                log.exception("recovery failed, will try again")

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        task = asyncio.create_task(keep_recovering()) if settings.recover_every_seconds else None
        yield
        if task:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        engine.dispose()

    app = FastAPI(title="StageRush", lifespan=lifespan)
    app.state.checkout = checkout

    def refuse(error: type[Exception], status: int, message: str) -> None:
        async def handler(_: Request, exc: Exception) -> JSONResponse:
            if status >= 500:
                log.error("%s: %s", message, type(exc).__name__)
            return JSONResponse({"message": message}, status)

        app.add_exception_handler(error, handler)

    refuse(NotFound, 404, "We could not find that.")
    refuse(HoldExpired, 410, "Time ran out, so the seat is free again. Pick a seat to try again.")
    refuse(NotYourTurn, 403, "This show has a waiting line, and it is not your turn.")
    refuse(ShowStarted, 410, "This show has already started, so tickets are no longer sold.")
    refuse(NotSignedIn, 401, "Please sign in first.")
    refuse(BadPhone, 422, "Enter a 10-digit US mobile number, such as (212) 555-0123.")
    refuse(WrongCode, 422, "That code is not right. Check it and try again.")
    refuse(CodeExpired, 410, "That code no longer works. Ask for a new one.")
    refuse(TooManyCodes, 429, "Too many codes for this number. Wait a little, then try again.")
    refuse(KeyReused, 422, "That purchase was already sent with different details.")
    refuse(UnknownCode, 422, "That promo code does not exist.")
    refuse(OperationalError, 503, "We cannot reach our database. Please try again shortly.")
    refuse(PoolTimeout, 503, "Too many fans at once. Please try again shortly.")

    @app.exception_handler(SeatsTaken)
    async def seats_taken(_: Request, exc: SeatsTaken) -> JSONResponse:
        nearby = [seat_json(s) for s in exc.nearby]
        return JSONResponse({"message": "Someone got there first.", "nearby": nearby}, 409)

    @app.exception_handler(RequestValidationError)
    async def nonsense(_: Request, exc: RequestValidationError) -> JSONResponse:
        # What was sent is not repeated back: some of it cannot be written as JSON.
        if any(e["loc"][0] == "path" for e in exc.errors()):
            return JSONResponse({"message": "We could not find that."}, 404)
        return JSONResponse({"message": "Something in that request is not right."}, 422)

    @app.exception_handler(HTTPException)
    async def refused(_: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse({"message": exc.detail}, exc.status_code)

    @app.exception_handler(404)
    async def lost(request: Request, exc: HTTPException) -> Response:
        """A person with a wrong address gets the site, which says so. Programs get JSON."""
        if request.url.path.startswith(("/api/", "/static/")):
            return JSONResponse({"message": exc.detail}, 404)
        return FileResponse(STATIC / "index.html", 404, headers=PAGE_HEADERS)

    @app.exception_handler(TicketLimit)
    async def ticket_limit(_: Request, exc: TicketLimit) -> JSONResponse:
        return JSONResponse(
            {"message": f"One person can have up to {exc.limit} tickets for this show."}, 403
        )

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/readyz")
    def readyz() -> dict[str, str]:
        with engine.connect() as c:
            c.execute(text("SELECT 1"))
        return {"status": "ready"}

    # The browser shows the right page for each address. The same list is in web/src/main.tsx.
    @app.get("/", include_in_schema=False)
    @app.get("/events/{event_id}", include_in_schema=False)
    @app.get("/events/{event_id}/seats", include_in_schema=False)
    @app.get("/checkout/{hold_id}", include_in_schema=False)
    @app.get("/orders/{order_id}", include_in_schema=False)
    @app.get("/tickets", include_in_schema=False)
    @app.get("/sign-in", include_in_schema=False)
    @app.get("/how-it-works", include_in_schema=False)
    def page() -> FileResponse:
        return FileResponse(STATIC / "index.html", headers=PAGE_HEADERS)

    class BuiltFiles(StaticFiles):
        """Each built file has its contents in its name, so a browser never needs to ask again."""

        def file_response(self, *args: Any, **kw: Any) -> Response:
            r = super().file_response(*args, **kw)
            r.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return r

    app.mount("/static", BuiltFiles(directory=STATIC, check_dir=False))

    @app.post("/api/sign-in/code")
    def send_code(body: PhoneIn) -> dict[str, Any]:
        # shortcut: no text message company yet, so codes only work in the demo. Before a real one
        # is added, also limit how many codes one address can ask for: each text costs money.
        if not settings.demo_codes:
            raise HTTPException(503, "Sign-in is not switched on yet.")
        return {"resend_seconds": RESEND_SECONDS, "demo_code": accounts.new_code(body.phone)}

    @app.post("/api/sign-in", status_code=204)
    def sign_in(body: SignInIn, request: Request, response: Response) -> None:
        response.set_cookie(
            COOKIE,
            accounts.sign_in(body.phone, body.code),
            max_age=SESSION_SECONDS,
            httponly=True,
            samesite="lax",
            secure=request.url.scheme == "https",
        )

    @app.post("/api/sign-out", status_code=204)
    def sign_out(response: Response, session: Session = None) -> None:
        if session:
            accounts.sign_out(session)
        response.delete_cookie(COOKIE)

    @app.get("/api/me")
    def me(session: Session = None) -> dict[str, Any] | None:
        """Null when signed out: asking who you are is not an error."""
        try:
            fan = signed_in(session)
        except NotSignedIn:
            return None
        return {"phone": fan.phone, **store.doing(fan.id)}

    @app.get("/api/events")
    def events() -> list[dict[str, Any]]:
        return store.events()

    @app.get("/api/events/{event_id}")
    def event(event_id: ShowId) -> dict[str, Any]:
        seats = store.seats(event_id)
        if not seats:
            raise HTTPException(404, "We could not find that.")
        return {"id": event_id, "seats": seats}

    @app.post("/api/events/{event_id}/line", status_code=204)
    def join_line(event_id: ShowId, fan: Me) -> None:
        checkout.join_line(event_id, fan.id)

    @app.post("/api/events/{event_id}/line/check", response_model_exclude_none=True)
    def check_line(event_id: ShowId, fan: Me) -> LineStatus:
        return store.check_line(event_id, fan.id)

    @app.post("/api/events/{event_id}/holds", status_code=201)
    def hold(event_id: ShowId, body: HoldIn, fan: Me) -> dict[str, Any]:
        return hold_json(checkout.hold(event_id, body.seat_ids, fan.id))

    @app.get("/api/holds/{hold_id}")
    def get_hold(hold_id: UUID, fan: Me) -> dict[str, Any]:
        return hold_json(store.hold(hold_id, fan.id))

    @app.get("/api/holds/{hold_id}/quote")
    def quote(
        hold_id: UUID, fan: Me, code: str | None = None, gold: bool = False
    ) -> dict[str, int]:
        q = checkout.quote(hold_id, fan.id, code, gold)
        return {
            "subtotal_cents": q.subtotal.cents,
            "discount_cents": q.discount.cents,
            "total_cents": q.total.cents,
        }

    @app.delete("/api/holds/{hold_id}", status_code=204)
    def release(hold_id: UUID, fan: Me) -> None:
        store.release(hold_id, fan.id)

    @app.post("/api/holds/{hold_id}/pay")
    def pay(hold_id: UUID, body: PayIn, fan: Me, key: Key, response: Response) -> dict[str, Any]:
        order = checkout.pay(hold_id, fan.id, key, body.card, body.code, body.gold)
        response.status_code = PAY_CODES[order.status]
        return order_json(order)

    @app.get("/api/orders")
    def orders(fan: Me) -> list[dict[str, Any]]:
        return [order_json(o) for o in store.orders(fan.id)]

    @app.get("/api/orders/{order_id}")
    def order(order_id: UUID, fan: Me) -> dict[str, Any]:
        return order_json(store.order(order_id, fan.id))

    return app


def serve() -> FastAPI:
    return create_app(Settings())
