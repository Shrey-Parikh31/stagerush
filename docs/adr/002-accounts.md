# ADR-002: Phone accounts own everything

**Status:** Accepted
**Date:** 2026-12-24

## Context

The browser used to remember who held which seat and who had which place in line. Opening a second browser gave the same person a second place, and losing the browser lost the tickets.

## Decision

A fan signs in with a US mobile number and a 6-digit code. Indian numbers work too when typed with +91. Holds, places in line and orders belong to that account, in the database.

- One place in line per account per show. Up to 4 tickets with a line, 6 without, counted across all purchases.
- A code lasts 5 minutes, works once and allows 5 tries. A number can ask again after 30 seconds, up to 5 times an hour.
- Codes and session tokens are stored only as hashes. The session cookie cannot be read by page scripts.
- No text messages are sent. The code is shown on the page only when `STAGERUSH_DEMO_CODES=true`, which the Makefile sets and the program itself does not.

## Options considered

- **Passwords:** more to forget and more to leak.
- **Email codes:** free, but a person can make many addresses in a minute.
- **Phone codes (chosen):** extra numbers cost effort, so they slow down cheating the most.

## Consequences

- The same tickets and place appear on any device signed in with that number.
- While codes appear on the page, anyone can sign in as any number. This proves nothing about real people, and must never face the public.
- Before real texts: pick a sender, register under the telecom rules of each country, and limit how many codes one internet address can ask for, because each text costs money.
- Someone with many SIM cards still gets many places. That is slower to do, not impossible.
