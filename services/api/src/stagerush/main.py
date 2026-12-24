import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from enum import StrEnum
from pathlib import Path
from typing import Annotated, Any
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from stagerush.adapters.fake_bank import FakeBank
from stagerush.adapters.postgres import PostgresStore
from stagerush.application.checkout import Checkout
from stagerush.application.ports import (
    HoldExpired,
    KeyReused,
    NotFound,
    NotYourTurn,
    SeatsTaken,
    TicketLimit,
)
from stagerush.config import Settings
from stagerush.domain.line import TICKETS_PER_FAN, LineStatus
from stagerush.domain.orders import Order, Seat
from stagerush.domain.pricing import UnknownCode

log = logging.getLogger("stagerush")
PAGE = Path(__file__).parent / "static" / "index.html"
PAY_CODES = {"paid": 200, "pending": 202, "failed": 402}


class Card(StrEnum):
    """Pretend cards. There is no card number field anywhere."""

    WORKS = "works"
    DECLINED = "declined"
    LOST_REPLY = "lost-reply"


class HoldIn(BaseModel):
    seat_ids: list[int] = Field(min_length=1, max_length=6)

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


Token = Annotated[str, Header(alias="X-Hold-Token", max_length=100)]
LineToken = Annotated[str, Header(alias="X-Line-Token", max_length=100)]
MaybeLineToken = Annotated[str | None, Header(alias="X-Line-Token", max_length=100)]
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
        "total_cents": o.total.cents,
        "tickets": [{"code": t.code, "seat": seat_json(t.seat)} for t in o.tickets],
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
    refuse(TicketLimit, 403, f"Each fan can get {TICKETS_PER_FAN} tickets for this show.")
    refuse(KeyReused, 422, "That purchase was already sent with different details.")
    refuse(UnknownCode, 422, "That fan code does not exist.")
    refuse(OperationalError, 503, "We cannot reach our database. Please try again shortly.")
    refuse(PoolTimeout, 503, "Too many fans at once. Please try again shortly.")

    @app.exception_handler(SeatsTaken)
    async def seats_taken(_: Request, exc: SeatsTaken) -> JSONResponse:
        nearby = [seat_json(s) for s in exc.nearby]
        return JSONResponse({"message": "Someone got there first.", "nearby": nearby}, 409)

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/readyz")
    def readyz() -> dict[str, str]:
        with engine.connect() as c:
            c.execute(text("SELECT 1"))
        return {"status": "ready"}

    @app.get("/", include_in_schema=False)
    def page() -> FileResponse:
        return FileResponse(PAGE, headers={"Cache-Control": "no-cache"})

    @app.get("/api/events")
    def events() -> list[dict[str, Any]]:
        return store.events()

    @app.get("/api/events/{event_id}")
    def event(event_id: str) -> dict[str, Any]:
        seats = store.seats(event_id)
        if not seats:
            raise HTTPException(404, "We could not find that.")
        return {"id": event_id, "seats": seats}

    @app.post("/api/events/{event_id}/line", status_code=201)
    def join_line(event_id: str) -> dict[str, str]:
        return {"token": checkout.join_line(event_id)}

    @app.post("/api/line", response_model_exclude_none=True)
    def check_line(line_token: LineToken) -> LineStatus:
        return checkout.check_line(line_token)

    @app.post("/api/events/{event_id}/holds", status_code=201)
    def hold(event_id: str, body: HoldIn, line_token: MaybeLineToken = None) -> dict[str, Any]:
        h, token = checkout.hold(event_id, body.seat_ids, line_token)
        return {
            "id": str(h.id),
            "token": token,
            "seconds": h.seconds,
            "seats": [seat_json(s) for s in h.seats],
        }

    @app.get("/api/holds/{hold_id}/quote")
    def quote(
        hold_id: UUID, token: Token, code: str | None = None, gold: bool = False
    ) -> dict[str, int]:
        q = checkout.quote(hold_id, token, code, gold)
        return {"discount_cents": q.discount.cents, "total_cents": q.total.cents}

    @app.delete("/api/holds/{hold_id}", status_code=204)
    def release(hold_id: UUID, token: Token) -> None:
        checkout.release(hold_id, token)

    @app.post("/api/holds/{hold_id}/pay")
    def pay(
        hold_id: UUID, body: PayIn, token: Token, key: Key, response: Response
    ) -> dict[str, Any]:
        order = checkout.pay(hold_id, token, key, body.card, body.code, body.gold)
        response.status_code = PAY_CODES[order.status]
        return order_json(order)

    @app.get("/api/orders/{order_id}")
    def order(order_id: UUID, token: Token) -> dict[str, Any]:
        return order_json(checkout.order(order_id, token))

    return app


def serve() -> FastAPI:
    return create_app(Settings())
