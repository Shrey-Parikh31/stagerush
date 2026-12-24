# ADR-001: Claim seats with a row lock, not a unique index

**Status:** Accepted, 2026-12-23

## Context

Many fans click the same seat at the same moment. Exactly one may get it, for a limited time. An unpaid hold must free itself even if the server crashes.

## Options

| Option | For | Against |
|---|---|---|
| Lock the seat rows in Postgres, check, then update | One source of truth. Expiry is a time comparison, so no cleanup job. Works for several seats at once | Fans clicking the same seat queue briefly |
| Unique index on active holds | The database refuses duplicates | An index cannot depend on the current time, so expired holds need a cleanup job |
| Holds in Redis with a time limit | Very fast | Two systems can disagree about who owns a seat |

## Decision

Lock the seat rows in id order, using the database clock. A unique constraint on `tickets.seat_id` is the backstop.

A seat moves to `paying` before the bank is called, so a hold cannot expire in the middle of a payment. No transaction is open while waiting for the bank. If the bank's answer is lost, the seat stays locked and the same charge is asked for again with the same key.

## Consequences

- Seats in a group are all held or none are.
- A bank outage keeps seats in `paying` until it answers.
- Revisit if one event needs more hold requests per second than one Postgres can serve.
