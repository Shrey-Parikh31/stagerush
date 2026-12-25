# One ticket, from click to paid

```mermaid
stateDiagram-v2
    [*] --> free
    free --> held: a fan holds it (2 minutes)
    held --> free: time runs out, or they let go
    held --> paying: they tap Pay
    paying --> sold: the bank says yes
    paying --> held: the bank says no
```

0. **Sign in.** A phone number and a code open a session. Everything below belongs to that account, so any device shows the same place, seats and tickets. See [ADR-002](adr/002-accounts.md).
1. **Wait, for big shows.** Fans who join before the sale opens get a random place. Later fans go to the back. Only 40 shop at once, never more than there are free seats, and a turn lasts 5 minutes or until they pay. The place lives in the database, so a refresh cannot lose it. A fan not heard from for 90 seconds is skipped but keeps their place. The server tells each page when to ask again: every 2 seconds near the front, up to every 20 far back, and spread over 10 seconds when the sale opens.
2. **Hold.** The server checks the fan stays within the ticket limit and, for a show with a line, that it is their turn. Choosing again swaps the old seats for the new ones in the same step. One database transaction locks the chosen seat rows in id order, checks all are free, then holds them all or none.
3. **Pay, part one.** A second transaction locks the fan's account, so another tab cannot slip past the ticket limit, then locks the hold, saves a pending order and moves the seats to `paying`, which cannot expire.
4. **Ask the bank.** This happens outside any transaction, so a slow bank never keeps seats locked in the database. The order id is the bank's key, so asking again cannot charge again.
5. **Pay, part two.** A third transaction marks the order paid and writes the tickets, or puts the seats back on hold.
6. **If the bank goes quiet,** the order stays pending. Every 5 seconds the server asks again about payments older than 10 seconds.

The database also refuses mistakes on its own: a seat can appear on one ticket only, and a hold can have one live order only.

The pages are a React app in `web/`. They only show what the server says: prices, turns, limits and holds are all decided on the server. See [ADR-003](adr/003-react-pages.md).

Known limits: seat maps ask for fresh seats every 2 seconds, and each check counts everyone ahead, which is too slow for very large crowds: `docs/metrics.md` has the measured limit. Phones may put a hidden page fully to sleep, so that fan is skipped until they look again. Sign-in codes appear on the page, so an account does not prove a real person yet. A fan let in who walks away blocks one of the 40 spots for up to 5 minutes.
