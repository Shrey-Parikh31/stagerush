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

0. **Wait, for big shows.** Fans who join before the sale opens get a random place. Later fans go to the back. Only 40 shop at once, never more than there are free seats, and a turn lasts 5 minutes or until they pay. The place lives in the database, so a refresh cannot lose it. A fan not heard from for 90 seconds is skipped but keeps their place.
1. **Hold.** For a show with a line, the server first checks it is this fan's turn and they stay within 4 tickets. One database transaction locks the chosen seat rows in id order, checks all are free, then holds them all or none.
2. **Pay, part one.** A second transaction locks the hold, saves a pending order and moves the seats to `paying`, which cannot expire.
3. **Ask the bank.** This happens outside any transaction, so a slow bank never keeps seats locked in the database. The order id is the bank's key, so asking again cannot charge again.
4. **Pay, part two.** A third transaction marks the order paid and writes the tickets, or puts the seats back on hold.
5. **If the bank goes quiet,** the order stays pending. Every 5 seconds the server asks again about payments older than 10 seconds.

The database also refuses mistakes on its own: a seat can appear on one ticket only, and a hold can have one live order only.

Known limits: pages ask for fresh seats every 2 seconds, and each check counts everyone ahead, which will be too slow for very large crowds. Phones may put a hidden page fully to sleep, so that fan is skipped until they look again. There are no accounts, so tickets are remembered only by the browser that bought them. That also means one person can still join the line many times. A fan let in who walks away blocks one of the 40 spots for up to 5 minutes.
