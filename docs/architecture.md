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

1. **Hold.** One database transaction locks the chosen seat rows in id order, checks all are free, then holds them all or none.
2. **Pay, part one.** A second transaction locks the hold, saves a pending order and moves the seats to `paying`, which cannot expire.
3. **Ask the bank.** This happens outside any transaction, so a slow bank never keeps seats locked in the database. The order id is the bank's key, so asking again cannot charge again.
4. **Pay, part two.** A third transaction marks the order paid and writes the tickets, or puts the seats back on hold.
5. **If the bank goes quiet,** the order stays pending. Every 5 seconds the server asks again about payments older than 10 seconds.

The database also refuses mistakes on its own: a seat can appear on one ticket only, and a hold can have one live order only.

Known limits: pages ask for fresh seats every 2 seconds, there is no waiting room, and nothing limits how many seats one person holds across several tabs.
